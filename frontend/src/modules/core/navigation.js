import { closeModal, esc, lsGet, lsSet } from './storage.js';
import { MODULES } from './modules.js';
import { SESSION, set_ADD_SCREEN, set_LIST_PG, set_editId } from './auth.js';
import { canManageRoles, canSee, isAdmin, routeGroup } from './masterData.js';
import { navIc } from './shell.js';
import { LEAVE_PENDING_COUNT } from '../hr/leave.js';
import { imViewClose } from './recordEditor.js';
import { NCR_BOX, ncrDot, set_NCR_STAGE } from '../compliance/ncr.js';
import { irFormLeave } from '../inspection/criteria.js';
import { render } from './router.js';

/* ============ navigation / routing ============ */
// What a group is CALLED on screen. The key stays as it is: it is what is
// saved in every employee's module access (erp_employee_roles.role, e.g.
// "CRM,Fixed Assets") and what the server checks, so renaming the key would
// take the module away from everyone who has it.
export const GROUP_LABEL={'Fixed Assets':'Maintenance'};
export function grpLabel(g){return GROUP_LABEL[g]||g;}
export function roleText(role){return String(role||'').split(',').map(s=>grpLabel(s.trim())).join(', ');}
export const GROUPS=['Home','CRM','Sales & AR','Inventory','Procurement','Fixed Assets','Human Resources','Compliance','Accounting','Inspection'];
export const EXTRA_NAV={
  'Home':[{id:'dashboard',ic:'⌂',name:'Dashboard'},{id:'leave_requests',ic:'☐',name:'Leave Requests'},{id:'overtime',ic:'⏱',name:'Remote Work Attendance'},{id:'my_card',ic:'▭',name:'My Card & Signature'},{id:'ncr_home',ic:'⚠',name:'NCR / CAPA',when:()=>NCR_BOX.items.length>0&&!canSee('Compliance')}],
  'CRM':[{id:'crm_customers',ic:'◆',name:'Customers'},{id:'crm_services',ic:'⚙',name:'Service Catalogue'},{id:'crm_quotations',ic:'▤',name:'Quotations'},{id:'crm_qt_report',ic:'▦',name:'Quotation Report'}],
  'Inventory':[{id:'inv_stock_report',ic:'📊',name:'Stock Reports'},{id:'inv_stock_txn_report',ic:'🧾',name:'Stock Transaction Report'}],
  // RFQ used to live under CRM > Quotations — now its own Procurement
  // screen. Not linked to Quotations for now (decided separately, later).
  'Procurement':[{id:'crm_rfqs',ic:'✉',name:'RFQ'}],
  'Human Resources':[{id:'hr_employees',ic:'❖',name:'Employees'},{id:'hr_attendance',ic:'◷',name:'Live Attendance'},{id:'hr_report',ic:'▦',name:'Attendance Report'},{id:'hr_holidays',ic:'▧',name:'Holidays & Weekly Off'},{id:'hr_payroll',ic:'❒',name:'Payroll'},{id:'hr_payroll_slips',ic:'🧾',name:'Payroll / Slips'},{id:'hr_leave_records',ic:'⚑',name:'Leave Records'}],
  'Accounting':[{id:'gl_companies',ic:'▩',name:'Companies'},{id:'gl_fx',ic:'¤',name:'Currencies & FX'},{id:'gl_coa',ic:'≡',name:'Chart of Accounts'},{id:'gl_je',ic:'✎',name:'Journal Entries'},{id:'gl_ledger',ic:'≣',name:'General Ledger'},{id:'gl_tb',ic:'⚖',name:'Trial Balance'},{id:'gl_pl',ic:'∑',name:'Profit & Loss'},{id:'gl_bs',ic:'▤',name:'Balance Sheet'},{id:'gl_cons',ic:'◉',name:'Consolidated'},{id:'gl_taxes',ic:'%',name:'Taxes'},{id:'gl_refs',ic:'ℹ',name:'Purpose & Bank Codes'}],
  'Inspection':[{id:'insp_report',ic:'✓',name:'Detailed Report'},{id:'insp_list',ic:'▭',name:'Saved Reports'},{id:'insp_wo_view',ic:'▤',name:'View Work Orders'},{id:'insp_map',ic:'◈',name:'Contract Map'}],
  // DCR hidden from the sidebar for now at the user's request — the route,
  // screen and modal are all still fully built and working underneath;
  // just un-comment this entry (it was listed first so it sits right
  // before Controlled Documents) to bring it back.
  // 'Compliance':[{id:'dcr_list',ic:'🔁',name:'DCR'}]
};
export let route;
/* The installed app's shortcuts open a screen directly: "New inspection
   report" from the launcher should land on the form, not on whatever screen
   was last used. It cannot be acted on here - canSee answers false for
   everything until we know who this is - so it is noted and applied by
   whoever establishes the session, and only if it names a screen they may
   see. */
