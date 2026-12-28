import { closeModal, esc, lsSet, openModal, toast } from '../core/storage.js';
import { nav, route, set_route } from '../core/navigation.js';
import { api } from '../core/auth.js';
import { showErrEl } from '../hr/payroll.js';
import { empCsvParseLine } from '../hr/employeeBulk.js';
import { CRM_CUSTOMERS, CRM_CUST_EDIT, CRM_CUST_TYPE_LABEL, set_CRM_CUST_EDIT } from './customers.js';
import { renderCrmCustomers } from './customerList.js';
import { render } from '../core/router.js';

/* ---- Customers: bulk CSV import (Name + Address only — everything else via Edit) ---- */
export let CRM_CUST_IMPORT_ROWS=[];
export function crmOpenCustomerImport(){
  CRM_CUST_IMPORT_ROWS=[];
  document.getElementById('crmcustimport-file').value='';
  document.getElementById('crmcustimport-type').value='Customer';
  document.getElementById('crmcustimport-preview').innerHTML='';
  const err=document.getElementById('crmcustimport-err');err.style.display='none';err.textContent='';
  document.getElementById('crmcustimport-go').disabled=true;
  openModal('crmcustimportmodal');
}
export function crmCustImportFileChosen(ev){
  const file=ev.target.files&&ev.target.files[0];
  const err=document.getElementById('crmcustimport-err');err.style.display='none';
  document.getElementById('crmcustimport-go').disabled=true;
  if(!file)return;
  const reader=new FileReader();
  reader.onload=()=>{
    try{
      const text=String(reader.result||'').replace(/^﻿/,'');
      const lines=text.split(/\r\n|\n|\r/).filter(l=>l.trim()!=='');
      if(lines.length<2)throw new Error('CSV has no data rows.');
      const headers=empCsvParseLine(lines[0]).map(h=>h.trim().toLowerCase());
      const nameIdx=headers.findIndex(h=>h==='name'||h==='business partner name'||h==='business partner name (vendor)'||h==='customer name'||h==='vendor name');
      const addrIdx=headers.findIndex(h=>h==='address'||h==='address1'||h==='address 1');
      const phoneIdx=headers.findIndex(h=>h==='phone'||h==='contact no.'||h==='contact no'||h==='mobile'||h==='mobile number'||h==='telephone');
      const contactIdx=headers.findIndex(h=>h==='contact person'||h==='contactperson');
      const payIdx=headers.findIndex(h=>h==='payment type'||h==='payment terms'||h==='paymentterms');
      const cnicIdx=headers.findIndex(h=>h==='cnic');
      if(nameIdx<0)throw new Error('Could not find a "Name" column in the CSV header.');
      // "Business Partner Name (Vendor)" / "Vendor Name" headers are a strong
      // signal this sheet is vendors — auto-select it, but it's still a
      // plain dropdown the user can change before importing.
      if(/vendor/.test(headers[nameIdx]))document.getElementById('crmcustimport-type').value='Vendor';
      const rows=[];
      for(let i=1;i<lines.length;i++){
        const cells=empCsvParseLine(lines[i]);
        const name=(cells[nameIdx]||'').trim();
        if(!name)continue;
        rows.push({
          name,
          address:addrIdx>=0?(cells[addrIdx]||'').trim():'',
          phone:phoneIdx>=0?(cells[phoneIdx]||'').trim():'',
          contactPerson:contactIdx>=0?(cells[contactIdx]||'').trim():'',
          paymentTerms:payIdx>=0?(cells[payIdx]||'').trim():'',
          cnic:cnicIdx>=0?(cells[cnicIdx]||'').trim():'',
        });
      }
      CRM_CUST_IMPORT_ROWS=rows;
      document.getElementById('crmcustimport-preview').innerHTML=
        '<div class="hint">'+rows.length+' row(s) found.</div>'+
        '<div class="tblwrap" style="max-height:260px;overflow:auto;margin-top:8px"><table><thead><tr><th>Name</th><th>Address</th><th>Phone</th><th>Contact</th><th>Payment</th><th>CNIC</th></tr></thead><tbody>'+
        rows.slice(0,50).map(r=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(r.address)+'</td><td>'+esc(r.phone)+'</td><td>'+esc(r.contactPerson)+'</td><td>'+esc(r.paymentTerms)+'</td><td>'+esc(r.cnic)+'</td></tr>').join('')+
        '</tbody></table></div>'+(rows.length>50?'<div class="hint">…and '+(rows.length-50)+' more.</div>':'');
      document.getElementById('crmcustimport-go').disabled=rows.length===0;
    }catch(e){
      CRM_CUST_IMPORT_ROWS=[];
      document.getElementById('crmcustimport-preview').innerHTML='';
      showErrEl(err,e.message);
    }
  };
  reader.onerror=()=>showErrEl(err,'Could not read the file.');
  reader.readAsText(file);
}
export async function crmCustImportRun(){
  const err=document.getElementById('crmcustimport-err');err.style.display='none';
  if(!CRM_CUST_IMPORT_ROWS.length)return;
  const btn=document.getElementById('crmcustimport-go');btn.disabled=true;btn.textContent='Importing…';
  try{
    const customerType=document.getElementById('crmcustimport-type').value;
    const res=await api('/api/crm/customers/import',{method:'POST',body:JSON.stringify({rows:CRM_CUST_IMPORT_ROWS,customerType})});
    let msg=res.created+' created, '+(res.merged||0)+' merged into existing records.';
    if(res.errors&&res.errors.length){
      msg+=' '+res.errors.length+' row(s) skipped.';
      document.getElementById('crmcustimport-preview').innerHTML+=
        '<div class="lerr" style="display:block;margin-top:10px">Skipped rows:<br>'+
        res.errors.slice(0,30).map(e=>'Row '+e.row+': '+esc(e.message)).join('<br>')+'</div>';
      toast(msg,'info');
    }else{
      toast(msg,'ok');
      closeModal('crmcustimportmodal');
    }
    await renderCrmCustomers();
  }catch(e){
    showErrEl(err,e.message);
  }finally{
    btn.disabled=false;btn.textContent='Import';
  }
}

