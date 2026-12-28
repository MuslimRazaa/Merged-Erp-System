import { esc } from '../core/storage.js';
import { IR } from './reportSchemas.js';
import { irNextReportNo } from './report.js';
import { irSave } from './criteria.js';
import { WOF_KEYS } from './workOrderFill.js';
import { wofOwns, wofPickHtml, wofWoBox } from './allocation.js';
import { render } from '../core/router.js';

/* ================================================================
   FM-IR-07 — Drill Pipe / PTISCOPE Tally Inspection: pixel-exact
   certified-template PDF. Everything below this block only activates
   when IR.type===DP_TALLY_TYPE; no other schema/report is affected.
   ================================================================ */
export const DP_TALLY_TYPE='Drill Pipe / PTISCOPE Tally Inspection (FM-IR-7)';
export function dpF(){ if(!IR.dp)IR.dp={}; if(!IR.dp.summary)IR.dp.summary={}; if(!IR.dp.cls)IR.dp.cls={}; return IR.dp; }
// The certified form writes CONTNUOUS (sic) and the form/PDF both use that
// spelling; reports saved before that stored CONTINUOUS, so both must tick the
// same box.
export function dpNorm(v){return String(v==null?'':v).toUpperCase()==='CONTINUOUS'?'CONTNUOUS':(v||'');}
// PTISDP-<work order no.>-<report no.>. The printed sheet appends the page
// number in brackets, but only when the report actually runs to more than one
// page — see dpDrawTemplatePage.
export function dpCertNo(){
  const f=IR.fields||{};
  // the work order moved onto this form's own card; older reports still hold it
  // on the shared header
  return 'PTISDP-'+(dpF().workOrderNum||f.wo||'WO')+'-'+(f.no||irNextReportNo());
}
export function dpField(label,key){
  const d=dpF(),v=d[key]||'';
  /* The work order is the one box here that is picked; the four it
     answers are shown. */
  if(WOF_KEYS.wo.indexOf(key)>=0)
    return '<div class="field"><label>'+label+'</label>'+wofPickHtml(v,'dp-'+key)+'</div>';
  if(wofOwns(key))return wofWoBox(label,v,'dp-'+key);
  return '<div class="field"><label>'+label+'</label><input value="'+esc(v)+'" oninput="dpF().'+key+'=this.value;irSave()"></div>';
}
export function dpSelect2(label,key,optA,optB){ const v=dpF()[key]||''; return '<div class="field"><label>'+label+'</label><select onchange="dpF().'+key+'=this.value;irSave()"><option value=""'+(v===''?' selected':'')+'></option><option'+(v===optA?' selected':'')+'>'+optA+'</option><option'+(v===optB?' selected':'')+'>'+optB+'</option></select></div>'; }
/* The certified sheet ticks a box for these, so the form does too — one of the
   pair at a time, and un-ticking clears the field. */
export function dpPick(key,opt,on){ dpF()[key]=on?opt:''; irSave(); render(); }
export function dpCheck2(label,key,optA,optB){
  const v=dpNorm(dpF()[key]);
  const box=o=>'<label style="display:inline-flex;align-items:center;gap:6px;margin-right:16px;cursor:pointer;font-size:12.5px">'+
    '<input type="checkbox"'+(v===o?' checked':'')+' onchange="dpPick(\''+key+'\',\''+o+'\',this.checked)">'+esc(o)+'</label>';
  return '<div class="field full"><label>'+label+'</label><div style="padding:5px 0">'+box(optA)+box(optB)+'</div></div>';
}
export function dpSumField(label,key){ const v=(dpF().summary||{})[key]||''; return '<div class="field"><label>'+label+'</label><input type="number" value="'+esc(v)+'" oninput="dpF().summary.'+key+'=this.value;irSave()"></div>'; }
export function dpClsField(label,key){ const v=(dpF().cls||{})[key]||''; return '<div class="field"><label>'+label+'</label><input value="'+esc(v)+'" oninput="dpF().cls.'+key+'=this.value;irSave()"></div>'; }
export function dpCardHtml(){
  if(IR.type!==DP_TALLY_TYPE)return '';
  return '<div class="card"><div class="card-h">FM-IR-07 template fields <span class="hint" style="font-weight:400">— printed exactly onto the certified PDF layout</span></div><div class="card-b">'+
   '<div class="fgrid">'+
    dpField('Customer','customer')+dpField('Location','location')+dpField('Rig & Well Number','rigWell')+
    dpField('Work Order Num','workOrderNum')+dpField('Standard Used','standardUsed')+
    dpField('Ordered By','orderedBy')+dpField('Job Customer','jobCustomer')+dpField('Date of Work','dateOfWork')+
    dpField('Nominal OD','nominalOd')+dpField('Type Of Inspection','typeOfInspection')+dpField('Type Of Connection','typeOfConnection')+
    dpField('Grade','grade')+dpField('Weight','weight')+
   '</div>'+
   '<div class="hint" style="margin:12px 0 6px">Inspection consumable</div><div class="fgrid">'+
    dpField('INSPECTION CONSUMABLE','consumableName')+dpField('MANUFACTURER','consumableManufacturer')+dpField('BATCH NUMBER','consumableBatch')+dpField('EXPIRY DATE','consumableExpiry')+
   '</div>'+
   // Laid out to mirror the MAGNETIC PARTICLE INSPECTION block on the printed
   // sheet: a tick box wherever the sheet has one, a text field where it has a
   // line to write on.
   '<div class="hint" style="margin:12px 0 6px">Magnetic particle inspection</div><div class="fgrid">'+
    dpCheck2('MAGNETIZING PROCESS','mpiProcess','CONTNUOUS','RESIDUAL')+
    dpCheck2('MAGNETIZING EQUIPMENT','mpiEquipment','DC COIL','AC YOKE')+
    dpCheck2('MPI TECHNIQUE','mpiTechDry','DRY','WET')+
    dpCheck2('MPI TECHNIQUE','mpiTechVis','VISIBLE','FLUORESCENT')+
    dpCheck2('DEMAGNETIZATION','demag','YES','NO')+
    dpField('FIELD DIRECTION','fieldDirection')+dpField('LIFTING FORCE','liftingForce')+
    dpField('FIELD INDICATOR TYPE','fieldIndicatorType')+dpField('FIELD STRENGTH','fieldStrength')+
   '</div>'+
   '<div class="hint" style="margin:12px 0 6px">Summary of drill pipe inspection</div><div class="fgrid">'+
    dpSumField('Total Drill Pipe Inspected','total')+dpSumField('Need To Be Recut','recut')+dpSumField('Need To Be Rechase','rechase')+
    dpSumField('Need To Be Straight','straight')+dpSumField('Drill Pipe Junk','junk')+dpSumField('Drill Pipe Useable','useable')+
   '</div>'+
   '<div class="hint" style="margin:12px 0 6px">Classification of drill pipe</div><div class="fgrid">'+
    dpClsField('MPI Of Hardbanding','mpiHardbanding')+dpClsField('Tool Joint Rebuilding','toolJointRebuild')+dpClsField('Hardness Test','hardnessTest')+
    dpClsField('UT Connection','utConnection')+dpClsField('Segregation','segregation')+dpClsField('Ultra Premium Class','ultraPremium')+
    dpClsField('Premium Class','premium')+dpClsField('Class 2','class2')+
   '</div>'+
  '</div></div>';
}
