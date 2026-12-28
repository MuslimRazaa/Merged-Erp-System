import { ASSET_ITEM_CATS, esc, fmt, toast, today } from '../core/storage.js';
import { coll } from '../crm/services.js';
import { grnStockLines, reportPull, stockAvailable, stockUnitPrice } from './stockLines.js';
import { PdfDoc } from '../pdf/engine.js';

/* ============ Stock Report (Inventory -> Stock Reports) ============
   Read-only — every Item Master item, its Current Stock Level (from
   Stock Transactions, see stockAvailable() above) and its Reorder Level
   side by side, so it's obvious at a glance which items need reordering.
   Not a saved/editable record of its own, so it isn't one of MODULES —
   just a plain computed view + a PDF export, wired into EXTRA_NAV. */
export function stockReportRows(){
  const grn=grnStockLines();
  return coll('items').filter(it=>!ASSET_ITEM_CATS.includes(it.cat)).slice().sort((a,b)=>(a.code||'').localeCompare(b.code||'')).map(it=>{
    const current=stockAvailable(it.name);
    const reorder=(it.reorder!=null&&it.reorder!=='')?+it.reorder:null;
    const up=stockUnitPrice(it);
    const received=grn.filter(l=>l.item===it.name).reduce((s,l)=>s+l.qty,0);
    return {
      code:it.code||'',desc:it.name||'',cat:it.cat||'',unit:it.unit||'',
      current,reorder,received,
      price:up?up.price:null,cur:up?up.cur:'',priceSrc:up?up.src:'',
      value:up&&current!=null?current*up.price:null,
      low:current!=null&&reorder!=null&&current<=reorder,
    };
  });
}
// Stock value added up per currency, e.g. "PKR 120,000.00 · USD 450.00".
export function stockValueTotals(rows){
  const by={};
  rows.forEach(r=>{if(r.value!=null&&r.value>0){const k=r.cur||'—';by[k]=(by[k]||0)+r.value;}});
  const parts=Object.keys(by).sort().map(k=>(k==='—'?'':k+' ')+fmt(by[k]));
  return parts.length?parts.join(' · '):'—';
}
export function renderStockReport(){
  reportPull(['items','stockmoves','purchaseorders'],'inv_stock_report',renderStockReport); // live with the latest Stock Transactions (Goods Receipts included)
  const c=document.getElementById('content');
  const rows=stockReportRows();
  const lowCount=rows.filter(r=>r.low).length;
  const numCell=(v,style)=>'<td class="num" style="'+(style||'')+'">'+v+'</td>';
  c.innerHTML='<div class="kpis">'+
   '<div class="kpi"><span>Total Items</span><b>'+rows.length+'</b></div>'+
   '<div class="kpi"><span>At / Below Reorder Level</span><b'+(lowCount?' class="warn"':'')+'>'+lowCount+'</b></div>'+
   '<div class="kpi"><span>Total Stock Value</span><b style="font-size:18px">'+esc(stockValueTotals(rows))+'</b></div>'+
   '</div>'+
   '<div class="card"><div class="card-h">Stock Report<span class="hint" style="font-weight:400"> — current stock per item, from Stock Transactions (a Goods Receipt counts its accepted qty)</span>'+
    '<span style="margin-left:auto"><button class="btn ghost" onclick="stockReportPdf()">↓ Download PDF</button></span></div>'+
   '<div class="card-b"><div class="tblwrap"><table><thead><tr><th>Item No.</th><th>Item Description</th><th>Category</th><th>UoM</th><th class="num">Received (GRN)</th><th class="num">Current Stock Level</th><th class="num">Unit Price</th><th class="num">Stock Value</th><th class="num">Reorder Level</th></tr></thead><tbody>'+
    (rows.length?rows.map(r=>'<tr'+(r.low?' style="background:#FEF2F2"':'')+'><td>'+esc(r.code)+'</td><td>'+esc(r.desc)+'</td><td>'+esc(r.cat)+'</td><td>'+esc(r.unit)+'</td>'+
      numCell(r.received?fmt(r.received):'—',r.received?'':'color:var(--faint,#98A2B3)')+
      numCell(r.current==null?'N/A':fmt(r.current),r.current==null?'color:var(--faint,#98A2B3)':r.current<0?'color:#DC2626;font-weight:700':'font-weight:600')+
      '<td class="num"'+(r.priceSrc?' title="Price from '+esc(r.priceSrc)+'"':'')+'>'+(r.price==null?'<span style="color:var(--faint,#98A2B3)">—</span>':esc(r.cur?r.cur+' ':'')+fmt(r.price))+'</td>'+
      numCell(r.value==null?'—':esc(r.cur?r.cur+' ':'')+fmt(r.value),r.value==null?'color:var(--faint,#98A2B3)':'font-weight:700')+
      numCell(r.reorder==null?'—':fmt(r.reorder))+'</tr>').join('')
     :'<tr><td colspan="9" class="empty">No items in Item Master yet.</td></tr>')+
   '</tbody></table></div></div></div>';
}
export function stockReportPdf(){
  const rows=stockReportRows();
  if(!rows.length)return toast('No items to report.','err');
  const doc=new PdfDoc({landscape:true});
  doc.header('STOCK REPORT','As of '+today()+' — total stock value: '+stockValueTotals(rows));
  doc.table(['Item No.','Item Description','Category','UoM','Received (GRN)','Current Stock Level','Unit Price','Stock Value','Reorder Level'],
   rows.map(r=>[r.code,r.desc,r.cat,r.unit,r.received?fmt(r.received):'—',r.current==null?'N/A':fmt(r.current),r.price==null?'—':(r.cur?r.cur+' ':'')+fmt(r.price),r.value==null?'—':(r.cur?r.cur+' ':'')+fmt(r.value),r.reorder==null?'—':fmt(r.reorder)]));
  doc.out('Stock-Report-'+today());
}
