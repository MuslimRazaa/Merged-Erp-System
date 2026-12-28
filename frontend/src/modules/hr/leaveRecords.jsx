import { Fragment } from 'react';
import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { loadPrintData } from '../inspection/printData.js';
import { closeModal, esc, fmt, openModal, toast } from '../core/storage.jsx';
import { APPR_RELEASED, apprPill, set_APPR_IS_HOD } from '../core/approval.jsx';
import { go, nav, route } from '../core/navigation.js';
import { SESSION, api, modKey } from '../core/auth.js';
import { canSee, isAdmin } from '../core/masterData.jsx';
import { navSvg } from '../core/shell.jsx';
import { showErrEl } from './payroll.jsx';
import {
  APPR_PENDING_COUNT,
  LEAVE_PENDING_COUNT,
  LV_DECISIONS,
  LV_QUEUE,
  PO_PENDING_COUNT,
  set_APPR_PENDING,
  set_APPR_PENDING_COUNT,
  set_LEAVE_PENDING_COUNT,
  set_LV_QUEUE,
  set_PO_PENDING_COUNT,
} from './leave.jsx';
import { lvCanDecide, lvDecideHint, lvDecisionInfo, lvLoadMine, lvStatusPill } from './overtime.jsx';
import { recUpsertLocal } from '../crm/services.jsx';
import { recEnsure } from '../core/records.jsx';
import { ncrPoll } from '../compliance/ncr.jsx';
import { viewRec } from '../core/recordModals.jsx';
import { IR_LIB } from '../inspection/equipmentPicker.jsx';
import { irLibLocal, irLibPull } from '../core/installedApp.jsx';
import { irPdfSaved } from '../inspection/savedReports.jsx';
import { render } from '../core/router.jsx';

/* ---- Leave Records (HR/Admin): every employee's current & previous leave
   requests in one table, with a correction tool to edit a decision after
   the fact — separate from the Inbox's normal Recommend/Final Decide flow,
   which only moves a request FORWARD through the workflow. Reachable from
   the sidebar any time (HR shouldn't need a pending request to see it), and
   from the Inbox's "Open" button, pre-filtered to that employee. ---- */
export let LV_RECORDS = [],
  LV_RECORDS_FILTER_EMP = '';
