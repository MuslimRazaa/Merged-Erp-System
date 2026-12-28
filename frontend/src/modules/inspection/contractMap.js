import { esc, fmt, lsGet } from '../core/storage.js';
import { APPR_APPROVED, apprOf, woApprCls } from '../core/approval.js';
import { coll } from '../crm/services.js';
import { pillCls } from '../core/recordModals.js';
import { expBtns } from '../core/export.js';

/* ============ contract map — client -> contracts -> work orders ============ */
export function renderInspMap(){
  const custs=coll('customers'),ctrs=coll('contracts'),wos=coll('workorders'),lib=lsGet('ir_library',[]);
  const names=[...new Set(custs.map(c=>c.name).concat(ctrs.map(c=>c.client),wos.map(w=>w.client)).filter(Boolean))];
  let body='';
  names.forEach(nm=>{
    const cc=ctrs.filter(c=>c.client===nm),cw=wos.filter(w=>w.client===nm);
    const rpts=lib.filter(r=>(r.fields&&r.fields.client)===nm).length;
    if(!cc.length&&!cw.length&&!rpts)return;
    const openWo=cw.filter(w=>apprOf(w)!==APPR_APPROVED).length;
    body+='<tr class="grp-row"><td colspan="7" style="background:var(--bg2);font-weight:700">'+esc(nm)+
      ' <span class="pill b">'+cc.length+' contract(s)</span> <span class="pill '+(openWo?'a':'g')+'">'+openWo+' open WO</span> <span class="pill v">'+rpts+' report(s)</span></td></tr>';
    if(!cc.length)body+='<tr><td colspan="7" class="empty">No contract on file — work orders issued without contract mapping.</td></tr>';
    cc.forEach(c=>{
      const ww=cw.filter(w=>w.contract===c.no);
      body+='<tr class="rowlink" title="View this contract" onclick="imView(\'contracts\',\''+c.id+'\')"><td><b>'+esc(c.no||'')+'</b>'+((c.pricelist&&c.pricelist.length)?' <span class="pill v">'+c.pricelist.length+' rates</span>':'')+'</td><td>'+esc(c.ctype||'')+'</td><td>'+esc(c.start||'')+' \u2192 '+esc(c.end||'')+'</td><td class="num">'+(c.value?fmt(+c.value)+' '+esc(c.cur||''):'')+'</td><td><span class="pill '+pillCls(c.status)+'">'+esc(c.status||'')+'</span></td><td class="num">'+ww.length+' WO</td><td>'+
        ww.slice(0,6).map(w=>'<span class="pill '+woApprCls(w)+'" title="'+esc(w.service||'')+'">'+esc(w.no||'')+'</span>').join(' ')+(ww.length>6?' \u2026':'')+'</td></tr>';
    });
    const orphan=cw.filter(w=>!w.contract||!cc.some(c=>c.no===w.contract));
    if(orphan.length)body+='<tr><td colspan="6" style="color:var(--mut)">Work orders without a contract link</td><td>'+orphan.map(w=>'<span class="pill '+woApprCls(w)+'">'+esc(w.no||'')+'</span>').join(' ')+'</td></tr>';
  });
  document.getElementById('content').innerHTML=
  '<div class="kpis">'+
   [{l:'Clients mapped',n:names.filter(nm=>ctrs.some(c=>c.client===nm)||wos.some(w=>w.client===nm)).length},
    {l:'Active contracts',n:ctrs.filter(c=>c.status==='Active').length},
    {l:'Open work orders',n:wos.filter(w=>apprOf(w)!==APPR_APPROVED).length},
    {l:'Contracts expiring 45d',n:ctrs.filter(c=>c.status==='Active'&&c.end&&(new Date(c.end)-Date.now())<45*864e5).length,warn:ctrs.some(c=>c.status==='Active'&&c.end&&(new Date(c.end)-Date.now())<45*864e5)}
   ].map(x=>'<div class="kpi"><span>'+x.l+'</span><b'+(x.warn?' class="warn"':'')+'>'+x.n+'</b></div>').join('')+'</div>'+
  '<div class="card"><div class="card-h">Client \u2192 contract \u2192 work order map<span class="sp"></span>'+expBtns('xt-map','contract-map')+'</div><div class="card-b tblwrap" id="xt-map">'+
  (body?'<table><thead><tr><th>Contract</th><th>Type</th><th>Period</th><th class="num">Value</th><th>Status</th><th class="num">WOs</th><th>Work orders</th></tr></thead><tbody>'+body+'</tbody></table>'
   :'<div class="empty">No contracts or work orders yet. Add clients under CRM, then create contracts and work orders in the Inspection section.</div>')+
  '</div></div>';
}
