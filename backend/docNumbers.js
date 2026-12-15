/* ============================================================
   Server-assigned document numbers for registers whose number has to be
   unique — Stock Transactions first ("ST-2026-27/001": prefix, July–June
   financial year, running number).

   The browser shows the next number while a form is open (FYAUTOCODE in
   public/index.html), but two people saving at the same moment would both
   see the same one. So the number is settled HERE, under a MySQL named lock,
   when the record is saved (routes/records.js upsert):
     - a record that already has a number keeps it — editing never renumbers;
     - a new record keeps the number it was shown, if nobody else has it;
     - otherwise it gets the next free number of the current financial year.
   Numbers of deleted records are never handed out again.

   A series can have more than one prefix, each with its own count. Stock
   Transactions: a Purchase Request is PR-2026-27/001 …, a Goods Receipt
   GRN-2026-27/001 …, an Issue GIN-2026-27/001 …, every other type
   ST-2026-27/001 … A number already given is kept even if the type is
   changed later, and so are the GRN2026/0001-style numbers of the Goods
   Receipts made on the old Goods Receipts page (they moved in here).

   backfill() numbers records saved before this existed (or by an older,
   cached copy of the app), oldest first, each in the financial year of its
   own date; it also settles any duplicates (the earliest keeps the number).
   Safe to run on every start: it only touches records that need it.
   ============================================================ */
'use strict';
const pool = require('./db');

// Stock Transaction types (and the names they had before: Receipt / Issue).
const SM_TYPE_PREFIX = {
  'PR (Purchase Request)': 'PR',
  'Goods Receipt (GRN)': 'GRN', Receipt: 'GRN',
  'Issue (GIN)': 'GIN', Issue: 'GIN',
};
const SERIES = {
  stockmoves: {
    field: 'no', prefixes: ['ST', 'PR', 'GRN', 'GIN'],
    prefixOf: (rec) => SM_TYPE_PREFIX[rec && rec.type] || 'ST',
    legacy: /^GRN\d{4}\/\d+$/,
  },
  // Corrective Action Requests. Their numbers used to be typed by hand, so
  // whatever an existing one is called it keeps, and none are renumbered.
  ncrs: { field: 'no', prefix: 'CAR', keepStored: true },
};
const prefixesOf = (s) => s.prefixes || [s.prefix];
const prefixFor = (s, rec) => (s.prefixOf ? s.prefixOf(rec || {}) : s.prefix);

const hasSeries = (module) => Object.prototype.hasOwnProperty.call(SERIES, module);
const fyLabel = (d) => { const y = d.getFullYear(), m = d.getMonth() + 1; const s = m >= 7 ? y : y - 1; return s + '-' + String(s + 1).slice(-2); };
const fyOfYmd = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? fyLabel(new Date(+m[1], +m[2] - 1, +m[3])) : fyLabel(new Date()); };
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const format = (prefix, fy, n) => `${prefix}-${fy}/${String(n).padStart(3, '0')}`;
const shapeOf = (prefix) => new RegExp('^' + reEsc(prefix) + '-\\d{4}-\\d{2}/\\d+$');
// A number in any of the series' prefixes.
const shapeAnyRe = (s) => new RegExp('^(' + prefixesOf(s).map(reEsc).join('|') + ')-\\d{4}-\\d{2}/\\d+$');
const shapeAny = (s) => { const re = shapeAnyRe(s); return { test: (n) => re.test(n) || !!(s.legacy && s.legacy.test(n)) }; };
function maxSeq(numbers, prefix, fy) {
  const re = new RegExp('^' + reEsc(prefix) + '-' + reEsc(fy) + '/(\\d+)$');
  return numbers.reduce((mx, n) => { const m = re.exec(n || ''); return m ? Math.max(mx, +m[1]) : mx; }, 0);
}

/* Every record of the module (deleted ones too, so their numbers stay retired). */
async function numbersOf(db, module, field) {
  const [rows] = await db.query(
    `SELECT id, JSON_UNQUOTE(JSON_EXTRACT(data, ?)) AS no, deleted_at, created_at FROM erp_records WHERE module = ?`,
    ['$.' + field, module]
  );
  return rows.map((r) => ({ id: r.id, no: r.no && r.no !== 'null' ? r.no : null, deleted: !!r.deleted_at, createdAt: r.created_at }));
}

