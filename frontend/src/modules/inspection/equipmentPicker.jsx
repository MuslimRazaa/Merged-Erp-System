import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { closeModal, esc, lsGet, lsSet, openModal, toast, uid } from '../core/storage.jsx';
import { APPR_APPROVED, APPR_INPROC, apprLabel, apprLocked, apprOf, apprPill } from '../core/approval.jsx';
import { pbImg, pbQueue } from '../core/auth.js';
import { isAdmin } from '../core/masterData.jsx';
import { coll } from '../crm/services.jsx';
import { woDmy } from './workOrderPdf.js';
import { IR, irStampEmp, set_IR } from './reportSchemas.jsx';
import { irNextReportNo, irStampDocId } from './report.jsx';
import { DP_IMG_BOT, DP_ROW_BOUNDS } from './reportScreen.jsx';
import { irtEqMax, irtF, irtFor, irtMteFill } from './signatures.jsx';
import { irtPendingClear, irtPendingFiles } from './filedDocuments.jsx';
import { irSave } from './criteria.jsx';
import { irImgQueue } from '../core/photos.js';
import { irRecHeader } from './allocation.jsx';
import { render } from '../core/router.jsx';

/* ---- picking equipment off the M&TE register ------------------------------
   One picker for both places that ask for M&TE: the card every report
   carries, and the equipment block the certified sheets rule. Which one
   asked is remembered in MTEPICK.dest, and only the adding differs - the
   certified block has a fixed number of slots, the card has as many rows as
   you like. */
export const MTEPICK = { dest: 'card', sel: {}, q: '' };
// what the register calls each thing, and how wide it reads on screen
export const MTEPICK_COLS = [
  ['eqid', 'Equipment ID', 110],
  ['name', 'Equipment / instrument', 0],
  ['make', 'Make / model', 0],
  ['sn', 'Serial no.', 110],
  ['certno', 'Cal. cert no.', 110],
  ['provider', 'Calibrated by', 0],
  ['caldate', 'Cal. date', 96],
  ['due', 'Cal. due', 96],
  ['status', 'Status', 96],
];
export function mtePickKey(r, i) {
  return String(r.id || r.sn || r.eqid || 'row-' + i);
}
/* The serials already on the report, so the register cannot be added twice -
   the duplication this picker replaces is exactly what that would bring
   back. */
export function mtePickHave() {
  const have = {};
  if (MTEPICK.dest === 'irt') {
    const t = irtFor();
    if (!t) return have;
    (irtF(t).eq || []).forEach((e) => {
      if (e && e.sn) have[e.sn] = 1;
    });
  } else {
    (IR.eq || []).forEach((e) => {
      if (e && e.sn) have[e.sn] = 1;
    });
  }
  return have;
}
export function mtePickOpen(dest) {
  const rows = coll('calibrations');
  if (!rows.length) {
    alert('No equipment in the M&TE / Calibration register (Compliance section). Add equipment there first.');
    return;
  }
  MTEPICK.dest = dest || 'card';
  MTEPICK.sel = {};
  MTEPICK.q = '';
  const q = document.getElementById('mtepick-q');
  if (q) q.value = '';
  mtePickRender();
  openModal('mtepickmodal');
}
/* Search across everything the register holds, not just the name: an
   inspector looking for a gauge knows its serial, or the certificate number
   on the sticker, as often as what it is called. */
