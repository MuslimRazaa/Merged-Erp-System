import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import {
  MODAL_EDIT_ID,
  assetTaggedQty,
  assetTotalQty,
  closeModal,
  esc,
  fmt,
  lsDel,
  openModal,
  toast,
  today,
  uid,
} from './storage.jsx';
import { FILE_STAGE, GRN_TYPE, fileFieldApplyStaged, fileFieldLoad, filePreviewHtml, smIsGrnPo, smType } from './fields.jsx';
import { APPR_MODS, apprFromLabel, apprLabel, apprLocked, apprOf } from './approval.jsx';
import { pagerHtml } from './jobLocations.jsx';
import { MODULES } from './modules.jsx';
import { LIST_PG, SESSION, api, editId, filterQ, modKey, set_ADD_SCREEN, set_LIST_PG, set_editId } from './auth.js';
import { showErrEl } from '../hr/payroll.jsx';
import { coll, collSet, grnSyncPoStatus } from '../crm/services.jsx';
import { REC_AT, isSrv, recPull } from './records.jsx';
import { fieldInput } from './searchSelect.jsx';
import { applyConditionalFields, listTable, recRuleBroken, renderModule, reqFieldMissingLabel } from './moduleScreen.jsx';
import { IM_V, IM_VIEW, imDelAsk, imViewClose } from './recordEditor.jsx';
import { ncrAfterSave } from '../compliance/ncr.jsx';
import { QL, qlTotals } from '../sales/quotationLines.jsx';
import { PL, PLTAX, plTotals } from '../inspection/contracts.jsx';
import { WL } from '../inspection/workOrderLines.jsx';
import { POL, poTotals } from '../procurement/purchaseOrderLines.jsx';
import { SML, set_SML } from '../inventory/stockLines.js';
import { GRL } from '../procurement/goodsReceipt.jsx';
import { VBL } from '../procurement/vendorBill.jsx';
import { apprBarHtml, apprLockAsk } from '../inspection/equipmentPicker.jsx';
import { obEnqueue } from './outbox.js';
import { render } from './router.jsx';

