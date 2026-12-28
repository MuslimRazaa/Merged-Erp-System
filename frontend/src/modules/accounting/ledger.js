import { closeModal, esc, fmt, lsGet, lsSet, openModal, toast, today, uid } from '../core/storage.js';
import { route } from '../core/navigation.js';
import { api, editId } from '../core/auth.js';
import { coll, recRemoveLocal, recUpsertLocal } from '../crm/services.js';
import { recPull } from '../core/records.js';
import { expBtns } from '../core/export.js';
import { render } from '../core/router.js';

/* ================================================================
   ACCOUNTING — multi-company / multi-currency double-entry GL.
   Server-backed (erp_records, same engine Item Master etc. use) via three
   modules — glcompanies (each company's own chart of accounts lives
   EMBEDDED in its own record, same shape as before), glcurrencies (global,
   shared across companies) and gljournals (one record per posted entry).
   Used to be ONE JSON blob in localStorage ('gl') — invisible to every
   sign-in but whichever single browser entered it; glMigrateOldLocal()
   below rescues anything already sitting in a browser's old 'gl' key the
   first time this module loads after the fix, same rescue pattern as
   Item Master's old localStorage attachments.
   ================================================================ */
// 1-Link member bank codes (HBL Pay Business Banking platform) — used by
// the Payroll / Slips "HBL → IBFT" bank disbursement export to turn each
// employee's free-text Bank Name on file into the numeric code the bank's
// own upload format expects. Also shown as a reference table on the
// Accounting → "Purpose & Bank Codes" tab. Source: "Bank Codes List.pdf"
// supplied by the user, Oct 2026.
export const HBL_BANK_CODES=[
 ['054','Habib Bank Ltd/Konnect'],['095','Advans Microfinance Bank Ltd'],['031','Al Baraka Islamic Bank Limited'],
 ['014','Allied Bank Limited'],['011','Apna Microfinance Bank'],['017','Askari Bank Limited'],
 ['053','Bank Alfalah Limited'],['023','Bank Al Habib Limited'],['021','Bank Islami Pakistan Limited'],
 ['061','Bank Of Khyber'],['083','Bank Of Punjab'],['013','Dubai Islamic Bank Limited'],
 ['060','Faysal Bank Limited'],['091','Finca Microfinance Bank'],['106','FINJA Emi Bank'],
 ['092','First Women Bank Limited'],['064','Habib Metropolitan Bank Ltd'],['101','HBL Microfinance Bank/FirstPay'],
 ['094','ICBC'],['018','JS Bank Limited'],['102','Khushhali Microfinance Bank Ltd'],
 ['062','MCB Bank Limited'],['097','MCB Islamic Banking'],['089','Meezan Bank Ltd'],
 ['093','Mobilink Microfinance Bank Ltd/Jazz Cash'],['070','National Bank Pakistan'],['104','NayaPay'],
 ['096','NRSP Microfinance Bank Ltd'],['0091','PayMax'],['107','SadaPay'],
 ['028','SAMBA Bank'],['066','Silk Bank Limited'],['043','Sindh Bank Limited'],
 ['085','Soneri Bank Limited'],['038','Standard Chartered Bank'],['081','Summit Bank'],
 ['105','TAG'],['019','Easypaisa / Telenor Microfinance Bank'],['090','UBank / UPaisa'],
 ['086','United Bank Limited'],['0092','Zarai Taraqiati Bank Limited'],
];
// Common short names/abbreviations an employee's free-text Bank Name field
// might actually contain, mapped to the exact official name above — tried
// FIRST (exact alias match) before falling back to fuzzy substring
// matching against the official names themselves.
export const HBL_BANK_ALIASES={
 'hbl':'Habib Bank Ltd/Konnect','habib bank':'Habib Bank Ltd/Konnect','konnect':'Habib Bank Ltd/Konnect',
 'al baraka':'Al Baraka Islamic Bank Limited','abl':'Allied Bank Limited','allied bank':'Allied Bank Limited',
 'askari':'Askari Bank Limited','bank alfalah':'Bank Alfalah Limited','alfalah':'Bank Alfalah Limited',
 'al habib':'Bank Al Habib Limited','bank al habib':'Bank Al Habib Limited','bankislami':'Bank Islami Pakistan Limited',
 'bank islami':'Bank Islami Pakistan Limited','bop':'Bank Of Punjab','bank of punjab':'Bank Of Punjab',
 'bok':'Bank Of Khyber','bank of khyber':'Bank Of Khyber','dib':'Dubai Islamic Bank Limited',
 'dubai islamic':'Dubai Islamic Bank Limited','faysal':'Faysal Bank Limited','js bank':'JS Bank Limited',
 'mcb islamic':'MCB Islamic Banking','mcb':'MCB Bank Limited','meezan':'Meezan Bank Ltd',
 'jazzcash':'Mobilink Microfinance Bank Ltd/Jazz Cash','jazz cash':'Mobilink Microfinance Bank Ltd/Jazz Cash',
 'mobilink':'Mobilink Microfinance Bank Ltd/Jazz Cash','nbp':'National Bank Pakistan','national bank':'National Bank Pakistan',
 'samba':'SAMBA Bank','silkbank':'Silk Bank Limited','silk bank':'Silk Bank Limited','sindh bank':'Sindh Bank Limited',
 'soneri':'Soneri Bank Limited','scb':'Standard Chartered Bank','standard chartered':'Standard Chartered Bank',
 'telenor':'Easypaisa / Telenor Microfinance Bank','easypaisa':'Easypaisa / Telenor Microfinance Bank',
 'ubl':'United Bank Limited','united bank':'United Bank Limited','ztbl':'Zarai Taraqiati Bank Limited',
 'habib metro':'Habib Metropolitan Bank Ltd','hmb':'Habib Metropolitan Bank Ltd','icbc':'ICBC',
};
export function hblNorm(s){return String(s||'').toLowerCase().replace(/\b(limited|ltd|bank|the)\b/g,'').replace(/[^a-z0-9]+/g,' ').trim();}
// Returns {code,name} for the best match, or null if nothing matches —
// callers must handle null explicitly (flag it, never silently guess a
// wrong bank code on a real money-transfer file).
export function hblBankCodeFor(bankNameText){
  const raw=String(bankNameText||'').trim().toLowerCase();
  if(!raw)return null;
  if(HBL_BANK_ALIASES[raw]){const name=HBL_BANK_ALIASES[raw];const hit=HBL_BANK_CODES.find(b=>b[1]===name);return hit?{code:hit[0],name:hit[1]}:null;}
  const n=hblNorm(bankNameText);
  if(!n)return null;
  for(const [alias,name] of Object.entries(HBL_BANK_ALIASES)){if(n===hblNorm(alias)){const hit=HBL_BANK_CODES.find(b=>b[1]===name);if(hit)return {code:hit[0],name:hit[1]};}}
  let best=null,bestLen=0;
  for(const [code,name] of HBL_BANK_CODES){
    const bn=hblNorm(name);
    if((n.includes(bn)||bn.includes(n))&&bn.length>bestLen){best={code,name};bestLen=bn.length;}
  }
  return best;
}
// HBL Pay Business Banking "Purpose of Payment" codes — Payroll's IBFT
// export always uses 021 (Salary) per the user's instruction; the rest are
// kept here purely as an on-screen reference (Accounting → "Purpose & Bank
// Codes" tab) since some OTHER payment type might need a different code
// one day. Source: "Purpose_of_Payment_User_Guide_HBL_Pay_Business_Banking.pdf".
export const HBL_PURPOSE_CODES=[
 ['011','Vendor and Supply Payments'],['012','Employee Salary Payment'],['013','Employee Compensation'],
 ['014','Pension Payment'],['015','Miscellaneous expense'],['016','Loan Payment'],
 ['017','Charity, Donations and Aid'],['018','Fund Management'],['019','Consultant Payments'],
 ['020','Procurement of Raw Goods'],['022','Logistics'],['023','Rental and Lease Payments'],
 ['024','Insurance Premium and Claim Settlements'],['025','Coupon'],['026','Treasury Payments'],
 ['028','Custom Duties and Taxes'],['029','Dividends'],['032','Payment to Growers and Farmers'],
 ['034','Merchant Payment'],['035','POS Merchant Settlement'],['036','Fund investment'],
 ['037','Bill Payment'],['038','Educational Payment'],['039','Credit Card Payments'],
 ['040','Subscription / Membership Fee / Rental Payments'],['041','Travelling'],['030','Corporate Payment'],
 ['033','Government Payments'],['027','Dividends'],['031','Vendor Payments'],
 ['021','Salary'],['042','Research and Development Service'],['043','Freight on Import and Export'],
 ['044','Refunds, Reversals on IPO Subscriptions'],['045','Loan Repayment and Settlement'],['046','Remittance Payment for other Bank Account holders'],
];
export const HBL_SALARY_PURPOSE_CODE='021'; // "Salary" — per the user's explicit instruction, not "012 Employee Salary Payment"
export const DEF_COA=[['1000','Cash & Bank','Asset'],['1100','Accounts Receivable','Asset'],['1200','Inventory','Asset'],
 ['1500','Fixed Assets','Asset'],['1510','Accumulated Depreciation','Asset'],
 ['2000','Accounts Payable','Liability'],['2100','Accrued Expenses','Liability'],['2200','Taxes Payable','Liability'],['2500','Loans Payable','Liability'],
 ['3000','Share Capital','Equity'],['3100','Retained Earnings','Equity'],
 ['4000','Inspection Services Revenue','Income'],['4100','Calibration Revenue','Income'],['4200','Rental & Other Income','Income'],['4900','FX Gain','Income'],
 ['5000','Direct Cost of Services','Expense'],['5100','Salaries & Wages','Expense'],['5200','Rent & Utilities','Expense'],
 ['5300','Consumables & Supplies','Expense'],['5400','Depreciation Expense','Expense'],['5500','Travel & Transport','Expense'],['5900','FX Loss','Expense'],['5950','Bank Charges','Expense']];
