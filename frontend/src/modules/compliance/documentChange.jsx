import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { closeModal, esc, openModal, toast, today, uid } from '../core/storage.jsx';
import { nextAutoCode } from '../core/fields.jsx';
import { SESSION, api } from '../core/auth.js';
import { isAdmin } from '../core/masterData.jsx';
import { showErrEl } from '../hr/payroll.jsx';
import { EMP_LIST, set_EMP_LIST } from '../hr/businessCard.jsx';
import { coll, collSet } from '../crm/services.jsx';
import { selx, selxId } from '../core/searchSelect.jsx';

export const CRM_CUST_TYPE_PILL = { Customer: 'b', Vendor: 'a', Both: 'g' };
/* ================================================================
   DCR — Document Change Request (Compliance). A bespoke screen, not a
   generic MODULES entry: the form has fixed, titled sections (two of
   them — Change of Request and Instances of Change — with a conditional
   "Other: ___" sub-field), three QHSE-only sections, and opens as a
   near-fullscreen modal rather than the small generic edit modal. Saved
   through the same generic erp_records table every Compliance screen
   uses (server-backed — see MODULE_GROUP in records.js), called
   directly here rather than through coll()/SERVER_MODS since this
   screen owns its own fetch/save, the same way Leave Requests does.
   ================================================================ */
export const DCR_CHANGE_TYPES = [
  'Hardware',
  'Software',
  'Network',
  'Application',
  'H&S Protocols',
  'Operational Procedure',
  'Environment',
  'Others',
];
export const DCR_INSTANCES = ['Scheduled', 'Unscheduled', 'Emergency', 'Other'];
export const DCR_PRIORITIES = ['Urgent', 'Normal', 'Low'];
export const DCR_IMPACT_LEVELS = ['Significant', 'Negligible', 'No Impact', 'NA'];
export const DCR_APPROVALS = ['Approved', 'Rejected', 'Postponed'];
export const DCR_CLOSING_STATUSES = ['Successfully Completed', 'CAR(s) Generated', 'Terminated', 'Postponed'];
export let DCR_LIST = [],
  DCR_EDIT = null,
  DCR_FILTER = '';
