import { engine, loadEngine } from '../inspection/engine.js';
import { Fragment } from 'react';
import { show } from '../../ui/show.jsx';
import { css, on, str } from '../../ui/dom.js';
import { empCardReset } from './businessCard.jsx';
import { closeModal, openModal, toast, today } from '../core/storage.jsx';
import { grpLabel } from '../core/navigation.js';
import { api } from '../core/auth.js';
import { canManageAccess } from '../core/masterData.jsx';
import { EMP_ISO_GROUPS, EMP_MOD_GROUPS, EMP_PHONE_COUNTRIES } from './employees.js';
import { EMP_EDIT, EMP_LIST, cardFrameHtml, empOfficePush } from './businessCard.jsx';
import { EMP_DOC_CATEGORIES, evFetchBlob, evShrinkImage } from './employeeView.jsx';
import { coll, collRead, collSet } from '../crm/services.jsx';
import { attSize } from '../core/attachments.jsx';

// Guards render() (see below) from being silently re-run — by the leave
// inbox poll, the legacy background sync pull, or anything else on a timer
// — while the Add/Edit Employee form is open. Without this, a background
// refresh firing mid-edit would blow the form's unsaved fields away back to
// the plain Employees list (the "page/personal details disappear on their
// own" bug) since route stays 'hr_employees' the whole time the form is up.
export let FORM_GUARD = false;
// Other Allowances / Other Deductions (Compensation tab) — line-item lists,
// same pattern as PO/GRN's grids (POL/GRL): a plain global array the grid
// renders off and edits in place, loaded from the record right before the
// form's HTML is built, saved back into it at Save time.
export let EMP_ALLOW = [],
  EMP_DEDUCT = [];
// HR types in one Gross Salary figure; Basic/HRA/Utility are derived from it
// using this standard split (must sum to 1). Field Allowance is intentionally
// NOT part of this — it's a separate per-day rate (see the 'comp' tab).
export const EMP_SALARY_SPLIT = { basic: 0.6, hra: 0.3, utility: 0.1 };
export let EMP_FIELD_SHIFT_DAYS = 0;

// Driving License: letters, numbers, dash, slash and space only, in capitals.
/* Driving licence expiry: 'expired' once the date has passed, 'soon' within
   30 days of it, otherwise ''. Shown red / amber on the employee form and
   the Employees list (the JLR Driver dropdown shows the same). */
