/* ============================================================
   ERP auth — backed by the SAME `employees` table the ISO/LMS backend
   (iso-server-backend-PTIS) uses. Same employee_id + password logs into
   both systems. This file only ever SELECTs from `employees` (read-only)
   plus reads/writes its own new `erp_employee_roles` table — it never
   ALTERs or writes to `employees` itself, so ISO logins/behaviour are
   completely unaffected by anything here.
   ============================================================ */
'use strict';
const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../db');
const { issue, verify } = require('../token');
const { ROLES, GROUPS_ALL, canAccess, isAdminTier, isFullAdmin, roleChangeBlock, canManageAccess, roleRank } = require('../roles');
const sso = require('../sso');
const pwVault = require('../pwVault');

// A role is valid if it's one of the 9 named presets, OR a comma-separated
// list of module names picked directly on the Employees form's multi-select
// (e.g. "CRM,Human Resources") — every token must be a real module group.
function isValidRole(role) {
  if (ROLES[role]) return true;
  const tokens = String(role || '').split(',').map((s) => s.trim()).filter(Boolean);
  return tokens.length > 0 && tokens.every((t) => GROUPS_ALL.includes(t));
}

const router = express.Router();

/* ---------------- login rate limiting (in-memory, per process) ---------------- */
const FAILS = new Map();
function rateKey(req, id) { return (req.ip || '') + '|' + String(id || '').toLowerCase(); }
function rateCheck(key) {
  const f = FAILS.get(key);
  if (f && f.until && Date.now() < f.until) return Math.ceil((f.until - Date.now()) / 1000);
  return 0;
}
function rateFail(key) {
  const f = FAILS.get(key) || { n: 0, until: 0 };
  f.n++;
  if (f.n >= 5) { f.until = Date.now() + 60000; f.n = 0; }
  FAILS.set(key, f);
}

// A new password starts with a clean count.
function clearLoginFails(id) {
  const end = '|' + String(id || '').toLowerCase();
  for (const k of FAILS.keys()) if (k.endsWith(end)) FAILS.delete(k);
}

async function audit(byEmployee, action, target) {
  try { await pool.query('INSERT INTO erp_audit (by_employee, action, target) VALUES (?,?,?)', [byEmployee || null, action, target || null]); }
  catch (e) { console.error('[erp-audit] failed:', e.message); }
}

async function findEmployeeWithRole(employeeId) {
  const [rows] = await pool.query(
    `SELECT e.id, e.employee_id, e.full_name, e.email, e.password, e.department, e.location, e.status,
            r.role, r.desig, r.active AS erp_active
     FROM employees e
     LEFT JOIN erp_employee_roles r ON r.employee_id = e.id
     WHERE e.employee_id = ?`,
    [employeeId]
  );
  return rows[0] || null;
}

function pubEmployee(e) {
  return {
    id: e.id, employeeId: e.employee_id, name: e.full_name, email: e.email,
    department: e.department, location: e.location, role: e.role || null, desig: e.desig || '',
  };
}

/* ---------------- middleware ---------------- */
async function requireAuth(req, res, next) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  if (!m) return res.status(401).json({ error: 'Not signed in.' });
  const p = verify(m[1]);
  if (!p) return res.status(401).json({ error: 'Session expired — please log in again.' });
  // A token minted from a shared ERP/ISO sign-in dies with it: signing out in
  // the ISO portal (or anywhere else) revokes the sid this token carries.
  // Tokens without one (older sessions, the attendance agent) are unaffected.
  if (p.sid && !(await sso.isActive(p.sid, p.sub))) {
    return res.status(401).json({ error: 'You have been signed out — please log in again.', ssoRevoked: true });
  }
  const [rows] = await pool.query(
    `SELECT e.id, e.employee_id, e.full_name, e.email, e.department, e.location, e.status,
            r.role, r.desig, r.active AS erp_active
     FROM employees e LEFT JOIN erp_employee_roles r ON r.employee_id = e.id
     WHERE e.id = ?`,
    [p.sub]
  );
  const u = rows[0];
  if (!u || u.status === 'Inactive' || !u.role || u.erp_active === 0) return res.status(401).json({ error: 'Not signed in.' });
  req.erpUser = pubEmployee(u);
  next();
}
function requireAdmin(req, res, next) {
  if (!isFullAdmin(req.erpUser.role)) return res.status(403).json({ error: 'Administrator only.' });
  next();
}
// Administrator OR Sub Admin can list/grant/revoke ERP access for other
// employees. Sub Admin is deliberately NOT allowed to grant Administrator or
// Sub Admin itself, nor to touch an existing Administrator's access — that
// privilege-escalation guard is enforced in each route handler below, not
// here, since it depends on the specific request body / target employee.
function requireRoleManager(req, res, next) {
  if (!isAdminTier(req.erpUser.role)) {
    return res.status(403).json({ error: 'Super Admin, Administrator or Sub Admin only.' });
  }
  next();
}