// Only QHSE & Quality department staff (or an Administrator/Sub Admin) may
// fill the Impact Analysis / Approval / Closing sections — everyone else
// files a plain change request. Front-end gate only, same granularity as
// every other role check in this app's generic screens (the shared
// erp_records save endpoint has no field-level permissions of its own) —
// it hides the UI rather than cryptographically preventing a write.
export function dcrIsQhse() {
  if (!SESSION) return false;
  if (isAdmin() || SESSION.role === 'Sub Admin') return true;
  const me = coll('employees').find((e) => String(e.isoId) === String(SESSION.uid));
  return !!(me && me.dept === 'QHSE & Quality');
}
export function dcrBadge(r) {
  return r.closingStatus || r.approval || 'Open';
}
export function dcrBadgeCls(s) {
  if (s === 'Approved' || s === 'Successfully Completed') return 'g';
  if (s === 'Rejected' || s === 'Terminated') return 'r';
  if (s === 'Postponed') return 'v';
  if (s === 'CAR(s) Generated') return 'a';
  return 'b';
}
export async function renderDcrList() {
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h" style={{ justifyContent: 'center', textAlign: 'center', fontSize: '15px' }}>
        Document Change Request Form
      </div>
      <div className="card-b">
        <div className="searchrow no-print" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              id="dcr-search"
              placeholder="Search Change Request #, Requested By…"
              defaultValue={str(DCR_FILTER)}
              onInput={() => dcrFilter()}
              style={{ padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px', minWidth: '260px' }}
            />
            <select
              id="dcr-status"
              onChange={() => dcrFilter()}
              style={{ padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px' }}
            >
              <option value="">All statuses</option>
              <option>Open</option>
              {DCR_APPROVALS.map((s, i) => (
                <option key={i}>{s}</option>
              ))}
              {DCR_CLOSING_STATUSES.map((s, i) => (
                <option key={i}>{s}</option>
              ))}
            </select>
          </div>
          <button className="btn" onClick={() => dcrOpenForm()}>
            + Add DCR
          </button>
        </div>
        <div id="dcr-list" className="tblwrap" style={{ marginTop: '12px' }}>
          <div className="empty">Loading…</div>
        </div>
      </div>
    </div>,
  );
  await dcrReload();
}
export async function dcrReload() {
  try {
    DCR_LIST = await api('/api/records/dcr');
    collSet('dcr', DCR_LIST); // so nextAutoCode('dcr',...) scans the real server list, not an empty local cache
    dcrFilter();
  } catch (e) {
    const el = document.getElementById('dcr-list');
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
export function dcrFilter() {
  const qEl = document.getElementById('dcr-search');
  const q = (qEl ? qEl.value : DCR_FILTER).trim().toLowerCase();
  const sEl = document.getElementById('dcr-status');
  const s = sEl ? sEl.value : '';
  DCR_FILTER = q;
  const rows = DCR_LIST.filter(
    (r) =>
      (!q || (r.no || '').toLowerCase().includes(q) || (r.requestedByName || '').toLowerCase().includes(q)) &&
      (!s || dcrBadge(r) === s),
  )
    .slice()
    .sort((a, b) => (b.no || '').localeCompare(a.no || ''));
  const admin = isAdmin() || (SESSION && SESSION.role === 'Sub Admin');
  const body = rows.length ? (
    <table>
      <thead>
        <tr>
          <th>S.No</th>
          <th>Change Request #</th>
          <th>Created By</th>
          <th>Change Against</th>
          <th>Created Date</th>
          <th>Status</th>
          <th className="no-print">Actions</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td className="num">{i + 1}</td>
            <td>
              <b>{r.no}</b>
            </td>
            <td>{r.createdByName || ''}</td>
            <td>{r.changeType === 'Others' ? r.changeTypeOther || 'Others' : r.changeType || ''}</td>
            <td>{String(r.reqDate || '').slice(0, 10)}</td>
            <td>
              <span className={`pill ${dcrBadgeCls(dcrBadge(r))}`}>{dcrBadge(r)}</span>
            </td>
            <td className="no-print" style={{ whiteSpace: 'nowrap' }}>
              <button className="btn ghost small" title="View / Edit" onClick={() => dcrOpenForm(r.id)}>
                👁
              </button>{' '}
              {admin ? (
                <button className="del" title="Delete" onClick={() => dcrDeleteRow(r.id)}>
                  🗑
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <div className="empty">No matching change requests.</div>
  );
  const el = document.getElementById('dcr-list');
  if (el) show(el, body);
}
export async function dcrDeleteRow(id) {
  if (!confirm('Delete this change request?')) return;
  try {
    await api('/api/records/dcr/' + encodeURIComponent(id), { method: 'DELETE' });
    toast('Deleted.', 'ok');
    await dcrReload();
  } catch (e) {
    toast('NOT deleted — ' + e.message, 'err');
  }
}

/* ---------------- Add / Edit modal (near-fullscreen) ---------------- */
export async function dcrOpenForm(id) {
  // EMP_LIST (full profiles, incl. designation) is HR-gated — for anyone
  // else this just 403s and EMP_LIST stays empty, which is fine: the
  // designation auto-fill below already no-ops when it can't find a
  // profile, leaving the field for the user to type by hand, exactly as
  // the form is meant to work for a non-HR requester.
  if (!EMP_LIST || !EMP_LIST.length) {
    try {
      set_EMP_LIST(await api('/api/shared/employees'));
    } catch (e) {
      set_EMP_LIST(EMP_LIST || []);
    }
  }
  DCR_EDIT = id ? DCR_LIST.find((r) => r.id === id) : null;
  const r = DCR_EDIT || {};
  const qhse = dcrIsQhse();
  document.getElementById('dcrmodal-title').textContent = DCR_EDIT ? 'Change Request — ' + r.no : 'New Document Change Request';
  show(document.getElementById('dcrmodal-body'), dcrFormHtml(r, qhse));
  document.getElementById('dcrmodal-err').style.display = 'none';
  dcrApplyConditional();
  openModal('dcrmodal');
}
export function dcrSectionHdr(t) {
  return (
    <div
      style={{
        background: '#1F1F27',
        color: '#fff',
        fontWeight: '700',
        textAlign: 'center',
        padding: '8px 10px',
        borderRadius: '6px',
        margin: '18px 0 10px',
        fontSize: '12.5px',
        letterSpacing: '.02em',
      }}
    >
      {t}
    </div>
  );
}
export function dcrFormHtml(r, qhse) {
  const emp = coll('employees')
    .filter((e) => e.name)
    .map((e) => ({ id: e.isoId, label: e.empno + ' — ' + e.name }));
  const no = r.no || nextAutoCode('dcr', 'no', 'DCR');
  let html = (
    <>
      <div className="fgrid">
        <div className="field">
          <label>Change Request #</label>
          <input id="dcr-no" defaultValue={str(no)} disabled />
        </div>
        <div className="field">
          <label>Requested By</label>
          {selxId('dcr-reqby', r.requestedBy || '', emp, dcrOnRequestedByPick, '— choose —')}
        </div>
        <div className="field">
          <label>Requested Designation</label>
          <input
            id="dcr-reqdesig"
            defaultValue={r.requestedDesig || ''}
            placeholder="Auto-fetched if available — type manually otherwise"
          />
        </div>
        <div className="field">
          <label>Date of Request</label>
          <input id="dcr-reqdate" type="date" defaultValue={str(r.reqDate ? String(r.reqDate).slice(0, 10) : today())} />
        </div>
        <div className="field">
          <label>Change of Request</label>
          {selx('dcr-changetype', r.changeType || '', DCR_CHANGE_TYPES, dcrApplyConditional, '— choose —')}
        </div>
        <div className="field" id="fw-dcr-changetypeother" style={{ display: 'none' }}>
          <label>Other — please specify</label>
          <input id="dcr-changetypeother" defaultValue={r.changeTypeOther || ''} />
        </div>
        <div className="field">
          <label>Instances of Change</label>
          {selx('dcr-instance', r.instance || '', DCR_INSTANCES, dcrApplyConditional, '— choose —')}
        </div>
        <div className="field" id="fw-dcr-instanceother" style={{ display: 'none' }}>
          <label>Other — please specify</label>
          <input id="dcr-instanceother" defaultValue={r.instanceOther || ''} />
        </div>
        <div className="field">
          <label>Priority of Change Implementation</label>
          {selx('dcr-priority', r.priority || '', DCR_PRIORITIES, null, '— choose —')}
        </div>
        <div className="field">
          <label>Required Resources</label>
          <input id="dcr-resources" defaultValue={r.resources || ''} />
        </div>
      </div>
      <div className="field full" style={{ marginTop: '10px' }}>
        <label>Description of Change</label>
        <textarea defaultValue={r.description || ''} id="dcr-desc" rows="3" />
      </div>
    </>
  );
  if (qhse) {
    html = (
      <>
        {html}
        {dcrSectionHdr('IMPACT ANALYSIS (TO BE FILLED BY ISMR / CHANGE TEAM)')}
        <div className="fgrid">
          <div className="field">
            <label>Impact Level</label>
            {selx('dcr-impact', r.impactLevel || '', DCR_IMPACT_LEVELS, null, '— choose —')}
          </div>
          <div className="field">
            <label>Affected Area</label>
            <input id="dcr-affected" defaultValue={r.affectedArea || ''} placeholder="e.g. Whole Organization" />
          </div>
          <div className="field full">
            <label>Other (Description)</label>
            <input id="dcr-impactother" defaultValue={r.impactOther || ''} />
          </div>
        </div>
        {dcrSectionHdr('REQUEST APPROVAL DETAILS (TO BE FILLED BY ISMR / CHANGE TEAM)')}
        <div className="fgrid">
          <div className="field">
            <label>Change Request Approval</label>
            {selx('dcr-approval', r.approval || '', DCR_APPROVALS, null, '— choose —')}
          </div>
          <div className="field">
            <label>Date of Decision</label>
            <input
              id="dcr-decisiondate"
              type="date"
              defaultValue={str(r.decisionDate ? String(r.decisionDate).slice(0, 10) : '')}
            />
          </div>
          <div className="field full">
            <label>Reason for Decision</label>
            <textarea defaultValue={r.approvalReason || ''} id="dcr-reason" rows="2" />
          </div>
        </div>
        {dcrSectionHdr('CLOSING DETAILS (TO BE FILLED BY ISMR / CHANGE TEAM)')}
        <div className="fgrid">
          <div className="field">
            <label>Closed By</label>
            {selxId('dcr-closedby', r.closedBy || '', emp, null, '— choose —')}
          </div>
          <div className="field">
            <label>Date of Closing</label>
            <input id="dcr-closingdate" type="date" defaultValue={str(r.closingDate ? String(r.closingDate).slice(0, 10) : '')} />
          </div>
          <div className="field">
            <label>Status</label>
            {selx('dcr-closingstatus', r.closingStatus || '', DCR_CLOSING_STATUSES, null, '— choose —')}
          </div>
        </div>
      </>
    );
  }
  return html;
}
export function dcrOnRequestedByPick(isoId) {
  const full = EMP_LIST.find((x) => String(x.id) === String(isoId));
  const desigEl = document.getElementById('dcr-reqdesig');
  // Auto-fill only — never clobber something the user already typed (e.g.
  // the employee's designation isn't on file, so they typed it by hand).
  const desig = full && full.profile && full.profile.designation;
  if (desigEl && !desigEl.value && desig) desigEl.value = desig;
}
export function dcrApplyConditional() {
  const ct = (document.getElementById('dcr-changetype') || {}).value;
  const inst = (document.getElementById('dcr-instance') || {}).value;
  const ctWrap = document.getElementById('fw-dcr-changetypeother');
  const instWrap = document.getElementById('fw-dcr-instanceother');
  if (ctWrap) ctWrap.style.display = ct === 'Others' ? '' : 'none';
  if (instWrap) instWrap.style.display = inst === 'Other' ? '' : 'none';
}
export async function dcrSave() {
  const err = document.getElementById('dcrmodal-err');
  err.style.display = 'none';
  const reqBy = document.getElementById('dcr-reqby').value;
  if (!reqBy) {
    showErrEl(err, 'Requested By is required.');
    return;
  }
  const emp = coll('employees').find((e) => String(e.isoId) === String(reqBy));
  const closedByEl = document.getElementById('dcr-closedby');
  const closedByVal = closedByEl ? closedByEl.value : DCR_EDIT ? DCR_EDIT.closedBy : '';
  const closedByEmp = coll('employees').find((e) => String(e.isoId) === String(closedByVal));
  const rec = {
    id: DCR_EDIT ? DCR_EDIT.id : uid(),
    no: document.getElementById('dcr-no').value,
    requestedBy: reqBy,
    requestedByName: emp ? emp.empno + ' — ' + emp.name : DCR_EDIT ? DCR_EDIT.requestedByName : '',
    requestedDesig: document.getElementById('dcr-reqdesig').value,
    reqDate: document.getElementById('dcr-reqdate').value,
    changeType: document.getElementById('dcr-changetype').value,
    changeTypeOther: (document.getElementById('dcr-changetypeother') || {}).value || '',
    instance: document.getElementById('dcr-instance').value,
    instanceOther: (document.getElementById('dcr-instanceother') || {}).value || '',
    priority: document.getElementById('dcr-priority').value,
    resources: document.getElementById('dcr-resources').value,
    description: document.getElementById('dcr-desc').value,
    createdByName: DCR_EDIT ? DCR_EDIT.createdByName : SESSION ? SESSION.name : '',
  };
  if (dcrIsQhse()) {
    Object.assign(rec, {
      impactLevel: (document.getElementById('dcr-impact') || {}).value || '',
      affectedArea: (document.getElementById('dcr-affected') || {}).value || '',
      impactOther: (document.getElementById('dcr-impactother') || {}).value || '',
      approval: (document.getElementById('dcr-approval') || {}).value || '',
      decisionDate: (document.getElementById('dcr-decisiondate') || {}).value || '',
      approvalReason: (document.getElementById('dcr-reason') || {}).value || '',
      closedBy: closedByVal || '',
      closedByName: closedByEmp ? closedByEmp.empno + ' — ' + closedByEmp.name : DCR_EDIT ? DCR_EDIT.closedByName : '',
      closingDate: (document.getElementById('dcr-closingdate') || {}).value || '',
      closingStatus: (document.getElementById('dcr-closingstatus') || {}).value || '',
    });
  } else if (DCR_EDIT) {
    // Non-QHSE user editing an already-QHSE-filled request — those fields
    // aren't in the DOM at all right now, so carry the existing values
    // through untouched rather than silently wiping them on save.
    [
      'impactLevel',
      'affectedArea',
      'impactOther',
      'approval',
      'decisionDate',
      'approvalReason',
      'closedBy',
      'closedByName',
      'closingDate',
      'closingStatus',
    ].forEach((k) => {
      if (DCR_EDIT[k] != null) rec[k] = DCR_EDIT[k];
    });
  }
  try {
    await api('/api/records/dcr' + (DCR_EDIT ? '/' + encodeURIComponent(DCR_EDIT.id) : ''), {
      method: DCR_EDIT ? 'PUT' : 'POST',
      body: JSON.stringify(rec),
    });
    closeModal('dcrmodal');
    toast('Saved.', 'ok');
    await dcrReload();
  } catch (e) {
    showErrEl(err, e.message);
  }
}
