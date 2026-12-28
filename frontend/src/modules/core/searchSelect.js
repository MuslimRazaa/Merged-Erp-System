import { esc } from './storage.js';
import { apprFromLabel, apprLabel, apprOf, apprOptions } from './approval.js';
import { jobLocNames } from './jobLocations.js';
import { route } from './navigation.js';
import { SESSION } from './auth.js';
import { routeGroup } from './masterData.js';
import { coll } from '../crm/services.js';
import { ACCT_COMPANIES, CTR_WON_QTNS, ctrDefaultCompanyCode } from '../inspection/contracts.js';
import { woAllocFree } from '../inspection/allocation.js';

/* ---- searchable dropdown -------------------------------------------------
   A plain <select> gives no way to find one customer among hundreds, so every
   long list is picked through this instead: the control opens a panel with a
   search box at the top and filters as you type.

   The chosen value also lives in a hidden <input> carrying the same id the
   old <select> had, so code that reads the field by id (saveRec, for one)
   needs no change at all. */
export const SELX_CB={};
/* id -> fn(value) giving the words shown for a value, where they are more than
   the value itself (a person's name with the designation). Set by selx(). */
export const SELX_LAB={};
/* ids whose box also accepts a name that is not in the list (a REF field with `free`). */
export const SELX_FREE=new Set();
export function selxLab(id,v){return SELX_LAB[id]&&v?SELX_LAB[id](v):v;}
export function selx(id,value,options,onpick,placeholder,noClear,lab){
  if(onpick)SELX_CB[id]=onpick;
  SELX_LAB[id]=lab||null;
  const cur=value==null?'':String(value);
  const opts=(options||[]).map(o=>String(o==null?'':o));
  if(cur&&opts.indexOf(cur)<0)opts.unshift(cur);          // keep a value that has left the list
  return '<div class="selx" id="selx-'+id+'">'+
    '<input type="hidden" id="'+id+'" value="'+esc(cur)+'">'+
    '<div class="selx-btn" onclick="selxOpen(\''+id+'\',event)"><span>'+
      (cur?esc(selxLab(id,cur)):'<span style="opacity:.45">'+esc(placeholder||'')+'</span>')+'</span><span class="cv">\u25be</span></div>'+
    '<div class="selx-pan">'+
      '<input class="selx-q" placeholder="Search\u2026" oninput="selxFilter(\''+id+'\')" onkeydown="selxKey(\''+id+'\',event)">'+
      '<div class="selx-list">'+selxOptsHtml(id,opts,cur,noClear)+'</div>'+
    '</div></div>';
}
/* Same control, but the options arrive as [heading, [options]] pairs â€” used
   for the report-type picker, where 89 formats are grouped by category. A
   heading disappears while nothing under it matches the search. */
export function selxGroups(id,value,groups,onpick,placeholder,noClear){
  if(onpick)SELX_CB[id]=onpick;
  const cur=value==null?'':String(value);
  let body=noClear?'':'<div class="selx-opt" data-v="" data-g="" onclick="selxPick(\''+id+'\',\'\')"><span style="opacity:.5">\u2014 none \u2014</span></div>';
  let found=false;
  (groups||[]).forEach(([g,list])=>{
    body+='<div class="selx-grp" data-gh="'+esc(g)+'">'+esc(g)+'</div>';
    (list||[]).forEach(o=>{
      o=String(o==null?'':o);
      if(o===cur)found=true;
      body+='<div class="selx-opt'+(o===cur?' on':'')+'" data-v="'+esc(o)+'" data-g="'+esc(g)+'" onclick="selxPick(\''+id+'\',this.dataset.v)">'+esc(o)+'</div>';
    });
  });
  if(cur&&!found)body='<div class="selx-opt on" data-v="'+esc(cur)+'" data-g="" onclick="selxPick(\''+id+'\',this.dataset.v)">'+esc(cur)+'</div>'+body;
  return '<div class="selx" id="selx-'+id+'">'+
    '<input type="hidden" id="'+id+'" value="'+esc(cur)+'">'+
    '<div class="selx-btn" onclick="selxOpen(\''+id+'\',event)"><span>'+
      (cur?esc(cur):'<span style="opacity:.45">'+esc(placeholder||'')+'</span>')+'</span><span class="cv">\u25be</span></div>'+
    '<div class="selx-pan">'+
      '<input class="selx-q" placeholder="Search\u2026" oninput="selxFilter(\''+id+'\')" onkeydown="selxKey(\''+id+'\',event)">'+
      '<div class="selx-list">'+body+'</div>'+
    '</div></div>';
}
/* Some fields have no empty state worth offering: an approval is one
   of three things, and "none" is not one of them. */
