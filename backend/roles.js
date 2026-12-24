/* ============================================================
   ERP roles / module-group map.
   Same 9 roles the ERP front end (public/index.html, public/premier-erp.html)
   already renders in its login + user-admin screens — kept identical so no
   frontend change is needed here.
   ============================================================ */
'use strict';

const GROUPS_ALL = ['Home', 'CRM', 'Sales & AR', 'Inventory', 'Procurement', 'Fixed Assets', 'Human Resources', 'Compliance', 'Accounting', 'Inspection'];

const ROLES = {
  // The three admin roles all have full access to every module. They differ
  // only in whose ERP role they may change (see roleChangeBlock below).
  // They are granted from Administration > Users & Roles only — never from
  // the HR Employees form.
  'Super Admin':       '*',
  'Administrator':     '*',
  'Sub Admin':         '*',
  'Management':        GROUPS_ALL,
  'Accounts':          ['Home', 'CRM', 'Sales & AR', 'Procurement', 'Accounting'],
  'HR Officer':        ['Home', 'Human Resources'],
  'Inspector':         ['Home', 'Inspection', 'Compliance'],
  'QHSE / Quality':    ['Home', 'Compliance', 'Inspection'],
  'Sales / CRM':       ['Home', 'CRM', 'Sales & AR'],
  'Store / Logistics': ['Home', 'Inventory', 'Procurement'],
  'Viewer':            ['Home'],
  // Plain ERP login with no admin rights and no specific extra module
  // ticked on the Employees form — Home (dashboard + their own Leave
  // Requests) only. Distinct from 'Viewer': a User isn't read-only, they
  // just haven't been granted any module beyond Home.
  'User':              ['Home'],
};

// A role is either one of the 9 named presets above (kept for backward
// compatibility with employees already granted one of these), OR — since
// the Employees form now lets an admin multi-select modules directly
// instead of picking a named preset — a comma-separated list of module
// group names stored straight in erp_employee_roles.role, e.g.
// "CRM,Human Resources,Inspection". 'Home' is implied either way.
function moduleListFor(role) {
  const preset = ROLES[role];
  if (preset) return preset;
  if (!role) return null;
  return ['Home', ...String(role).split(',').map((s) => s.trim()).filter(Boolean)];
}
function canAccess(role, group) {
  const g = moduleListFor(role);
  if (!g) return false;
  if (g === '*') return true;
  return !group || g.includes(group);
}

/* ---- admin tiers ----
   Super Admin 3 > Administrator 2 > Sub Admin 1 > everyone else 0.
   - Super Admin can change anyone (and grant any role).
   - Administrator can't change a Super Admin, or grant Super Admin.
   - Sub Admin can't change an Administrator / Super Admin, or grant either.
   Same rank is allowed (an Administrator may make another Administrator). */
const ADMIN_RANK = { 'Super Admin': 3, 'Administrator': 2, 'Sub Admin': 1 };
const roleRank = (role) => ADMIN_RANK[role] || 0;
// Any of the three — manages roles, approves as "admin" everywhere.
const isAdminTier = (role) => roleRank(role) > 0;
// Administrator or Super Admin — the old "Administrator only" checks.
const isFullAdmin = (role) => roleRank(role) >= 2;
const ADMIN_ROLES = Object.keys(ADMIN_RANK);
// Why `actorRole` may NOT change an employee whose role is `fromRole` (to
// `toRole`, when given) — or null when it's allowed.
function roleChangeBlock(actorRole, fromRole, toRole) {
  const a = roleRank(actorRole);
  // HR (anyone with the Human Resources module) handles the access of
  // ordinary employees only: no admin-tier employee, no admin-tier role.
  if (!a && canAccess(actorRole, 'Human Resources')) {
    if (roleRank(fromRole) > 0) return `Only a Super Admin, Administrator or Sub Admin can change this employee's ERP access (they are ${fromRole}).`;
    if (toRole !== undefined && roleRank(toRole) > 0) return `The ${toRole} role is given only by an admin, in Administration > Users & Roles.`;
    return null;
  }
  if (!a) return 'Only HR or a Super Admin, Administrator or Sub Admin can change ERP access.';
  if (a === 3) return null;
  if (roleRank(fromRole) > a) return `Only ${fromRole === 'Super Admin' ? 'a Super Admin' : 'a Super Admin or Administrator'} can change this employee's ERP access (they are ${fromRole}).`;
  if (toRole !== undefined && roleRank(toRole) > a) return `Only ${toRole === 'Super Admin' ? 'a Super Admin' : 'a Super Admin or Administrator'} can grant the ${toRole} role.`;
  return null;
}

// Who may change another employee's ERP / ISO access: the admin tiers and HR.
const canManageAccess = (role) => isAdminTier(role) || canAccess(role, 'Human Resources');

module.exports = { GROUPS_ALL, ROLES, canAccess, moduleListFor, ADMIN_ROLES, roleRank, isAdminTier, isFullAdmin, roleChangeBlock, canManageAccess };