// 'choose' = the "what are you adding?" page a brand-new record starts on;
// 'form' = the actual Business Partner form. Editing an existing record skips
// straight to 'form' — its type is already on file, just shown/changeable
// there via the Type field instead of asked again as a separate step.
export let CRM_CUST_STEP='choose', CRM_CUST_TYPE=null;
export function crmOpenCustomerForm(id){
  set_CRM_CUST_EDIT(id?CRM_CUSTOMERS.find(c=>c.id===id):null);
  CRM_CUST_TYPE=CRM_CUST_EDIT?(CRM_CUST_EDIT.customerType||'Customer'):null;
  CRM_CUST_STEP=CRM_CUST_EDIT?'form':'choose';
  set_route('crm_customer_form');lsSet('ui_route',route);nav();render();window.scrollTo(0,0);
}
export function crmChooseCustType(type){
  CRM_CUST_TYPE=type;CRM_CUST_STEP='form';render();window.scrollTo(0,0);
}
export function crmCustFormCancel(){
  set_route('crm_customers');lsSet('ui_route',route);nav();render();
}
export function renderCrmCustomerForm(){
  const c=document.getElementById('content');
  if(CRM_CUST_STEP==='choose'){
    const choice=(type,icon,desc)=>'<div class="card" style="cursor:pointer;text-align:center;padding:28px 16px" onclick="crmChooseCustType(\''+type+'\')">'+
      '<div style="font-size:30px;margin-bottom:8px">'+icon+'</div><div style="font-weight:700;font-size:15px">'+esc(CRM_CUST_TYPE_LABEL[type])+'</div>'+
      '<div class="hint" style="margin-top:4px">'+esc(desc)+'</div></div>';
    c.innerHTML='<div class="card"><div class="card-h">Add Customer / Vendor<span style="margin-left:auto"><button class="btn ghost small" onclick="crmCustFormCancel()">‹ Back to list</button></span></div>'+
      '<div class="card-b">'+
      '<div style="font-size:15px;font-weight:700;margin-bottom:4px">What are you adding?</div>'+
      '<div class="hint" style="margin-bottom:18px">This decides how it\'s labelled and filtered on the list — the form itself is the same either way, and the type can still be changed later from Edit.</div>'+
      '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;max-width:760px">'+
       choice('Customer','◆','Someone PTIS sells to / invoices')+
       choice('Vendor','▣','Someone PTIS buys from / pays')+
       choice('Both','⇄','Acts as both a customer and a vendor')+
      '</div></div></div>';
    return;
  }
  const cEdit=CRM_CUST_EDIT||{};
  c.innerHTML='<div class="card"><div class="card-h">'+(CRM_CUST_EDIT?'Edit':'Add')+' '+esc(CRM_CUST_TYPE_LABEL[CRM_CUST_TYPE]||'Customer')+
    '<span class="hint" style="font-weight:400"> — CRM Business Partner</span>'+
    '<span style="margin-left:auto"><button class="btn ghost small" onclick="crmCustFormCancel()">‹ Back to list</button></span></div>'+
   '<div class="card-b">'+
   '<div class="field"><label>Business Partner Name *</label><input id="cc-name" value="'+esc(cEdit.name||'')+'"></div>'+
   '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-top:9px">'+
    '<div class="field"><label>Type</label><select id="cc-type"><option'+(CRM_CUST_TYPE==='Customer'?' selected':'')+'>Customer</option><option'+(CRM_CUST_TYPE==='Vendor'?' selected':'')+'>Vendor</option><option'+(CRM_CUST_TYPE==='Both'?' selected':'')+'>Both</option></select></div>'+
    '<div class="field"><label>Mobile Number</label><input id="cc-phone" value="'+esc(cEdit.phone||'')+'"></div>'+
    '<div class="field"><label>Telephone Number</label><input id="cc-telephone" value="'+esc(cEdit.telephoneNumber||'')+'"></div>'+
    '<div class="field"><label>Email</label><input id="cc-email" type="email" value="'+esc(cEdit.email||'')+'"></div>'+
    '<div class="field"><label>Preferred Currency</label><input id="cc-currency" placeholder="AED" value="'+esc(cEdit.preferredCurrency||'')+'"></div>'+
    '<div class="field"><label>Country</label><input id="cc-country" value="'+esc(cEdit.country||'')+'"></div>'+
    '<div class="field"><label>District</label><input id="cc-district" value="'+esc(cEdit.district||'')+'"></div>'+
    '<div class="field"><label>City</label><input id="cc-city" value="'+esc(cEdit.city||'')+'"></div>'+
    '<div class="field"><label>Payment Terms</label><input id="cc-terms" placeholder="Net 30" value="'+esc(cEdit.paymentTerms||'')+'"></div>'+
    '<div class="field"><label>CNIC#</label><input id="cc-cnic" value="'+esc(cEdit.cnic||'')+'"></div>'+
    '<div class="field"><label>NTN#</label><input id="cc-ntn" value="'+esc(cEdit.ntn||'')+'"></div>'+
    '<div class="field"><label>STRN</label><input id="cc-strn" value="'+esc(cEdit.strn||'')+'"></div>'+
    '<div class="field"><label>Status</label><select id="cc-status"><option'+(cEdit.status!=='Inactive'?' selected':'')+'>Active</option><option'+(cEdit.status==='Inactive'?' selected':'')+'>Inactive</option></select></div>'+
   '</div>'+
   '<div class="field" style="margin-top:9px"><label>Address</label><textarea id="cc-addr" rows="2" style="width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit">'+esc(cEdit.address||'')+'</textarea></div>'+

   '<h3 style="margin-top:18px;font-size:14px">Bank Details</h3>'+
   '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">'+
    '<div class="field"><label>Bank Name</label><input id="cc-bankname" value="'+esc(cEdit.bankName||'')+'"></div>'+
    '<div class="field"><label>Branch Code</label><input id="cc-branchcode" value="'+esc(cEdit.branchCode||'')+'"></div>'+
    '<div class="field"><label>Bank Account Number</label><input id="cc-bankacc" value="'+esc(cEdit.bankAccountNumber||'')+'"></div>'+
    '<div class="field"><label>Account Type</label><input id="cc-accttype" value="'+esc(cEdit.accountType||'')+'"></div>'+
    '<div class="field"><label>IBAN Number</label><input id="cc-iban" value="'+esc(cEdit.iban||'')+'"></div>'+
   '</div>'+
   '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:9px">'+
    '<div class="field"><label>Bank Address</label><input id="cc-bankaddr" value="'+esc(cEdit.bankAddress||'')+'"></div>'+
    '<div class="field"><label>Address 1</label><input id="cc-bankaddr2" value="'+esc(cEdit.bankAddress2||'')+'"></div>'+
   '</div>'+

   '<div class="lerr" id="crmcust-err" style="display:none"></div>'+
   '<div class="actions" style="justify-content:space-between">'+
    (CRM_CUST_EDIT?'<button class="btn ghost" style="color:#b42318" onclick="crmDeleteCustomer()">Delete</button>':'<span></span>')+
    '<span style="display:flex;gap:8px"><button class="btn ghost" onclick="crmCustFormCancel()">Cancel</button><button class="btn" onclick="crmSaveCustomer()">Save</button></span>'+
   '</div></div></div>';
}
export async function crmSaveCustomer(){
  const err=document.getElementById('crmcust-err');err.style.display='none';
  const name=document.getElementById('cc-name').value.trim();
  if(!name)return showErrEl(err,'Business Partner Name is required.');
  const body={
    name,customerType:document.getElementById('cc-type').value,
    phone:document.getElementById('cc-phone').value.trim(),telephoneNumber:document.getElementById('cc-telephone').value.trim(),
    email:document.getElementById('cc-email').value.trim(),preferredCurrency:document.getElementById('cc-currency').value.trim(),
    country:document.getElementById('cc-country').value.trim(),district:document.getElementById('cc-district').value.trim(),
    city:document.getElementById('cc-city').value.trim(),paymentTerms:document.getElementById('cc-terms').value.trim(),
    cnic:document.getElementById('cc-cnic').value.trim(),ntn:document.getElementById('cc-ntn').value.trim(),
    strn:document.getElementById('cc-strn').value.trim(),address:document.getElementById('cc-addr').value.trim(),
    status:document.getElementById('cc-status').value,
    bankName:document.getElementById('cc-bankname').value.trim(),branchCode:document.getElementById('cc-branchcode').value.trim(),
    bankAccountNumber:document.getElementById('cc-bankacc').value.trim(),accountType:document.getElementById('cc-accttype').value.trim(),
    iban:document.getElementById('cc-iban').value.trim(),bankAddress:document.getElementById('cc-bankaddr').value.trim(),
    bankAddress2:document.getElementById('cc-bankaddr2').value.trim(),
  };
  try{
    if(CRM_CUST_EDIT)await api('/api/crm/customers/'+CRM_CUST_EDIT.id,{method:'PUT',body:JSON.stringify(body)});
    else await api('/api/crm/customers',{method:'POST',body:JSON.stringify(body)});
    toast((CRM_CUST_TYPE_LABEL[body.customerType]||'Customer')+' saved.','ok');
    crmCustFormCancel();
  }catch(e){showErrEl(err,e.message);}
}
export async function crmDeleteCustomer(){
  if(!CRM_CUST_EDIT)return;
  if(!confirm('Delete "'+CRM_CUST_EDIT.name+'"?'))return;
  try{
    await api('/api/crm/customers/'+CRM_CUST_EDIT.id,{method:'DELETE'});
    toast('Deleted.','ok');
    crmCustFormCancel();
  }catch(e){toast(e.message,'err');}
}