// Every status a leave request can actually be in — mirrors
// EMPLOYEE_STATUSES + DECISION_STATUSES + the in-between HOD stage in
// routes/leave.js, kept in one place so the status filter dropdown never
// silently drifts from what the backend can actually set.
export const LV_ALL_STATUSES = [
  'InProcess',
  'ReleasedForApproval',
  'PendingHRApproval',
  'Approved',
  'Rejected',
  'Leave Without Pay',
  'Cancelled',
  'No Order',
  'Valid for Reporting',
];
// Status choices the correction tool can set — final/decided states only;
// InProcess/ReleasedForApproval/PendingHRApproval are workflow STAGES, not
// something a correction should drop a request back into.
export const LV_DECISION_STATUSES = ['Approved', 'Rejected', 'Leave Without Pay', 'Cancelled', 'No Order', 'Valid for Reporting'];
// Called from the Leave Inbox's "Open" button, BEFORE navigating — sets the
// filter so Leave Records opens already scoped to that one employee.
export function lvRecordsOpenFor(employeeCode) {
  LV_RECORDS_FILTER_EMP = employeeCode || '';
}
export async function renderLeaveRecords() {
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h">
        Leave Records
        <span className="hint" style={{ fontWeight: '400' }}>
          {" — every employee's current & previous leave requests"}
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
          <input
            id="lvrec-search"
            placeholder="Search Doc No., Emp Code or Name"
            defaultValue={str(LV_RECORDS_FILTER_EMP)}
            onInput={() => lvRecordsFilter()}
            style={{ padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px', minWidth: '240px' }}
          />
          <select
            id="lvrec-status"
            onChange={() => lvRecordsFilter()}
            style={{ padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px' }}
          >
            <option value="">All statuses</option>
            {LV_ALL_STATUSES.map((s, i) => (
              <option key={i}>{s}</option>
            ))}
          </select>
        </span>
      </div>
      <div className="card-b">
        <div id="lvrec-list" className="tblwrap">
          <div className="empty">Loading…</div>
        </div>
      </div>
    </div>,
  );
  await lvRecordsReload();
}
export async function lvRecordsReload() {
  try {
    LV_RECORDS = await api('/api/leave');
    lvRecordsFilter();
  } catch (e) {
    const el = document.getElementById('lvrec-list');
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
export function lvRecordsFilter() {
  const qEl = document.getElementById('lvrec-search');
  const q = (qEl ? qEl.value : LV_RECORDS_FILTER_EMP).trim().toLowerCase();
  const sEl = document.getElementById('lvrec-status');
  const s = sEl ? sEl.value : '';
  const rows = LV_RECORDS.filter(
    (r) =>
      (!q ||
        r.docNo.toLowerCase().includes(q) ||
        String(r.employeeCode).toLowerCase().includes(q) ||
        r.employeeName.toLowerCase().includes(q)) &&
      (!s || r.status === s),
  );
  const body = rows.length ? (
    <table>
      <thead>
        <tr>
          <th>Doc No.</th>
          <th>Employee</th>
          <th>Department</th>
          <th>Type of Leave</th>
          <th>From</th>
          <th>To</th>
          <th>Status</th>
          <th>HOD</th>
          <th>Final Decision</th>
          <th className="no-print" />
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td>
              <b>{r.docNo}</b>
            </td>
            <td>
              {r.employeeCode}
              {' — '}
              {r.employeeName}
            </td>
            <td>{r.department || ''}</td>
            <td>
              {r.leaveType} <span className="hint">({r.leaveRequestType})</span>
            </td>
            <td>{String(r.fromDate).slice(0, 10)}</td>
            <td>{String(r.toDate).slice(0, 10)}</td>
            <td>{lvStatusPill(r.status, r)}</td>
            <td>
              {r.hodDecidedByName ? (
                <>
                  <b>{r.hodDecidedByName}</b>
                  {': '}
                  {r.hodStatus || ''}
                  {r.hodRemarks ? (
                    <>
                      {' — "'}
                      {r.hodRemarks}"
                    </>
                  ) : null}
                </>
              ) : (
                '—'
              )}
            </td>
            <td>
              {r.decidedByName ? (
                <>
                  <b>{r.decidedByName}</b>
                  {': '}
                  {r.decisionRemarks || ''}
                </>
              ) : (
                '—'
              )}
            </td>
            <td className="no-print">
              <button className="btn ghost small" onClick={() => lvOpenOverride(r.id)}>
                ✎ Edit
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <div className="empty">No matching leave requests.</div>
  );
  const el = document.getElementById('lvrec-list');
  if (el) show(el, body);
}
export let LV_OVERRIDE_ID = null;
export function lvOpenOverride(id) {
  const r = LV_RECORDS.find((x) => x.id === id);
  if (!r) return;
  LV_OVERRIDE_ID = id;
  show(
    document.getElementById('lvoverride-summary'),
    <>
      <b>{r.docNo}</b>
      {' — '}
      {r.employeeCode}
      {' — '}
      {r.employeeName}
      <br />
      {r.leaveType}
      {' ('}
      {r.leaveRequestType}
      {') · '}
      {String(r.fromDate).slice(0, 10)}
      {' → '}
      {String(r.toDate).slice(0, 10)}
      {' · currently '}
      {lvStatusPill(r.status, r)}
    </>,
  );
  show(
    document.getElementById('lvoverride-status'),
    LV_DECISION_STATUSES.map((s, i) => (
      <option key={i} selected={s === r.status}>
        {s}
      </option>
    )),
  );
  document.getElementById('lvoverride-remarks').value = r.decisionRemarks || '';
  document.getElementById('lvoverride-err').style.display = 'none';
  openModal('lvoverridemodal');
}
export async function lvConfirmOverride() {
  if (!LV_OVERRIDE_ID) return;
  const err = document.getElementById('lvoverride-err');
  err.style.display = 'none';
  try {
    await api('/api/leave/' + LV_OVERRIDE_ID + '/override', {
      method: 'PUT',
      body: JSON.stringify({
        status: document.getElementById('lvoverride-status').value,
        decisionRemarks: document.getElementById('lvoverride-remarks').value.trim(),
      }),
    });
    closeModal('lvoverridemodal');
    toast('Leave decision updated.', 'ok');
    LV_OVERRIDE_ID = null;
    await lvRecordsReload();
  } catch (e) {
    showErrEl(err, e.message);
  }
}
export async function lvLoadQueue() {
  const body = document.getElementById('lv-queue-body');
  if (!body) return;
  try {
    set_LV_QUEUE(await api('/api/leave'));
    set_LEAVE_PENDING_COUNT(LV_QUEUE.filter((r) => r.status === 'ReleasedForApproval').length);
    nav();
    lvUpdateInboxBadge();
    show(
      body,
      LV_QUEUE.length ? (
        <table>
          <thead>
            <tr>
              <th>Doc No.</th>
              <th>Employee</th>
              <th>Department</th>
              <th>Type of Leave</th>
              <th>From</th>
              <th>To</th>
              <th>Status</th>
              <th>Decided By</th>
              <th>Decision</th>
            </tr>
          </thead>
          <tbody>
            {LV_QUEUE.map((r, i) => {
              const canDecide = lvCanDecide(r, hasHr);
              return (
                <tr key={i}>
                  <td>
                    <b>{r.docNo}</b>
                  </td>
                  <td>
                    {r.employeeCode}
                    {' — '}
                    {r.employeeName}
                    {r.createdBy !== r.employeeId ? (
                      <>
                        {' '}
                        <span className="hint">
                          {'(filed by '}
                          {r.createdByName})
                        </span>
                      </>
                    ) : null}
                  </td>
                  <td>{r.department || ''}</td>
                  <td>
                    {r.leaveType} <span className="hint">({r.leaveRequestType})</span>
                  </td>
                  <td>{String(r.fromDate).slice(0, 10)}</td>
                  <td>{String(r.toDate).slice(0, 10)}</td>
                  <td>
                    {lvStatusPill(r.status, r)}
                    {r.requiresAdminApproval ? (
                      <>
                        {' '}
                        <span
                          className="pill v"
                          title="Self-filed by an HR-tier employee — only Administrator/Sub Admin can decide"
                        >
                          Admin only
                        </span>
                      </>
                    ) : null}
                  </td>
                  <td>{lvDecisionInfo(r)}</td>
                  <td className="no-print">
                    {canDecide ? (
                      <button className="btn small" onClick={() => lvOpenDecide(r.id)}>
                        {r.status === 'ReleasedForApproval' ? 'Recommend…' : 'Decide…'}
                      </button>
                    ) : (
                      lvDecideHint(r, hasHr)
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div className="empty">No leave requests to review.</div>
      ),
    );
  } catch (e) {
    show(
      body,
      <div className="empty">
        {'Failed to load: '}
        {e.message}
      </div>,
    );
  }
}
// Lightweight real-time-ish notification: poll the pending count for HR-tier
// users so the sidebar badge (see nav()) and the topbar inbox bell (present
// on EVERY screen, not just the Leave Requests page) stay current even while
// parked elsewhere — same interval-poll approach the rest of this
// offline-first app already uses (no websocket infra here).
/* The reports and work orders waiting on an HOD are shown in the
   Requests dropdown below, beside the leave and purchase-order
   decisions, rather than in a bell of their own that could list them
   and do nothing about them. The server still writes a notification
   row per release - that is the record that the HOD was told, and the
   approve route marks it read. */
export async function lvPollPending() {
  const slot = document.getElementById('lv-inbox-slot');
  // Visible to Human Resources-access users, to a plain employee who is
  // someone's registered HOD (Employees form, Access tab), AND to anyone
  // who is a Purchase Order approver right now (their reports' PO, or one
  // of the two standing approvers) — but NOT to anyone else. isHod/
  // isApprover come back from their respective backends; hasHr is known
  // locally.
  ncrPoll();
  if (!SESSION) {
    if (slot) show(slot, null);
    return;
  }
  try {
    const [lv, po, ap] = await Promise.all([
      api('/api/leave/pending-count'),
      api('/api/po-approvals/pending-count').catch(() => ({ count: 0, isApprover: false })),
      api('/api/records/approvals/pending-count').catch(() => ({ count: 0, isApprover: false })),
    ]);
    /* Who may be offered "Approved" on a form. This used to be set by a
       poll of its own behind the second button; the answer is the same
       one and there is no reason to ask twice. */
    set_APPR_IS_HOD(!!ap.isApprover);
    if (!canSee('Human Resources') && !lv.isHod && !po.isApprover && !ap.isApprover) {
      if (slot) show(slot, null);
      return;
    }
    if (slot && !slot.innerHTML) show(slot, lvInboxShellHtml());
    if (lv.count !== LEAVE_PENDING_COUNT || po.count !== PO_PENDING_COUNT) {
      set_LEAVE_PENDING_COUNT(lv.count);
      set_PO_PENDING_COUNT(po.count);
      nav();
    }
    set_APPR_PENDING_COUNT(ap.count);
    lvUpdateInboxBadge();
  } catch (e) {
    /* silent — just a background badge refresh */
  }
}
export function lvInboxShellHtml() {
  return (
    <>
      <button
        className="tb-icon"
        id="lv-inbox-btn"
        onClick={(event) => lvToggleInbox(event)}
        title="Requests awaiting your decision"
      >
        {navSvg('bell')}
        <span id="lv-inbox-badge" />
      </button>
      <div
        id="lv-inbox-panel"
        style={{
          display: 'none',
          position: 'absolute',
          top: '100%',
          right: '0',
          zIndex: '60',
          background: '#fff',
          border: '1px solid var(--line)',
          borderRadius: '10px',
          boxShadow: '0 12px 32px rgba(0,0,0,.18)',
          marginTop: '6px',
          width: '380px',
          maxHeight: '440px',
          overflow: 'auto',
          padding: '10px',
        }}
        onClick={(event) => event.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
          <b style={{ fontSize: '12.5px' }}>Requests awaiting your decision</b>
          <button className="btn ghost small" onClick={() => go('leave_requests')}>
            Open full page
          </button>
        </div>
        <div id="lv-inbox-list">
          <div className="empty">Loading…</div>
        </div>
      </div>
    </>
  );
}
export function lvUpdateInboxBadge() {
  const el = document.getElementById('lv-inbox-badge');
  if (!el) return;
  const n = LEAVE_PENDING_COUNT + PO_PENDING_COUNT + APPR_PENDING_COUNT;
  show(
    el,
    n > 0 ? (
      <>
        {' '}
        <span className="pill r">{n}</span>
      </>
    ) : null,
  );
}
export function lvToggleInbox(ev) {
  if (ev) ev.stopPropagation();
  const panel = document.getElementById('lv-inbox-panel');
  if (!panel) return;
  const opening = panel.style.display === 'none';
  panel.style.display = opening ? 'block' : 'none';
  if (opening) lvLoadInboxPanel();
  if (!window.__lvInboxOutsideListener) {
    window.__lvInboxOutsideListener = true;
    document.addEventListener('click', () => {
      const p = document.getElementById('lv-inbox-panel');
      if (p) p.style.display = 'none';
    });
  }
}
export async function lvLoadInboxPanel() {
  const body = document.getElementById('lv-inbox-list');
  if (!body) return;
  show(body, <div className="empty">Loading…</div>);
  const hasHr = canSee('Human Resources');
  try {
    // Both pending stages at once: still-with-the-HOD requests (this
    // viewer's own reports, or theirs to decide directly if no HOD/admin)
    // AND ones already forwarded to HR for the final call.
    const [rows, poRows, apRows] = await Promise.all([
      api('/api/leave?status=ReleasedForApproval,PendingHRApproval'),
      api('/api/po-approvals/pending').catch(() => []),
      api('/api/records/approvals/pending').catch(() => []),
    ]);
    set_LEAVE_PENDING_COUNT(rows.length);
    set_PO_PENDING_COUNT(poRows.length);
    set_APPR_PENDING(apRows);
    set_APPR_PENDING_COUNT(apRows.length);
    nav();
    lvUpdateInboxBadge();
    const apHtml = apRows.map((x, i) => <Fragment key={i}>{apprReqHtml(x, i)}</Fragment>);
    const poHtml = poRows.map((r, i) => (
      <div key={i} style={{ border: '1px solid var(--line)', borderRadius: '8px', padding: '8px 10px', marginBottom: '8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <b style={{ fontSize: '12.5px' }}>{r.no || ''}</b>
          <span className="pill b">Draft</span>
        </div>
        <div style={{ fontSize: '12.5px', margin: '4px 0' }}>
          {'Vendor: '}
          {r.vendor || '—'}
          {r.amount ? (
            <>
              {' · '}
              {r.cur || ''} {fmt(+r.amount)}
            </>
          ) : null}
        </div>
        <div className="hint">
          {r.potype || ''}
          {r.date ? ' · ' + String(r.date).slice(0, 10) : null}
        </div>
        <div style={{ marginTop: '6px', display: 'flex', gap: '6px', alignItems: 'center' }}>
          <button className="btn small" style={{ flex: '1' }} onClick={() => poDecide(str(r.id), 'Issued')}>
            Approve
          </button>
          <button className="btn ghost small" style={{ flex: '1' }} onClick={() => poDecide(str(r.id), 'Rejected')}>
            Reject
          </button>
          <button
            className="btn ghost small"
            onClick={() => {
              go('purchaseorders');
              document.getElementById('lv-inbox-panel').style.display = 'none';
            }}
          >
            Open
          </button>
        </div>
      </div>
    ));
    const lvHtml = rows.map((r, i) => {
      const canDecide = lvCanDecide(r, hasHr);
      return (
        <div key={i} style={{ border: '1px solid var(--line)', borderRadius: '8px', padding: '8px 10px', marginBottom: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <b style={{ fontSize: '12.5px' }}>{r.docNo}</b>
            {lvStatusPill(r.status, r)}
          </div>
          <div style={{ fontSize: '12.5px', margin: '4px 0' }}>
            {r.employeeCode}
            {' — '}
            {r.employeeName}
            {r.department ? (
              <>
                {' · '}
                {r.department}
              </>
            ) : null}
          </div>
          <div className="hint">
            {r.leaveType}
            {' ('}
            {r.leaveRequestType}
            {') · '}
            {String(r.fromDate).slice(0, 10)}
            {' → '}
            {String(r.toDate).slice(0, 10)}
          </div>
          {r.purpose ? (
            <div className="hint" style={{ marginTop: '2px' }}>
              "{r.purpose}"
            </div>
          ) : null}
          {r.status === 'PendingHRApproval' ? <div style={{ marginTop: '2px' }}>{lvDecisionInfo(r)}</div> : null}
          {r.requiresAdminApproval ? (
            <div className="hint" style={{ color: 'var(--violet)' }}>
              Self-filed by an HR-tier employee — Admin/Sub Admin only
            </div>
          ) : null}
          <div style={{ marginTop: '6px', display: 'flex', gap: '6px', alignItems: 'center' }}>
            {canDecide ? (
              <button className="btn small" style={{ flex: '1' }} onClick={() => lvOpenDecide(r.id)}>
                {r.status === 'ReleasedForApproval' ? 'Recommend…' : 'Final Decide…'}
              </button>
            ) : (
              lvDecideHint(r, hasHr)
            )}
            <button
              className="btn ghost small"
              onClick={() => {
                lvRecordsOpenFor(str(r.employeeCode));
                go('hr_leave_records');
                document.getElementById('lv-inbox-panel').style.display = 'none';
              }}
            >
              Open
            </button>
          </div>
        </div>
      );
    });
    show(
      body,
      apHtml.length || poHtml.length || lvHtml.length ? (
        <>
          {apHtml.length ? (
            <>
              <div className="hint" style={{ marginBottom: '4px' }}>
                Reports and work orders
              </div>
              {apHtml}
            </>
          ) : null}
          {poHtml.length ? (
            <>
              <div className="hint" style={{ margin: '8px 0 4px' }}>
                Purchase order approvals
              </div>
              {poHtml}
            </>
          ) : null}
          {lvHtml.length ? (
            <>
              <div className="hint" style={{ margin: '8px 0 4px' }}>
                Leave requests
              </div>
              {lvHtml}
            </>
          ) : null}
        </>
      ) : (
        <div className="empty">Nothing waiting on you right now.</div>
      ),
    );
  } catch (e) {
    show(
      body,
      <div className="empty">
        {'Failed to load: '}
        {e.message}
      </div>,
    );
  }
}
/* One released report or work order, waiting on whoever is looking.
   Read it first, then say yes: Open is offered before Approve for that
   reason, and approving asks once because it cannot be taken back by
   the person who did it. */
export function apprReqHtml(r) {
  const arg = "'" + str(r.module) + "','" + str(r.id) + "'";
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: '8px', padding: '8px 10px', marginBottom: '8px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <b style={{ fontSize: '12.5px' }}>{r.label}</b>
        {apprPill(APPR_RELEASED)}
      </div>
      <div style={{ fontSize: '12.5px', margin: '4px 0' }}>
        {r.what}
        {r.type ? (
          <>
            {' · '}
            {r.type}
          </>
        ) : null}
      </div>
      <div className="hint">
        {r.author || ''}
        {r.client ? (
          <>
            {' · '}
            {r.client}
          </>
        ) : null}
      </div>
      <div style={{ marginTop: '6px', display: 'flex', gap: '6px' }}>
        <button className="btn ghost small" style={{ flex: '1' }} onClick={() => apprReqOpen(arg)}>
          Open
        </button>
        <button className="btn small" style={{ flex: '1' }} onClick={() => apprReqApprove(arg)}>
          Approve
        </button>
      </div>
    </div>
  );
}
/* Reading it means the document, not the entry form: the form is shut
   to a released record, and the PDF is what was actually certified. */
export async function apprReqOpen(module, id) {
  const panel = document.getElementById('lv-inbox-panel');
  if (panel) panel.style.display = 'none';
  try {
    await loadPrintData();
    if (module === IR_LIB) {
      if (!irLibLocal().some((r) => r.id === id)) await irLibPull(true);
      if (!irLibLocal().some((r) => r.id === id)) throw new Error('this machine has not got that report yet');
      await irPdfSaved(id);
    } else {
      await recEnsure(module);
      go('m_' + module);
      viewRec(id);
    }
  } catch (e) {
    toast('Could not open it \u2014 ' + e.message, 'err');
  }
}
/* The server re-reads the record and changes the approval alone, so the
   report this machine happens to be holding never overwrites the one
   the inspector filed. */
export async function apprReqApprove(module, id) {
  const what = module === 'workorders' ? 'work order' : 'report';
  if (!confirm('Approve this ' + what + '?\n\nIt is closed to editing once you do.')) return;
  try {
    const saved = await api('/api/records/approvals/' + encodeURIComponent(module) + '/' + encodeURIComponent(id) + '/approve', {
      method: 'POST',
      body: '{}',
    });
    if (module === IR_LIB) await irLibPull(true);
    else recUpsertLocal(module, saved);
    toast('Approved.', 'ok');
    lvLoadInboxPanel();
    render();
  } catch (e) {
    toast('Could not approve it \u2014 ' + e.message, 'err');
  }
}
// Approve/Reject a PO straight from the Requests dropdown — see
// backend/routes/poApprovals.js for who's actually allowed to decide it
// (the server re-checks this; the button just offers the action).
export async function poDecide(id, decision) {
  try {
    const saved = await api('/api/po-approvals/' + encodeURIComponent(id) + '/decide', {
      method: 'PUT',
      body: JSON.stringify({ decision }),
    });
    recUpsertLocal('purchaseorders', saved);
    if (modKey() === 'purchaseorders') render();
    toast('PO ' + (decision === 'Issued' ? 'approved' : 'rejected') + '.', 'ok');
    lvLoadInboxPanel();
  } catch (e) {
    toast(e.message, 'err');
  }
}
// One shared "Decide" modal for both the topbar Leave Inbox dropdown and the
// full Leave Requests queue table — a single Decision + Remarks step instead
// of an inline dropdown that fired immediately with no way to leave a
// comment. Remarks are optional but, once set, ride along on the decided
// row (decisionRemarks) so HR sees exactly what the HOD noted.
export let LV_DECIDE_ROW = null;
export async function lvOpenDecide(id) {
  LV_DECIDE_ROW = LV_QUEUE.find((r) => r.id === id) || null;
  if (!LV_DECIDE_ROW) {
    try {
      LV_DECIDE_ROW = await api('/api/leave/' + id);
    } catch (e) {
      return toast(e.message, 'err');
    }
  }
  const r = LV_DECIDE_ROW;
  const hodTurn = r.status === 'ReleasedForApproval' && !!r.hodId && !(isAdmin() || SESSION.role === 'Sub Admin');
  document.querySelector('#lvdecidemodal h3').textContent = hodTurn ? 'Recommend a Decision (as HOD)' : 'Final Decision';
  show(
    document.getElementById('lvdecide-summary'),
    <>
      <b>{r.docNo}</b>
      {' — '}
      {r.employeeCode}
      {' — '}
      {r.employeeName}
      {r.department ? (
        <>
          {' · '}
          {r.department}
        </>
      ) : null}
      <br />
      {r.leaveType}
      {' ('}
      {r.leaveRequestType}
      {') · '}
      {String(r.fromDate).slice(0, 10)}
      {' → '}
      {String(r.toDate).slice(0, 10)}
      {r.purpose ? (
        <>
          <br />
          <span className="hint">"{r.purpose}"</span>
        </>
      ) : null}
      {hodTurn ? (
        <>
          <br />
          <span className="hint" style={{ color: 'var(--amber,#B45309)' }}>
            Your call here is a RECOMMENDATION — HR/Admin still makes the final decision, which is what the employee will see.
          </span>
        </>
      ) : null}
      {!hodTurn && r.hodDecidedByName ? (
        <>
          <br />
          <span className="hint">
            HOD ({r.hodDecidedByName}
            {') recommended: '}
            <b>{r.hodStatus}</b>
            {r.hodRemarks ? (
              <>
                {' — "'}
                {r.hodRemarks}"
              </>
            ) : null}
          </span>
        </>
      ) : null}
    </>,
  );
  show(
    document.getElementById('lvdecide-status'),
    <>
      <option value="">— choose —</option>
      {LV_DECISIONS.map((d, i) => (
        <option key={i} value={str(d)}>
          {d}
        </option>
      ))}
    </>,
  );
  document.getElementById('lvdecide-remarks').value = '';
  document.getElementById('lvdecide-remarks').previousElementSibling.textContent = hodTurn
    ? 'Remarks / Comments (optional — HR will see this before their final decision)'
    : 'Remarks / Comments (optional — the employee may see this)';
  document.getElementById('lvdecide-err').style.display = 'none';
  openModal('lvdecidemodal');
}
export async function lvConfirmDecide() {
  const err = document.getElementById('lvdecide-err');
  err.style.display = 'none';
  const status = document.getElementById('lvdecide-status').value;
  const decisionRemarks = document.getElementById('lvdecide-remarks').value.trim();
  if (!status) {
    err.textContent = 'Choose a decision.';
    err.style.display = 'block';
    return;
  }
  if (!LV_DECIDE_ROW) return;
  const wasHodTurn =
    LV_DECIDE_ROW.status === 'ReleasedForApproval' && !!LV_DECIDE_ROW.hodId && !(isAdmin() || SESSION.role === 'Sub Admin');
  try {
    await api('/api/leave/' + LV_DECIDE_ROW.id + '/status', {
      method: 'PUT',
      body: JSON.stringify({ status, decisionRemarks: decisionRemarks || null }),
    });
    closeModal('lvdecidemodal');
    toast(
      wasHodTurn ? 'Recommendation sent to HR — you recommended ' + status + '.' : 'Leave request ' + status.toLowerCase() + '.',
      'ok',
    );
    if (document.getElementById('lv-queue-body')) await lvLoadQueue();
    if (document.getElementById('lv-inbox-list')) await lvLoadInboxPanel();
    if (route === 'leave_requests') await lvLoadMine();
    await lvPollPending();
  } catch (e) {
    err.textContent = e.message;
    err.style.display = 'block';
    toast(e.message, 'err');
  }
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  setInterval(lvPollPending, 60000);
}
