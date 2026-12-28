import { esc, today } from '../core/storage.js';
import { SESSION } from '../core/auth.js';
import { canSee } from '../core/masterData.js';
import { lvFbHint, lvFillForm } from './overtime.js';
import { lvPollPending } from './leaveRecords.js';
import { coll } from '../crm/services.js';
import { selxId } from '../core/searchSelect.js';

/* ================================================================
   LEAVE REQUESTS / FIELD DUTY — every logged-in user can file their own;
   HR (anyone with Human Resources module access) additionally gets an
   approval queue and can file on someone else's behalf. Backend enforces
   the same rules (routes/leave.js) — this UI just reflects them, it isn't
   the only guard.
   ================================================================ */
export let LEAVE_PENDING_COUNT=0;
// Purchase Order approvals share the same topbar bell/panel as Leave
// Requests (see lvPollPending/lvLoadInboxPanel below) — "Requests", not
// "Leave Inbox", since it now covers both.
export let PO_PENDING_COUNT=0;
/* Reports and work orders released for approval and waiting on this
   person - read off the records themselves, so a notice that was
   missed, already read, or never written changes nothing here. */
export let APPR_PENDING_COUNT=0,APPR_PENDING=[];
export let LV_MINE=[],LV_QUEUE=[],LV_EDIT=null; // LV_EDIT = the leave row currently loaded in the form, or null = new
export const LV_TYPES=['Annual Leave','Casual Leave','Medical Leave','Field Break','Leave Without Pay','Field Shift','Compensatory Leave','Maternity Leave'];
// Set to true to bring the HR-only "Work From Home" option back into the
// Type of Leave dropdown below — the feature itself (lvFbHint()/
// lvSubmitWfh()/POST /api/late-sittings/backdated) stays wired up either way.
export let LV_SHOW_WFH_OPTION=false;
export const LV_REQUEST_TYPES=['Full Day','Half Day'];
export const LV_DECISIONS=['Approved','Rejected','Leave Without Pay','Cancelled','No Order','Valid for Reporting'];
export async function renderLeaveRequests(){
  const hasHr=canSee('Human Resources');
  const c=document.getElementById('content');
  c.innerHTML=
   '<div class="card"><div class="card-h" id="lv-form-title">New Leave Request<span class="sp"></span><button class="btn ghost small" onclick="lvNewForm()">+ New</button></div><div class="card-b">'+
    '<div class="fgrid">'+
     '<div class="field"><label>Document Type</label><input id="lv-doctype" value="Leave Request Form - Default" disabled></div>'+
     (hasHr?'<div class="field"><label>Employee</label>'+selxId('lv-emp',SESSION?SESSION.uid:'',coll('employees').filter(e=>e.name).map(e=>({id:e.isoId,label:e.empno+' — '+e.name})),lvFbHint,'— choose —')+'</div>'
      :'<div class="field"><label>Employee</label><input value="'+esc(SESSION?SESSION.name:'')+'" disabled></div>')+
     '<div class="field"><label>Leave Request Type</label><select id="lv-reqtype">'+LV_REQUEST_TYPES.map(t=>'<option>'+t+'</option>').join('')+'</select></div>'+
     '<div class="field"><label>Current Status</label><input id="lv-status" value="InProcess" disabled></div>'+
     '<div class="field"><label>Document No.</label><input id="lv-docno" value="Assigned on save" disabled></div>'+
     // "Work From Home" is HR-only and, unlike every other type here, never
     // becomes a leave request at all — see lvFbHint()/lvSubmitWfh() below.
     // Added 2026-11-13 so HR can backfill missed WFH entries straight into
     // Overtime. Hidden from the dropdown again on 2026-11-16 per request
     // (LV_SHOW_WFH_OPTION toggle below) while not in use — flip it back to
     // true to bring the option back; nothing else needs to change.
     '<div class="field"><label>Type of Leave</label><select id="lv-type" onchange="lvFbHint()">'+((hasHr&&LV_SHOW_WFH_OPTION)?LV_TYPES.concat(['Work From Home']):LV_TYPES).map(t=>'<option>'+t+'</option>').join('')+'</select></div>'+
     '<div class="field" id="lv-from-field"><label id="lv-from-label">From Date</label><input id="lv-from" type="date" onchange="lvFbHint()"></div>'+
     '<div class="field" id="lv-to-field"><label>To Date</label><input id="lv-to" type="date"></div>'+
     '<div class="field" id="lv-wfh-time-field" style="display:none"><label>Checkout Time</label><input id="lv-wfh-time" type="time"></div>'+
     '<div class="field"><label>Request Date</label><input id="lv-reqdate" type="date" value="'+today()+'"></div>'+
    '</div>'+
    '<div class="hint" id="lv-fb-hint" style="display:none;margin-top:8px;background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:8px 10px"></div>'+
    '<div class="fgrid" style="margin-top:10px">'+
     '<div class="field full"><label>Purpose</label><textarea id="lv-purpose" rows="2"></textarea></div>'+
     '<div class="field full"><label>Remarks</label><textarea id="lv-remarks" rows="2"></textarea></div>'+
    '</div>'+
    '<div class="hint" id="lv-decision-info" style="display:none;margin-top:8px;background:var(--soft);border:1px solid var(--line);border-radius:8px;padding:8px 10px"></div>'+
    '<div class="lerr" id="lv-err" style="display:none"></div>'+
    '<div class="actions" style="margin-top:10px">'+
     '<button class="btn" id="lv-submit-btn" onclick="lvSubmit()">Save for Approval</button>'+
     '<button class="btn ghost" onclick="lvTogglePrevious()">View Previous Leaves</button>'+
    '</div>'+
   '</div></div>'+
   '<div class="card" id="lv-mine-card" style="display:none"><div class="card-h">My Leave Requests'+(hasHr?'<span class="hint" style="font-weight:400"> — to review/decide everyone\'s requests, use the ❏ Leave Inbox in the top bar</span>':'')+'</div><div class="card-b">'+
    '<div style="font-weight:700;margin-bottom:8px">Available Leave Days ('+new Date().getFullYear()+')</div>'+
    '<div class="kpis" id="lv-balance-kpis" style="margin-bottom:10px"></div>'+
    '<div class="tblwrap" id="lv-balance-table" style="margin-bottom:20px"><div class="empty">Loading…</div></div>'+
    '<div style="font-weight:700;margin-bottom:8px">Previous Requests</div>'+
    '<div class="tblwrap" id="lv-mine-body"><div class="empty">Loading…</div></div>'+
   '</div></div>';
  lvFillForm(null);
  await lvPollPending(); // not HR-gated any more — a non-HR HOD needs this too
}

/* Other files change these through here: an import is read-only. */
export function set_LEAVE_PENDING_COUNT(v){ return LEAVE_PENDING_COUNT=v; }
export function set_PO_PENDING_COUNT(v){ return PO_PENDING_COUNT=v; }
export function set_APPR_PENDING_COUNT(v){ return APPR_PENDING_COUNT=v; }
export function set_APPR_PENDING(v){ return APPR_PENDING=v; }
export function set_LV_EDIT(v){ return LV_EDIT=v; }
export function set_LV_MINE(v){ return LV_MINE=v; }
export function set_LV_QUEUE(v){ return LV_QUEUE=v; }
