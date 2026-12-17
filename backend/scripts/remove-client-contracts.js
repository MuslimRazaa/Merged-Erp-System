/* Undo scripts/import-client-contracts.js: take the clients' Excel contracts
   back out, and the Service Catalogue entries that import added for them.

   Usage (from the backend folder):
     node scripts/remove-client-contracts.js            dry run - shows what would go
     node scripts/remove-client-contracts.js --apply    really removes it
   Options:
     --by=1878            who the import ran as (comma list allowed)
     --from=SER-CAT-2026/0726   first Item Description code the import made
     --since=2026-12-14   Equipment made before this date is never removed

   What is touched, and only when ALL its conditions hold:
     Contract          id made by the import ("ctr..."), created by --by, client is one of
                       the clients in client-contracts.json. Soft-deleted (deleted_at), so it
                       can be brought back. Kept if a Work Order uses its contract no.
     Item Description  used on a removed contract, code at or after --from, its name is
                       an Excel "Equipment Type", and nothing else uses it (other contracts,
                       quotations, services).
     Standard          named like its Equipment (how the import names them), empty once the
                       items above are gone, and nothing else uses it.
     Equipment         name is an Excel "Category", made on/after --since, no Standard left,
                       and nothing else uses it.
   Customers are never touched. Everything already there before the import stays: the import
   only ever added rows, and every row it re-used fails one of the conditions above.

   The dry run does the same work inside a transaction and rolls it back, so its counts are
   exactly what --apply will do. */
const path = require('path');
const fs = require('fs');
const BACKEND = path.join(__dirname, '..');
require(path.join(BACKEND, 'node_modules', 'dotenv')).config({ path: path.join(BACKEND, '.env') });
const pool = require(path.join(BACKEND, 'db'));

const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
const APPLY = process.argv.includes('--apply');
const BY = new Set(arg('by', '1878').split(',').map((s) => s.trim()).filter(Boolean));
const FROM = arg('from', 'SER-CAT-2026/0726');
const SINCE = arg('since', '2026-12-14');
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'client-contracts.json'), 'utf8'));

const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const key = (s) => norm(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// keep in step with import-client-contracts.js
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
  'Sprint Oil & Gas Services': ['SPRINT OIL & GAS SERVICES', 'Sprint Oil & Gas Services'],
};
const EQ_ALIAS = {
  'Non Destructive Testing': 'NDT',
  'Handling & Hoisting Tools': 'Handling/Hoisting Tools',
  'Miscellaneous (BHA, X-Over, Subs, Stabilizer)': 'Miscellaneous',
};

// "SER-CAT-2026/0726" -> comparable; other years / shapes never count as the import's
const fromM = /^(.*\/)(\d+)$/.exec(FROM);
if (!fromM) { console.error('--from must look like SER-CAT-2026/0726'); process.exit(1); }
const madeByImport = (code) => {
  const s = String(code || '');
  return s.startsWith(fromM[1]) && /^\d+$/.test(s.slice(fromM[1].length)) && +s.slice(fromM[1].length) >= +fromM[2];
};

