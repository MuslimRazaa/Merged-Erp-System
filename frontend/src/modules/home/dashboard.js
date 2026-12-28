import { fmt, lsGet, today } from '../core/storage.js';
import { coll } from '../crm/services.js';
import { glCo, glData, glTypeTotals } from '../accounting/ledger.js';

/* ================================================================
   DASHBOARD
   ================================================================ */
export function renderDashboard(){
  const g=glData(),c=glCo(g),t=c?glTypeTotals(g,c):null;
  const inv=coll('invoices'),ncr=coll('ncrs'),cal=coll('calibrations'),emp=coll('employees'),lib=lsGet('ir_library',[]);
  const ar=inv.filter(r=>['Issued','Partially paid','Overdue'].includes(r.status)).reduce((s,r)=>s+(+r.amount||0)+(+r.tax||0),0);
  const kpis=[
   {l:'Outstanding AR',n:fmt(ar)},
   ...(c?[{l:'Net income — '+c.code+' ('+c.cur+')',n:fmt(t.Income-t.Expense)}]:[]),
   {l:'Open NCRs',n:ncr.filter(r=>r.status!=='Closed').length,warn:ncr.some(r=>r.status!=='Closed')},
   {l:'Calibration overdue',n:cal.filter(r=>r.status==='Overdue').length,warn:cal.some(r=>r.status==='Overdue')},
   {l:'Active employees',n:emp.filter(r=>r.status==='Active').length},
   {l:'Saved inspection reports',n:lib.length}];
  const quick=[['crm_customers','Customers'],['crm_rfqs','RFQs'],['m_leads','Leads'],['m_invoices','Invoices'],['m_purchaseorders','Purchase Orders'],['m_items','Item Master'],['m_assets','Assets'],['hr_employees','Employees'],['m_ncrs','NCR / CAPA'],['m_audits','Audits'],['gl_je','Journal Entry'],['insp_report','Inspection Report'],['m_calibrations','M&TE Register']];
  document.getElementById('content').innerHTML=
  '<div class="kpis">'+kpis.map(x=>'<div class="kpi"><span>'+x.l+'</span><b'+(x.warn?' class="warn"':'')+'>'+x.n+'</b></div>').join('')+'</div>'+
  '<div class="card"><div class="card-h">Quick actions</div><div class="card-b"><div class="fgrid">'+
  quick.map(q=>'<button class="btn ghost" style="justify-content:center" onclick="go(\''+q[0]+'\')">'+q[1]+'</button>').join('')+'</div></div></div>'+
  '<div class="card"><div class="card-h">Compliance snapshot — ISO 9001 / 14001 / 45001 · API Q2 · ISO 17020 / 17025 · ISO 27001</div><div class="card-b tblwrap">'+complianceSnapshot()+'</div></div>';
}
// A record's Standard(s) field holds one or several standards, comma-joined
// ("ISO 9001, ISO 14001"); it counts once under every standard it names.
export function stdList(r){return String(r.std||'').split(',').map(x=>x.trim()).filter(Boolean);}
export function complianceSnapshot(){
  const docs=coll('docs'),audits=coll('audits'),ncrs=coll('ncrs'),risks=coll('risks'),tr=coll('trainings');
  const stds=['ISO 9001','ISO 14001','ISO 45001','API Q2','ISO 17020','ISO 17025','ISO 27001'];
  const yr=String(new Date().getFullYear());
  const openRisks=risks.filter(r=>r.status!=='Closed'&&r.status!=='Accepted');
  const noStdRisks=openRisks.filter(r=>!stdList(r).some(x=>stds.includes(x))).length;
  return '<table><thead><tr><th>Standard</th><th class="num">Approved docs</th><th class="num">Audits (year)</th><th class="num">Open NCRs</th><th class="num">Open risks</th></tr></thead><tbody>'+
  stds.map(s=>{
    const d=docs.filter(r=>stdList(r).includes(s)&&r.status==='Approved').length;
    // an older audit saved as "Integrated" covered every standard
    const a=audits.filter(r=>(stdList(r).includes(s)||r.std==='Integrated')&&String(r.date||'').slice(0,4)===yr).length;
    const n=ncrs.filter(r=>stdList(r).includes(s)&&r.status!=='Closed').length;
    const rk=openRisks.filter(r=>stdList(r).includes(s)).length;
    return '<tr><td><b>'+s+'</b></td><td class="num">'+d+'</td><td class="num">'+a+'</td><td class="num'+(n?'" style="color:var(--rose);font-weight:700':'')+'">'+n+'</td><td class="num">'+rk+'</td></tr>';}).join('')+
  '</tbody></table><div class="hint">Expired training certificates: '+tr.filter(r=>r.status==='Expired').length+' · Docs due for review in 30 days: '+docs.filter(r=>r.review&&r.review<=today(new Date(Date.now()+30*864e5))&&r.status==='Approved').length+
  (noStdRisks?' · Open risks with no standard set: '+noStdRisks:'')+'</div>';
}
