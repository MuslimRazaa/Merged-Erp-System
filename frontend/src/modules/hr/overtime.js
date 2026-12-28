import { closeModal, esc, openModal, toast, today } from '../core/storage.js';
import { SESSION, api } from '../core/auth.js';
import { canSee, isAdmin } from '../core/masterData.js';
import { rptFmtDate } from './attendanceReport.js';
import { LV_EDIT, LV_MINE, LV_QUEUE, LV_TYPES, set_LV_EDIT, set_LV_MINE } from './leave.js';
import { lvPollPending } from './leaveRecords.js';
import { EMP_LIST, set_EMP_LIST } from './businessCard.js';
import { evBuildLeaveBalanceTable } from './employeeView.js';
import { coll } from '../crm/services.js';
import { selxId, selxIdPick } from '../core/searchSelect.js';

/* ================================================================
   OVERTIME — Home -> Overtime. An employee logs their own late-sitting
   time, self-service, no approval step: the time shown and submitted is
   read straight off THIS device's clock (never typed in), and the date is
   restricted to today or yesterday only — both enforced again server-side
   (routes/lateSitting.js), which is also what actually makes the submitted
   time count: it writes a real OT-out row into erp_attendance_logs, so
   Attendance Report / Payroll pick it up exactly like a normal machine
   check-out, no separate wiring needed on that side.
   ================================================================ */