/* Runs fn(conn) holding this module's numbering lock, on one connection. */
async function withLock(module, fn) {
  const conn = await pool.getConnection();
  const name = 'erp_docno_' + module;
  try {
    const [[l]] = await conn.query('SELECT GET_LOCK(?, 15) AS ok', [name]);
    if (!l || l.ok !== 1) throw new Error('The document numbering is busy — please save again.');
    return await fn(conn);
  } finally {
    try { await conn.query('SELECT RELEASE_LOCK(?)', [name]); } catch (e) { /* the connection going away releases it too */ }
    conn.release();
  }
}

/* Sets rec[field] to the number this save should carry. Call inside withLock. */
async function ensureDocNo(db, module, id, rec) {
  const s = SERIES[module];
  if (!s) return;
  const all = await numbersOf(db, module, s.field);
  const others = all.filter((r) => r.id !== id && r.no);
  const taken = new Set(others.map((r) => r.no));
  const prefix = prefixFor(s, rec);
  const stored = (all.find((r) => r.id === id) || {}).no;
  if (stored && (s.keepStored || (shapeAny(s).test(stored) && !taken.has(stored)))) { rec[s.field] = stored; return; }
  const asked = rec[s.field];
  if (asked && shapeOf(prefix).test(asked) && !taken.has(asked)) return;
  const fy = fyLabel(new Date());
  rec[s.field] = format(prefix, fy, maxSeq(others.map((r) => r.no), prefix, fy) + 1);
}

/* Numbers the records that have none (or share one with an earlier record). */
async function backfill(module) {
  const s = SERIES[module];
  if (!s || s.keepStored) return 0;
  return withLock(module, async (conn) => {
    const [rows] = await conn.query('SELECT id, data, created_at, deleted_at FROM erp_records WHERE module = ?', [module]);
    const shape = shapeAny(s);
    const recs = rows.map((r) => {
      let data = null;
      try { data = JSON.parse(r.data); } catch (e) { /* unreadable row: left alone */ }
      return { id: r.id, data, createdAt: r.created_at, deleted: !!r.deleted_at };
    }).filter((r) => r.data && typeof r.data === 'object');
    const ymdOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    // its own date; a record saved without one falls back to the day it was created
    const dateOf = (r) => (/^\d{4}-\d{2}-\d{2}/.test(String(r.data.date || '')) ? String(r.data.date).slice(0, 10)
      : (r.createdAt ? ymdOf(new Date(r.createdAt)) : null));
    // oldest first: by date, then when it was created
    recs.sort((a, b) => String(dateOf(a) || '9999').localeCompare(String(dateOf(b) || '9999'))
      || new Date(a.createdAt) - new Date(b.createdAt) || String(a.id).localeCompare(String(b.id)));
    const seen = new Set();
    const need = [];
    for (const r of recs) {
      const no = r.data[s.field];
      if (no && shape.test(no) && !seen.has(no)) seen.add(no);
      else if (!r.deleted) need.push(r);
    }
    const numbers = [...seen];
    for (const r of need) {
      const fy = dateOf(r) ? fyOfYmd(dateOf(r)) : fyLabel(new Date());
      const prefix = prefixFor(s, r.data);
      const no = format(prefix, fy, maxSeq(numbers, prefix, fy) + 1);
      numbers.push(no);
      r.data[s.field] = no;
      await conn.query('UPDATE erp_records SET data = ? WHERE module = ? AND id = ?', [JSON.stringify(r.data), module, r.id]);
    }
    return need.length;
  });
}

async function backfillAll() {
  for (const module of Object.keys(SERIES)) {
    try {
      const n = await backfill(module);
      if (n) console.log(`[doc-numbers] ${module}: numbered ${n} record(s).`);
    } catch (e) {
      console.error(`[doc-numbers] ${module}: backfill skipped:`, e.message);
    }
  }
}

module.exports = { hasSeries, withLock, ensureDocNo, backfill, backfillAll, SERIES };
