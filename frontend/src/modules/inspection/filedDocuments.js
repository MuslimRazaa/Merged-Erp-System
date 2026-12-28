import { IRT_SIGN_NAMES } from './printData.js';
import { esc, lsSet, toast, uid } from '../core/storage.js';
import { attPanelSrv, attSize } from '../core/attachments.js';
import { IR } from './reportSchemas.js';
import { irInspName } from './report.js';
import { IRT_MARKS, irtCertNo, irtCols, irtConsMax, irtEqCols, irtEqMax, irtF, irtFor, irtOff,
  irtPages, irtPerPage, irtPhotoHtml, irtRowMaxPics, irtRowPics, irtTickOn } from './signatures.js';
import { IR_LIB } from './equipmentPicker.js';
import { obEnqueue, obFileKey } from '../core/outbox.js';
import { WOF_KEYS } from './workOrderFill.js';
import { wofOwns, wofPickHtml, wofWoBox } from './allocation.js';
import { render } from '../core/router.js';

/* ---- a document filed with the report ------------------------------------
   Some reports are filed with a document of their own - a mill certificate,
   a third party's report. It is not merged into the printed sheet: this
   engine writes its own pages and cannot embed another PDF. It is kept with
   the record on the server, beside the report, so whoever opens the report
   can open it too.

   A report that has not been filed yet has no record to hang a file on, so
   what is picked is held here and sent up the moment filing gives it an id.
   A File cannot survive a reload, so nothing is held longer than that. */
export let IRT_PENDING={type:'',files:[]};
export const IRT_FILE_MAX=15*1048576;
/* What is waiting for THIS report. A document picked on one sheet and left
   unfiled used to go out with whatever was printed next, with no card on
   screen to show it was there; it is owned by the report it was picked for
   and invisible to every other. */
export function irtPendingFiles(){
  const t=irtFor();
  return (t&&t.attach&&IRT_PENDING.type===IR.type)?IRT_PENDING.files:[];
}
export function irtPendingClear(){ IRT_PENDING={type:'',files:[]}; }
export function irtFilePick(list){
  const t=irtFor();
  if(!t||!t.attach)return;                     // this sheet asks for none
  if(IRT_PENDING.type!==IR.type)IRT_PENDING={type:IR.type,files:[]};
  Array.from(list||[]).forEach(f=>{
    if(f.size>IRT_FILE_MAX){toast('"'+f.name+'" is larger than 15 MB — attach a smaller copy.','err');return;}
    IRT_PENDING.files.push(f);
  });
  render();
}
export function irtFileDrop(i){ irtPendingFiles().splice(i,1); render(); }
/* Filing has given the report an id, so whatever was waiting can go up. The
   queue is emptied either way: the form is cleared straight after, and a file
   left in it would end up on whatever report is typed next. */
/* Sends the documents that were waiting. The caller takes them off the
   queue before filing starts, so a report that fails to reach the server
   cannot leave its document behind for the next one. */
/* A File from a form input cannot be stored and cannot wait: it is a
   handle on something the page is holding, and it is gone on reload. So the
   bytes are read out and kept in the store beside the job that will send
   them. */
export function irtQueueFile(recId,file){
  const jobId=uid();
  const r=new FileReader();
  return new Promise(done=>{
    r.onload=()=>{
      lsSet(obFileKey(jobId),{name:file.name,type:file.type,data:r.result});
      obEnqueue({id:jobId,kind:'file',module:IR_LIB,recId,fileName:file.name});done();
    };
    r.onerror=()=>{toast('Could not read "'+file.name+'" \u2014 attach it again from Saved Reports.','err');done();};
    r.readAsDataURL(file);
  });
}
/* irtFlushFiles used to upload a report's documents here, in the .then() of
   the report's own push - which is why, offline, they were cleared off the
   card and never sent. The queue carries them now (irtQueueFile), and this
   is gone rather than left lying about for someone to call again. */
