/* ============================================================
   Locations (job_log_locations) — the one list of site / yard / office
   names. It is managed here, from the ERP (Inspection -> Add Location),
   and read by:
     - the JLR page's Location dropdown (ISO backend, GET /api/job-log/locations),
       which offers every location and every "Location | Sub Location" pair,
     - Stock Transactions' From / To location,
     - Work Orders' Location (and, from the Sub Locations register, Sub Location).
   The JLR page no longer adds names itself.

   Sub Locations are the ERP's register (erp_records, module 'insplocs':
   { loc, subloc }). A JLR job saves its place as "Location" or
   "Location | Sub Location" (SEP below).

   GET    /api/job-locations            every signed-in user (the dropdowns)
          ?counts=1                     + JLR jobs per location (jobs: all of them,
                                          plainJobs: just "Location", subJobs: per sub)
   POST   /api/job-locations   {name}   administrator
   POST   /api/job-locations/import     administrator — { rows: [{ location, sub }], dryRun }
                                        adds the locations and sub locations not there yet
                                        form: true = one entry from the Add Location form
   PUT    /api/job-locations/:id {name} administrator — a rename also renames it on the
                                        JLR jobs, Stock Transactions, Work Orders and
                                        Sub Locations that use it
   DELETE /api/job-locations/:id        administrator — the jobs that used it keep the
                                        name; it and its sub locations are no longer offered
   ============================================================ */
'use strict';
const crypto = require('crypto');
const express = require('express');
const pool = require('../db');
const { requireAuth, audit } = require('./auth');

const router = express.Router();
router.use(requireAuth);

const SEP = ' | ';
const isAdminTier = (role) => role === 'Administrator' || role === 'Sub Admin';
function requireAdmin(req, res, next) {
  if (!isAdminTier(req.erpUser.role)) return res.status(403).json({ error: 'Only an administrator can change locations.' });
  next();
}
// Express 4 does not catch a rejected promise on its own.
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
// Spaces and line breaks run together, ends trimmed.
const cleanName = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const badName = (n) => (!n ? 'Location name is required.'
  : n.length > 255 ? 'Location name is too long (255 characters at most).'
    : n.includes('|') ? 'A location name cannot contain "|" (it separates Location and Sub Location on JLR jobs).' : '');
const lc = (s) => String(s || '').toLowerCase();

async function tableExists(name) {
  const [r] = await pool.query(
    'SELECT COUNT(*) AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [name]);
  return r[0].c > 0;
}
async function byId(id) {
  const [r] = await pool.query('SELECT id, name FROM job_log_locations WHERE id = ?', [id]);
  return r[0] || null;
}
// "Location" or "Location | Sub" on JLR jobs, exact (case-sensitive) on the location part.
const JOBS_WHERE = '(BINARY location = BINARY ? OR BINARY LEFT(location, CHAR_LENGTH(?) + 3) = BINARY CONCAT(?, \' | \'))';
async function jobsUsing(name) {
  if (!(await tableExists('job_log_entries'))) return 0;
  const [r] = await pool.query(`SELECT COUNT(*) AS c FROM job_log_entries WHERE ${JOBS_WHERE}`, [name, name, name]);
  return r[0].c;
}
async function subLocations() {
  const [rows] = await pool.query(`SELECT id, data FROM erp_records WHERE module = 'insplocs' AND deleted_at IS NULL`);
  return rows.map((r) => { try { const d = JSON.parse(r.data); return { id: r.id, loc: cleanName(d.loc), subloc: cleanName(d.subloc) }; } catch (e) { return null; } })
    .filter((r) => r && r.loc && r.subloc);
}

router.get('/', wrap(async (req, res) => {
  const [rows] = await pool.query('SELECT id, name FROM job_log_locations ORDER BY name ASC');
  if (req.query.counts !== '1') return res.json(rows.map((r) => ({ id: r.id, name: r.name })));
  // JLR jobs per place, then per location: "Location" alone, and each "Location | Sub".
  const plain = new Map(), subs = new Map();
  if (await tableExists('job_log_entries')) {
    const [used] = await pool.query(`SELECT location, COUNT(*) AS n FROM job_log_entries WHERE location IS NOT NULL AND location <> '' GROUP BY location`);
    for (const u of used) {
      const loc = String(u.location), n = Number(u.n) || 0, at = loc.indexOf(SEP);
      if (at < 0) { plain.set(lc(loc.trim()), (plain.get(lc(loc.trim())) || 0) + n); continue; }
      const key = lc(loc.slice(0, at).trim()), sub = loc.slice(at + SEP.length).trim();
      if (!subs.has(key)) subs.set(key, {});
      const m = subs.get(key); m[lc(sub)] = (m[lc(sub)] || 0) + n;
    }
  }
  res.json(rows.map((r) => {
    const p = plain.get(lc(r.name)) || 0, s = subs.get(lc(r.name)) || {};
    const subTotal = Object.values(s).reduce((a, b) => a + b, 0);
    return { id: r.id, name: r.name, jobs: p + subTotal, plainJobs: p, subJobs: s };
  }));
}));

router.post('/', requireAdmin, wrap(async (req, res) => {
  const name = cleanName(req.body && req.body.name);
  const bad = badName(name);
  if (bad) return res.status(400).json({ error: bad });
  try {
    const [r] = await pool.query('INSERT INTO job_log_locations (name) VALUES (?)', [name]);
    await audit(req.erpUser.employeeId, 'location-added', name);
    res.status(201).json({ id: r.insertId, name, jobs: await jobsUsing(name) });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: `"${name}" is already in the list.` });
    throw e;
  }
}));