export let BOOT_GO=null;
try{ BOOT_GO=new URLSearchParams(location.search).get('go')||null; }catch(e){}
/* Is this the name of a screen that exists? The parameter comes in off the
   address bar, so "can this role see the group it belongs to" is not
   enough on its own: routeGroup answers 'Home' for anything it does not
   recognise, so an unknown name would be accepted, written to ui_route,
   and the app would open on a blank screen from then on. */
export function routeKnown(r){
  if(!r||typeof r!=='string')return false;
  if(r==='dashboard'||r==='users')return true;
  if(r.startsWith('m_'))return !!MODULES[r.slice(2)];
  return Object.keys(EXTRA_NAV).some(g=>(EXTRA_NAV[g]||[]).some(x=>
    x.id===r||(x.children||[]).some(c=>c.id===r)));
}
export function bootGoTake(){
  if(!BOOT_GO)return false;
  const want=BOOT_GO;BOOT_GO=null;       // once, not on every re-render
  if(!routeKnown(want)||!canSee(routeGroup(want)))return false;
  route=want;lsSet('ui_route',route);
  return true;
}
// Explicit tab order for a group \u2014 a mix of EXTRA_NAV route ids (dedicated
// backend-driven screens) and MODULES keys (generic localStorage CRUD
// screens, rendered as 'm_'+key) in the exact sequence they should appear.
// A group not listed here keeps the old default (all EXTRA_NAV items,
// then all MODULES items, each in their own definition order).
export const GROUP_NAV_ORDER={
  'CRM':['crm_customers','crm_services','leads','activities','crm_quotations','crm_qt_report'],
  'Inspection':['insp_report','insp_list','woalloc','insplocs','contracts','workorders','insp_wo_view','insp_map'],
  'Inventory':['items','stockmoves','assets','inv_stock_report','inv_stock_txn_report'],
};
export let NAV_EXPANDED=new Set();
export function navExtraItemHtml(x){
  if(x.when&&!x.when())return '';   // a page only for those it has something for
  const badge=x.id==='ncr_home'?ncrDot():(x.id==='leave_requests'&&LEAVE_PENDING_COUNT>0)?' <span class="pill r">'+LEAVE_PENDING_COUNT+'</span>':'';
  if(!x.children||!x.children.length){
    return '<button class="nitem'+(route===x.id?' on':'')+'" onclick="go(\''+x.id+'\')">'+navIc(x.id,x.ic)+'<span>'+x.name+'</span>'+badge+'</button>';
  }
  // has a dropdown — auto-open it while a child route is active, otherwise
  // remember whatever the user last toggled.
  const childActive=x.children.some(c=>route===c.id);
  const open=childActive||NAV_EXPANDED.has(x.id);
  const chev='<span class="nchev" onclick="event.stopPropagation();navToggleExpand(\''+x.id+'\')" style="cursor:pointer'+(open?';transform:rotate(90deg)':'')+'">▸</span>';
  let html='<button class="nitem'+(route===x.id?' on':'')+'" onclick="go(\''+x.id+'\')">'+navIc(x.id,x.ic)+'<span>'+x.name+'</span>'+badge+chev+'</button>';
  if(open){
    html+=x.children.map(c=>'<button class="nitem sub'+(route===c.id?' on':'')+'" onclick="go(\''+c.id+'\')">'+navIc(c.id,c.ic)+'<span>'+c.name+'</span></button>').join('');
  }
  return html;
}
export function navToggleExpand(id){
  if(NAV_EXPANDED.has(id))NAV_EXPANDED.delete(id);else NAV_EXPANDED.add(id);
  nav();
}
/* A screen only an administrator keeps. What it writes is read by
   everybody - an inspector needs the numbers allocated to them, and every
   form needs the location names - so only the writing is held back, and
   the server is where that is done (ADMIN_MODS in records.js). This just
   keeps the screen out of the way of people who cannot use it. */
