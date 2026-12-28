import { closeModal, esc, lsSet, openModal, toast } from '../core/storage.js';
import { nav, route, set_route } from '../core/navigation.js';
import { api } from '../core/auth.js';
import { evField } from '../hr/employeeView.js';
import { set_CRM_RFQ_VIEW_ID } from './rfqs.js';
import { CRM_CFG, CRM_QT_STATUS_PILL, CRM_QT_VIEW_ID, CRM_QUOTATIONS, crmMoney,
  crmOpenQuotationEditPage, set_CRM_QT_VIEW_ID } from './quotations.js';
import { crmApplyPaymentTermsToHtml, crmBuildQuotationPdf, crmLoadLogoJpeg, crmQuotationXlsx } from './quotationPdf.js';
import { CRM_EQUIPMENT, crmLoadCatalogRef } from './services.js';
import { buildXlsxBlob, dlXlsx } from '../core/export.js';
import { render } from '../core/router.js';

/* ---------------- Quotation revisions ----------------
   ↻ Revise keeps the quotation as it stands (header, lines, totals, terms) in
   its history under the current Rev, then moves it to Rev + 1, back to Draft,
   and opens it for editing. Same quotation number, one row in the list; each
   earlier Rev can be viewed or printed (PDF / Excel) exactly as it was. */