export function dlExpiryState(ymd) {
  ymd = String(ymd || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '';
  const t = today();
  if (ymd < t) return 'expired';
  const days = Math.round((new Date(ymd + 'T00:00:00') - new Date(t + 'T00:00:00')) / 86400000);
  return days <= 30 ? 'soon' : '';
}
export function dlExpiryText(ymd) {
  const st = dlExpiryState(ymd);
  if (!st) return '';
  if (st === 'expired') return 'Driving licence expired on ' + ymd;
  const days = Math.round((new Date(ymd + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
  return 'Driving licence expires ' + (days === 0 ? 'today' : 'in ' + days + ' day' + (days === 1 ? '' : 's')) + ' (' + ymd + ')';
}
// Small pill for the Employees list, next to the name.
export function dlExpiryPill(p) {
  const ymd = p && p.drivingLicenseExpiry,
    st = dlExpiryState(ymd);
  if (!st) return '';
  return (
    <>
      {' '}
      <span
        className={`pill ${st === 'expired' ? 'r' : 'a'}`}
        title={dlExpiryText(ymd)}
        style={css(`font-size:10.5px;${st === 'soon' ? 'background:#FEF3C7;color:#B45309' : ''}`)}
      >
        {st === 'expired' ? '● DL expired' : 'DL expiring'}
      </span>
    </>
  );
}
export function empDlExpiryMark() {
  const ex = document.getElementById('ef-dlexpiry'),
    dl = document.getElementById('ef-driving'),
    note = document.getElementById('ef-dlexpiry-note');
  if (!ex) return;
  const st = dlExpiryState(ex.value),
    col = st === 'expired' ? '#DC2626' : st === 'soon' ? '#D97706' : '';
  [ex, dl].forEach((el) => {
    if (!el) return;
    el.style.borderColor = col;
    el.style.boxShadow = col ? '0 0 0 3px ' + (st === 'expired' ? 'rgba(220,38,38,.15)' : 'rgba(217,119,6,.15)') : '';
    el.style.background = st === 'expired' ? '#FEF2F2' : '';
  });
  if (note) {
    note.style.display = st ? '' : 'none';
    note.style.color = col;
    note.style.fontWeight = '600';
    note.textContent = st ? (st === 'expired' ? '● ' : '') + dlExpiryText(ex.value) : '';
  }
}
export function empDlInput(el) {
  const v = el.value.toUpperCase().replace(/[^A-Z0-9 /-]/g, '');
  if (v !== el.value) el.value = v;
}
export function empPhoneRow(prefix, label) {
  return (
    <div className="field full">
      <label>{label}</label>
      <div style={{ display: 'flex', gap: '8px' }}>
        <select
          id={`ef-${prefix}country`}
          style={{ width: '230px', flex: 'none' }}
          onChange={() => empSyncPhoneCode(str(prefix))}
        >
          {EMP_PHONE_COUNTRIES.map((c, i) => (
            <option key={i} value={c.c}>
              {c.flag} {c.code}
              {' — '}
              {c.l}
            </option>
          ))}
        </select>
        <input
          id={`ef-${prefix}code`}
          type="text"
          defaultValue="+92"
          style={{ width: '70px', flex: 'none', textAlign: 'center' }}
          readOnly
        />
        <input id={`ef-${prefix}number`} type="tel" placeholder="3001234567" style={{ flex: '1' }} />
      </div>
    </div>
  );
}
export function empSyncPhoneCode(prefix) {
  const sel = document.getElementById('ef-' + prefix + 'country');
  const codeEl = document.getElementById('ef-' + prefix + 'code');
  if (!sel || !codeEl) return;
  const c = EMP_PHONE_COUNTRIES.find((x) => x.c === sel.value);
  codeEl.value = c ? c.code : '';
  codeEl.readOnly = sel.value !== 'OTHER';
}
// A <select> that also lets the user type a brand-new option right there
// instead of being stuck with whatever's already in the list — picking
// "+ Add new…" reveals a text box; Enter (or blur) adds it as a real
// <option>, selects it, and (for Department specifically) saves it to the
// shared departments list via the API so it's there for everyone next time.
export function efSelectAddNew(id, label, options, req) {
  const opts = ['', ...[...new Set(options.filter(Boolean))].sort()].map((o, i) => (
    <option key={i} value={str(o)}>
      {o}
    </option>
  ));
  return (
    <div className="field">
      <label>
        {label}
        {req ? ' *' : null}
      </label>
      <select id={id} onChange={(event) => efSelAddNew(event.currentTarget)}>
        {opts}
        <option value="__addnew__">+ Add new…</option>
      </select>
      <input
        id={`${id}-new`}
        type="text"
        style={{ display: 'none', marginTop: '6px' }}
        placeholder={`Type new ${str(label)}, then press Enter`}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            efConfirmNew(str(id));
          }
        }}
        onBlur={() => efConfirmNew(str(id))}
      />
    </div>
  );
}
export function efSelAddNew(sel) {
  if (sel.value === '__addnew__') {
    const inp = document.getElementById(sel.id + '-new');
    inp.style.display = 'block';
    inp.value = '';
    inp.focus();
  }
}
export function efConfirmNew(id) {
  const inp = document.getElementById(id + '-new');
  if (inp.style.display === 'none') return; // blur fired after Enter already handled it
  const val = inp.value.trim();
  const sel = document.getElementById(id);
  inp.style.display = 'none';
  if (!val) {
    sel.value = '';
    return;
  }
  let opt = [...sel.options].find((o) => o.value.toLowerCase() === val.toLowerCase());
  if (!opt) {
    opt = document.createElement('option');
    opt.value = val;
    opt.textContent = val;
    sel.insertBefore(opt, sel.querySelector('option[value="__addnew__"]'));
  }
  sel.value = opt.value;
  if (id === 'ef-dept') efPersistNewDepartment(val);
  if (id === 'ef-bankname') efPersistNewBank(val);
}
export async function efPersistNewDepartment(name) {
  try {
    await api('/api/shared/departments', { method: 'POST', body: JSON.stringify({ name }) });
    const list = coll('shared_departments');
    if (!list.some((d) => d.name === name)) {
      list.push({ name });
      collSet('shared_departments', list);
    }
  } catch (e) {
    /* non-fatal — still usable for this employee even if the shared save fails (e.g. offline) */
  }
}
export async function efPersistNewBank(name) {
  try {
    await api('/api/shared/banks', { method: 'POST', body: JSON.stringify({ name }) });
    const list = coll('shared_banks');
    if (!list.some((b) => b.name === name)) {
      list.push({ name });
      collSet('shared_banks', list);
    }
  } catch (e) {
    /* non-fatal — still usable for this employee even if the shared save fails (e.g. offline) */
  }
}
export function efField(id, label, type, extra) {
  extra = extra || {};
  const full = extra.full ? ' full' : '';
  let input;
  if (type === 'select') {
    input = (
      <select id={id}>
        {(extra.options || []).map((o, i) => {
          const v = o && o.v !== undefined ? o.v : o,
            l = o && o.l !== undefined ? o.l : o;
          return (
            <option key={i} value={str(v)}>
              {l}
            </option>
          );
        })}
      </select>
    );
  } else if (type === 'textarea') {
    input = <textarea id={id} rows="2" />;
  } else if (type === 'password') {
    input = (
      <div style={{ position: 'relative' }}>
        <input id={id} type="password" autoComplete="new-password" style={{ paddingRight: '52px' }} />
        <button
          type="button"
          id={`${id}-toggle`}
          onClick={() => empTogglePw(str(id))}
          style={{
            position: 'absolute',
            right: '4px',
            top: '3px',
            background: 'none',
            border: '0',
            cursor: 'pointer',
            fontSize: '11px',
            fontWeight: '700',
            color: 'var(--faint)',
            letterSpacing: '.03em',
            textTransform: 'uppercase',
          }}
          title="Show/hide"
        >
          Show
        </button>
      </div>
    );
  } else {
    input = <input id={id} type={type} step={extra.step ? extra.step : undefined} />;
  }
  return (
    <div className={`field${full}`}>
      {label ? (
        <label>
          {label}
          {extra.req ? ' *' : null}
        </label>
      ) : null}
      {input}
    </div>
  );
}
export function empTogglePw(id) {
  const el = document.getElementById(id);
  const showing = el.type === 'password';
  el.type = showing ? 'text' : 'password';
  const btn = document.getElementById(id + '-toggle');
  if (btn) btn.textContent = showing ? 'Hide' : 'Show';
}

export function empSectionHtml(k) {
  const deptOpts = collRead('shared_departments').map((d) => d.name);
  if (EMP_EDIT && EMP_EDIT.department) deptOpts.push(EMP_EDIT.department); // so an existing employee's current value is always selectable, even if it's not in the shared list (e.g. legacy data)
  const locOpts = collRead('shared_locations').map((d) => d.name);
  if (EMP_EDIT && EMP_EDIT.location) locOpts.push(EMP_EDIT.location); // same safety net as Department above — a value the shared list doesn't have yet (e.g. this session's cache predates a bulk import that added it) must still show as selected, not blank
  // No dedicated "designations" table — the dropdown is just every distinct
  // designation already used across employees (EMP_LIST, loaded whenever the
  // Employees screen is open). Typing a new one via "+ Add new…" needs no
  // separate save: once this employee's profile has it, it's already in that
  // list for everyone else too, the next time this form opens.
  const desigOpts = (typeof EMP_LIST !== 'undefined' ? EMP_LIST : [])
    .map((e) => e.profile && e.profile.designation)
    .filter(Boolean);
  if (EMP_EDIT && EMP_EDIT.profile && EMP_EDIT.profile.designation) desigOpts.push(EMP_EDIT.profile.designation);
  if (k === 'basic')
    return (
      <>
        <div className="fgrid">
          {efField('ef-empid', 'Employee ID', 'text', { req: 1 })}
          {efField('ef-first', 'First Name', 'text', { req: 1 })}
          {efField('ef-last', 'Last Name', 'text', { req: 1 })}
          {efSelectAddNew('ef-dept', 'Department', deptOpts, true)}
          {efSelectAddNew('ef-desig', 'Designation', desigOpts, true)}
          {efField('ef-loc', 'Office Location', 'select', { req: 1, options: locOpts })}
          {efField('ef-gender', 'Gender', 'select', { options: ['', 'Male', 'Female', 'Other'] })}
          {efField('ef-email', 'Email', 'email')}
          {efField('ef-status', 'Status', 'select', { options: ['Active', 'On leave', 'Resigned', 'Terminated', 'Inactive'] })}
          {efField('ef-join', 'Join Date', 'date')}
          {efField('ef-jobend', 'Job End Date', 'date')}
          {efField('ef-bloodgroup', 'Blood Group', 'select', { options: ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] })}
          <div className="field">
            <label>Driving License</label>
            <input
              id="ef-driving"
              type="text"
              maxLength="30"
              placeholder="e.g. KHI-123456"
              onInput={(event) => empDlInput(event.currentTarget)}
              title="Letters and numbers. Everyone with a Driving License is in the JLR Driver list."
            />
          </div>
          <div className="field">
            <label>Driving License Expiry</label>
            <input
              id="ef-dlexpiry"
              type="date"
              onInput={() => empDlExpiryMark()}
              title="Shown red here, on the Employees list and in the JLR Driver dropdown once it has passed."
              ref={on('change', () => empDlExpiryMark())}
            />
            <div id="ef-dlexpiry-note" style={{ display: 'none', marginTop: '4px', fontSize: '11.5px' }} />
          </div>
          <div className="field" style={{ alignSelf: 'end' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                cursor: 'pointer',
                margin: '0 0 12px',
                textTransform: 'none',
                letterSpacing: '0',
                fontSize: '12.5px',
                color: 'var(--ink)',
              }}
            >
              <input type="checkbox" id="ef-fieldemp" style={{ width: 'auto', height: 'auto', margin: '0', flex: 'none' }} />{' '}
              <b>Field Employee</b>
            </label>
          </div>
        </div>
        <div className="card" style={{ marginTop: '12px', padding: '12px 14px', background: 'var(--card2,#f8f9fb)' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
            <input type="checkbox" id="ef-latewaived" /> <b style={{ fontSize: '12.5px' }}>Waive Late Deduction (Payroll)</b>
          </label>
          <div className="hint" style={{ marginTop: '4px' }}>
            Payroll keeps counting and showing this employee's lates and the late-penalty deduction amount exactly as normal — it
            just won't actually subtract that amount from their final payable salary.
          </div>
        </div>
        {EMP_EDIT ? (
          <div className="hint" style={{ marginTop: '6px' }}>
            Changing Employee ID here fixes it in the ERP (login, payroll, records) immediately. If this ID is also registered on
            the physical attendance machine, update it there too, or future punches won't match this employee.
          </div>
        ) : null}
      </>
    );
  if (k === 'personal')
    return (
      <div className="fgrid">
        {empPhoneRow('phone', 'Contact Number')}
        {empPhoneRow('emergency', 'Emergency Contact Number')}
        <div className="field">
          <label>NIC No.</label>
          <input
            id="ef-nic"
            type="text"
            placeholder="12345-1234567-1"
            maxLength="15"
            onInput={(event) => empFormatNic(event.currentTarget)}
          />
        </div>
        {efField('ef-fatherhusband', "Father's / Husband's Name", 'text')}
        <div className="field">
          <label>Spouse Name</label>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input id="ef-spouse" type="text" style={{ flex: '1' }} />
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '11.5px',
                whiteSpace: 'nowrap',
                fontWeight: '600',
                color: 'var(--faint)',
              }}
            >
              <input type="checkbox" id="ef-spousena" onChange={() => empToggleNA('spouse')} />
              {' N/A'}
            </label>
          </div>
        </div>
        <div className="field">
          <label>Mother's Name</label>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input id="ef-mother" type="text" style={{ flex: '1' }} />
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                fontSize: '11.5px',
                whiteSpace: 'nowrap',
                fontWeight: '600',
                color: 'var(--faint)',
              }}
            >
              <input type="checkbox" id="ef-motherna" onChange={() => empToggleNA('mother')} />
              {' N/A'}
            </label>
          </div>
        </div>
        <div className="field">
          <label>Date of Birth</label>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input id="ef-dob" type="date" style={{ flex: '1' }} ref={on('change', () => empRecalcAge())} />
            <span className="hint" style={{ whiteSpace: 'nowrap' }}>
              {'Age: '}
              <b id="ef-age">—</b>
            </span>
          </div>
        </div>
      </div>
    );
  if (k === 'access')
    return (
      <>
        <div className="fgrid">
          {efField('ef-pw', 'Set Password', 'password')}
          {efField('ef-pw2', 'Confirm Password', 'password')}
        </div>
        <div className="hint" style={{ margin: '10px 0 6px' }}>
          {
            'New employee: required. Editing: leave both blank to keep the current password. A password set here is temporary: the employee is asked to choose their own at their next ERP login. Administrators can view it in Users & Roles.'
          }
        </div>
        {canManageAccess() ? (
          <>
            <div
              id="ef-adminrole-note"
              style={{
                display: 'none',
                marginTop: '14px',
                padding: '12px',
                border: '1px solid #F3B8C1',
                borderRadius: '8px',
                background: '#FFF5F6',
                fontSize: '12.5px',
              }}
            />
            <div
              id="ef-erpgrant-box"
              style={{
                marginTop: '14px',
                padding: '12px',
                border: '1px solid var(--line)',
                borderRadius: '8px',
                background: 'var(--soft)',
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <input type="checkbox" id="ef-erpaccess" defaultChecked onChange={() => empToggleErpAccessOn()} />{' '}
                <b style={{ fontSize: '12.5px' }}>Grant ERP login access</b>
              </label>
              <div className="hint" style={{ marginTop: '4px' }}>
                {'Unticked = this employee cannot log into the ERP at all. Ticked but nothing else selected below = a normal '}
                <b>User</b>
                {' account (can log in, sees Home/Dashboard + their own Leave Requests, no other module).'}
              </div>
            </div>
            <div id="ef-erpaccess-wrap">
              <div style={{ marginTop: '14px' }} id="ef-erpmods-box">
                <b style={{ fontSize: '12.5px' }}>Access to ERP modules</b>
                <div className="hint" style={{ marginBottom: '8px' }}>
                  {
                    'Tick only the modules this person needs — or tick none for a plain User (Home only). The Super Admin, Administrator and Sub Admin roles are not given here: they are given in '
                  }
                  <b>{'Administration → Users & Roles'}</b>.
                </div>
                <div className="fgrid" id="ef-erpmods">
                  {EMP_MOD_GROUPS.map((g, i) => (
                    <label key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}>
                      <input type="checkbox" className="ef-mod" value={str(g)} /> {grpLabel(g)}
                    </label>
                  ))}
                </div>
              </div>
              <div style={{ marginTop: '16px' }}>
                <b style={{ fontSize: '12.5px' }}>Access to ISO modules</b>
                <div className="hint" style={{ marginBottom: '6px' }}>
                  Same permission flags used on the ISO/LMS side.
                </div>
                <div className="fgrid">
                  {EMP_ISO_GROUPS.map((g, i) => (
                    <label key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}>
                      <input type="checkbox" id={`ef-iso-${g.k}`} /> {g.l}
                    </label>
                  ))}
                </div>
              </div>
            </div>
            <div style={{ marginTop: '16px' }}>
              <b style={{ fontSize: '12.5px' }}>Reports To (HOD)</b>
              <div className="hint" style={{ marginBottom: '6px' }}>
                When this employee submits a leave request, it is routed to their HOD to decide first — HR only sees it once the
                HOD has made a decision. Leave blank to keep the default: any Human Resources-access user decides it. Only
                Manager-level designations are listed as possible HODs.
              </div>
              {(function () {
                const currentHodId = EMP_EDIT && EMP_EDIT.profile ? EMP_EDIT.profile.reportsTo : null;
                const list = (typeof EMP_LIST !== 'undefined' ? EMP_LIST : []).filter(
                  (emp) =>
                    (!EMP_EDIT || String(emp.id) !== String(EMP_EDIT.id)) &&
                    ((emp.profile && /manager/i.test(emp.profile.designation || '')) ||
                      (currentHodId && String(emp.id) === String(currentHodId))),
                );
                return (
                  <select id="ef-reportsto" style={{ maxWidth: '380px' }}>
                    <option value="">— No HOD (default) —</option>
                    {list.map((emp, i) => (
                      <option key={i} value={emp.id}>
                        {emp.name}
                        {' ('}
                        {emp.employeeId})
                        {emp.profile && emp.profile.designation ? (
                          <>
                            {' — '}
                            {emp.profile.designation}
                          </>
                        ) : null}
                      </option>
                    ))}
                  </select>
                );
              })()}
            </div>
          </>
        ) : (
          <div className="hint">Only an Administrator or Sub Admin can change module access.</div>
        )}
      </>
    );
  if (k === 'employment')
    return (
      <>
        <div className="fgrid">
          {efField('ef-emptype', 'Employment Type', 'select', {
            req: 1,
            options: ['', 'Permanent', 'Probation', 'Contractual', 'Part-time'],
          })}
          {efField('ef-shiftstart', 'Shift Start Time', 'time')}
          {efField('ef-shiftend', 'Shift End Time', 'time')}
          {efField('ef-marital', 'Marital Status', 'select', { options: ['', 'Single', 'Married', 'Divorced', 'Widowed'] })}
          {efField('ef-costcenter', 'Cost Center', 'text')}
          {efField('ef-nationality', 'Nationality', 'text')}
          {efField('ef-visa', 'Visa Number', 'text')}
          {efField('ef-visaexpiry', 'Visa Expiry Date', 'date')}
          {efField('ef-appraisal', 'Appraisal Date', 'date')}
          {efField('ef-confirmation', 'Confirmation Date', 'date')}
          {efField('ef-rejoindate', 'Rejoin Date', 'date')}
          {efField('ef-rejoinreason', 'Rejoin Reason', 'textarea', { full: 1 })}
        </div>
        <div className="hint" style={{ marginTop: '6px' }}>
          {
            'Employment Type decides the Saturday weekly-off rule on the Attendance Report — Permanent gets 2 free Saturdays/month, others have none. See Holidays & Weekly Off.'
          }
        </div>
      </>
    );
  if (k === 'comp') {
    const fsDays = EMP_FIELD_SHIFT_DAYS || 0;
    return (
      <>
        <div className="card" style={{ padding: '18px 20px', marginBottom: '16px' }}>
          <div style={{ fontWeight: '700', fontSize: '13.5px', marginBottom: '4px' }}>Pay Type</div>
          <div className="hint" style={{ marginBottom: '14px' }}>
            Choose how this employee is paid — fill in only one of the two rates below. Payroll adds either one into Gross Payable
            exactly the same way.
          </div>
          <div className="att-tabs" id="ef-paytype-tabs" style={{ display: 'inline-flex', marginBottom: '16px' }}>
            <button type="button" className="att-tab" data-v="monthly" onClick={(event) => empPickPayType(event.currentTarget)}>
              Monthly Salary
            </button>
            <button type="button" className="att-tab" data-v="daily" onClick={(event) => empPickPayType(event.currentTarget)}>
              Daily Rate (Contractual)
            </button>
          </div>
          <input type="hidden" id="ef-paytype" defaultValue="monthly" />
          <div className="fgrid">
            <div id="ef-paytype-monthly-zone">{efField('ef-gross', 'Gross Salary', 'number', { step: '0.01' })}</div>
            <div id="ef-paytype-daily-zone" style={{ display: 'none' }}>
              {efField('ef-perday', 'Per Day Rate', 'number', { step: '0.01' })}
            </div>
            {efField('ef-currency', 'Currency', 'select', { options: ['PKR', 'AED', 'USD', 'SAR', 'GBP', 'EUR', 'QAR', 'OMR'] })}
          </div>
          <div className="hint" id="ef-paytype-monthly-hint" style={{ marginTop: '8px' }}>
            Enter only the total Gross Salary — Basic, House Rent and Utility Allowance below are worked out automatically using
            the standard split ({Math.round(EMP_SALARY_SPLIT.basic * 100)}
            {'% / '}
            {Math.round(EMP_SALARY_SPLIT.hra * 100)}
            {'% / '}
            {Math.round(EMP_SALARY_SPLIT.utility * 100)}%).
          </div>
          <div className="hint" id="ef-paytype-daily-hint" style={{ marginTop: '8px', display: 'none' }}>
            Paid per day actually worked instead of a fixed monthly salary — for contractual staff. Payroll multiplies this rate
            by the employee's paid days in the period, exactly as Gross Salary ÷ days does for a salaried employee.
          </div>
          <div className="kpis" id="ef-paytype-monthly-kpis" style={{ marginTop: '12px' }}>
            <div className="kpi">
              <span>Basic Salary ({Math.round(EMP_SALARY_SPLIT.basic * 100)}%)</span>
              <b id="ef-salary-out">0.00</b>
            </div>
            <div className="kpi">
              <span>House Rent Allowance ({Math.round(EMP_SALARY_SPLIT.hra * 100)}%)</span>
              <b id="ef-hra-out">0.00</b>
            </div>
            <div className="kpi">
              <span>Utility Allowance ({Math.round(EMP_SALARY_SPLIT.utility * 100)}%)</span>
              <b id="ef-utility-out">0.00</b>
            </div>
          </div>
          <input type="hidden" id="ef-salary" />
          <input type="hidden" id="ef-hra" />
          <input type="hidden" id="ef-utility" />
        </div>
        <div className="card" style={{ padding: '18px 20px' }}>
          <div style={{ fontWeight: '700', fontSize: '13.5px', marginBottom: '4px' }}>Field Allowance — Per Day Rate</div>
          <div className="hint" style={{ margin: '4px 0 10px' }}>
            Separate from the pay type above — varies per employee (e.g. Operations staff). Enter the rate this employee earns for
            each day JLR has them out on a field job; Payroll multiplies this rate by however many of those days fall in the
            payroll's own date range — the figure below is just this calendar month's count, for reference.
          </div>
          <div className="fgrid">{efField('ef-fieldallow', 'Field Allowance (Per Day)', 'number', { step: '0.01' })}</div>
          <div className="kpis" style={{ marginTop: '12px' }}>
            <div className="kpi">
              <span>Field Days this month (JLR)</span>
              <b id="ef-fieldallow-days">{fsDays}</b>
            </div>
            <div className="kpi">
              <span>Total Field Allowance</span>
              <b id="ef-fieldallow-total">0.00</b>
            </div>
          </div>
        </div>
        <div className="card" style={{ padding: '18px 20px', marginTop: '16px' }} id="emp-allow-zone">
          {empAllowGrid()}
        </div>
        <div className="card" style={{ padding: '18px 20px', marginTop: '16px' }} id="emp-deduct-zone">
          {empDeductGrid()}
        </div>
        <div className="card" style={{ padding: '18px 20px', marginTop: '16px' }}>
          <div style={{ fontWeight: '700', fontSize: '13.5px', marginBottom: '4px' }}>Loan</div>
          <div className="hint" style={{ margin: '4px 0 10px' }}>
            A loan HR has given this employee, with a fixed monthly deduction — kept separate from salary. Record a payment each
            time the monthly amount is deducted (or a one-off extra payment / waiver), and the remaining balance updates
            automatically.
          </div>
          <div id="ef-loan-wrap">
            {EMP_EDIT ? (
              <div className="empty">Loading…</div>
            ) : (
              <div className="hint">Save this employee first, then a loan can be added.</div>
            )}
          </div>
        </div>
      </>
    );
  }
  if (k === 'address')
    return (
      <div className="fgrid">
        {efField('ef-homeaddr', 'Home Address', 'textarea', { full: 1 })}
        {efField('ef-mailaddr', 'Mailing Address', 'textarea', { full: 1 })}
      </div>
    );
  if (k === 'bank') {
    const bankOpts = collRead('shared_banks').map((b) => b.name);
    if (EMP_EDIT && EMP_EDIT.profile && EMP_EDIT.profile.bankName) bankOpts.push(EMP_EDIT.profile.bankName); // so an existing employee's current bank is always selectable, even if it's not (yet) on the shared list
    return (
      <div className="fgrid">
        {efSelectAddNew('ef-bankname', 'Bank Name', bankOpts, false)}
        {efField('ef-iban', 'IBAN #', 'text')}
        {efField('ef-accno', 'Account No.', 'text')}
        {efField('ef-accounttitle', 'Account Title', 'text')}
      </div>
    );
  }
  if (k === 'ref')
    return (
      <div className="fgrid">
        {efField('ef-refname', 'Reference Name', 'text')}
        {efField('ef-refcontact', 'Contact', 'text')}
        {efField('ef-refemail', 'Email', 'email')}
        {efField('ef-refoffice', 'Office Name', 'text')}
      </div>
    );
  if (k === 'kin')
    return (
      <div className="fgrid">
        {efField('ef-kinname', 'Name', 'text')}
        {efField('ef-kinrelation', 'Relation', 'select', {
          options: ['', 'Father', 'Mother', 'Spouse', 'Brother', 'Sister', 'Son', 'Daughter', 'Other'],
        })}
        {efField('ef-kincontact', 'Contact', 'text')}
        {efField('ef-kinnic', 'NIC', 'text')}
        {efField('ef-kinemail', 'Email', 'email')}
      </div>
    );
  if (k === 'docs') return <div id="emp-docs-box">{empDocsFormHtml()}</div>;
  if (k === 'card')
    return (
      <>
        <div className="hint" style={{ marginBottom: '8px' }}>
          {'The digital business card and email signature this person sees under '}
          <b>{'My Card & Signature'}</b>
          {
            '. It starts from the details on the other tabs; what is changed here is kept with the employee when the employee is saved. '
          }
          <button className="btn ghost small" style={{ marginLeft: '6px' }} onClick={() => empCardReset()}>
            Start again from the employee's details
          </button>
        </div>
        {cardFrameHtml('hr')}
      </>
    );
  return '';
}
/* ---- Sign / Stamp editor (shared by the Add/Edit Employee form's
   "Photo & Documents" tab and the Employee View's "Documents" tab) ----
   signEditOpen(file,onSave) loads whatever image was picked onto the
   canvas, lets the user drag-crop it and slide a brightness threshold that
   turns every pixel at or above it transparent (plain paper is bright;
   ink/stamp ink is not) — a deliberately simple approach with no server or
   third-party dependency, good enough for a scanned/photographed signature
   on a plain sheet. onSave(blob) fires with the final cropped, background-
   removed PNG once the user clicks "Use this Sign / Stamp". */
