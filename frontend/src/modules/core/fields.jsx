import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { attViewSrv } from './attachments.jsx';
import { fmt, toast } from './storage.jsx';
import { api, editId, modKey } from './auth.js';
import { collRead } from '../crm/services.jsx';
import { renderListOnly } from './recordModals.jsx';

/* ============ field helpers ============ */
export const T = (k, l, ph) => ({ k, l, t: 'text', ph });
export const N = (k, l, opt) => ({ k, l, t: 'number', ...opt });
export const D = (k, l) => ({ k, l, t: 'date' });
export const S = (k, l, o, extra) => ({ k, l, t: 'select', o, ...(extra || {}) });
// Pick-several version of S (checkbox list) — e.g. Compliance's Standard(s).
// Stored comma-joined like REFM, so lists, search and print need nothing new.
export const SM = (k, l, o) => ({ k, l, t: 'selectm', o });
export const A = (k, l) => ({ k, l, t: 'area' });
// Pick-exactly-one tick list, laid out across the full row (e.g. NCR's Type of
// Non-conformity). An option ending in ':' ("Others :") opens a box to say
// what; the value is stored as one plain string, "Others : <text>".
export const R1 = (k, l, o) => ({ k, l, t: 'radio1', o, full: 1 });
export const A2 = (k, l) => ({ k, l, t: 'area', half: 1 }); // textarea that stays in its column instead of spanning the row
export const FILEF = (k, l) => ({ k, l, t: 'file' }); // a single optional image/PDF attachment, right in the fields grid like any other field
/* ============ single-attachment field (one image or PDF per field, not a
   multi-file panel) — server-backed, same erp_record_files table/endpoints
   the multi-file Attached Documents panel uses (routes/records.js), just
   constrained to "at most one file per record" here in the JS. USED TO be
   stored as a data: URL in localStorage ('att1_<id>') — an item's photo
   only ever existed in the ONE browser that uploaded it, invisible to
   every other sign-in/device even though the record itself (name, code,
   price...) was already properly saved on the server. recMigrateLocal()
   rescues anything already stuck there; every pick/save from here on goes
   straight to the server.
   FILE_SRV caches the one attached file's metadata per record id (null =
   confirmed none, undefined = not loaded yet). FILE_STAGE holds a
   picked-but-not-yet-uploaded Blob (or the string 'REMOVE' for an explicit
   removal), keyed by the input's DOM id — applied once Save actually runs
   and the record's id is known (fileFieldApplyStaged). */
