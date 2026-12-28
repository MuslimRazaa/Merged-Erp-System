/* ============================================================
   Forgot password, from the login page:
     POST /api/auth/forgot         { employeeId, email }        -> emails a 4-digit code
     POST /api/auth/forgot/verify  { employeeId, email, code }  -> { token }
     POST /api/auth/forgot/reset   { token, password }          -> the new password is set

   The password is the shared one in `employees`, so this changes the ISO
   portal's sign-in as well.

   Four digits are only ten thousand guesses, so the limits are what make
   this safe. Do not loosen them without making the code longer:
     - a code lasts 10 minutes, takes 3 tries, and works once;
     - 3 codes an hour and 5 a day for one ID + email.
   They are kept in the database, so a restart does not reset them.

   Nobody signed out may learn whether an ID or an email exists: a wrong
   pair is counted, answered and limited exactly like a right one. It just
   never gets an email.
   ============================================================ */
'use strict';
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../db');
const sso = require('../sso');
const pwVault = require('../pwVault');
const { sendMail, mailConfigured } = require('../mailer');
const { audit, weakPassword, clearLoginFails } = require('./auth');

const router = express.Router();
const CODE_MIN = 10, TRIES = 3, PER_HOUR = 3, PER_DAY = 5, TOKEN_MIN = 15;

const sha = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
// Keyed, so a copy of the table does not give the codes away.
const codeHash = (key, salt, code) =>
  crypto.createHmac('sha256', process.env.JWT_KEY || 'dev').update([key, salt, code].join('|')).digest('hex');

function read(req) {
  const id = String((req.body && req.body.employeeId) || '').trim().slice(0, 255);
  const email = String((req.body && req.body.email) || '').trim().toLowerCase().slice(0, 255);
  return { id, email, key: sha(id.toLowerCase() + '|' + email) };
}
const failed = (res, where) => (err) => {
  console.error('[forgot] ' + where + ':', err.message);
  if (!res.headersSent) res.status(500).json({ error: 'Something went wrong. Please try again.' });
};
const later = (what) => (err) => console.error('[forgot] ' + what + ':', err.message);

router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