export let SIGN_EDIT = { imgData: null, w: 0, h: 0, crop: null, dragStart: null, onSave: null };
export function signEditOpen(file, onSave) {
  if (!file) return;
  if (!/^image\//.test(file.type)) {
    toast('The sign/stamp must be an image file.', 'err');
    return;
  }
  const img = new Image(),
    u = URL.createObjectURL(file);
  img.onload = () => {
    URL.revokeObjectURL(u);
    const sc = Math.min(1, 1200 / Math.max(img.width, img.height));
    const w = Math.round(img.width * sc),
      h = Math.round(img.height * sc);
    const cv = document.getElementById('sign-canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    SIGN_EDIT = { imgData: ctx.getImageData(0, 0, w, h), w, h, crop: null, dragStart: null, onSave };
    document.getElementById('sign-threshold').value = 200;
    document.getElementById('sign-err').style.display = 'none';
    signRedraw();
    openModal('signeditmodal');
  };
  img.onerror = () => {
    URL.revokeObjectURL(u);
    toast('That file is not a readable image.', 'err');
  };
  img.src = u;
}
// Luminance-based cutoff: paper (bright) -> alpha 0, ink/stamp (dark) ->
// alpha 255. Shared by the live preview and the final export below so they
// never disagree on what the slider actually does.
export function signMaskedData(src, th) {
  const out = new ImageData(src.width, src.height);
  for (let p = 0; p < src.data.length; p += 4) {
    const r = src.data[p],
      g = src.data[p + 1],
      b = src.data[p + 2];
    out.data[p] = r;
    out.data[p + 1] = g;
    out.data[p + 2] = b;
    out.data[p + 3] = 0.299 * r + 0.587 * g + 0.114 * b >= th ? 0 : 255;
  }
  return out;
}
export function signRedraw() {
  if (!SIGN_EDIT.imgData) return;
  const cv = document.getElementById('sign-canvas'),
    ctx = cv.getContext('2d');
  const th = +document.getElementById('sign-threshold').value;
  ctx.putImageData(signMaskedData(SIGN_EDIT.imgData, th), 0, 0);
  const c = SIGN_EDIT.crop;
  if (c) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    ctx.fillRect(0, 0, cv.width, c.y);
    ctx.fillRect(0, c.y + c.h, cv.width, cv.height - (c.y + c.h));
    ctx.fillRect(0, c.y, c.x, c.h);
    ctx.fillRect(c.x + c.w, c.y, cv.width - (c.x + c.w), c.h);
    ctx.strokeStyle = '#D7263D';
    ctx.lineWidth = 2;
    ctx.strokeRect(c.x + 1, c.y + 1, Math.max(0, c.w - 2), Math.max(0, c.h - 2));
    ctx.restore();
  }
}
export function signCanvasPos(e) {
  const cv = document.getElementById('sign-canvas'),
    r = cv.getBoundingClientRect();
  return {
    x: Math.round((e.clientX - r.left) * (cv.width / r.width)),
    y: Math.round((e.clientY - r.top) * (cv.height / r.height)),
  };
}
export function signDragStart(e) {
  if (!SIGN_EDIT.imgData) return;
  SIGN_EDIT.dragStart = signCanvasPos(e);
  SIGN_EDIT.crop = { x: SIGN_EDIT.dragStart.x, y: SIGN_EDIT.dragStart.y, w: 0, h: 0 };
}
export function signDragMove(e) {
  if (!SIGN_EDIT.dragStart) return;
  const p = signCanvasPos(e),
    x0 = SIGN_EDIT.dragStart.x,
    y0 = SIGN_EDIT.dragStart.y;
  SIGN_EDIT.crop = {
    x: Math.max(0, Math.min(x0, p.x)),
    y: Math.max(0, Math.min(y0, p.y)),
    w: Math.min(SIGN_EDIT.w, Math.abs(p.x - x0)),
    h: Math.min(SIGN_EDIT.h, Math.abs(p.y - y0)),
  };
  signRedraw();
}
export function signDragEnd() {
  SIGN_EDIT.dragStart = null;
}
export function signResetCrop() {
  SIGN_EDIT.crop = null;
  signRedraw();
}
export function signEditApply() {
  if (!SIGN_EDIT.imgData) return;
  const err = document.getElementById('sign-err');
  err.style.display = 'none';
  const full = { x: 0, y: 0, w: SIGN_EDIT.w, h: SIGN_EDIT.h };
  const c = SIGN_EDIT.crop && SIGN_EDIT.crop.w > 4 && SIGN_EDIT.crop.h > 4 ? SIGN_EDIT.crop : full;
  const th = +document.getElementById('sign-threshold').value;
  const masked = signMaskedData(SIGN_EDIT.imgData, th);
  const out = document.createElement('canvas');
  out.width = c.w;
  out.height = c.h;
  const octx = out.getContext('2d'),
    od = octx.createImageData(c.w, c.h);
  for (let yy = 0; yy < c.h; yy++)
    for (let xx = 0; xx < c.w; xx++) {
      const sp = ((yy + c.y) * masked.width + (xx + c.x)) * 4,
        dp = (yy * c.w + xx) * 4;
      od.data[dp] = masked.data[sp];
      od.data[dp + 1] = masked.data[sp + 1];
      od.data[dp + 2] = masked.data[sp + 2];
      od.data[dp + 3] = masked.data[sp + 3];
    }
  octx.putImageData(od, 0, 0);
  out.toBlob((blob) => {
    if (!blob) {
      err.textContent = 'Could not process the image.';
      err.style.display = 'block';
      return;
    }
    const onSave = SIGN_EDIT.onSave;
    closeModal('signeditmodal');
    SIGN_EDIT = { imgData: null, w: 0, h: 0, crop: null, dragStart: null, onSave: null };
    if (onSave) onSave(blob);
  }, 'image/png');
}
export function signEditCancel() {
  closeModal('signeditmodal');
  SIGN_EDIT = { imgData: null, w: 0, h: 0, crop: null, dragStart: null, onSave: null };
}
/* ---- Add/Edit Employee form: "Photo & Documents" tab ----
   Files picked here wait in the browser and are uploaded right after the
   employee itself is saved (a brand-new employee has no id until then).
   For an existing employee, files already on the server are listed too —
   removing one of those takes effect immediately. */
