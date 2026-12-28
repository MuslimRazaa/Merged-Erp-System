import { loadPrintData } from '../inspection/printData.js';
import { closeModal, esc, fmt, openModal, toast } from '../core/storage.js';
import { APPR_RELEASED, apprPill, set_APPR_IS_HOD } from '../core/approval.js';
import { go, nav, route } from '../core/navigation.js';
import { SESSION, api, modKey } from '../core/auth.js';
import { canSee, isAdmin } from '../core/masterData.js';
import { navSvg } from '../core/shell.js';
import { showErrEl } from './payroll.js';
import { APPR_PENDING_COUNT, LEAVE_PENDING_COUNT, LV_DECISIONS, LV_QUEUE, PO_PENDING_COUNT,
  set_APPR_PENDING, set_APPR_PENDING_COUNT, set_LEAVE_PENDING_COUNT, set_LV_QUEUE,
  set_PO_PENDING_COUNT } from './leave.js';
import { lvCanDecide, lvDecideHint, lvDecisionInfo, lvLoadMine, lvStatusPill } from './overtime.js';
import { recUpsertLocal } from '../crm/services.js';
import { recEnsure } from '../core/records.js';
import { ncrPoll } from '../compliance/ncr.js';
import { viewRec } from '../core/recordModals.js';
import { IR_LIB } from '../inspection/equipmentPicker.js';
import { irLibLocal, irLibPull } from '../core/installedApp.js';
import { irPdfSaved } from '../inspection/savedReports.js';
import { render } from '../core/router.js';

/* ---- Leave Records (HR/Admin): every employee's current & previous leave
   requests in one table, with a correction tool to edit a decision after
   the fact — separate from the Inbox's normal Recommend/Final Decide flow,
   which only moves a request FORWARD through the workflow. Reachable from
   the sidebar any time (HR shouldn't need a pending request to see it), and
   from the Inbox's "Open" button, pre-filtered to that employee. ---- */