export let OT_MINE=[],OT_ALL=[],OT_PENDING=null;
export function otTickClock(){
  const now=new Date();
  const dEl=document.getElementById('ot-now-date'),tEl=document.getElementById('ot-now-time');
  if(dEl)dEl.textContent=now.toLocaleDateString([],{weekday:'long',year:'numeric',month:'long',day:'numeric'});
  if(tEl)tEl.textContent=now.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'});
}
export function otLocalIso(d){
  const p=n=>String(n).padStart(2,'0');
  return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T'+p(d.getHours())+':'+p(d.getMinutes())+':'+p(d.getSeconds());
}
// "Yesterday" only makes sense for a late sitting that ran past midnight —
// the live clock at that point (e.g. 1:15 AM) is still honest, it just
// belongs to the PREVIOUS day's shift. Outside this early window the clock
// can only ever read today, so "Yesterday" isn't offered at all — there's
// no honest way to show "yesterday's" time off a clock that only shows now.
// Mirrors routes/lateSitting.js's own YESTERDAY_CUTOFF_HOUR, which enforces
// this again server-side.
export const OT_YESTERDAY_CUTOFF_HOUR=6;
export function otDateOptions(){
  const now=new Date();
  const yest=new Date(now.getFullYear(),now.getMonth(),now.getDate()-1);
  const fmt=d=>d.toLocaleDateString([],{weekday:'short',month:'short',day:'numeric'});
  const todayOpt={v:today(now),label:'Today',sub:fmt(now)};
  if(now.getHours()>=OT_YESTERDAY_CUTOFF_HOUR)return [todayOpt];
  // Past midnight: Yesterday is listed FIRST (and so selected by default) —
  // someone logging a late sitting at 1am almost certainly means last
  // night's shift, not the few minutes-old "today".
  return [{v:today(yest),label:'Yesterday',sub:fmt(yest)},todayOpt];
}
export function otPickDate(btn){
  btn.parentElement.querySelectorAll('.att-tab').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  const el=document.getElementById('ot-date');if(el)el.value=btn.dataset.v;
}
// How a logged late sitting was actually worked — a required pick (see
// otOpenConfirm()'s check below), not defaulted to either one, since it
// changes what HR's audit list shows this entry as. Kept server-side too,
// see backend/routes/lateSitting.js's WORK_MODES.
export const OT_WORK_MODES=['Offsite working','Work From Home'];
// Hidden HR-admin flow: lets exactly emp code 1551 log a WFH/Offsite In or
// Out entry on ANY employee's behalf, any date — flip this to false and the
// whole card disappears for everyone, 1551 included (its backend route,
// POST /api/late-sittings/admin-log, has the matching switch and emp-code
// check — see backend/routes/lateSitting.js).
export const OT_ADMIN_LOG_ENABLED=true;
export const OT_ADMIN_EMP_CODE='1551';
export function otPickMode(btn){
  btn.parentElement.querySelectorAll('.att-tab').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  const el=document.getElementById('ot-mode');if(el)el.value=btn.dataset.v;
}
export function otPickInOut(btn){
  btn.parentElement.querySelectorAll('.att-tab').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  const el=document.getElementById('ot-inout');if(el)el.value=btn.dataset.v;
}
export async function renderOvertime(){
  // The every-employee list is only ever for the one HR account (1551) —
  // everyone else, Administrator included, sees just their own entries.
  // Independent of OT_ADMIN_LOG_ENABLED (that only hides the Manual Entry card).
  const hasHr=!!SESSION&&String(SESSION.user)===OT_ADMIN_EMP_CODE;
  const c=document.getElementById('content');
  const opts=otDateOptions();
  c.innerHTML=
   '<div class="card"><div class="card-h">Remote Work Attendance</div><div class="card-b">'+
    '<div class="hint" style="margin-bottom:16px">Only you can log your own Offsite/WFH time. The time below is read straight off this device\'s clock and counts exactly like a normal machine punch — log it from here while you\'re actually working, or right after.</div>'+
    '<div style="background:linear-gradient(135deg,var(--brand),#0b4fa8);border-radius:14px;padding:22px 26px;color:#fff;margin-bottom:20px;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">'+
     '<div>'+
      '<div style="font-size:11px;letter-spacing:.07em;text-transform:uppercase;opacity:.8;margin-bottom:6px">This device’s current time</div>'+
      '<div style="font-size:36px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums" id="ot-now-time">—</div>'+
      '<div style="font-size:13px;opacity:.9;margin-top:8px" id="ot-now-date">—</div>'+
     '</div>'+
     '<div style="font-size:46px;opacity:.3">⏱</div>'+
    '</div>'+
    '<div style="font-weight:700;font-size:12.5px;margin-bottom:8px">Which day are you logging?</div>'+
    '<div class="att-tabs" id="ot-date-tabs">'+
     opts.map((o,i)=>'<button type="button" class="att-tab'+(i===0?' on':'')+'" data-v="'+esc(o.v)+'" onclick="otPickDate(this)">'+o.label+' <span style="opacity:.6;font-weight:400">· '+o.sub+'</span></button>').join('')+
    '</div>'+
    '<input type="hidden" id="ot-date" value="'+esc(opts[0].v)+'">'+
    '<div style="font-weight:700;font-size:12.5px;margin:16px 0 8px">In or Out?</div>'+
    '<div class="att-tabs" id="ot-inout-tabs">'+
     [['out','Out'],['in','In']].map(([v,l])=>'<button type="button" class="att-tab" data-v="'+v+'" onclick="otPickInOut(this)">'+l+'</button>').join('')+
    '</div>'+
    '<input type="hidden" id="ot-inout" value="">'+
    '<div style="font-weight:700;font-size:12.5px;margin:16px 0 8px">How were you working?</div>'+
    '<div class="att-tabs" id="ot-mode-tabs">'+
     OT_WORK_MODES.map((wm)=>'<button type="button" class="att-tab" data-v="'+esc(wm)+'" onclick="otPickMode(this)">'+esc(wm)+'</button>').join('')+
    '</div>'+
    '<input type="hidden" id="ot-mode" value="">'+
    '<div class="field full" style="margin:18px 0 0;max-width:460px">'+
     '<label>Attachment (optional)</label><input type="file" id="ot-file" accept="image/*,.pdf">'+
     '<div class="hint" style="margin-top:4px">A screenshot of the email/message that backs this up — optional, but helps if this is ever questioned.</div>'+
    '</div>'+
    '<div class="lerr" id="ot-err" style="display:none"></div>'+
    '<div class="actions" style="margin-top:18px"><button class="btn" id="ot-submit-btn" onclick="otOpenConfirm()">Log Entry</button></div>'+
   '</div></div>'+
   '<div class="card"><div class="card-h">My Offsite / WFH Log</div><div class="card-b" id="ot-mine-body"><div class="empty">Loading…</div></div></div>'+
   (hasHr?'<div class="card"><div class="card-h">All Employees — Offsite / WFH Log<span class="hint" style="font-weight:400"> — every manually logged entry, newest first</span></div><div class="card-b">'+
     '<div class="kpis" id="ot-all-kpis" style="margin-bottom:16px"></div>'+
     '<div class="tblwrap" id="ot-all-body"><div class="empty">Loading…</div></div>'+
    '</div></div>':'')+
   ((OT_ADMIN_LOG_ENABLED&&SESSION&&String(SESSION.user)===OT_ADMIN_EMP_CODE)?otAdminLogCardHtml():'');
  otTickClock();
  await otLoadMine();
  if(hasHr)await otLoadAll();
}
// A quiet activity feed (same look Live Attendance's "Latest punches" uses)
// instead of a plain table — this is a personal log, not a data-dense report.
export function otFeedRow(r,withEmployee){
  return '<div class="att-row">'+
   '<span style="font-size:17px;flex:0 0 auto">🕗</span>'+
   '<div style="flex:1;min-width:0">'+
    '<b>'+rptFmtDate(r.workDate)+'</b> <span style="font-variant-numeric:tabular-nums">'+new Date(r.outTime).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+'</span>'+(r.inOut?' <span class="pill '+(r.inOut==='in'?'g':'a')+'" style="margin-left:4px">'+(r.inOut==='in'?'In':'Out')+'</span>':'')+(r.workMode?' <span class="pill b" style="margin-left:4px">'+esc(r.workMode)+'</span>':'')+(withEmployee?' <span class="hint">— '+esc(r.employeeName)+' ('+esc(r.employeeCode)+')'+(r.department?' · '+esc(r.department):'')+'</span>':'')+
   '</div>'+
   (r.hasAttachment?'<button class="btn ghost small" onclick="otViewAttachment('+r.id+')">📎 View</button>':'<span class="hint" style="white-space:nowrap">No attachment</span>')+
   (withEmployee?' <button class="btn ghost small" style="color:#b42318;border-color:#f3b6ac" onclick="otDelete('+r.id+')">🗑</button>':'')+
   '</div>';
}
export async function otLoadMine(){
  const el=document.getElementById('ot-mine-body');if(!el)return;
  try{
    OT_MINE=await api('/api/late-sittings/mine');
    el.innerHTML=OT_MINE.length?'<div class="att-feed">'+OT_MINE.map(r=>otFeedRow(r,false)).join('')+'</div>':'<div class="empty">No entries logged yet.</div>';
  }catch(e){el.innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';}
}
export async function otLoadAll(){
  const kEl=document.getElementById('ot-all-kpis'),bEl=document.getElementById('ot-all-body');
  if(!bEl)return;
  try{
    OT_ALL=await api('/api/late-sittings');
    const byEmp={};
    OT_ALL.forEach(r=>{(byEmp[r.employeeCode]=byEmp[r.employeeCode]||{name:r.employeeName,days:new Set()}).days.add(r.workDate);});
    if(kEl)kEl.innerHTML='<div class="kpi"><span>Total entries</span><b>'+OT_ALL.length+'</b></div>';
    const summaryRows=Object.entries(byEmp).sort((a,b)=>b[1].days.size-a[1].days.size)
     .map(([code,v])=>'<tr><td>'+esc(code)+'</td><td>'+esc(v.name)+'</td><td class="num">'+v.days.size+'</td></tr>').join('');
    bEl.innerHTML=
     (OT_ALL.length?'<div style="font-weight:700;margin-bottom:8px">By Employee</div>'+
      '<table style="margin-bottom:20px"><thead><tr><th>Emp Code</th><th>Name</th><th class="num">Total days</th></tr></thead><tbody>'+summaryRows+'</tbody></table>':'')+
     '<div style="font-weight:700;margin-bottom:8px">Every Entry</div>'+
     (OT_ALL.length?'<div class="att-feed">'+OT_ALL.map(r=>otFeedRow(r,true)).join('')+'</div>'
      :'<div class="empty">No entries logged by anyone yet.</div>');
  }catch(e){bEl.innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';}
}
export async function otViewAttachment(id){
  try{
    const res=await fetch('/api/late-sittings/'+id+'/attachment',{headers:{Authorization:'Bearer '+localStorage.getItem('erp_jwt')}});
    if(!res.ok)throw new Error((await res.json().catch(()=>({}))).error||res.statusText);
    const blob=await res.blob();
    const url=URL.createObjectURL(blob);
    window.open(url,'_blank');
    setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(e){toast('Could not open attachment — '+e.message,'err');}
}
export async function otDelete(id){
  if(!confirm('Delete this entry? This also removes the matching time from Attendance Report/Payroll. This cannot be undone.'))return;
  try{
    await api('/api/late-sittings/'+id,{method:'DELETE'});
    toast('Entry deleted.','ok');
    await otLoadAll();
    await otLoadMine();
  }catch(e){toast(e.message,'err');}
}
// Hidden admin-only card (see OT_ADMIN_LOG_ENABLED above) — picks any
// employee, any date/time, In or Out, Offsite/WFH, and logs it straight
// into the exact same two tables the self-service flow writes, so it shows
// up for that employee exactly as if they'd logged it themselves.
export function otAdminLogCardHtml(){
  return '<div class="card"><div class="card-h">Manual Entry</div><div class="card-b">'+
   '<div class="hint" style="margin-bottom:14px">Logs a Work From Home / Offsite entry on an employee\'s behalf — it shows up for them exactly as if they logged it themselves.</div>'+
   '<div class="field"><label>Employee</label>'+selxId('otad-emp','',coll('employees').filter(e=>e.name).map(e=>({id:e.isoId,label:e.empno+' — '+e.name})),null,'— choose —')+'</div>'+
   '<div class="att-tabs" id="otad-scope-tabs" style="margin-top:12px">'+
    '<button type="button" class="att-tab on" data-v="single" onclick="otAdminScopeSwitch(this)">Single Entry</button>'+
    '<button type="button" class="att-tab" data-v="bulk" onclick="otAdminScopeSwitch(this)">Bulk (date range)</button>'+
   '</div>'+
   '<input type="hidden" id="otad-scope" value="single">'+
   '<div id="otad-single-fields" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:9px">'+
    '<div class="field"><label>Date</label><input id="otad-date" type="date" value="'+esc(today())+'"></div>'+
    '<div class="field"><label>Time</label><input id="otad-time" type="time"></div>'+
   '</div>'+
   // A fixed time repeated across every day in the range would leave an
   // obvious identical-timestamp fingerprint — instead, each day gets its
   // own random time drawn from the From/To window (see otAdminRandTime()).
   '<div id="otad-bulk-fields" style="display:none;grid-template-columns:1fr 1fr;gap:10px;margin-top:9px">'+
    '<div class="field"><label>From Date</label><input id="otad-fromdate" type="date" value="'+esc(today())+'"></div>'+
    '<div class="field"><label>To Date</label><input id="otad-todate" type="date" value="'+esc(today())+'"></div>'+
    '<div class="field"><label>From Time</label><input id="otad-fromtime" type="time" value="09:00"></div>'+
    '<div class="field"><label>To Time</label><input id="otad-totime" type="time" value="09:15"></div>'+
    '<div class="hint" style="grid-column:1/-1">One entry per day in the range, each at its own random time inside the From/To time window.</div>'+
   '</div>'+
   '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:9px">'+
    '<div class="field"><label>In / Out</label><select id="otad-inout"><option value="out">Out</option><option value="in">In</option></select></div>'+
    '<div class="field"><label>Working</label><select id="otad-mode">'+OT_WORK_MODES.map(wm=>'<option>'+esc(wm)+'</option>').join('')+'</select></div>'+
   '</div>'+
   '<div class="lerr" id="otad-err" style="display:none"></div>'+
   '<div class="hint" id="otad-progress" style="display:none;margin-top:8px"></div>'+
   '<div class="actions" style="margin-top:14px"><button class="btn" id="otad-submit-btn" onclick="otAdminLogSubmit()">Log Entry</button></div>'+
  '</div></div>';
}
export function otAdminScopeSwitch(btn){
  btn.parentElement.querySelectorAll('.att-tab').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  const v=btn.dataset.v;
  document.getElementById('otad-scope').value=v;
  document.getElementById('otad-single-fields').style.display=v==='single'?'grid':'none';
  document.getElementById('otad-bulk-fields').style.display=v==='bulk'?'grid':'none';
}
// A random HH:MM:SS inside [fromHHMM, toHHMM] (swapped if entered backwards)
export function otAdminRandTime(fromHHMM,toHHMM){
  const toMin=t=>{const p=t.split(':').map(Number);return p[0]*60+p[1];};
  let a=toMin(fromHHMM),b=toMin(toHHMM);
  if(b<a){const t=a;a=b;b=t;}
  const mins=a+Math.floor(Math.random()*(b-a+1));
  const h=Math.floor(mins/60),m=mins%60,s=Math.floor(Math.random()*60);
  return String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');
}
export function otAdminDateRange(from,to){
  const out=[];
  const d=new Date(from+'T00:00:00'),end=new Date(to+'T00:00:00');
  while(d<=end){out.push(today(d));d.setDate(d.getDate()+1);}
  return out;
}
export async function otAdminLogSubmit(){
  const err=document.getElementById('otad-err');err.style.display='none';
  const prog=document.getElementById('otad-progress');prog.style.display='none';
  const employeeId=+document.getElementById('otad-emp').value||null;
  const inOut=document.getElementById('otad-inout').value;
  const workMode=document.getElementById('otad-mode').value;
  const scope=document.getElementById('otad-scope').value;
  if(!employeeId){err.textContent='Pick an employee.';err.style.display='block';return;}
  const btn=document.getElementById('otad-submit-btn');
  if(scope==='bulk'){
    const fromDate=document.getElementById('otad-fromdate').value;
    const toDate=document.getElementById('otad-todate').value;
    const fromTime=document.getElementById('otad-fromtime').value;
    const toTime=document.getElementById('otad-totime').value;
    if(!fromDate||!toDate){err.textContent='Pick a From and To date.';err.style.display='block';return;}
    if(fromDate>toDate){err.textContent='From Date must be on or before To Date.';err.style.display='block';return;}
    if(!fromTime||!toTime){err.textContent='Pick a From and To time.';err.style.display='block';return;}
    const dates=otAdminDateRange(fromDate,toDate);
    if(dates.length>366){err.textContent='That range is too wide (max 366 days).';err.style.display='block';return;}
    btn.disabled=true;
    let ok=0,fail=0;
    for(let i=0;i<dates.length;i++){
      const d=dates[i];
      prog.style.display='block';prog.textContent='Logging '+(i+1)+' / '+dates.length+' ('+d+')…';
      const timeVal=otAdminRandTime(fromTime,toTime);
      try{
        await api('/api/late-sittings/admin-log',{method:'POST',body:JSON.stringify({employeeId,workDate:d,time:d+'T'+timeVal,inOut,workMode})});
        ok++;
      }catch(e){fail++;}
    }
    btn.disabled=false;
    prog.style.display='none';
    toast(ok+' entr'+(ok===1?'y':'ies')+' logged'+(fail?', '+fail+' failed':'')+'.',fail?'err':'ok');
    if(canSee('Human Resources'))await otLoadAll();
    return;
  }
  const workDate=document.getElementById('otad-date').value;
  const timeVal=document.getElementById('otad-time').value;
  if(!workDate||!timeVal){err.textContent='Pick a date and time.';err.style.display='block';return;}
  try{
    await api('/api/late-sittings/admin-log',{method:'POST',body:JSON.stringify({employeeId,workDate,time:workDate+'T'+timeVal+':00',inOut,workMode})});
    toast('Entry logged.','ok');
    document.getElementById('otad-time').value='';
    if(canSee('Human Resources'))await otLoadAll();
  }catch(e){err.textContent=e.message;err.style.display='block';}
}
// Clicking "Log Entry" never saves straight away — it freezes the exact
// time right then (shown in the confirm dialog) and opens it for the
// employee to actively confirm first. Whatever time is shown there is
// exactly what gets submitted on Confirm, however long the dialog stays open.
export function otOpenConfirm(){
  const err=document.getElementById('ot-err');err.style.display='none';
  const dateEl=document.getElementById('ot-date');
  const workDate=dateEl?dateEl.value:'';
  if(!workDate){err.textContent='Pick a date.';err.style.display='block';return;}
  const inOutEl=document.getElementById('ot-inout');
  const inOut=inOutEl?inOutEl.value:'';
  if(!inOut){err.textContent='Pick In or Out.';err.style.display='block';return;}
  const modeEl=document.getElementById('ot-mode');
  const workMode=modeEl?modeEl.value:'';
  if(!workMode){err.textContent='Pick how you were working — Offsite working or Work From Home.';err.style.display='block';return;}
  const activeTab=document.querySelector('#ot-date-tabs .att-tab.on');
  const dateLabel=activeTab?activeTab.textContent.replace(/\s*·\s*/,' — '):workDate;
  const fileEl=document.getElementById('ot-file');
  const file=fileEl&&fileEl.files[0]?fileEl.files[0]:null;
  OT_PENDING={workDate,workMode,inOut,outTime:new Date()};
  document.getElementById('otconfirm-body').innerHTML=
   '<div class="hint" style="margin-bottom:10px">You’re about to log this entry:</div>'+
   '<div style="background:var(--soft);border:1px solid var(--line);border-radius:10px;padding:14px 16px;display:grid;gap:10px">'+
    '<div><span class="hint">Day</span><br><b>'+esc(dateLabel)+'</b></div>'+
    '<div><span class="hint">In / Out</span><br><b>'+(inOut==='in'?'In':'Out')+'</b></div>'+
    '<div><span class="hint">Working</span><br><b>'+esc(workMode)+'</b></div>'+
    '<div><span class="hint">Time (this device, right now)</span><br><b style="font-size:19px">'+OT_PENDING.outTime.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'})+'</b></div>'+
    '<div><span class="hint">Attachment</span><br><b>'+(file?esc(file.name):'None')+'</b></div>'+
   '</div>';
  document.getElementById('otconfirm-check').checked=false;
  document.getElementById('otconfirm-err').style.display='none';
  openModal('otconfirmmodal');
}
export async function otConfirmSubmit(){
  const err=document.getElementById('otconfirm-err');err.style.display='none';
  if(!document.getElementById('otconfirm-check').checked){
    err.textContent='Please tick the box to confirm this attendance is accurate.';err.style.display='block';return;
  }
  if(!OT_PENDING)return;
  const fileEl=document.getElementById('ot-file');
  const file=fileEl&&fileEl.files[0]?fileEl.files[0]:null;
  const fd=new FormData();
  fd.append('workDate',OT_PENDING.workDate);
  fd.append('workMode',OT_PENDING.workMode);
  fd.append('inOut',OT_PENDING.inOut);
  fd.append('outTime',otLocalIso(OT_PENDING.outTime));
  if(file)fd.append('file',file,file.name);
  const btn=document.getElementById('otconfirm-submit-btn');
  btn.disabled=true;btn.textContent='Logging…';
  try{
    await api('/api/late-sittings',{method:'POST',body:fd});
    closeModal('otconfirmmodal');
    toast('Entry logged — '+OT_PENDING.outTime.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+'.','ok');
    if(fileEl)fileEl.value='';
    OT_PENDING=null;
    await otLoadMine();
    if(canSee('Human Resources'))await otLoadAll();
  }catch(e){
    err.textContent=e.message;err.style.display='block';
  }finally{
    btn.disabled=false;btn.textContent='Confirm & Log';
  }
}
export function lvTogglePrevious(){
  const card=document.getElementById('lv-mine-card');if(!card)return;
  const opening=card.style.display==='none';
  card.style.display=opening?'block':'none';
  if(opening){lvLoadMine();lvBalanceInit();card.scrollIntoView({behavior:'smooth'});}
}
// Reuses evBuildLeaveBalanceTable() (built for HR's Employee View Leave tab)
// so the entitlement math — Casual/Medical 12 days (Permanent only), Annual
// 1 day (Permanent + 1 full year served), Field Break from the attendance
// server — lives in exactly one place. Always the LOGGED-IN user's own
// balance, matching "My Leave Requests" right below it (not whoever's
// selected in the new-request form's Employee dropdown, for HR filing on
// someone else's behalf).
export async function lvBalanceInit(){
  const kEl=document.getElementById('lv-balance-kpis'),tEl=document.getElementById('lv-balance-table');
  if(!kEl||!tEl||!SESSION)return;
  try{
    if(!EMP_LIST||!EMP_LIST.length)set_EMP_LIST(await api('/api/shared/employees'));
    const me=EMP_LIST.find(x=>String(x.id)===String(SESSION.uid))||{};
    const [mine,fb]=await Promise.all([
      api('/api/leave/mine').catch(()=>[]),
      api('/api/attendance/field-breaks/'+SESSION.uid).catch(()=>null)
    ]);
    const rows=evBuildLeaveBalanceTable(mine,me.profile||{},fb);
    const quotaRows=rows.filter(r=>r.entitled!==null);
    const totalEntitled=quotaRows.reduce((s,r)=>s+r.entitled,0);
    const totalRemaining=quotaRows.reduce((s,r)=>s+r.remaining,0);
    const totalAvailedAll=rows.reduce((s,r)=>s+r.availed,0);
    kEl.innerHTML=
     '<div class="kpi"><span>Total Entitled</span><b>'+totalEntitled+'</b></div>'+
     '<div class="kpi"><span>Total Availed</span><b>'+totalAvailedAll+'</b></div>'+
     '<div class="kpi"><span>Total Remaining</span><b>'+totalRemaining+'</b></div>';
    tEl.innerHTML='<table><thead><tr><th>Leave Type</th><th>Entitled</th><th>Availed</th><th>Remaining</th></tr></thead><tbody>'+
     rows.map(r=>'<tr><td>'+esc(r.type)+'</td><td>'+(r.entitled==null?'<span class="hint">Approval-based</span>':r.entitled)+'</td><td>'+r.availed+'</td><td>'+(r.remaining==null?'—':r.remaining)+'</td></tr>').join('')+
     '</tbody></table>';
  }catch(e){tEl.innerHTML='<div class="empty">Failed to load leave balance: '+esc(e.message)+'</div>';}
}
// row is optional — when passed, "ReleasedForApproval" shows "Awaiting
// <HOD name>" if a HOD is registered, else the generic label.
export function lvStatusPill(s,row){
  const cls=s==='Approved'||s==='Valid for Reporting'?'g':s==='Rejected'||s==='Cancelled'?'r':s==='ReleasedForApproval'||s==='PendingHRApproval'?'a':s==='Leave Without Pay'||s==='No Order'?'v':'b';
  let label=s;
  if(s==='ReleasedForApproval')label=(row&&row.hodName)?('Awaiting '+row.hodName+' (HOD)'):'Released for Approval';
  else if(s==='PendingHRApproval')label='Pending HR Final Approval';
  return '<span class="pill '+cls+'">'+esc(label)+'</span>';
}
// Two-stage decide eligibility, mirroring the backend's PUT /:id/status
// logic exactly: while ReleasedForApproval, only the actual HOD (or an
// Administrator/Sub Admin) can act — that's the RECOMMENDATION step. Once
// PendingHRApproval, it's the FINAL call and any HR-access user (or admin)
// can make it. No HOD assigned at all keeps the original single-stage rule.
export function lvCanDecide(r,hasHr){
  const admin=isAdmin()||SESSION.role==='Sub Admin';
  if(r.status==='ReleasedForApproval'){
    if(admin)return true;
    if(r.hodId)return SESSION.uid===r.hodId;
    return hasHr&&!r.requiresAdminApproval;
  }
  if(r.status==='PendingHRApproval')return admin||hasHr;
  return false;
}
export function lvDecideHint(r,hasHr){
  if(r.status==='ReleasedForApproval')return '<span class="hint">'+(r.hodName?esc(r.hodName)+' (HOD) only':'Admin/Sub Admin only')+'</span>';
  if(r.status==='PendingHRApproval')return '<span class="hint">HR/Admin only</span>';
  return '—';
}
// Shows BOTH stages when present: the HOD's recommendation (not final) and,
// once HR/Admin has acted, the actual final decision — so nothing about
// "who said what" gets lost once a request has passed through both steps.
export function lvDecisionInfo(r){
  let out='';
  if(r.hodDecidedByName){
    out+='<div><span class="hint">HOD (' +esc(r.hodDecidedByName)+'):</span> '+esc(r.hodStatus)+(r.hodRemarks?' — "'+esc(r.hodRemarks)+'"':'')+'</div>';
  }else if(r.hodName&&r.status==='ReleasedForApproval'){
    out+='<span class="hint">Awaiting '+esc(r.hodName)+' (HOD)</span>';
  }
  if(r.decidedByName){
    out+='<div'+(out?' style="margin-top:3px"':'')+'><b>'+esc(r.decidedByName)+'</b> (final): '+esc(r.status)+(r.decisionRemarks?' — "'+esc(r.decisionRemarks)+'"':'')+'</div>';
  }
  return out||'—';
}
export function lvFillForm(row){
  set_LV_EDIT(row);
  const set=(id,v)=>{const el=document.getElementById(id);if(el)el.value=v==null?'':v;};
  document.getElementById('lv-form-title').firstChild.textContent=row?('Leave Request — '+row.docNo):'New Leave Request';
  document.getElementById('lv-err').style.display='none';
  set('lv-docno',row?row.docNo:'Assigned on save');
  set('lv-status',row?row.status:'InProcess');
  set('lv-reqtype',row?row.leaveRequestType:'Full Day');
  set('lv-type',row?row.leaveType:LV_TYPES[0]);
  set('lv-from',row?String(row.fromDate).slice(0,10):'');
  set('lv-to',row?String(row.toDate).slice(0,10):'');
  set('lv-reqdate',row?String(row.requestDate).slice(0,10):today());
  set('lv-purpose',row?row.purpose:'');
  set('lv-remarks',row?row.remarks:'');
  if(document.getElementById('lv-emp')){
    const newEmpId=row?row.employeeId:(SESSION?SESSION.uid:'');
    const emp=coll('employees').find(e=>String(e.isoId)===String(newEmpId));
    selxIdPick('lv-emp',newEmpId,emp?emp.empno+' — '+emp.name:'');
  }
  lvFbHint();
  const locked=row&&row.status!=='InProcess';
  ['lv-reqtype','lv-type','lv-from','lv-to','lv-reqdate','lv-purpose','lv-remarks','lv-emp'].forEach(id=>{const el=document.getElementById(id);if(el)el.disabled=locked;});
  // lv-emp's real control is the selx widget's button, not the hidden input
  // above (which .disabled alone does nothing to) — lock that too.
  const empBtn=document.querySelector('#selx-lv-emp .selx-btn');
  if(empBtn){empBtn.style.pointerEvents=locked?'none':'';empBtn.style.opacity=locked?'0.6':'';}
  const releaseBtn=document.getElementById('lv-release-btn');if(releaseBtn)releaseBtn.disabled=!(row&&row.status==='InProcess');
  const cancelBtn=document.getElementById('lv-cancel-btn');if(cancelBtn)cancelBtn.disabled=!(row&&(row.status==='InProcess'||row.status==='ReleasedForApproval'||row.status==='PendingHRApproval'));
  const infoEl=document.getElementById('lv-decision-info');
  if(infoEl){
    let html='';
    if(row&&row.hodDecidedByName){
      html+='HOD ('+esc(row.hodDecidedByName)+') recommended: <b>'+esc(row.hodStatus)+'</b>'+(row.hodRemarks?' — "'+esc(row.hodRemarks)+'"':'');
    }
    if(row&&row.decidedByName){
      html+=(html?'<br>':'')+'Final decision by <b>'+esc(row.decidedByName)+'</b>: <b>'+esc(row.status)+'</b>'+(row.decisionRemarks?' — "'+esc(row.decisionRemarks)+'"':'');
    }else if(row&&row.status==='PendingHRApproval'){
      html+=(html?'<br>':'')+'<i>Awaiting HR/Admin\'s final decision.</i>';
    }
    if(html){infoEl.style.display='block';infoEl.innerHTML=html;}else infoEl.style.display='none';
  }
}
export function lvNewForm(){lvFillForm(null);}
// Returns the saved row on success, or null (and shows the error inline) on
// failure — lvSubmit() below chains straight into lvChangeStatus() off this.
export async function lvSaveInternal(){
  const err=document.getElementById('lv-err');err.style.display='none';
  const v=id=>{const el=document.getElementById(id);return el?el.value:'';};
  const fromDate=v('lv-from'),toDate=v('lv-to');
  if(!fromDate||!toDate){err.textContent='From Date and To Date are required.';err.style.display='block';return null;}
  const body={
    leaveRequestType:v('lv-reqtype'),leaveType:v('lv-type'),fromDate,toDate,requestDate:v('lv-reqdate')||today(),
    purpose:v('lv-purpose'),remarks:v('lv-remarks'),
  };
  const empEl=document.getElementById('lv-emp');if(empEl)body.employeeId=empEl.value;
  try{
    const row=LV_EDIT
     ?await api('/api/leave/'+LV_EDIT.id,{method:'PUT',body:JSON.stringify(body)})
     :await api('/api/leave',{method:'POST',body:JSON.stringify(body)});
    lvFillForm(row);
    await lvLoadMine();
    if(canSee('Human Resources'))await lvPollPending();
    return row;
  }catch(e){err.textContent=e.message;err.style.display='block';return null;}
}
export async function lvSave(){await lvSaveInternal();}
/* Field Break leave draws on breaks earned by working Sundays / holidays on
   a field job (per July–June year). Shown as soon as that type is picked so
   nobody files one the balance can't cover — the server enforces it either way. */
export async function lvFbHint(){
  const box=document.getElementById('lv-fb-hint');if(!box)return;
  const type=(document.getElementById('lv-type')||{}).value;
  // Work From Home swaps the From/To Date range for a single WFH date (the
  // From Date field, relabelled) + a checkout time, and never saves a leave
  // request at all — lvSubmit() branches to lvSubmitWfh() instead, which
  // posts straight to Overtime's backdated-entry endpoint.
  const fromField=document.getElementById('lv-from-field'),fromLabel=document.getElementById('lv-from-label'),
    toField=document.getElementById('lv-to-field'),wfhField=document.getElementById('lv-wfh-time-field'),
    submitBtn=document.getElementById('lv-submit-btn');
  if(type==='Work From Home'){
    if(toField)toField.style.display='none';
    if(wfhField)wfhField.style.display='';
    if(fromLabel)fromLabel.textContent='Work From Home Date';
    if(submitBtn)submitBtn.textContent='Log as Overtime (Work From Home)';
    box.style.display='block';
    box.innerHTML='<b>Note:</b> this will NOT create a Leave Request. It logs straight into the Overtime tab as a Work From Home entry for the selected employee — exactly as if they had logged it themselves.';
    return;
  }
  if(toField)toField.style.display='';
  if(wfhField)wfhField.style.display='none';
  if(fromLabel)fromLabel.textContent='From Date';
  if(submitBtn)submitBtn.textContent='Save for Approval';
  if(type!=='Field Break'){box.style.display='none';return;}
  const empEl=document.getElementById('lv-emp');
  const empId=empEl&&empEl.value?empEl.value:(SESSION?SESSION.uid:null);
  if(!empId){box.style.display='none';return;}
  const from=(document.getElementById('lv-from')||{}).value;
  box.style.display='block';box.textContent='Checking Field Break balance…';
  try{
    const b=await api('/api/attendance/field-breaks/'+encodeURIComponent(empId)+(from?'?date='+encodeURIComponent(from):''));
    if((document.getElementById('lv-type')||{}).value!=='Field Break')return; // user changed the type while this loaded
    box.innerHTML='<b>Field Break balance — '+esc(b.fy)+' (July–June):</b> '+b.remaining+' day(s) available · earned '+b.earned+' · already used '+b.availed+
      (b.overdrawn?' · <span style="color:#b42318">'+b.overdrawn+' over-used (field days were corrected later)</span>':'')+
      '<div class="hint" style="margin-top:2px">A Field Break is earned for each Sunday or holiday worked on a field job.</div>';
  }catch(e){box.textContent='Could not load the Field Break balance — '+e.message;}
}
// The primary action: save (create or update the draft) AND immediately
// release it for approval, in one click — the two-step Save-then-Release
// flow was confusing enough in practice that requests were getting left
// stuck at InProcess, never reaching HR at all.
export async function lvSubmit(){
  if((document.getElementById('lv-type')||{}).value==='Work From Home'){await lvSubmitWfh();return;}
  const row=await lvSaveInternal();
  if(row)await lvChangeStatus(row.id,'ReleasedForApproval');
}
// Work From Home never touches /api/leave — it posts straight to Overtime's
// HR-only backdated-entry endpoint, under the chosen employee's own id, so
// it shows up in their Overtime tab exactly like something they logged
// themselves (and counts toward Attendance/Payroll the same way too).
export async function lvSubmitWfh(){
  const err=document.getElementById('lv-err');err.style.display='none';
  const v=id=>{const el=document.getElementById(id);return el?el.value:'';};
  const empEl=document.getElementById('lv-emp');
  const employeeId=empEl?empEl.value:(SESSION?SESSION.uid:'');
  if(!employeeId){err.textContent='Pick an employee.';err.style.display='block';return;}
  const workDate=v('lv-from');
  if(!workDate){err.textContent='Pick the Work From Home date.';err.style.display='block';return;}
  const timeVal=v('lv-wfh-time');
  if(!timeVal){err.textContent='Enter the checkout time.';err.style.display='block';return;}
  try{
    await api('/api/late-sittings/backdated',{method:'POST',body:JSON.stringify({employeeId,workDate,outTime:workDate+'T'+timeVal+':00'})});
    toast('Logged as a Work From Home overtime entry — it will not appear in Leave Requests.','ok');
    lvNewForm();
  }catch(e){err.textContent=e.message;err.style.display='block';}
}
export async function lvRelease(){await lvChangeStatus(LV_EDIT&&LV_EDIT.id,'ReleasedForApproval');}
export async function lvCancelReq(){if(LV_EDIT&&confirm('Cancel this leave request?'))await lvChangeStatus(LV_EDIT.id,'Cancelled');}
export async function lvChangeStatus(id,status){
  if(!id)return;
  const err=document.getElementById('lv-err');err.style.display='none';
  try{
    const row=await api('/api/leave/'+id+'/status',{method:'PUT',body:JSON.stringify({status})});
    if(LV_EDIT&&LV_EDIT.id===id)lvFillForm(row);
    await lvLoadMine();
    if(canSee('Human Resources'))await lvPollPending();
  }catch(e){err.textContent=e.message;err.style.display='block';}
}
export async function lvLoadMine(){
  const body=document.getElementById('lv-mine-body');if(!body)return;
  try{
    set_LV_MINE(await api('/api/leave/mine'));
    body.innerHTML=LV_MINE.length
     ?'<table><thead><tr><th>Doc No.</th><th>Type of Leave</th><th>Request Type</th><th>From</th><th>To</th><th>Status</th><th></th></tr></thead><tbody>'+
       LV_MINE.map(r=>{
         const cancellable=r.status==='InProcess'||r.status==='ReleasedForApproval'||r.status==='PendingHRApproval';
         const decidedHint=(r.hodDecidedByName?'<div class="hint">HOD ('+esc(r.hodDecidedByName)+'): '+esc(r.hodStatus)+'</div>':'')+(r.decidedByName?'<div class="hint">Final by '+esc(r.decidedByName)+'</div>':'');
         return '<tr class="rowlink" onclick="lvOpen('+r.id+')"><td><b>'+esc(r.docNo)+'</b></td><td>'+esc(r.leaveType)+'</td><td>'+esc(r.leaveRequestType)+'</td><td>'+String(r.fromDate).slice(0,10)+'</td><td>'+String(r.toDate).slice(0,10)+'</td><td>'+lvStatusPill(r.status,r)+(r.requiresAdminApproval?' <span class="pill v" title="Escalated — only an Administrator/Sub Admin can decide this">Admin</span>':'')+decidedHint+'</td>'+
          '<td class="no-print">'+(cancellable?'<button class="del" title="Cancel this request" onclick="event.stopPropagation();lvCancelRow('+r.id+')">✕</button>':'')+'</td></tr>';
       }).join('')+
      '</tbody></table>'
     :'<div class="empty">No leave requests yet.</div>';
  }catch(e){body.innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';}
}
export async function lvCancelRow(id){
  if(!confirm('Cancel this leave request?'))return;
  await lvChangeStatus(id,'Cancelled'); // already reloads the list
}
export async function lvOpen(id){
  const row=LV_MINE.find(r=>r.id===id)||LV_QUEUE.find(r=>r.id===id);
  if(row){lvFillForm(row);window.scrollTo(0,0);return;}
  // Not the viewer's own and not already in a fetched queue (e.g. opened
  // straight from the topbar Leave Inbox for someone else's request) —
  // fetch it directly instead of silently doing nothing.
  try{lvFillForm(await api('/api/leave/'+id));}catch(e){alert(e.message);}
  window.scrollTo(0,0);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup(){
  setInterval(otTickClock,1000); // harmless no-op while the Overtime page isn't open — both elements are then just absent
}
