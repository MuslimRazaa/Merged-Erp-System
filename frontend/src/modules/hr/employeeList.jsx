import { show } from '../../ui/show.jsx';
import { startDisabled, str } from '../../ui/dom.js';
import { go } from '../core/navigation.js';
import { empOpenImport, empOpenShiftBulk } from './employeeBulk.jsx';
import { empOpenView } from './employeeView.jsx';
import { esc, toast } from '../core/storage.jsx';
import { api } from '../core/auth.js';
import { canManageAccess, canManageRoles, roleRank } from '../core/masterData.jsx';
import { EMP_ISO_GROUPS } from './employees.js';
import {
  EMP_CARD,
  EMP_EDIT,
  EMP_LIST,
  EMP_SECTIONS,
  EMP_TAB,
  set_EMP_CARD,
  set_EMP_EDIT,
  set_EMP_LIST,
  set_EMP_TAB,
} from './businessCard.jsx';
import {
  EMP_ALLOW,
  EMP_DEDUCT,
  dlExpiryPill,
  empDlExpiryMark,
  empLoadFieldShiftDays,
  empLoadLoan,
  empLoadSavedFiles,
  empPayTypeShow,
  empQPending,
  empQReset,
  empRecalcAge,
  empRecalcGross,
  empSectionHtml,
  empSyncPhoneCode,
  empToggleAdmin,
  empToggleErpAccessOn,
  empToggleNA,
  empUploadPending,
  set_EMP_ALLOW,
  set_EMP_DEDUCT,
  set_FORM_GUARD,
} from './employeeForm.jsx';

