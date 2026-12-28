import { set_IR_PDF_AFTER } from '../pdf/engine.js';
import { IR_LIB } from '../core/photos.js';
import { apprLockAsk } from '../core/approvalLock.jsx';
import { irRecHeader } from './recordHeader.jsx';
import { show } from '../../ui/show.jsx';
import { on, str } from '../../ui/dom.js';
import { lsGet, lsSet, toast } from '../core/storage.jsx';
import { apprOf, apprPill } from '../core/approval.jsx';
import { go } from '../core/navigation.js';
import { pbQueue, pbRun } from '../core/auth.js';
import { selx } from '../core/searchSelect.jsx';
import { imAskDel, imDate, imIc } from '../core/recordEditor.jsx';
import { dlBlob, pdfPreview } from '../core/export.js';
import { IR, set_IR } from './reportSchemas.jsx';
import { signNames, signWarm } from './signatures.jsx';
import { irJoinBytes, irPdf, irPdfBuild, pdfLibLoad } from './printSheet.js';
import { irSave } from './criteria.jsx';
import { irUnrelease } from './equipmentPicker.jsx';
import { irImgEnsure, irImgHydrate } from '../core/photos.js';
import { obBlocked, obEnqueue, obPendingFor } from '../core/outbox.js';
import { irLibEnsure } from './specimens.js';
import { loadDrawings } from './printData.js';
import { render } from '../core/router.jsx';

/* ---- saved reports: search, open, download, print ---- */
export let IRQ = { from: '', to: '', no: '', client: '', loc: '', wo: '', type: '' };
/* Has anything been asked for yet? The library runs to hundreds of reports,
   so the list below stays empty until it has been given something to look
   for - see irLibTable. */
export let IRQ_ALL = false;
export function irqActive() {
  return IRQ_ALL || Object.keys(IRQ).some((k) => String(IRQ[k] || '').trim() !== '');
}
/* Asked for everything, which is a search like any other - it just has no
   conditions on it. */
export function irqShowAll() {
  IRQ_ALL = true;
  render();
}
export function irLibRows() {
  if (!irqActive()) return [];
  const q = (s) => String(s == null ? '' : s).toLowerCase();
  const has = (v, f) => !f || q(v).includes(q(f));
  return lsGet('ir_library', [])
    .filter((r) => {
      const f = r.fields || {},
        h = irRecHeader(r);
      // the date on the sheet, or failing that the day it was filed: a report
      // somebody is looking for on the day they wrote it usually has the
      // second and not the first
      const d = h.date || h.filed;
      if (IRQ.from && (!d || d < IRQ.from)) return false;
      if (IRQ.to && (!d || d > IRQ.to)) return false;
      return has(f.no, IRQ.no) && has(h.client, IRQ.client) && has(h.loc, IRQ.loc) && has(h.wo, IRQ.wo) && has(r.type, IRQ.type);
    })
    .slice()
    .reverse();
}
/* One saved report as bytes, built exactly as the ↓ PDF button on its line
   builds it: the certified sheet, then any document filed against it.
   IR_PDF_AFTER is the hook printing already uses to take the finished bytes
   before they reach the browser. */
export function irOneBytes(r, note) {
  return (async () => {
    let got = null;
    await irWith(r.id, () => {
      set_IR_PDF_AFTER((b) => {
        got = b;
        return true;
      });
      try {
        irPdfBuild();
      } finally {
        set_IR_PDF_AFTER(null);
      }
    });
    if (!got) throw new Error('nothing was printed for ' + ((r.fields || {}).docId || r.id));
    return got;
  })().then((bytes) =>
    irJoinBytes(bytes, r.id, null).then((j) => {
      /* Gathered rather than announced one report at a time: a search of
       forty reports printed offline would otherwise raise forty of the
       same message. */
      if (note) {
        if (j.away) note.away = true;
        (j.missed || []).forEach((m) => note.missed.push(m));
      }
      return j.bytes;
    }),
  );
}
/* Every report the search found, joined into one file in the order the list
   shows them. The same form filled in twice is two sets of pages in that
   file, not two downloads. */