// Admins and HR may grant / revoke an ordinary employee's ERP access (the
// HR Employees form). roleChangeBlock keeps HR off admin-tier employees/roles.
function requireAccessManager(req, res, next) {
  if (!canManageAccess(req.erpUser.role)) {
    return res.status(403).json({ error: 'HR or an admin only.' });
  }
  next();
}

/* ---------------- shared ERP / ISO sign-in (see ../sso.js) ---------------- */
// Never lets a problem with the shared session stop an ordinary sign-in.
async function ssoStart(req, res, employeePk) {
  try { return await sso.create(req, res, employeePk, 'erp'); }
  catch (err) { console.error('[sso] could not start a shared session:', err.message); return null; }
}

/* ---------------- routes ---------------- */

// Has anyone claimed the first Administrator seat yet?
router.get('/status', async (req, res) => {
  // a Super Admin counts too — otherwise turning the only Administrator into
  // a Super Admin would re-open the first-run "claim admin" seat
  const [rows] = await pool.query("SELECT COUNT(*) c FROM erp_employee_roles WHERE role IN ('Administrator','Super Admin') AND active=1");
  res.json({ setup: rows[0].c > 0 });
});

router.post('/login', async (req, res) => {
  const employeeId = String(req.body.employeeId || req.body.employee_id || '').trim();
  const password = String(req.body.password || '');
  const key = rateKey(req, employeeId);
  const wait = rateCheck(key);
  if (wait) return res.status(429).json({ error: `Too many attempts. Try again in ${wait}s.` });

  const e = await findEmployeeWithRole(employeeId);
  const ok = e && e.status !== 'Inactive' && (await bcrypt.compare(password, e.password).catch(() => false));
  if (!ok) { rateFail(key); await audit(employeeId, 'login-failed', employeeId); return res.status(401).json({ error: 'Invalid employee ID or password.' }); }
  if (!e.role || e.erp_active === 0) {
    return res.status(403).json({ error: 'This account has no ERP access yet. Ask your ERP Administrator to grant a role.' });
  }
  FAILS.delete(key);
  try { await pwVault.refreshOnLogin(e.id, password); } catch (err) { console.error('[pw-vault] refresh failed:', err.message); }
  const sid = await ssoStart(req, res, e.id);
  const { token, expires } = issue(e.id, { role: e.role, ...(sid ? { sid } : {}) });
  await audit(employeeId, 'login', employeeId);
  res.json({ token, expires, user: pubEmployee(e) });
});

// First-run only: an existing ISO employee claims the ERP Administrator seat.
// No new user/employee is created — it must be a real employees row (same
// credentials as ISO).
router.post('/claim-admin', async (req, res) => {
  const [existing] = await pool.query("SELECT COUNT(*) c FROM erp_employee_roles WHERE role IN ('Administrator','Super Admin') AND active=1");
  if (existing[0].c > 0) return res.status(403).json({ error: 'An ERP administrator already exists.' });

  const employeeId = String(req.body.employeeId || req.body.employee_id || '').trim();
  const password = String(req.body.password || '');
  const e = await findEmployeeWithRole(employeeId);
  const ok = e && e.status !== 'Inactive' && (await bcrypt.compare(password, e.password).catch(() => false));
  if (!ok) return res.status(401).json({ error: 'Invalid employee ID or password. Use an existing ISO employee login.' });

  await pool.query(
    'INSERT INTO erp_employee_roles (employee_id, role, desig, active) VALUES (?,?,?,1) ON DUPLICATE KEY UPDATE role=VALUES(role), active=1',
    [e.id, 'Administrator', req.body.desig || '']
  );
  const sid = await ssoStart(req, res, e.id);
  const { token, expires } = issue(e.id, { role: 'Administrator', ...(sid ? { sid } : {}) });
  await audit(employeeId, 'claim-admin', employeeId);
  e.role = 'Administrator';
  res.status(201).json({ token, expires, user: pubEmployee(e) });
});