export let EMP_Q = { photo: null, photoUrl: null, sign: null, signUrl: null, stamp: null, stampUrl: null, docs: [] },
  EMP_SAVED = [],
  EMP_SAVED_PHOTO_URL = null,
  EMP_SAVED_SIGN_URL = null,
  EMP_SAVED_STAMP_URL = null;
export function empQReset() {
  if (EMP_Q.photoUrl) URL.revokeObjectURL(EMP_Q.photoUrl);
  if (EMP_Q.signUrl) URL.revokeObjectURL(EMP_Q.signUrl);
  if (EMP_Q.stampUrl) URL.revokeObjectURL(EMP_Q.stampUrl);
  if (EMP_SAVED_PHOTO_URL) URL.revokeObjectURL(EMP_SAVED_PHOTO_URL);
  if (EMP_SAVED_SIGN_URL) URL.revokeObjectURL(EMP_SAVED_SIGN_URL);
  if (EMP_SAVED_STAMP_URL) URL.revokeObjectURL(EMP_SAVED_STAMP_URL);
  EMP_Q = { photo: null, photoUrl: null, sign: null, signUrl: null, stamp: null, stampUrl: null, docs: [] };
  EMP_SAVED = [];
  EMP_SAVED_PHOTO_URL = null;
  EMP_SAVED_SIGN_URL = null;
  EMP_SAVED_STAMP_URL = null;
}
// Sign and Stamp are two separate items (not one combined thing) — each
// its own card, own queued blob, own saved-file category, but both reuse
// the exact same crop+background-removal editor (signEditOpen() above).
export function empMarkCardHtml(kind, label, hintExtra) {
  // kind: 'sign' or 'stamp' -> EMP_Q.sign/EMP_Q.signUrl or EMP_Q.stamp/EMP_Q.stampUrl,
  // category 'Signature'/'Stamp', element ids emp-sign-file/emp-stamp-file.
  const cat = kind === 'sign' ? 'Signature' : 'Stamp';
  const q = EMP_Q[kind],
    qUrl = EMP_Q[kind + 'Url'];
  const savedUrl = kind === 'sign' ? EMP_SAVED_SIGN_URL : EMP_SAVED_STAMP_URL;
  const pic = qUrl || savedUrl;
  const saved = EMP_SAVED.find((f) => f.category === cat);
  const fileId = 'emp-' + kind + '-file';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '18px' }}>
      <div
        style={css(
          `width:110px;height:110px;border-radius:10px;overflow:hidden;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:12px;${pic ? 'background:repeating-conic-gradient(#e3e6ea 0% 25%, #fff 0% 50%) 0 0/14px 14px' : 'background:var(--soft)'}`,
        )}
      >
        {pic ? (
          <img src={pic} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
        ) : (
          'No ' + label.toLowerCase()
        )}
      </div>
      <div>
        <div style={{ fontWeight: '700', marginBottom: '4px' }}>{label}</div>
        <div className="hint" style={{ marginBottom: '8px' }}>
          {hintExtra}
          {' — background is removed before saving'}
          {q ? (
            <>
              {' · '}
              <b>will be saved when you click Save employee</b>
            </>
          ) : null}
        </div>
        <button type="button" className="btn ghost small" onClick={() => document.getElementById(str(fileId)).click()}>
          {pic ? 'Change ' + label.toLowerCase() : 'Choose ' + label.toLowerCase()}
        </button>{' '}
        {q ? (
          <>
            <button type="button" className="btn ghost small" onClick={() => empClearQueuedMark(str(kind))}>
              Undo
            </button>{' '}
          </>
        ) : null}
        {!q && saved ? (
          <button
            type="button"
            className="btn ghost small"
            style={{ color: '#b42318' }}
            onClick={() => empSavedDocDelete(saved.id)}
          >
            Remove
          </button>
        ) : null}
        <input
          type="file"
          id={fileId}
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(event) => empPickMark(str(kind), event.currentTarget.files)}
        />
      </div>
    </div>
  );
}
export function empDocsFormHtml() {
  const pic = EMP_Q.photoUrl || EMP_SAVED_PHOTO_URL;
  const savedPhoto = EMP_SAVED.find((f) => f.category === 'Photo');
  const savedDocs = EMP_SAVED.filter((f) => f.category !== 'Photo' && f.category !== 'Signature' && f.category !== 'Stamp');
  const photoCard = (
    <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '18px' }}>
      <div
        style={css(
          `width:110px;height:110px;border-radius:10px;background:var(--soft) center/cover no-repeat;${pic ? `background-image:url(${pic});` : ''}display:flex;align-items:center;justify-content:center;font-size:12px;flex-shrink:0`,
        )}
      >
        {pic ? null : 'No photo'}
      </div>
      <div>
        <div style={{ fontWeight: '700', marginBottom: '4px' }}>Photograph</div>
        <div className="hint" style={{ marginBottom: '8px' }}>
          JPG / PNG — resized automatically
          {EMP_Q.photo ? (
            <>
              {' · '}
              <b>will be saved when you click Save employee</b>
            </>
          ) : null}
        </div>
        <button type="button" className="btn ghost small" onClick={() => document.getElementById('emp-photo-file').click()}>
          {pic ? 'Change photo' : 'Choose photo'}
        </button>{' '}
        {EMP_Q.photo ? (
          <>
            <button type="button" className="btn ghost small" onClick={() => empClearQueuedPhoto()}>
              Undo
            </button>{' '}
          </>
        ) : null}
        {!EMP_Q.photo && savedPhoto ? (
          <button
            type="button"
            className="btn ghost small"
            style={{ color: '#b42318' }}
            onClick={() => empSavedDocDelete(savedPhoto.id)}
          >
            Remove
          </button>
        ) : null}
        <input
          type="file"
          id="emp-photo-file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(event) => empPickPhoto(event.currentTarget.files)}
        />
      </div>
    </div>
  );
  const signCard = empMarkCardHtml('sign', 'Sign', 'A photo of the signature');
  const stampCard = empMarkCardHtml('stamp', 'Stamp', 'A photo of the stamp/seal');
  const rowSaved = (f) => (
    <tr>
      <td>
        <b>{f.name}</b>
      </td>
      <td>
        <span className="pill b">{f.category}</span>
      </td>
      <td className="num">{attSize(f.size)}</td>
      <td>Saved</td>
      <td>
        <button type="button" className="btn ghost small" onClick={() => empSavedDocDownload(f.id)}>
          ↓ Download
        </button>{' '}
        <button type="button" className="del" onClick={() => empSavedDocDelete(f.id)}>
          ✕
        </button>
      </td>
    </tr>
  );
  const rowQ = (d, i) => (
    <tr>
      <td>
        <b>{d.file.name}</b>
      </td>
      <td>
        <span className="pill b">{d.category}</span>
      </td>
      <td className="num">{attSize(d.file.size)}</td>
      <td>
        <span className="pill a">On Save</span>
      </td>
      <td>
        <button type="button" className="del" onClick={() => empQRemoveDoc(i)}>
          ✕
        </button>
      </td>
    </tr>
  );
  const all = savedDocs
    .map((x, i) => <Fragment key={i}>{rowSaved(x, i)}</Fragment>)
    .concat(EMP_Q.docs.map((x, i) => <Fragment key={i}>{rowQ(x, i)}</Fragment>));
  const table = all.length ? (
    <table>
      <thead>
        <tr>
          <th>File</th>
          <th>Category</th>
          <th className="num">Size</th>
          <th>Status</th>
          <th />
        </tr>
      </thead>
      <tbody>{all}</tbody>
    </table>
  ) : (
    <div className="empty">No documents added yet.</div>
  );
  return (
    <>
      {photoCard}
      {signCard}
      {stampCard}
      <div style={{ fontWeight: '700', marginBottom: '8px' }}>{'CV & Documents'}</div>
      <div className="fgrid" style={{ marginBottom: '10px' }}>
        <div className="field">
          <label>Category</label>
          <select id="emp-doc-cat">
            {EMP_DOC_CATEGORIES.map((c, i) => (
              <option key={i}>{c}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ alignSelf: 'end' }}>
          <button type="button" className="btn ghost" onClick={() => document.getElementById('emp-doc-file').click()}>
            + Add file(s)
          </button>
          <input
            type="file"
            id="emp-doc-file"
            multiple
            style={{ display: 'none' }}
            onChange={(event) => empPickDocs(event.currentTarget.files)}
          />
        </div>
      </div>
      <div className="hint" style={{ marginBottom: '8px' }}>
        {'PDF, Word, images or any file — up to 15 MB each. New files are uploaded when you click '}
        <b>Save employee</b>.
      </div>
      <div className="tblwrap">{table}</div>
    </>
  );
}
export function empDocsRefreshForm() {
  const box = document.getElementById('emp-docs-box');
  if (!box) return;
  const cat = (document.getElementById('emp-doc-cat') || {}).value;
  show(box, empDocsFormHtml());
  if (cat) {
    const s = document.getElementById('emp-doc-cat');
    if (s) s.value = cat;
  }
  empOfficePush(); // the office card shows the Photograph shown here
}
export function empPickPhoto(list) {
  const f = list && list[0];
  if (!f) return;
  if (!/^image\//.test(f.type)) {
    toast('The photograph must be an image file.', 'err');
    return;
  }
  if (EMP_Q.photoUrl) URL.revokeObjectURL(EMP_Q.photoUrl);
  EMP_Q.photo = f;
  EMP_Q.photoUrl = URL.createObjectURL(f);
  empDocsRefreshForm();
}
export function empClearQueuedPhoto() {
  if (EMP_Q.photoUrl) URL.revokeObjectURL(EMP_Q.photoUrl);
  EMP_Q.photo = null;
  EMP_Q.photoUrl = null;
  empDocsRefreshForm();
}
// kind: 'sign' or 'stamp' — reads/writes EMP_Q.sign/signUrl or
// EMP_Q.stamp/stampUrl, both going through the same shared editor.
export function empPickMark(kind, list) {
  const f = list && list[0];
  if (!f) return;
  signEditOpen(f, (blob) => {
    const urlKey = kind + 'Url';
    if (EMP_Q[urlKey]) URL.revokeObjectURL(EMP_Q[urlKey]);
    EMP_Q[kind] = blob;
    EMP_Q[urlKey] = URL.createObjectURL(blob);
    empDocsRefreshForm();
  });
  document.getElementById('emp-' + kind + '-file').value = '';
}
export function empClearQueuedMark(kind) {
  const urlKey = kind + 'Url';
  if (EMP_Q[urlKey]) URL.revokeObjectURL(EMP_Q[urlKey]);
  EMP_Q[kind] = null;
  EMP_Q[urlKey] = null;
  empDocsRefreshForm();
}
export function empPickDocs(list) {
  const cat = (document.getElementById('emp-doc-cat') || {}).value || 'Other';
  const files = Array.from(list || []);
  const big = files.filter((f) => f.size > 15 * 1048576);
  if (big.length) toast(big.map((f) => f.name).join(', ') + ' is larger than 15 MB — not added.', 'err');
  files.filter((f) => f.size <= 15 * 1048576).forEach((f) => EMP_Q.docs.push({ file: f, category: cat }));
  empDocsRefreshForm();
}
export function empQRemoveDoc(i) {
  EMP_Q.docs.splice(i, 1);
  empDocsRefreshForm();
}
/* Is anything waiting to go up? Asked of the queue itself rather than by
   naming the kinds one at a time - naming them is exactly how the
   signature and the stamp came to be left out of this question, and a
   save that uploaded neither then threw both away without a word.

   The preview URLs are skipped: they are how a queued picture is shown,
   not something to upload. */
