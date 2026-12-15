/* Client contracts from the clients' Excel price lists (scripts/client-contracts.json).

   Run from the backend folder:
     node scripts/import-client-contracts.js            -> dry run: prints what it WOULD add, writes nothing
     node scripts/import-client-contracts.js --apply    -> adds it, all in one transaction
     optional: --by=<employee code>  whose name the contracts are saved under (default 1879, Hiba Nadeem)

   It only ever ADDS. Nothing that is already on the database is updated,
   replaced or deleted, so it is safe to run on live, and safe to run twice:
     - Customer: an existing one is used (matched on the names listed below,
       capitals and punctuation ignored); only a client with no match is added.
     - Service Catalogue: an Equipment / Standard / Item Description already
       on file is reused; only what is missing is added.
     - Contracts: a line already on a contract of that client (same Item code
       and Item Description) is skipped, so a second run adds nothing.

   Mapping (per the agreed rules):
     Excel Category        -> Equipment   (three names map onto existing ones, EQ_ALIAS)
     existing Standard of that Equipment (Tubular -> "Applicable Standard");
       a brand-new Equipment gets a Standard of its own name
     Excel Equipment Type  -> Item Description
     Excel Contract Line # -> Item code,  Unit -> Unit,  Rate -> Rate
     Contract value stays empty.
     Pakistan Oil Field Limited: one contract per section (1.x, 2.x ...);
     every other client: one contract per row. */
const path = require('path');
const fs = require('fs');
const BACKEND = path.join(__dirname, '..');
require(path.join(BACKEND, 'node_modules', 'dotenv')).config({ path: path.join(BACKEND, '.env') });
const pool = require(path.join(BACKEND, 'db'));

const APPLY = process.argv.includes('--apply');
const BY = (process.argv.find((a) => a.startsWith('--by=')) || '--by=1879').slice(5);
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'client-contracts.json'), 'utf8'));

