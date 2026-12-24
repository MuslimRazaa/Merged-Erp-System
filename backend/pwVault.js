/* ============================================================
   Password vault.

   The login password itself stays a one-way bcrypt hash in the shared
   `employees` table (that is what ERP and ISO both check). Next to it the
   ERP keeps an AES-256-GCM encrypted copy in erp_password_vault, so a
   Super Admin / Administrator / Sub Admin can look an employee's password
   up (Administration > Users & Roles).

   - Every user is asked to set a new password on their first ERP login
     (must_change = 1, or no vault row yet). The form warns them that admins
     can see it, so they don't reuse a password from another account.
   - A Super Admin's password is never kept here (enc is NULL), so nobody
     can ever see it.
   - Key: PASSWORD_VAULT_KEY in .env (any long random string). If it is not
     set, a key derived from JWT_KEY is used. Changing either key makes the
     stored copies unreadable (admins then see "cannot be read" until the
     employee sets a new password).
   ============================================================ */
'use strict';
const crypto = require('crypto');
const pool = require('./db');

function key() {
  const base = process.env.PASSWORD_VAULT_KEY || ('pw-vault:' + (process.env.JWT_KEY || ''));
  return crypto.createHash('sha256').update(base).digest();
}

function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}

function decrypt(blob) {
  const [iv, tag, enc] = String(blob || '').split('.').map((s) => Buffer.from(s, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

async function roleOf(employeePk) {
  const [r] = await pool.query('SELECT role FROM erp_employee_roles WHERE employee_id = ? AND active = 1', [employeePk]);
  return r.length ? r[0].role : null;
}

// Keep a copy of `plain` for this employee. mustChange = 1 when someone else
// (HR / admin) set it, so the employee picks their own at the next login.
async function store(employeePk, plain, { mustChange, setBy }) {
  const enc = (await roleOf(employeePk)) === 'Super Admin' ? null : encrypt(plain);
  await pool.query(
    `INSERT INTO erp_password_vault (employee_id, enc, must_change, set_by, set_at) VALUES (?,?,?,?,NOW())
     ON DUPLICATE KEY UPDATE enc = VALUES(enc), must_change = VALUES(must_change), set_by = VALUES(set_by), set_at = NOW()`,
    [employeePk, enc, mustChange ? 1 : 0, setBy || null]
  );
}

async function row(employeePk) {
  const [r] = await pool.query('SELECT enc, must_change, set_by, set_at FROM erp_password_vault WHERE employee_id = ?', [employeePk]);
  return r[0] || null;
}

// Has this employee picked their own password (after seeing the notice)?
async function mustSet(employeePk) {
  const r = await row(employeePk);
  return !r || !!r.must_change;
}

// After a good login: if the user's password was changed elsewhere (the ISO
// portal), refresh the copy. Only for users who already set their own here,
// i.e. who have seen the notice.
async function refreshOnLogin(employeePk, plain) {
  const r = await row(employeePk);
  if (!r || r.must_change) return;
  if ((await roleOf(employeePk)) === 'Super Admin') {
    if (r.enc) await pool.query('UPDATE erp_password_vault SET enc = NULL WHERE employee_id = ?', [employeePk]);
    return;
  }
  let same = false;
  try { same = r.enc && decrypt(r.enc) === plain; } catch (_) { same = false; }
  if (!same) await pool.query('UPDATE erp_password_vault SET enc = ? WHERE employee_id = ?', [encrypt(plain), employeePk]);
}

// Someone became a Super Admin: drop the copy so it can never be shown.
async function forget(employeePk) {
  await pool.query('UPDATE erp_password_vault SET enc = NULL WHERE employee_id = ?', [employeePk]);
}

module.exports = { encrypt, decrypt, store, row, mustSet, refreshOnLogin, forget };