export async function irLibMergedBytes(rows, note) {
  if (rows.length === 1) return irOneBytes(rows[0], note);
  const PDFLib = await pdfLibLoad();
  const all = await PDFLib.PDFDocument.create();
  for (const r of rows) {
    const one = await irOneBytes(r, note);
    const src = await PDFLib.PDFDocument.load(one, { ignoreEncryption: true });
    (await all.copyPages(src, src.getPageIndices())).forEach((p) => all.addPage(p));
  }
  return all.save();
}
export function irLibFname(rows) {
  return 'saved-inspection-reports-' + rows.length;
}
/* Build what the search found, then do something with it. Building can take
   a moment for a long list, so it says what it is doing first. */
export function irAllThen(what, fn) {
  const rows = irLibRows();
  if (!rows.length) {
    toast('Nothing to ' + what + ' \u2014 search for some reports first.', 'err');
    return;
  }
  toast('Building ' + rows.length + ' report' + (rows.length > 1 ? 's' : '') + ' into one file\u2026', 'ok');
  /* One note for the whole build: what could not be fetched is said once,
     after the file is in front of them, and never instead of it. */
  const note = { away: false, missed: [] };
  pbRun('Building ' + rows.length + ' report' + (rows.length > 1 ? 's' : '') + '…', () => irLibMergedBytes(rows, note))
    .then((bytes) => {
      fn(bytes, rows);
      if (note.away)
        toast(
          'Built without the attached documents \u2014 they are on ' +
            'the server and this machine has no connection. The reports themselves ' +
            'are complete.',
          'err',
        );
      if (note.missed.length)
        toast(
          'Built without ' + [...new Set(note.missed)].join(', ') + ' \u2014 they could not be fetched from the server.',
          'err',
        );
    })
    .catch((e) => toast('Could not build the file \u2014 ' + e.message, 'err'));
}
export function irDownloadAll() {
  irAllThen('download', (bytes, rows) => dlBlob(bytes, 'application/pdf', irLibFname(rows) + '.pdf'));
}
export function irPreviewAll() {
  irAllThen('preview', (bytes, rows) =>
    pdfPreview(bytes, irLibFname(rows), rows.length + ' report' + (rows.length > 1 ? 's' : '') + ' \u2014 preview'),
  );
}
/* A report's attached documents are not reached from this list: printing the
   report prints them after it, and they are added or removed on the report's
   own card, which opening it shows. */
/* Where this report stands with the server, read off the queue rather
   than off a flag on the record - the queue is what is actually going to
   send it, so it is the only thing that can answer. */