export function selxOptsHtml(id,opts,cur,noClear){
  return (noClear?'':'<div class="selx-opt'+(cur===''?' on':'')+'" data-v="" onclick="selxPick(\''+id+'\',\'\')"><span style="opacity:.5">\u2014 none \u2014</span></div>')+
    opts.map(o=>'<div class="selx-opt'+(o===cur?' on':'')+'" data-v="'+esc(o)+'"'+(SELX_LAB[id]?' data-t="'+esc(selxLab(id,o))+'"':'')+' onclick="selxPick(\''+id+'\',this.dataset.v)">'+esc(selxLab(id,o))+'</div>').join('');
}
/* Multi-select variant of selx() \u2014 e.g. NCR/CAPA's Owner, which can name
   more than one person. Same widget shell (search box, panel positioning \u2014
   including the fixed-position/flip-up logic in selxOpen, reused as-is)
   but options are checkboxes that stay checked/unchecked without closing
   the panel, so several can be ticked in one go. Value is a comma-joined
   string in the same hidden <input id> every other field reads/writes by,
   so saveRec()/recEditSave() need no changes at all to pick it up. */
export function radio1Other(o){return /:\s*$/.test(o);}
export function radio1Html(id,value,opts){
  const v=String(value==null?'':value);
  let cur=opts.find(o=>o===v)||'',other='';
  if(!cur){const o=opts.find(o=>radio1Other(o)&&v.startsWith(o.replace(/\s*:\s*$/,'')));if(o){cur=o;other=v.slice(o.replace(/\s*:\s*$/,'').length).replace(/^\s*:\s*/,'');}}
  return '<input type="hidden" id="'+id+'" value="'+esc(v)+'"><div class="r1-list">'+opts.map((o,i)=>{
    const on=o===cur,isO=radio1Other(o);
    return '<label class="r1-opt'+(isO?' r1-oth':'')+'"><input type="checkbox" name="r1-'+id+'" value="'+esc(o)+'"'+(on?' checked':'')+' onchange="radio1Pick(\''+id+'\',this)"> <span>'+esc(o)+'</span>'+
      (isO?'<input type="text" class="r1-txt" id="'+id+'-oth" value="'+esc(other)+'" placeholder="please specify"'+(on?'':' disabled')+' oninput="radio1Sync(\''+id+'\')">':'')+'</label>';
  }).join('')+'</div>';
}
// a tick list that behaves like radio buttons: ticking one clears the rest,
// unticking the ticked one leaves nothing chosen
export function radio1Pick(id,box){
  document.querySelectorAll('input[name="r1-'+id+'"]').forEach(b=>{if(b!==box)b.checked=false;});
  const t=document.getElementById(id+'-oth');
  if(t){const on=box.checked&&radio1Other(box.value);t.disabled=!on;if(on)t.focus();}
  radio1Sync(id);
}
export function radio1Sync(id){
  const b=[...document.querySelectorAll('input[name="r1-'+id+'"]')].find(x=>x.checked),h=document.getElementById(id);
  if(!h)return;
  if(!b){h.value='';return;}
  if(radio1Other(b.value)){const t=document.getElementById(id+'-oth'),txt=t?t.value.trim():'';h.value=b.value.replace(/\s*$/,'')+(txt?' '+txt:'');}
  else h.value=b.value;
}
export function selxMulti(id,value,options,onpick,placeholder,lab){
  if(onpick)SELX_CB[id]=onpick;
  SELX_LAB[id]=lab||null;
  const cur=value==null?'':String(value);
  const sel=new Set(cur.split(',').map(s=>s.trim()).filter(Boolean));
  const opts=(options||[]).map(o=>String(o==null?'':o));
  sel.forEach(s=>{if(opts.indexOf(s)<0)opts.unshift(s);}); // keep a value that has left the list
  const label=[...sel].join(', ');
  return '<div class="selx" id="selx-'+id+'" data-multi="1">'+
    '<input type="hidden" id="'+id+'" value="'+esc(cur)+'">'+
    '<div class="selx-btn" onclick="selxOpen(\''+id+'\',event)"><span>'+
      (label?esc(label):'<span style="opacity:.45">'+esc(placeholder||'')+'</span>')+'</span><span class="cv">\u25be</span></div>'+
    '<div class="selx-pan">'+
      '<input class="selx-q" placeholder="Search\u2026" oninput="selxFilter(\''+id+'\')" onkeydown="selxMultiKey(\''+id+'\',event)">'+
      '<div class="selx-opt" style="color:var(--brand)" onclick="event.stopPropagation();selxMultiClear(\''+id+'\')">Clear selection</div>'+
      '<div class="selx-list">'+selxMultiOptsHtml(id,opts,sel)+'</div>'+
    '</div></div>';
}
export function selxMultiOptsHtml(id,opts,sel){
  const lab=SELX_LAB[id];
  return opts.map(o=>'<label class="selx-opt selx-mopt'+(sel.has(o)?' on':'')+'" data-v="'+esc(o)+'"'+(lab?' data-t="'+esc(lab(o))+'"':'')+' onclick="event.stopPropagation()">'+
    '<input type="checkbox"'+(sel.has(o)?' checked':'')+' onchange="selxMultiToggle(\''+id+'\',this.closest(\'.selx-opt\').dataset.v,this.checked)">'+
    '<span>'+esc(lab?lab(o):o)+'</span></label>').join('');
}
/* A multi pick that also takes typed names (SELX_FREE): what is typed is
   added to the list, ticked, and the search box is emptied for the next. */