export let FILE_STAGE = {};
export const FILE_SRV = {};
export async function fileFieldLoad(k, id, domId) {
  if (!id) return;
  try {
    const list = await api('/api/records/' + k + '/' + encodeURIComponent(id) + '/files');
    FILE_SRV[id] = list && list.length ? list[0] : null;
  } catch (e) {
    FILE_SRV[id] = null;
  }
  if (domId) {
    const hint = document.getElementById('file-hint-' + domId);
    if (hint) show(hint, fileFieldHintInner(k, id, domId));
  }
  filePreviewRefresh(k, id);
}
export function fileFieldHintInner(k, id, domId) {
  const fl = FILE_SRV[id];
  if (!fl) return '';
  const go = (fn) => (event) => {
    event.preventDefault();
    fn();
  };
  return (
    <>
      {'Current: '}
      {fl.name}
      {' — '}
      <a href="#" onClick={go(() => attViewSrv(str(k), str(id), fl.id))}>
        view
      </a>
      {' | '}
      <a href="#" onClick={go(() => fileFieldClear(str(domId)))}>
        remove
      </a>
    </>
  );
}
export function fileFieldPick(inputEl, domId) {
  const f = inputEl.files && inputEl.files[0];
  if (!f) return;
  const isImg = (f.type || '').startsWith('image/'),
    isPdf = f.type === 'application/pdf';
  if (!isImg && !isPdf) {
    alert('Only images or PDF files are supported here.');
    inputEl.value = '';
    return;
  }
  if (f.size > 15 * 1048576) {
    alert('File is larger than 15 MB — attach a smaller copy.');
    inputEl.value = '';
    return;
  }
  if (isImg) {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const mx = 1600,
          sc = Math.min(1, mx / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * sc);
        cv.height = Math.round(img.height * sc);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        cv.toBlob(
          (blob) => {
            FILE_STAGE[domId] = { name: f.name.replace(/\.[^.]+$/, '') + '.jpg', blob };
            fileFieldNote(domId, 'Selected: ' + f.name + ' (will be saved)');
          },
          'image/jpeg',
          0.85,
        );
      };
      img.src = r.result;
    };
    r.readAsDataURL(f);
  } else {
    FILE_STAGE[domId] = { name: f.name, blob: f };
    fileFieldNote(domId, 'Selected: ' + f.name + ' (will be saved)');
  }
}
export function fileFieldClear(domId) {
  FILE_STAGE[domId] = 'REMOVE';
  fileFieldNote(domId, 'Will be removed on save.');
}
export function fileFieldNote(domId, text) {
  const el = document.getElementById(domId);
  if (!el) return;
  let note = el.parentElement.querySelector('.file-pick-note');
  if (!note) {
    note = document.createElement('div');
    note.className = 'hint file-pick-note';
    note.style.marginTop = '4px';
    el.insertAdjacentElement('afterend', note);
  }
  note.textContent = text;
}
// Applies one field's staged pick/removal AFTER the record itself is
// confirmed saved (so the record id is definitely known). This field is
// "at most one file", so a new pick first deletes whatever was already
// attached, then uploads the new one; a REMOVE just deletes.
export async function fileFieldApplyStaged(k, id, domId) {
  const staged = FILE_STAGE[domId];
  delete FILE_STAGE[domId];
  if (!staged) return;
  try {
    const existing = await api('/api/records/' + k + '/' + encodeURIComponent(id) + '/files');
    for (const ex of existing)
      await api('/api/records/' + k + '/' + encodeURIComponent(id) + '/files/' + ex.id, { method: 'DELETE' });
    if (staged !== 'REMOVE') {
      const fd = new FormData();
      fd.append('files', staged.blob, staged.name);
      await api('/api/records/' + k + '/' + encodeURIComponent(id) + '/files', { method: 'POST', body: fd });
    }
    delete FILE_SRV[id];
  } catch (e) {
    toast('Attachment NOT saved — ' + e.message, 'err');
  }
}
/* Preview shown at the bottom of the View/Edit modal — small image, or an
   inline PDF viewer — for whichever module has a FILEF() field. Just a
   placeholder here; filePreviewRefresh() (called once fileFieldLoad's
   lookup resolves) fills it in. */
export function filePreviewHtml(id, m) {
  if (!m.fields.some((f) => f.t === 'file') || !id) return '';
  return <div id={`file-preview-${id}`} />;
}
export async function filePreviewRefresh(k, id) {
  const el = document.getElementById('file-preview-' + id);
  if (!el) return;
  const fl = FILE_SRV[id];
  if (!fl) {
    show(el, null);
    return;
  }
  try {
    const res = await fetch('/api/records/' + k + '/' + encodeURIComponent(id) + '/files/' + fl.id + '/download', {
      headers: { Authorization: 'Bearer ' + localStorage.getItem('erp_jwt') },
    });
    if (!res.ok) throw new Error('download failed');
    const url = URL.createObjectURL(await res.blob());
    if ((fl.type || '').startsWith('image/'))
      show(
        el,
        <div style={{ marginTop: '14px' }}>
          <img src={url} alt="" style={{ maxWidth: '220px', maxHeight: '220px', borderRadius: '8px', display: 'block' }} />
        </div>,
      );
    else if (fl.type === 'application/pdf')
      show(
        el,
        <div style={{ marginTop: '14px' }}>
          <div className="hint" style={{ marginBottom: '6px' }}>
            {fl.name}
          </div>
          <iframe src={url} style={{ width: '100%', height: '420px', border: '1px solid var(--line)', borderRadius: '8px' }} />
        </div>,
      );
    else
      show(
        el,
        <div className="hint" style={{ marginTop: '14px' }}>
          {'Attached: '}
          {fl.name}
        </div>,
      );
  } catch (e) {
    show(
      el,
      <div className="hint" style={{ marginTop: '14px', color: '#C2372B' }}>
        Could not load attachment preview.
      </div>,
    );
  }
}
export const FILE_SUMMARY = {}; // module -> {recordId: count} | undefined (not loaded)
export async function fileSummaryLoad(k) {
  try {
    FILE_SUMMARY[k] = await api('/api/records/' + k + '/files-summary');
  } catch (e) {
    FILE_SUMMARY[k] = {};
  }
  if (modKey() === k && !editId) renderListOnly();
}
/* Auto-numbered record counter — a plain running number per module.
   Assigned once, when the record is first saved (highest so far + 1), and
   never re-numbered afterwards, so an edit keeps the document's number.
   The form shows the next number up front, greyed out, so the user can see
   what this document will be filed as before saving it. */
