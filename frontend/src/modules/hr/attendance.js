import { esc, openModal, toast, today } from '../core/storage.js';
import { api } from '../core/auth.js';
import { attDayTag, rptDayTypeLabel } from './attendanceReport.js';

/* ---------- Live Attendance (ZKTeco K70, via backend/routes/attendance.js) ---------- */
export let ATT_ROWS=[];
export function attInitials(name){return String(name||'?').trim().split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase();}
export function attAvatar(r,nameField){
  const unmapped=r.unmapped;
  const name=r[nameField]||'Unmapped';
  const bg=unmapped?'var(--rose-t)':'var(--brand-t)',fg=unmapped?'var(--rose)':'var(--brand)';
  return '<span class="att-av" style="background:'+bg+';color:'+fg+'">'+esc(attInitials(name))+'</span>';
}
export function attEmpCell(r,nameField,codeField){
  const name=r[nameField]||'Unmapped';
  const badge=r.unmapped?' <span class="pill r" title="No employee record matches this device ID yet — shown anyway so nothing is hidden.">Unmapped</span>':'';
  return '<div class="att-who">'+attAvatar(r,nameField)+'<span><b>'+esc(name)+'</b><span class="hint" style="display:block">'+esc(r[codeField])+'</span></span></div>'+badge;
}
export async function renderLiveAttendance(){
  const from=window.__attFrom||today(),to=window.__attTo||today(),q=window.__attQ||'',view=window.__attView||'raw';
  const sameDay=from===to;
  const c=document.getElementById('content');
  c.innerHTML='<div class="card"><div class="card-h">Live Attendance <span class="hint" style="font-weight:400">— real-time from the ZKTeco attendance machine</span></div><div class="card-b">'+
   '<div class="fgrid" style="margin-bottom:16px">'+
   '<div class="field"><label>From</label><input type="date" id="att-from" value="'+from+'"></div>'+
   '<div class="field"><label>To</label><input type="date" id="att-to" value="'+to+'"></div>'+
   '<div class="field" style="flex:1;min-width:180px"><label>Search employee (ID or name)</label><input id="att-q" value="'+esc(q)+'" placeholder="e.g. 1878 or Ahmed" onkeydown="if(event.key===\'Enter\')attApply()"></div>'+
   '<div class="field" style="align-self:end"><button class="btn" onclick="attApply()">⌕ Search</button></div>'+
   '<div class="field" style="align-self:end"><button class="btn ghost" onclick="attExportCsv()">⬇ Export to Excel</button></div>'+
   '<div class="field" style="align-self:end"><button class="btn ghost" onclick="attRelink()" title="A new employee\'s old machine punches, made before their ERP record existed, sit unmapped forever unless re-checked. Run this after adding someone whose thumb was already enrolled on the machine.">⟳ Re-match unmapped punches</button></div>'+
   '</div>'+
   '<div class="att-tabs">'+
   '<button class="att-tab'+(view==='raw'?' on':'')+'" onclick="attSetView(\'raw\')">Latest punches</button>'+
   '<button class="att-tab'+(view==='summary'?' on':'')+'" onclick="attSetView(\'summary\')">Daily summary</button>'+
   '</div>'+
   '<div id="att-kpis"></div>'+
   '<div id="att-body">'+
   (view==='raw'
     ?'<div class="att-feed"><div class="empty">Loading…</div></div>'
     :'<div class="tblwrap"><div class="empty">Loading…</div></div>')+
   '</div></div></div>';
  try{
    let url='/api/attendance/'+(view==='raw'?'logs':'summary')+'?from='+from+'&to='+to;
    if(q)url+='&q='+encodeURIComponent(q);
    const rows=await api(url);
    ATT_ROWS=rows;

    if(view==='raw'){
      const checkins=rows.filter(r=>r.type==='Check-in').length;
      const checkouts=rows.filter(r=>r.type==='Check-out').length;
      const unmapped=rows.filter(r=>r.unmapped).length;
      document.getElementById('att-kpis').innerHTML='<div class="kpis" style="margin-bottom:16px">'+
       '<div class="kpi"><span>Total punches</span><b>'+rows.length+'</b></div>'+
       '<div class="kpi"><span>Check-ins</span><b>'+checkins+'</b></div>'+
       '<div class="kpi"><span>Check-outs</span><b>'+checkouts+'</b></div>'+
       '<div class="kpi"><span>Unmapped</span><b'+(unmapped?' class="warn"':'')+'>'+unmapped+'</b></div>'+
       '</div>';
      const feed=rows.map(r=>{
        const d=new Date(r.time);
        const when=sameDay?d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):d.toLocaleString([],{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
        return '<div class="att-row">'+attEmpCell(r,'employeeName','employeeCode')+
         '<span class="att-time">'+when+'</span>'+
         '<span class="pill '+(r.type==='Check-in'?'g':r.type==='Check-out'?'v':'a')+'">'+esc(r.type)+'</span>'+
         '</div>';
      }).join('');
      document.getElementById('att-body').innerHTML='<div class="att-feed">'+(rows.length?feed:'<div class="empty">No punches recorded for this range.</div>')+'</div>';
    }else{
      const late=rows.filter(r=>r.late).length;
      const unmapped=rows.filter(r=>r.unmapped).length;
      document.getElementById('att-kpis').innerHTML='<div class="kpis" style="margin-bottom:16px">'+
       '<div class="kpi"><span>Days · Employees</span><b>'+rows.length+'</b></div>'+
       '<div class="kpi"><span>Late</span><b'+(late?' class="warn"':'')+'>'+late+'</b></div>'+
       '<div class="kpi"><span>Unmapped</span><b'+(unmapped?' class="warn"':'')+'>'+unmapped+'</b></div>'+
       '</div>';

      // Grouped by date — one collapsible header per date, expand to see
      // that day's employees; click an employee row to drill into every
      // punch (attShowDay modal).
      const byDate={};
      rows.forEach(r=>{(byDate[r.date]=byDate[r.date]||[]).push(r);});
      const dates=Object.keys(byDate).sort((a,b)=>b.localeCompare(a));
      if(!window.__attOpenDates)window.__attOpenDates={};
      if(dates.length&&window.__attOpenDates[dates[0]]===undefined)window.__attOpenDates[dates[0]]=true; // most recent date starts open

      const groups=dates.map(date=>{
        const dayRows=byDate[date];
        const dayLate=dayRows.filter(r=>r.late).length;
        const open=!!window.__attOpenDates[date];
        const dow=new Date(date+'T00:00:00').toLocaleDateString([],{weekday:'long',year:'numeric',month:'long',day:'numeric'});
        const table='<table><thead><tr><th>Employee</th><th>Dept / Location</th><th>Check-in</th><th>Check-out</th><th>Hours</th><th>Status</th></tr></thead><tbody>'+
         dayRows.map(r=>{
           const ci=r.checkIn?new Date(r.checkIn):null,co=r.checkOut?new Date(r.checkOut):null;
           const hrs=(ci&&co)?((co-ci)/3600000).toFixed(1)+'h':'';
           const dtLabel=rptDayTypeLabel(r);
           const pillClass=r.dayType==='Absent'?'a':(r.dayType==='LeaveWithoutPay'?'a':(r.dayType==='Field'?'g':'v'));
           return '<tr style="cursor:pointer" title="Click to see every punch this day" data-emp="'+esc(r.employeeCode)+'" data-name="'+esc(r.name||'Unmapped')+'" data-date="'+esc(r.date)+'" onclick="attShowDay(this.dataset.emp,this.dataset.name,this.dataset.date)">'+
            '<td>'+attEmpCell(r,'name','employeeCode')+'</td><td>'+esc(r.department||'')+(r.department&&r.location?' · ':'')+esc(r.location||'')+'</td>'+
            (dtLabel
             ?'<td colspan="3"><span class="pill '+pillClass+'">'+esc(dtLabel)+'</span></td>'
             :'<td>'+(ci?ci.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+(r.checkInMode?' <span class="hint">('+esc(r.checkInMode)+')</span>':''):'—')+'</td><td>'+(co?co.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+attDayTag(r.checkOut,r.date)+(r.checkOutMode?' <span class="hint">('+esc(r.checkOutMode)+')</span>':''):'—')+'</td><td class="num">'+hrs+'</td>')+
            '<td>'+(dtLabel||r.unmapped||!ci?'—':'<span class="pill '+(r.late?'a':'g')+'">'+(r.late?'Late':'On time')+'</span>')+'</td></tr>';
         }).join('')+
         '</tbody></table>';
        return '<div class="att-daygroup">'+
         '<div class="att-day-head" onclick="attToggleDay(\''+date+'\')">'+
          '<span class="att-chev'+(open?' open':'')+'">▸</span>'+
          '<b>'+esc(dow)+'</b>'+
          '<span class="pill b">'+dayRows.length+' employee'+(dayRows.length===1?'':'s')+'</span>'+
          (dayLate?'<span class="pill a">'+dayLate+' late</span>':'')+
         '</div>'+
         '<div class="att-day-body" id="att-day-'+date+'" style="display:'+(open?'block':'none')+'">'+table+'</div>'+
        '</div>';
      }).join('');
      document.getElementById('att-body').innerHTML=rows.length?groups:'<div class="empty">No punches recorded for this range.</div>';
    }
  }catch(e){
    document.getElementById('att-body').innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';
  }
}
export function attSetView(v){window.__attView=v;renderLiveAttendance();}
// Re-checks every unmapped punch already sitting in the log against the
// current employee roster — covers a new employee whose thumb was already
// enrolled on the machine, so their old punches (back to whenever the
// machine first saw them) were ingested as "unmapped" before their ERP
// record existed. Safe to click any time; only ever touches rows still
// unmapped.
export async function attRelink(){
  try{
    const r=await api('/api/attendance/relink',{method:'POST'});
    toast(r.relinked?('Matched '+r.relinked+' old punch(es) to employees — refreshing…'):'Nothing to match — every punch is already linked to an employee.','ok');
    if(r.relinked)renderLiveAttendance();
  }catch(e){toast(e.message,'err');}
}
/* Daily Summary row click -> every punch that employee made that one day, each in its own row. */
export function attToggleDay(date){
  window.__attOpenDates=window.__attOpenDates||{};
  window.__attOpenDates[date]=!window.__attOpenDates[date];
  const body=document.getElementById('att-day-'+date),chev=document.querySelector('[onclick="attToggleDay(\''+date+'\')"] .att-chev');
  if(body)body.style.display=window.__attOpenDates[date]?'block':'none';
  if(chev)chev.classList.toggle('open',window.__attOpenDates[date]);
}
export async function attShowDay(employeeCode,name,date){
  document.getElementById('attmodal-title').textContent=name+' — '+date;
  document.getElementById('attmodal-body').innerHTML='<div class="empty">Loading…</div>';
  openModal('attmodal');
  try{
    // A work day can start the evening before and end the morning after (night shifts, late
    // sittings): read a day either side and keep the punches the server puts on this work day.
    const shift=n=>{const d=new Date(date+'T00:00:00');d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
    const rows=(await api('/api/attendance/logs?from='+shift(-1)+'&to='+shift(1)+'&q='+encodeURIComponent(employeeCode)))
      .filter(r=>(r.workDate||'')===date).sort((a,b)=>new Date(a.time)-new Date(b.time));
    document.getElementById('attmodal-body').innerHTML=rows.length
     ?'<table><thead><tr><th>Time</th><th>Type</th></tr></thead><tbody>'+
       rows.map(r=>'<tr><td>'+new Date(r.time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'})+attDayTag(r.time,date)+'</td>'+
        '<td><span class="pill '+(r.type==='Check-in'?'g':r.type==='Check-out'?'v':'a')+'">'+esc(r.type)+'</span></td></tr>').join('')+
       '</tbody></table>'
     :'<div class="empty">No punches found.</div>';
  }catch(e){
    document.getElementById('attmodal-body').innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';
  }
}
export function attApply(){
  window.__attFrom=document.getElementById('att-from').value||today();
  window.__attTo=document.getElementById('att-to').value||today();
  window.__attQ=document.getElementById('att-q').value.trim();
  renderLiveAttendance();
}
export function attExportCsv(){
  if(!ATT_ROWS.length)return alert('No data to export — search first.');
  const cell=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
  let lines;
  if(window.__attView==='raw'){
    lines=[['Time','Employee ID','Name','Type','Unmapped?'].join(',')];
    ATT_ROWS.forEach(r=>lines.push([new Date(r.time).toLocaleString(),r.employeeCode||'',r.employeeName||'',r.type,r.unmapped?'Yes':''].map(cell).join(',')));
  }else{
    lines=[['Date','Employee ID','Name','Department','Location','Check-in','Check-out','Hours','Status','Unmapped?'].join(',')];
    ATT_ROWS.forEach(r=>{
      const ci=r.checkIn?new Date(r.checkIn):null,co=r.checkOut?new Date(r.checkOut):null;
      const hrs=(ci&&co)?((co-ci)/3600000).toFixed(1):'';
      lines.push([r.date,r.employeeCode,r.name||'',r.department||'',r.location||'',ci?ci.toLocaleTimeString()+(r.checkInMode?' ('+r.checkInMode+')':''):'',co?co.toLocaleTimeString()+attDayTag(r.checkOut,r.date)+(r.checkOutMode?' ('+r.checkOutMode+')':''):'',hrs,r.unmapped?'':(r.late?'Late':'On time'),r.unmapped?'Yes':''].map(cell).join(','));
    });
  }
  const blob=new Blob(['﻿'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='attendance-'+(window.__attView||'summary')+'-'+(window.__attFrom||today())+'_to_'+(window.__attTo||today())+'.csv';
  a.click();
}