router.get('/me', requireAuth, (req, res) => res.json(req.erpUser));

/* ---------------- own password ---------------- */
// A password must be 8+ characters with at least one letter and one number.
function weakPassword(p) {
  if (p.length < 8) return 'Use at least 8 characters.';
  if (p.length > 128) return 'Use at most 128 characters.';
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) return 'Use at least one letter and one number.';
  return null;
}

// Does the signed-in user still have to set their own password?
router.get('/password-status', requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ mustSet: await pwVault.mustSet(req.erpUser.id), superAdmin: req.erpUser.role === 'Super Admin' });
});

// The signed-in user sets a new password (the first-login form).
router.post('/set-password', requireAuth, async (req, res) => {
  const password = String(req.body.password || '');
  const weak = weakPassword(password);
  if (weak) return res.status(400).json({ error: weak });
  if (req.erpUser.role !== 'Super Admin' && req.body.acknowledged !== true) {
    return res.status(400).json({ error: 'Please confirm you have read the notice about password visibility.' });
  }
  const [rows] = await pool.query('SELECT password FROM employees WHERE id = ?', [req.erpUser.id]);
  if (!rows.length) return res.status(404).json({ error: 'Employee not found.' });
  if (await bcrypt.compare(password, rows[0].password).catch(() => false)) {
    return res.status(400).json({ error: 'Choose a new password, different from your current one.' });
  }
  await pool.query('UPDATE employees SET password = ? WHERE id = ?', [await bcrypt.hash(password, 10), req.erpUser.id]);
  await pwVault.store(req.erpUser.id, password, { mustChange: false, setBy: req.erpUser.employeeId });
  await audit(req.erpUser.employeeId, 'password-set', req.erpUser.employeeId);
  res.json({ ok: true });
});

// Signed in already in the ISO portal (or another ERP tab) on this browser?
// Then the shared cookie is enough — no password asked. Same checks as
// /login: an active employee with an ERP role.
router.post('/sso', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const s = await sso.fromRequest(req);
  if (!s) return res.status(401).json({ error: 'Not signed in.', sso: false });
  const [rows] = await pool.query(
    `SELECT e.id, e.employee_id, e.full_name, e.email, e.department, e.location, e.status,
            r.role, r.desig, r.active AS erp_active
     FROM employees e LEFT JOIN erp_employee_roles r ON r.employee_id = e.id
     WHERE e.id = ?`,
    [s.employeePk]
  );
  const e = rows[0];
  if (!e || e.status === 'Inactive') return res.status(401).json({ error: 'Not signed in.', sso: false });
  if (!e.role || e.erp_active === 0) {
    return res.status(403).json({
      error: `You are signed in to the ISO portal as ${e.full_name || e.employee_id}, but this account has no ERP access yet. Ask your ERP Administrator to grant a role.`,
      noErpAccess: true,
    });
  }
  const { token, expires } = issue(e.id, { role: e.role, sid: s.sid });
  await audit(e.employee_id, 'sso-login', e.employee_id);
  res.json({ token, expires, user: pubEmployee(e) });
});

// Sign out of BOTH apps on this browser. No requireAuth: an expired token
// must still be able to sign out, and the cookie alone identifies the session.
router.post('/logout', async (req, res) => {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  const p = m ? verify(m[1]) : null;
  try { await sso.logout(req, res, p && p.sid); }
  catch (err) { console.error('[sso] logout:', err.message); }
  if (p) await audit(null, 'logout', String(p.sub));
  res.json({ ok: true });
});

router.get('/roles', (req, res) => res.json(Object.keys(ROLES)));

// Administrator or Sub Admin: list every ISO employee with their current ERP role (or null = not granted).
router.get('/erp-users', requireAuth, requireRoleManager, async (req, res) => {
  const [rows] = await pool.query(
    `SELECT e.id, e.employee_id, e.full_name, e.email, e.department, e.location, e.status,
            r.role, r.desig, r.active AS erp_active,
            v.employee_id AS pw_row, v.must_change AS pw_must_change, v.enc IS NOT NULL AS pw_has_copy, v.set_by AS pw_set_by, v.set_at AS pw_set_at
     FROM employees e LEFT JOIN erp_employee_roles r ON r.employee_id = e.id
     LEFT JOIN erp_password_vault v ON v.employee_id = e.id
     ORDER BY e.full_name ASC`
  );
  res.json(rows.map((row) => ({
    ...pubEmployee(row), erpActive: row.erp_active !== 0,
    // 'none' = never set in the ERP, 'temp' = set by HR/admin (user must change), 'own' = set by the user
    pw: !row.pw_row ? 'none' : row.pw_must_change ? 'temp' : 'own',
    pwHasCopy: !!row.pw_has_copy, pwSetBy: row.pw_set_by || '', pwSetAt: row.pw_set_at || null,
  })));
});