export function mtePickRows() {
  const q = MTEPICK.q.trim().toLowerCase();
  const rows = coll('calibrations');
  if (!q) return rows;
  const words = q.split(/\s+/);
  return rows.filter((r) => {
    const hay = MTEPICK_COLS.map((c) => String(r[c[0]] || ''))
      .join(' ')
      .toLowerCase();
    return words.every((w) => hay.indexOf(w) >= 0);
  });
}
export function mtePickRender() {
  const body = document.getElementById('mtepick-body');
  if (!body) return;
  const all = coll('calibrations'),
    rows = mtePickRows(),
    have = mtePickHave();
  const free = mtePickFree();
  const pickable = rows.filter((r, i) => !have[r.sn]);
  const allOn = pickable.length > 0 && pickable.every((r) => MTEPICK.sel[mtePickKey(r, all.indexOf(r))]);
  show(
    body,
    <>
      {rows.length ? (
        <div className="tblwrap" style={{ maxHeight: '48vh', overflow: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th style={{ width: '34px' }}>
                  <input
                    type="checkbox"
                    defaultChecked={!!allOn}
                    disabled={pickable.length ? undefined : true}
                    onChange={(event) => mtePickAll(event.currentTarget.checked)}
                    title="Select all"
                  />
                </th>
                {MTEPICK_COLS.map((c, i) => (
                  <th key={i} style={c[2] ? { width: `${c[2]}px` } : undefined}>
                    {c[1]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const k = mtePickKey(r, all.indexOf(r)),
                  on = !!MTEPICK.sel[k],
                  already = !!have[r.sn];
                return (
                  <tr key={i} style={already ? { opacity: '.55' } : undefined}>
                    <td>
                      <input
                        type="checkbox"
                        defaultChecked={!!on}
                        disabled={!!already}
                        onChange={(event) => mtePickToggle(str(k), event.currentTarget.checked)}
                      />
                    </td>
                    {MTEPICK_COLS.map((c, i) => {
                      let v = r[c[0]] || '';
                      if (c[0] === 'caldate' || c[0] === 'due') v = v ? woDmy(v) : '';
                      if (c[0] === 'name' && already)
                        return (
                          <td key={i}>
                            {v} <span className="pill">on this report</span>
                          </td>
                        );
                      return <td key={i}>{v}</td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">Nothing in the register matches that.</div>
      )}
      <div className="hint" style={{ marginTop: '8px' }}>
        {mtePickCount()}
        {' of '}
        {rows.length}
        {' selected'}
        {rows.length !== all.length ? ' \u00b7 ' + all.length + ' in the register' : null}
        {free != null ? ' \u00b7 this sheet prints ' + free + ' more slot' + (free === 1 ? '' : 's') : null}
      </div>
    </>,
  );
  mtePickSync();
}
/* How many slots are left to fill, where that is a limit at all: the
   certified sheets rule a fixed block, the card does not. */
export function mtePickFree() {
  if (MTEPICK.dest !== 'irt') return null;
  const t = irtFor();
  if (!t) return null;
  const b = irtF(t),
    max = irtEqMax(t);
  let n = 0;
  for (let i = 0; i < max; i++) {
    const e = b.eq[i];
    if (!e || !(e.equipment || e.sn)) n++;
  }
  return n;
}
export function mtePickCount() {
  return Object.keys(MTEPICK.sel).filter((k) => MTEPICK.sel[k]).length;
}
export function mtePickSync() {
  const b = document.getElementById('mtepick-go');
  if (!b) return;
  const n = mtePickCount();
  b.disabled = !n;
  b.textContent = n ? 'Add ' + n + ' to the report' : 'Add selected';
}
// Searching re-draws the table only, so the box being typed in keeps focus.
export function mtePickSearch(v) {
  MTEPICK.q = v || '';
  mtePickRender();
}
export function mtePickToggle(k, on) {
  if (on) MTEPICK.sel[k] = 1;
  else delete MTEPICK.sel[k];
  mtePickRender();
}
export function mtePickAll(on) {
  const all = coll('calibrations'),
    have = mtePickHave();
  mtePickRows().forEach((r) => {
    if (have[r.sn]) return;
    const k = mtePickKey(r, all.indexOf(r));
    if (on) MTEPICK.sel[k] = 1;
    else delete MTEPICK.sel[k];
  });
  mtePickRender();
}
/* The chosen rows, in the order the register lists them. */
export function mtePickChosen() {
  const all = coll('calibrations'),
    have = mtePickHave();
  return all.filter((r, i) => MTEPICK.sel[mtePickKey(r, i)] && !have[r.sn]);
}
export function mtePickAdd() {
  const chosen = mtePickChosen();
  if (!chosen.length) return;
  let n = chosen.length,
    left = 0;
  if (MTEPICK.dest === 'irt') {
    const r2 = irtMteFill(chosen);
    n = r2.added;
    left = r2.left;
  } else {
    chosen.forEach((r) =>
      IR.eq.push({
        id: r.eqid || '',
        desc: (r.name || '') + (r.make ? ' \u2014 ' + r.make : ''),
        sn: r.sn || '',
        cert: r.certno || '',
        cal: r.caldate || '',
        due: r.due || '',
      }),
    );
  }
  closeModal('mtepickmodal');
  irSave();
  render();
  // saying "0 added" and then why is backwards: when nothing fitted, the
  // reason is the whole message
  const whyNot = left + ' would not fit — the sheet prints no more slots.';
  toast(n ? n + ' equipment row' + (n === 1 ? '' : 's') + ' added.' + (left ? ' ' + whyNot : '') : whyNot, left ? 'err' : 'ok');
}
export function irImportMte() {
  mtePickOpen('card');
}
/* Attach one image to an inspection row. Re-encoded to JPEG because the
   built-in PDF engine embeds DCTDecode streams only — and flattened onto
   white first, so a transparent PNG doesn't come out black.

   The picture is resampled to the exact shape of the cell it will print in
   (see DP_IMG_* / DP_ROW_BOUNDS) at 300 dpi, rather than just being shrunk.
   Scaling to the long side wasted the budget: a wide strip ended up around
   190 dpi across — soft as soon as the client zoomed in — while its height
   carried 570 dpi that the 140pt-tall cell could never show. Baking the
   stretch here also means a good resampler averages the pixels, instead of
   the PDF viewer squashing them and dropping thin horizontal lines. */
export const IR_IMG_DPI = 300;
export function irRowImage(i, files) {
  const f = files && files[0];
  if (!f || !f.type.startsWith('image/')) return;
  const img = pbImg(new Image());
  img.onload = () => {
    const boxW = 1211.7 - 13.62 - 3,
      boxH = DP_IMG_BOT - DP_ROW_BOUNDS[1] - 3; // printed cell, in points
    // Never invent detail: stop at the source's own width.
    const w = Math.max(1, Math.min(img.width, Math.round((boxW / 72) * IR_IMG_DPI)));
    const h = Math.max(1, Math.round((w * boxH) / boxW));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const cx = cv.getContext('2d');
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, w, h);
    cx.drawImage(img, 0, 0, w, h);
    // 0.95 keeps thin coloured traces free of JPEG fringing. Reports live in
    // the browser's storage (a few MB in total), so a picture that comes out
    // unusually heavy is re-encoded once rather than risking a failed save.
    let out = cv.toDataURL('image/jpeg', 0.95);
    if (out.length > 1200000) out = cv.toDataURL('image/jpeg', 0.86);
    IR.items[i].img = out;
    irSave();
    render();
  };
  img.src = URL.createObjectURL(f);
}
export function irPhotos(files) {
  [...files].forEach((f) => {
    if (!f.type.startsWith('image/')) return;
    const img = pbImg(new Image());
    img.onload = () => {
      const sc2 = Math.min(1, 1400 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * sc2);
      cv.height = Math.round(img.height * sc2);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      IR.photos.push({ src: cv.toDataURL('image/jpeg', 0.82), cap: '' });
      irSave();
      render();
    };
    img.src = URL.createObjectURL(f);
  });
}
/* Picking a status on the form is picking a field, nothing more. It used
   to rewrite the library's copy and re-queue it the moment it was
   touched, which is why the form died under the inspector mid-report.
   It is written down with the report when the report is filed. */
export function irSetApproval(v) {
  IR.approval = apprOf({ approval: v });
  irSave();
  render();
}
/* Pulling a filed report back, from the modal that refused to open it.
   The library's copy is the one that was closed, so it is the one that
   is opened again. */
export function irUnrelease(id) {
  const lib = lsGet('ir_library', []),
    i = lib.findIndex((r) => r.id === id);
  if (i < 0) return;
  lib[i].approval = APPR_INPROC;
  lib[i]._dirty = true;
  lib[i]._sync = 'pending';
  lsSet('ir_library', lib);
  pbQueue('Updating the report…', irImgQueue(lib[i], null));
  if (IR && IR.id === id) {
    IR.approval = APPR_INPROC;
    irSave();
  }
  toast('Back in process \u2014 the report can be opened and corrected.', 'ok');
  render();
}
/* Said once, at the top, in the words an inspector would use. */
export function apprBarHtml(rec) {
  const a = apprOf(rec);
  if (a === APPR_INPROC) return '';
  return (
    <div className="appr-bar">
      {apprPill(a)}
      <span>
        {a === APPR_APPROVED
          ? 'Approved on the live system. This report is closed to editing.'
          : 'Released for approval, so it is closed to editing. To correct it, ' + 'set Approval back to In Process.'}
      </span>
    </div>
  );
}
/* Clicking Open on a closed document used to land you in a form that
   swallowed every keystroke without a word. The reason is given first,
   and then it opens anyway: reading and printing a released report is
   the ordinary thing to want, and setting one back to In Process is
   done on the form itself. */
export let APPR_LOCK_BACK = null;
// a dead end is only a dead end if nobody says who holds the key
export function apprLockAsk(rec, what, go, back) {
  if (!apprLocked(rec)) {
    go();
    return;
  }
  const a = apprOf(rec);
  /* Undoing a release is an administrator's act, whatever the state. An
     inspector who could take their own report back out of approval
     could edit one the office has already been told is finished, which
     is the thing this whole gate exists to stop. */
  APPR_LOCK_BACK = back && isAdmin() ? back : null;
  document.getElementById('apprlock-title').textContent = apprLabel(a);
  show(
    document.getElementById('apprlock-body'),
    <>
      <div className="appr-bar">
        {apprPill(a)}
        <span>
          {'This '}
          {what}
          {' is '}
          {apprLabel(a).toLowerCase()}, so it is closed to editing.
        </span>
      </div>
      <p style={{ margin: '12px 0 0', fontSize: '13px', lineHeight: '1.6' }}>
        {a === APPR_APPROVED
          ? 'It has been accepted on the live system and cannot be changed as it stands. '
          : 'It cannot be changed while it is waiting. '}
        {APPR_LOCK_BACK
          ? 'Set it back to In Process to correct it, and release it again ' + 'when it is right.'
          : 'Only an Administrator can set it back to In Process.'}
      </p>
      <p className="hint" style={{ margin: '10px 0 0' }}>
        The ↓ PDF and Print buttons on its line still work.
      </p>
    </>,
  );
  const b = document.getElementById('apprlock-back');
  if (b) b.style.display = APPR_LOCK_BACK ? '' : 'none';
  openModal('apprlockmodal');
}
export function apprLockBack() {
  closeModal('apprlockmodal');
  const back = APPR_LOCK_BACK;
  APPR_LOCK_BACK = null;
  if (back) back();
}
/* Releasing explains itself when it matters - in the modal that refuses
   to open the filed report. Saying it under the picker as well said it
   before it was true, to somebody still writing. */
export function apprHint(s) {
  return s === APPR_APPROVED ? 'Accepted by the HOD on the live system.' : '';
}
export function irStore() {
  /* What is locked is the copy the library holds, not the report on the
     screen. So this reads the STORED record: filing a report that is
     released on the form is how it becomes released, and must go
     through; re-filing over one the library already holds as released
     must not. Reading apprLocked(IR) instead - the draft - refused the
     very press that was meant to file it. */
  const filed = lsGet('ir_library', []).find((r) => r.id === IR.id);
  if (filed && apprLocked(filed)) {
    /* Not 'change it on the form': the form no longer unlocks anything,
       because what is locked is the copy below. Saved Reports is where
       it is pulled back, and the Open button there says so. */
    toast(
      apprLabel(apprOf(filed)) +
        ' — this report is already filed and ' +
        'closed. Open it in Saved Reports to set it back to In Process.',
      'err',
    );
    return;
  }
  if (!IR.fields.no) IR.fields.no = irNextReportNo(); // stamped once, on the first filing
  // lift the customer, location, work order and date off whichever card this
  // form keeps them on, so the record the server gets carries them as well
  Object.assign(IR.fields, Object.fromEntries(Object.entries(irRecHeader(IR)).filter(([k, v]) => v && !IR.fields[k])));
  irStampEmp();
  irStampDocId();
  const lib = lsGet('ir_library', []);
  const rec = JSON.parse(JSON.stringify(IR));
  // a specimen that has been worked on and filed is somebody's report now
  delete rec._local;
  const now = new Date().toISOString();
  if (!rec.id) {
    rec.id = uid();
  }
  /* When it was first filed and when it was last touched, kept apart: a
     report amended three weeks later is still the report of that day's
     inspection, and the library sorts by the one and the queue reasons
     about the other. */
  rec.approval = apprOf(rec); // new reports are still being written
  if (!rec.createdAt) rec.createdAt = now;
  rec.updatedAt = now;
  rec.savedAt = now; // what the library has always read
  const i = lib.findIndex((r) => r.id === rec.id);
  if (i >= 0) lib[i] = rec;
  else lib.push(rec);
  rec._dirty = true;
  rec._sync = 'pending'; // cleared once the server has it
  lsSet('ir_library', lib);
  /* The documents come off the entry card - they belong to this report now,
     not to the next one - and go into the queue with it. They used to be
     cleared here and uploaded only inside the push's .then(), so offline
     they were cleared, never sent, and never mentioned again. */
  const att = irtPendingFiles().slice();
  irtPendingClear();
  /* The photographs come out here and go up as files of their own, once
     each. Not awaited: the report is already saved on this machine, and
     irLibPush puts anything still flagged on the queue if this does not
     finish. */
  pbQueue('Saving the report…', irImgQueue(rec, att));
  // Filed — clear the form down to a blank report of the same type so the next
  // one can be typed straight away. The saved copy lives in the library; open
  // it from Saved Reports to amend it.
  const keepType = IR.type;
  set_IR({ type: keepType, fields: {}, items: [{}], eq: [], photos: [], ac: {}, dp: {}, id: null });
  irSave();
  toast('Report ' + (rec.fields.no || '(no number)') + ' saved to the library — form cleared for the next one.', 'ok');
  render();
}
/* ---- the report library lives on the server ------------------------------
   Reports used to sit in localStorage, so a report written on one computer
   was invisible everywhere else. They now go through the same records API the
   other shared modules use, under the module name "ir_library".

   Nothing here blocks on the network: if the server can't be reached the
   report is still saved on this machine and flagged, and the flagged ones are
   pushed on the next pull that does get through — which is what the field
   inspectors need. */
export const IR_LIB = 'ir_library';