export const GL_DEF_CURRENCIES=[{code:'USD',name:'US Dollar',rate:1},{code:'AED',name:'UAE Dirham',rate:0.2723},{code:'EUR',name:'Euro',rate:1.09},{code:'GBP',name:'Pound Sterling',rate:1.27},{code:'SAR',name:'Saudi Riyal',rate:0.2667},{code:'PKR',name:'Pakistani Rupee',rate:0.0036}];
// activeCo is a per-browser UI preference (which company you're currently
// looking at) — deliberately NOT synced, so different people can browse
// different companies at once without fighting over one shared value.
export function glData(){
  const companies=coll('glcompanies'),currencies=coll('glcurrencies'),journals=coll('gljournals');
  let activeCo=lsGet('gl_activeco',null);
  if(!activeCo||!companies.some(c=>c.id===activeCo))activeCo=companies[0]?companies[0].id:null;
  return {companies,currencies,journals,activeCo};
}
export function glSetActive(id){lsSet('gl_activeco',id);}
export function glCo(g){return g.companies.find(c=>c.id===g.activeCo)||g.companies[0];}
export function glCur(g,code){return g.currencies.find(c=>c.code===code);}
export function fxCross(g,from,to){const f=glCur(g,from),t=glCur(g,to);if(!f||!t||!t.rate)return 1;return f.rate/t.rate;}
export function jeLabel(j){return 'JE-'+String(j.jeno||0).padStart(5,'0');}
export function glBalances(g,coId){
  const map={};
  g.journals.filter(j=>j.co===coId).forEach(j=>j.lines.forEach(l=>{
    if(!map[l.acct])map[l.acct]={dr:0,cr:0};
    map[l.acct].dr+=l.dr*j.rate;map[l.acct].cr+=l.cr*j.rate;}));
  return map;
}
export function glTypeTotals(g,c){
  const bal=glBalances(g,c.id);const t={Asset:0,Liability:0,Equity:0,Income:0,Expense:0};
  c.coa.forEach(a=>{const b=bal[a.code];if(!b)return;
    t[a.type]+=(a.type==='Asset'||a.type==='Expense')?b.dr-b.cr:b.cr-b.dr;});
  return t;
}
export function coPicker(g){
  return '<div class="field" style="max-width:340px;margin-bottom:14px"><label>Active company</label><select onchange="glSetActive(this.value);render()">'+
    g.companies.map(c=>'<option value="'+c.id+'"'+(c.id===g.activeCo?' selected':'')+'>'+esc(c.code)+' — '+esc(c.name)+' ('+c.cur+')</option>').join('')+'</select></div>';
}
// One-time rescue of whatever's sitting in the OLD single-blob 'gl'
// localStorage key (companies with their embedded coa, currencies,
// journals) — uploaded via the same INSERT-IGNORE-safe /import endpoint
// recMigrateLocal() already uses elsewhere, so running it twice (or from
// two different browsers that both had local data) never duplicates.
// In-flight guard (same idea as recPull()'s REC_BUSY) — glEnsure() runs on
// every render() of a gl_* route, and render() can fire multiple times in
// quick succession (e.g. a reload immediately followed by navigation).
// Without this, two overlapping calls both see the 'glmig2' flag as not-yet-
// set (it's only written at the very end, after several awaited uploads)
// and BOTH re-run the whole migration, posting every old journal entry
// twice with two different fresh uid()s. Caching the in-flight promise
// means the second caller just awaits the first call's own result instead
// of starting a second one.
export let GL_MIGRATE_PROMISE=null;
export function glMigrateOldLocal(){
  if(lsGet('glmig2',false))return Promise.resolve();
  if(GL_MIGRATE_PROMISE)return GL_MIGRATE_PROMISE;
  GL_MIGRATE_PROMISE=(async()=>{
    const old=lsGet('gl',null);
    try{
      if(old&&old.companies&&old.companies.length){
        const companies=old.companies.map(c=>({id:c.id,code:c.code,name:c.name,cur:c.cur,notes:c.notes||'',coa:c.coa||[]}));
        await api('/api/records/glcompanies/import',{method:'POST',body:JSON.stringify({records:companies})});
        if(old.currencies&&old.currencies.length){
          const currencies=old.currencies.map(x=>({id:x.code,code:x.code,name:x.name,rate:x.rate}));
          await api('/api/records/glcurrencies/import',{method:'POST',body:JSON.stringify({records:currencies})});
        }
        if(old.journals&&old.journals.length){
          // Deterministic id (derived from the OLD entry's own co+id, not a
          // fresh uid()) so a retried/interrupted migration — e.g. the
          // browser closed between this import call succeeding and the
          // 'glmig2' flag being written — lands on the SAME id next time
          // and the server's INSERT IGNORE naturally no-ops it, rather than
          // posting the same old entry again under a new random id.
          const journals=old.journals.map((j,i)=>{
            const m=/^JE-0*(\d+)$/.exec(j.id);
            const safeOld=String(j.id||i).replace(/[^A-Za-z0-9_-]/g,'');
            return {id:('mig'+(j.co||'nc')+'_'+safeOld).slice(0,64),jeno:m?+m[1]:i+1,co:j.co,date:j.date,ref:j.ref,memo:j.memo,cur:j.cur,rate:j.rate,lines:j.lines};
          });
          await api('/api/records/gljournals/import',{method:'POST',body:JSON.stringify({records:journals})});
        }
        if(lsGet('gl_activeco',null)==null)lsSet('gl_activeco',old.activeCo||companies[0].id);
      }
      lsSet('glmig2',true);
    }catch(e){console.warn('Accounting migrate failed:',e.message);} // don't set the flag — retry next visit
    finally{GL_MIGRATE_PROMISE=null;}
  })();
  return GL_MIGRATE_PROMISE;
}
// Makes sure the standard currency list exists even on a brand-new install
// that never had any local data to migrate — otherwise "Add company" would
// have no base currency to offer. Also INSERT-IGNORE-safe, and same
// in-flight guard as above.
export let GL_CURSEED_PROMISE=null;
export function glEnsureDefaultCurrencies(){
  if(lsGet('glcurseed',false))return Promise.resolve();
  if(GL_CURSEED_PROMISE)return GL_CURSEED_PROMISE;
  GL_CURSEED_PROMISE=(async()=>{
    try{
      await api('/api/records/glcurrencies/import',{method:'POST',body:JSON.stringify({records:GL_DEF_CURRENCIES.map(x=>({id:x.code,...x}))})});
      lsSet('glcurseed',true);
    }catch(e){/* retry next visit */}
    finally{GL_CURSEED_PROMISE=null;}
  })();
  return GL_CURSEED_PROMISE;
}
export function glEnsure(){
  glMigrateOldLocal().then(()=>glEnsureDefaultCurrencies()).then(()=>{
    Promise.all(['glcompanies','glcurrencies','gljournals'].map(k=>recPull(k))).then(results=>{
      if(results.some(Boolean)&&route.startsWith('gl_')&&!editId)render();
    });
  });
}
export function glEmptyState(msg,btn){
  document.getElementById('content').innerHTML='<div class="card"><div class="card-h">Accounting</div><div class="card-b"><div class="empty">'+esc(msg)+'</div>'+(btn||'')+'</div></div>';
}
/* ---- small shared Add/Edit form modal (Company / Currency / Account) ---- */
export function glFormShow(title,bodyHtml,onSave){
  document.getElementById('glform-title').textContent=title;
  document.getElementById('glform-body').innerHTML=bodyHtml;
  document.getElementById('glform-err').style.display='none';
  document.getElementById('glform-save-btn').onclick=onSave;
  openModal('glformmodal');
}
export function glFormErr(msg){const el=document.getElementById('glform-err');el.textContent=msg;el.style.display='block';}
/* ---- companies ---- */
export function renderGlCompanies(){
  const g=glData();
  if(!g.companies.length)return glEmptyState('No companies yet.','<button class="btn" onclick="glCoOpen(null)">+ Add your first company</button>');
  document.getElementById('content').innerHTML=coPicker(g)+
  '<div class="card"><div class="card-h">Companies<span class="sp"></span><button class="btn" onclick="glCoOpen(null)">+ Add company</button></div><div class="card-b tblwrap">'+
  '<table><thead><tr><th>Code</th><th>Name</th><th>Base currency</th><th>Notes</th><th class="num">Accounts</th><th class="num">Entries</th><th></th></tr></thead><tbody>'+
  g.companies.map(c=>'<tr><td class="num">'+esc(c.code)+'</td><td><b>'+esc(c.name)+'</b></td><td><span class="pill b">'+c.cur+'</span></td><td>'+esc(c.notes||'')+'</td><td class="num">'+c.coa.length+'</td><td class="num">'+g.journals.filter(j=>j.co===c.id).length+'</td><td style="white-space:nowrap"><button class="btn ghost small" onclick="glCoOpen(\''+c.id+'\')">Edit</button> <button class="del" onclick="glCoDel(\''+c.id+'\')">✕</button></td></tr>').join('')+
  '</tbody></table><div class="hint">Each company keeps its own chart of accounts and ledger in its own base currency. New companies start with the standard COA.</div></div></div>';
}
export function glCoOpen(id){
  const g=glData();
  const c=id?g.companies.find(x=>x.id===id):null;
  if(!g.currencies.length){alert('No currencies set up yet — that should not happen; reload the page and try again.');return;}
  glFormShow(c?'Edit company':'Add company',
   '<div class="fgrid">'+
   '<div class="field"><label>Code</label><input id="glf-code" value="'+esc(c?c.code:'')+'" placeholder="e.g. PT-KSA"></div>'+
   '<div class="field"><label>Name</label><input id="glf-name" value="'+esc(c?c.name:'')+'" placeholder="Company legal name"></div>'+
   '<div class="field"><label>Base currency</label><select id="glf-cur">'+g.currencies.map(x=>'<option'+((c?c.cur:'USD')===x.code?' selected':'')+'>'+x.code+'</option>').join('')+'</select></div>'+
   '<div class="field full"><label>Notes</label><input id="glf-notes" value="'+esc(c?c.notes||'':'')+'"></div>'+
   '</div>',
   ()=>glCoSave(id));
}
export async function glCoSave(id){
  const code=document.getElementById('glf-code').value.trim();
  const name=document.getElementById('glf-name').value.trim();
  const cur=document.getElementById('glf-cur').value;
  const notes=document.getElementById('glf-notes').value.trim();
  if(!code||!name)return glFormErr('Code and Name are required.');
  const g=glData();
  if(g.companies.some(c=>c.code.toLowerCase()===code.toLowerCase()&&c.id!==id))return glFormErr('A company with this code already exists.');
  try{
    let saved;
    if(id){
      const existing=g.companies.find(c=>c.id===id);
      saved=await api('/api/records/glcompanies/'+encodeURIComponent(id),{method:'PUT',body:JSON.stringify({...existing,code,name,cur,notes})});
    }else{
      saved=await api('/api/records/glcompanies',{method:'POST',body:JSON.stringify({id:uid(),code,name,cur,notes,coa:DEF_COA.map(a=>({code:a[0],name:a[1],type:a[2]}))})});
      glSetActive(saved.id);
    }
    recUpsertLocal('glcompanies',saved);
    closeModal('glformmodal');render();toast('Saved.','ok');
  }catch(e){glFormErr(e.message);}
}
export async function glCoDel(id){
  const g=glData();
  if(g.companies.length<2){alert('At least one company is required.');return;}
  const entries=g.journals.filter(j=>j.co===id);
  if(entries.length&&!confirm('Company has '+entries.length+' journal entries. Delete company AND entries?'))return;
  try{
    for(const j of entries){await api('/api/records/gljournals/'+encodeURIComponent(j.id),{method:'DELETE'});recRemoveLocal('gljournals',j.id);}
    await api('/api/records/glcompanies/'+encodeURIComponent(id),{method:'DELETE'});
    recRemoveLocal('glcompanies',id);
    if(g.activeCo===id){const left=coll('glcompanies');glSetActive(left[0]?left[0].id:null);}
    render();toast('Company deleted.','ok');
  }catch(e){toast('NOT deleted — '+e.message,'err');}
}
/* ---- fx ---- */
export function renderGlFx(){
  const g=glData(),c=glCo(g);
  document.getElementById('content').innerHTML=
  '<div class="card"><div class="card-h">Currencies &amp; exchange rates<span class="sp"></span><button class="btn" onclick="glFxOpen(null)">+ Add currency</button></div><div class="card-b tblwrap">'+
  '<table><thead><tr><th>Code</th><th>Name</th><th class="num">USD per 1 unit</th>'+(c?'<th>Cross to '+c.cur+'</th>':'')+'<th></th></tr></thead><tbody>'+
  g.currencies.map(x=>'<tr><td><b>'+x.code+'</b></td><td>'+esc(x.name)+'</td>'+
   '<td class="num"><input type="number" step="0.000001" value="'+x.rate+'" style="width:110px;text-align:right;border:1px solid var(--line);border-radius:7px;padding:5px 8px"'+(x.code==='USD'?' disabled':'')+' onchange="glFxRateChange(\''+x.code+'\',this)"></td>'+
   (c?'<td class="num">1 '+x.code+' = '+(+fxCross(g,x.code,c.cur).toFixed(4))+' '+c.cur+'</td>':'')+
   '<td>'+(x.code!=='USD'?'<button class="del" onclick="glFxDel(\''+x.code+'\')">✕</button>':'')+'</td></tr>').join('')+
  '</tbody></table><div class="hint">All rates stored against USD. Cross rates derive automatically. Journal entries capture the rate at posting time — history never restates.</div></div></div>';
}
export async function glFxRateChange(code,el){
  const rate=parseFloat(el.value)||0;
  const g=glData();const x=g.currencies.find(y=>y.code===code);if(!x)return;
  try{const saved=await api('/api/records/glcurrencies/'+encodeURIComponent(code),{method:'PUT',body:JSON.stringify({...x,rate})});recUpsertLocal('glcurrencies',saved);}
  catch(e){toast('Rate NOT saved — '+e.message,'err');el.value=x.rate;}
}
export function glFxOpen(code){
  const g=glData();
  const x=code?g.currencies.find(c=>c.code===code):null;
  glFormShow(x?'Edit currency':'Add currency',
   '<div class="fgrid">'+
   '<div class="field"><label>ISO code</label><input id="glf-code" value="'+esc(x?x.code:'')+'" placeholder="e.g. QAR"'+(x?' disabled':'')+'></div>'+
   '<div class="field"><label>Name</label><input id="glf-name" value="'+esc(x?x.name:'')+'" placeholder="Currency name"></div>'+
   '<div class="field"><label>USD per 1 unit</label><input id="glf-rate" type="number" step="0.000001" value="'+(x?x.rate:'')+'"></div>'+
   '</div>',
   ()=>glFxSave(code));
}
export async function glFxSave(code){
  const newCode=code||document.getElementById('glf-code').value.trim().toUpperCase();
  const name=document.getElementById('glf-name').value.trim();
  const rate=parseFloat(document.getElementById('glf-rate').value);
  if(!newCode||!name||!(rate>0))return glFormErr('Code, name and a positive rate are required.');
  const g=glData();
  if(!code&&g.currencies.some(c=>c.code===newCode))return glFormErr(newCode+' already exists.');
  try{
    const saved=await api('/api/records/glcurrencies'+(code?'/'+encodeURIComponent(code):''),{method:code?'PUT':'POST',body:JSON.stringify({id:newCode,code:newCode,name,rate})});
    recUpsertLocal('glcurrencies',saved);
    closeModal('glformmodal');render();toast('Saved.','ok');
  }catch(e){glFormErr(e.message);}
}
export async function glFxDel(code){
  const g=glData();
  if(g.companies.some(c=>c.cur===code)){alert('A company uses '+code+' as base.');return;}
  try{await api('/api/records/glcurrencies/'+encodeURIComponent(code),{method:'DELETE'});recRemoveLocal('glcurrencies',code);render();}
  catch(e){toast('NOT deleted — '+e.message,'err');}
}
/* ---- coa ---- */
export function renderGlCoa(){
  const g=glData(),c=glCo(g);
  if(!c)return glEmptyState('No companies yet.','<button class="btn" onclick="glCoOpen(null)">+ Add your first company</button>');
  const bal=glBalances(g,c.id);
  document.getElementById('content').innerHTML=coPicker(g)+
  '<div class="card"><div class="card-h">Chart of accounts — '+esc(c.code)+'<span class="sp"></span><button class="btn" onclick="glCoaOpen()">+ Add account</button></div><div class="card-b tblwrap">'+
  '<table><thead><tr><th>Code</th><th>Account</th><th>Type</th><th class="num">Balance ('+c.cur+')</th><th></th></tr></thead><tbody>'+
  c.coa.map(a=>{const b=bal[a.code]||{dr:0,cr:0};const net=(a.type==='Asset'||a.type==='Expense')?b.dr-b.cr:b.cr-b.dr;
   return '<tr><td class="num">'+a.code+'</td><td>'+esc(a.name)+'</td><td><span class="pill b">'+a.type+'</span></td><td class="num">'+fmt(net)+'</td><td><button class="del" onclick="glCoaDel(\''+a.code+'\')">✕</button></td></tr>';}).join('')+
  '</tbody></table></div></div>';
}
export function glCoaOpen(){
  glFormShow('Add account',
   '<div class="fgrid">'+
   '<div class="field"><label>Account code</label><input id="glf-code" placeholder="e.g. 5600"></div>'+
   '<div class="field"><label>Account name</label><input id="glf-name" placeholder="e.g. Marketing Expense"></div>'+
   '<div class="field"><label>Type</label><select id="glf-type"><option>Asset</option><option>Liability</option><option>Equity</option><option>Income</option><option selected>Expense</option></select></div>'+
   '</div>',
   glCoaSave);
}
export async function glCoaSave(){
  const code=document.getElementById('glf-code').value.trim();
  const name=document.getElementById('glf-name').value.trim();
  const type=document.getElementById('glf-type').value;
  if(!code||!name)return glFormErr('Code and name are required.');
  const g=glData(),c=glCo(g);
  if(c.coa.some(a=>a.code===code))return glFormErr('Code already exists.');
  const coa=[...c.coa,{code,name,type}].sort((a,b)=>a.code.localeCompare(b.code));
  try{
    const saved=await api('/api/records/glcompanies/'+encodeURIComponent(c.id),{method:'PUT',body:JSON.stringify({...c,coa})});
    recUpsertLocal('glcompanies',saved);
    closeModal('glformmodal');render();toast('Account added.','ok');
  }catch(e){glFormErr(e.message);}
}
export async function glCoaDel(code){
  const g=glData(),c=glCo(g);
  if(g.journals.some(j=>j.co===c.id&&j.lines.some(l=>l.acct===code))){alert('Account has postings — cannot delete.');return;}
  const coa=c.coa.filter(a=>a.code!==code);
  try{
    const saved=await api('/api/records/glcompanies/'+encodeURIComponent(c.id),{method:'PUT',body:JSON.stringify({...c,coa})});
    recUpsertLocal('glcompanies',saved);render();
  }catch(e){toast('NOT deleted — '+e.message,'err');}
}

