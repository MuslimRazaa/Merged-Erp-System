import { closeModal, esc, lsSet, openModal, toast, today } from '../core/storage.js';
import { go, nav, route, set_route } from '../core/navigation.js';
import { api } from '../core/auth.js';
import { showErrEl } from '../hr/payroll.js';
import { CRM_CUSTOMERS, crmLoadCustomers, crmMirrorQuotationsToLocalStorage } from './customers.js';
import { crmOpenQuotationView, crmQtRevBadge } from './quotationRevisions.js';
import { CRM_CURRENCIES, CRM_EQUIPMENT, CRM_ITEMDESCS, CRM_PAYMENT_TERMS, CRM_STANDARDS,
  crmLoadCatalogRef } from './services.js';
import { ACCT_TAXES, acctLoadTaxes } from '../accounting/taxes.js';
import { render } from '../core/router.js';

/* ================= CRM: Quotation (standalone, own full page now — no
   RFQ required; see the module header note in backend/routes/crm.js) ================= */
export let CRM_QT_ITEMS=[],CRM_CFG=null,CRM_QE_EDIT_ID=null;
export function crmMoney(n){n=+n||0;return n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});}
export async function crmLoadConfig(){try{CRM_CFG=await api('/api/crm/config');}catch(e){CRM_CFG={lastClientRef:'',quotationTermsHtml:''};}return CRM_CFG;}
// "FOT-100926-1190" -> "FOT-100926-1191"
export function crmNextClientRef(prev){
  const m=String(prev||'').trim().match(/^(.*?)(\d+)(\D*)$/);
  if(!m)return '';
  return m[1]+String(parseInt(m[2],10)+1).padStart(m[2].length,'0')+m[3];
}
export function crmQtBlankItem(){return{equipmentId:'',standardId:'',itemDescriptionId:'',size:'',unit:'',spec:'',scope:'Scope',qty:'',rate:''};}

