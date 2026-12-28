import { show } from '../../ui/show.jsx';
import { on, str } from '../../ui/dom.js';
import { lvNewForm, lvSubmit, lvTogglePrevious } from './overtime.jsx';
import { today } from '../core/storage.jsx';
import { SESSION } from '../core/auth.js';
import { canSee } from '../core/masterData.jsx';
import { lvFbHint, lvFillForm } from './overtime.jsx';
import { lvPollPending } from './leaveRecords.jsx';
import { collRead } from '../crm/services.jsx';
import { selxId } from '../core/searchSelect.jsx';

/* ================================================================
   LEAVE REQUESTS / FIELD DUTY — every logged-in user can file their own;
   HR (anyone with Human Resources module access) additionally gets an
   approval queue and can file on someone else's behalf. Backend enforces
   the same rules (routes/leave.js) — this UI just reflects them, it isn't
   the only guard.
   ================================================================ */
export let LEAVE_PENDING_COUNT = 0;
// Purchase Order approvals share the same topbar bell/panel as Leave
// Requests (see lvPollPending/lvLoadInboxPanel below) — "Requests", not
// "Leave Inbox", since it now covers both.
export let PO_PENDING_COUNT = 0;
/* Reports and work orders released for approval and waiting on this
   person - read off the records themselves, so a notice that was
   missed, already read, or never written changes nothing here. */
export let APPR_PENDING_COUNT = 0,
  APPR_PENDING = [];
export let LV_MINE = [],
  LV_QUEUE = [],
  LV_EDIT = null; // LV_EDIT = the leave row currently loaded in the form, or null = new