export function renderEmpFormPage() {
  const p = (EMP_EDIT && EMP_EDIT.profile) || {};
  set_EMP_CARD(p.businessCard && typeof p.businessCard === 'object' ? JSON.parse(JSON.stringify(p.businessCard)) : null);
  set_EMP_ALLOW(Array.isArray(p.otherAllowances) ? JSON.parse(JSON.stringify(p.otherAllowances)) : []);
  set_EMP_DEDUCT(Array.isArray(p.otherDeductions) ? JSON.parse(JSON.stringify(p.otherDeductions)) : []);
  const c = document.getElementById('content');
  show(
    c,
    <div className="card" id="emp-form-page">
      <div className="card-h">
        <span id="empmodal-title">Employee</span>
        <span className="sp" />
        <span id="empmodal-delwrap">
          <button className="del" onClick={() => empDelete()} id="empmodal-del" style={{ display: 'none' }}>
            Delete employee
          </button>
        </span>
      </div>
      <div className="card-b">
        <div className="att-tabs" id="empmodal-tabs" style={{ marginBottom: '16px' }} />
        <div id="empmodal-body" />
        <div className="lerr" id="empmodal-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end', marginTop: '18px' }}>
          <button className="btn ghost" onClick={() => empCancelForm()}>
            Cancel
          </button>{' '}
          <button className="btn" onClick={() => empSave()}>
            Save employee
          </button>
        </div>
      </div>
    </div>,
  );
  show(
    document.getElementById('empmodal-tabs'),
    EMP_SECTIONS.map((s, i) => (
      <button key={i} className={`att-tab${EMP_TAB === s.k ? ' on' : ''}`} onClick={() => empSwitchTab(str(s.k))}>
        {s.l}
      </button>
    )),
  );
  show(
    document.getElementById('empmodal-body'),
    EMP_SECTIONS.map((s, i) => (
      <div key={i} className="emp-sec" id={`emp-sec-${s.k}`} style={{ display: EMP_TAB === s.k ? 'block' : 'none' }}>
        {empSectionHtml(s.k)}
      </div>
    )),
  );
  ['ef-gross', 'ef-fieldallow'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.oninput = empRecalcGross;
  });
  empFillForm();
  empLoadFieldShiftDays();
  empLoadLoan();
  empLoadSavedFiles();
  window.scrollTo(0, 0);
}
export function empCancelForm() {
  set_FORM_GUARD(false);
  empQReset();
  renderHrEmployees();
}
export function empSwitchTab(k) {
  set_EMP_TAB(k);
  document.querySelectorAll('#empmodal-tabs .att-tab').forEach((b, i) => b.classList.toggle('on', EMP_SECTIONS[i].k === k));
  EMP_SECTIONS.forEach((s) => {
    const el = document.getElementById('emp-sec-' + s.k);
    if (el) el.style.display = s.k === k ? 'block' : 'none';
  });
}
export function empFillForm() {
  // Wrapped defensively: this fills ~50 fields across every tab in one pass,
  // so one unexpected value (a bad DOM id, an unusual profile shape) must
  // never be able to silently stop the rest from being filled — that's
  // exactly how a real bug would look like "some fields don't show after
  // reopening" with no visible error. Log loudly instead of failing quietly.
  try {
    empFillFormInner();
  } catch (e) {
    console.error('empFillForm failed partway through:', e);
  }
}
export function empFillFormInner() {
  const e = EMP_EDIT;
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val == null ? '' : val;
  };
  document.getElementById('empmodal-err').style.display = 'none';
  if (!e) {
    document.getElementById('empmodal-title').textContent = 'Add Employee';
    document.getElementById('empmodal-del').style.display = 'none';
    set('ef-status', 'Active');
    set('ef-currency', 'PKR');
    set('ef-phonecountry', 'PK');
    set('ef-emergencycountry', 'PK');
    empSyncPhoneCode('phone');
    empSyncPhoneCode('emergency');
    document.getElementById('ef-spousena').checked = false;
    document.getElementById('ef-motherna').checked = false;
    empToggleNA('spouse');
    empToggleNA('mother');
    document.getElementById('ef-latewaived').checked = false;
    document.getElementById('ef-fieldemp').checked = false;
    const newAccessEl = document.getElementById('ef-erpaccess');
    if (newAccessEl) {
      newAccessEl.checked = true;
      empToggleErpAccessOn();
    }
    empPayTypeShow('monthly');
    empRecalcGross();
    empRecalcAge();
    return;
  }
  const p = e.profile || {};
  document.getElementById('empmodal-title').textContent = 'Edit — ' + e.name;
  document.getElementById('empmodal-del').style.display = canManageRoles() ? 'inline-block' : 'none';
  set('ef-empid', e.employeeId);
  set('ef-first', p.firstName || (e.name || '').split(' ')[0] || '');
  set('ef-last', p.lastName || (e.name || '').split(' ').slice(1).join(' ') || '');
  set('ef-dept', e.department);
  set('ef-desig', p.designation || '');
  set('ef-loc', e.location);
  set('ef-gender', p.gender);
  set('ef-email', e.email);
  set('ef-status', e.status);
  set('ef-join', (p.joinDate || '').slice(0, 10));
  set('ef-jobend', (p.jobEndDate || '').slice(0, 10));
  set('ef-bloodgroup', p.bloodGroup);
  if (canManageAccess()) {
    const isAdminRole = e.erpRole === 'Administrator',
      isSubAdminRole = e.erpRole === 'Sub Admin';
    // An admin-tier employee's role is managed in Users & Roles only: the
    // ERP-login box and the module ticks are hidden, and Save leaves it alone.
    if (roleRank(e.erpRole) > 0) {
      const note = document.getElementById('ef-adminrole-note');
      if (note) {
        note.style.display = '';
        show(
          note,
          <>
            <b>{e.name}</b>
            {' has the '}
            <b>{e.erpRole}</b>
            {' role (full access to every module). That role can only be changed in '}
            <b>{'Administration → Users & Roles'}</b>
            {canManageRoles() ? (
              <>
                {' — '}
                <a
                  href="#"
                  onClick={(event) => {
                    event.preventDefault();
                    go('users');
                  }}
                >
                  {'open Users & Roles'}
                </a>
              </>
            ) : null}
            .
          </>,
        );
      }
      ['ef-erpgrant-box', 'ef-erpmods-box'].forEach((x) => {
        const el = document.getElementById(x);
        if (el) el.style.display = 'none';
      });
    }
    const mods = (e.erpRole || '').split(',').map((s) => s.trim());
    const adminEl = document.getElementById('ef-erpadmin'),
      subEl = document.getElementById('ef-erpsubadmin');
    if (adminEl) adminEl.checked = isAdminRole;
    if (subEl) subEl.checked = isSubAdminRole;
    document.querySelectorAll('.ef-mod').forEach((cb) => {
      cb.checked = !isAdminRole && !isSubAdminRole && mods.includes(cb.value);
    });
    empToggleAdmin();
    const accessEl = document.getElementById('ef-erpaccess');
    if (accessEl) {
      accessEl.checked = !!e.erpRole;
      empToggleErpAccessOn();
    }
    EMP_ISO_GROUPS.forEach((g) => {
      const el = document.getElementById('ef-iso-' + g.k);
      if (el) el.checked = !!(e.isoAccess || {})[g.k];
    });
    set('ef-reportsto', p.reportsTo || '');
  }
  set('ef-emptype', p.employmentType);
  set('ef-shiftstart', e.shiftStart);
  set('ef-shiftend', e.shiftEnd);
  set('ef-marital', p.maritalStatus);
  set('ef-costcenter', p.costCenter);
  set('ef-nationality', p.nationality);
  set('ef-visa', p.visaNumber);
  set('ef-visaexpiry', (p.visaExpiry || '').slice(0, 10));
  set('ef-appraisal', (p.appraisalDate || '').slice(0, 10));
  set('ef-confirmation', (p.confirmationDate || '').slice(0, 10));
  set('ef-rejoindate', (p.rejoinDate || '').slice(0, 10));
  set('ef-rejoinreason', p.rejoinReason);
  // Gross Salary is what HR now edits; if this employee predates the field
  // (legacy data saved only as Basic/HRA/Utility), fall back to their sum so
  // nothing silently regresses to zero.
  const legacyGross = (+p.salary || 0) + (+p.hra || 0) + (+p.utilityAllowance || 0);
  set('ef-gross', p.grossSalary != null ? p.grossSalary : legacyGross || '');
  set('ef-perday', p.perDayRate);
  empPayTypeShow(p.perDayRate != null ? 'daily' : 'monthly');
  set('ef-fieldallow', p.fieldAllowance);
  set('ef-currency', p.currency || 'PKR');
  set('ef-homeaddr', p.homeAddress);
  set('ef-mailaddr', p.mailingAddress);
  set('ef-bankname', p.bankName);
  set('ef-iban', p.iban);
  set('ef-accno', p.accountNo);
  set('ef-accounttitle', p.accountTitle);
  set('ef-refname', p.refName);
  set('ef-refcontact', p.refContact);
  set('ef-refemail', p.refEmail);
  set('ef-refoffice', p.refOffice);
  set('ef-kinname', p.kinName);
  set('ef-kinrelation', p.kinRelation);
  set('ef-kincontact', p.kinContact);
  set('ef-kinnic', p.kinNic);
  set('ef-kinemail', p.kinEmail);
  set('ef-phonecountry', p.phoneCountry || 'PK');
  set('ef-phonenumber', p.phoneNumber);
  set('ef-emergencycountry', p.emergencyCountry || 'PK');
  set('ef-emergencynumber', p.emergencyNumber);
  empSyncPhoneCode('phone');
  empSyncPhoneCode('emergency');
  if (p.phoneCode) set('ef-phonecode', p.phoneCode);
  if (p.emergencyCode) set('ef-emergencycode', p.emergencyCode);
  set('ef-nic', p.nicNumber);
  set('ef-fatherhusband', p.fatherHusbandName);
  set('ef-spouse', p.spouseName);
  set('ef-mother', p.motherName);
  document.getElementById('ef-spousena').checked = !!p.spouseNa;
  document.getElementById('ef-motherna').checked = !!p.motherNa;
  empToggleNA('spouse');
  empToggleNA('mother');
  document.getElementById('ef-latewaived').checked = !!p.lateDeductionWaived;
  set('ef-driving', p.drivingLicense || '');
  document.getElementById('ef-fieldemp').checked = !!p.fieldEmployee;
  set('ef-dlexpiry', (p.drivingLicenseExpiry || '').slice(0, 10));
  empDlExpiryMark();
  set('ef-dob', (p.dateOfBirth || '').slice(0, 10));
  empRecalcGross();
  empRecalcAge();
}
export async function empOpenForm(id) {
  set_EMP_EDIT(null);
  set_EMP_TAB('basic');
  empQReset();
  if (id) {
    set_EMP_EDIT(EMP_LIST.find((e) => String(e.id) === String(id)));
    if (!EMP_EDIT) return;
  }
  set_FORM_GUARD(true);
  renderEmpFormPage();
}
export async function empSave() {
  const err = document.getElementById('empmodal-err');
  err.style.display = 'none';
  const v = (id) => {
    const el = document.getElementById(id);
    return el ? el.value.trim() : '';
  };
  const showErr = (msg, tab) => {
    err.textContent = msg;
    err.style.display = 'block';
    if (tab) empSwitchTab(tab);
    toast(msg, 'err');
  };
  const empId = v('ef-empid'),
    first = v('ef-first'),
    last = v('ef-last'),
    dept = v('ef-dept'),
    desig = v('ef-desig'),
    loc = v('ef-loc');
  if (!empId || !first || !last || !dept || !desig || !loc)
    return showErr('Employee ID, First/Last name, Department, Designation and Location are required.', 'basic');
  if (!v('ef-emptype'))
    return showErr(
      'Employment Type (Permanent/Probation/Contractual/Part-time) is required — it drives the Saturday weekly-off rule.',
      'employment',
    );
  const payType = v('ef-paytype') || 'monthly';
  if (payType === 'monthly' && !v('ef-gross'))
    return showErr('Gross Salary is required (or switch Pay Type to Daily Rate).', 'comp');
  if (payType === 'daily' && !v('ef-perday'))
    return showErr('Per Day Rate is required (or switch Pay Type to Monthly Salary).', 'comp');
  const pw = v('ef-pw'),
    pw2 = v('ef-pw2');
  if (!EMP_EDIT && (!pw || !pw2)) return showErr('Password and Confirm Password are required for a new employee.', 'access');
  if ((pw || pw2) && pw !== pw2) return showErr('Password and Confirm Password do not match.', 'access');

  try {
    let id = EMP_EDIT ? EMP_EDIT.id : null;
    if (!EMP_EDIT) {
      const created = await api('/api/shared/employees', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: empId,
          name: first + ' ' + last,
          email: v('ef-email') || null,
          password: pw,
          department: dept,
          location: loc,
          status: v('ef-status') || 'Active',
        }),
      });
      id = created.id;
    } else {
      await api('/api/shared/employees/' + id, {
        method: 'PUT',
        body: JSON.stringify({
          employeeId: empId,
          name: first + ' ' + last,
          email: v('ef-email') || null,
          department: dept,
          location: loc,
          status: v('ef-status') || 'Active',
        }),
      });
      if (pw && pw2)
        await api('/api/shared/employees/' + id + '/password', { method: 'PUT', body: JSON.stringify({ password: pw }) });
    }

    const phoneCountry = v('ef-phonecountry') || 'PK';
    const emergencyCountry = v('ef-emergencycountry') || 'PK';
    const spouseNa = document.getElementById('ef-spousena').checked;
    const motherNa = document.getElementById('ef-motherna').checked;
    await api('/api/shared/employees/' + id + '/profile', {
      method: 'PUT',
      body: JSON.stringify({
        firstName: first,
        lastName: last,
        designation: desig,
        employmentType: v('ef-emptype') || null,
        reportsTo: v('ef-reportsto') || null,
        gender: v('ef-gender'),
        maritalStatus: v('ef-marital'),
        costCenter: v('ef-costcenter'),
        joinDate: v('ef-join') || null,
        jobEndDate: v('ef-jobend') || null,
        phoneCountry,
        phoneCode: v('ef-phonecode'),
        phoneNumber: v('ef-phonenumber'),
        emergencyCountry,
        emergencyCode: v('ef-emergencycode'),
        emergencyNumber: v('ef-emergencynumber'),
        nicNumber: v('ef-nic'),
        fatherHusbandName: v('ef-fatherhusband'),
        spouseName: spouseNa ? '' : v('ef-spouse'),
        spouseNa,
        motherName: motherNa ? '' : v('ef-mother'),
        motherNa,
        dateOfBirth: v('ef-dob') || null,
        nationality: v('ef-nationality'),
        visaNumber: v('ef-visa'),
        visaExpiry: v('ef-visaexpiry') || null,
        homeAddress: v('ef-homeaddr'),
        mailingAddress: v('ef-mailaddr'),
        bankName: v('ef-bankname'),
        iban: v('ef-iban'),
        accountNo: v('ef-accno'),
        accountTitle: v('ef-accounttitle'),
        bloodGroup: v('ef-bloodgroup'),
        appraisalDate: v('ef-appraisal') || null,
        confirmationDate: v('ef-confirmation') || null,
        rejoinDate: v('ef-rejoindate') || null,
        rejoinReason: v('ef-rejoinreason'),
        refName: v('ef-refname'),
        refContact: v('ef-refcontact'),
        refEmail: v('ef-refemail'),
        refOffice: v('ef-refoffice'),
        kinName: v('ef-kinname'),
        kinRelation: v('ef-kinrelation'),
        kinContact: v('ef-kincontact'),
        kinNic: v('ef-kinnic'),
        kinEmail: v('ef-kinemail'),
        grossSalary: payType === 'monthly' ? v('ef-gross') || null : null,
        perDayRate: payType === 'daily' ? v('ef-perday') || null : null,
        salary: payType === 'monthly' ? v('ef-salary') || null : null,
        utilityAllowance: payType === 'monthly' ? v('ef-utility') || null : null,
        hra: payType === 'monthly' ? v('ef-hra') || null : null,
        fieldAllowance: v('ef-fieldallow') || null,
        currency: v('ef-currency') || 'PKR',
        otherAllowances: EMP_ALLOW.filter((a) => a.title || a.amount).map((a) => ({
          title: a.title || '',
          amount: +a.amount || 0,
          cur: a.cur || 'PKR',
          validTill: a.validTill || null,
        })),
        otherDeductions: EMP_DEDUCT.filter((d) => d.title || d.amount).map((d) => ({
          title: d.title || '',
          amount: +d.amount || 0,
          validTill: d.validTill || null,
        })),
        lateDeductionWaived: document.getElementById('ef-latewaived').checked,
        drivingLicense: v('ef-driving') || null,
        fieldEmployee: document.getElementById('ef-fieldemp').checked,
        ...(EMP_CARD ? { businessCard: EMP_CARD } : {}),
        drivingLicenseExpiry: v('ef-dlexpiry') || null,
      }),
    });

    if (v('ef-shiftstart')) {
      await api('/api/attendance/shift/' + id, {
        method: 'PUT',
        body: JSON.stringify({ shiftStart: v('ef-shiftstart'), shiftEnd: v('ef-shiftend') || '', graceMinutes: 15 }),
      });
    }

    if (canManageAccess()) {
      const erpAccessOn = document.getElementById('ef-erpaccess').checked;
      if (EMP_EDIT && roleRank(EMP_EDIT.erpRole) > 0) {
        // admin-tier role: changed in Users & Roles only — leave it as it is
      } else if (!erpAccessOn) {
        // Explicit choice — "Grant ERP login access" unticked means exactly
        // that: no login at all. Distinct from just not picking Admin/any
        // module, which now means a plain User account (see below).
        await api('/api/auth/erp-users/' + id + '/revoke', { method: 'POST' }).catch(() => {});
      } else {
        const adminEl = document.getElementById('ef-erpadmin'),
          subEl = document.getElementById('ef-erpsubadmin');
        const adminChecked = !!(adminEl && adminEl.checked),
          subAdminChecked = !!(subEl && subEl.checked);
        let role = '';
        if (adminChecked) role = 'Administrator';
        else if (subAdminChecked) role = 'Sub Admin';
        else {
          const mods = [...document.querySelectorAll('.ef-mod:checked')].map((cb) => cb.value);
          role = mods.length ? mods.join(',') : 'User'; // no specific module ticked -> plain User (Home only), NOT revoked
        }
        await api('/api/auth/erp-users/' + id + '/role', { method: 'POST', body: JSON.stringify({ role, desig }) });
      }

      const isoBody = {};
      EMP_ISO_GROUPS.forEach((g) => {
        const el = document.getElementById('ef-iso-' + g.k);
        if (el) isoBody[g.k] = el.checked;
      });
      await api('/api/shared/employees/' + id + '/iso-access', { method: 'PUT', body: JSON.stringify(isoBody) });
    }

    // Photo / sign / stamp / documents picked on the "Photo & Documents"
    // tab go up now that the employee has an id. A failure here must not
    // undo the employee save.
    const upFailed = empQPending() ? await empUploadPending(id) : [];
    empQReset();
    set_FORM_GUARD(false);
    if (upFailed.length)
      toast(
        'Employee saved, but these did NOT upload: ' + upFailed.join('; ') + '. Open the employee and add them again.',
        'err',
      );
    else toast('Employee saved.', 'ok');
    renderHrEmployees();
  } catch (e) {
    showErr(e.message); // showErr() itself toasts
  }
}
export async function empDelete() {
  if (!EMP_EDIT) return;
  if (!confirm('Delete employee "' + EMP_EDIT.name + '"? This removes their login and all records. This cannot be undone.'))
    return;
  try {
    await api('/api/shared/employees/' + EMP_EDIT.id, { method: 'DELETE' });
    set_FORM_GUARD(false);
    renderHrEmployees();
  } catch (e) {
    alert(e.message);
  }
}
export let EMP_SELECTED = new Set();
export async function renderHrEmployees() {
  EMP_SELECTED = new Set();
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h">
        Employees
        <span className="hint" style={{ fontWeight: '400' }}>
          {' — HR master list, shared with ISO'}
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
          <input
            id="emp-search"
            placeholder="Search ID or name"
            onInput={() => empFilterList()}
            style={{ padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px' }}
          />
          <button className="btn ghost" onClick={() => empOpenShiftBulk()}>
            🕘 Bulk Shift Time
          </button>
          <button className="btn ghost" onClick={() => empOpenImport()}>
            ⇪ Import Employees
          </button>
          <button className="btn" onClick={() => empOpenForm(null)}>
            + Add Employee
          </button>
        </span>
      </div>
      <div className="card-b">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px', flexWrap: 'wrap' }}>
          <select
            id="emp-status-filter"
            onChange={() => empFilterList()}
            style={{ padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px' }}
          >
            <option value="">All statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
          <select
            id="emp-sort"
            onChange={() => empFilterList()}
            style={{ padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px' }}
          >
            <option value="newest">Newest to oldest</option>
            <option value="oldest">Oldest to newest</option>
            <option value="name_asc">Name A → Z</option>
            <option value="name_desc">Name Z → A</option>
            <option value="code_asc">Emp Code ascending</option>
            <option value="code_desc">Emp Code descending</option>
          </select>
          <span style={{ flex: '1' }} />
          <button className="btn ghost small" id="emp-delsel-btn" onClick={() => empDeleteSelected()} ref={startDisabled}>
            🗑 Delete Selected (0)
          </button>
          <button className="btn ghost small" style={{ color: '#b42318', borderColor: '#f3b6ac' }} onClick={() => empDeleteAll()}>
            🗑 Delete All Employees
          </button>
        </div>
        <div id="emp-list" className="tblwrap">
          <div className="empty">Loading…</div>
        </div>
      </div>
    </div>,
  );
  await empRefresh();
}
// Natural sort for Employee ID / Code — most are plain numbers (with or
// without leading zeros); {numeric:true} compares those by value instead of
// as text ("9" before "10"), while still sorting a non-numeric legacy code
// sensibly instead of throwing off the whole list.
export function empCodeCompare(a, b) {
  return String(a || '').localeCompare(String(b || ''), undefined, { numeric: true, sensitivity: 'base' });
}
export async function empRefresh() {
  try {
    set_EMP_LIST(await api('/api/shared/employees'));
    empFilterList();
  } catch (e) {
    const el = document.getElementById('emp-list');
    if (el)
      show(
        el,
        <div className="empty">
          {'Failed to load: '}
          {e.message}
        </div>,
      );
  }
}
// Search + Status filter + sort, applied together — shared by the list
// render and "select all visible" so both always agree on which rows are
// actually showing.
export function empVisibleRows() {
  const qEl = document.getElementById('emp-search');
  const q = qEl ? qEl.value.trim().toLowerCase() : '';
  const statusEl = document.getElementById('emp-status-filter');
  const status = statusEl ? statusEl.value : '';
  const sortEl = document.getElementById('emp-sort');
  const sort = sortEl ? sortEl.value : 'newest';
  const rows = EMP_LIST.filter(
    (e) =>
      (!q || e.employeeId.toLowerCase().includes(q) || (e.name || '').toLowerCase().includes(q)) &&
      (!status || e.status === status),
  );
  const byCreated = (e) => (e.createdAt ? new Date(e.createdAt).getTime() : 0);
  const cmps = {
    newest: (a, b) => byCreated(b) - byCreated(a) || b.id - a.id,
    oldest: (a, b) => byCreated(a) - byCreated(b) || a.id - b.id,
    name_asc: (a, b) => String(a.name || '').localeCompare(String(b.name || '')),
    name_desc: (a, b) => String(b.name || '').localeCompare(String(a.name || '')),
    code_asc: (a, b) => empCodeCompare(a.employeeId, b.employeeId),
    code_desc: (a, b) => empCodeCompare(b.employeeId, a.employeeId),
  };
  return rows.slice().sort(cmps[sort] || cmps.newest);
}
export function empFilterList() {
  const rows = empVisibleRows();
  const allChecked = rows.length > 0 && rows.every((e) => EMP_SELECTED.has(e.id));
  const body = (
    <table>
      <thead>
        <tr>
          <th style={{ width: '28px' }}>
            <input
              type="checkbox"
              defaultChecked={!!allChecked}
              onClick={(event) => empToggleSelectAllVisible(event.currentTarget.checked)}
            />
          </th>
          <th>ID</th>
          <th>Name</th>
          <th>Department</th>
          <th>Location</th>
          <th>Status</th>
          <th>ERP Access</th>
          <th className="no-print" />
        </tr>
      </thead>
      <tbody>
        {rows.map((e, i) => (
          <tr key={i} style={{ cursor: 'pointer' }} onClick={() => empOpenForm(str(e.id))}>
            <td onClick={(event) => event.stopPropagation()}>
              <input
                type="checkbox"
                defaultChecked={!!EMP_SELECTED.has(e.id)}
                onChange={(event) => empToggleSelect(e.id, event.currentTarget.checked)}
              />
            </td>
            <td>
              <b>{e.employeeId}</b>
            </td>
            <td>
              {e.name}
              {dlExpiryPill(e.profile)}
            </td>
            <td>{e.department || ''}</td>
            <td>{e.location || ''}</td>
            <td>
              <span className={`pill ${e.status === 'Active' ? 'g' : 'r'}`}>{e.status || ''}</span>
            </td>
            <td>{e.erpRole ? <span className="pill b">{e.erpRole}</span> : <span className="hint">—</span>}</td>
            <td className="no-print">
              <button
                className="btn ghost small"
                onClick={(event) => {
                  event.stopPropagation();
                  empOpenView(str(e.id));
                }}
              >
                View
              </button>{' '}
              <button
                className="btn ghost small"
                onClick={(event) => {
                  event.stopPropagation();
                  empOpenForm(str(e.id));
                }}
              >
                Edit
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const el = document.getElementById('emp-list');
  if (el) show(el, rows.length ? body : <div className="empty">No employees found.</div>);
  empUpdateSelBar();
}
export function empToggleSelect(id, checked) {
  if (checked) EMP_SELECTED.add(id);
  else EMP_SELECTED.delete(id);
  empUpdateSelBar();
}
export function empToggleSelectAllVisible(checked) {
  const rows = empVisibleRows();
  rows.forEach((e) => {
    if (checked) EMP_SELECTED.add(e.id);
    else EMP_SELECTED.delete(e.id);
  });
  empFilterList();
}
export function empUpdateSelBar() {
  const btn = document.getElementById('emp-delsel-btn');
  if (!btn) return;
  btn.textContent = '🗑 Delete Selected (' + EMP_SELECTED.size + ')';
  btn.disabled = EMP_SELECTED.size === 0;
}
export async function empDeleteSelected() {
  const n = EMP_SELECTED.size;
  if (!n) return;
  if (
    !confirm(
      'Delete ' + n + ' selected employee(s)? This removes their ERP login, HR profile and records. This cannot be undone.',
    )
  )
    return;
  try {
    const res = await api('/api/shared/employees', { method: 'DELETE', body: JSON.stringify({ ids: [...EMP_SELECTED] }) });
    let msg = res.deleted + ' employee(s) deleted.';
    if (res.skipped && res.skipped.length) {
      msg += ' ' + res.skipped.length + ' skipped.';
      toast(msg + ' See console for details.', 'info');
      console.warn('Bulk delete skipped:', res.skipped);
    } else toast(msg, 'ok');
    EMP_SELECTED = new Set();
    await empRefresh();
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function empDeleteAll() {
  const n = EMP_LIST.length;
  if (!n) {
    toast('No employees to delete.', 'info');
    return;
  }
  const warn =
    'This deletes ALL ' +
    n +
    ' employee(s) — this table is SHARED with the ISO/LMS system, so this also removes their ISO/LMS logins and records, not just ERP. This cannot be undone.\n\nType DELETE ALL to confirm:';
  const typed = prompt(warn);
  if (typed !== 'DELETE ALL') {
    if (typed !== null) toast('Confirmation text did not match — nothing deleted.', 'info');
    return;
  }
  try {
    const res = await api('/api/shared/employees', { method: 'DELETE', body: JSON.stringify({ all: true }) });
    let msg = res.deleted + ' employee(s) deleted.';
    if (res.skipped && res.skipped.length) {
      msg += ' ' + res.skipped.length + ' skipped.';
      console.warn('Bulk delete skipped:', res.skipped);
    }
    toast(msg, 'ok');
    EMP_SELECTED = new Set();
    await empRefresh();
  } catch (e) {
    toast(e.message, 'err');
  }
}