/* Import: rows of { location, sub }. Each location not in the list yet is
   added; each (location, sub location) pair not in the Sub Locations register
   yet is added under it. Names already there (any case) are reused as they
   are spelt in the list. dryRun: count only, change nothing. */
router.post('/import', requireAdmin, wrap(async (req, res) => {
  const input = Array.isArray(req.body && req.body.rows) ? req.body.rows : null;
  if (!input) return res.status(400).json({ error: 'rows is required.' });
  if (input.length > 20000) return res.status(400).json({ error: 'Too many rows (20,000 at most).' });
  const [locRows] = await pool.query('SELECT name FROM job_log_locations');
  const locByKey = new Map(locRows.map((r) => [lc(r.name), r.name]));
  const subKeys = new Set((await subLocations()).map((s) => lc(s.loc) + '\u0000' + lc(s.subloc)));
  const newLocs = [], newSubs = [], problems = [];
  let rowsWithLocation = 0;
  input.forEach((row, i) => {
    const loc = cleanName(row && row.location), sub = cleanName(row && row.sub);
    if (!loc) { if (sub) problems.push({ row: i + 1, error: 'Sub Location without a Location' }); return; }
    const bad = badName(loc);
    if (bad) { problems.push({ row: i + 1, error: bad }); return; }
    if (sub && (sub.length > 255 || sub.includes('|'))) { problems.push({ row: i + 1, error: 'Sub Location is too long or contains "|"' }); return; }
    rowsWithLocation++;
    let name = locByKey.get(lc(loc));
    if (!name) { name = loc; locByKey.set(lc(loc), loc); newLocs.push(loc); }
    if (sub) {
      const key = lc(name) + '\u0000' + lc(sub);
      if (!subKeys.has(key)) { subKeys.add(key); newSubs.push({ loc: name, subloc: sub }); }
    }
  });
  const summary = {
    rows: input.length, rowsWithLocation,
    newLocations: newLocs.length, newSubLocations: newSubs.length,
    problems: problems.slice(0, 50), problemCount: problems.length,
    sampleLocations: newLocs.slice(0, 15), sampleSubLocations: newSubs.slice(0, 15),
  };
  if (req.body.dryRun) return res.json({ dryRun: true, ...summary });
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (let i = 0; i < newLocs.length; i += 500) {
      const part = newLocs.slice(i, i + 500);
      await conn.query(`INSERT IGNORE INTO job_log_locations (name) VALUES ${part.map(() => '(?)').join(',')}`, part);
    }
    for (let i = 0; i < newSubs.length; i += 500) {
      const part = newSubs.slice(i, i + 500).map((s) => {
        const id = 'isl' + crypto.randomBytes(8).toString('hex');
        return [id, JSON.stringify({ id, loc: s.loc, subloc: s.subloc }), req.erpUser.employeeId, req.erpUser.employeeId];
      });
      await conn.query(
        `INSERT INTO erp_records (module, id, data, created_by, updated_by) VALUES ${part.map(() => "('insplocs', ?, ?, ?, ?)").join(',')}`,
        part.flat());
    }
    await conn.commit();
  } catch (e) {
    try { await conn.rollback(); } catch (_) { /* already rolled back */ }
    throw e;
  } finally {
    conn.release();
  }
  if (!req.body.form) await audit(req.erpUser.employeeId, 'locations-imported', `${newLocs.length} location(s), ${newSubs.length} sub location(s)`);
  else if (newLocs.length || newSubs.length) await audit(req.erpUser.employeeId, 'location-added', newSubs.length ? newSubs[0].loc + SEP + newSubs[0].subloc : newLocs[0]);
  res.json({ dryRun: false, ...summary });
}));

