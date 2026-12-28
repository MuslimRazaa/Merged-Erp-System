import { esc, lsSet } from '../core/storage.js';
import { go } from '../core/navigation.js';
import { IR, irBlank, irSchema, set_IR } from './reportSchemas.js';
import { irtFor } from './signatures.js';
import { render } from '../core/router.js';

/* ============ acceptance / rejection criteria engine ============
   Ranges per DS-1(R) 5th Ed Vol 3 (Table 3.9), API RP 7G-2, API 5CT.
   Presets by connection; user-editable per report; blank = no check. */
export const AC_PRESETS={
 '6-5/8 REG':{dim_bevel:[8.218,8.578],dim_cbdep:[0.63,null],dim_boxsrg:[0.063,null],dim_pinsrg:[0.063,null],dim_bsr:[0.80,null],dim_boxod:[8.750,9.750]},
 '4-1/2 IF':{dim_bevel:[6.375,6.625],dim_cbdep:[0.63,null],dim_boxsrg:[0.063,null],dim_pinsrg:[0.063,null],dim_bsr:[0.80,null],dim_boxod:[6.500,7.500]},
 'NC50':{dim_bevel:[7.375,7.625],dim_cbdep:[0.63,null],dim_boxsrg:[0.063,null],dim_pinsrg:[0.063,null],dim_bsr:[0.80,null],dim_boxod:[7.500,8.500]},
 '3-1/2 IF':{dim_bevel:[5.375,5.625],dim_cbdep:[0.63,null],dim_boxsrg:[0.063,null],dim_pinsrg:[0.063,null],dim_bsr:[0.80,null],dim_boxod:[5.500,6.500]}
};
export const AC_GENERIC={ut_rw:[80,null],dim_rw:[80,null],emi_wl:[null,20],dim_srg:[0.063,null]};
export function acGet(){return IR.ac||(IR.ac={});}
export function acParse(v){v=String(v==null?'':v).trim();if(!v)return null;
  const f=v.match(/^(\d+)[\s-]+(\d+)\/(\d+)$/);if(f)return +f[1]+(+f[2]/+f[3]);
  const fr=v.match(/^(\d+)\/(\d+)$/);if(fr)return +fr[1]/+fr[2];
  const n=parseFloat(v.replace(/[^0-9.\-]/g,''));return isNaN(n)?null:n;}
export function acRange(k){
  const ac=acGet();
  if(ac[k]&&(ac[k][0]!=null&&ac[k][0]!==''||ac[k][1]!=null&&ac[k][1]!==''))
    return [ac[k][0]===''?null:+ac[k][0],ac[k][1]===''?null:+ac[k][1]];
  return AC_GENERIC[k]||null;}
export function acCheck(k,val){
  const r=acRange(k);if(!r)return '';
  const n=acParse(val);if(n==null)return '';
  if(r[0]!=null&&n<r[0])return 'oor';
  if(r[1]!=null&&n>r[1])return 'oor';
  return 'inr';}
export function acApplyPreset(name){
  const p=AC_PRESETS[name];if(!p)return;
  const ac=acGet();
  Object.entries(p).forEach(([k,v])=>{ac[k]=[v[0]==null?'':v[0],v[1]==null?'':v[1]];});
  irSave();render();}