export function selxMultiAdd(id,v){
  v=String(v||'').replace(/,/g,' ').trim().replace(/\s+/g,' ');
  const h=document.getElementById(id),w=document.getElementById('selx-'+id);
  if(!v||!h||!w)return;
  const sel=new Set((h.value||'').split(',').map(s=>s.trim()).filter(Boolean));
  const have=[...w.querySelectorAll('.selx-opt[data-v]')].find(o=>o.dataset.v.toLowerCase()===v.toLowerCase());
  if(have)v=have.dataset.v;
  else w.querySelector('.selx-list').insertAdjacentHTML('afterbegin',selxMultiOptsHtml(id,[v],new Set([v])));
  sel.add(v);
  const q=w.querySelector('.selx-q');if(q&&w.classList.contains('open')){q.value='';selxFilter(id);q.focus();}
  selxMultiApply(id,sel);
}
export function selxMultiKey(id,ev){
  if(ev.key==='Escape'){selxCloseAll();return;}
  if(ev.key!=='Enter')return;
  ev.preventDefault();
  const w=document.getElementById('selx-'+id);if(!w)return;
  const free=w.querySelector('.selx-free.go');
  if(free){selxMultiAdd(id,free.dataset.v);return;}
  const first=[...w.querySelectorAll('.selx-opt[data-v]')].find(o=>!o.hidden);
  if(first){const h=document.getElementById(id);const on=(h.value||'').split(',').map(s=>s.trim()).includes(first.dataset.v);selxMultiToggle(id,first.dataset.v,!on);}
}
export function selxMultiToggle(id,v,checked){
  const h=document.getElementById(id);if(!h)return;
  const sel=new Set((h.value||'').split(',').map(s=>s.trim()).filter(Boolean));
  if(checked)sel.add(v);else sel.delete(v);
  selxMultiApply(id,sel);
}
export function selxMultiClear(id){selxMultiApply(id,new Set());}
export function selxMultiApply(id,sel){
  const h=document.getElementById(id);if(!h)return;
  h.value=[...sel].join(', ');
  const w=document.getElementById('selx-'+id);
  const btnSpan=w&&w.querySelector('.selx-btn span');
  if(btnSpan)btnSpan.innerHTML=sel.size?esc([...sel].join(', ')):'<span style="opacity:.45"></span>';   // the names alone, without the label's job title
  if(w)w.querySelectorAll('.selx-opt[data-v]').forEach(o=>{
    o.classList.toggle('on',sel.has(o.dataset.v));
    const cb=o.querySelector('input[type=checkbox]');if(cb)cb.checked=sel.has(o.dataset.v);
  });
  if(SELX_CB[id])SELX_CB[id](h.value);
}
export function selxOpen(id,ev){
  if(ev)ev.stopPropagation();
  const w=document.getElementById('selx-'+id);
  if(!w)return;
  const wasOpen=w.classList.contains('open');
  selxCloseAll();
  if(wasOpen)return;
  w.classList.add('open');
  /* Every list opens BELOW its field, the same way each time. When there is
     too little room under the field, the field is first scrolled up into the
     middle of the screen; the list is then as tall as the room under it.
     (It used to flip above the field instead, so one dropdown opened up and
     the next one down - see selxPlace.) */
  const pan=w.querySelector('.selx-pan');
  if(pan){
    pan.onclick=e=>e.stopPropagation();          // clicking the search box must not close it
    const list=pan.querySelector('.selx-list');
    if(list)list.style.maxHeight='';
    const want=Math.min(pan.offsetHeight,300);   // its natural height, before any squeezing
    selxPlace(w,true);
    const btn=w.querySelector('.selx-btn')||w,room=()=>window.innerHeight-btn.getBoundingClientRect().bottom-12;
    if(room()<want){btn.scrollIntoView({block:'center',inline:'nearest'});selxPlace(w);}
    /* the last field on a page cannot be scrolled any higher: lengthen the
       page for as long as the list is open, so it still opens below */
    if(room()<want){selxSpacer(btn,want-room()+8);btn.scrollIntoView({block:'center',inline:'nearest'});selxPlace(w);}
  }
  const q=w.querySelector('.selx-q');
  // preventScroll — focusing this input would otherwise make the browser
  // auto-scroll the page to bring it into view, silently moving the page
  // out from under our own just-computed fixed position above.
  if(q){q.value='';selxFilter(id);q.focus({preventScroll:true});}
}
/* Puts an open panel under its field: position:fixed (so no scrolling or
   clipping parent - a table, a card, a modal - can crop it), as wide as its
   longest option within 220..560px, and its list only as tall as the room
   left under the field. Run again whenever the page scrolls or resizes, so
   the panel stays attached to its field. */