// Searchable Customer field for Add/Edit Quotation — same reasoning as the
// Service Catalogue combos below: this list can run into the hundreds, so
// a plain <select> stops being usable. Type to filter, click a row to pick.
export function crmQCustFilter(pfx){
  const q=(document.getElementById(pfx+'-customer-q').value||'').trim().toLowerCase();
  const all=CRM_CUSTOMERS.map(c=>({id:c.id,label:c.name+(c.code?' ('+c.code+')':'')}));
  const matches=(q?all.filter(o=>o.label.toLowerCase().includes(q)):all).slice(0,200);
  const listEl=document.getElementById(pfx+'-customer-list');
  listEl.innerHTML=matches.length
   ?matches.map(o=>'<div class="crm-dd-item" onmousedown="crmQCustPick(\''+pfx+'\','+o.id+',\''+esc(o.label).replace(/'/g,"\\'")+'\')">'+esc(o.label)+'</div>').join('')
   :'<div class="crm-dd-item hint" style="cursor:default">No matches.</div>';
  listEl.style.display='block';
}
export function crmQCustHide(pfx){setTimeout(()=>{const el=document.getElementById(pfx+'-customer-list');if(el)el.style.display='none';},150);}
export function crmQCustPick(pfx,id,label){
  document.getElementById(pfx+'-customer').value=id;
  document.getElementById(pfx+'-customer-q').value=label;
  document.getElementById(pfx+'-customer-list').style.display='none';
}

// Status is deliberately NOT a field on this form any more — it's changed
// from the Quotations list table instead (see crmQtnStatusChange()).
export const CRM_SERVICE_TYPES=['Inspection','Calibration','Services'];
export function crmQuotationFormHtml(pfx,q,isEdit){
  const custLabel=q.customerId?(q.customerName+(q.customerCode?' ('+q.customerCode+')':'')):'';
  return '<div class="card"><div class="card-h">'+(isEdit?'Edit Quotation '+esc(q.quotationNo||''):'Add Quotation')+
   '<span style="margin-left:auto"><button class="btn ghost small" onclick="crmQuotationFormCancel()">‹ Back</button></span></div>'+
   '<div class="card-b">'+
    '<div class="field" style="max-width:420px"><label>Customer *</label>'+
     '<div style="position:relative">'+
      '<input type="text" id="'+pfx+'-customer-q" placeholder="Search customer…" autocomplete="off" style="width:100%" value="'+esc(custLabel)+'" oninput="crmQCustFilter(\''+pfx+'\')" onfocus="crmQCustFilter(\''+pfx+'\')" onblur="crmQCustHide(\''+pfx+'\')">'+
      '<input type="hidden" id="'+pfx+'-customer" value="'+(q.customerId||'')+'">'+
      '<div id="'+pfx+'-customer-list" class="crm-dd-list" style="display:none"></div>'+
     '</div></div>'+
    '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:9px">'+
     '<div class="field"><label>Quotation Date *</label><input id="'+pfx+'-date" type="date" value="'+esc(q.quotationDate||today())+'"></div>'+
     '<div class="field"><label>Service Type <span class="hint">(cover page)</span></label><select id="'+pfx+'-servicetype"><option value="">— choose —</option>'+CRM_SERVICE_TYPES.map(o=>'<option'+((q.serviceType||'')===o?' selected':'')+'>'+o+'</option>').join('')+'</select></div>'+
     '<div class="field"><label>Client Reference No. <span class="hint">(auto)</span></label><input id="'+pfx+'-clientref" placeholder="FOT-100926-1190" value="'+esc(q.clientReferenceNo||'')+'"></div>'+
     '<div class="field"><label>Currency</label><select id="'+pfx+'-currency"></select></div>'+
     '<div class="field"><label>Sales Tax <span class="hint">(Accounting › Taxes)</span></label><select id="'+pfx+'-taxkey" onchange="crmQtTaxPick(\''+pfx+'\')"></select><input type="hidden" id="'+pfx+'-srb" value="'+esc(q.srbPercent!=null?q.srbPercent:15)+'"><div class="hint" id="'+pfx+'-taxhint" style="display:none"></div></div>'+
     '<div class="field"><label>Payment Terms <span class="hint">(sets the days in the Terms page)</span></label><select id="'+pfx+'-paymentterms"></select></div>'+
     '<div class="field" style="grid-column:span 2"><label>Attention</label><input id="'+pfx+'-attention" placeholder="e.g. Ms. Kanza Nasim" value="'+esc(q.attentionName||'')+'"></div>'+
    '</div>'+
    '<div class="field" style="margin-top:9px"><label>Subject</label><input id="'+pfx+'-subject" style="width:100%" value="'+esc(q.subject||'')+'"></div>'+
    '<div class="field" style="margin-top:12px"><label>Line Items</label><div id="'+pfx+'-items"></div></div>'+
    '<div id="'+pfx+'-totals" style="text-align:right;font-size:12.5px;margin-top:8px"></div>'+
    '<div class="lerr" id="crmqf-err" style="display:none"></div>'+
    '<div class="actions" style="justify-content:'+(isEdit?'space-between':'flex-end')+'">'+
     (isEdit?'<button class="btn ghost" style="color:#b42318" onclick="crmQuotationFormDelete()">Delete</button>':'')+
     '<span style="display:flex;gap:8px"><button class="btn ghost" onclick="crmQuotationFormCancel()">Cancel</button><button class="btn" onclick="crmQuotationFormSave(\''+pfx+'\')">Save Quotation</button></span>'+
    '</div>'+
   '</div></div>';
}
// Sales Tax dropdown: one option per Accounting > Taxes row ("SRB — 15%").
// The % actually saved lives in the hidden <pfx>-srb input, so a quotation
// saved before a rate change keeps its own % until the tax is re-picked.
export function crmQtTaxFill(pfx,key,pct){
  const sel=document.getElementById(pfx+'-taxkey');if(!sel)return;
  const list=ACCT_TAXES.slice();
  if(key&&!list.some(t=>t.key===key))list.push({key,rate:+pct,missing:true});
  sel.innerHTML=list.map(t=>'<option value="'+esc(t.key)+'">'+esc(t.key)+' — '+t.rate+'%'+(t.missing?' (saved)':'')+'</option>').join('');
  sel.value=key||'';
  document.getElementById(pfx+'-srb').value=pct;
  const cur=ACCT_TAXES.find(t=>t.key===key),hint=document.getElementById(pfx+'-taxhint');
  const differs=!!cur&&+cur.rate!==+pct;
  if(hint){hint.style.display=differs?'':'none';hint.textContent=differs?'Saved at '+pct+'%, current '+key+' rate is '+cur.rate+'%. Pick it again to apply.':'';}
  if(differs){const o=sel.options[sel.selectedIndex];if(o)o.textContent=key+' — '+pct+'% (saved)';}
}
export function crmQtTaxPick(pfx){
  const sel=document.getElementById(pfx+'-taxkey');
  const t=ACCT_TAXES.find(x=>x.key===sel.value);
  if(t)crmQtTaxFill(pfx,t.key,t.rate);
  crmQtRecalcTotals(pfx);
}
export function crmQtTaxKey(pfx){const sel=document.getElementById(pfx+'-taxkey');return (sel&&sel.value)||'SRB';}
export function crmQuotationFormCancel(){
  if(CRM_QE_EDIT)crmOpenQuotationView(CRM_QE_EDIT.id);
  else go('crm_quotations');
}
export function crmOpenQuotationAdd(){set_route('crm_quotation_add');lsSet('ui_route',route);nav();render();window.scrollTo(0,0);}
export async function renderCrmQuotationAdd(){
  const c=document.getElementById('content');
  try{await crmLoadCustomers();}catch(e){}
  try{if(!CRM_EQUIPMENT.length)await crmLoadCatalogRef();}catch(e){}
  await crmLoadConfig();
  try{await acctLoadTaxes();}catch(e){}
  CRM_QE_EDIT=null;
  CRM_QT_ITEMS=[crmQtBlankItem()];
  const defTax=ACCT_TAXES.find(t=>t.key==='SRB')||ACCT_TAXES[0]||{key:'SRB',rate:15};
  const q={clientReferenceNo:crmNextClientRef(CRM_CFG.lastClientRef)||'',quotationDate:today(),srbPercent:defTax.rate,taxKey:defTax.key};
  c.innerHTML=crmQuotationFormHtml('qt',q,false);
  document.getElementById('qt-currency').innerHTML=CRM_CURRENCIES.map(c2=>'<option'+(c2[0]==='PKR'?' selected':'')+'>'+c2[0]+' — '+c2[1]+'</option>').join('');
  document.getElementById('qt-paymentterms').innerHTML='<option value="">— choose —</option>'+CRM_PAYMENT_TERMS.map(t=>'<option>'+esc(t)+'</option>').join('');
  crmQtTaxFill('qt',q.taxKey,q.srbPercent);
  crmRenderQtItems('qt');
}
export function crmOpenQuotationEditPage(id){
  CRM_QE_EDIT_ID=id;set_route('crm_quotation_edit');lsSet('ui_route',route);nav();render();window.scrollTo(0,0);
}
export async function renderCrmQuotationEdit(){
  const c=document.getElementById('content');
  c.innerHTML='<div class="card"><div class="card-b"><div class="empty">Loading…</div></div></div>';
  try{
    try{await crmLoadCustomers();}catch(e){}
    try{if(!CRM_EQUIPMENT.length)await crmLoadCatalogRef();}catch(e){}
    try{await acctLoadTaxes();}catch(e){}
    const q=await api('/api/crm/quotations/'+CRM_QE_EDIT_ID);
    CRM_QE_EDIT=q;
    CRM_QE_ITEMS=q.items.length?q.items.map(it=>({equipmentId:it.equipmentId||'',standardId:it.standardId||'',itemDescriptionId:it.itemDescriptionId||'',size:it.size||'',unit:it.unit||'',spec:it.spec||'',scope:it.scope||'Scope',qty:it.qty==null?'':it.qty,rate:it.rate==null?'':it.rate})):[crmQtBlankItem()];
    c.innerHTML=crmQuotationFormHtml('qe',q,true);
    document.getElementById('qe-currency').innerHTML=CRM_CURRENCIES.map(c2=>'<option'+(c2[0]===(q.currency||'PKR')?' selected':'')+'>'+c2[0]+' — '+c2[1]+'</option>').join('');
    document.getElementById('qe-paymentterms').innerHTML='<option value="">— choose —</option>'+CRM_PAYMENT_TERMS.map(t=>'<option'+(t===(q.paymentTerms||'')?' selected':'')+'>'+esc(t)+'</option>').join('');
    crmQtTaxFill('qe',q.taxKey||'SRB',q.srbPercent);
    crmRenderQtItems('qe');
  }catch(err){
    c.innerHTML='<div class="card"><div class="card-b"><div class="empty">Failed to load: '+esc(err.message)+'</div></div></div>';
  }
}
export async function crmQuotationFormSave(pfx){
  const err=document.getElementById('crmqf-err');err.style.display='none';
  const customerId=+document.getElementById(pfx+'-customer').value||null;
  const quotationDate=document.getElementById(pfx+'-date').value;
  if(!customerId)return showErrEl(err,'Please select a customer.');
  if(!quotationDate)return showErrEl(err,'Quotation Date is required.');
  const body={
    customerId,quotationDate,
    serviceType:document.getElementById(pfx+'-servicetype').value,
    clientReferenceNo:document.getElementById(pfx+'-clientref').value.trim(),
    attentionName:document.getElementById(pfx+'-attention').value.trim(),
    currency:(document.getElementById(pfx+'-currency').value||'').split(' — ')[0],
    srbPercent:document.getElementById(pfx+'-srb').value||'15',
    taxKey:crmQtTaxKey(pfx),
    paymentTerms:document.getElementById(pfx+'-paymentterms').value,
    subject:document.getElementById(pfx+'-subject').value.trim(),
  };
  try{
    if(pfx==='qe'&&CRM_QE_EDIT){
      body.items=crmQtItemsPayload(CRM_QE_ITEMS);
      await api('/api/crm/quotations/'+CRM_QE_EDIT.id,{method:'PUT',body:JSON.stringify(body)});
      toast('Quotation saved.','ok');
      crmOpenQuotationView(CRM_QE_EDIT.id);
    }else{
      body.quotationItems=crmQtItemsPayload(CRM_QT_ITEMS);
      const res=await api('/api/crm/quotations',{method:'POST',body:JSON.stringify(body)});
      toast('Quotation '+res.quotationNo+' created.','ok');
      crmOpenQuotationView(res.id);
    }
  }catch(e){showErrEl(err,e.message);}
}
export async function crmQuotationFormDelete(){
  if(!CRM_QE_EDIT)return;
  if(!confirm('Delete Quotation '+(CRM_QE_EDIT.quotationNo||'')+'? You can restore it from the Recycle Bin.'))return;
  try{
    await api('/api/crm/quotations/'+CRM_QE_EDIT.id,{method:'DELETE'});
    toast('Moved to Recycle Bin.','ok');
    go('crm_quotations');
  }catch(e){toast(e.message,'err');}
}

/* ----- quotation line items (shared by the Add page 'qt' and Edit page 'qe') ----- */
export function crmQtItemsRef(pfx){return pfx==='qe'?CRM_QE_ITEMS:CRM_QT_ITEMS;}
export function crmEqOpt(sel){return '<option value="">—</option>'+CRM_EQUIPMENT.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(e=>'<option value="'+e.id+'"'+(+sel===e.id?' selected':'')+'>'+esc(e.name)+'</option>').join('');}
export function crmStdOpt(equipmentId,sel){return '<option value="">—</option>'+CRM_STANDARDS.filter(s=>s.equipmentId===+equipmentId).map(s=>'<option value="'+s.id+'"'+(+sel===s.id?' selected':'')+'>'+esc(s.name)+'</option>').join('');}
export function crmItemOpt(standardId,sel){return '<option value="">—</option>'+CRM_ITEMDESCS.filter(it=>it.standardId===+standardId).map(it=>'<option value="'+it.id+'"'+(+sel===it.id?' selected':'')+'>'+esc(it.description.slice(0,70))+(it.description.length>70?'…':'')+'</option>').join('');}
export function crmRenderQtItems(pfx){
  const arr=crmQtItemsRef(pfx);
  const wrap=document.getElementById(pfx+'-items');
  wrap.innerHTML='<div class="tblwrap"><table style="width:100%;font-size:12px;min-width:1180px"><thead><tr><th style="width:26px">#</th><th style="min-width:120px">Equipment</th><th style="min-width:110px">Standard</th><th style="min-width:185px">Item Description</th><th style="min-width:140px">Size</th><th style="min-width:90px">Unit</th><th style="min-width:140px">Spec / Remarks</th><th style="min-width:135px">Scope</th><th style="min-width:85px">Qty</th><th style="min-width:120px">Rate</th><th style="min-width:110px;text-align:right">Total</th><th style="width:24px"></th></tr></thead><tbody>'+
   arr.map((it,i)=>{
     const tot=(+it.qty||0)*(+it.rate||0);
     return '<tr>'+
      '<td>'+(i+1)+'</td>'+
      '<td><select style="width:100%" onchange="crmQtItemChange(\''+pfx+'\','+i+',\'equipmentId\',this.value)">'+crmEqOpt(it.equipmentId)+'</select></td>'+
      '<td><select style="width:100%" onchange="crmQtItemChange(\''+pfx+'\','+i+',\'standardId\',this.value)">'+crmStdOpt(it.equipmentId,it.standardId)+'</select></td>'+
      '<td><select style="width:100%" onchange="crmQtItemChange(\''+pfx+'\','+i+',\'itemDescriptionId\',this.value)">'+crmItemOpt(it.standardId,it.itemDescriptionId)+'</select></td>'+
      '<td><input type="text" value="'+esc(it.size)+'" oninput="crmQtItemInput(\''+pfx+'\','+i+',\'size\',this.value)" style="width:100%"></td>'+
      '<td><input type="text" value="'+esc(it.unit)+'" oninput="crmQtItemInput(\''+pfx+'\','+i+',\'unit\',this.value)" style="width:100%"></td>'+
      '<td><input type="text" value="'+esc(it.spec)+'" oninput="crmQtItemInput(\''+pfx+'\','+i+',\'spec\',this.value)" style="width:100%"></td>'+
      '<td><select style="width:100%" onchange="crmQtItemInput(\''+pfx+'\','+i+',\'scope\',this.value)"><option'+(it.scope!=='Out of Scope'?' selected':'')+'>Scope</option><option'+(it.scope==='Out of Scope'?' selected':'')+'>Out of Scope</option></select></td>'+
      '<td><input type="number" step="any" value="'+esc(it.qty)+'" oninput="crmQtItemInput(\''+pfx+'\','+i+',\'qty\',this.value)" style="width:100%"></td>'+
      '<td><input type="number" step="any" value="'+esc(it.rate)+'" oninput="crmQtItemInput(\''+pfx+'\','+i+',\'rate\',this.value)" style="width:100%"></td>'+
      '<td id="'+pfx+'-tot-'+i+'" style="text-align:right">'+crmMoney(tot)+'</td>'+
      '<td><button type="button" class="btn ghost small" onclick="crmQtRemoveItem(\''+pfx+'\','+i+')">✕</button></td></tr>';
   }).join('')+
   '</tbody></table></div><button type="button" class="btn ghost small" style="margin-top:6px" onclick="crmQtAddItem(\''+pfx+'\')">+ Add line</button>';
  crmQtRecalcTotals(pfx);
}
// text/number field edits — update state + live totals WITHOUT re-rendering
// the table (re-render was stealing focus after every keystroke).
export function crmQtItemInput(pfx,i,field,val){
  const arr=crmQtItemsRef(pfx);arr[i][field]=val;
  if(field==='qty'||field==='rate'){
    const cell=document.getElementById(pfx+'-tot-'+i);
    if(cell)cell.textContent=crmMoney((+arr[i].qty||0)*(+arr[i].rate||0));
    crmQtRecalcTotals(pfx);
  }
}
// dropdown edits — cascade needs a re-render
export function crmQtItemChange(pfx,i,field,val){
  const arr=crmQtItemsRef(pfx);arr[i][field]=val;
  if(field==='equipmentId'){arr[i].standardId='';arr[i].itemDescriptionId='';}
  if(field==='standardId'){arr[i].itemDescriptionId='';}
  crmRenderQtItems(pfx);
}
export function crmQtAddItem(pfx){crmQtItemsRef(pfx).push(crmQtBlankItem());crmRenderQtItems(pfx);}
export function crmQtRemoveItem(pfx,i){const arr=crmQtItemsRef(pfx);arr.splice(i,1);if(!arr.length)arr.push(crmQtBlankItem());crmRenderQtItems(pfx);}
export function crmQtRecalcTotals(pfx){
  const arr=crmQtItemsRef(pfx);
  const totalCost=arr.reduce((s,it)=>s+(+it.qty||0)*(+it.rate||0),0);
  const srb=+document.getElementById(pfx+'-srb').value||0;
  const srbAmt=totalCost*srb/100;
  const el=document.getElementById(pfx+'-totals');
  if(el)el.innerHTML='<b>Total Cost:</b> '+crmMoney(totalCost)+' &nbsp;·&nbsp; <b>'+esc(crmQtTaxKey(pfx))+' '+srb+'%:</b> '+crmMoney(srbAmt)+' &nbsp;·&nbsp; <b>Grand Total:</b> '+crmMoney(totalCost+srbAmt);
}
export function crmQtItemsPayload(arr){
  return arr.filter(it=>it.equipmentId||it.itemDescriptionId||it.size||it.qty||it.rate||it.spec).map(it=>({
    equipmentId:+it.equipmentId||null,standardId:+it.standardId||null,itemDescriptionId:+it.itemDescriptionId||null,
    size:it.size||null,unit:it.unit||null,spec:it.spec||null,scope:it.scope||'Scope',
    qty:it.qty===''?null:it.qty,rate:it.rate===''?null:it.rate}));
}

/* ----- Quotation terms template (shared, rich HTML) ----- */
export async function crmOpenTermsEditor(){
  await crmLoadConfig();
  document.getElementById('crmterms-editor').innerHTML=CRM_CFG.quotationTermsHtml||'';
  document.getElementById('crmterms-err').style.display='none';
  openModal('crmtermsmodal');
}
export function crmTermsCmd(cmd){document.getElementById('crmterms-editor').focus();document.execCommand(cmd,false,null);}
export function crmTermsFont(sz){document.getElementById('crmterms-editor').focus();document.execCommand('fontSize',false,sz);}
export async function crmTermsSave(){
  const err=document.getElementById('crmterms-err');err.style.display='none';
  try{
    CRM_CFG=await api('/api/crm/config',{method:'PUT',body:JSON.stringify({quotationTermsHtml:document.getElementById('crmterms-editor').innerHTML})});
    closeModal('crmtermsmodal');toast('Terms template saved.','ok');
  }catch(e){showErrEl(err,e.message);}
}

/* ================= CRM: Quotations screen ================= */
export let CRM_QUOTATIONS=[],CRM_QT_VIEW_ID=null,CRM_QE_ITEMS=[],CRM_QE_EDIT=null;
export const CRM_QT_STATUS_PILL=s=>s==='Won'?'g':s==='Lost'?'r':s==='Revised'?'lr':s==='Sent'?'lg':s==='Draft'?'a':'';
// "Revised" is no longer picked by hand - ↻ Revise moves the Rev number on
// (see crmQtnRevise). An older record still set to it keeps showing it.
export const CRM_QT_STATUSES=['Draft','Sent','Won','Lost'];
// Won green, Lost red, Revised light red, Sent light green, Draft yellow —
// same palette on both the pill (Quotation view) and this inline <select>.
export const CRM_QT_STATUS_COLOR={Draft:['#FEF6E7','#B45309'],Sent:['#ECFDF3','#16A34A'],Won:['#E6F7F5','#0D9488'],Lost:['#FCECEA','#C2372B'],Revised:['#FDEDEB','#DC6B61']};
export function crmQtSelectStyle(status){
  const c=CRM_QT_STATUS_COLOR[status]||['#fff','#333'];
  return 'padding:4px 6px;border:1px solid var(--line);border-radius:6px;font-size:12px;font-weight:700;background:'+c[0]+';color:'+c[1];
}
export async function renderCrmQuotations(){
  const c=document.getElementById('content');
  c.innerHTML='<div class="kpis qk-grid" id="crmqt-kpis"></div><div class="card"><div class="card-h">Quotations'+
   '<span style="margin-left:auto;display:flex;gap:8px"><input id="crmqt-search" placeholder="Search quotation no., customer…" oninput="crmFilterQuotations()" style="padding:7px 10px;border:1px solid var(--line);border-radius:8px;min-width:200px">'+
   '<button class="btn ghost" onclick="crmOpenTermsEditor()">Terms Template</button>'+
   '<button class="btn ghost" onclick="go(\'crm_quotation_recyclebin\')">🗑 Recycle Bin</button>'+
   '<button class="btn" onclick="crmOpenQuotationAdd()">+ Add Quotation</button></span></div>'+
   '<div class="card-b"><div id="crmqt-list" class="tblwrap"><div class="empty">Loading…</div></div></div></div>';
  try{
    if(!CRM_EQUIPMENT.length){try{await crmLoadCatalogRef();}catch(e){}}
    CRM_QUOTATIONS=await api('/api/crm/quotations');
    crmMirrorQuotationsToLocalStorage();
    crmFilterQuotations();
  }catch(e){const el=document.getElementById('crmqt-list');if(el)el.innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';}
}
export function crmFilterQuotations(){
  const qEl=document.getElementById('crmqt-search');const q=qEl?qEl.value.trim().toLowerCase():'';
  crmQtStatsRender();
  const rows=CRM_QUOTATIONS.filter(r=>(!CRM_QT_STATF||r.status===CRM_QT_STATF)&&(!q||[r.quotationNo,r.customerName,r.serviceType,r.subject].some(v=>(v||'').toLowerCase().includes(q))));
  // Status changes right here in the list — not inside Edit any more (see
  // crmQtnStatusChange()).
  const statusSel=r=>'<select onclick="event.stopPropagation()" onchange="event.stopPropagation();crmQtnStatusChange('+r.id+',this.value,this)" style="'+crmQtSelectStyle(r.status)+'">'+
   CRM_QT_STATUSES.concat(r.status&&!CRM_QT_STATUSES.includes(r.status)?[r.status]:[]).map(s=>'<option'+(s===r.status?' selected':'')+'>'+s+'</option>').join('')+'</select>';
  const body='<table><thead><tr><th>Quotation No.</th><th>Rev</th><th>Date</th><th>Customer</th><th>Service</th><th class="num">Grand Total</th><th>Status</th><th class="no-print"></th></tr></thead><tbody>'+
   rows.map(r=>'<tr style="cursor:pointer" onclick="crmOpenQuotationView('+r.id+')"><td><b>'+esc(r.quotationNo||'—')+'</b></td><td>'+crmQtRevBadge(r.revision)+'</td><td>'+esc(r.quotationDate||'')+'</td><td>'+esc(r.customerName||'')+'</td><td>'+esc(r.serviceType||'')+'</td><td class="num">'+crmMoney(r.grandTotal)+' '+esc(r.currency||'')+'</td>'+
    '<td>'+statusSel(r)+'</td>'+
    '<td class="no-print" style="white-space:nowrap">'+
     '<button class="btn ghost small" onclick="event.stopPropagation();crmOpenQuotationView('+r.id+')">View</button> '+
     '<button class="btn ghost small" onclick="event.stopPropagation();crmOpenQuotationEditPage('+r.id+')">Edit</button> '+
     (r.status==='Won'?'':'<button class="btn ghost small" title="Keep this version in the history and start the next Rev" onclick="event.stopPropagation();crmQtnRevise('+r.id+')">↻ Revise</button> ')+
     '<button class="btn ghost small" style="color:#b42318" onclick="event.stopPropagation();crmQtnQuickDelete('+r.id+',\''+esc(r.quotationNo||'').replace(/\x27/g,"")+'\')">Delete</button>'+
    '</td></tr>').join('')+
   '</tbody></table>';
  const el=document.getElementById('crmqt-list');if(el)el.innerHTML=rows.length?body:'<div class="empty">'+(CRM_QUOTATIONS.length?'No quotations match'+(CRM_QT_STATF?' — showing '+esc(CRM_QT_STATF)+' only (click the card again to show all)':'')+'.':'No quotations yet — use "+ Add Quotation".')+'</div>';
}
/* ---- Quotations: stat cards ----
   Counted over every quotation in the list (not just what the search box
   shows). Won / Sent / Lost / Draft cards are also a filter: click one to
   show only that status in the table, click it again to show all. */
export let CRM_QT_STATF='';
export function crmQtWonTotals(rows){
  const by={};
  rows.filter(r=>r.status==='Won').forEach(r=>{const c=r.currency||'';by[c]=(by[c]||0)+(+r.grandTotal||0);});
  return Object.keys(by).sort((a,b)=>by[b]-by[a]).map(c=>({cur:c,amt:by[c]}));
}
export function crmQtStatsRender(){
  const el=document.getElementById('crmqt-kpis');if(!el)return;
  const all=CRM_QUOTATIONS,n=s=>all.filter(r=>r.status===s).length;
  const card=(cls,label,val,status)=>'<div class="kpi '+cls+(status?' qk-click'+(CRM_QT_STATF===status?' qk-on':''):'')+'"'+
    (status?' role="button" tabindex="0" title="'+(CRM_QT_STATF===status?'Show all quotations':'Show only '+status+' quotations')+'" onclick="crmQtStatFilter(\''+status+'\')" onkeydown="if(event.key===\'Enter\')crmQtStatFilter(\''+status+'\')"':'')+
    '><span>'+label+'</span><b>'+val+'</b></div>';
  const won=crmQtWonTotals(all);
  const amt=won.length?won.map((w,i)=>i?'<small class="qk-sub">'+esc(w.cur)+' '+crmMoney(w.amt)+'</small>':(w.cur?esc(w.cur)+' ':'')+crmMoney(w.amt)).join(''):'0.00';
  const clients=new Set(all.map(r=>r.customerId||r.customerName).filter(Boolean)).size;
  el.innerHTML=card('qk-won','No. of Won',n('Won'),'Won')+card('qk-sent','No. of Sent',n('Sent'),'Sent')+
    card('qk-lost','No. of Lost',n('Lost'),'Lost')+card('qk-draft','No. of Draft',n('Draft'),'Draft')+
    card('qk-amt','Total Won Amount','<span class="qk-amt">'+amt+'</span>')+card('qk-cli','Total Clients',clients);
}
export function crmQtStatFilter(s){CRM_QT_STATF=CRM_QT_STATF===s?'':s;crmFilterQuotations();}

/* Other files change these through here: an import is read-only. */
export function set_CRM_QUOTATIONS(v){ return CRM_QUOTATIONS=v; }
export function set_CRM_QT_VIEW_ID(v){ return CRM_QT_VIEW_ID=v; }