export function empQPending() {
  return Object.keys(EMP_Q).some((k) => {
    if (/Url$/.test(k)) return false;
    const v = EMP_Q[k];
    return Array.isArray(v) ? v.length > 0 : !!v;
  });
}
export async function empLoadSavedFiles() {
  if (!EMP_EDIT) return;
  try {
    EMP_SAVED = await api('/api/employee-files/' + EMP_EDIT.id);
    if (EMP_SAVED.some((f) => f.category === 'Photo')) {
      const b = await evFetchBlob('/api/employee-files/' + EMP_EDIT.id + '/photo');
      if (EMP_SAVED_PHOTO_URL) URL.revokeObjectURL(EMP_SAVED_PHOTO_URL);
      EMP_SAVED_PHOTO_URL = URL.createObjectURL(b);
    }
    if (EMP_SAVED.some((f) => f.category === 'Signature')) {
      const b = await evFetchBlob('/api/employee-files/' + EMP_EDIT.id + '/signature');
      if (EMP_SAVED_SIGN_URL) URL.revokeObjectURL(EMP_SAVED_SIGN_URL);
      EMP_SAVED_SIGN_URL = URL.createObjectURL(b);
    }
    if (EMP_SAVED.some((f) => f.category === 'Stamp')) {
      const b = await evFetchBlob('/api/employee-files/' + EMP_EDIT.id + '/stamp');
      if (EMP_SAVED_STAMP_URL) URL.revokeObjectURL(EMP_SAVED_STAMP_URL);
      EMP_SAVED_STAMP_URL = URL.createObjectURL(b);
    }
  } catch (e) {
    console.warn('employee files load failed:', e.message);
  }
  empDocsRefreshForm();
}
export async function empSavedDocDownload(fid) {
  try {
    const blob = await evFetchBlob('/api/employee-files/' + EMP_EDIT.id + '/' + fid + '/download');
    const f = EMP_SAVED.find((x) => x.id === fid);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = f ? f.name : 'document';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  } catch (err) {
    toast('Download failed — ' + err.message, 'err');
  }
}
export async function empSavedDocDelete(fid) {
  if (!confirm('Delete this saved file? This takes effect immediately.')) return;
  try {
    await api('/api/employee-files/' + EMP_EDIT.id + '/' + fid, { method: 'DELETE' });
  } catch (err) {
    toast('NOT deleted — ' + err.message, 'err');
    return;
  }
  const cat = (EMP_SAVED.find((f) => f.id === fid) || {}).category;
  EMP_SAVED = EMP_SAVED.filter((f) => f.id !== fid);
  if (cat === 'Photo' && EMP_SAVED_PHOTO_URL) {
    URL.revokeObjectURL(EMP_SAVED_PHOTO_URL);
    EMP_SAVED_PHOTO_URL = null;
  }
  if (cat === 'Signature' && EMP_SAVED_SIGN_URL) {
    URL.revokeObjectURL(EMP_SAVED_SIGN_URL);
    EMP_SAVED_SIGN_URL = null;
  }
  if (cat === 'Stamp' && EMP_SAVED_STAMP_URL) {
    URL.revokeObjectURL(EMP_SAVED_STAMP_URL);
    EMP_SAVED_STAMP_URL = null;
  }
  empDocsRefreshForm();
  toast('Deleted.', 'ok');
}
/* Runs after the employee row exists. Returns the list of things that
   failed (empty = all good) so the caller can say so without undoing the
   employee save itself. */