export function selxPlace(w,first){
  const pan=w.querySelector('.selx-pan');if(!pan)return;
  const btn=w.querySelector('.selx-btn')||w,r=btn.getBoundingClientRect();
  pan.style.position='fixed';
  pan.style.zIndex='150'; // must clear .modal's z-index:100 - a selx can open from inside a modal too
  if(first){
    pan.style.maxWidth=Math.min(560,window.innerWidth-16)+'px';
    /* as wide as the field, or as its longest option if that is wider - the
       search box is left out of the measuring, it would stretch to the cap */
    const q=pan.querySelector('.selx-q');
    pan.style.width='max-content';pan.style.minWidth='0';   // the stylesheet's min-width:100% would mean the whole screen here
    if(q)q.style.display='none';
    const natural=pan.offsetWidth;
    if(q)q.style.display='';
    const width=Math.min(Math.max(natural,r.width,220),560,window.innerWidth-16);
    pan.style.width=width+'px';pan.style.minWidth=width+'px';
  }
  const width=pan.offsetWidth;
  pan.style.left=Math.max(8,Math.min(r.left,window.innerWidth-width-8))+'px';
  pan.style.top=(r.bottom+4)+'px';
  pan.style.bottom='auto';
  const list=pan.querySelector('.selx-list');
  if(list){
    const chrome=pan.offsetHeight-list.offsetHeight;
    list.style.maxHeight=Math.max(120,Math.min(420,window.innerHeight-r.bottom-4-12-chrome))+'px';
  }
}
export function selxCloseAll(){
  document.querySelectorAll('.selx.open').forEach(e=>{e.classList.remove('open');const p=e.querySelector('.selx-pan');if(p)p.style.cssText='';});
  document.querySelectorAll('.selx-spacer').forEach(e=>e.remove());
}
// extra room at the end of whatever scrolls the field (a modal's body, or the page)
export function selxSpacer(btn,h){
  let el=btn.parentElement;
  while(el&&el!==document.body){
    const oy=getComputedStyle(el).overflowY;
    if((oy==='auto'||oy==='scroll')&&el.scrollHeight>el.clientHeight)break;
    el=el.parentElement;
  }
  const sp=document.createElement('div');
  sp.className='selx-spacer';sp.style.height=Math.ceil(h)+'px';sp.setAttribute('aria-hidden','true');
  ((el&&el!==document.body)?el:document.body).appendChild(sp);
}
export let SELX_RAF=0;
export function selxFollow(e){
  const w=document.querySelector('.selx.open');if(!w)return;
  const pan=w.querySelector('.selx-pan');
  if(e&&e.target&&e.target.nodeType===1&&pan&&pan.contains(e.target))return;   // scrolling the list itself
  cancelAnimationFrame(SELX_RAF);
  SELX_RAF=requestAnimationFrame(()=>{
    if(!w.classList.contains('open'))return;
    const b=(w.querySelector('.selx-btn')||w).getBoundingClientRect();
    if(b.bottom<0||b.top>window.innerHeight)return selxCloseAll();
    selxPlace(w);
  });
}
export function selxFilter(id){
  const w=document.getElementById('selx-'+id);
  if(!w)return;
  const q=(w.querySelector('.selx-q').value||'').trim().toLowerCase();
  let shown=0;
  w.querySelectorAll('.selx-opt').forEach(o=>{
    const hit=!q||(o.dataset.t||o.dataset.v||'').toLowerCase().indexOf(q)>=0;
    o.hidden=!hit;
    if(hit)shown++;
  });
  w.querySelectorAll('.selx-grp').forEach(h=>{
    const g=h.dataset.gh;
    h.hidden=![...w.querySelectorAll('.selx-opt')].some(o=>!o.hidden&&o.dataset.g===g);
  });
  const none=w.querySelector('.selx-none');
  if(none)none.remove();
  if(SELX_FREE.has(id)){
    const typed=w.querySelector('.selx-q').value.trim().replace(/\s+/g,' '),same=[...w.querySelectorAll('.selx-list .selx-opt')].some(o=>(o.dataset.v||'').toLowerCase()===typed.toLowerCase());
    let row=w.querySelector('.selx-free');
    if(!row){row=document.createElement('div');w.querySelector('.selx-q').after(row);}
    row.className='selx-free'+(typed&&!same?' go':'');row.dataset.v=typed;row.onclick=e=>{if(e)e.stopPropagation();if(!row.classList.contains('go'))return;if(w.dataset.multi)selxMultiAdd(id,row.dataset.v);else selxPick(id,row.dataset.v);};
    row.textContent=typed&&!same?'\u270e Use \u201c'+typed+'\u201d':'Not in the list? Type the name above.';
    if(!shown)return;
  }
  if(!shown)w.querySelector('.selx-list').insertAdjacentHTML('beforeend','<div class="selx-none">Nothing matches that.</div>');
}
export function selxKey(id,ev){
  if(ev.key==='Escape'){selxCloseAll();return;}
  if(ev.key!=='Enter')return;
  ev.preventDefault();
  const first=[...document.getElementById('selx-'+id).querySelectorAll('.selx-opt')].find(o=>!o.hidden&&o.dataset.v);
  if(first)selxPick(id,first.dataset.v);
  else{const w=document.querySelector('#selx-'+id+' .selx-free.go');if(w)selxPick(id,w.dataset.v);}
}
export function selxPick(id,v){
  const w=document.getElementById('selx-'+id),h=document.getElementById(id);
  if(!w||!h)return;
  h.value=v;
  w.querySelector('.selx-btn span').innerHTML=v?esc(selxLab(id,v)):'<span style="opacity:.45"></span>';
  w.querySelectorAll('.selx-opt').forEach(o=>o.classList.toggle('on',(o.dataset.v||'')===v));
  selxCloseAll();
  if(SELX_CB[id])SELX_CB[id](v);
}
/* Same searchable-dropdown widget, but for the rare case where the stored
   VALUE (an id) has to differ from what's searched/shown (a label) — e.g.
   the Leave Request form's Employee picker, which stores the ISO employee
   id but searches/displays "empno — name". Plain selx()/REF() always store
   exactly what's displayed, which is simpler and covers nearly everything
   else; reach for this only when id != label. */
