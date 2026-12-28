import { esc, fmt } from '../core/storage.js';
import { coll } from '../crm/services.js';
import { renderModule } from '../core/moduleScreen.js';

/* ---- quotation line grid ---- */
export let QL=[{}];
export function qlTotals(rec){
  const vat=+(document.getElementById('f-vat')?document.getElementById('f-vat').value:(rec&&rec.vat)||0)||0;
  let sub=0;QL.forEach(l=>{sub+=qlLineTotal(l);});
  const vamt=sub*vat/100;return {sub,vat,vamt,grand:sub+vamt};
}
export function qlLineTotal(l){const q=+l.qty||0,p=+l.price||0,d=+l.disc||0;return q*p*(1-d/100);}
export function qlGrid(rec){
  const svc=coll('services');
  const itemOpts=svc.map(x=>'<option value="'+esc(x.name)+'">'+esc((x.code?x.code+' · ':'')+(x.cat||'Service')+(x.price?' — '+x.price+' '+(x.cur||'')+'/'+(x.unit||''):''))+'</option>').join('')+
    coll('items').map(x=>'<option value="'+esc(x.name)+'">'+esc((x.code?x.code+' · ':'')+'Inventory item')+'</option>').join('');
  const t=qlTotals(rec);
  const cur=(document.getElementById('f-cur')?document.getElementById('f-cur').value:(rec&&rec.cur)||'AED');
  return '<div style="margin:14px 0 4px;font-weight:700;font-size:13px">Line items <button class="btn ghost small" style="margin-left:8px" onclick="QL.push({});qlRefresh()">+ Add line</button><span style="font-weight:400;color:var(--faint,#98A2B3);font-size:12px;margin-left:10px">Type to search the Service Catalogue &amp; Item Master — rates auto-fill</span></div>'+
  '<div class="tblwrap"><table><thead><tr><th style="width:26px">#</th><th>Item / service description</th><th style="width:70px">Qty</th><th style="width:70px">Unit</th><th style="width:100px">Unit price</th><th style="width:70px">Disc %</th><th style="width:110px" class="num">Line total</th><th style="width:30px"></th></tr></thead><tbody>'+
  QL.map((l,i)=>'<tr><td class="num">'+(i+1)+'</td>'+
   '<td><input list="dl-items" style="width:100%" value="'+esc(l.desc||'')+'" oninput="QL['+i+'].desc=this.value" onchange="qlPickItem('+i+',this.value)"></td>'+
   '<td><input type="number" step="0.01" value="'+esc(l.qty||'')+'" oninput="QL['+i+'].qty=this.value;qlRefreshTotals()"></td>'+
   '<td><input value="'+esc(l.unit||'')+'" oninput="QL['+i+'].unit=this.value" placeholder="ea"></td>'+
   '<td><input type="number" step="0.01" value="'+esc(l.price||'')+'" oninput="QL['+i+'].price=this.value;qlRefreshTotals()"></td>'+
   '<td><input type="number" step="0.01" value="'+esc(l.disc||'')+'" oninput="QL['+i+'].disc=this.value;qlRefreshTotals()"></td>'+
   '<td class="num" id="ql-lt-'+i+'">'+fmt(qlLineTotal(l))+'</td>'+
   '<td><button class="del" onclick="QL.splice('+i+',1);qlRefresh()">✕</button></td></tr>').join('')+
  '</tbody></table></div><datalist id="dl-items">'+itemOpts+'</datalist>'+
  '<div class="kpis" style="margin-top:10px" id="ql-tot">'+qlTotHtml(t,cur)+'</div>';
}
export function qlTotHtml(t,cur){return '<div class="kpi"><span>Subtotal</span><b>'+fmt(t.sub)+' '+esc(cur)+'</b></div><div class="kpi"><span>VAT '+t.vat+'%</span><b>'+fmt(t.vamt)+'</b></div><div class="kpi"><span>Grand total</span><b>'+fmt(t.grand)+' '+esc(cur)+'</b></div>';}
export function qlRefresh(){renderModule._lk=true;const z=document.getElementById('ql-zone');if(z)z.innerHTML=qlGrid(null);}
export function qlRefreshTotals(){
  QL.forEach((l,i)=>{const el=document.getElementById('ql-lt-'+i);if(el)el.textContent=fmt(qlLineTotal(l));});
  const t=qlTotals(null);const cur=document.getElementById('f-cur')?document.getElementById('f-cur').value:'AED';
  const z=document.getElementById('ql-tot');if(z)z.innerHTML=qlTotHtml(t,cur);
}
export function qlPickItem(i,name){
  const sv=coll('services').find(x=>x.name===name);
  if(sv){if(sv.unit&&!QL[i].unit)QL[i].unit=sv.unit;if(sv.price&&!QL[i].price)QL[i].price=sv.price;if(sv.code)QL[i].svc=sv.code;
    const curEl=document.getElementById('f-cur');if(sv.cur&&curEl&&!curEl.value)curEl.value=sv.cur;
    qlRefresh();qlRefreshTotals();return;}
  const it=coll('items').find(x=>x.name===name);if(!it)return;
  if(it.unit&&!QL[i].unit)QL[i].unit=it.unit;if(it.cost&&!QL[i].price)QL[i].price=it.cost;qlRefresh();qlRefreshTotals();}

/* Other files change these through here: an import is read-only. */
export function set_QL(v){ return QL=v; }

/* Runs once the page is on screen (see src/legacy.js). */
export function setup(){
  document.addEventListener('input',e=>{if(e.target&&(e.target.id==='f-vat'||e.target.id==='f-cur'))qlRefreshTotals();});
}