// Admin tiers: look up an employee's password. Never a Super Admin's, and
// never someone ranked above you (same rule as changing their role).
router.get('/erp-users/:employeeId/password', requireAuth, requireRoleManager, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const id = +req.params.employeeId;
  const [target] = await pool.query('SELECT role FROM erp_employee_roles WHERE employee_id = ? AND active = 1', [id]);
  const tRole = target.length ? target[0].role : null;
  if (tRole === 'Super Admin') return res.status(403).json({ error: 'A Super Admin\'s password is never shown to anyone.' });
  if (roleRank(tRole) > roleRank(req.erpUser.role)) return res.status(403).json({ error: `You cannot view a ${tRole}'s password.` });
  const v = await pwVault.row(id);
  if (!v || !v.enc) return res.status(404).json({ error: 'No password on file yet — it appears after the employee sets one at their next ERP login (or HR sets one).' });
  let password;
  try { password = pwVault.decrypt(v.enc); }
  catch (_) { return res.status(500).json({ error: 'The stored copy cannot be read (the encryption key changed). Ask the employee to set a new password.' }); }
  await audit(req.erpUser.employeeId, 'password-viewed', String(id));
  res.json({ password, mustChange: !!v.must_change, setBy: v.set_by || '', setAt: v.set_at });
});

router.post('/erp-users/:employeeId/role', requireAuth, requireAccessManager, async (req, res) => {
  const id = +req.params.employeeId;
  if (!isValidRole(req.body.role)) return res.status(400).json({ error: 'Unknown role / module list.' });
  // Super Admin > Administrator > Sub Admin: nobody changes someone above
  // them or hands out a role above their own (roles.js roleChangeBlock).
  const [target] = await pool.query('SELECT role FROM erp_employee_roles WHERE employee_id = ? AND active = 1', [id]);
  const fromRole = target.length ? target[0].role : null;
  const block = roleChangeBlock(req.erpUser.role, fromRole, req.body.role);
  if (block) return res.status(403).json({ error: block });
  // no changing your own role (an admin demoting themselves by mistake)
  if (id === req.erpUser.id && req.body.role !== fromRole) {
    return res.status(400).json({ error: 'You cannot change your own ERP role. Ask another admin.' });
  }
  const [emp] = await pool.query('SELECT id FROM employees WHERE id = ?', [id]);
  if (!emp.length) return res.status(404).json({ error: 'Employee not found.' });
  await pool.query(
    'INSERT INTO erp_employee_roles (employee_id, role, desig, active) VALUES (?,?,?,1) ON DUPLICATE KEY UPDATE role=VALUES(role), desig=VALUES(desig), active=1',
    [id, req.body.role, req.body.desig || '']
  );
  if (req.body.role === 'Super Admin') await pwVault.forget(id); // a Super Admin's password is never kept
  await audit(req.erpUser.employeeId, 'erp-role-granted', `${id} -> ${req.body.role}`);
  res.json({ ok: true });
});

router.post('/erp-users/:employeeId/revoke', requireAuth, requireAccessManager, async (req, res) => {
  const id = +req.params.employeeId;
  if (id === req.erpUser.id) return res.status(400).json({ error: 'You cannot revoke your own ERP access.' });
  const [target] = await pool.query('SELECT role FROM erp_employee_roles WHERE employee_id = ? AND active = 1', [id]);
  const block = roleChangeBlock(req.erpUser.role, target.length ? target[0].role : null);
  if (block) return res.status(403).json({ error: block });
  await pool.query('UPDATE erp_employee_roles SET active = 0 WHERE employee_id = ?', [id]);
  await audit(req.erpUser.employeeId, 'erp-role-revoked', String(id));
  res.json({ ok: true });
});

module.exports = { router, requireAuth, requireAdmin, requireRoleManager, audit, weakPassword, clearLoginFails };