export const LV_TYPES = [
  'Annual Leave',
  'Casual Leave',
  'Medical Leave',
  'Field Break',
  'Leave Without Pay',
  'Field Shift',
  'Compensatory Leave',
  'Maternity Leave',
];
// Set to true to bring the HR-only "Work From Home" option back into the
// Type of Leave dropdown below — the feature itself (lvFbHint()/
// lvSubmitWfh()/POST /api/late-sittings/backdated) stays wired up either way.
export let LV_SHOW_WFH_OPTION = false;
export const LV_REQUEST_TYPES = ['Full Day', 'Half Day'];
export const LV_DECISIONS = ['Approved', 'Rejected', 'Leave Without Pay', 'Cancelled', 'No Order', 'Valid for Reporting'];
// "Work From Home" is HR-only and, unlike every other type here, never
// becomes a leave request at all — see lvFbHint()/lvSubmitWfh() below.
// Added 2026-11-13 so HR can backfill missed WFH entries straight into
// Overtime. Hidden from the dropdown again on 2026-11-16 per request
// (LV_SHOW_WFH_OPTION toggle below) while not in use — flip it back to
// true to bring the option back; nothing else needs to change.
export async function renderLeaveRequests() {
  const hasHr = canSee('Human Resources');
  const c = document.getElementById('content');
  show(
    c,
    <>
      <div className="card">
        <div className="card-h" id="lv-form-title">
          New Leave Request
          <span className="sp" />
          <button className="btn ghost small" onClick={() => lvNewForm()}>
            + New
          </button>
        </div>
        <div className="card-b">
          <div className="fgrid">
            <div className="field">
              <label>Document Type</label>
              <input id="lv-doctype" defaultValue="Leave Request Form - Default" disabled />
            </div>
            {hasHr ? (
              <div className="field">
                <label>Employee</label>
                {selxId(
                  'lv-emp',
                  SESSION ? SESSION.uid : '',
                  collRead('employees')
                    .filter((e) => e.name)
                    .map((e) => ({ id: e.isoId, label: e.empno + ' — ' + e.name })),
                  lvFbHint,
                  '— choose —',
                )}
              </div>
            ) : (
              <div className="field">
                <label>Employee</label>
                <input defaultValue={str(SESSION ? SESSION.name : '')} disabled />
              </div>
            )}
            <div className="field">
              <label>Leave Request Type</label>
              <select id="lv-reqtype">
                {LV_REQUEST_TYPES.map((t, i) => (
                  <option key={i}>{t}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Current Status</label>
              <input id="lv-status" defaultValue="InProcess" disabled />
            </div>
            <div className="field">
              <label>Document No.</label>
              <input id="lv-docno" defaultValue="Assigned on save" disabled />
            </div>
            <div className="field">
              <label>Type of Leave</label>
              <select id="lv-type" onChange={() => lvFbHint()}>
                {(hasHr && LV_SHOW_WFH_OPTION ? LV_TYPES.concat(['Work From Home']) : LV_TYPES).map((t, i) => (
                  <option key={i}>{t}</option>
                ))}
              </select>
            </div>
            <div className="field" id="lv-from-field">
              <label id="lv-from-label">From Date</label>
              <input id="lv-from" type="date" ref={on('change', () => lvFbHint())} />
            </div>
            <div className="field" id="lv-to-field">
              <label>To Date</label>
              <input id="lv-to" type="date" />
            </div>
            <div className="field" id="lv-wfh-time-field" style={{ display: 'none' }}>
              <label>Checkout Time</label>
              <input id="lv-wfh-time" type="time" />
            </div>
            <div className="field">
              <label>Request Date</label>
              <input id="lv-reqdate" type="date" defaultValue={today()} />
            </div>
          </div>
          <div
            className="hint"
            id="lv-fb-hint"
            style={{
              display: 'none',
              marginTop: '8px',
              background: 'var(--soft)',
              border: '1px solid var(--line)',
              borderRadius: '8px',
              padding: '8px 10px',
            }}
          />
          <div className="fgrid" style={{ marginTop: '10px' }}>
            <div className="field full">
              <label>Purpose</label>
              <textarea id="lv-purpose" rows="2" />
            </div>
            <div className="field full">
              <label>Remarks</label>
              <textarea id="lv-remarks" rows="2" />
            </div>
          </div>
          <div
            className="hint"
            id="lv-decision-info"
            style={{
              display: 'none',
              marginTop: '8px',
              background: 'var(--soft)',
              border: '1px solid var(--line)',
              borderRadius: '8px',
              padding: '8px 10px',
            }}
          />
          <div className="lerr" id="lv-err" style={{ display: 'none' }} />
          <div className="actions" style={{ marginTop: '10px' }}>
            <button className="btn" id="lv-submit-btn" onClick={() => lvSubmit()}>
              Save for Approval
            </button>
            <button className="btn ghost" onClick={() => lvTogglePrevious()}>
              View Previous Leaves
            </button>
          </div>
        </div>
      </div>
      <div className="card" id="lv-mine-card" style={{ display: 'none' }}>
        <div className="card-h">
          My Leave Requests
          {hasHr ? (
            <span className="hint" style={{ fontWeight: '400' }}>
              {" — to review/decide everyone's requests, use the ❏ Leave Inbox in the top bar"}
            </span>
          ) : null}
        </div>
        <div className="card-b">
          <div style={{ fontWeight: '700', marginBottom: '8px' }}>Available Leave Days ({new Date().getFullYear()})</div>
          <div className="kpis" id="lv-balance-kpis" style={{ marginBottom: '10px' }} />
          <div className="tblwrap" id="lv-balance-table" style={{ marginBottom: '20px' }}>
            <div className="empty">Loading…</div>
          </div>
          <div style={{ fontWeight: '700', marginBottom: '8px' }}>Previous Requests</div>
          <div className="tblwrap" id="lv-mine-body">
            <div className="empty">Loading…</div>
          </div>
        </div>
      </div>
    </>,
  );
  lvFillForm(null);
  await lvPollPending(); // not HR-gated any more — a non-HR HOD needs this too
}

/* Other files change these through here: an import is read-only. */
export function set_LEAVE_PENDING_COUNT(v) {
  return (LEAVE_PENDING_COUNT = v);
}
export function set_PO_PENDING_COUNT(v) {
  return (PO_PENDING_COUNT = v);
}
export function set_APPR_PENDING_COUNT(v) {
  return (APPR_PENDING_COUNT = v);
}
export function set_APPR_PENDING(v) {
  return (APPR_PENDING = v);
}
export function set_LV_EDIT(v) {
  return (LV_EDIT = v);
}
export function set_LV_MINE(v) {
  return (LV_MINE = v);
}
export function set_LV_QUEUE(v) {
  return (LV_QUEUE = v);
}