export function nextRecNo(mk) {
  return collRead(mk).reduce((m2, r) => Math.max(m2, +r.recno || 0), 0) + 1;
}
export const RECNO = (mk) => ({ k: 'recno', l: 'Record Number', t: 'computed', auto: 1, fn: (r) => r.recno || nextRecNo(mk) });
/* Auto-numbered CODE per module, year-scoped: "ITM-26/001", "ITM-26/002", …
   then "ITM-27/001" the moment the calendar turns over — the running count
   resets because it only ever looks at codes matching THIS year's prefix,
   never at the whole collection. Assigned once on first save, like RECNO. */
export function nextAutoCode(mk, field, prefix) {
  const yy = String(new Date().getFullYear()).slice(-2);
  const re = new RegExp('^' + prefix + '-' + yy + '\\/(\\d+)$');
  const maxSeq = collRead(mk).reduce((mx, r) => {
    const mt = re.exec(r[field] || '');
    return mt ? Math.max(mx, +mt[1]) : mx;
  }, 0);
  return prefix + '-' + yy + '/' + String(maxSeq + 1).padStart(3, '0');
}
export const AUTOCODE = (k, l, mk, prefix) => ({ k, l, t: 'computed', auto: 1, fn: (r) => r[k] || nextAutoCode(mk, k, prefix) });
// Same idea as AUTOCODE, but financial-year scoped (Jul-Jun) like the CRM
// RFQ/Quotation serials, e.g. "SO-2026-27/001" -> "SO-2026-27/002" ...
// then "SO-2027-28/001" once July turns over. Mirrors
// backend/routes/crm.js's financialYearLabel()/nextQuotationSerial().
export function financialYearLabelJs() {
  const d = new Date(),
    y = d.getFullYear(),
    m = d.getMonth() + 1;
  const startYear = m >= 7 ? y : y - 1;
  return startYear + '-' + String(startYear + 1).slice(-2);
}
export function nextFyAutoCode(mk, field, prefix) {
  const fy = financialYearLabelJs();
  const re = new RegExp('^' + prefix + '-' + fy + '\\/(\\d+)$');
  const maxSeq = collRead(mk).reduce((mx, r) => {
    const mt = re.exec(r[field] || '');
    return mt ? Math.max(mx, +mt[1]) : mx;
  }, 0);
  return prefix + '-' + fy + '/' + String(maxSeq + 1).padStart(3, '0');
}
export const FYAUTOCODE = (k, l, mk, prefix) => ({
  k,
  l,
  t: 'computed',
  auto: 1,
  fn: (r) => r[k] || nextFyAutoCode(mk, k, prefix),
});
// A Purchase Request is numbered in its own series (PR-2026-27/001 …), every
// other Stock Transaction ST-2026-27/001 … The server settles the number on
// save (backend/docNumbers.js); this is the preview while the form is open.
export const PR_TYPE = 'PR (Purchase Request)';
// Goods Receipts are Stock Transactions of this type (the old Goods Receipts
// page moved in here; "Receipt" was renamed to it), and an Issue is a GIN.
export const GRN_TYPE = 'Goods Receipt (GRN)',
  GIN_TYPE = 'Issue (GIN)';