export let CRM_QT_VIEW_Q=null;export const CRM_QT_REV_SNAP={};
export function crmQtRevBadge(n){n=+n||0;return '<span class="qt-rev'+(n?' up':'')+'">Rev '+n+'</span>';}
export function crmQtFileName(q){return 'Quotation_'+String(q.quotationNo||q.id).replace(/[^\w-]/g,'_')+'_Rev'+(+q.revision||0);}
export function crmQtItemsRowsHtml(items){
  return (items||[]).map((it,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(it.equipmentName||'')+'</td><td>'+esc(it.standardName||'')+'</td><td>'+esc(it.itemDescription||'')+'</td><td>'+esc(it.size||'')+'</td><td>'+esc(it.unit||'')+'</td><td class="num">'+esc(it.qty!=null?it.qty:'')+'</td><td class="num">'+crmMoney(it.rate)+'</td><td class="num">'+crmMoney(it.total)+'</td></tr>').join('');
}
export function crmQtWhen(ts){if(!ts)return '';const d=new Date(ts);return isNaN(d)?String(ts):d.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'})+' '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});}
export async function crmQtnRevise(id){
  const q=(CRM_QT_VIEW_Q&&CRM_QT_VIEW_Q.id===id)?CRM_QT_VIEW_Q:CRM_QUOTATIONS.find(x=>x.id===id);
  if(!q)return;
  if(q.status==='Won')return toast('A Won quotation is locked and cannot be revised.','err');
  const cur=+q.revision||0;
  if(!confirm('Revise '+(q.quotationNo||'this quotation')+'?\n\n• Rev '+cur+' is kept in its history exactly as it is now (view / PDF any time).\n• The quotation becomes Rev '+(cur+1)+', goes back to Draft, and opens for editing.'))return;
  try{
    const r=await api('/api/crm/quotations/'+id+'/revise',{method:'POST',body:'{}'});
    const row=CRM_QUOTATIONS.find(x=>x.id===id);if(row){row.revision=r.revision;row.status='Draft';}
    toast((q.quotationNo||'Quotation')+' is now Rev '+r.revision+' — make the changes and save.','ok');
    crmOpenQuotationEditPage(id);
  }catch(e){toast(e.message,'err');}
}
export async function crmQtnUndoRevise(id,rev){
  const q=(CRM_QT_VIEW_Q&&CRM_QT_VIEW_Q.id===id)?CRM_QT_VIEW_Q:CRM_QUOTATIONS.find(x=>x.id===id);
  if(!q)return;
  if(!confirm('Undo the Revise of '+(q.quotationNo||'this quotation')+'?\n\n• It goes back to Rev '+rev+' exactly as it was (lines, totals, status).\n• Anything changed in Rev '+(+q.revision||0)+' is discarded.'))return;
  try{
    const r=await api('/api/crm/quotations/'+id+'/undo-revise',{method:'POST',body:'{}'});
    Object.keys(CRM_QT_REV_SNAP).forEach(k=>{if(k.indexOf(id+':')===0)delete CRM_QT_REV_SNAP[k];});
    const row=CRM_QUOTATIONS.find(x=>x.id===id);if(row){row.revision=r.revision;row.status=r.status;}
    toast((q.quotationNo||'Quotation')+' is back to Rev '+r.revision+'.','ok');
    if(route==='crm_quotation_view')renderCrmQuotationView();
  }catch(e){toast(e.message,'err');}
}
export async function crmQtLoadRevisions(q){
  const el=document.getElementById('crmqt-revs');if(!el)return;
  let list=[];
  try{list=await api('/api/crm/quotations/'+q.id+'/revisions');}catch(e){el.innerHTML='<div class="empty">Could not load the revisions: '+esc(e.message)+'</div>';return;}
  const cur='<tr class="qt-rev-cur"><td>'+crmQtRevBadge(q.revision)+' <span class="hint">current</span></td><td>'+esc(q.quotationDate||'')+'</td><td class="num">'+crmMoney(q.grandTotal)+' '+esc(q.currency||'')+'</td><td><span class="pill '+CRM_QT_STATUS_PILL(q.status)+'">'+esc(q.status||'')+'</span></td><td><span class="hint">—</span></td><td class="no-print"><span class="hint">Shown above</span></td></tr>';
  const old=list.map((v,i)=>'<tr><td>'+crmQtRevBadge(v.revision)+'</td><td>'+esc(v.quotationDate||'')+'</td><td class="num">'+crmMoney(v.grandTotal)+' '+esc(v.currency||'')+'</td><td><span class="pill '+CRM_QT_STATUS_PILL(v.status)+'">'+esc(v.status||'')+'</span></td>'+
    '<td>'+esc(v.revisedByName||'—')+'<div class="hint">'+esc(crmQtWhen(v.revisedAt))+'</div></td>'+
    '<td class="no-print" style="white-space:nowrap"><button class="btn ghost small" title="View" onclick="crmQtRevView('+q.id+','+v.revision+')">👁 View</button> '+
    '<button class="btn ghost small" onclick="crmQtRevPdf('+q.id+','+v.revision+')">⬇ PDF</button> '+
    '<button class="btn ghost small" onclick="crmQtRevXlsx('+q.id+','+v.revision+')">⬇ Excel</button>'+
    (i===0&&q.status!=='Won'?' <button class="btn ghost small" style="color:#B54708;border-color:#FEDF89" title="Revised by mistake? Go back to Rev '+v.revision+' exactly as it was" onclick="crmQtnUndoRevise('+q.id+','+v.revision+')">↶ Undo Revise</button>':'')+'</td></tr>').join('');
  el.innerHTML='<table><thead><tr><th>Revision</th><th>Quotation date</th><th class="num">Grand total</th><th>Status at the time</th><th>Revised by</th><th class="no-print"></th></tr></thead><tbody>'+cur+old+'</tbody></table>'+
    (list.length?'':'<div class="hint" style="padding:10px 4px 2px">No earlier revisions yet.'+(q.status==='Won'?'':' Use <b>↻ Revise</b> to keep this version and start Rev '+((+q.revision||0)+1)+'.')+'</div>');
}
export async function crmQtRevGet(id,rev){
  const k=id+':'+rev;
  if(!CRM_QT_REV_SNAP[k])CRM_QT_REV_SNAP[k]=await api('/api/crm/quotations/'+id+'/revisions/'+rev);
  return CRM_QT_REV_SNAP[k];
}
export async function crmQtRevView(id,rev){
  let el=document.getElementById('qtrevmodal');
  if(!el){
    el=document.createElement('div');el.className='modal';el.id='qtrevmodal';
    el.innerHTML='<div class="box" style="max-width:980px;width:95%"></div>';
    el.addEventListener('mousedown',e=>{if(e.target===el)closeModal('qtrevmodal');});
    document.body.appendChild(el);
  }
  const box=el.querySelector('.box');
  box.innerHTML='<div class="empty">Loading…</div>';openModal('qtrevmodal');
  try{
    const q=await crmQtRevGet(id,rev);
    box.innerHTML='<div style="display:flex;align-items:center;gap:10px;padding-bottom:12px;border-bottom:1px solid var(--line);margin-bottom:14px">'+
        '<div style="font-size:18px;font-weight:700">'+esc(q.quotationNo||'—')+'</div>'+crmQtRevBadge(q.revision)+
        '<span class="pill '+CRM_QT_STATUS_PILL(q.status)+'">'+esc(q.status||'')+'</span>'+
        '<span class="qt-rev-old">Earlier version — read only</span>'+
        '<button class="btn ghost small" style="margin-left:auto" onclick="closeModal(\'qtrevmodal\')">✕</button></div>'+
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px 20px;padding-bottom:12px;border-bottom:1px solid var(--line);margin-bottom:12px">'+
        evField('Quotation Date',q.quotationDate)+evField('Customer',q.customerName)+
        evField('Service Type',q.serviceType)+evField('Currency',q.currency)+
        evField('Attention',q.attentionName)+evField('Client Reference No.',q.clientReferenceNo)+
        evField('Payment Terms',q.paymentTerms)+evField('Revised by',q.revisedByName||'—')+
        '<div style="grid-column:1/-1">'+evField('Subject',q.subject)+'</div>'+
      '</div>'+
      '<div class="tblwrap"><table><thead><tr><th>#</th><th>Equipment</th><th>Standard</th><th>Item Description</th><th>Size</th><th>Unit</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Total</th></tr></thead><tbody>'+
        (crmQtItemsRowsHtml(q.items)||'<tr><td colspan="9"><span class="hint">No line items.</span></td></tr>')+'</tbody></table></div>'+
      '<div style="text-align:right;margin-top:12px;font-size:13px">'+
        '<div><b>Total Cost:</b> '+crmMoney(q.totalCost)+' '+esc(q.currency)+'</div>'+
        '<div><b>'+esc(q.taxKey||'SRB')+' '+q.srbPercent+'%:</b> '+crmMoney(q.srbAmount)+'</div>'+
        '<div style="font-size:15px;margin-top:4px"><b>GRAND TOTAL:</b> '+crmMoney(q.grandTotal)+' '+esc(q.currency)+'</div>'+
      '</div>'+
      '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px;padding-top:12px;border-top:1px solid var(--line)">'+
        '<button class="btn ghost" onclick="closeModal(\'qtrevmodal\')">Close</button>'+
        '<button class="btn ghost" onclick="crmQtRevXlsx('+id+','+rev+')">⬇ Excel</button>'+
        '<button class="btn" onclick="crmQtRevPdf('+id+','+rev+')">⬇ Rev '+rev+' PDF</button></div>';
  }catch(e){box.innerHTML='<div class="empty">Could not load Rev '+rev+': '+esc(e.message)+'</div>';}
}
export async function crmQtRevPdf(id,rev){
  try{
    await crmLoadLogoJpeg();
    const q=await crmQtRevGet(id,rev);
    const termsHtml=crmApplyPaymentTermsToHtml(q.termsHtml||(CRM_CFG&&CRM_CFG.quotationTermsHtml)||'',q.paymentTerms);
    crmBuildQuotationPdf(q,termsHtml).out(crmQtFileName(q));
  }catch(e){toast(e.message,'err');}
}
export async function crmQtRevXlsx(id,rev){
  try{const q=await crmQtRevGet(id,rev);dlXlsx(buildXlsxBlob(crmQuotationXlsx(q)),crmQtFileName(q)+'.xlsx');}
  catch(e){toast(e.message,'err');}
}
export function crmOpenQuotationView(id){
  set_CRM_QT_VIEW_ID(id);set_route('crm_quotation_view');lsSet('ui_route',route);nav();render();window.scrollTo(0,0);
}
export async function renderCrmQuotationView(){
  closeModal('qtrevmodal');
  const c=document.getElementById('content');
  c.innerHTML='<div class="card"><div class="card-b"><div class="empty">Loading…</div></div></div>';
  try{
    if(!CRM_EQUIPMENT.length){try{await crmLoadCatalogRef();}catch(e){}}
    const q=await api('/api/crm/quotations/'+CRM_QT_VIEW_ID);
    CRM_QT_VIEW_Q=q;
    const itemsBody=crmQtItemsRowsHtml(q.items);
    c.innerHTML='<div class="card"><div class="card-h">'+
      '<button class="btn ghost small" onclick="go(\'crm_quotations\')">‹ Quotations</button>'+
      '<span style="margin-left:auto;display:flex;gap:8px">'+
       '<button class="btn ghost" onclick="crmOpenQuotationEditPage('+q.id+')">✎ Edit</button>'+
       (q.status==='Won'?'':'<button class="btn ghost" title="Keep this version in the history and start the next Rev" onclick="crmQtnRevise('+q.id+')">↻ Revise</button>')+
       '<button class="btn ghost" onclick="crmDownloadQuotationXlsx('+q.id+')">⬇ Excel</button>'+
       '<button class="btn" onclick="crmDownloadQuotationPdf('+q.id+')">⬇ Quotation PDF</button>'+
      '</span></div>'+
     '<div class="card-b">'+
      '<div style="display:flex;align-items:center;gap:10px;padding-bottom:14px;border-bottom:1px solid var(--line);margin-bottom:14px">'+
       '<div style="font-size:18px;font-weight:700">'+esc(q.quotationNo||'—')+'</div>'+
       '<span class="pill '+CRM_QT_STATUS_PILL(q.status)+'">'+esc(q.status||'')+'</span>'+
       crmQtRevBadge(q.revision)+
      '</div>'+
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px 20px;padding-bottom:14px;border-bottom:1px solid var(--line);margin-bottom:14px">'+
       evField('Quotation Date',q.quotationDate)+evField('Customer',q.customerName)+
       evField('Service Type',q.serviceType)+evField('Currency',q.currency)+
       evField('Attention',q.attentionName)+evField('Client Reference No.',q.clientReferenceNo)+
       evField('Payment Terms',q.paymentTerms)+
       '<div style="grid-column:1/-1">'+evField('Subject',q.subject)+'</div>'+
      '</div>'+
      (q.rfqId?'<div style="margin:-8px 0 14px"><button class="btn ghost small" onclick="crmOpenRfqViewById('+q.rfqId+')">Open linked RFQ: '+esc(q.rfqNo||'')+' ›</button></div>':'')+
      '<div class="tblwrap"><table><thead><tr><th>#</th><th>Equipment</th><th>Standard</th><th>Item Description</th><th>Size</th><th>Unit</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Total</th></tr></thead><tbody>'+
       (itemsBody||'<tr><td colspan="9"><span class="hint">No line items.</span></td></tr>')+'</tbody></table></div>'+
      '<div style="text-align:right;margin-top:12px;font-size:13px">'+
       '<div><b>Total Cost:</b> '+crmMoney(q.totalCost)+' '+esc(q.currency)+'</div>'+
       '<div><b>'+esc(q.taxKey||'SRB')+' '+q.srbPercent+'%:</b> '+crmMoney(q.srbAmount)+'</div>'+
       '<div style="font-size:15px;margin-top:4px"><b>GRAND TOTAL:</b> '+crmMoney(q.grandTotal)+' '+esc(q.currency)+'</div>'+
      '</div>'+
     '</div></div>'+
     '<div class="card" style="margin-top:16px"><div class="card-h"><h3>Revisions</h3><span class="hint" style="margin-left:10px">Every earlier version, kept exactly as it was</span></div>'+
      '<div class="card-b"><div id="crmqt-revs" class="tblwrap"><div class="empty">Loading…</div></div></div></div>';
    crmQtLoadRevisions(q);
  }catch(err){
    c.innerHTML='<div class="card"><div class="card-b"><div class="empty">Failed to load: '+esc(err.message)+'</div></div></div>';
  }
}
export async function crmOpenRfqViewById(rfqId){
  set_CRM_RFQ_VIEW_ID(rfqId);set_route('crm_rfq_view');lsSet('ui_route',route);nav();render();window.scrollTo(0,0);
}

/* ================= Procurement: RFQ Recycle Bin ================= */
export async function renderCrmRecycleBin(){
  const c=document.getElementById('content');
  c.innerHTML='<div class="card"><div class="card-h">'+
   '<button class="btn ghost small" onclick="go(\'crm_rfqs\')">‹ RFQs</button>'+
   '<span style="margin-left:8px;font-weight:700">Recycle Bin</span>'+
   '<span class="hint" style="font-weight:400;margin-left:8px">— deleted RFQs. Restore, or delete permanently.</span></div>'+
   '<div class="card-b"><div id="crm-rb-list" class="tblwrap"><div class="empty">Loading…</div></div></div></div>';
  try{
    const rows=await api('/api/crm/recycle-bin');
    const el=document.getElementById('crm-rb-list');
    el.innerHTML=rows.length
     ?'<table><thead><tr><th>RFQ No.</th><th>Quotation(s)</th><th>Customer</th><th>Subject</th><th>Deleted</th><th class="no-print"></th></tr></thead><tbody>'+
       rows.map(r=>'<tr><td><b>'+esc(r.rfqNo||'—')+'</b></td><td>'+r.quotations.map(q=>esc(q.quotationNo||'—')).join(', ')+'</td><td>'+esc(r.customerName||'')+'</td><td>'+esc(r.subject||'')+'</td><td>'+esc(String(r.deletedAt||'').slice(0,16).replace('T',' '))+'</td>'+
        '<td class="no-print"><button class="btn ghost small" onclick="crmRbRestore('+r.rfqId+')">Restore</button> <button class="btn ghost small" style="color:#b42318" onclick="crmRbPurge('+r.rfqId+',\''+esc(r.rfqNo||'').replace(/\x27/g,"")+'\')">Delete permanently</button></td></tr>').join('')+
      '</tbody></table>'
     :'<div class="empty">Recycle Bin is empty.</div>';
  }catch(e){const el=document.getElementById('crm-rb-list');if(el)el.innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';}
}
export async function crmRbRestore(rfqId){
  try{await api('/api/crm/recycle-bin/restore',{method:'POST',body:JSON.stringify({rfqId})});toast('Restored.','ok');renderCrmRecycleBin();}
  catch(e){toast(e.message,'err');}
}
export async function crmRbPurge(rfqId,label){
  const typed=prompt('Permanently delete '+label+' and its Quotation(s)? This CANNOT be undone.\n\nType DELETE to confirm:');
  if(typed!=='DELETE'){if(typed!==null)toast('Confirmation did not match.','info');return;}
  try{await api('/api/crm/recycle-bin/'+rfqId,{method:'DELETE'});toast('Permanently deleted.','ok');renderCrmRecycleBin();}
  catch(e){toast(e.message,'err');}
}

/* ================= CRM: Quotations Recycle Bin (separate from RFQ's) ================= */
export async function renderCrmQuotationRecycleBin(){
  const c=document.getElementById('content');
  c.innerHTML='<div class="card"><div class="card-h">'+
   '<button class="btn ghost small" onclick="go(\'crm_quotations\')">‹ Quotations</button>'+
   '<span style="margin-left:8px;font-weight:700">Recycle Bin</span>'+
   '<span class="hint" style="font-weight:400;margin-left:8px">— deleted Quotations. Restore, or delete permanently.</span></div>'+
   '<div class="card-b"><div id="crm-qrb-list" class="tblwrap"><div class="empty">Loading…</div></div></div></div>';
  try{
    const rows=await api('/api/crm/quotations-recycle-bin');
    const el=document.getElementById('crm-qrb-list');
    el.innerHTML=rows.length
     ?'<table><thead><tr><th>Quotation No.</th><th>Customer</th><th>Subject</th><th>Status</th><th>Deleted</th><th class="no-print"></th></tr></thead><tbody>'+
       rows.map(r=>'<tr><td><b>'+esc(r.quotationNo||'—')+'</b></td><td>'+esc(r.customerName||'')+'</td><td>'+esc(r.subject||'')+'</td><td>'+esc(r.status||'')+'</td><td>'+esc(String(r.deletedAt||'').slice(0,16).replace('T',' '))+'</td>'+
        '<td class="no-print"><button class="btn ghost small" onclick="crmQrbRestore('+r.id+')">Restore</button> <button class="btn ghost small" style="color:#b42318" onclick="crmQrbPurge('+r.id+',\''+esc(r.quotationNo||'').replace(/\x27/g,"")+'\')">Delete permanently</button></td></tr>').join('')+
      '</tbody></table>'
     :'<div class="empty">Recycle Bin is empty.</div>';
  }catch(e){const el=document.getElementById('crm-qrb-list');if(el)el.innerHTML='<div class="empty">Failed to load: '+esc(e.message)+'</div>';}
}
export async function crmQrbRestore(id){
  try{await api('/api/crm/quotations-recycle-bin/restore',{method:'POST',body:JSON.stringify({id})});toast('Restored.','ok');renderCrmQuotationRecycleBin();}
  catch(e){toast(e.message,'err');}
}
export async function crmQrbPurge(id,label){
  const typed=prompt('Permanently delete Quotation '+label+'? This CANNOT be undone.\n\nType DELETE to confirm:');
  if(typed!=='DELETE'){if(typed!==null)toast('Confirmation did not match.','info');return;}
  try{await api('/api/crm/quotations-recycle-bin/'+id,{method:'DELETE'});toast('Permanently deleted.','ok');renderCrmQuotationRecycleBin();}
  catch(e){toast(e.message,'err');}
}
