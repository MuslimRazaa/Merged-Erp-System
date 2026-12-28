import { esc } from '../core/storage.js';
import { APPROVALS, APPR_INPROC, apprLabel, apprOf, apprPill } from '../core/approval.js';
import { route } from '../core/navigation.js';
import { pbRun } from '../core/auth.js';
import { coll } from '../crm/services.js';
import { recPull } from '../core/records.js';
import { selx } from '../core/searchSelect.js';
import { imActs, imIc } from '../core/recordEditor.js';
import { woPdfNow } from './workOrderPdf.js';
import { expBtns } from '../core/export.js';
import { render } from '../core/router.js';

/* ================================================================
   ROUTER
   ================================================================ */
/* ============ view work orders =================================
   Read-only screen over the Work Orders module: search by work
   order no. / record no. / customer, narrow by work-order date
   range and status, open a record for editing, or print any of
   them (or every match) as the company work-order form.
   ============================================================== */
export let WOV={q:'',from:'',to:'',status:''};
export function woViewRows(){
  const q=(WOV.q||'').trim().toLowerCase();
  return coll('workorders').filter(r=>{
    if(WOV.status&&apprLabel(apprOf(r))!==WOV.status)return false;
    if(WOV.from&&(!r.date||r.date<WOV.from))return false;
    if(WOV.to&&(!r.date||r.date>WOV.to))return false;
    if(!q)return true;
    return [r.recno,r.no,r.client,r.loc,r.subloc,r.contract,r.attntype,apprLabel(apprOf(r))]
      .some(v=>String(v==null?'':v).toLowerCase().includes(q));
  }).sort((a,b)=>(+b.recno||0)-(+a.recno||0));
}
export function woViewTable(){
  const rows=woViewRows();
  if(!rows.length)return '<div class="empty">No work order matches this search.</div>';
  return '<table><thead><tr><th>Record No.</th><th>Work Order #</th><th>Work Order Date</th><th>Bill To Customer</th><th>Location</th><th>From</th><th>To</th><th class="num">Lines</th><th>Approval</th><th class="no-print im-acts">Actions</th></tr></thead><tbody>'+
   rows.map(r=>'<tr class="rowlink" onclick="imView(\'workorders\',\''+r.id+'\')">'+
    '<td>'+esc(r.recno||'')+'</td>'+
    '<td><b>'+esc(r.no||'')+'</b></td>'+
    '<td class="im-nw">'+esc(r.date||'')+'</td>'+
    '<td>'+esc(r.client||'')+'</td>'+
    '<td>'+esc([r.loc,r.subloc].filter(Boolean).join(' / '))+'</td>'+
    '<td class="im-nw">'+esc(r.from||'')+'</td>'+
    '<td class="im-nw">'+esc(r.to||'')+'</td>'+
    '<td class="num">'+((r.wlines||[]).length)+'</td>'+
    '<td>'+apprPill(apprOf(r))+'</td>'+
    imActs('workorders',r.id,imIc('pdf','Download PDF','woPdf(\''+r.id+'\')'))+
   '</tr>').join('')+'</tbody></table>';
}
export function woViewSet(k,v){
  WOV[k]=v;
  const z=document.getElementById('wov-table');if(z)z.innerHTML=woViewTable();
  const c=document.getElementById('wov-count');if(c)c.textContent=woViewRows().length;
}
export function woViewClear(){WOV={q:'',from:'',to:'',status:''};render();}
export function woViewPdfAll(){
  const rows=woViewRows();
  if(!rows.length){alert('Nothing to download — no work order matches this search.');return;}
  if(rows.length>15&&!confirm(rows.length+' work orders will download as '+rows.length+' separate PDF files. Continue?'))return;
  pbRun('Preparing '+rows.length+' PDF'+(rows.length>1?'s':'')+'…',async()=>{for(const r of rows){woPdfNow(r.id);await new Promise(n=>setTimeout(n,350));}}); // staggered — browsers drop simultaneous downloads
}
export function renderWoView(){
  // recEnsure only re-renders the module screen, and this page has a route of
  // its own, so ask for the refresh here and redraw when something arrives
  recPull('workorders').then(c=>{if(c&&route==='insp_wo_view')render();});
  const all=coll('workorders'),rows=woViewRows();
  const statuses=APPROVALS.map(apprLabel);
  document.getElementById('content').innerHTML=
  '<div class="kpis">'+
   [{l:'Work orders',n:all.length},
    {l:'In process',n:all.filter(r=>apprOf(r)===APPR_INPROC).length},
    {l:'Showing',n:rows.length},
    {l:'Lines (shown)',n:rows.reduce((s,r)=>s+((r.wlines||[]).length),0)}
   ].map(x=>'<div class="kpi"><span>'+x.l+'</span><b>'+x.n+'</b></div>').join('')+'</div>'+
  '<div class="card no-print"><div class="card-h">Search work orders</div><div class="card-b">'+
   '<div class="fgrid" style="grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">'+
    '<div class="field"><label>Work order # / record no. / customer</label><input type="search" value="'+esc(WOV.q)+'" placeholder="8921" oninput="woViewSet(\'q\',this.value)"></div>'+
    '<div class="field"><label>Work order date from</label><input type="date" value="'+esc(WOV.from)+'" onchange="woViewSet(\'from\',this.value)"></div>'+
    '<div class="field"><label>Work order date to</label><input type="date" value="'+esc(WOV.to)+'" onchange="woViewSet(\'to\',this.value)"></div>'+
    '<div class="field"><label>Approval</label>'+
      selx('wov-status',WOV.status,statuses,v=>{woViewSet('status',v);},'All')+'</div>'+
   '</div>'+
   '<div class="actions"><button class="btn ghost" onclick="woViewClear()">Clear filters</button><span class="sp"></span>'+
    '<button class="btn ghost" onclick="woViewPdfAll()">↓ PDF of every match</button></div>'+
  '</div></div>'+
  '<div class="card"><div class="card-h">Work orders <span class="pill b" id="wov-count">'+rows.length+'</span><span class="sp"></span>'+
   expBtns('wov-table','work-orders')+'</div>'+
   '<div class="card-b tblwrap" id="wov-table">'+woViewTable()+'</div></div>';
}