/* ============ generic record View / Edit modals (opt-in via m.actionsCol) ============ */
export function viewRec(id) {
  const k = modKey(),
    m = MODULES[k];
  const r = coll(k).find((x) => x.id === id);
  if (!r) return;
  document.getElementById('recview-title').textContent = m.name + ' — ' + str(r[m.list[0]] || '');
  const rows = m.fields
    .filter((f) => f.t !== 'file')
    .filter((f) => !f.showIf || f.showIf.values.includes(r[f.showIf.field]))
    .map((f, i) => {
      let v = f.t === 'computed' ? f.fn(r) : r[f.k];
      if (f.t === 'number' && v) v = fmt(+v);
      const cell = str(v || '—'),
        lbl = str(f.l);
      return (
        <div key={i} style={{ display: 'flex', gap: '8px', padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
          <div style={{ flex: '0 0 160px', color: 'var(--faint,#98A2B3)', fontSize: '12.5px' }}>{lbl}</div>
          <div style={{ flex: '1', fontSize: '13px' }}>{cell}</div>
        </div>
      );
    });
  show(
    document.getElementById('recview-body'),
    <>
      {rows}
      {filePreviewHtml(id, m)}
    </>,
  );
  if (m.fields.some((f) => f.t === 'file')) fileFieldLoad(k, id, null);
  openModal('recviewmodal');
}
export let REC_EDIT_ID = null;
/* Same rule as a report, and said the same way: a released work order
   opens to be read, not retyped. */
export function editRecModal(id) {
  const k = modKey();
  const r = coll(k).find((x) => x.id === id);
  if (!r) return;
  if (!APPR_MODS.has(k)) {
    editRecModalNow(id);
    return;
  }
  apprLockAsk(
    r,
    (MODULES[k].name || 'record').toLowerCase(),
    () => editRecModalNow(id),
    () => editRecModalNow(id),
  );
}
export function editRecModalNow(id) {
  const k = modKey(),
    m = MODULES[k];
  const r = coll(k).find((x) => x.id === id);
  if (!r) return;
  REC_EDIT_ID = id;
  // Clear any file staged from a PREVIOUS edit session (a different record,
  // or this one closed without saving) so it never leaks into this one.
  m.fields.filter((f) => f.t === 'file').forEach((f) => delete FILE_STAGE['mf-' + f.k]);
  document.getElementById('recedit-title').textContent = 'Edit — ' + str(m.name);
  const watchedFields = new Set(m.fields.filter((f) => f.showIf).map((f) => f.showIf.field));
  // a narrowed list has to be re-offered when the field it narrows on moves
  m.fields.forEach((f) => {
    if (f.narrowOn) watchedFields.add(f.narrowOn);
  });
  const mlk = APPR_MODS.has(k) && apprLocked(r);
  document.getElementById('recedit-body').className = mlk ? 'appr-locked' : '';
  show(
    document.getElementById('recedit-body'),
    <>
      {mlk ? apprBarHtml(r) : null}
      <div className="fgrid">
        {m.fields.map((f, i) => (
          <div key={i} className={`field${(f.t === 'area' && !f.half) || f.full ? ' full' : ''}`} id={`fw-mf-${f.k}`}>
            <label>
              {f.l}
              {f.req ? (
                <>
                  {' '}
                  <span style={{ color: '#DC2626' }}>*</span>
                </>
              ) : null}
            </label>
            {fieldInput(
              f,
              f.t === 'file' ? id : f.t === 'computed' ? f.fn(r) : r[f.k],
              'mf-',
              m.onPick && m.onPick[f.k]
                ? () => m.onPick[f.k]('mf-')
                : watchedFields.has(f.k)
                  ? () => applyConditionalFields(m, 'mf-')
                  : null,
            )}
          </div>
        ))}
      </div>
      {filePreviewHtml(id, m)}
    </>,
  );
  document.getElementById('recedit-err').style.display = 'none';
  if (watchedFields.size) applyConditionalFields(m, 'mf-');
  m.fields.filter((f) => f.t === 'file').forEach((f) => fileFieldLoad(k, id, 'mf-' + f.k));
  openModal('recimodal');
}
export async function recEditSave() {
  const k = modKey(),
    m = MODULES[k];
  const data = coll(k);
  const rec = data.find((x) => x.id === REC_EDIT_ID);
  if (!rec) return;
  const err = document.getElementById('recedit-err');
  const missingReq = reqFieldMissingLabel(m, 'mf-');
  if (missingReq) {
    err.textContent = missingReq + ' is required.';
    err.style.display = 'block';
    return;
  }
  const broken = recRuleBroken(m, 'mf-', rec);
  if (broken) {
    err.textContent = broken;
    err.style.display = 'block';
    return;
  }
  err.style.display = 'none';
  /* This edits the cached record in place, so what it was has to be
     kept before the form is read over it. */
  const before = JSON.parse(JSON.stringify(rec));
  m.fields.forEach((f) => {
    if (f.t === 'computed' || f.t === 'file') return;
    const el = document.getElementById('mf-' + f.k);
    if (el) rec[f.k] = el.value;
  });
  m.fields.filter((f) => f.t === 'computed').forEach((f) => (rec[f.k] = f.fn(rec)));
  if (APPR_MODS.has(k)) {
    rec.approval = apprFromLabel(rec.approval);
    if (apprLocked(before)) {
      const want = rec.approval;
      if (want === apprOf(before)) {
        /* Put back what the form overwrote before refusing, or a
           refused edit would still be sitting in the cache. */
        m.fields.forEach((f) => {
          rec[f.k] = before[f.k];
        });
        showErrEl(
          err,
          apprLabel(want) + ' \u2014 this record is closed to editing. ' + 'Set Approval back to In Process to correct it.',
        );
        return;
      }
      m.fields.forEach((f) => {
        if (f.k !== 'approval') rec[f.k] = before[f.k];
      });
      rec.approval = want;
    }
  }
  // File fields live in erp_record_files, applied below AFTER the record
  // itself is confirmed saved — see fileFieldApplyStaged.
  if (isSrv(k)) {
    try {
      const saved = await api('/api/records/' + k + '/' + encodeURIComponent(rec.id), {
        method: 'PUT',
        body: JSON.stringify(rec),
      });
      await Promise.all(m.fields.filter((f) => f.t === 'file').map((f) => fileFieldApplyStaged(k, saved.id, 'mf-' + f.k)));
      const i = data.findIndex((x) => x.id === saved.id);
      if (i >= 0) data[i] = saved;
      collSet(k, data);
      REC_AT[k] = 0;
      closeModal('recimodal');
      renderListOnly();
      toast('Updated.', 'ok');
    } catch (e) {
      showErrEl(err, e.message);
    }
    return;
  }
  collSet(k, data);
  closeModal('recimodal');
  renderListOnly();
  toast(m.name.replace(/ies$/, 'y').replace(/s$/, '') + ' updated.', 'ok');
}
export function pillCls(v) {
  v = String(v || '').toLowerCase();
  if (/(paid|closed|won|approved|accepted|active|valid|received|present|in service|done)/.test(v)) return 'g';
  if (/(overdue|rejected|lost|expired|open ncr|lti|out of|terminated|obsolete|absent|disputed|quarantine)/.test(v)) return 'r';
  if (/(draft|open|new|planned|requested|reported|idle)/.test(v)) return 'b';
  if (/(progress|review|due|expiring|mitigat|verification|partial|under)/.test(v)) return 'a';
  return 'v';
}
/* Controlled Documents are told apart by their number: IMS-POL-001 is a
   policy, IMS-PRO-001 a procedure, FM-001-01 a form. The list runs in that
   order and by number, 1 onwards; anything numbered otherwise comes last. */
export const DOC_KINDS = [/^IMS-POL-\d/, /^IMS-PRO-\d/, /^FM-\d/];
export function docNo(r) {
  return String(r.docno || '')
    .toUpperCase()
    .replace(/[\u2010-\u2015_]/g, '-')
    .replace(/\s+/g, '');
}
export function docKind(r) {
  const i = DOC_KINDS.findIndex((x) => x.test(docNo(r)));
  return i < 0 ? DOC_KINDS.length : i;
}
export function docOrder(a, b) {
  return docKind(a) - docKind(b) || docNo(a).localeCompare(docNo(b), 'en', { numeric: true });
}
/* Tabs above a list (m.tabs): each shows the records its test accepts. */
export const LIST_TAB = {};
export function listTabRows(m, k, rows) {
  const t = (m.tabs || []).find((x) => x.id === LIST_TAB[k]);
  return t && t.test ? rows.filter(t.test) : rows;
}
export function listTabsHtml(m, k) {
  const all = coll(k),
    on = LIST_TAB[k] || m.tabs[0].id;
  return m.tabs.map((t, i) => (
    <button
      key={i}
      type="button"
      className={`ltab${t.id === on ? ' on' : ''}`}
      onClick={() => {
        LIST_TAB[str(k)] = str(t.id);
        renderListOnly();
      }}
    >
      {t.name} <b>{t.test ? all.filter(t.test).length : all.length}</b>
    </button>
  ));
}
export function renderListOnly() {
  const k = modKey(),
    m = MODULES[k];
  const q = filterQ.toLowerCase();
  const rows = listTabRows(
    m,
    k,
    coll(k).filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q)),
  );
  if (m.sort) rows.sort(m.sort);
  const tz = document.getElementById('list-tabs');
  if (tz) show(tz, listTabsHtml(m, k));
  const z = document.getElementById('list-zone');
  if (z) show(z, m.customList ? window[m.customList](rows, k) : listTable(m, listPaged(m, rows, k), k));
  const p = document.getElementById('list-pager');
  if (p) show(p, listPagerHtml(m, rows, k));
}
/* The filter runs over every record first; only what it found is cut into
   pages. listTable() shows the newest (last) first, so page 1 is the end. */