(async () => {
  const conn = await pool.getConnection();
  const out = { contracts: [], keptWo: [], keptOther: [], items: [], itemsKept: [], standards: [], equipment: [] };
  try {
    await conn.beginTransaction();

    /* ---- Excel side ---- */
    const clientKeys = new Set();
    const excelTypes = new Set(), excelCats = new Set();
    for (const f of DATA) {
      clientKeys.add(key(f.client));
      (CUSTOMER_ALIAS[f.client] || []).forEach((a) => clientKeys.add(key(a)));
      f.rows.forEach((r) => { excelTypes.add(key(r.type)); excelCats.add(key(EQ_ALIAS[r.cat] || r.cat)); });
    }

    /* ---- contracts ---- */
    const [recRows] = await conn.query("SELECT id, data, created_by FROM erp_records WHERE module = 'contracts' AND deleted_at IS NULL");
    const parse = (r) => { try { return typeof r.data === 'string' ? JSON.parse(r.data) : r.data; } catch (e) { return null; } };
    const [woRows] = await conn.query("SELECT data FROM erp_records WHERE module = 'workorders' AND deleted_at IS NULL");
    const woContracts = new Set(woRows.map(parse).filter(Boolean).map((w) => String(w.contract || (w.fields && w.fields.contract) || '')).filter(Boolean));

    const removeIds = new Set();
    const remaining = [];
    for (const r of recRows) {
      const c = parse(r);
      if (!c) continue;
      const fromImport = /^ctr[0-9a-z]{8,}$/.test(r.id) && BY.has(String(r.created_by)) && clientKeys.has(key(c.client));
      if (!fromImport) { remaining.push(c); continue; }
      const lines = (c.pricelist || []).map((l) => l && l.code).filter(Boolean).join(' ');
      if (woContracts.has(String(c.no))) { out.keptWo.push(`${c.no}  ${c.client}  [${lines}]`); remaining.push(c); continue; }
      const fromExcel = (c.pricelist || []).every((l) => l && excelTypes.has(key(l.desc)));
      if (!fromExcel) { out.keptOther.push(`${c.no}  ${c.client}  [${lines}]  (lines changed after import - check by hand)`); remaining.push(c); continue; }
      removeIds.add(r.id);
      out.contracts.push({ id: r.id, c });
    }
    for (const x of out.contracts) {
      await conn.query("UPDATE erp_records SET deleted_at = NOW() WHERE module = 'contracts' AND id = ? AND deleted_at IS NULL", [x.id]);
    }

    /* ---- what is still in use elsewhere ---- */
    const used = { item: new Set(), std: new Set(), eq: new Set() };
    remaining.forEach((c) => (c.pricelist || []).forEach((l) => {
      if (!l) return;
      if (l.itemDescId != null) used.item.add(String(l.itemDescId));
      if (l.stdId != null) used.std.add(String(l.stdId));
      if (l.equipId != null) used.eq.add(String(l.equipId));
    }));
    for (const t of ['erp_crm_quotation_items', 'erp_crm_services']) {
      const [rows] = await conn.query(`SELECT equipment_id, standard_id, item_description_id FROM ${t}`);
      rows.forEach((r) => {
        if (r.item_description_id != null) used.item.add(String(r.item_description_id));
        if (r.standard_id != null) used.std.add(String(r.standard_id));
        if (r.equipment_id != null) used.eq.add(String(r.equipment_id));
      });
    }

    /* ---- item descriptions ---- */
    const [eqs] = await conn.query('SELECT id, name, created_at FROM erp_crm_equipment');
    const [stds] = await conn.query('SELECT id, equipment_id, name FROM erp_crm_standards');
    const [items] = await conn.query('SELECT id, standard_id, code, description FROM erp_crm_item_descriptions');
    const eqById = new Map(eqs.map((e) => [String(e.id), e]));
    const stdById = new Map(stds.map((s) => [String(s.id), s]));
    const label = (it) => { const s = stdById.get(String(it.standard_id)) || {}; const e = eqById.get(String(s.equipment_id)) || {}; return `${e.name} > ${s.name} > ${it.description} [${it.code}]`; };

    const onRemoved = new Set();
    out.contracts.forEach((x) => (x.c.pricelist || []).forEach((l) => l && l.itemDescId != null && onRemoved.add(String(l.itemDescId))));
    const goneItems = new Set();
    for (const it of items) {
      if (!onRemoved.has(String(it.id))) continue;
      if (!madeByImport(it.code) || !excelTypes.has(key(it.description))) continue;   // was there before the import
      if (used.item.has(String(it.id))) { out.itemsKept.push(label(it) + '  (still used elsewhere)'); continue; }
      out.items.push(label(it));
      goneItems.add(String(it.id));
    }
    if (goneItems.size) await conn.query(`DELETE FROM erp_crm_item_descriptions WHERE id IN (${[...goneItems].map(() => '?').join(',')})`, [...goneItems]);

    /* ---- standards, then equipment, the import made and that are now empty ---- */
    const left = items.filter((i) => !goneItems.has(String(i.id)));
    const sinceT = new Date(SINCE + 'T00:00:00').getTime();
    const newEq = (e) => e && excelCats.has(key(e.name)) && e.created_at && new Date(e.created_at).getTime() >= sinceT;
    const goneStds = new Set();
    for (const s of stds) {
      const e = eqById.get(String(s.equipment_id));
      if (!newEq(e) || key(s.name) !== key(e.name)) continue;
      if (left.some((i) => String(i.standard_id) === String(s.id)) || used.std.has(String(s.id))) continue;
      goneStds.add(String(s.id));
      out.standards.push(`${e.name} > ${s.name}`);
    }
    if (goneStds.size) await conn.query(`DELETE FROM erp_crm_standards WHERE id IN (${[...goneStds].map(() => '?').join(',')})`, [...goneStds]);
    const leftStds = stds.filter((s) => !goneStds.has(String(s.id)));
    const goneEqs = [];
    for (const e of eqs) {
      if (!newEq(e) || leftStds.some((s) => String(s.equipment_id) === String(e.id)) || used.eq.has(String(e.id))) continue;
      goneEqs.push(String(e.id));
      out.equipment.push(e.name);
    }
    if (goneEqs.length) await conn.query(`DELETE FROM erp_crm_equipment WHERE id IN (${goneEqs.map(() => '?').join(',')})`, goneEqs);

    if (APPLY) await conn.commit(); else await conn.rollback();

    const show = (t, a) => { console.log(`${t}: ${a.length}`); a.forEach((x) => console.log('   ' + x)); };
    console.log(APPLY ? '=== APPLIED ===' : '=== DRY RUN (nothing changed; add --apply to remove) ===');
    const byClient = {};
    out.contracts.forEach((x) => { byClient[x.c.client] = (byClient[x.c.client] || 0) + 1; });
    console.log(`Contracts removed: ${out.contracts.length}`);
    Object.entries(byClient).forEach(([k, n]) => console.log(`   ${k}: ${n}`));
    show('Contracts KEPT - used by a Work Order', out.keptWo);
    show('Contracts KEPT - lines changed after import', out.keptOther);
    show('Item descriptions removed', out.items);
    show('Item descriptions KEPT - still used', out.itemsKept);
    show('Standards removed', out.standards);
    show('Equipment removed', out.equipment);
    console.log('Customers: not touched.');
  } catch (e) {
    await conn.rollback().catch(() => {});
    console.error('FAILED - nothing was changed:', e.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end().catch(() => {});
  }
})();
