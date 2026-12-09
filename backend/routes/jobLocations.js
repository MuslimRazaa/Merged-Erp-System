/* ============================================================
   Locations (job_log_locations) — the one list of site / yard / office
   names. It is managed here, from the ERP (Inspection -> Add Location),
   and read by:
     - the JLR page's Location dropdown (ISO backend, GET /api/job-log/locations),
     - Stock Transactions' From / To location,
     - Work Orders' Location.
   The JLR page no longer adds names itself.

   GET    /api/job-locations            every signed-in user (the dropdowns)
          ?counts=1                     + how many JLR jobs use each name
   POST   /api/job-locations   {name}   administrator
   PUT    /api/job-locations/:id {name} administrator — a rename also renames
                                        it on the JLR jobs, Stock Transactions,
                                        Work Orders and Sub Locations that use it
   DELETE /api/job-locations/:id        administrator — the jobs that used it
                                        keep the name; it is just no longer offered
   ============================================================ */
'use strict';
const express = require('express');
const pool = require('../db');
const { requireAuth, audit } = require('./auth');

const router = express.Router();
router.use(requireAuth);

const isAdminTier = (role) => role === 'Administrator' || role === 'Sub Admin';
function requireAdmin(req, res, next) {
  if (!isAdminTier(req.erpUser.role)) return res.status(403).json({ error: 'Only an administrator can change locations.' });
  next();
}
// Express 4 does not catch a rejected promise on its own.
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
// Spaces and line breaks run together, ends trimmed.
const cleanName = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const badName = (n) => (!n ? 'Location name is required.' : n.length > 255 ? 'Location name is too long (255 characters at most).' : '');

async function tableExists(name) {
  const [r] = await pool.query(
    'SELECT COUNT(*) AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [name]);
  return r[0].c > 0;
}
async function byId(id) {
  const [r] = await pool.query('SELECT id, name FROM job_log_locations WHERE id = ?', [id]);
  return r[0] || null;
}
async function jobsUsing(name) {
  if (!(await tableExists('job_log_entries'))) return 0;
  const [r] = await pool.query('SELECT COUNT(*) AS c FROM job_log_entries WHERE BINARY location = BINARY ?', [name]);
  return r[0].c;
}

router.get('/', wrap(async (req, res) => {
  const counts = req.query.counts === '1' && (await tableExists('job_log_entries'));
  const [rows] = counts
    ? await pool.query(
      `SELECT l.id, l.name, COALESCE(u.n, 0) AS jobs
         FROM job_log_locations l
         LEFT JOIN (SELECT location, COUNT(*) AS n FROM job_log_entries GROUP BY location) u ON u.location = l.name
        ORDER BY l.name ASC`)
    : await pool.query('SELECT id, name FROM job_log_locations ORDER BY name ASC');
  res.json(rows.map((r) => (counts ? { id: r.id, name: r.name, jobs: Number(r.jobs) || 0 } : { id: r.id, name: r.name })));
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
      const [r] = await conn.query('UPDATE job_log_entries SET location = ? WHERE BINARY location = BINARY ?', [name, old.name]);
      renamed.jobs = r.affectedRows;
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
  await audit(req.erpUser.employeeId, 'location-deleted', old.name);
  res.json({ ok: true, id: old.id, name: old.name, jobs: await jobsUsing(old.name) });
}));

module.exports = router;
