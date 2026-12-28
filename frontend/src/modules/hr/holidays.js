import { esc, today } from '../core/storage.js';
import { api } from '../core/auth.js';
import { canSee } from '../core/masterData.js';
import { set_RPT_SUMMARY_KEY } from './attendanceReport.js';

/* Manual attendance entry & bulk CSV import have been retired — see
   renderHolidays() below and GET /api/attendance/summary's dayType logic,
   which now handle Sundays/holidays/company-off days automatically instead
   of HR hand-filling attendance rows to cover them. */
/* ================================================================
   HOLIDAYS & WEEKLY OFF — HR declares non-working dates once; the
   attendance report (dayType from GET /api/attendance/summary) applies
   them to every employee automatically, alongside the built-in Sunday and
   Saturday-rotation rules below. See backend/routes/holidays.js.
   ================================================================ */
export const HOL_TYPES=[{v:'Gazetted',l:'Gazetted Holiday'},{v:'Islamic',l:'Islamic Holiday (moon-sighting)'},{v:'CompanyOff',l:'Company Off (ad-hoc)'}];
export let HOL_LIST=[];
export async function renderHolidays(){
  const hasHr=canSee('Human Resources');
  const c=document.getElementById('content');
  c.innerHTML=
   (hasHr?(
   '<div class="card"><div class="card-h">Add a Holiday / Company Off Day</div><div class="card-b">'+
    '<div class="fgrid">'+
     '<div class="field"><label>Date</label><input type="date" id="hol-date" value="'+today()+'"></div>'+
     '<div class="field"><label>Type</label><select id="hol-type">'+HOL_TYPES.map(t=>'<option value="'+t.v+'">'+esc(t.l)+'</option>').join('')+'</select></div>'+
     '<div class="field full"><label>Name / Reason</label><input type="text" id="hol-name" placeholder="e.g. Eid-ul-Fitr, Independence Day, Fumigation, Heavy rain"></div>'+
     '<div class="field" style="align-self:end"><button class="btn" onclick="holAdd()">+ Add</button></div>'+
    '</div>'+
    '<div class="lerr" id="hol-err" style="display:none"></div>'+
    '<div class="hint" style="margin-top:6px"><b>Gazetted</b> = known-in-advance public holiday. <b>Islamic</b> = moon-sighting dependent (Eid, Muharram) — add it whenever the date is confirmed, even last-minute; treated exactly like a Gazetted holiday. <b>Company Off</b> = one-off closure for any reason (weather, fumigation, emergency). Every one of these: no deduction, no attendance punch needed, applies to all employees automatically.</div>'+
   '</div></div>'
   ):'')+
   '<div class="card"><div class="card-h">Holidays<span class="hint" style="font-weight:400" id="hol-count"></span></div><div class="card-b"><div class="tblwrap" id="hol-list"><div class="empty">Loading…</div></div></div></div>'+
   '<div class="card"><div class="card-h">Weekly Off Policy<span class="hint" style="font-weight:400"> — how Sundays &amp; Saturdays are handled automatically</span></div><div class="card-b">'+
    '<ul style="margin:0;padding-left:18px;font-size:12.5px;line-height:1.9">'+
     '<li><b>Sundays</b> are always Weekly Off — no deduction, no need to punch.</li>'+
     '<li><b>Saturdays are rotational</b>, calculated automatically at month end: <b>Permanent</b> employees must attend 2 Saturdays a month — whichever 2 they actually attend; the rest of that month\'s Saturdays are Weekly Off, no deduction. <b>Probation / Contractual / Part-time</b> employees have no free Saturday — every Saturday is a normal working day for them.</li>'+
     '<li>On any working day (including a mandatory Saturday), an <b>Approved leave</b> is fully paid — no deduction. A <b>Leave Without Pay</b> decision is deducted.</li>'+
     '<li>Employment Type (Permanent/Probation/Contractual/Part-time) is set on each employee\'s Employment tab and drives the Saturday rule above.</li>'+
    '</ul>'+
   '</div></div>';
  await holRefresh();
}
export async function holRefresh(){
  try{
    HOL_LIST=await api('/api/holidays');
    HOL_LIST.sort((a,b)=>String(a.date).localeCompare(String(b.date)));
    const typeLabel=v=>(HOL_TYPES.find(t=>t.v===v)||{}).l||v;
    document.getElementById('hol-count').textContent=' — '+HOL_LIST.length+' on file';
    const hasHr=canSee('Human Resources');
    document.getElementById('hol-list').innerHTML=HOL_LIST.length
     ?'<table><thead><tr><th>Date</th><th>Type</th><th>Name / Reason</th>'+(hasHr?'<th class="no-print"></th>':'')+'</tr></thead><tbody>'+
       HOL_LIST.map(h=>'<tr><td>'+esc(String(h.date).slice(0,10))+'</td><td>'+esc(typeLabel(h.type))+'</td><td>'+esc(h.name)+'</td>'+
        (hasHr?'<td class="no-print"><button class="btn ghost small" onclick="holDelete('+h.id+')">Delete</button></td>':'')+'</tr>').join('')+
      '</tbody></table>'
     :'<div class="empty">No holidays added yet.</div>';
  }catch(e){
    document.getElementById('hol-list').innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';
  }
}
export async function holAdd(){
  const err=document.getElementById('hol-err');err.style.display='none';
  const date=document.getElementById('hol-date').value,type=document.getElementById('hol-type').value,name=document.getElementById('hol-name').value.trim();
  if(!date||!name){err.textContent='Date and Name/Reason are required.';err.style.display='block';return;}
  try{
    await api('/api/holidays',{method:'POST',body:JSON.stringify({date,type,name})});
    document.getElementById('hol-name').value='';
    set_RPT_SUMMARY_KEY(null); // force the attendance report to pick this up next time it's generated
    await holRefresh();
  }catch(e){err.textContent=e.message;err.style.display='block';}
}
export async function holDelete(id){
  if(!confirm('Remove this holiday?'))return;
  try{
    await api('/api/holidays/'+id,{method:'DELETE'});
    set_RPT_SUMMARY_KEY(null);
    await holRefresh();
  }catch(e){alert(e.message);}
}