export function irtAttachHtml(t){
  if(!t.attach)return '';
  /* A report already in the library has somewhere to keep a file, so it is
     given the register's own panel - the server-backed one by name, not
     attPanel(): that picks between the server and this browser by looking the
     module up in SERVER_MODS, and the report library is not in it. Its
     records sync by their own path, but its files are on the server like
     everyone else's, and the browser-storage panel would show none of them. */
  if(IR.id)return attPanelSrv(IR_LIB,IR.id);
  const waiting=irtPendingFiles();
  const staged=waiting.map((f,i)=>
    '<div style="display:flex;align-items:center;gap:8px;padding:4px 0">\u{1F4CE} '+esc(f.name)+
    ' <span class="hint">('+attSize(f.size)+')</span>'+
    '<button class="btn ghost small" style="color:#b42318" onclick="irtFileDrop('+i+')">Remove</button></div>').join('');
  return '<div class="card no-print"><div class="card-h">Attached document'+
   '<span class="sp"></span><span class="hint" style="font-weight:400">'+
     (waiting.length?waiting.length+' waiting to be filed':'none yet')+'</span></div>'+
   '<div class="card-b">'+
   '<div class="dropzone" onclick="document.getElementById(\'irt-att\').click()">'+
     '<b>Click to attach a PDF</b> — filed with the report, not printed into it (max 15 MB)</div>'+
   '<input type="file" id="irt-att" multiple accept="application/pdf,.pdf" style="display:none"'+
     ' onchange="irtFilePick(this.files);this.value=\'\'">'+
   (staged||'<div class="hint" style="margin-top:8px">Nothing attached yet.</div>')+
   '<div class="hint" style="margin-top:8px">It goes up when the report is filed. '+
   'To add or remove one afterwards, open the report from Saved Reports.</div>'+
   '</div></div>';
}
/* Which location and sub location this sheet currently names, whichever
   of its keys it happens to use for them. */