export function irSyncPill(r) {
  if (r._local) return <span className="pill">Specimen</span>;
  const stuck = obBlocked().some((j) => j.module === IR_LIB && j.recId === r.id);
  if (stuck)
    return (
      <span className="pill r" title="The server would not take it — open Server settings">
        Needs attention
      </span>
    );
  if (obPendingFor(IR_LIB, r.id))
    return (
      <span className="pill b" title="Saved on this machine; it will go when there is a connection">
        Pending
      </span>
    );
  if (r._dirty)
    return (
      <span className="pill b" title="Saved on this machine, not yet sent">
        Pending
      </span>
    );
  return (
    <span className="pill g" title="The server has this report">
      Synced
    </span>
  );
}
// the status, as it was filed; it is set on the report, not here
export function irLibTable() {
  const lib = lsGet('ir_library', []);
  if (!lib.length) return <div className="empty">No saved reports yet — create one under Detailed Report.</div>;
  if (!irqActive())
    return (
      <div className="empty">
        Search above to list reports — by date, report number, type, customer, location or work order.
        <div style={{ marginTop: '12px' }}>
          <button className="btn ghost" onClick={() => irqShowAll()}>
            {'Show all '}
            {lib.length}
          </button>
        </div>
      </div>
    );
  const rows = irLibRows();
  if (!rows.length) return <div className="empty">No saved report matches this search.</div>;
  return (
    <table>
      <thead>
        <tr>
          <th>Report ID</th>
          <th>Report no.</th>
          <th>Type</th>
          <th>Customer</th>
          <th>Location</th>
          <th>Work order</th>
          <th>Date</th>
          <th className="num">Items</th>
          <th className="num">Images</th>
          <th>Saved</th>
          <th>Approval</th>
          <th>Server</th>
          <th className="no-print im-acts">Actions</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => {
          const f = r.fields || {},
            h = irRecHeader(r),
            imgs = (r.items || []).filter((x) => x.img).length;
          return (
            <tr key={i}>
              <td>
                <b>{f.docId || '—'}</b>
              </td>
              <td>{f.no || '—'}</td>
              <td>{r.type}</td>
              <td>{h.client}</td>
              <td>{h.loc}</td>
              <td>{h.wo}</td>
              <td>{h.date}</td>
              <td className="num">{(r.items || []).length}</td>
              <td className="num">{imgs || null}</td>
              <td>{String(r.savedAt || '').slice(0, 10)}</td>
              <td>{apprPill(apprOf(r))}</td>
              <td>{irSyncPill(r)}</td>
              <td className="no-print im-acts">
                {imIc('view', 'View', () => irView(r.id))}
                {imIc('edit', 'Edit', () => irOpen(r.id))}
                {imIc('pdf', 'Download PDF', () => irPdfSaved(r.id))}
                {imIc('print', 'Print', () => irPrintSaved(r.id))}
                {imIc('del', 'Delete', () => irDel(r.id))}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
export function irqSet(k, v) {
  IRQ[k] = v;
  const z = document.getElementById('xt-irlib');
  if (z) show(z, irLibTable());
  const c = document.getElementById('irlib-count');
  if (c) c.textContent = irLibRows().length;
}
export function irqClear() {
  IRQ = { from: '', to: '', no: '', client: '', loc: '', wo: '', type: '' };
  IRQ_ALL = false;
  render();
}
// the types the library actually holds, so a search is a choice rather
// than a guess at how a form's name is spelt
export function renderInspList() {
  irLibEnsure(); // bring in what other people filed
  const lib = lsGet('ir_library', []),
    rows = irLibRows();
  const fld = (lab, k, type) => (
    <div className="field">
      <label>{lab}</label>
      <input
        type={type || 'search'}
        defaultValue={str(IRQ[k])}
        onInput={(event) => irqSet(str(k), event.currentTarget.value)}
        ref={on('change', type === 'date' ? (event) => irqSet(str(k), event.currentTarget.value) : undefined)}
      />
    </div>
  );
  show(
    document.getElementById('content'),
    <>
      <div className="card no-print">
        <div className="card-h">Search saved reports</div>
        <div className="card-b">
          <div className="fgrid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
            {fld('Date From :', 'from', 'date')}
            {fld('Date To :', 'to', 'date')}
            {fld('Report No:', 'no')}
            <div className="field">
              <label>Type:</label>
              {selx(
                'irq-type',
                IRQ.type,
                Array.from(new Set(lib.map((r) => r.type).filter(Boolean))).sort(),
                (v) => {
                  irqSet('type', v);
                },
                '— any —',
              )}
            </div>
            {fld('Customer:', 'client')}
            {fld('Location:', 'loc')}
            {fld('Work Order:', 'wo')}
          </div>
          <div className="actions">
            <button className="btn ghost" onClick={() => irqClear()}>
              Clear search
            </button>
          </div>
        </div>
      </div>
      <div className="card">
        <div className="card-h">
          {'Saved inspection reports '}
          <span className="pill b" id="irlib-count">
            {rows.length}
          </span>
          {rows.length !== lib.length ? (
            <>
              {' '}
              <span className="hint">
                {'of '}
                {lib.length}
              </span>
            </>
          ) : null}
          <span className="sp" />
          <button className="btn ghost small" title="Look at every report found, as one file" onClick={() => irPreviewAll()}>
            ▣ Preview
          </button>{' '}
          <button className="btn ghost small" title="Download every report found as one PDF" onClick={() => irDownloadAll()}>
            ↓ Download all
          </button>
        </div>
        <div className="card-b tblwrap" id="xt-irlib">
          {irLibTable()}
        </div>
      </div>
    </>,
  );
}
/* Build the PDF for a report in the library without disturbing whatever is
   open in the editor — including the ir_current draft, which the tally's
   certificate-number step would otherwise overwrite. */
export async function irWith(id, fn) {
  const r = lsGet('ir_library', []).find((x) => x.id === id);
  if (!r) {
    alert('That report is no longer in the library.');
    return;
  }
  /* A report's photographs are stored beside it, not inside it. They are
     fetched if this machine has not got them, and put back before anything
     reads the record - which is why nothing that reads one had to change. */
  await irImgEnsure(r);
  try {
    await loadDrawings();
  } catch (e) {
    throw new Error('the form drawings could not be downloaded. Check the connection and try again.');
  }
  /* And the signatures and stamps of the two people named on it. The
     drawing is synchronous and cannot wait on the network, so whatever
     this report needs is put in hand before it starts. */
  try {
    await signWarm(signNames(r));
  } catch (e) {}
  const keepIR = IR,
    keepDraft = lsGet('ir_current', null);
  set_IR(irImgHydrate(r).rec);
  try {
    fn();
  } finally {
    set_IR(keepIR);
    if (keepDraft) lsSet('ir_current', keepDraft);
  }
}
/* View: the report as it prints, with the documents filed with it. */
export function irView(id) {
  const r = lsGet('ir_library', []).find((x) => x.id === id);
  if (!r) return;
  const f = r.fields || {},
    note = { away: false, missed: [] };
  return pbRun('Opening the report…', () => irOneBytes(r, note))
    .then((b) => {
      pdfPreview(
        b,
        String(f.no || f.docId || 'inspection-report').replace(/[^\w.-]+/g, '-'),
        [f.no || f.docId, r.type].filter(Boolean).join(' — '),
      );
      if (note.away || note.missed.length)
        toast('Shown without the attached documents — they could not be fetched from the server.', 'err');
    })
    .catch((e) => toast('Could not open the report — ' + e.message, 'err'));
}
export function irPdfSaved(id) {
  return pbRun('Preparing the PDF…', () => irWith(id, irPdf)).catch((e) => toast('Could not make the PDF — ' + e.message, 'err'));
}
/* Printing opens the report to print it. That is not somebody asking to
   edit a closed one, so it goes straight to irOpenNow and raises no
   modal - only the Open button does. */
export async function irPrintSaved(id) {
  await irOpenNow(id);
  setTimeout(() => window.print(), 500);
}
export function irOpen(id) {
  const r = lsGet('ir_library', []).find((x) => x.id === id);
  if (!r) return;
  /* A closed report is not opened at all - the form it would open has no
     lock on it any more, so opening one would be handing over a report
     that is supposed to be closed. The way back is a status change on
     the library's copy, after which Open works as usual. */
  apprLockAsk(
    r,
    'report',
    () => irOpenNow(id),
    () => irUnrelease(id),
  );
}
export async function irOpenNow(id) {
  const lib = lsGet('ir_library', []);
  const r = lib.find((x) => x.id === id);
  if (!r) return;
  await pbRun('Opening the report…', () => irImgEnsure(r));
  set_IR(irImgHydrate(r).rec);
  irSave();
  go('insp_report');
}
export async function irDel(id) {
  const rep = lsGet('ir_library', []).find((r) => r.id === id);
  if (!rep) return;
  const h = irRecHeader(rep),
    f = rep.fields || {};
  if (
    !(await imAskDel({
      title: 'Delete report ' + (f.no || f.docId || '') + '?',
      facts: [
        ['Report ID', f.docId],
        ['Type', rep.type],
        ['Customer', h.client],
        ['Work order', h.wo],
        ['Date', imDate(h.date)],
      ],
    }))
  )
    return;
  const lib = lsGet('ir_library', []),
    gone = lib.find((r) => r.id === id);
  lsSet(
    'ir_library',
    lib.filter((r) => r.id !== id),
  );
  render();
  if (gone && gone._local) return; // the server never had it
  /* Through the queue, like every other change. Asked here and raising a
     toast on failure, a deletion made offline was simply never carried
     out: the toast went, nobody could act on it, and the report came
     back down on the next pull after the inspector had deleted it. */
  obEnqueue({ kind: 'del', module: IR_LIB, recId: id });
  pbQueue('Deleting…');
}