export let LV_RECORDS=[],LV_RECORDS_FILTER_EMP='';
// Every status a leave request can actually be in — mirrors
// EMPLOYEE_STATUSES + DECISION_STATUSES + the in-between HOD stage in
// routes/leave.js, kept in one place so the status filter dropdown never
// silently drifts from what the backend can actually set.
export const LV_ALL_STATUSES=['InProcess','ReleasedForApproval','PendingHRApproval','Approved','Rejected','Leave Without Pay','Cancelled','No Order','Valid for Reporting'];
// Status choices the correction tool can set — final/decided states only;
// InProcess/ReleasedForApproval/PendingHRApproval are workflow STAGES, not
// something a correction should drop a request back into.
export const LV_DECISION_STATUSES=['Approved','Rejected','Leave Without Pay','Cancelled','No Order','Valid for Reporting'];
// Called from the Leave Inbox's "Open" button, BEFORE navigating — sets the
// filter so Leave Records opens already scoped to that one employee.
export function lvRecordsOpenFor(employeeCode){LV_RECORDS_FILTER_EMP=employeeCode||'';}
export async function renderLeaveRecords(){
  const c=document.getElementById('content');
  c.innerHTML='<div class="card"><div class="card-h">Leave Records<span class="hint" style="font-weight:400"> — every employee\'s current & previous leave requests</span>'+
   '<span style="margin-left:auto;display:flex;gap:8px">'+
    '<input id="lvrec-search" placeholder="Search Doc No., Emp Code or Name" value="'+esc(LV_RECORDS_FILTER_EMP)+'" oninput="lvRecordsFilter()" style="padding:7px 10px;border:1px solid var(--line);border-radius:8px;min-width:240px">'+
    '<select id="lvrec-status" onchange="lvRecordsFilter()" style="padding:7px 10px;border:1px solid var(--line);border-radius:8px">'+
     '<option value="">All statuses</option>'+LV_ALL_STATUSES.map(s=>'<option>'+esc(s)+'</option>').join('')+
    '</select>'+
   '</span></div>'+
   '<div class="card-b"><div id="lvrec-list" class="tblwrap"><div class="empty">Loading…</div></div></div></div>';
  await lvRecordsReload();
}
export async function lvRecordsReload(){
  try{LV_RECORDS=await api('/api/leave');lvRecordsFilter();}
  catch(e){const el=document.getElementById('lvrec-list');if(el)el.innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';}
}
export function lvRecordsFilter(){
  const qEl=document.getElementById('lvrec-search');const q=(qEl?qEl.value:LV_RECORDS_FILTER_EMP).trim().toLowerCase();
  const sEl=document.getElementById('lvrec-status');const s=sEl?sEl.value:'';
  const rows=LV_RECORDS.filter(r=>(!q||r.docNo.toLowerCase().includes(q)||String(r.employeeCode).toLowerCase().includes(q)||r.employeeName.toLowerCase().includes(q))&&(!s||r.status===s));
  const body=rows.length
   ?'<table><thead><tr><th>Doc No.</th><th>Employee</th><th>Department</th><th>Type of Leave</th><th>From</th><th>To</th><th>Status</th><th>HOD</th><th>Final Decision</th><th class="no-print"></th></tr></thead><tbody>'+
     rows.map(r=>'<tr><td><b>'+esc(r.docNo)+'</b></td><td>'+esc(r.employeeCode)+' — '+esc(r.employeeName)+'</td><td>'+esc(r.department||'')+'</td><td>'+esc(r.leaveType)+' <span class="hint">('+esc(r.leaveRequestType)+')</span></td><td>'+String(r.fromDate).slice(0,10)+'</td><td>'+String(r.toDate).slice(0,10)+'</td>'+
      '<td>'+lvStatusPill(r.status,r)+'</td>'+
      '<td>'+(r.hodDecidedByName?'<b>'+esc(r.hodDecidedByName)+'</b>: '+esc(r.hodStatus||'')+(r.hodRemarks?' — "'+esc(r.hodRemarks)+'"':''):'—')+'</td>'+
      '<td>'+(r.decidedByName?'<b>'+esc(r.decidedByName)+'</b>: '+esc(r.decisionRemarks||''):'—')+'</td>'+
      '<td class="no-print"><button class="btn ghost small" onclick="lvOpenOverride('+r.id+')">✎ Edit</button></td></tr>').join('')+
     '</tbody></table>'
   :'<div class="empty">No matching leave requests.</div>';
  const el=document.getElementById('lvrec-list');if(el)el.innerHTML=body;
}
export let LV_OVERRIDE_ID=null;
export function lvOpenOverride(id){
  const r=LV_RECORDS.find(x=>x.id===id);if(!r)return;
  LV_OVERRIDE_ID=id;
  document.getElementById('lvoverride-summary').innerHTML=
   '<b>'+esc(r.docNo)+'</b> — '+esc(r.employeeCode)+' — '+esc(r.employeeName)+'<br>'+
   esc(r.leaveType)+' ('+esc(r.leaveRequestType)+') · '+String(r.fromDate).slice(0,10)+' → '+String(r.toDate).slice(0,10)+' · currently '+lvStatusPill(r.status,r);
  document.getElementById('lvoverride-status').innerHTML=LV_DECISION_STATUSES.map(s=>'<option'+(s===r.status?' selected':'')+'>'+esc(s)+'</option>').join('');
  document.getElementById('lvoverride-remarks').value=r.decisionRemarks||'';
  document.getElementById('lvoverride-err').style.display='none';
  openModal('lvoverridemodal');
}
export async function lvConfirmOverride(){
  if(!LV_OVERRIDE_ID)return;
  const err=document.getElementById('lvoverride-err');err.style.display='none';
  try{
    await api('/api/leave/'+LV_OVERRIDE_ID+'/override',{method:'PUT',body:JSON.stringify({
      status:document.getElementById('lvoverride-status').value,
      decisionRemarks:document.getElementById('lvoverride-remarks').value.trim(),
    })});
    closeModal('lvoverridemodal');
    toast('Leave decision updated.','ok');
    LV_OVERRIDE_ID=null;
    await lvRecordsReload();
  }catch(e){showErrEl(err,e.message);}
}
export async function lvLoadQueue(){
  const body=document.getElementById('lv-queue-body');if(!body)return;
  try{
    set_LV_QUEUE(await api('/api/leave'));
    set_LEAVE_PENDING_COUNT(LV_QUEUE.filter(r=>r.status==='ReleasedForApproval').length);
    nav();lvUpdateInboxBadge();
    body.innerHTML=LV_QUEUE.length
     ?'<table><thead><tr><th>Doc No.</th><th>Employee</th><th>Department</th><th>Type of Leave</th><th>From</th><th>To</th><th>Status</th><th>Decided By</th><th>Decision</th></tr></thead><tbody>'+
       LV_QUEUE.map(r=>{
         const canDecide=lvCanDecide(r,hasHr);
         return '<tr><td><b>'+esc(r.docNo)+'</b></td><td>'+esc(r.employeeCode)+' — '+esc(r.employeeName)+(r.createdBy!==r.employeeId?' <span class="hint">(filed by '+esc(r.createdByName)+')</span>':'')+'</td><td>'+esc(r.department||'')+'</td><td>'+esc(r.leaveType)+' <span class="hint">('+esc(r.leaveRequestType)+')</span></td><td>'+String(r.fromDate).slice(0,10)+'</td><td>'+String(r.toDate).slice(0,10)+'</td>'+
          '<td>'+lvStatusPill(r.status,r)+(r.requiresAdminApproval?' <span class="pill v" title="Self-filed by an HR-tier employee — only Administrator/Sub Admin can decide">Admin only</span>':'')+'</td>'+
          '<td>'+lvDecisionInfo(r)+'</td>'+
          '<td class="no-print">'+(canDecide?'<button class="btn small" onclick="lvOpenDecide('+r.id+')">'+(r.status==='ReleasedForApproval'?'Recommend…':'Decide…')+'</button>':lvDecideHint(r,hasHr))+'</td></tr>';
       }).join('')+
      '</tbody></table>'
     :'<div class="empty">No leave requests to review.</div>';
  }catch(e){body.innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';}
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
export async function lvPollPending(){
  const slot=document.getElementById('lv-inbox-slot');
  // Visible to Human Resources-access users, to a plain employee who is
  // someone's registered HOD (Employees form, Access tab), AND to anyone
  // who is a Purchase Order approver right now (their reports' PO, or one
  // of the two standing approvers) — but NOT to anyone else. isHod/
  // isApprover come back from their respective backends; hasHr is known
  // locally.
  ncrPoll();
  if(!SESSION){if(slot)slot.innerHTML='';return;}
  try{
    const [lv,po,ap]=await Promise.all([
      api('/api/leave/pending-count'),
      api('/api/po-approvals/pending-count').catch(()=>({count:0,isApprover:false})),
      api('/api/records/approvals/pending-count').catch(()=>({count:0,isApprover:false}))
    ]);
    /* Who may be offered "Approved" on a form. This used to be set by a
       poll of its own behind the second button; the answer is the same
       one and there is no reason to ask twice. */
    set_APPR_IS_HOD(!!ap.isApprover);
    if(!canSee('Human Resources')&&!lv.isHod&&!po.isApprover&&!ap.isApprover){if(slot)slot.innerHTML='';return;}
    if(slot&&!slot.innerHTML)slot.innerHTML=lvInboxShellHtml();
    if(lv.count!==LEAVE_PENDING_COUNT||po.count!==PO_PENDING_COUNT){set_LEAVE_PENDING_COUNT(lv.count);set_PO_PENDING_COUNT(po.count);nav();}
    set_APPR_PENDING_COUNT(ap.count);
    lvUpdateInboxBadge();
  }catch(e){/* silent — just a background badge refresh */}
}
export function lvInboxShellHtml(){
  return '<button class="tb-icon" id="lv-inbox-btn" onclick="lvToggleInbox(event)" title="Requests awaiting your decision">'+navSvg('bell')+'<span id="lv-inbox-badge"></span></button>'+
   '<div id="lv-inbox-panel" style="display:none;position:absolute;top:100%;right:0;z-index:60;background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.18);margin-top:6px;width:380px;max-height:440px;overflow:auto;padding:10px" onclick="event.stopPropagation()">'+
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><b style="font-size:12.5px">Requests awaiting your decision</b><button class="btn ghost small" onclick="go(\'leave_requests\')">Open full page</button></div>'+
    '<div id="lv-inbox-list"><div class="empty">Loading…</div></div>'+
   '</div>';
}
export function lvUpdateInboxBadge(){
  const el=document.getElementById('lv-inbox-badge');if(!el)return;
  const n=LEAVE_PENDING_COUNT+PO_PENDING_COUNT+APPR_PENDING_COUNT;
  el.innerHTML=n>0?' <span class="pill r">'+n+'</span>':'';
}
export function lvToggleInbox(ev){
  if(ev)ev.stopPropagation();
  const panel=document.getElementById('lv-inbox-panel');if(!panel)return;
  const opening=panel.style.display==='none';
  panel.style.display=opening?'block':'none';
  if(opening)lvLoadInboxPanel();
  if(!window.__lvInboxOutsideListener){
    window.__lvInboxOutsideListener=true;
    document.addEventListener('click',()=>{const p=document.getElementById('lv-inbox-panel');if(p)p.style.display='none';});
  }
}
export async function lvLoadInboxPanel(){
  const body=document.getElementById('lv-inbox-list');if(!body)return;
  body.innerHTML='<div class="empty">Loading…</div>';
  const hasHr=canSee('Human Resources');
  try{
    // Both pending stages at once: still-with-the-HOD requests (this
    // viewer's own reports, or theirs to decide directly if no HOD/admin)
    // AND ones already forwarded to HR for the final call.
    const [rows,poRows,apRows]=await Promise.all([
      api('/api/leave?status=ReleasedForApproval,PendingHRApproval'),
      api('/api/po-approvals/pending').catch(()=>[]),
      api('/api/records/approvals/pending').catch(()=>[])
    ]);
    set_LEAVE_PENDING_COUNT(rows.length);set_PO_PENDING_COUNT(poRows.length);
    set_APPR_PENDING(apRows);set_APPR_PENDING_COUNT(apRows.length);
    nav();lvUpdateInboxBadge();
    const apHtml=apRows.map(apprReqHtml).join('');
    const poHtml=poRows.map(r=>
       '<div style="border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin-bottom:8px">'+
        '<div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:12.5px">'+esc(r.no||'')+'</b><span class="pill b">Draft</span></div>'+
        '<div style="font-size:12.5px;margin:4px 0">Vendor: '+esc(r.vendor||'—')+(r.amount?' · '+esc(r.cur||'')+' '+fmt(+r.amount):'')+'</div>'+
        '<div class="hint">'+esc(r.potype||'')+(r.date?' · '+String(r.date).slice(0,10):'')+'</div>'+
        '<div style="margin-top:6px;display:flex;gap:6px;align-items:center">'+
         '<button class="btn small" style="flex:1" onclick="poDecide(\''+r.id+'\',\'Issued\')">Approve</button>'+
         '<button class="btn ghost small" style="flex:1" onclick="poDecide(\''+r.id+'\',\'Rejected\')">Reject</button>'+
         '<button class="btn ghost small" onclick="go(\'purchaseorders\');document.getElementById(\'lv-inbox-panel\').style.display=\'none\'">Open</button>'+
        '</div></div>').join('');
    const lvHtml=rows.map(r=>{
        const canDecide=lvCanDecide(r,hasHr);
        return '<div style="border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin-bottom:8px">'+
         '<div style="display:flex;justify-content:space-between;align-items:baseline"><b style="font-size:12.5px">'+esc(r.docNo)+'</b>'+lvStatusPill(r.status,r)+'</div>'+
         '<div style="font-size:12.5px;margin:4px 0">'+esc(r.employeeCode)+' — '+esc(r.employeeName)+(r.department?' · '+esc(r.department):'')+'</div>'+
         '<div class="hint">'+esc(r.leaveType)+' ('+esc(r.leaveRequestType)+') · '+String(r.fromDate).slice(0,10)+' → '+String(r.toDate).slice(0,10)+'</div>'+
         (r.purpose?'<div class="hint" style="margin-top:2px">"'+esc(r.purpose)+'"</div>':'')+
         (r.status==='PendingHRApproval'?'<div style="margin-top:2px">'+lvDecisionInfo(r)+'</div>':'')+
         (r.requiresAdminApproval?'<div class="hint" style="color:var(--violet)">Self-filed by an HR-tier employee — Admin/Sub Admin only</div>':'')+
         '<div style="margin-top:6px;display:flex;gap:6px;align-items:center">'+
          (canDecide
           ?'<button class="btn small" style="flex:1" onclick="lvOpenDecide('+r.id+')">'+(r.status==='ReleasedForApproval'?'Recommend…':'Final Decide…')+'</button>'
           :lvDecideHint(r,hasHr))+
          '<button class="btn ghost small" onclick="lvRecordsOpenFor(\''+esc(r.employeeCode)+'\');go(\'hr_leave_records\');document.getElementById(\'lv-inbox-panel\').style.display=\'none\'">Open</button>'+
         '</div></div>';
      }).join('');
    body.innerHTML=(apHtml||poHtml||lvHtml)
     ?((apHtml?'<div class="hint" style="margin-bottom:4px">Reports and work orders</div>'+apHtml:'')+
       (poHtml?'<div class="hint" style="margin:8px 0 4px">Purchase order approvals</div>'+poHtml:'')+
       (lvHtml?'<div class="hint" style="margin:8px 0 4px">Leave requests</div>'+lvHtml:''))
     :'<div class="empty">Nothing waiting on you right now.</div>';
  }catch(e){body.innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';}
}
/* One released report or work order, waiting on whoever is looking.
   Read it first, then say yes: Open is offered before Approve for that
   reason, and approving asks once because it cannot be taken back by
   the person who did it. */
export function apprReqHtml(r){
  const arg="'"+esc(r.module)+"','"+esc(r.id)+"'";
  return '<div style="border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin-bottom:8px">'+
   '<div style="display:flex;justify-content:space-between;align-items:baseline">'+
     '<b style="font-size:12.5px">'+esc(r.label)+'</b>'+apprPill(APPR_RELEASED)+'</div>'+
   '<div style="font-size:12.5px;margin:4px 0">'+esc(r.what)+(r.type?' \u00b7 '+esc(r.type):'')+'</div>'+
   '<div class="hint">'+esc(r.author||'')+(r.client?' \u00b7 '+esc(r.client):'')+'</div>'+
   '<div style="margin-top:6px;display:flex;gap:6px">'+
    '<button class="btn ghost small" style="flex:1" onclick="apprReqOpen('+arg+')">Open</button>'+
    '<button class="btn small" style="flex:1" onclick="apprReqApprove('+arg+')">Approve</button>'+
   '</div></div>';
}
/* Reading it means the document, not the entry form: the form is shut
   to a released record, and the PDF is what was actually certified. */
export async function apprReqOpen(module,id){
  const panel=document.getElementById('lv-inbox-panel');if(panel)panel.style.display='none';
  try{
    await loadPrintData();
    if(module===IR_LIB){
      if(!irLibLocal().some(r=>r.id===id))await irLibPull(true);
      if(!irLibLocal().some(r=>r.id===id))throw new Error('this machine has not got that report yet');
      await irPdfSaved(id);
    }else{
      await recEnsure(module);
      go('m_'+module);viewRec(id);
    }
  }catch(e){toast('Could not open it \u2014 '+e.message,'err');}
}
/* The server re-reads the record and changes the approval alone, so the
   report this machine happens to be holding never overwrites the one
   the inspector filed. */
export async function apprReqApprove(module,id){
  const what=module==='workorders'?'work order':'report';
  if(!confirm('Approve this '+what+'?\n\nIt is closed to editing once you do.'))return;
  try{
    const saved=await api('/api/records/approvals/'+encodeURIComponent(module)+
      '/'+encodeURIComponent(id)+'/approve',{method:'POST',body:'{}'});
    if(module===IR_LIB)await irLibPull(true);else recUpsertLocal(module,saved);
    toast('Approved.','ok');
    lvLoadInboxPanel();render();
  }catch(e){toast('Could not approve it \u2014 '+e.message,'err');}
}
// Approve/Reject a PO straight from the Requests dropdown — see
// backend/routes/poApprovals.js for who's actually allowed to decide it
// (the server re-checks this; the button just offers the action).
export async function poDecide(id,decision){
  try{
    const saved=await api('/api/po-approvals/'+encodeURIComponent(id)+'/decide',{method:'PUT',body:JSON.stringify({decision})});
    recUpsertLocal('purchaseorders',saved);
    if(modKey()==='purchaseorders')render();
    toast('PO '+(decision==='Issued'?'approved':'rejected')+'.','ok');
    lvLoadInboxPanel();
  }catch(e){toast(e.message,'err');}
}
// One shared "Decide" modal for both the topbar Leave Inbox dropdown and the
// full Leave Requests queue table — a single Decision + Remarks step instead
// of an inline dropdown that fired immediately with no way to leave a
// comment. Remarks are optional but, once set, ride along on the decided
// row (decisionRemarks) so HR sees exactly what the HOD noted.
export let LV_DECIDE_ROW=null;
export async function lvOpenDecide(id){
  LV_DECIDE_ROW=(LV_QUEUE.find(r=>r.id===id))||null;
  if(!LV_DECIDE_ROW){try{LV_DECIDE_ROW=await api('/api/leave/'+id);}catch(e){return toast(e.message,'err');}}
  const r=LV_DECIDE_ROW;
  const hodTurn=r.status==='ReleasedForApproval'&&!!r.hodId&&!(isAdmin()||SESSION.role==='Sub Admin');
  document.querySelector('#lvdecidemodal h3').textContent=hodTurn?'Recommend a Decision (as HOD)':'Final Decision';
  document.getElementById('lvdecide-summary').innerHTML=
   '<b>'+esc(r.docNo)+'</b> — '+esc(r.employeeCode)+' — '+esc(r.employeeName)+(r.department?' · '+esc(r.department):'')+'<br>'+
   esc(r.leaveType)+' ('+esc(r.leaveRequestType)+') · '+String(r.fromDate).slice(0,10)+' → '+String(r.toDate).slice(0,10)+
   (r.purpose?'<br><span class="hint">"'+esc(r.purpose)+'"</span>':'')+
   (hodTurn?'<br><span class="hint" style="color:var(--amber,#B45309)">Your call here is a RECOMMENDATION — HR/Admin still makes the final decision, which is what the employee will see.</span>':'')+
   (!hodTurn&&r.hodDecidedByName?'<br><span class="hint">HOD ('+esc(r.hodDecidedByName)+') recommended: <b>'+esc(r.hodStatus)+'</b>'+(r.hodRemarks?' — "'+esc(r.hodRemarks)+'"':'')+'</span>':'');
  document.getElementById('lvdecide-status').innerHTML='<option value="">— choose —</option>'+LV_DECISIONS.map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join('');
  document.getElementById('lvdecide-remarks').value='';
  document.getElementById('lvdecide-remarks').previousElementSibling.textContent=hodTurn?'Remarks / Comments (optional — HR will see this before their final decision)':'Remarks / Comments (optional — the employee may see this)';
  document.getElementById('lvdecide-err').style.display='none';
  openModal('lvdecidemodal');
}
export async function lvConfirmDecide(){
  const err=document.getElementById('lvdecide-err');err.style.display='none';
  const status=document.getElementById('lvdecide-status').value;
  const decisionRemarks=document.getElementById('lvdecide-remarks').value.trim();
  if(!status){err.textContent='Choose a decision.';err.style.display='block';return;}
  if(!LV_DECIDE_ROW)return;
  const wasHodTurn=LV_DECIDE_ROW.status==='ReleasedForApproval'&&!!LV_DECIDE_ROW.hodId&&!(isAdmin()||SESSION.role==='Sub Admin');
  try{
    await api('/api/leave/'+LV_DECIDE_ROW.id+'/status',{method:'PUT',body:JSON.stringify({status,decisionRemarks:decisionRemarks||null})});
    closeModal('lvdecidemodal');
    toast(wasHodTurn?('Recommendation sent to HR — you recommended '+status+'.'):('Leave request '+status.toLowerCase()+'.'),'ok');
    if(document.getElementById('lv-queue-body'))await lvLoadQueue();
    if(document.getElementById('lv-inbox-list'))await lvLoadInboxPanel();
    if(route==='leave_requests')await lvLoadMine();
    await lvPollPending();
  }catch(e){err.textContent=e.message;err.style.display='block';toast(e.message,'err');}
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup(){
  setInterval(lvPollPending,60000);
}