router.post('/', (req, res) => {
  (async () => {
    const { id, email, key } = read(req);
    if (!id) return res.status(400).json({ error: 'Enter your Employee ID.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (!mailConfigured()) return res.status(503).json({ error: 'Email is not set up on this server. Ask your ERP administrator to reset your password.' });

    const [[n]] = await pool.query(
      `SELECT COUNT(*) AS day, COALESCE(SUM(created_at > NOW() - INTERVAL 1 HOUR), 0) AS hour
       FROM erp_password_resets WHERE reset_key = ? AND created_at > NOW() - INTERVAL 1 DAY`, [key]);
    if (+n.hour >= PER_HOUR || +n.day >= PER_DAY) {
      return res.status(429).json({ error: 'Too many codes requested. Try again later, or ask your ERP administrator.' });
    }

    const [rows] = await pool.query('SELECT id, employee_id, full_name, email, status FROM employees WHERE employee_id = ?', [id]);
    const e = rows.find((r) => r.status !== 'Inactive' && String(r.email || '').trim().toLowerCase() === email) || null;
    const code = String(crypto.randomInt(0, 10000)).padStart(4, '0');
    const salt = crypto.randomBytes(16).toString('hex');
    await pool.query('INSERT INTO erp_password_resets (reset_key, employee_id, salt, code_hash) VALUES (?,?,?,?)',
      [key, e ? e.id : null, salt, codeHash(key, salt, code)]);
    res.json({ ok: true, minutes: CODE_MIN });

    // After the answer: waiting for the mail server would show which pairs are real.
    if (e) {
      audit(e.employee_id, 'password-reset-code', e.employee_id);
      sendMail({
        to: e.email,
        subject: 'Your Premier ERP password reset code',
        text: `Dear ${e.full_name || e.employee_id},\n\nYour password reset code is: ${code}\n\nIt works for ${CODE_MIN} minutes. Do not share it with anyone; PTIS staff will never ask you for it.\n\nIf you did not ask for this, ignore this email. Your password has not changed.\n\nThis is a system-generated email.`,
      }).catch(later('could not email the code'));
    }
    pool.query('DELETE FROM erp_password_resets WHERE created_at < NOW() - INTERVAL 7 DAY').catch(later('tidy'));
  })().catch(failed(res, 'request'));
});

router.post('/verify', (req, res) => {
  (async () => {
    const { key } = read(req);
    const code = String((req.body && req.body.code) || '').trim();
    if (!/^\d{4}$/.test(code)) return res.status(400).json({ error: 'Enter the 4-digit code from the email.' });
    // Only the newest code counts: asking for another one cancels the last.
    const [[r]] = await pool.query(
      `SELECT id, employee_id, salt, code_hash, created_at > NOW() - INTERVAL ? MINUTE AS fresh
       FROM erp_password_resets WHERE reset_key = ? ORDER BY id DESC LIMIT 1`, [CODE_MIN, key]);
    const over = () => res.status(400).json({ error: 'This code has expired. Request a new one.', expired: true });
    if (!r || !r.fresh || !r.code_hash) return over();
    // The try is spent before the code is looked at, so guesses sent together cannot share one.
    const [spent] = await pool.query('UPDATE erp_password_resets SET tries = tries + 1 WHERE id = ? AND tries < ? AND code_hash IS NOT NULL', [r.id, TRIES]);
    if (!spent.affectedRows) return over();
    const right = crypto.timingSafeEqual(Buffer.from(codeHash(key, r.salt, code)), Buffer.from(r.code_hash));
    if (!right || !r.employee_id) {
      const [[t]] = await pool.query('SELECT tries FROM erp_password_resets WHERE id = ?', [r.id]);
      const left = TRIES - t.tries;
      if (left <= 0) return res.status(400).json({ error: 'Wrong code, and no tries are left. Request a new one.', expired: true });
      return res.status(400).json({ error: `Wrong code. ${left} ${left === 1 ? 'try' : 'tries'} left.` });
    }
    const token = crypto.randomBytes(32).toString('hex');
    const [took] = await pool.query(
      'UPDATE erp_password_resets SET code_hash = NULL, token_hash = ?, verified_at = NOW() WHERE id = ? AND code_hash IS NOT NULL', [sha(token), r.id]);
    if (!took.affectedRows) return over();
    const [[role]] = await pool.query("SELECT COUNT(*) AS n FROM erp_employee_roles WHERE employee_id = ? AND active = 1 AND role = 'Super Admin'", [r.employee_id]);
    res.json({ token, superAdmin: role.n > 0 });
  })().catch(failed(res, 'verify'));
});

router.post('/reset', (req, res) => {
  (async () => {
    const token = String((req.body && req.body.token) || '');
    const password = String((req.body && req.body.password) || '');
    const weak = weakPassword(password);
    if (weak) return res.status(400).json({ error: weak });
    const [[r]] = await pool.query(
      `SELECT p.id AS reset_id, e.id, e.employee_id, e.full_name, e.email, e.password, x.role
       FROM erp_password_resets p JOIN employees e ON e.id = p.employee_id
       LEFT JOIN erp_employee_roles x ON x.employee_id = e.id AND x.active = 1
       WHERE p.token_hash = ? AND p.used_at IS NULL AND p.verified_at > NOW() - INTERVAL ? MINUTE
         AND (e.status IS NULL OR e.status <> 'Inactive')`, [sha(token), TOKEN_MIN]);
    const over = () => res.status(400).json({ error: 'This took too long. Please start again.', expired: true });
    if (!r) return over();
    // Same rule as the first-login form (see pwVault.js).
    if (r.role !== 'Super Admin' && req.body.acknowledged !== true) {
      return res.status(400).json({ error: 'Please confirm you have read the notice about password visibility.' });
    }
    if (await bcrypt.compare(password, r.password || '').catch(() => false)) {
      return res.status(400).json({ error: 'Choose a new password, different from your current one.' });
    }
    const hash = await bcrypt.hash(password, 10);
    const [took] = await pool.query('UPDATE erp_password_resets SET used_at = NOW() WHERE id = ? AND used_at IS NULL', [r.reset_id]);
    if (!took.affectedRows) return over();
    await pool.query('UPDATE employees SET password = ? WHERE id = ?', [hash, r.id]);

    // The password is changed from here on; what follows must not report otherwise.
    await pwVault.store(r.id, password, { mustChange: false, setBy: r.employee_id }).catch(later('vault copy'));
    // Whoever was signed in with the old password, in either app, is signed out.
    await sso.ensureTable()
      .then(() => pool.query('UPDATE sso_sessions SET revoked_at = NOW() WHERE employee_pk = ? AND revoked_at IS NULL', [r.id]))
      .catch(later('sign out other sessions'));
    clearLoginFails(r.employee_id);
    await audit(r.employee_id, 'password-reset', r.employee_id);
    res.json({ ok: true, employeeId: r.employee_id });
    sendMail({
      to: r.email,
      subject: 'Your Premier ERP password was changed',
      text: `Dear ${r.full_name || r.employee_id},\n\nThe password for your ERP and ISO portal account was just changed.\n\nIf this was not you, contact your ERP administrator immediately.\n\nThis is a system-generated email.`,
    }).catch(later('could not email the confirmation'));
  })().catch(failed(res, 'reset'));
});

module.exports = router;