export function irtCardHtml(){
  const t=irtFor();
  if(!t)return '';
  const b=irtF(t);
  const fld=f=>{
    const k=f[0];
    /* The sheet's signature box is not typed in - the signature prints
       there - and its name box is whoever signs: the Inspector, or the
       person picked as Reviewed by. Shown, so the card says what the
       sheet will. A name box with nobody picked yet is typed as before. */
    const as=(IRT_SIGN_NAMES[t.key]||{})[k];
    if(as==='off')return '';
    if(as){
      const p=as==='rev'?IR.fields.rev_by:(IR.fields.insp||irInspName());
      if(p)return '<div class="field autofill"><label>'+esc(f[1])+'</label><input value="'+esc(p)+
        '" readonly title="'+(as==='rev'?'Reviewed by, above':'The Inspector, above')+'"></div>';
    }
    /* The work order, and the four boxes it answers - see wofOwns. The
       work order is picked and the rest are shown, whichever of the
       sixty-eight descriptors rules them. irRecHeader reads the same
       keys. */
    if(WOF_KEYS.wo.indexOf(k)>=0)
      return '<div class="field"><label>'+esc(f[1])+'</label>'+
        wofPickHtml(b.f[k]||'','irt-'+k)+'</div>';
    if(wofOwns(k)||f[5]==='customer')return wofWoBox(f[1],b.f[k],'irt-'+k);
    /* A box the sheet rules a dozen lines deep is written in as a dozen
       lines, not squeezed into one. */
    if(f[5]==='wrap')
      return '<div class="field" style="grid-column:1/-1"><label>'+esc(f[1])+'</label>'+
        '<textarea rows="'+Math.min(8,Math.max(3,f[9]||3))+'" style="width:100%;resize:vertical"'+
        ' oninput="irtSet(&#39;'+k+'&#39;,this.value)">'+esc(b.f[k]||'')+'</textarea></div>';
    return '<div class="field"><label>'+esc(f[1])+'</label><input'+(f[5]==='date'?' type="date"':'')+
      ' value="'+esc(b.f[k]||'')+'" oninput="irtSet(\''+k+'\',this.value)"></div>';
  };
  /* One box per inspected item. The sheet's legend is the list of what may
     go in it, so the card offers exactly that and nothing else - typing an
     "X5" into a box the form does not know is how a report stops meaning
     anything. */
  const mfld=m=>'<div class="field"><label>'+esc(m[1])+'</label>'+
    '<select onchange="irtSetMark(\''+m[0]+'\',this.value)">'+
    IRT_MARKS.map(o=>'<option value="'+esc(o[0])+'"'+
      ((b.marks[m[0]]||'')===o[0]?' selected':'')+'>'+esc(o[1])+'</option>').join('')+
    '</select></div>';
  const marksOf=ms=>'<div class="fgrid">'+(ms||[]).map(mfld).join('')+'</div>';
  const cfld=c=>'<div class="field"><label>'+esc(c[1])+'</label><input value="'+esc(b.f[c[0]]||'')+
    '" oninput="irtSet(\''+c[0]+'\',this.value)"></div>';
  const sec=(title,body)=>'<div class="hint" style="margin:12px 0 6px">'+esc(title)+'</div>'+body;

  // Magnetising / penetrant options: the sheet ticks one box per line, so the
  // entry form offers exactly those boxes and nothing else.
  const tkfld=tk=>{
    // a line that takes more than one says so, and says so on the card
    const many=tk[6]==='many';
    return '<div class="field"><label>'+esc(tk[1])+
      (many?' <span class="hint" style="font-weight:400">\u2014 tick as many as apply</span>':'')+
      '</label><div style="display:flex;flex-wrap:wrap;gap:6px">'+
      tk[3].map(o=>'<button class="btn small'+(irtTickOn(b,tk[0],o[0])?'':' ghost')+
        '" onclick="'+(many?'irtToggleTick':'irtSetTick')+
        '(\''+tk[0]+'\',\''+esc(o[0]).replace(/'/g,"\\'")+'\')">'+
        (irtTickOn(b,tk[0],o[0])?'\u2713 ':'')+esc(o[0])+'</button>').join('')+
      '</div></div>';
  };
  const ticks='<div class="fgrid">'+t.ticks.map(tkfld).join('')+'</div>';

  // Measuring & test equipment — as many slots as the sheet prints
  const eqMax=irtEqMax(t),fixed=t.eq.fixed;
  const eqCols=irtEqCols(t);
  const eq='<div class="tblwrap"><table><thead><tr><th style="width:34px">#</th>'+
    (t.eq.names?'<th>Line</th>':'')+
    eqCols.map(c=>'<th>'+esc(c[1])+'</th>').join('')+'</tr></thead><tbody>'+
    Array.from({length:eqMax},(_,i)=>{
      const r=b.eq[i]||{};
      return '<tr><td class="num">'+(i+1)+'</td>'+
        (t.eq.names?'<td><b>'+esc(t.eq.names[i])+'</b></td>':'')+
        eqCols.map((c,ci)=>'<td>'+((fixed&&ci===0)?'<b>'+esc(fixed[i])+'</b>'
          :'<input'+(c[2]==='date'?' type="date"':'')+' style="width:100%" value="'+esc(r[c[0]]||'')+
            '" oninput="irtSetEq('+i+',\''+c[0]+'\',this.value)">')+'</td>').join('')+'</tr>';
    }).join('')+'</tbody></table></div>'+
    (fixed?'':'<div class="hint" style="margin-top:6px">The sheet prints slots 1\u2013'+(eqMax/2)+
      ' down the left column and the rest down the right.</div>');

  // Consumable traceability
  const cn=t.cons.names,ccols=t.cons.cols.filter(c=>c[0]!=='consumable');
  const cons='<div class="tblwrap"><table><thead><tr><th style="width:34px">#</th><th>Consumable</th>'+
    ccols.map(c=>'<th>'+esc(c[1])+'</th>').join('')+'</tr></thead><tbody>'+
    Array.from({length:irtConsMax(t)},(_,i)=>{
      const r=b.cons[i]||{};
      return '<tr><td class="num">'+(i+1)+'</td>'+
        '<td>'+(cn?'<b>'+esc(cn[i])+'</b>'
          :'<input style="width:100%" value="'+esc(r.consumable||'')+'" oninput="irtSetCons('+i+',\'consumable\',this.value)" placeholder="ink / contrast / fluorescent">')+'</td>'+
        ccols.map(c=>'<td><input'+(/expiry/i.test(c[0])?' type="date"':'')+' style="width:100%" value="'+
          esc(r[c[0]]||'')+'" oninput="irtSetCons('+i+',\''+c[0]+'\',this.value)"></td>').join('')+'</tr>';
    }).join('')+'</tbody></table></div>';

  // Summary of inspection
  const summary='<div class="fgrid">'+t.sum.map(s=>
    '<div class="field"><label>'+esc(s[1])+'</label><input class="num" value="'+esc(b.sum[s[0]]||'')+
    '" oninput="irtSetSum(\''+s[0]+'\',this.value)"></div>').join('')+'</div>';

  const limits=!t.limits?'':(t.limits||[]).map(L=>
   '<div class="hint" style="margin:12px 0 6px">'+esc(L.label)+'</div>'+
   '<div class="tblwrap"><table><thead><tr>'+
   (t.limitCols||[]).map(k=>{const c=t.cols.find(c=>c[0]===k);return '<th>'+esc(c?c[1]:k)+'</th>';}).join('')+
   '</tr></thead><tbody><tr>'+
   (t.limitCols||[]).map(k=>'<td><input style="width:100%;min-width:62px" value="'+esc((b[L.key]||{})[k]||'')+
     '" oninput="irtSetLimit(\''+L.key+'\',\''+k+'\',this.value)"></td>').join('')+
   '</tr></tbody></table></div>').join('')+
   '<div class="hint" style="margin-top:6px">These lines print above and below the item, exactly as the certified sheet rules them.</div>';
  // fields above the item grid are the report header, those below it are its
  // notes; a sheet with no grid of its own has only a header
  const split=t.rowY.length?t.rowY[0]:-1;
  const hdr=t.fields.filter(f=>f[3]>split);
  const foot=t.fields.filter(f=>f[3]<=split);
  return '<div class="card"><div class="card-h">'+esc(t.code)+' template fields '+
    '<span class="hint" style="font-weight:400">\u2014 printed onto the certified sheet</span></div><div class="card-b">'+
   '<div class="fgrid"><div class="field"><label>Certificate No (auto)</label><input value="'+esc(irtCertNo(t))+'" disabled></div></div>'+
   sec('Report header','<div class="fgrid">'+hdr.map(fld).join('')+'</div>')+
   // a sheet that rules neither of these is not asked for them
   // a sheet filled from the M&TE card is not asked for it twice
   (eqMax&&!t.eq.shared?sec('Measuring & test equipment',
      '<div style="margin:0 0 6px"><button class="btn ghost small" onclick="irtImportMte()">'
      +'\u2193 Import from M&amp;TE register</button></div>'+eq):'')+
   (irtConsMax(t)?sec('Consumable traceability',cons):'')+
   /* What this group of boxes is about. Most of these sheets are magnetic
      particle inspection; the two penetrant sheets are not, and said so on
      the card only for one of them. A sheet that names its own title still
      wins. */
   (t.ticks.length?sec(t.tickTitle||
      (t.key==='NM'||t.key==='DPT'?'Dye penetrant testing'
                                  :'Magnetic particle inspection'),ticks):'')+
   ((t.marks||[]).length?sec('Inspected items',marksOf(t.marks)):'')+
   (t.centred.length?sec('Process detail','<div class="fgrid">'+t.centred.map(cfld).join('')+'</div>'):'')+
   (foot.length?sec('Notes',  '<div class="fgrid">'+foot.map(fld).join('')+'</div>'):'')+
   // a fixed multi-page form asks its later pages' questions in sections of
   // their own, so the card reads in the order the sheet is printed
   (t.more||[]).map((m,i)=>{
     const head=m.title||('Page '+(i+2));
     return ((m.marks||[]).length?sec(head+' \u2014 inspected items',marksOf(m.marks)):'')+
            ((m.ticks||[]).length?sec(head+' \u2014 boxes',
              '<div class="fgrid">'+m.ticks.map(tkfld).join('')+'</div>'):'')+
            (m.fields.length?sec(head,'<div class="fgrid">'+m.fields.map(fld).join('')+'</div>'):'');
   }).join('')+
   limits+
   (t.sum.length?sec('Summary of inspection',summary):'')+
  '</div></div>'+irtRowsHtml(t)+irtPhotoHtml(t)+irtAttachHtml(t);
}
/* The results grid, one line per inspected item, each with its own picture. */
export function irtRowsHtml(t){
  if(!t.cols.length)return '';          // a sheet with no item grid of its own
  const b=irtF(t),rows=b.rows,cols=irtCols(t).filter(c=>c[0]!=='sno');
  const maxPics=irtRowMaxPics(t);
  const numbered=t.cols.length&&t.cols[0][0]==='sno';  // some sheets rule no S.No column
  const optBoxes=(t.optional||[]).map(o=>
    '<label style="display:inline-flex;align-items:center;gap:6px;margin-right:14px;font-weight:400">'+
    '<input type="checkbox"'+(irtOff(t,o.key)?' checked':'')+
      ' onchange="irtSetOpt(\''+o.key+'\',this.checked,\''+t.key+'\')">'+esc(o.label)+'</label>').join('');
  /* What it says instead of refusing: how many lines there are, and how
     many sheets of paper that comes to. Worked out by the same function
     the printing uses, so it cannot say one thing and print another. */
  const np=irtPages(t).length,per=irtPerPage(t);
  return '<div class="card"><div class="card-h">Inspection results'+
   '<span class="sp"></span><span class="hint" style="font-weight:400;margin-right:8px">'+
     rows.length+' line'+(rows.length===1?'':'s')+' \u2014 '+
     (np>1?np+' pages, '+per+' to a page':'one page, room for '+per)+'</span>'+
   '</div>'+
   '<div class="card-b">'+
   (optBoxes?'<div style="margin-bottom:10px">'+optBoxes+'</div>':'')+
   '<div class="tblwrap"><table><thead><tr>'+
   (t.perCert?'<th style="width:150px">Certificate No</th>':'')+
   (numbered?'<th style="width:34px">S.No</th>':'')+
   cols.map(c=>'<th>'+esc(c[1])+'</th>').join('')+
   '<th class="no-print" style="width:118px">Image</th><th class="no-print" style="width:30px"></th></tr></thead><tbody>'+
   rows.map((r,i)=>'<tr>'+
     // read, not filled in: one line is one certificate, and this is its number
     (t.perCert?'<td><input style="width:100%" value="'+esc(irtCertNo(t,i))+'" disabled></td>':'')+
     (numbered?'<td class="num">'+(i+1)+'</td>':'')+
     cols.map(c=>c[5]==='check'
     ?'<td style="text-align:center"><input type="checkbox"'+(r[c[0]]?' checked':'')+
       ' onchange="irtSetRow('+i+',\''+c[0]+'\',this.checked?\'YES\':\'\',\''+t.key+'\')"></td>'
     :'<td><input'+(c[5]==='date'?' type="date"':'')+' style="width:100%;min-width:62px" value="'+esc(r[c[0]]||'')+
       '" oninput="irtSetRow('+i+',\''+c[0]+'\',this.value,\''+t.key+'\')"></td>').join('')+
     '<td class="no-print" style="white-space:nowrap">'+
       (maxPics>1
         ?(irtRowPics(r).length?'<span class="pill b">'+irtRowPics(r).length+'/'+maxPics+'</span> ':'')+
          irtRowPics(r).map((src,k)=>'<img src="'+src+'" alt="" style="height:24px;border-radius:3px;margin-right:3px;vertical-align:middle">'+
            '<button class="del" title="Remove" onclick="irtRowPicDel('+i+','+k+',\''+t.key+'\')">\u232b</button>').join('')+
          '<button class="btn ghost small"'+(irtRowPics(r).length>=maxPics?' disabled':'')+
            ' onclick="document.getElementById(\'irt-img-'+i+'\').click()">\u25a3 Add</button>'+
          '<input type="file" id="irt-img-'+i+'" accept="image/*" multiple style="display:none" onchange="irtRowImg('+i+',this.files,\''+t.key+'\')">'
         :(r.img?'<img src="'+r.img+'" alt="line '+(i+1)+'" style="height:26px;border:1px solid var(--line);border-radius:3px;vertical-align:middle">':'')+
          '<button class="btn ghost small" onclick="document.getElementById(\'irt-img-'+i+'\').click()">\u25a3 '+(r.img?'Replace':'Add')+'</button>'+
          '<input type="file" id="irt-img-'+i+'" accept="image/*" style="display:none" onchange="irtRowImg('+i+',this.files,\''+t.key+'\')">'+
          (r.img?'<button class="del" title="Remove image" onclick="irtRowImgDel('+i+',\''+t.key+'\')">\u232b</button>':''))+
     '</td>'+
     '<td class="no-print"><button class="del" onclick="irtRowDel('+i+',\''+t.key+'\')">\u2715</button></td></tr>').join('')+
   '</tbody></table></div>'+
   '<div style="margin-top:8px"><button class="btn small" onclick="irtRowAdd(\''+t.key+'\')">+ Add line</button></div>'+
   '<div class="hint" style="margin-top:6px">'+
   (t.photoCells
     ? 'A line’s picture goes into the next free box of the '+t.photoCells.length+
       ' the sheet rules for pictures; the rest stay empty.'
     : 'A line with a picture gets a page of its own, with the picture '+
       'stretched across the full width of the grid.')+
   '</div></div></div>';
}