const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const key = (s) => norm(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// Excel client -> names it may already be on file under (first match wins).
// No match: a new Customer is added under the Excel name.
const CUSTOMER_ALIAS = {
  'Anton': ['ANTON OILFIELD SERVICE (GROUP) LTD.', 'Anton'],
  'Coreline Engineering Services': ['Coreline Engineering Services', 'CORELINE ENGINEERING SERVICES (PRIVATE) LIMITED'],
  'Cougar Drilling Services (TAQA)': ['COUGAR DRILLING SOLUTIONS', 'Cougar Drilling Services (TAQA)'],
  'Giant Well Development Company Ltd': ['Giant Well Development Company Ltd'],
  'Integrated Well Services And Solution': ['INTEGRATED WELL SERVICES & SOLUTIONS', 'Integrated Well Services And Solutions', 'Integrated Well Services And Solution'],
  'Pakistan Oil Field Limited': ['PAKISTAN OILFIELD LIMITED', 'Pakistan Oil Field Limited'],
  'United Energy Pakistan Limited': ['UNITED ENERGY PAKISTAN LIMITED'],
  'United Energy Technical DMCC': ['TESPIRE DMCC (United Energy Technical)', 'United Energy Technical DMCC'],
  'Well Serve': ['WELL SERVE'],
};
const EQ_ALIAS = {
  'Non Destructive Testing': 'NDT',
  'Handling & Hoisting Tools': 'Handling/Hoisting Tools',
  'Miscellaneous (BHA, X-Over, Subs, Stabilizer)': 'Miscellaneous',
};
const STD_PREFERRED = { 'tubular': 'applicablestandard' };

function financialYearLabel() {
  const d = new Date(), y = d.getFullYear(), m = d.getMonth() + 1;
  const s = m >= 7 ? y : y - 1;
  return s + '-' + String(s + 1).slice(-2);
}

(async () => {
  const conn = await pool.getConnection();
  const log = { customers: [], equipment: [], standards: [], items: [], contracts: [], skipped: 0 };
  let fake = -1;
  const ins = async (sql, params) => (APPLY ? (await conn.query(sql, params))[0].insertId : fake--);
  try {
    if (APPLY) await conn.beginTransaction();

    /* ---- reference data as it stands ---- */
    const [customers] = await conn.query('SELECT id, name FROM erp_crm_customers');
    const [eqs] = await conn.query('SELECT id, name FROM erp_crm_equipment');
    const [stds] = await conn.query('SELECT id, equipment_id, name FROM erp_crm_standards');
    const [items] = await conn.query('SELECT id, standard_id, code, description FROM erp_crm_item_descriptions');
    const [recRows] = await conn.query("SELECT id, data, deleted_at FROM erp_records WHERE module = 'contracts'");
    const allIds = new Set(recRows.map((r) => r.id));
    const live = recRows.filter((r) => !r.deleted_at).map((r) => { try { return JSON.parse(r.data); } catch (e) { return null; } }).filter(Boolean);

    const year = new Date().getFullYear(), catPrefix = `SER-CAT-${year}/`;
    let catN = Math.max(0, ...items.filter((i) => (i.code || '').startsWith(catPrefix)).map((i) => +i.code.slice(catPrefix.length) || 0));
    const ctrPrefix = 'PTIS-CTR-' + financialYearLabel() + '-';
    const ctrRe = new RegExp('^' + ctrPrefix.replace(/[-]/g, '\\-') + '(\\d+)$');
    let ctrN = live.reduce((mx, r) => { const m = ctrRe.exec(r.no || ''); return m ? Math.max(mx, +m[1]) : mx; }, 0);
    const newId = () => { let id; do { id = 'ctr' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); } while (allIds.has(id)); allIds.add(id); return id; };

    /* ---- one client at a time ---- */
    for (const file of DATA) {
      // Customer
      const aliases = CUSTOMER_ALIAS[file.client] || [file.client];
      let cust = null;
      for (const a of aliases) { cust = customers.find((c) => key(c.name) === key(a)); if (cust) break; }
      if (!cust) {
        const name = file.client;
        const id = await ins("INSERT INTO erp_crm_customers (code, name, customer_type, status) VALUES (?,?,'Customer','Active')", [`TEMP-${Date.now()}-${fake}`, name]);
        if (APPLY) await conn.query('UPDATE erp_crm_customers SET code = ? WHERE id = ?', [`CUST-${String(id).padStart(4, '0')}`, id]);
        cust = { id, name }; customers.push(cust); log.customers.push(name);
      }
      const clientKeys = new Set([key(cust.name), ...aliases.map(key), key(file.client)]);
      const have = new Set();
      live.filter((r) => clientKeys.has(key(r.client))).forEach((r) => (r.pricelist || []).forEach((l) => have.add(key(l.code) + '|' + key(l.desc))));

      // Catalogue + lines
      const lines = [];
      for (const r of file.rows) {
        const eqName = EQ_ALIAS[r.cat] || r.cat;
        let eq = eqs.find((e) => key(e.name) === key(eqName));
        if (!eq) { eq = { id: await ins('INSERT INTO erp_crm_equipment (name) VALUES (?)', [eqName]), name: eqName }; eqs.push(eq); log.equipment.push(eqName); }
        const mine = stds.filter((s) => s.equipment_id === eq.id);
        const tk = key(r.type);
        const count = (s) => items.filter((i) => i.standard_id === s.id).length;
        let std = (STD_PREFERRED[key(eq.name)] && mine.find((s) => key(s.name) === STD_PREFERRED[key(eq.name)]))
          || mine.find((s) => key(s.name) === tk)
          || mine.find((s) => tk.length >= 6 && key(s.name).startsWith(tk))
          || mine.find((s) => items.some((i) => i.standard_id === s.id && key(i.description) === tk))
          || mine.find((s) => items.some((i) => i.standard_id === s.id && key(i.description).startsWith(tk)))
          || mine.slice().sort((a, b) => count(b) - count(a))[0];
        if (!std) { std = { id: await ins('INSERT INTO erp_crm_standards (equipment_id, name) VALUES (?,?)', [eq.id, eq.name]), equipment_id: eq.id, name: eq.name }; stds.push(std); log.standards.push(eq.name + ' > ' + std.name); }
        let it = items.find((i) => i.standard_id === std.id && key(i.description) === tk);
        if (!it) {
          const code = catPrefix + String(++catN).padStart(4, '0');
          it = { id: await ins('INSERT INTO erp_crm_item_descriptions (standard_id, description, code) VALUES (?,?,?)', [std.id, r.type, code]), standard_id: std.id, code, description: r.type };
          items.push(it); log.items.push(`${eq.name} > ${std.name} > ${r.type} [${code}]`);
        }
        if (have.has(key(r.code) + '|' + key(it.description))) { log.skipped++; continue; }
        lines.push({ code: r.code, eqName: eq.name, stdName: std.name, desc: it.description, unit: r.unit, qty: '', rate: r.rate, disc: '', rem: '', equipId: eq.id, stdId: std.id, itemDescId: it.id });
      }

      // Contracts
      const groups = [];
      if (file.groupBySection) {
        const by = new Map();
        lines.forEach((l) => { const s = String(l.code).split('.')[0]; if (!by.has(s)) by.set(s, []); by.get(s).push(l); });
        groups.push(...by.values());
      } else lines.forEach((l) => groups.push([l]));
      for (const g of groups) {
        const rec = { id: newId(), no: ctrPrefix + String(++ctrN).padStart(5, '0'), client: cust.name, status: 'Active', value: '', cur: file.cur, pricelist: g };
        if (APPLY) await conn.query('INSERT INTO erp_records (module, id, data, created_by, updated_by) VALUES (?,?,?,?,?)', ['contracts', rec.id, JSON.stringify(rec), BY, BY]);
        log.contracts.push(`${rec.no}  ${cust.name}  [${g.map((l) => l.code).join(' ')}]`);
      }
    }

    if (APPLY) await conn.commit();
    const show = (t, a, all) => { console.log(`${t}: ${a.length}`); (all ? a : a.slice(0, 400)).forEach((x) => console.log('   ' + x)); };
    console.log(APPLY ? '=== APPLIED ===' : '=== DRY RUN (nothing written; add --apply to write) ===');
    show('New customers', log.customers, 1);
    show('New equipment', log.equipment, 1);
    show('New standards', log.standards, 1);
    show('New item descriptions', log.items, 1);
    show('New contracts', log.contracts, 1);
    console.log('Lines already on file (skipped):', log.skipped);
  } catch (e) {
    if (APPLY) await conn.rollback();
    console.error('FAILED - nothing was written:', e.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end().catch(() => {});
  }
})();