export function modAdminOnly(k){
  const m=MODULES[k];
  return !!(m&&m.admin)&&!isAdmin();
}
export function navModuleItemHtml(k,m){
  if(modAdminOnly(k)||m.hidden)return '';
  return '<button class="nitem'+(route==='m_'+k?' on':'')+'" onclick="go(\'m_'+k+'\')">'+navIc(k,m.ic)+'<span>'+m.name+'</span>'+(k==='ncrs'?ncrDot():'')+'</button>';
}
export function nav(){
  const el=document.getElementById('nav');
  el.innerHTML=GROUPS.filter(g=>canSee(g)).map(g=>{
    let items='';
    const order=GROUP_NAV_ORDER[g];
    if(order){
      order.forEach(id=>{
        const x=(EXTRA_NAV[g]||[]).find(e=>e.id===id);
        if(x){items+=navExtraItemHtml(x);return;}
        const m=MODULES[id];
        if(m&&m.g===g)items+=navModuleItemHtml(id,m);
      });
    }else{
      (EXTRA_NAV[g]||[]).forEach(x=>{items+=navExtraItemHtml(x);});
      Object.entries(MODULES).filter(([k,m])=>m.g===g).forEach(([k,m])=>{items+=navModuleItemHtml(k,m);});
    }
    return items?'<div class="ngrp"><h5>'+esc(grpLabel(g))+'</h5>'+items+'</div>':'';
  }).join('')+
  (canManageRoles()?'<div class="ngrp"><h5>Administration</h5><button class="nitem'+(route==='users'?' on':'')+'" onclick="go(\'users\')">'+navIc('users','\u26bf')+'<span>Users &amp; Roles</span></button></div>':'');
}
export function go(r){if(r!=='users'&&!canSee(routeGroup(r))){alert('Your role ('+(SESSION?roleText(SESSION.role):'none')+') does not have access to this section.');return;}
if(r.startsWith('m_')&&modAdminOnly(r.slice(2))){alert('Administrator access required.');return;}if(r==='users'&&!canManageRoles()){alert('Admin access required.');return;}
/* Leaving the report form resets it, however it is left - the Cancel
   button, the sidebar, a jump to another module. After the checks above,
   so a refused move does not clear the form the person is still on. */
if(route==='insp_report'&&r!=='insp_report'&&typeof irFormLeave==='function')irFormLeave();
imViewClose();closeModal('imedit');if(r!==route){set_NCR_STAGE([]);set_LIST_PG({});}route=r;lsSet('ui_route',r);set_editId(null);set_ADD_SCREEN(false);nav();render();document.getElementById('sidebar').classList.remove('open');window.scrollTo(0,0);}

/* Other files change these through here: an import is read-only. */
export function set_route(v){ return route=v; }

/* Runs once the page is on screen (see src/legacy.js). */
export function setup(){
  route=lsGet('ui_route','dashboard');
}
