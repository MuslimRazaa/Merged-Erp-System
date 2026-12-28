import { esc, toast } from '../core/storage.js';
import { SESSION, api } from '../core/auth.js';
import { expBtns } from '../core/export.js';
import { HBL_BANK_CODES, HBL_PURPOSE_CODES, HBL_SALARY_PURPOSE_CODE } from './ledger.js';
import { render } from '../core/router.js';

// Reference tables for the bank-file exports used elsewhere (Payroll /
// Slips → a saved run → "HBL→IBFT"): the 1-Link bank codes HBL's upload
// format expects, and HBL's Purpose-of-Payment codes. Static reference
// data, not pulled from the server — these only change if HBL reissues the
// lists, at which point HBL_BANK_CODES/HBL_PURPOSE_CODES above get edited
// directly. (The two source PDFs themselves aren't hosted here — only
// their contents, transcribed into these two tables.)
/* ================================================================
   Accounting > Taxes — sales-tax-on-services keys and rates (KPK, SRB,
   ICT, BRA, PRA ...), kept server-side in erp_tax_rates (routes/
   accounting.js). CRM Quotations take their tax key + % from this list.
   ================================================================ */
export let ACCT_TAXES=[];
export async function acctLoadTaxes(){ACCT_TAXES=await api('/api/accounting/taxes');return ACCT_TAXES;}
export function acctTaxCanEdit(){return !!SESSION&&SESSION.role!=='Viewer';}
export async function renderGlTaxes(){
  const c=document.getElementById('content');
  c.innerHTML='<div class="card"><div class="card-b"><div class="empty">Loading…</div></div></div>';
  try{await acctLoadTaxes();}catch(e){c.innerHTML='<div class="card"><div class="card-b"><div class="empty">Failed to load taxes: '+esc(e.message)+'</div></div></div>';return;}
  const ed=acctTaxCanEdit();
  c.innerHTML='<div class="card"><div class="card-h">Taxes<span class="sp"></span>'+(ed?'<button class="btn" onclick="glTaxAddRow()">+ Add tax</button>':'')+'</div><div class="card-b tblwrap">'+
   '<table><thead><tr><th style="width:120px">Key</th><th>Description</th><th class="num" style="width:140px">Rate %</th>'+(ed?'<th style="width:150px"></th>':'')+'</tr></thead><tbody id="gltax-body">'+
   (ACCT_TAXES.length?ACCT_TAXES.map(t=>glTaxRowHtml(t,ed)).join(''):'<tr><td colspan="4"><span class="hint">No taxes yet.</span></td></tr>')+
   '</tbody></table>'+
   '<div class="hint">CRM › Quotations › Sales Tax picks its key and % from this list. A changed rate applies to quotations saved after the change; a quotation already saved keeps its own % until it is edited and the tax is picked again.</div></div></div>';
}
export function glTaxRowHtml(t,ed){
  if(!ed)return '<tr><td><b>'+esc(t.key)+'</b></td><td>'+esc(t.description)+'</td><td class="num">'+t.rate+'%</td></tr>';
  return '<tr><td><input id="gltax-key-'+t.id+'" value="'+esc(t.key)+'" style="width:100%;text-transform:uppercase;font-weight:700"></td>'+
   '<td><input id="gltax-desc-'+t.id+'" value="'+esc(t.description)+'" style="width:100%"></td>'+
   '<td><input id="gltax-rate-'+t.id+'" type="number" step="0.01" min="0" max="100" class="num" value="'+t.rate+'" style="width:100%"></td>'+
   '<td style="white-space:nowrap"><button class="btn small" onclick="glTaxSave('+t.id+')">Save</button> <button class="del" title="Delete" onclick="glTaxDel('+t.id+')">🗑</button></td></tr>';
}
export function glTaxAddRow(){
  if(document.getElementById('gltax-key-new'))return;
  const tb=document.getElementById('gltax-body');if(!tb)return;
  if(!ACCT_TAXES.length)tb.innerHTML='';
  tb.insertAdjacentHTML('beforeend','<tr><td><input id="gltax-key-new" placeholder="e.g. AJK" style="width:100%;text-transform:uppercase;font-weight:700"></td>'+
   '<td><input id="gltax-desc-new" placeholder="Authority / description" style="width:100%"></td>'+
   '<td><input id="gltax-rate-new" type="number" step="0.01" min="0" max="100" class="num" style="width:100%"></td>'+
   '<td style="white-space:nowrap"><button class="btn small" onclick="glTaxSave(\'new\')">Add</button> <button class="btn ghost small" onclick="render()">Cancel</button></td></tr>');
  document.getElementById('gltax-key-new').focus();
}
export async function glTaxSave(id){
  const key=document.getElementById('gltax-key-'+id).value.trim().toUpperCase();
  const description=document.getElementById('gltax-desc-'+id).value.trim();
  const rate=document.getElementById('gltax-rate-'+id).value;
  if(!key)return toast('Tax key is required.','err');
  if(rate===''||isNaN(+rate)||+rate<0||+rate>100)return toast('Rate must be a number between 0 and 100.','err');
  try{
    if(id==='new')await api('/api/accounting/taxes',{method:'POST',body:JSON.stringify({key,description,rate:+rate})});
    else await api('/api/accounting/taxes/'+id,{method:'PUT',body:JSON.stringify({key,description,rate:+rate})});
    toast('Saved.','ok');render();
  }catch(e){toast(e.message,'err');}
}
export async function glTaxDel(id){
  const t=ACCT_TAXES.find(x=>x.id===id);
  if(!confirm('Delete tax "'+(t?t.key:'')+'"? Quotations already saved with it keep their % and label.'))return;
  try{await api('/api/accounting/taxes/'+id,{method:'DELETE'});toast('Deleted.','ok');render();}catch(e){toast(e.message,'err');}
}
export function renderGlRefs(){
  document.getElementById('content').innerHTML=
  '<div class="card"><div class="card-h">1-Link Bank Codes<span class="sp"></span>'+expBtns('xt-bankcodes','hbl-bank-codes')+'</div><div class="card-b tblwrap" id="xt-bankcodes">'+
  '<table><thead><tr><th>Code</th><th>Bank</th></tr></thead><tbody>'+
   HBL_BANK_CODES.map(([code,name])=>'<tr><td class="num">'+esc(code)+'</td><td>'+esc(name)+'</td></tr>').join('')+
  '</tbody></table><div class="hint">Used by Payroll / Slips → a saved month → "HBL→IBFT" to turn each employee’s Bank Name on file into the code the bank’s upload format expects.</div></div></div>'+
  '<div class="card"><div class="card-h">HBL Purpose of Payment Codes<span class="sp"></span>'+expBtns('xt-purposecodes','hbl-purpose-of-payment-codes')+'</div><div class="card-b tblwrap" id="xt-purposecodes">'+
  '<table><thead><tr><th>Code</th><th>Purpose of Payment</th></tr></thead><tbody>'+
   HBL_PURPOSE_CODES.map(([code,name])=>'<tr'+(code===HBL_SALARY_PURPOSE_CODE?' style="background:var(--teal-t)"':'')+'><td class="num">'+esc(code)+'</td><td>'+esc(name)+(code===HBL_SALARY_PURPOSE_CODE?' <span class="pill g">used for Payroll</span>':'')+'</td></tr>').join('')+
  '</tbody></table><div class="hint">Payroll’s HBL→IBFT export always uses code '+HBL_SALARY_PURPOSE_CODE+' (Salary).</div></div></div>';
}