export function selxId(id,value,items,onpick,placeholder){
  if(onpick)SELX_CB[id]=onpick;
  const cur=value==null?'':String(value);
  const found=(items||[]).find(it=>String(it.id)===cur);
  return '<div class="selx" id="selx-'+id+'">'+
    '<input type="hidden" id="'+id+'" value="'+esc(cur)+'">'+
    '<div class="selx-btn" onclick="selxOpen(\''+id+'\',event)"><span>'+
      (found?esc(found.short||found.label):'<span style="opacity:.45">'+esc(placeholder||'')+'</span>')+'</span><span class="cv">▾</span></div>'+
    '<div class="selx-pan">'+
      '<input class="selx-q" placeholder="Search…" oninput="selxFilter(\''+id+'\')" onkeydown="selxIdKey(\''+id+'\',event)">'+
      '<div class="selx-list">'+selxIdOptsHtml(id,items||[],cur)+'</div>'+
    '</div></div>';
}
export function selxIdOptsHtml(id,items,cur){
  return '<div class="selx-opt'+(cur===''?' on':'')+'" data-v="" onclick="selxIdPick(\''+id+'\',\'\',\'\')"><span style="opacity:.5">— none —</span></div>'+
    items.map(it=>'<div class="selx-opt'+(String(it.id)===cur?' on':'')+'" data-v="'+esc(it.label)+'" onclick="selxIdPick(\''+id+'\',\''+esc(String(it.id))+'\',this.dataset.v)">'+esc(it.label)+'</div>').join('');
}
export function selxIdKey(id,ev){
  if(ev.key==='Escape'){selxCloseAll();return;}
  if(ev.key!=='Enter')return;
  ev.preventDefault();
  const first=[...document.getElementById('selx-'+id).querySelectorAll('.selx-opt')].find(o=>!o.hidden&&o.dataset.v);
  if(first)first.click(); // triggers that option's own baked-in selxIdPick(id,itemId,label) call
}
export function selxIdPick(id,v,label){
  const w=document.getElementById('selx-'+id),h=document.getElementById(id);
  if(!w||!h)return;
  h.value=v;
  w.querySelector('.selx-btn span').innerHTML=v?esc(label):'<span style="opacity:.45"></span>';
  w.querySelectorAll('.selx-opt').forEach(o=>{o.classList.toggle('on',o.dataset.v===''?!v:!!v&&o.dataset.v===label);});
  selxCloseAll();
  if(SELX_CB[id])SELX_CB[id](v);
}
/* ---- Inspection: every plain <select> becomes the searchable dropdown ----
   Inside Inspection (report forms, work orders, contracts, allocations and
   the modals they open) a browser <select> opens wherever the browser likes
   and cannot be searched. Each one is shown as the same searchable dropdown
   as the rest of the ERP instead. The <select> itself stays in the page,
   hidden, and still holds the value: whatever reads it, and its own
   onchange / oninput, work exactly as before. A <select> that should stay
   native carries data-nosx (or sits inside an element that does). */
