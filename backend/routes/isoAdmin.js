/* ============================================================
   The ISO portal's admin password (Administration > ISO Admin Password).
   Super Admin only.
     GET /api/iso-admin-password              who changed it last, and when
     PUT /api/iso-admin-password { password } a new one

   Only its bcrypt hash is kept, in iso_admin_login (made by migrate.js).
   The ISO server reads the same row at every admin sign-in and signs its
   admin cookies with it, so a change also ends every open ISO admin session.
   ============================================================ */
'use strict';
const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../db');
const { requireAuth, audit, weakPassword } = require('./auth');

const router = express.Router();

router.use(requireAuth, (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (req.erpUser.role !== 'Super Admin') return res.status(403).json({ error: 'Super Admin only.' });
  next();
});
const failed = (res, what) => (err) => {
  console.error('[iso-admin] ' + what + ':', err.message);
  if (!res.headersSent) res.status(500).json({ error: 'Something went wrong. Please try again.' });
};

const status = async () => {
  const [[row]] = await pool.query('SELECT is_starting, changed_by, changed_at FROM iso_admin_login WHERE id = 1');
  return row
    ? { set: true, starting: !!row.is_starting, by: row.changed_by || '', at: row.changed_at }
    : { set: false, starting: false, by: '', at: null };
};

router.get('/', (req, res) => {
  status().then((s) => res.json(s)).catch(failed(res, 'read'));
});

router.put('/', (req, res) => {
  (async () => {
    const password = String((req.body && req.body.password) || '');
    const weak = weakPassword(password);
    if (weak) return res.status(400).json({ error: weak });
    const [[now]] = await pool.query('SELECT password_hash FROM iso_admin_login WHERE id = 1');
    if (now && await bcrypt.compare(password, now.password_hash)) {
      return res.status(400).json({ error: 'That is already the password. Choose a different one.' });
    }
    const by = req.erpUser.employeeId + ' — ' + req.erpUser.name;
    await pool.query(
      `INSERT INTO iso_admin_login (id, password_hash, is_starting, changed_by, changed_at) VALUES (1, ?, 0, ?, NOW())
       ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), is_starting = 0, changed_by = VALUES(changed_by), changed_at = NOW()`,
      [await bcrypt.hash(password, 10), by]);
    await audit(req.erpUser.employeeId, 'iso-admin-password', 'changed');
    res.json(await status());
  })().catch(failed(res, 'change'));
});

module.exports = router;
