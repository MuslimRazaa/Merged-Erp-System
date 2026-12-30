/* ============================================================
   Item Master > Upload CSV.
     POST /api/item-import { rows, every, dryRun }

   The browser reads the file and sends its rows ({name, manuf, model, cat,
   unit, reorder, curr, cost, loc, notes}); here each row is settled as
     new     it is added, with the next item code
     repeat  the same item is already further up in the file
     exists  the item is already in Item Master
   and, unless it is a dryRun (the preview), the new ones are saved, all of
   them or none. An item that is already there is never changed.

   The rest of the ERP (stock, purchase orders, assets) knows an item by its
   description, so a repeated line is one item. With `every`, each line of the
   file becomes an item of its own; the ones already there still count, so the
   same file uploaded twice adds nothing the second time.
   ============================================================ */
'use strict';
const express = require('express');
const { requireAuth, audit } = require('./auth');
const { canAccess } = require('../roles');
const { withLock } = require('../docNumbers');

const router = express.Router();
router.use(requireAuth, (req, res, next) => {
  if (!canAccess(req.erpUser.role, 'Inventory')) return res.status(403).json({ error: `Your role (${req.erpUser.role}) has no access to Inventory.` });
  if (req.erpUser.role === 'Viewer') return res.status(403).json({ error: 'Viewer accounts are read-only.' });
  next();
});

const FIELDS = ['name', 'manuf', 'model', 'cat', 'unit', 'reorder', 'curr', 'cost', 'loc', 'notes'];
const NUMBERS = ['reorder', 'cost'];
const MAX_ROWS = 5000, MAX_CELL = 2000;
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

// Two spellings of one text: capitals, spaces and the kind of inch mark do not count.
const plain = (s) => String(s == null ? '' : s).toLowerCase().replace(/[\u201C\u201D\u2033]|''/g, '"').replace(/\s+/g, ' ').trim();

function readRows(body) {
  const list = body && body.rows;
  if (!Array.isArray(list) || !list.length) throw bad('The file has no items.');
  if (list.length > MAX_ROWS) throw bad(`Too many rows in one file (max ${MAX_ROWS}).`);
  return list.map((r, i) => {
    const out = {};
    for (const k of FIELDS) {
      const v = r && r[k] != null ? String(r[k]).trim() : '';
      if (v.length > MAX_CELL) throw bad(`Item ${i + 1}: a cell is too long.`);
      if (NUMBERS.includes(k) && v !== '' && !(Number.isFinite(+v) && +v >= 0)) throw bad(`Item ${i + 1}: "${v}" is not a number.`);
      out[k] = v;
    }
    if (!out.name) throw bad(`Item ${i + 1} has no description.`);
    return out;
  });
}

// An item saved without a manufacturer or model still is the file's item of that description.
const loose = (a, b) => !a || !b || a === b;
function settle(rows, items, every) {
  const byName = new Map();
  items.forEach((it) => {
    const n = plain(it.name);
    if (!byName.has(n)) byName.set(n, []);
    byName.get(n).push({ manuf: plain(it.manuf), model: plain(it.model), used: false });
  });
  const inFile = new Set();
  return rows.map((r) => {
    const manuf = plain(r.manuf), model = plain(r.model);
    const there = (byName.get(plain(r.name)) || []).find((it) => !(every && it.used) && loose(it.manuf, manuf) && loose(it.model, model));
    if (there) { there.used = true; return 'exists'; }
    const key = JSON.stringify([plain(r.name), manuf, model]);
    if (!every && inFile.has(key)) return 'repeat';
    inFile.add(key);
    return 'new';
  });
}

const itemsOf = async (db) => {
  const [rows] = await db.query("SELECT data FROM erp_records WHERE module = 'items' AND deleted_at IS NULL");
  return rows.map((r) => { try { return JSON.parse(r.data) || {}; } catch (e) { return {}; } });
};

router.post('/', async (req, res) => {
  try {
    const rows = readRows(req.body);
    const every = !!req.body.every;
    // Under a lock, so a double click or two people at once cannot add the same items or codes twice.
    const out = await withLock('items', async (conn) => {
      const items = await itemsOf(conn);
      const status = settle(rows, items, every);
      const fresh = rows.filter((r, i) => status[i] === 'new');
      // The next code, counted the way the form does it (nextAutoCode): ITM-26/001, ITM-26/002 …
      const prefix = 'ITM-' + String(new Date().getFullYear()).slice(-2) + '/';
      let seq = items.reduce((mx, it) => {
        const c = String(it.code || '');
        return c.startsWith(prefix) && /^\d+$/.test(c.slice(prefix.length)) ? Math.max(mx, +c.slice(prefix.length)) : mx;
      }, 0);
      const codes = fresh.map(() => prefix + String(++seq).padStart(3, '0'));
      const sum = {
        status, added: fresh.length, first: codes[0] || '', last: codes[codes.length - 1] || '',
        repeats: status.filter((s) => s === 'repeat').length, exists: status.filter((s) => s === 'exists').length,
      };
      if (req.body.dryRun || !fresh.length) return sum;
      // Records saved in the same second are listed by id, so the ids follow the order of the file.
      const base = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7).padEnd(5, '0');
      const by = req.erpUser.employeeId;
      const values = fresh.map((r, i) => {
        const id = base + i.toString(36).padStart(3, '0');
        return ['items', id, JSON.stringify({ id, ...r, code: codes[i] }), by, by];
      });
      await conn.beginTransaction();
      try {
        for (let i = 0; i < values.length; i += 500) {
          await conn.query('INSERT INTO erp_records (module, id, data, created_by, updated_by) VALUES ?', [values.slice(i, i + 500)]);
        }
        await conn.commit();
      } catch (e) { await conn.rollback(); throw e; }
      return sum;
    });
    if (!req.body.dryRun && out.added) await audit(req.erpUser.employeeId, 'items-csv-import', `${out.added} item(s): ${out.first} to ${out.last}`);
    res.json(out);
  } catch (e) {
    if (!e.status) console.error('[item-import]', e.message);
    res.status(e.status || 500).json({ error: e.status ? e.message : 'The items could not be saved. Please try again.' });
  }
});

module.exports = router;