export const SM_TYPES = [GRN_TYPE, GIN_TYPE, 'Adjustment +', 'Adjustment -', 'Transfer', PR_TYPE];
// A record saved under an old type name reads as its new one.
export function smType(t) {
  return t === 'Receipt' ? GRN_TYPE : t === 'Issue' ? GIN_TYPE : t || '';
}
// +1 stock in, -1 stock out, 0 no change in the total (a transfer just moves it; a PR moves nothing).
export function smSign(t) {
  t = smType(t);
  return t === GRN_TYPE || t === 'Adjustment +' ? 1 : t === GIN_TYPE || t === 'Adjustment -' ? -1 : 0;
}
export function smDocPrefix(type) {
  type = smType(type);
  return type === PR_TYPE ? 'PR' : type === GRN_TYPE ? 'GRN' : type === GIN_TYPE ? 'GIN' : 'ST';
}
// A Goods Receipt against a PO: its lines are the PO's, with Receive / Rejected Qty.
export function smIsGrnPo(type, po) {
  return smType(type) === GRN_TYPE && !!po;
}
export function smLineAccepted(l) {
  if (!l) return 0;
  return l.recvQty !== undefined && l.recvQty !== null && l.recvQty !== '' ? (+l.recvQty || 0) - (+l.rejQty || 0) : +l.qty || 0;
}
export function smEffectText(r) {
  const sign = smSign(r.type);
  const n = (r.smlines || []).reduce((s, l) => s + (+l.qty || 0), 0);
  if (!sign) return smType(r.type) === 'Transfer' ? '0 (transfer)' : '—';
  return (sign > 0 ? '+' : '−') + fmt(n).replace(/\.00$/, '');
}
// Asset Register / GRN's own code format — PREFIX<full year>/<4-digit
// seq>, e.g. "FA2026/0001" or "GRN2026/0001" — different from AUTOCODE's
// "PREFIX-YY/NNN" shape (2-digit year, 3-digit seq), and the year rolls
// over + the sequence resets to 0001 automatically every January, since
// the regex only counts codes already stamped with the CURRENT year.
export function nextYearCode(mk, field, prefix) {
  const yyyy = new Date().getFullYear();
  const re = new RegExp('^' + prefix + yyyy + '\\/(\\d+)$');
  const maxSeq = collRead(mk).reduce((mx, r) => {
    const mt = re.exec(r[field] || '');
    return mt ? Math.max(mx, +mt[1]) : mx;
  }, 0);
  return prefix + yyyy + '/' + String(maxSeq + 1).padStart(4, '0');
}
// Vendor Bills' own numbering — one series PER PO CATEGORY (plain PO,
// PO_FA, Service PO), each starting at 001 and counting up independently,
// year-scoped like every other auto-code here: "Bill/PO-2026-001",
// "Bill/PO_FA-2026-001", "Bill/Ser_PO-2026-001". The category comes from
// the PO the bill is raised against (purchaseorders.potype), not from
// anything typed on the bill itself — see vbPickPo().
export function vbCatCode(potype) {
  return potype === 'PO_FA' ? 'PO_FA' : potype === 'Service PO' ? 'Ser_PO' : 'PO';
}
export function nextVendorBillNo(potype) {
  const cat = vbCatCode(potype),
    yyyy = new Date().getFullYear();
  const re = new RegExp('^Bill\\/' + cat + '-' + yyyy + '-(\\d+)$');
  const maxSeq = collRead('vendorbills').reduce((mx, r) => {
    const mt = re.exec(r.no || '');
    return mt ? Math.max(mx, +mt[1]) : mx;
  }, 0);
  return 'Bill/' + cat + '-' + yyyy + '-' + String(maxSeq + 1).padStart(3, '0');
}
// A Vendor Bill's status just mirrors its PO's own GOODS-RECEIPT status
// (the one GRNs drive, via grnSyncPoStatus) — if the PO is only partially
// received so far, the bill it's billed against stays "Partially billed"
// too; once the PO is fully "Received", the bill reads "Closed" straight
// away. Always read live off the PO, never a frozen snapshot from whenever
// this particular bill was saved — so the moment a GRN finishes receiving
// the PO, every bill already raised against it flips to "Closed" too, same
// list, same moment, no separate billing-progress field to keep in sync.
// Used as BOTH the status field's fn AND the module's badge (so listTable's
// pill-matching, which compares the two, never disagrees with itself).
export function vbStatus(r) {
  if (!r.po) return 'Closed';
  const po = collRead('purchaseorders').find((p) => p.no === r.po) || {};
  if (po.status === 'Received') return 'Closed';
  if (po.status === 'Partially received') return 'Partially billed';
  return po.status || 'Closed';
}
export const REF = (k, l, coll, dk, filter) => ({ k, l, t: 'ref', coll, dk, filter });
/* A location, from the register above plus anything the shared master
   already knows, so a name entered on the ISO side still appears. */
export const LOCF = (k, l) => ({ k, l, t: 'locref' });
/* A ref whose list narrows to what another field on the same form has
   been set to: Sub Location offers the ones under the chosen Location
   and not all of them, so a pair that does not exist cannot be picked.
   `on` is the field watched; `by` is the column in the referenced
   records that has to match it. */
export const REFIN = (k, l, coll, dk, on, by) => ({ k, l, t: 'ref', coll, dk, narrowOn: on, narrowBy: by });
// Multi-select version of REF — e.g. NCR/CAPA's Owner, which can name more
// than one person. Stored as one comma-joined string on the record (same
// scalar shape every other field uses), so list columns, search and print
// need no special-casing; only the input widget itself differs (checkboxes
// that stay open while you tick several, instead of pick-one-and-close).
export const REFM = (k, l, coll, dk) => ({ k, l, t: 'refm', coll, dk });
export function C(k, l, fn) {
  return { k, l, t: 'computed', fn };
}