export function listPages(m, rows, k) {
  const pages = Math.max(1, Math.ceil(rows.length / m.per)),
    page = Math.min(pages - 1, Math.max(0, LIST_PG[k] || 0));
  return { pages, page, from: page * m.per };
}
export function listPaged(m, rows, k) {
  if (!m.per) return rows;
  const { from } = listPages(m, rows, k);
  if (m.list_presorted) return rows.slice(from, from + m.per);
  return rows.slice(Math.max(0, rows.length - from - m.per), rows.length - from);
}
export function listPagerHtml(m, rows, k) {
  if (!m.per || m.customList) return '';
  const { pages, page, from } = listPages(m, rows, k);
  return pagerHtml(
    from,
    Math.min(m.per, rows.length - from),
    rows.length,
    page,
    pages,
    'listPage',
    'record' + (rows.length === 1 ? '' : 's') + (filterQ ? ' found' : ''),
  );
}
export function listPage(n) {
  LIST_PG[modKey()] = n;
  renderListOnly();
}
/* An export of a paged list has every record the filter found, not just the page on screen. */
export function listTableAll(m, k) {
  const q = filterQ.toLowerCase(),
    rows = listTabRows(
      m,
      k,
      coll(k).filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q)),
    );
  if (m.sort) rows.sort(m.sort);
  const d = document.createElement('div');
  show(d, listTable(m, rows, k));
  return d.querySelector('table');
}
export async function saveRec() {
  const k = modKey(),
    m = MODULES[k];
  const data = coll(k);
  const missingReq = reqFieldMissingLabel(m, 'f-');
  if (missingReq) return toast(missingReq + ' is required.', 'err');
  const broken = recRuleBroken(m, 'f-', editId ? data.find((r) => r.id === editId) : null);
  if (broken) return toast(broken, 'err');
  // GRN's own items grid isn't one of m.fields (it's the GRL array, kept
  // outside the generic field system), so reqFieldMissingLabel() above
  // never sees it — nothing stops a blank Receive Qty / Rejected Qty from
  // being submitted otherwise. Blank, specifically: a typed 0 (nothing
  // received, or nothing rejected) is a real, valid answer and must stay
  // allowed — this only catches the field never having been touched.
  if (k === 'stockmoves') {
    const tEl = document.getElementById('f-type'),
      pEl = document.getElementById('f-po');
    if (!(tEl && tEl.value)) return toast('Choose the Type.', 'err');
    if (smType(tEl.value) === GRN_TYPE && pEl && pEl.value && !GRL.length) return toast('The PO has no items to receive.', 'err');
  }
  if (k === 'grns' || (k === 'stockmoves' && GRL.length)) {
    if (!GRL.length) return toast('Select a PO to load its items before saving.', 'err');
    const blankRow = GRL.findIndex((l) => l.recvQty === '' || l.recvQty == null || l.rejQty === '' || l.rejQty == null);
    if (blankRow >= 0)
      return toast('Receive Qty and Rejected Qty are required for every item (row ' + (blankRow + 1) + ').', 'err');
    const overRow = GRL.findIndex((l) => (+l.recvQty || 0) > (+l.poQty || 0) || (+l.rejQty || 0) > (+l.poQty || 0));
    if (overRow >= 0) return toast('Receive Qty / Rejected Qty cannot exceed PO Qty (row ' + (overRow + 1) + ').', 'err');
  }
  // An item with zero (or negative) Total Quantity has no physical units
  // on hand to put an asset tag against — block the save outright rather
  // than letting a ghost asset get registered.
  if (k === 'assets') {
    const itemEl = document.getElementById('f-item');
    const itemVal = itemEl ? itemEl.value : '';
    if (itemVal) {
      const totalQty = assetTotalQty(itemVal);
      if (totalQty <= 0)
        return toast('"' + itemVal + '" has 0 stock quantity — it cannot be tagged in the Asset Register.', 'err');
      // Tagged Quantity can never pass Total Quantity. A record already
      // registered against this SAME item already counts toward today's
      // Tagged Quantity, so re-saving it (status change, etc.) needs no
      // extra room; only a brand-new tag, or moving an existing one onto
      // a different item, needs a free slot below the total.
      const already = assetTaggedQty(itemVal);
      const curRec = editId ? data.find((r) => r.id === editId) : null;
      const sameItem = curRec && curRec.item === itemVal;
      if (!sameItem && already >= totalQty)
        return toast(
          '"' + itemVal + '" already has all ' + totalQty + ' unit(s) tagged — Tagged Quantity cannot exceed Total Quantity.',
          'err',
        );
    }
  }
  const wasNew = !editId,
    blank = () => {
      if (m.g === 'Inspection') renderModule._lk = false;
    };
  const existing = editId ? data.find((r) => r.id === editId) : null;
  // Server-backed modules edit a COPY: the cache must only change once the
  // server has actually confirmed the save (see below).
  const rec = isSrv(k) ? (existing ? JSON.parse(JSON.stringify(existing)) : { id: uid() }) : existing || { id: uid() };
  const prevErpRole = rec.erprole,
    prevShiftStart = rec.shiftstart; // snapshot BEFORE the form overwrites — only push what actually changed
  m.fields.forEach((f) => {
    if (f.t === 'computed' || f.t === 'file') return;
    const el = document.getElementById('f-' + f.k);
    if (el) rec[f.k] = el.value;
  });
  m.fields.filter((f) => f.t === 'computed').forEach((f) => (rec[f.k] = f.fn(rec)));
  if (APPR_MODS.has(k)) {
    /* The picker shows the words a person reads; what is stored, and
       what the queue gates on, is the key behind them. */
    rec.approval = apprFromLabel(rec.approval);
    /* Styling keeps the fields from taking input. This is what actually
       stops a change: everything but the approval is put back as it
       stands, so the one thing a locked record allows is being
       unlocked. Nothing else differs, so the save below - online,
       offline, queued - is the path every other record takes. */
    if (existing && apprLocked(existing)) {
      const want = rec.approval;
      if (want === apprOf(existing))
        return toast(
          apprLabel(want) + ' \u2014 this record is closed to editing. ' + 'Set Approval back to In Process to correct it.',
          'err',
        );
      m.fields.forEach((f) => {
        if (f.k !== 'approval') rec[f.k] = existing[f.k];
      });
      rec.approval = want;
    }
  }
  // File fields live in erp_record_files, applied below AFTER the record
  // itself is confirmed saved (so its id is definitely known) — see
  // fileFieldApplyStaged. Nothing to assign to rec[f.k] here.
  if (m.lines) {
    rec.lines = QL.filter((l) => l.desc || l.qty || l.price);
    const t = qlTotals(rec);
    rec.amount = t.grand.toFixed(2);
  }
  if (m.plist) {
    rec.pricelist = PL.filter((l) => l.desc || l.rate);
    // the totals block under the price list (Total Cost / tax / Grand Total)
    const t = plTotals();
    rec.taxKey = PLTAX.key || '';
    rec.taxPct = PLTAX.key ? +PLTAX.pct || 0 : null;
    rec.totalCost = +t.cost.toFixed(2);
    rec.taxAmount = t.tax;
    rec.grandTotal = +t.grand.toFixed(2);
  }
  if (m.wlist) {
    rec.wlines = WL.filter((l) => l.cat || l.svc || l.cc || l.equip || l.eqdesc || l.qty);
  }
  if (m.polines) {
    rec.polines = POL.filter((l) => l.item || l.qty || l.price);
    rec.amount = poTotals().grand.toFixed(2);
    rec.capex = rec.potype === 'PO_FA';
  }
  // A Goods Receipt against a PO: one line per PO line; qty = what goes into stock (received − rejected).
  if (k === 'stockmoves' && smIsGrnPo(rec.type, rec.po) && GRL.length) {
    set_SML(
      GRL.map((l, i) => ({
        item: l.item,
        qty: String(Math.max(0, (+l.recvQty || 0) - (+l.rejQty || 0))),
        poQty: +l.poQty || 0,
        recvQty: +l.recvQty || 0,
        rejQty: +l.rejQty || 0,
        poIdx: l.poIdx != null ? l.poIdx : i,
      })),
    );
  } else if (k === 'stockmoves') {
    rec.po = '';
    rec.vendor = smType(rec.type) === GRN_TYPE ? rec.vendor || '' : '';
  }
  if (m.smlines) {
    rec.smlines = SML.filter((l) => l.item || l.qty);
    rec.itemsSummary = rec.smlines
      .map((l) => (l.item || '') + (l.qty ? ' x' + l.qty : ''))
      .filter(Boolean)
      .join(', ');
  }
  if (m.grnlines) {
    rec.grnlines = GRL.map((l) => ({ item: l.item, poQty: l.poQty, recvQty: +l.recvQty || 0, rejQty: +l.rejQty || 0 }));
  }
  if (m.vblines) {
    rec.vblines = VBL.map((l) => ({ item: l.item, qty: +l.qty || 0, price: +l.price || 0 }));
  }
  if (wasNew && !rec.createdon) rec.createdon = today(); // printed as "Entered On" on the work-order form
  // Prepared By on the work order: whoever creates it. The server settles it
  // (and Approved By) when it arrives; this covers one not pushed yet.
  if (k === 'workorders' && wasNew && !rec.preparedBy && SESSION) {
    rec.preparedBy = SESSION.name || '';
    rec.preparedDesig = SESSION.desig || '';
  }
  if (isSrv(k)) {
    const now = new Date().toISOString();
    if (wasNew && !rec.createdAt) rec.createdAt = now;
    rec.updatedAt = now;
    try {
      const saved = await api('/api/records/' + k + (wasNew ? '' : '/' + encodeURIComponent(rec.id)), {
        method: wasNew ? 'POST' : 'PUT',
        body: JSON.stringify(rec),
      });
      await Promise.all(m.fields.filter((f) => f.t === 'file').map((f) => fileFieldApplyStaged(k, saved.id, 'f-' + f.k)));
      const cur = coll(k);
      const i = cur.findIndex((r) => r.id === saved.id);
      if (i >= 0) cur[i] = saved;
      else cur.push(saved);
      collSet(k, cur);
      REC_AT[k] = 0;
      set_editId(null);
      set_ADD_SCREEN(false);
      if (wasNew) set_LIST_PG({});
      if (MODAL_EDIT_ID[k]) closeModal(MODAL_EDIT_ID[k]);
      blank();
      render();
      if (!(k === 'ncrs' && wasNew)) toast('Saved.', 'ok');
      if (k === 'ncrs' && wasNew) ncrAfterSave(saved);
      // grnSyncPoStatus's PUT lands AFTER the render() above, so without a
      // follow-up refresh the PO's new receiving status (Partially received
      // / Received) — which both the GRN list's own Status column AND any
      // Vendor Bill against that PO (see vbStatus()) read straight off the
      // PO — wouldn't show up until the next unrelated re-render (e.g.
      // leaving this screen and coming back). Re-render the list now that
      // the sync has actually landed, so it reflects immediately instead.
      if (k === 'grns' && saved.po) {
        await grnSyncPoStatus(saved.po);
        if (modKey() === k) renderListOnly();
      }
      // The server moves the PO's receiving status when a Goods Receipt is saved; fetch it.
      if (k === 'stockmoves' && isSrv('purchaseorders')) {
        REC_AT.purchaseorders = 0;
        recPull('purchaseorders').catch(() => {});
      }
    } catch (e) {
      /* The server refused it - a Viewer account, a validation fault - and
         that is worth stopping for, with the form still open and nothing
         typed lost. */
      if (!e.offline) {
        toast('NOT saved \u2014 ' + e.message, 'err');
        return;
      }
      /* But there is simply no connection, and a work order typed on a rig
         has to survive that. It is written here, marked as waiting, and
         queued. This used to write nothing at all: the inspector was told
         it had not saved, offline, where there was nothing they could do,
         and what they typed went when the form closed. */
      rec._dirty = true;
      rec._sync = 'pending';
      const cur = coll(k);
      const i = cur.findIndex((r) => r.id === rec.id);
      if (i >= 0) cur[i] = rec;
      else cur.push(rec);
      collSet(k, cur);
      if (MODAL_EDIT_ID[k]) closeModal(MODAL_EDIT_ID[k]);
      obEnqueue({
        kind: 'rec',
        module: k,
        recId: rec.id,
        label: rec.no || rec.code || rec.name || rec.id,
        body: JSON.stringify(rec),
      });
      set_editId(null);
      set_ADD_SCREEN(false);
      blank();
      render();
      toast('No connection \u2014 saved on this machine and queued for the server.', 'info');
    }
    return;
  }
  if (wasNew) data.push(rec);
  collSet(k, data);
  set_editId(null);
  set_ADD_SCREEN(false);
  render();
  // Confirm the save on screen — with the record number when the module is
  // auto-numbered, so the user sees which document was just filed and the
  // fresh form below already shows the next number.
  const auto = m.fields.find((f) => f.auto && f.t === 'computed'); // skip auto-defaulted plain fields (e.g. "Received by") -- only an auto-NUMBERED field belongs in this toast
  toast(
    m.name.replace(/ies$/, 'y').replace(/s$/, '') +
      (wasNew ? ' saved' : ' updated') +
      (auto && rec[auto.k] ? ' — Record No. ' + rec[auto.k] : '') +
      '.',
    'ok',
  );
  if (k === 'employees') {
    await pushEmployeeToIso(rec, wasNew);
    // Guard: if this employee's role/shift wasn't actually pulled from the
    // server yet (prev value is undefined — stale/never-synced local
    // record), do NOT touch it just because a save happened to fire.
    if (prevErpRole !== undefined && rec.erprole !== prevErpRole) await pushEmployeeRole(rec);
    if (prevShiftStart !== undefined && rec.shiftstart !== prevShiftStart) await pushEmployeeShift(rec);
  }
}
export function editRec(id) {
  const k = modKey();
  const r = APPR_MODS.has(k) ? coll(k).find((x) => x.id === id) : null;
  if (!r) {
    editRecNow(id);
    return;
  }
  apprLockAsk(
    r,
    (MODULES[k].name || 'record').toLowerCase(),
    () => editRecNow(id),
    () => editRecNow(id),
  );
}
export function editRecNow(id) {
  set_editId(id);
  renderModule._lk = false;
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
export async function delRec(id, mod) {
  const k = mod || modKey();
  const rec = coll(k).find((r) => r.id === id);
  if (rec && IM_VIEW[k]) {
    if (!(await imDelAsk(k, rec))) return;
  } else if (!confirm('Delete this record?')) return;
  if (isSrv(k)) {
    try {
      await api('/api/records/' + k + '/' + encodeURIComponent(id), { method: 'DELETE' });
    } catch (e) {
      if (!e.offline) {
        toast('NOT deleted \u2014 ' + e.message, 'err');
        return;
      }
      // offline: take it off this machine and queue the deletion
      obEnqueue({ kind: 'del', module: k, recId: id });
      collSet(
        k,
        coll(k).filter((r) => r.id !== id),
      );
      REC_AT[k] = 0;
      if (IM_V && IM_V.id === id) imViewClose();
      render();
      toast('No connection \u2014 removed here and queued for the server.', 'info');
      return;
    }
    collSet(
      k,
      coll(k).filter((r) => r.id !== id),
    );
    REC_AT[k] = 0;
    if (IM_V && IM_V.id === id) imViewClose();
    render();
    toast('Deleted.', 'ok');
    return;
  }
  collSet(
    k,
    coll(k).filter((r) => r.id !== id),
  );
  lsDel('att_' + id);
  lsDel('pic_' + id);
  lsDel('att1_' + id);
  render();
  if (k === 'employees' && rec && rec.isoId) {
    try {
      await api('/api/shared/employees/' + rec.isoId, { method: 'DELETE' });
    } catch (e) {
      alert(
        'Deleted locally, but could NOT delete from ISO/LMS: ' +
          e.message +
          '\nAsk an ERP Administrator to remove it from there too.',
      );
    }
  }
}
/* Push an Employees-module add/edit into the shared ISO `employees` table
   so both apps stay in sync (not just local storage). */
export async function pushEmployeeToIso(rec, wasNew) {
  try {
    if (wasNew || !rec.isoId) {
      const created = await api('/api/shared/employees', {
        method: 'POST',
        body: JSON.stringify({
          employeeId: rec.empno,
          name: rec.name,
          email: rec.email || null,
          password: rec.initpw || rec.empno,
          department: rec.dept,
          location: rec.loc,
          status: rec.status || 'Active',
        }),
      });
      rec.isoId = created.id;
      rec._iso = true;
      const data = coll('employees');
      const i = data.findIndex((r) => r.id === rec.id);
      if (i >= 0) {
        data[i] = rec;
        collSet('employees', data);
      }
    } else {
      await api('/api/shared/employees/' + rec.isoId, {
        method: 'PUT',
        body: JSON.stringify({
          name: rec.name,
          email: rec.email || null,
          department: rec.dept,
          location: rec.loc,
          status: rec.status,
        }),
      });
    }
  } catch (e) {
    alert(
      'Saved locally, but could NOT sync to ISO/LMS: ' +
        e.message +
        '\n(Employee no. must be unique, and Department/Location must exist in the shared list.)',
    );
  }
}
/* Grant/revoke this employee's ERP module access — the "ERP access"
   dropdown right here on the Employees form (Administrator only; the
   backend rejects this for anyone else, same as the separate Users &
   Roles screen). */
export async function pushEmployeeRole(rec) {
  if (!rec.isoId) return; // employee wasn't created in ISO (sync to ISO failed above) — nothing to grant against
  const none = !rec.erprole || rec.erprole === '— No ERP access —';
  try {
    if (none) await api('/api/auth/erp-users/' + rec.isoId + '/revoke', { method: 'POST' });
    else
      await api('/api/auth/erp-users/' + rec.isoId + '/role', {
        method: 'POST',
        body: JSON.stringify({ role: rec.erprole, desig: rec.desig || '' }),
      });
  } catch (e) {
    alert('Employee saved, but could NOT update their ERP access: ' + e.message);
  }
}
/* Push this employee's attendance shift-start time (used for the Live
   Attendance "Late" calculation). */
export async function pushEmployeeShift(rec) {
  if (!rec.isoId) return;
  const v = (rec.shiftstart || '').trim();
  if (v && !/^\d{1,2}:\d{2}$/.test(v)) {
    alert('Shift start must be in HH:MM format, e.g. 09:00 — not saved.');
    return;
  }
  try {
    await api('/api/attendance/shift/' + rec.isoId, {
      method: 'PUT',
      body: JSON.stringify({ shiftStart: v || '09:00', graceMinutes: 15 }),
    });
  } catch (e) {
    alert('Employee saved, but could NOT update their shift start: ' + e.message);
  }
}