/* ---- journal entries ---- */
export let JE_LINES=[];
export function renderGlJe(){
  const g=glData(),c=glCo(g);
  if(!c)return glEmptyState('No companies yet.','<button class="btn" onclick="glCoOpen(null)">+ Add your first company</button>');
  if(!JE_LINES.length)JE_LINES=[{acct:'',desc:'',dr:'',cr:''},{acct:'',desc:'',dr:'',cr:''}];
  document.getElementById('content').innerHTML=coPicker(g)+
  '<div class="card"><div class="card-h">New journal entry — '+esc(c.code)+' ('+c.cur+')</div><div class="card-b">'+
  '<div class="fgrid">'+
   '<div class="field"><label>Date</label><input type="date" id="je-date" value="'+today()+'"></div>'+
   '<div class="field"><label>Reference</label><input id="je-ref" placeholder="INV-001 / bank ref"></div>'+
   '<div class="field"><label>Currency</label><select id="je-cur" onchange="document.getElementById(\'je-rate\').value=(+fxCross(glData(),this.value,\''+c.cur+'\').toFixed(6))">'+g.currencies.map(x=>'<option'+(x.code===c.cur?' selected':'')+'>'+x.code+'</option>').join('')+'</select></div>'+
   '<div class="field"><label>Rate → '+c.cur+'</label><input id="je-rate" type="number" step="0.000001" value="1"></div>'+
   '<div class="field full"><label>Memo</label><input id="je-memo"></div></div>'+
  '<div style="margin-top:13px"><div class="jl jl-h"><div>Account</div><div>Line description</div><div style="text-align:right">Debit</div><div style="text-align:right">Credit</div><div></div></div>'+
  '<div id="je-lines"></div><button class="btn ghost small" onclick="JE_LINES.push({acct:\'\',desc:\'\',dr:\'\',cr:\'\'});drawJeLines()">+ Add line</button></div>'+
  '<div class="balbar bad" id="je-bal"></div>'+
  '<div class="actions"><button class="btn" id="je-post-btn" onclick="jePost()">Post entry</button><button class="btn ghost" onclick="JE_LINES=[];renderGlJe()">Clear</button></div></div></div>'+
  '<div class="card"><div class="card-h">Posted entries — '+esc(c.code)+'<span class="sp"></span>'+expBtns('xt-je','journal-entries')+'</div><div class="card-b tblwrap" id="xt-je">'+glJeTable(g,c)+'</div></div>';
  drawJeLines();
}
export function drawJeLines(){
  const g=glData(),c=glCo(g);
  const opts=c.coa.map(a=>'<option value="'+a.code+'">'+a.code+' · '+esc(a.name)+'</option>').join('');
  document.getElementById('je-lines').innerHTML=JE_LINES.map((l,i)=>
   '<div class="jl">'+
   '<select onchange="JE_LINES['+i+'].acct=this.value"><option value=""></option>'+opts.replace('value="'+l.acct+'"','value="'+l.acct+'" selected')+'</select>'+
   '<input value="'+esc(l.desc)+'" oninput="JE_LINES['+i+'].desc=this.value">'+
   '<input type="number" step="0.01" style="text-align:right" value="'+esc(l.dr)+'" oninput="JE_LINES['+i+'].dr=this.value;jeBal()">'+
   '<input type="number" step="0.01" style="text-align:right" value="'+esc(l.cr)+'" oninput="JE_LINES['+i+'].cr=this.value;jeBal()">'+
   '<button class="del" onclick="JE_LINES.splice('+i+',1);drawJeLines()">✕</button></div>').join('');
  jeBal();
}
export function jeTotals(){let dr=0,cr=0;JE_LINES.forEach(l=>{dr+=parseFloat(l.dr)||0;cr+=parseFloat(l.cr)||0;});return{dr,cr};}
export function jeBal(){
  const{dr,cr}=jeTotals();const el=document.getElementById('je-bal');if(!el)return;
  const ok=dr>0&&Math.abs(dr-cr)<0.005;
  el.className='balbar '+(ok?'ok':'bad');
  el.textContent='Dr '+fmt(dr)+' / Cr '+fmt(cr)+(ok?' — balanced':' — not balanced');
}
export async function jePost(){
  const g=glData(),c=glCo(g);
  const{dr,cr}=jeTotals();
  if(!(dr>0&&Math.abs(dr-cr)<0.005)){alert('Entry must balance (debits = credits, > 0).');return;}
  if(JE_LINES.some(l=>((parseFloat(l.dr)||0)||(parseFloat(l.cr)||0))&&!l.acct)){alert('Every line with an amount needs an account.');return;}
  const btn=document.getElementById('je-post-btn');if(btn){btn.disabled=true;btn.textContent='Posting…';}
  const nextNo=g.journals.reduce((m,j)=>Math.max(m,+j.jeno||0),0)+1;
  const rec={id:uid(),jeno:nextNo,co:c.id,
    date:document.getElementById('je-date').value||today(),
    ref:document.getElementById('je-ref').value,memo:document.getElementById('je-memo').value,
    cur:document.getElementById('je-cur').value,rate:parseFloat(document.getElementById('je-rate').value)||1,
    lines:JE_LINES.filter(l=>(parseFloat(l.dr)||0)||(parseFloat(l.cr)||0)).map(l=>({acct:l.acct,desc:l.desc,dr:parseFloat(l.dr)||0,cr:parseFloat(l.cr)||0}))};
  try{
    const saved=await api('/api/records/gljournals',{method:'POST',body:JSON.stringify(rec)});
    recUpsertLocal('gljournals',saved);
    JE_LINES=[];render();toast('Entry posted — '+jeLabel(saved)+'.','ok');
  }catch(e){
    if(btn){btn.disabled=false;btn.textContent='Post entry';}
    toast('NOT posted — '+e.message,'err');
  }
}
export async function glJeDel(id){
  if(!confirm('Delete this entry?'))return;
  try{await api('/api/records/gljournals/'+encodeURIComponent(id),{method:'DELETE'});recRemoveLocal('gljournals',id);render();}
  catch(e){toast('NOT deleted — '+e.message,'err');}
}
export function glJeTable(g,c){
  const list=g.journals.filter(j=>j.co===c.id).slice().sort((a,b)=>(+a.jeno||0)-(+b.jeno||0)).reverse();
  if(!list.length)return '<div class="empty">No journal entries yet.</div>';
  return '<table><thead><tr><th>Entry</th><th>Date</th><th>Ref</th><th>Memo</th><th>Cur</th><th class="num">Rate</th><th class="num">Amount</th><th class="num">Base ('+c.cur+')</th><th class="no-print"></th></tr></thead><tbody>'+
   list.map(j=>{const amt=j.lines.reduce((s,l)=>s+l.dr,0);
    return '<tr><td><b>'+jeLabel(j)+'</b></td><td>'+j.date+'</td><td>'+esc(j.ref||'')+'</td><td>'+esc(j.memo||'')+'</td><td>'+j.cur+'</td><td class="num">'+j.rate+'</td><td class="num">'+fmt(amt)+'</td><td class="num">'+fmt(amt*j.rate)+'</td><td class="no-print"><button class="del" onclick="glJeDel(\''+j.id+'\')">✕</button></td></tr>';}).join('')+'</tbody></table>';
}
/* ---- ledger ---- */
export let glAcctSel='';
export function renderGlLedger(){
  const g=glData(),c=glCo(g);
  if(!c)return glEmptyState('No companies yet.','<button class="btn" onclick="glCoOpen(null)">+ Add your first company</button>');
  const acct=c.coa.find(a=>a.code===glAcctSel);
  let body='<div class="hint">Choose an account to view its ledger.</div>';
  if(acct){
    let run=0;const rows=[];
    g.journals.filter(j=>j.co===c.id).forEach(j=>j.lines.forEach(l=>{if(l.acct!==acct.code)return;
      const dr=l.dr*j.rate,crd=l.cr*j.rate;
      run+=(acct.type==='Asset'||acct.type==='Expense')?dr-crd:crd-dr;
      rows.push('<tr><td>'+j.date+'</td><td>'+jeLabel(j)+'</td><td>'+esc(j.ref||'')+'</td><td>'+esc(l.desc||j.memo||'')+'</td><td>'+j.cur+(j.cur!==c.cur?' @ '+j.rate:'')+'</td><td class="num">'+(dr?fmt(dr):'')+'</td><td class="num">'+(crd?fmt(crd):'')+'</td><td class="num">'+fmt(run)+'</td></tr>');}));
    body='<table><thead><tr><th>Date</th><th>Entry</th><th>Ref</th><th>Description</th><th>Cur</th><th class="num">Debit</th><th class="num">Credit</th><th class="num">Balance</th></tr></thead><tbody>'+(rows.join('')||'<tr><td colspan="8" class="empty">No postings.</td></tr>')+'</tbody></table>';
  }
  document.getElementById('content').innerHTML=coPicker(g)+
  '<div class="card"><div class="card-h">General ledger — '+esc(c.code)+'<span class="sp"></span><select style="padding:7px 10px;border:1px solid var(--line);border-radius:8px" onchange="glAcctSel=this.value;render()"><option value="">— choose account —</option>'+
  c.coa.map(a=>'<option value="'+a.code+'"'+(a.code===glAcctSel?' selected':'')+'>'+a.code+' · '+esc(a.name)+'</option>').join('')+'</select>'+expBtns('xt-led','general-ledger')+'</div><div class="card-b tblwrap" id="xt-led">'+body+'</div></div>';
}
/* ---- statements ---- */
export function renderGlTb(){
  const g=glData(),c=glCo(g);
  if(!c)return glEmptyState('No companies yet.','<button class="btn" onclick="glCoOpen(null)">+ Add your first company</button>');
  const bal=glBalances(g,c.id);
  let tdr=0,tcr=0;
  const rows=c.coa.map(a=>{const b=bal[a.code];if(!b)return '';
    const net=b.dr-b.cr;const dr=net>0?net:0,crd=net<0?-net:0;tdr+=dr;tcr+=crd;
    return '<tr><td class="num">'+a.code+'</td><td>'+esc(a.name)+'</td><td>'+a.type+'</td><td class="num">'+(dr?fmt(dr):'')+'</td><td class="num">'+(crd?fmt(crd):'')+'</td></tr>';}).join('');
  document.getElementById('content').innerHTML=coPicker(g)+
  '<div class="card"><div class="card-h">Trial balance — '+esc(c.code)+' ('+c.cur+')<span class="sp"></span>'+expBtns('xt-tb','trial-balance')+'</div><div class="card-b tblwrap" id="xt-tb">'+
  '<table><thead><tr><th>Code</th><th>Account</th><th>Type</th><th class="num">Debit</th><th class="num">Credit</th></tr></thead><tbody>'+rows+
  '<tr class="tot"><td colspan="3">TOTAL</td><td class="num">'+fmt(tdr)+'</td><td class="num">'+fmt(tcr)+'</td></tr></tbody></table>'+
  (Math.abs(tdr-tcr)<0.01?'<div class="balbar ok" style="margin-top:10px">Trial balance is in balance.</div>':'<div class="balbar bad" style="margin-top:10px">Out of balance by '+fmt(Math.abs(tdr-tcr))+'</div>')+'</div></div>';
}
export function glPlData(g,c){
  const bal=glBalances(g,c.id);
  const sec=(type,sign)=>{let tot=0;const rows=c.coa.filter(a=>a.type===type).map(a=>{const b=bal[a.code];if(!b)return'';
    const net=sign>0?b.cr-b.dr:b.dr-b.cr;tot+=net;
    return '<tr><td class="num">'+a.code+'</td><td>'+esc(a.name)+'</td><td class="num">'+fmt(net)+'</td></tr>';}).join('');
    return {rows,tot};};
  return {inc:sec('Income',1),exp:sec('Expense',-1),as:sec2(g,c,'Asset',1),li:sec2(g,c,'Liability',-1),eq:sec2(g,c,'Equity',-1)};
}
export function sec2(g,c,type,sign){
  const bal=glBalances(g,c.id);let tot=0;
  const rows=c.coa.filter(a=>a.type===type).map(a=>{const b=bal[a.code];if(!b)return'';
    const net=sign>0?b.dr-b.cr:b.cr-b.dr;tot+=net;
    return '<tr><td class="num">'+a.code+'</td><td>'+esc(a.name)+'</td><td class="num">'+fmt(net)+'</td></tr>';}).join('');
  return {rows,tot};
}
export function renderGlPl(){
  const g=glData(),c=glCo(g);
  if(!c)return glEmptyState('No companies yet.','<button class="btn" onclick="glCoOpen(null)">+ Add your first company</button>');
  const d=glPlData(g,c);
  document.getElementById('content').innerHTML=coPicker(g)+
  '<div class="card"><div class="card-h">Profit &amp; loss — '+esc(c.code)+' ('+c.cur+')<span class="sp"></span>'+expBtns('xt-pl','profit-and-loss')+'</div><div class="card-b tblwrap" id="xt-pl">'+
  '<table><thead><tr><th>Code</th><th>Account</th><th class="num">Amount</th></tr></thead><tbody>'+
  '<tr class="tot"><td colspan="3">REVENUE</td></tr>'+d.inc.rows+'<tr class="tot"><td colspan="2">Total revenue</td><td class="num">'+fmt(d.inc.tot)+'</td></tr>'+
  '<tr class="tot"><td colspan="3">EXPENSES</td></tr>'+d.exp.rows+'<tr class="tot"><td colspan="2">Total expenses</td><td class="num">'+fmt(d.exp.tot)+'</td></tr>'+
  '<tr class="tot"><td colspan="2">NET '+(d.inc.tot-d.exp.tot>=0?'PROFIT':'LOSS')+'</td><td class="num">'+fmt(d.inc.tot-d.exp.tot)+'</td></tr></tbody></table></div></div>';
}
export function renderGlBs(){
  const g=glData(),c=glCo(g);
  if(!c)return glEmptyState('No companies yet.','<button class="btn" onclick="glCoOpen(null)">+ Add your first company</button>');
  const d=glPlData(g,c);
  const ni=d.inc.tot-d.exp.tot;
  document.getElementById('content').innerHTML=coPicker(g)+
  '<div class="card"><div class="card-h">Balance sheet — '+esc(c.code)+' ('+c.cur+')<span class="sp"></span>'+expBtns('xt-bs','balance-sheet')+'</div><div class="card-b tblwrap" id="xt-bs">'+
  '<table><thead><tr><th>Code</th><th>Account</th><th class="num">Amount</th></tr></thead><tbody>'+
  '<tr class="tot"><td colspan="3">ASSETS</td></tr>'+d.as.rows+'<tr class="tot"><td colspan="2">Total assets</td><td class="num">'+fmt(d.as.tot)+'</td></tr>'+
  '<tr class="tot"><td colspan="3">LIABILITIES</td></tr>'+d.li.rows+'<tr class="tot"><td colspan="2">Total liabilities</td><td class="num">'+fmt(d.li.tot)+'</td></tr>'+
  '<tr class="tot"><td colspan="3">EQUITY</td></tr>'+d.eq.rows+
  '<tr><td class="num">—</td><td>Current period net income</td><td class="num">'+fmt(ni)+'</td></tr>'+
  '<tr class="tot"><td colspan="2">Total equity</td><td class="num">'+fmt(d.eq.tot+ni)+'</td></tr>'+
  '<tr class="tot"><td colspan="2">LIABILITIES + EQUITY</td><td class="num">'+fmt(d.li.tot+d.eq.tot+ni)+'</td></tr></tbody></table>'+
  (Math.abs(d.as.tot-(d.li.tot+d.eq.tot+ni))<0.01?'<div class="balbar ok" style="margin-top:10px">Balance sheet balances.</div>':'<div class="balbar bad" style="margin-top:10px">Difference: '+fmt(d.as.tot-(d.li.tot+d.eq.tot+ni))+'</div>')+'</div></div>';
}
export let consCur='USD';
export function renderGlCons(){
  const g=glData();
  let gt={Asset:0,Liability:0,Income:0,Expense:0};
  const rows=g.companies.map(x=>{
    const t=glTypeTotals(g,x);const r=fxCross(g,x.cur,consCur);
    gt.Asset+=t.Asset*r;gt.Liability+=t.Liability*r;gt.Income+=t.Income*r;gt.Expense+=t.Expense*r;
    return '<tr><td class="num">'+esc(x.code)+'</td><td>'+esc(x.name)+'</td><td>'+x.cur+' @ '+(+r.toFixed(4))+'</td><td class="num">'+fmt(t.Asset*r)+'</td><td class="num">'+fmt(t.Liability*r)+'</td><td class="num">'+fmt(t.Income*r)+'</td><td class="num">'+fmt(t.Expense*r)+'</td><td class="num">'+fmt((t.Income-t.Expense)*r)+'</td></tr>';}).join('');
  document.getElementById('content').innerHTML=
  '<div class="card"><div class="card-h">Consolidated group view<span class="sp"></span><select style="padding:7px 10px;border:1px solid var(--line);border-radius:8px" onchange="consCur=this.value;render()">'+
  g.currencies.map(x=>'<option'+(x.code===consCur?' selected':'')+'>'+x.code+'</option>').join('')+'</select>'+expBtns('xt-cons','consolidated-group')+'</div><div class="card-b tblwrap" id="xt-cons">'+
  '<table><thead><tr><th>Code</th><th>Company</th><th>Base → '+consCur+'</th><th class="num">Assets</th><th class="num">Liabilities</th><th class="num">Revenue</th><th class="num">Expenses</th><th class="num">Net income</th></tr></thead><tbody>'+rows+
  '<tr class="tot"><td colspan="3">GROUP TOTAL ('+consCur+')</td><td class="num">'+fmt(gt.Asset)+'</td><td class="num">'+fmt(gt.Liability)+'</td><td class="num">'+fmt(gt.Income)+'</td><td class="num">'+fmt(gt.Expense)+'</td><td class="num">'+fmt(gt.Income-gt.Expense)+'</td></tr></tbody></table>'+
  '<div class="hint">Each company converts from its base currency at the current FX table rate (period-end method). Posted entries are never restated.</div></div></div>';
}

/* Other files change these through here: an import is read-only. */
export function set_JE_LINES(v){ return JE_LINES=v; }
export function set_glAcctSel(v){ return glAcctSel=v; }
export function set_consCur(v){ return consCur=v; }