export let SXN_N=0;
export function sxnOn(){try{return !!SESSION&&routeGroup(route)==='Inspection';}catch(e){return false;}}   // signed in, on an Inspection screen
export function sxnScan(){
  if(!sxnOn())return;
  document.querySelectorAll('select:not([data-sxn]):not([multiple])').forEach(s=>{
    // a dropdown that cannot be upgraded stays a plain <select> - never stops the page
    try{if(!(s.size>1)&&!s.closest('.selx,[data-nosx]'))sxnWrap(s);}catch(e){console.warn('[sxn]',e);}
  });
}
export function sxnWrap(s){
  const k='sxn'+(++SXN_N),cs=getComputedStyle(s),par=s.parentElement;
  s.dataset.sxn=k;
  const block=cs.display==='block'||!s.offsetWidth||(par&&s.offsetWidth>=par.clientWidth-24);
  const w=document.createElement('div');
  w.className='selx sxn';w.id='selx-'+k;w._sxn=s;
  w.dataset.d=block?'':'inline-block';
  if(!block){w.style.width=Math.max(120,s.offsetWidth)+'px';w.style.verticalAlign='middle';}
  ['maxWidth','minWidth','flex'].forEach(p=>{if(s.style[p])w.style[p]=s.style[p];});
  w.innerHTML='<div class="selx-btn" tabindex="0"><span></span><span class="cv">\u25be</span></div>'+
    '<div class="selx-pan"><input class="selx-q" placeholder="Search\u2026"><div class="selx-list"></div></div>';
  const btn=w.querySelector('.selx-btn'),q=w.querySelector('.selx-q'),list=w.querySelector('.selx-list');
  // a select drawn bare, as on a certificate sheet, keeps that look
  if(/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(cs.backgroundColor)){
    w.classList.add('bare');btn.style.font=cs.font;btn.style.color=cs.color;btn.style.letterSpacing=cs.letterSpacing;
  }
  btn.onclick=ev=>{if(s.disabled){ev.stopPropagation();return;}if(!w.classList.contains('open'))sxnFill(w);selxOpen(k,ev);};
  btn.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '||ev.key==='ArrowDown'){ev.preventDefault();btn.click();}};
  q.oninput=()=>selxFilter(k);
  q.onkeydown=ev=>{
    if(ev.key==='Escape'){selxCloseAll();btn.focus({preventScroll:true});return;}
    if(ev.key!=='Enter')return;
    ev.preventDefault();
    const o=[...list.querySelectorAll('.selx-opt')].find(o=>!o.hidden&&!o.classList.contains('dis'));
    if(o)sxnPick(w,o.dataset.v);
  };
  list.onclick=ev=>{const o=ev.target.closest('.selx-opt');if(o&&!o.classList.contains('dis'))sxnPick(w,o.dataset.v);};
  s.classList.add('sxn-src');
  s.after(w);
  sxnSync(w);
}
// the list is read from the <select> each time it opens, so options added later show up
export function sxnFill(w){
  const s=w._sxn,cur=s.value;
  const opt=(o,g)=>'<div class="selx-opt'+(o.value===cur?' on':'')+(o.disabled?' dis':'')+'" data-v="'+esc(o.value)+'" data-t="'+esc(o.text)+'"'+
    (g!=null?' data-g="'+esc(g)+'"':'')+'>'+(o.text.trim()?esc(o.text):'<span style="opacity:.5">\u2014 none \u2014</span>')+'</div>';
  let h='';
  [...s.children].forEach(c=>{
    if(c.tagName==='OPTGROUP'){h+='<div class="selx-grp" data-gh="'+esc(c.label)+'">'+esc(c.label)+'</div>';[...c.children].forEach(o=>{if(!o.hidden)h+=opt(o,c.label);});}
    else if(c.tagName==='OPTION'&&!c.hidden)h+=opt(c,null);
  });
  w.querySelector('.selx-list').innerHTML=h;
}
export function sxnPick(w,v){
  const s=w._sxn;
  selxCloseAll();
  if(s.value!==v){
    s.value=v;
    s.dispatchEvent(new Event('input',{bubbles:true}));
    s.dispatchEvent(new Event('change',{bubbles:true}));
  }
  if(w.isConnected){sxnSync(w);w.querySelector('.selx-btn').focus({preventScroll:true});}
}
// keeps the shown text, disabled state and visibility in step with the <select>,
// including when code sets its value without an event
export function sxnSync(w){
  const s=w._sxn;
  if(!s||!s.isConnected){if(!w.classList.contains('open'))w.remove();return;}
  const o=s.options[s.selectedIndex],t=o?o.text:'';
  if(w.dataset.t!==t||!w.hasAttribute('data-t')){
    w.dataset.t=t;
    w.querySelector('.selx-btn span').innerHTML=t.trim()?esc(t):'<span style="opacity:.45">\u2014 choose \u2014</span>';
  }
  w.classList.toggle('dis',s.disabled);
  const disp=(s.hidden||s.style.display==='none')?'none':(w.dataset.d||'');
  if(w.style.display!==disp)w.style.display=disp;
  if(s.title&&w.title!==s.title)w.title=s.title;
}
/* Inspection: spell check. Every field a person types words into gets the
   browser's own spell check, so a misspelt word is underlined in red as it
   is typed. Number, date and other non text fields are left alone, as is
   the search box of a dropdown (.selx) and anything marked data-nospell.
   Only the Inspection page (#content) and its View / Edit modals (.modal.im). */