export function acClear(){IR.ac={};irSave();render();}
export function acCard(sc){
  const ac=acGet();
  const cols=[].concat(...sc.groups.map(g=>g.cols)).filter(c=>/^(dim_|ut_|emi_wl|cal_err|cal_dev|cal_hyst)/.test(c.k));
  if(!cols.length)return '';
  const presets=Object.keys(AC_PRESETS).map(p=>'<button class="btn ghost small" onclick="acApplyPreset(\''+p+'\')">'+p+'</button>').join(' ');
  return '<div class="card no-print"><div class="card-h">Acceptance / rejection criteria'+
   '<span class="sp"></span><span style="font-weight:400;font-size:12px;color:var(--mut)">DS-1\u00AE Table 3.9 presets:</span> '+presets+
   ' <button class="btn ghost small" onclick="acClear()">Clear all</button></div><div class="card-b">'+
   '<div class="hint" style="margin-bottom:8px">Set MIN / MAX per column (inches, %, or units of that column). Leave blank for no limit. Any recorded value outside the range turns <b style="color:#B91C1C">red</b> in the results table; built-in defaults: SRG \u2265 0.063", remaining wall \u2265 80%, EMI wall loss \u2264 20%.</div>'+
   '<div class="tblwrap"><table><thead><tr><th>Column</th><th style="width:110px">Min</th><th style="width:110px">Max</th><th>Basis</th></tr></thead><tbody>'+
   cols.map(c=>{const v=ac[c.k]||['',''];const gen=AC_GENERIC[c.k];
    return '<tr><td><b>'+esc(c.l)+'</b></td>'+
    '<td><input type="number" step="0.001" style="width:100px" value="'+esc(v[0])+'" oninput="acGet().'+c.k+'=[this.value,(acGet().'+c.k+'||[,\'\'])[1]||\'\'];irSave();irPaint()"></td>'+
    '<td><input type="number" step="0.001" style="width:100px" value="'+esc(v[1])+'" oninput="acGet().'+c.k+'=[(acGet().'+c.k+'||[\'\'])[0]||\'\',this.value];irSave();irPaint()"></td>'+
    '<td style="color:var(--mut);font-size:12px">'+(v[0]!==''||v[1]!==''?'Report-specific':gen?'Default ('+(gen[0]!=null?'\u2265 '+gen[0]:'')+(gen[1]!=null?' \u2264 '+gen[1]:'')+')':'\u2014')+'</td></tr>';}).join('')+
   '</tbody></table></div></div></div>';}
export function irPaint(){
  document.querySelectorAll('#xt-irit input[data-ack]').forEach(inp=>{
    inp.classList.remove('oor','inr');
    const cls=acCheck(inp.getAttribute('data-ack'),inp.value);
    if(cls)inp.classList.add(cls);});}
export function irSummary(){
  const n=IR.items.length;
  const acc=IR.items.filter(r=>r.result==='ACCEPT').length;
  const rej=IR.items.filter(r=>r.result==='REJECT').length;
  const keys=[].concat(...irSchema().groups.map(g=>g.cols.map(c=>c.k)));
  const oor=IR.items.filter(r=>keys.some(k=>acCheck(k,r[k])==='oor')).length;
  return [{n:n,l:'Items inspected'},{n:acc,l:'Accepted'},{n:rej,l:'Rejected',warn:rej>0},{n:oor,l:'Out of tolerance',warn:oor>0},{n:n-acc-rej,l:'Other / pending'}];
}
/* Whether the open report's sheet fills its equipment block from the M&TE
   card below rather than from a block of its own. */
export function irtShared(){ const t=irtFor(); return !!(t&&t.eq&&t.eq.shared); }
export function irSave(){lsSet('ir_current',IR);}
/* Leaving the form clears it, and that is all. It used to put what was
   on it to one side and offer it back in a bar above the form; the bar
   was asked to go, and with nothing able to put a held report back,
   holding one would only be a copy nobody can reach. */
export function irFormLeave(){
  set_IR(irBlank());
  lsSet('ir_current',IR);
}
/* The way out of the form, which it had none of: a report opened from the
   library could only be left by reloading the page. What has been filed is
   in the library; what has only been typed is gone, as it is on a reload. */
export function irFormCancel(){ go('insp_list'); }
export function irFillSerials(){
  const dl=document.getElementById('dl-serial');if(!dl)return;
  let serials=[];
  try{const pd=JSON.parse(localStorage.getItem('pd_data_v1')||'null');serials=(pd&&pd.tally||[]).map(t=>t.serial).filter(Boolean);}catch(e){}
  dl.innerHTML=serials.map(x=>'<option value="'+esc(x)+'">').join('');
}