router.put('/:id', requireAdmin, wrap(async (req, res) => {
  const old = await byId(req.params.id);
  if (!old) return res.status(404).json({ error: 'Location not found.' });
  const name = cleanName(req.body && req.body.name);
  const bad = badName(name);
  if (bad) return res.status(400).json({ error: bad });
  if (name === old.name) return res.json({ id: old.id, name, jobs: await jobsUsing(name), renamed: {} });
  const conn = await pool.getConnection();
  const renamed = { jobs: 0, stock: 0, workorders: 0, sublocations: 0 };
  try {
    await conn.beginTransaction();
    try {
      await conn.query('UPDATE job_log_locations SET name = ? WHERE id = ?', [name, old.id]);
    } catch (e) {
      await conn.rollback();
      if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: `"${name}" is already in the list.` });
      throw e;
    }
    // Exact (case-sensitive) matches only: "HAYAT-1" typed on some old job is not "Hayat-1".
    if (await tableExists('job_log_entries')) {
      const [r1] = await conn.query('UPDATE job_log_entries SET location = ? WHERE BINARY location = BINARY ?', [name, old.name]);
      const [r2] = await conn.query(
        `UPDATE job_log_entries SET location = CONCAT(?, SUBSTRING(location, CHAR_LENGTH(?) + 1))
          WHERE BINARY LEFT(location, CHAR_LENGTH(?) + 3) = BINARY CONCAT(?, ' | ')`, [name, old.name, old.name, old.name]);
      renamed.jobs = r1.affectedRows + r2.affectedRows;
    }
    const jsonRename = async (module, path) => {
      const [r] = await conn.query(
        `UPDATE erp_records SET data = JSON_SET(data, '$.${path}', ?)
          WHERE module = ? AND BINARY JSON_UNQUOTE(JSON_EXTRACT(data, '$.${path}')) = BINARY ?`, [name, module, old.name]);
      return r.affectedRows;
    };
    renamed.stock = (await jsonRename('stockmoves', 'from')) + (await jsonRename('stockmoves', 'to'));
    renamed.workorders = await jsonRename('workorders', 'loc');
    renamed.sublocations = await jsonRename('insplocs', 'loc');
    await conn.commit();
  } catch (e) {
    try { await conn.rollback(); } catch (_) { /* already rolled back */ }
    throw e;
  } finally {
    conn.release();
  }
  await audit(req.erpUser.employeeId, 'location-renamed', `${old.name} -> ${name}`);
  res.json({ id: old.id, name, jobs: await jobsUsing(name), renamed });
}));

router.delete('/:id', requireAdmin, wrap(async (req, res) => {
  const old = await byId(req.params.id);
  if (!old) return res.status(404).json({ error: 'Location not found.' });
  await pool.query('DELETE FROM job_log_locations WHERE id = ?', [old.id]);
  // Its sub locations go with it (soft delete, like any register row).
  const [s] = await pool.query(
    `UPDATE erp_records SET deleted_at = NOW() WHERE module = 'insplocs' AND deleted_at IS NULL
        AND LOWER(TRIM(JSON_UNQUOTE(JSON_EXTRACT(data, '$.loc')))) = LOWER(?)`, [old.name]);
  await audit(req.erpUser.employeeId, 'location-deleted', old.name + (s.affectedRows ? ` (+${s.affectedRows} sub location(s))` : ''));
  res.json({ ok: true, id: old.id, name: old.name, jobs: await jobsUsing(old.name), subLocationsRemoved: s.affectedRows });
}));

module.exports = router;