export async function empUploadPending(id) {
  const failed = [];
  if (EMP_Q.photo) {
    try {
      const blob = await evShrinkImage(EMP_Q.photo);
      const fd = new FormData();
      fd.append('category', 'Photo');
      fd.append('files', blob, (EMP_Q.photo.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg');
      await api('/api/employee-files/' + id, { method: 'POST', body: fd });
    } catch (e) {
      failed.push('photo (' + e.message + ')');
    }
  }
  if (EMP_Q.sign) {
    try {
      const fd = new FormData();
      fd.append('category', 'Signature');
      fd.append('files', EMP_Q.sign, 'signature.png');
      await api('/api/employee-files/' + id, { method: 'POST', body: fd });
      /* This browser's reports are holding the old answer - very often
         'this person has none'. It is wrong as of now, not in five
         minutes, so it goes now. */
      loadEngine()
        .then(() => engine().signForget(id))
        .catch(() => {});
    } catch (e) {
      failed.push('sign (' + e.message + ')');
    }
  }
  if (EMP_Q.stamp) {
    try {
      const fd = new FormData();
      fd.append('category', 'Stamp');
      fd.append('files', EMP_Q.stamp, 'stamp.png');
      await api('/api/employee-files/' + id, { method: 'POST', body: fd });
      loadEngine()
        .then(() => engine().signForget(id))
        .catch(() => {});
    } catch (e) {
      failed.push('stamp (' + e.message + ')');
    }
  }
  const byCat = {};
  EMP_Q.docs.forEach((d) => {
    (byCat[d.category] = byCat[d.category] || []).push(d.file);
  });
  for (const cat of Object.keys(byCat)) {
    try {
      const fd = new FormData();
      fd.append('category', cat);
      byCat[cat].forEach((f) => fd.append('files', f, f.name));
      await api('/api/employee-files/' + id, { method: 'POST', body: fd });
    } catch (e) {
      failed.push(cat + ' file(s) (' + e.message + ')');
    }
  }
  return failed;
}
export function empToggleErpAccessOn() {
  const on = document.getElementById('ef-erpaccess').checked;
  const wrap = document.getElementById('ef-erpaccess-wrap');
  if (wrap) wrap.style.opacity = on ? '1' : '0.4';
  document.querySelectorAll('#ef-erpaccess-wrap input').forEach((el) => (el.disabled = !on));
}
export function empToggleAdmin(which) {
  const adminEl = document.getElementById('ef-erpadmin'),
    subEl = document.getElementById('ef-erpsubadmin');
  // Administrator and Sub Admin are mutually exclusive with each other and with
  // the individual module checkboxes — ticking one clears/disables the rest.
  if (which === 'admin' && adminEl && adminEl.checked && subEl) subEl.checked = false;
  if (which === 'subadmin' && subEl && subEl.checked && adminEl) adminEl.checked = false;
  const on = (adminEl && adminEl.checked) || (subEl && subEl.checked);
  const wrap = document.getElementById('ef-erpmods');
  if (wrap) wrap.style.opacity = on ? '0.4' : '1';
  document.querySelectorAll('.ef-mod').forEach((cb) => (cb.disabled = on));
}
// Pay Type toggle (Compensation tab) — Monthly Salary and Daily Rate
// (Contractual) are mutually exclusive, enforced two ways: visually (only
// the active one's field is shown) and on save (empSave() nulls out
// whichever one isn't active, as a backstop). empPayTypeShow() only moves
// the toggle's visual state (used on load, where an existing value must
// stay put); empPickPayType() is the user actually clicking a tab, which
// also clears the field that just got hidden so a stale value from before
// never gets saved alongside the new one.
export function empPayTypeShow(v) {
  document.querySelectorAll('#ef-paytype-tabs .att-tab').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
  const pt = document.getElementById('ef-paytype');
  if (pt) pt.value = v;
  const show = (id, on) => {
    const el = document.getElementById(id);
    if (el) el.style.display = on ? '' : 'none';
  };
  show('ef-paytype-monthly-zone', v === 'monthly');
  show('ef-paytype-daily-zone', v === 'daily');
  show('ef-paytype-monthly-hint', v === 'monthly');
  show('ef-paytype-daily-hint', v === 'daily');
  show('ef-paytype-monthly-kpis', v === 'monthly');
}
export function empPickPayType(btn) {
  const v = btn.dataset.v;
  empPayTypeShow(v);
  const clearEl = document.getElementById(v === 'monthly' ? 'ef-perday' : 'ef-gross');
  if (clearEl) clearEl.value = '';
  empRecalcGross();
}
export function empRecalcGross() {
  const v = (id) => +(document.getElementById(id) || {}).value || 0;
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (el) 'value' in el ? (el.value = val) : (el.textContent = val);
  };
  const gross = v('ef-gross');
  const basic = gross * EMP_SALARY_SPLIT.basic,
    hra = gross * EMP_SALARY_SPLIT.hra,
    utility = gross * EMP_SALARY_SPLIT.utility;
  set('ef-salary', basic.toFixed(2));
  set('ef-hra', hra.toFixed(2));
  set('ef-utility', utility.toFixed(2));
  const outEl = (id) => document.getElementById(id);
  if (outEl('ef-salary-out')) outEl('ef-salary-out').textContent = basic.toFixed(2);
  if (outEl('ef-hra-out')) outEl('ef-hra-out').textContent = hra.toFixed(2);
  if (outEl('ef-utility-out')) outEl('ef-utility-out').textContent = utility.toFixed(2);
  const rate = v('ef-fieldallow');
  const total = rate * EMP_FIELD_SHIFT_DAYS;
  if (outEl('ef-fieldallow-total')) outEl('ef-fieldallow-total').textContent = total.toFixed(2);
  if (outEl('ef-fieldallow-days')) outEl('ef-fieldallow-days').textContent = EMP_FIELD_SHIFT_DAYS;
}
export const EMP_COMP_CURRENCIES = ['PKR', 'AED', 'USD', 'SAR', 'GBP', 'EUR', 'QAR', 'OMR'];
/* ---- Other Allowances (Compensation tab) ----
   Each row: {title, amount, cur, validTill}. Added on top of Net Salary at
   payroll time, AFTER tax/deductions are worked out — never taxed, kept
   separate from Gross Salary (see routes/payroll.js's sumActiveCompItems). */
export function empAllowGrid() {
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
        <span style={{ fontWeight: '700', fontSize: '13.5px' }}>Other Allowances</span>
        <button
          className="btn ghost small"
          onClick={() => {
            EMP_ALLOW.push({ cur: 'PKR' });
            empAllowRefresh();
          }}
        >
          + Add allowance
        </button>
      </div>
      <div className="hint" style={{ margin: '4px 0 10px' }}>
        Paid on top of Net Salary each payroll run, while still within its Valid Till — never taxed, separate from Gross Salary.
      </div>
      {EMP_ALLOW.length ? (
        <div className="tblwrap">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th style={{ width: '130px' }}>Amount</th>
                <th style={{ width: '100px' }}>Currency</th>
                <th style={{ width: '150px' }}>Valid Till</th>
                <th style={{ width: '30px' }} />
              </tr>
            </thead>
            <tbody>
              {EMP_ALLOW.map((a, i) => (
                <tr key={i}>
                  <td>
                    <input
                      defaultValue={a.title || ''}
                      onInput={(event) => (EMP_ALLOW[i].title = event.currentTarget.value)}
                      placeholder="e.g. Transport"
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      step="0.01"
                      defaultValue={a.amount || ''}
                      onInput={(event) => (EMP_ALLOW[i].amount = event.currentTarget.value)}
                    />
                  </td>
                  <td>
                    <select onChange={(event) => (EMP_ALLOW[i].cur = event.currentTarget.value)}>
                      {EMP_COMP_CURRENCIES.map((c, i) => (
                        <option key={i} selected={c === (a.cur || 'PKR')}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      type="date"
                      defaultValue={str((a.validTill || '').slice(0, 10))}
                      ref={on('change', (event) => (EMP_ALLOW[i].validTill = event.currentTarget.value))}
                    />
                  </td>
                  <td>
                    <button
                      className="del"
                      onClick={() => {
                        EMP_ALLOW.splice(i, 1);
                        empAllowRefresh();
                      }}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="hint">No other allowances on file.</div>
      )}
    </>
  );
}
export function empAllowRefresh() {
  const z = document.getElementById('emp-allow-zone');
  if (z) show(z, empAllowGrid());
}
/* ---- Other Deductions (Compensation tab) ----
   Each row: {title, amount, validTill}. Subtracted from Net Salary each
   payroll run while still within its Valid Till — same currency as the
   employee's own salary, no separate currency field needed. */
export function empDeductGrid() {
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
        <span style={{ fontWeight: '700', fontSize: '13.5px' }}>Other Deductions</span>
        <button
          className="btn ghost small"
          onClick={() => {
            EMP_DEDUCT.push({});
            empDeductRefresh();
          }}
        >
          + Add deduction
        </button>
      </div>
      <div className="hint" style={{ margin: '4px 0 10px' }}>
        Deducted from Net Salary each payroll run while still within its Valid Till.
      </div>
      {EMP_DEDUCT.length ? (
        <div className="tblwrap">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th style={{ width: '130px' }}>Amount</th>
                <th style={{ width: '150px' }}>Valid Till</th>
                <th style={{ width: '30px' }} />
              </tr>
            </thead>
            <tbody>
              {EMP_DEDUCT.map((d, i) => (
                <tr key={i}>
                  <td>
                    <input
                      defaultValue={d.title || ''}
                      onInput={(event) => (EMP_DEDUCT[i].title = event.currentTarget.value)}
                      placeholder="e.g. Advance recovery"
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      step="0.01"
                      defaultValue={d.amount || ''}
                      onInput={(event) => (EMP_DEDUCT[i].amount = event.currentTarget.value)}
                    />
                  </td>
                  <td>
                    <input
                      type="date"
                      defaultValue={str((d.validTill || '').slice(0, 10))}
                      ref={on('change', (event) => (EMP_DEDUCT[i].validTill = event.currentTarget.value))}
                    />
                  </td>
                  <td>
                    <button
                      className="del"
                      onClick={() => {
                        EMP_DEDUCT.splice(i, 1);
                        empDeductRefresh();
                      }}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="hint">No other deductions on file.</div>
      )}
    </>
  );
}
export function empDeductRefresh() {
  const z = document.getElementById('emp-deduct-zone');
  if (z) show(z, empDeductGrid());
}
// Loads this employee's JLR field-day count for the current calendar month
// (the same count Payroll multiplies the Field Allowance rate by, just for
// whatever date range that payroll run covers) so the running total shown
// here is at least a reasonable, always-fresh estimate.
export async function empLoadFieldShiftDays() {
  EMP_FIELD_SHIFT_DAYS = 0;
  if (!EMP_EDIT) return;
  try {
    const r = await api('/api/attendance/field-days/' + EMP_EDIT.id);
    EMP_FIELD_SHIFT_DAYS = r.days || 0;
  } catch (e) {
    EMP_FIELD_SHIFT_DAYS = 0;
  }
  empRecalcGross();
}
/* ---- Loan (Compensation tab) ---- */
export async function empLoadLoan() {
  const wrap = document.getElementById('ef-loan-wrap');
  if (!wrap || !EMP_EDIT) return;
  show(wrap, <div className="empty">Loading…</div>);
  try {
    const loans = await api('/api/loans/' + EMP_EDIT.id); // every loan ever added for this employee, Active + Closed
    const active = loans.find((l) => l.status === 'Active');
    show(
      wrap,
      <>
        {active ? empLoanActiveHtml(active) : empLoanAddFormHtml()}
        {empLoanHistoryHtml(loans)}
      </>,
    );
  } catch (e) {
    show(
      wrap,
      <div className="empty">
        {'Failed to load: '}
        {e.message}
      </div>,
    );
  }
}
// Every loan this employee has ever had on file, Active or Closed — the
// Active one already gets its own payment form/ledger above; this is so a
// PAST loan (paid off, waived, or one that was simply never shown again
// once it stopped being Active) is still visible, with a Delete for one
// entered by mistake — the backend (DELETE /api/loans/:id) only allows
// deleting a loan that has zero payments recorded against it; one with
// payments already against it has to be paid off/waived instead, never
// deleted, so its ledger stays intact.
export function empLoanHistoryHtml(loans) {
  if (!loans.length) return '';
  return (
    <div style={{ marginTop: '16px' }}>
      <b style={{ fontSize: '12.5px' }}>Loan History</b>
      <div className="hint" style={{ margin: '4px 0 6px' }}>
        Every loan on file for this employee. One with no payments recorded yet can be deleted — e.g. added by mistake. Once a
        payment is logged against it, it can only be paid off or waived, never deleted.
      </div>
      <div className="tblwrap">
        <table>
          <thead>
            <tr>
              <th>Added</th>
              <th className="num">Principal</th>
              <th className="num">Monthly Deduction</th>
              <th>Status</th>
              <th className="num">Remaining</th>
              <th>Notes</th>
              <th className="no-print" />
            </tr>
          </thead>
          <tbody>
            {loans.map((l, i) => (
              <tr key={i}>
                <td>{String(l.createdAt || '').slice(0, 10)}</td>
                <td className="num">
                  {l.principalAmount.toFixed(2)} {l.currency}
                </td>
                <td className="num">{l.monthlyDeduction.toFixed(2)}</td>
                <td>
                  <span className={`pill ${l.status === 'Active' ? 'g' : 'b'}`}>{l.status}</span>
                </td>
                <td className="num">{l.remaining.toFixed(2)}</td>
                <td>{l.notes || ''}</td>
                <td className="no-print">
                  {l.payments.length ? (
                    <span className="hint" title="Has payments recorded — pay off or waive it instead of deleting">
                      —
                    </span>
                  ) : (
                    <button className="btn ghost small" onClick={() => empLoanDelete(l.id)}>
                      🗑 Delete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
export async function empLoanDelete(loanId) {
  if (!confirm('Delete this loan entry? This cannot be undone.')) return;
  try {
    await api('/api/loans/' + loanId, { method: 'DELETE' });
    toast('Loan deleted.', 'ok');
    empLoadLoan();
  } catch (e) {
    toast(e.message, 'err');
  }
}
export function empLoanAddFormHtml() {
  return (
    <>
      <div className="fgrid">
        {efField('loan-principal', 'Loan Amount', 'number', { step: '0.01' })}
        {efField('loan-monthly', 'Monthly Deduction', 'number', { step: '0.01' })}
        {efField('loan-notes', 'Notes (optional)', 'text')}
      </div>
      <div className="lerr" id="loan-err" style={{ display: 'none' }} />
      <div className="actions">
        <button className="btn" onClick={() => empLoanCreate()}>
          + Add Loan
        </button>
      </div>
    </>
  );
}
export function empLoanActiveHtml(loan) {
  const cur = document.getElementById('ef-currency') ? document.getElementById('ef-currency').value : loan.currency;
  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span>Loan Amount</span>
          <b>
            {loan.principalAmount.toFixed(2)} {loan.currency}
          </b>
        </div>
        <div className="kpi">
          <span>Monthly Deduction</span>
          <b>{loan.monthlyDeduction.toFixed(2)}</b>
        </div>
        <div className="kpi">
          <span>Total Paid</span>
          <b>{loan.totalPaid.toFixed(2)}</b>
        </div>
        <div className="kpi">
          <span>Remaining</span>
          <b className={loan.remaining > 0 ? 'warn' : undefined}>{loan.remaining.toFixed(2)}</b>
        </div>
        <div className="kpi">
          <span>Months Paid / Remaining</span>
          <b>
            {loan.monthsPaid}
            {' / '}
            {loan.monthsRemaining == null ? '—' : loan.monthsRemaining}
          </b>
        </div>
      </div>
      {loan.notes ? (
        <div className="hint" style={{ marginTop: '6px' }}>
          {'Note: '}
          {loan.notes}
        </div>
      ) : null}
      <div style={{ marginTop: '12px' }}>
        <b style={{ fontSize: '12.5px' }}>Record a Payment</b>
        <div className="fgrid" style={{ marginTop: '6px' }}>
          {efField('loanpay-amount', 'Amount', 'number', { step: '0.01' })}
          {efField('loanpay-type', 'Type', 'select', {
            options: [
              { v: 'Monthly', l: 'Monthly Deduction' },
              { v: 'Extra', l: 'Extra Payment' },
              { v: 'Waiver', l: 'Waiver (written off)' },
            ],
          })}
          {efField('loanpay-date', 'Date', 'date')}
        </div>
        <div className="lerr" id="loanpay-err" style={{ display: 'none' }} />
        <div className="actions">
          <button className="btn" onClick={() => empLoanPay(loan.id)}>
            Record Payment
          </button>
        </div>
      </div>
      {loan.payments.length ? (
        <div style={{ marginTop: '12px' }}>
          <b style={{ fontSize: '12.5px' }}>Payment History</b>
          <div className="tblwrap" style={{ marginTop: '6px' }}>
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th className="num">Amount</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {loan.payments.map((p, i) => (
                  <tr key={i}>
                    <td>{String(p.date).slice(0, 10)}</td>
                    <td>{p.type}</td>
                    <td className="num">{p.amount.toFixed(2)}</td>
                    <td>{p.notes || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </>
  );
}
export async function empLoanCreate() {
  const err = document.getElementById('loan-err');
  err.style.display = 'none';
  const v = (id) => document.getElementById(id).value;
  const principalAmount = v('loan-principal'),
    monthlyDeduction = v('loan-monthly');
  if (!(+principalAmount > 0) || !(+monthlyDeduction > 0)) {
    err.textContent = 'Loan Amount and Monthly Deduction must both be greater than 0.';
    err.style.display = 'block';
    return;
  }
  try {
    await api('/api/loans', {
      method: 'POST',
      body: JSON.stringify({
        employeeId: EMP_EDIT.id,
        principalAmount,
        monthlyDeduction,
        currency: document.getElementById('ef-currency') ? document.getElementById('ef-currency').value : 'PKR',
        notes: v('loan-notes') || null,
      }),
    });
    toast('Loan added.', 'ok');
    empLoadLoan();
  } catch (e) {
    err.textContent = e.message;
    err.style.display = 'block';
    toast(e.message, 'err');
  }
}
export async function empLoanPay(loanId) {
  const err = document.getElementById('loanpay-err');
  err.style.display = 'none';
  const v = (id) => document.getElementById(id).value;
  const amount = v('loanpay-amount'),
    type = v('loanpay-type'),
    date = v('loanpay-date') || today();
  if (!(+amount > 0)) {
    err.textContent = 'Amount must be greater than 0.';
    err.style.display = 'block';
    return;
  }
  try {
    await api('/api/loans/' + loanId + '/payments', {
      method: 'POST',
      body: JSON.stringify({ amount, type, date, notes: null }),
    });
    toast('Payment recorded.', 'ok');
    empLoadLoan();
  } catch (e) {
    err.textContent = e.message;
    err.style.display = 'block';
    toast(e.message, 'err');
  }
}
export function empFormatNic(el) {
  let v = el.value.replace(/\D/g, '').slice(0, 13);
  let out = v;
  if (v.length > 5) out = v.slice(0, 5) + '-' + v.slice(5, 12) + (v.length > 12 ? '-' + v.slice(12) : '');
  el.value = out;
}
export function empToggleNA(which) {
  const chk = document.getElementById('ef-' + which + 'na');
  const inp = document.getElementById('ef-' + which);
  if (!chk || !inp) return;
  inp.disabled = chk.checked;
  if (chk.checked) inp.value = '';
}
export function empRecalcAge() {
  const dobEl = document.getElementById('ef-dob');
  const ageEl = document.getElementById('ef-age');
  if (!dobEl || !ageEl) return;
  const dob = dobEl.value;
  if (!dob) {
    ageEl.textContent = '—';
    return;
  }
  const d = new Date(dob + 'T00:00:00'),
    now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  ageEl.textContent = age >= 0 && age < 130 ? age + ' yrs' : '—';
}

/* Other files change these through here: an import is read-only. */
export function set_FORM_GUARD(v) {
  return (FORM_GUARD = v);
}
export function set_EMP_ALLOW(v) {
  return (EMP_ALLOW = v);
}
export function set_EMP_DEDUCT(v) {
  return (EMP_DEDUCT = v);
}