export const SPELL_SKIP=/^(number|date|datetime-local|time|month|week|email|tel|url|password|hidden|checkbox|radio|file|color|range|button|submit|reset|image)$/i;
export function spellScan(){
  if(!sxnOn())return;
  document.querySelectorAll(['#content','.modal.im'].map(r=>r+' input:not([data-spell]),'+r+' textarea:not([data-spell])').join(',')).forEach(el=>{
    if(el.tagName==='INPUT'&&SPELL_SKIP.test(el.type||'text'))return;
    if(el.closest('.selx,[data-nospell]'))return;
    el.setAttribute('spellcheck','true');el.dataset.spell='1';
    if(!el.getAttribute('lang'))el.setAttribute('lang','en');
  });
}
export function fieldInput(f,v,idPrefix,onSelectChange){
  idPrefix=idPrefix||'f-';
  v=v==null?'':v;
  /* Client Contract: the Accounting company whose code prefixes the
     contract no. (PTIS-CTR-2026-27-00001). Stores the code. */
  if(f.t==='acctco'){
    const cur=String(v||ctrDefaultCompanyCode());
    const items=(ACCT_COMPANIES||[]).filter(c=>c.code).map(c=>({id:c.code,label:c.code+(c.name?' — '+c.name:'')}));
    if(cur&&!items.some(it=>it.id===cur))items.unshift({id:cur,label:cur});
    return selxId(idPrefix+f.k,cur,items,onSelectChange||null,'— choose company —');
  }
  /* Client Contract: a CRM quotation whose status is Won. Stores the
     quotation no.; picking one fills the contract (ctrApplyQuote). */
  if(f.t==='wonqt'){
    const cur=String(v);
    const items=(CTR_WON_QTNS||[]).map(q=>({id:q.quotationNo,label:q.quotationNo+(q.customerName?' — '+q.customerName:'')}));
    if(cur&&!items.some(it=>it.id===cur))items.unshift({id:cur,label:cur});
    return selxId(idPrefix+f.k,cur,items,onSelectChange||null,(CTR_WON_QTNS&&!CTR_WON_QTNS.length)?'— no Won quotations —':'— choose quotation —');
  }
  /* Approving is the HOD's act on the live system, so the option is not
     put in front of somebody who may not take it - though a record that
     is already Approved still shows it. */
  if(f.t==='select'){
    let opts=f.o.filter(o=>o!=='');
    if(f.k==='approval'){
      const cur=apprOf({approval:apprFromLabel(v)});
      const keys=apprOptions().slice();
      if(keys.indexOf(cur)<0)keys.push(cur);
      opts=keys.map(apprLabel);
      v=apprLabel(cur);                // unset reads as still being written
    }
    return selx(idPrefix+f.k,v,opts,onSelectChange||null,'\u2014 choose \u2014',
                f.k==='approval');
  }
  /* The work order number, out of what an administrator allocated, and
     out of nothing else - a number nobody allocated is a number two
     inspectors can reach for.

     With nothing left to pick the box is dead and says why. It is never
     a box to type in: the rule on the module refuses the save as well
     (MODULES.workorders.rule), so this is the plain statement of it
     rather than the enforcement. A work order that already exists keeps
     its own number in the list - see woAllocFree - so this only ever
     goes dead on a new one. */
  if(f.t==='woalloc'){
    const opts=woAllocFree(v);
    if(!opts.length)
      return '<input id=\"'+idPrefix+f.k+'\" value=\"'+esc(v)+'\" disabled>';
    return selx(idPrefix+f.k,String(v),opts,onSelectChange||null,'',true);
  }
  if(f.t==='locref'){
    /* The Add Location list and nothing else. A record keeps the place it
       was saved with even when that has left the list (selx). */
    return selx(idPrefix+f.k,v,jobLocNames(),onSelectChange||null,'— choose —',true);
  }
  if(f.t==='ref'){
    let rows=coll(f.coll).filter(r=>!f.filter||f.filter(r));
    if(f.narrowOn){
      /* Read off the form as it stands, so the list matches what is on
         screen rather than what was saved. Before the parent has been
         picked there is nothing to narrow to, and the whole list is
         offered rather than none of it. */
      const pe=document.getElementById(idPrefix+f.narrowOn);
      const pv=pe?String(pe.value||'').trim().toLowerCase():'';
      /* Compared without its capitals: the register spells one place
         BADIN and somebody typed Badin against its sub location, and a
         case-sensitive match would have quietly offered nothing - which
         is the same site spelled two ways, the very thing this is for. */
      if(pv)rows=rows.filter(r=>String(r[f.narrowBy]||'').trim().toLowerCase()===pv);
      /* narrowNeed: nothing is offered until the parent is picked - a
         work order's Contract No waits for its Bill To Customer. */
      else if(f.narrowNeed)rows=[];
    }
    const opts=[...new Set(rows.map(r=>r[f.dk]).filter(Boolean))];
    if(f.free)SELX_FREE.add(idPrefix+f.k);
    /* multi: more than one may be picked, kept as "A, B" - and with free,
       names not in the list may be typed in as well. */
    if(f.multi)return selxMulti(idPrefix+f.k,v,opts,onSelectChange||null,f.free?'\u2014 choose or type \u2014':'\u2014 choose \u2014',f.optLabel);
    return selx(idPrefix+f.k,v,opts,onSelectChange||null,f.free?'\u2014 choose or type \u2014':'\u2014 choose \u2014',false,f.optLabel);
  }
  if(f.t==='radio1')return radio1Html(idPrefix+f.k,v,f.o);
  if(f.t==='selectm')return selxMulti(idPrefix+f.k,v,f.o,onSelectChange||null,'— choose —');
  if(f.t==='refm')return selxMulti(idPrefix+f.k,v,coll(f.coll).map(r=>r[f.dk]).filter(Boolean),onSelectChange||null,'\u2014 choose \u2014');
  if(f.t==='area')return '<textarea id="'+idPrefix+f.k+'" rows="2">'+esc(v)+'</textarea>';
  if(f.t==='computed')return '<input id="'+idPrefix+f.k+'" value="'+esc(v)+'" disabled placeholder="auto">';
  if(f.t==='file'){
    // v is the record's id here (passed in by the caller), not a field
    // value. The hint div starts empty — fileFieldLoad() (called by whoever
    // rendered this, once it's actually in the DOM) fills it in once the
    // server lookup resolves; nothing to look up yet for a brand new record.
    return '<input type="file" id="'+idPrefix+f.k+'" accept="image/*,application/pdf" onchange="fileFieldPick(this,\''+idPrefix+f.k+'\')">'+
      '<div class="hint file-sel-note" id="file-hint-'+idPrefix+f.k+'" style="margin-top:4px"></div>';
  }
  return '<input id="'+idPrefix+f.k+'" type="'+(f.t==='number'?'number':f.t==='date'?'date':'text')+'"'+(f.t==='number'?' step="0.01"':'')+(f.t==='number'&&f.nospin?' class="nospin-num"':'')+' value="'+esc(v)+'"'+(f.ph?' placeholder="'+esc(f.ph)+'"':'')+(f.locked?' disabled':'')+'>';
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup(){
  window.addEventListener('scroll',selxFollow,true);
  window.addEventListener('resize',selxFollow);
  document.addEventListener('click',()=>selxCloseAll());
  setInterval(()=>document.querySelectorAll('.selx.sxn').forEach(sxnSync),400);
  (function sxnWatch(){
  if(typeof MutationObserver==='undefined')return;
  if(!document.body)return document.addEventListener('DOMContentLoaded',sxnWatch);
  let raf=0;
  new MutationObserver(()=>{if(!sxnOn())return;cancelAnimationFrame(raf);raf=requestAnimationFrame(sxnScan);})
    .observe(document.body,{childList:true,subtree:true});
  setTimeout(sxnScan,0);   // after the whole script has run, never during it
})();
  (function spellWatch(){
  if(typeof MutationObserver==='undefined')return;
  if(!document.body)return document.addEventListener('DOMContentLoaded',spellWatch);
  let raf=0;
  new MutationObserver(()=>{if(!sxnOn())return;cancelAnimationFrame(raf);raf=requestAnimationFrame(spellScan);})
    .observe(document.body,{childList:true,subtree:true});
  setTimeout(spellScan,0);
})();
}
