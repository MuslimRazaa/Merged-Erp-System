import { show } from '../../ui/show.jsx';
import { openModal, today, uid } from './storage.jsx';
import { jobLocPull } from './jobLocations.jsx';
import { MODULES } from './modules.jsx';
import { route } from './navigation.js';
import { ROLES, SESSION, api } from './auth.js';
import { crmLoadCustomers, crmLoadQuotationRefs } from '../crm/customers.js';
import { collRead, collSet } from '../crm/services.jsx';
import { TITLES, render } from './router.jsx';

/* ---------------- shared master data (employees / departments / locations — same rows ISO uses) ---------------- */
export async function pullSharedMaster() {
  try {
    // GET /employees carries the full HR profile (salary, bank, NIC…) and
    // is HR-gated (403 for anyone else); fall back to the lightweight,
    // non-gated directory (just id/name/department/location/status) so
    // coll('employees') — which NCR's Owner picker, DCR's Requested By,
    // and anything else that just needs "pick a person" reads from —
    // isn't silently left empty for every non-HR user.
    const [emps, deps, locs] = await Promise.all([
      api('/api/shared/employees').catch(() => api('/api/shared/employees-directory')),
      api('/api/shared/departments'),
      api('/api/shared/locations'),
    ]);
    collSet('shared_departments', deps);
    collSet('shared_locations', locs);
    jobLocPull(true).catch(() => {});
    const local = collRead('employees');
    const byEmpno = Object.fromEntries(local.map((r) => [r.empno, r]));
    emps.forEach((e) => {
      const row = byEmpno[e.employeeId] || { id: uid(), empno: e.employeeId };
      row.name = e.name;
      row.dept = e.department;
      row.loc = e.location;
      row.status = e.status;
      if (e.email) row.email = e.email;
      row._iso = true;
      row.isoId = e.id;
      row.erprole = e.erpRole || '— No ERP access —';
      row.shiftstart = e.shiftStart || '09:00';
      if (e.profile) row.jobtitle = e.profile.designation || '';
      byEmpno[e.employeeId] = row;
    });
    collSet('employees', Object.values(byEmpno));
    if (route === 'm_employees') render();
    checkBirthdayReminders(emps);
  } catch (e) {
    console.warn('shared master data pull failed:', e.message);
  }
  // Keep the CRM customer list fresh even for a session that never opens
  // the Customers/RFQ screens directly — Quotations/Sales Orders/
  // Activities read it via the mirrored localStorage 'customers' collection
  // (see crmMirrorCustomersToLocalStorage). Silently skipped for a role
  // with no CRM access.
  try {
    await crmLoadCustomers();
  } catch (e) {}
  try {
    await crmLoadQuotationRefs();
  } catch (e) {}
  try {
    collSet('shared_banks', await api('/api/shared/banks'));
  } catch (e) {}
}
/* Birthday reminder — pops up once per day (per browser) whenever any
   employee's birthday falls today, tomorrow, or the day after. Only ever
   runs for users whose session can load /api/shared/employees (HR access),
   since that's the only endpoint that returns dateOfBirth. */
export function checkBirthdayReminders(emps) {
  try {
    const todayKey = 'erp_bday_seen_' + today();
    if (localStorage.getItem(todayKey)) return;
    const now = new Date();
    const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const upcoming = [];
    (emps || []).forEach((e) => {
      const dob = e.profile && e.profile.dateOfBirth;
      if (!dob) return;
      const d = new Date(dob);
      if (isNaN(d.getTime())) return;
      let next = new Date(todayMid.getFullYear(), d.getMonth(), d.getDate());
      if (next < todayMid) next = new Date(todayMid.getFullYear() + 1, d.getMonth(), d.getDate());
      const diffDays = Math.round((next - todayMid) / 86400000);
      if (diffDays >= 0 && diffDays <= 2) upcoming.push({ name: e.name, days: diffDays });
    });
    if (!upcoming.length) return;
    localStorage.setItem(todayKey, '1');
    upcoming.sort((a, b) => a.days - b.days);
    show(
      document.getElementById('bdaymodal-body'),
      upcoming.map((u, i) => (
        <div key={i} style={{ padding: '9px 0', borderBottom: '1px solid var(--line)' }}>
          <b>{u.name}</b>
          <br />
          <span className="hint">
            {u.days === 0 ? '🎉 Birthday is today!' : u.days === 1 ? 'Birthday is tomorrow' : 'Birthday in ' + u.days + ' days'}
          </span>
        </div>
      )),
    );
    openModal('bdaymodal');
  } catch (err) {
    console.warn('birthday reminder check failed:', err.message);
  }
}
export function canSee(group) {
  if (!SESSION) return false;
  const preset = ROLES[SESSION.role];
  if (preset) return preset.groups === '*' || preset.groups.includes(group);
  // Not a named preset -> a comma-separated custom module list, picked
  // directly on the Employees form's multi-select (e.g. "CRM,Human
  // Resources") — mirrors the backend's moduleListFor() in roles.js.
  // 'Home' is implied either way, same as there.
  if (!SESSION.role) return false;
  const mods = String(SESSION.role)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return group === 'Home' || mods.includes(group);
}
/* Admin tiers — same as backend roles.js: Super Admin 3 > Administrator 2 >
   Sub Admin 1. All three have full access; nobody changes the role of
   someone above them or grants a role above their own. The three are
   granted in Administration > Users & Roles only, never on the HR form. */
export const ADMIN_RANK = { 'Super Admin': 3, Administrator: 2, 'Sub Admin': 1 };
export function roleRank(r) {
  return ADMIN_RANK[r] || 0;
}
// Administrator or Super Admin (the old "Administrator" checks)
export function isAdmin() {
  return !!SESSION && roleRank(SESSION.role) >= 2;
}
export function isSuperAdmin() {
  return !!SESSION && SESSION.role === 'Super Admin';
}
// any of the three admin tiers
export function canManageRoles() {
  return !!SESSION && roleRank(SESSION.role) > 0;
}
/* Admins and HR may change an ordinary employee's ERP / ISO access on the
   HR Employees form. Admin-tier employees and roles stay in Users & Roles. */
export function canManageAccess() {
  return canManageRoles() || (!!SESSION && canSee('Human Resources'));
}
export function routeGroup(r) {
  if (r && r.startsWith('m_')) {
    const m = MODULES[r.slice(2)];
    return m ? m.g : 'Home';
  }
  const t = TITLES && TITLES[r];
  if (t)
    return t[0] === 'Accounting'
      ? 'Accounting'
      : t[0] === 'Inspection'
        ? 'Inspection'
        : t[0] === 'Inventory'
          ? 'Inventory'
          : 'Home';
  return 'Home';
}
