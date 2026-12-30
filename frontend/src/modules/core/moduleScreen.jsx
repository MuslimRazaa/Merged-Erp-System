import { apprBarHtml } from './approvalLock.jsx';
import { Fragment } from 'react';
import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { delRec, editRec, editRecModal, renderListOnly, saveRec, viewRec } from './recordModals.jsx';
import { set_ADD_SCREEN, set_LIST_PG, set_editId, set_filterQ } from './auth.js';
import { closeModal } from './storage.jsx';
import { render } from './router.jsx';
import { set_NCR_STAGE } from '../compliance/ncr.jsx';
import { quoteEmail, quotePdf, quotePreview } from '../procurement/purchaseOrderPdf.js';
import { docPdf } from '../procurement/vendorBill.jsx';
import { imView } from './recordEditor.jsx';
import { MODAL_EDIT_ID, fmt, openModal } from './storage.jsx';
import { FILE_STAGE, FILE_SUMMARY, fileSummaryLoad, smIsGrnPo } from './fields.jsx';
import { APPR_MODS, apprLocked } from './approval.jsx';
import { jobLocMount, jobLocPull, jobLocRefreshField } from './jobLocations.jsx';
import { MODULES } from './modules.jsx';
import { route } from './navigation.js';
import { ADD_SCREEN, IM_KEY, editId, filterQ, modKey } from './auth.js';
import { crmQuoteRefEnsure } from '../crm/customers.js';
import { coll, collRead, crmEquipRefEnsure } from '../crm/services.jsx';
import { recEnsure } from './records.jsx';
import { fieldInput } from './searchSelect.jsx';
import { imActs, imEditDress } from './recordEditor.jsx';
import { ncrStagePanel } from '../compliance/ncr.jsx';
import { listPaged, listPagerHtml, listTabRows, listTabsHtml, pillCls } from './recordModals.jsx';
import { attPanel, photoPanel } from './attachments.jsx';
import { QL, qlGrid, set_QL } from '../sales/quotationLines.jsx';
import { PL, ctrRefsEnsure, plGrid, set_PL, set_PLTAX } from '../inspection/contracts.jsx';
import { WL, set_WL, wlGrid } from '../inspection/workOrderLines.jsx';
import { POL, poGrid, poSyncAmountField, set_POL, wlRefresh } from '../procurement/purchaseOrderLines.jsx';
import { SML, set_SML } from '../inventory/stockLines.js';
import { smGrid } from '../inventory/stockTransactionReport.jsx';
import { grnGrid, set_GRL } from '../procurement/goodsReceipt.jsx';
import { DOCPDF, set_VBL, vbGrid } from '../procurement/vendorBill.jsx';
import { ExportButtons } from '../../ui/parts.jsx';
import { itemImportOpen } from '../inventory/itemImport.jsx';

// Conditional fields — opt-in per field via showIf:{field,values}, e.g.
// Item Master's Asset Tag Number only applies to Tool/Equipment and its
// Expiry Date only to Chemical. Each such field's wrapper div carries a
// predictable id ("fw-"+idPrefix+f.k) so this can show/hide it purely by
// reading the CURRENT value of whichever OTHER field it watches — no
// knowledge of what that field actually is baked in here. When a field
// becomes hidden its own input is cleared too, so an irrelevant value
// (entered before switching category, say) never silently gets saved.
// Required fields — opt-in per field via req:1 (e.g. Purchase Order's PO
// type). Skips any field currently hidden by its own showIf, so a required
// field that doesn't apply to the selected category/type never blocks a save.
export function reqFieldMissingLabel(m, idPrefix) {
  for (const f of m.fields) {
    if (!f.req) continue;
    if (f.showIf) {
      const watchEl = document.getElementById(idPrefix + f.showIf.field);
      if (!watchEl || !f.showIf.values.includes(watchEl.value)) continue;
    }
    const el = document.getElementById(idPrefix + f.k);
    if (el && !String(el.value || '').trim()) return f.l;
  }
  return null;
}
/* What a module makes of its own form, past \"this box is filled in\".
   Returns what is wrong, in words, or nothing.

   Both saves come through here - the full-page form and the edit modal -
   because a rule that holds on one and not the other is not a rule, and
   the modal is the easier of the two to forget. */
export function recRuleBroken(m, idPrefix, existing) {
  if (!m.rule) return null;
  const vals = {};
  m.fields.forEach((f) => {
    const el = document.getElementById(idPrefix + f.k);
    if (el) vals[f.k] = el.value;
  });
  return m.rule(vals, existing || null);
}
export function applyConditionalFields(m, idPrefix) {
  /* A narrowed list is drawn from the parent's value, so it has to be
     drawn again when that value changes - otherwise it keeps offering
     the sub locations of the location picked before. */
  m.fields.forEach((f) => {
    if (!f.narrowOn) return;
    const wrap = document.getElementById('fw-' + idPrefix + f.k);
    if (!wrap) return;
    const cur = document.getElementById(idPrefix + f.k);
    let keep = cur ? cur.value : '';
    /* narrowNeed (a work order's Contract No): when the parent is changed
       on screen, a value that does not belong to the new one - or to none -
       is cleared. Only on a change: opening a saved record never drops
       what it was saved with. */
    if (f.narrowNeed) {
      const pe = document.getElementById(idPrefix + f.narrowOn);
      const pv = pe
        ? String(pe.value || '')
            .trim()
            .toLowerCase()
        : '';
      const was = wrap.dataset.nv;
      wrap.dataset.nv = pv;
      if (
        keep &&
        was !== undefined &&
        was !== pv &&
        (!pv ||
          !collRead(f.coll).some(
            (r) =>
              String(r[f.dk]) === keep &&
              String(r[f.narrowBy] || '')
                .trim()
                .toLowerCase() === pv,
          ))
      )
        keep = '';
    }
    const lab = wrap.querySelector('label');
    show(
      wrap,
      <>
        {lab ? <label dangerouslySetInnerHTML={{ __html: lab.innerHTML }} /> : null}
        {fieldInput(f, keep, idPrefix, m.onPick && m.onPick[f.k] ? () => m.onPick[f.k](idPrefix) : null)}
      </>,
    );
    /* A value that the narrowed list no longer offers is dropped: it
       belonged to the location that was just changed away from. */
    const now = document.getElementById(idPrefix + f.k);
    if (now && now.value !== keep && cur) now.value = now.value || '';
    /* One sub location under the chosen location means there is nothing
       to choose, so it is filled in rather than asked for - which is what
       being connected to the location has to mean to be worth having. */
    if (now && !now.value) {
      const pe = document.getElementById(idPrefix + f.narrowOn);
      const pv = pe
        ? String(pe.value || '')
            .trim()
            .toLowerCase()
        : '';
      const only =
        f.narrowOn && pv
          ? [
              ...new Set(
                collRead(f.coll)
                  .filter(
                    (r) =>
                      String(r[f.narrowBy] || '')
                        .trim()
                        .toLowerCase() === pv,
                  )
                  .map((r) => String(r[f.dk] || '').trim())
                  .filter(Boolean),
              ),
            ]
          : [];
      if (only.length === 1) {
        now.value = only[0];
        const shown = wrap.querySelector('.selx-btn span');
        if (shown) shown.textContent = only[0];
      }
    }
  });
  /* Work order lines draw their Line No list from the contract, which
     the line above may just have narrowed or filled in. */
  if (m.wlist && m.fields.some((f) => f.narrowOn) && document.getElementById('wl-zone')) wlRefresh();
  m.fields.forEach((f) => {
    if (!f.showIf) return;
    const watchEl = document.getElementById(idPrefix + f.showIf.field);
    const show = !!watchEl && f.showIf.values.includes(watchEl.value);
    const wrap = document.getElementById('fw-' + idPrefix + f.k);
    if (wrap) wrap.style.display = show ? '' : 'none';
    if (!show) {
      const el = document.getElementById(idPrefix + f.k);
      if (el) el.value = '';
    }
  });
  /* A computed field flagged watchOn (e.g. Asset Register's Stock /
     Quantity, which depends on the Item picked) recomputes the moment
     that field changes, instead of only showing a stale value from
     when the form first opened. */
  m.fields.forEach((f) => {
    if (f.t !== 'computed' || !f.watchOn) return;
    const inp = document.getElementById(idPrefix + f.k);
    if (!inp) return;
    const watchEl = document.getElementById(idPrefix + f.watchOn);
    inp.value = f.fn({ [f.watchOn]: watchEl ? watchEl.value : '' });
  });
}
// auto-numbered fields preview the number this record will get; a
// file field gets the record's id instead of a value (see fieldInput)
// actionsCol modules (e.g. Item Master) never set editId on this top
// form any more — row-click opens the View/Edit modals instead — so
// these would only ever render the dead "save first" placeholder here;
// their Edit modal shows the real attach/photo panel instead (and a
// brand new record's modal opens automatically right after saving, see
// saveRec() below, so there's still a button to attach to right away).
// the generic CSV/Excel/PDF export buttons read a single flat <table>
// out of #list-zone (see tblFrom()/expT()) -- a customList module's
// grouped, expand-on-click markup isn't that, so it gets its own
// bespoke report button (m.customReport) instead.
export function renderModule() {
  const k = modKey(),
    m = MODULES[k],
    data = coll(k);
  recEnsure(k);
  if (k === 'insplocs') return jobLocMount(); // its own screen
  m.fields.forEach((f) => {
    if (f.t === 'ref' && f.coll !== k) recEnsure(f.coll);
  }); // dropdown sources (Invoice -> Sales orders, Receipt -> Invoices …) must be fresh too
  if (m.fields.some((f) => f.t === 'ref' && f.coll === 'quotes')) crmQuoteRefEnsure(); // Sales Order -> Quotation ref comes from the CRM quotations
  const rec = editId ? data.find((r) => r.id === editId) || {} : {};
  // A freshly-shown "New record" form (including right after a save, which
  // resets editId to null) must never carry over a file staged for a
  // DIFFERENT, already-saved record — clear any leftover staging.
  if (!editId) m.fields.filter((f) => f.t === 'file').forEach((f) => delete FILE_STAGE['f-' + f.k]);
  let kpis = '';
  if (m.kpi) {
    kpis = (
      <div className="kpis">
        {m.kpi(data).map((x, i) => (
          <div key={i} className="kpi">
            <span>{x.l}</span>
            <b className={x.warn ? 'warn' : undefined}>{x.n}</b>
          </div>
        ))}
      </div>
    );
  }
  if (m.lines && !renderModule._lk) {
    set_QL(rec.lines && rec.lines.length ? JSON.parse(JSON.stringify(rec.lines)) : [{}]);
  }
  if (m.plist && !renderModule._lk) {
    set_PL(rec.pricelist && rec.pricelist.length ? JSON.parse(JSON.stringify(rec.pricelist)) : [{}]);
    set_PLTAX({ key: rec.taxKey || '', pct: rec.taxPct != null ? rec.taxPct : '' });
  }
  if (m.plist) crmEquipRefEnsure(); // Equipment/Standard/Item Description dropdowns in the price list grid
  if (k === 'contracts') ctrRefsEnsure(); // Company codes (contract no.) + Won quotations (Quotation dropdown)
  if (m.wlist && !renderModule._lk) {
    set_WL(rec.wlines && rec.wlines.length ? JSON.parse(JSON.stringify(rec.wlines)) : [{}]);
  }
  if (m.polines && !renderModule._lk) {
    set_POL(rec.polines && rec.polines.length ? JSON.parse(JSON.stringify(rec.polines)) : [{}]);
  }
  if (m.smlines && !renderModule._lk) {
    set_SML(rec.smlines && rec.smlines.length ? JSON.parse(JSON.stringify(rec.smlines)) : [{}]);
  }
  if (m.grnlines && !renderModule._lk) {
    set_GRL(rec.grnlines && rec.grnlines.length ? JSON.parse(JSON.stringify(rec.grnlines)) : []);
  }
  // A Goods Receipt against a PO keeps its PO lines (Receive / Rejected Qty) in smlines.
  if (k === 'stockmoves' && !renderModule._lk) {
    set_GRL(
      smIsGrnPo(rec.type, rec.po)
        ? (rec.smlines || []).map((l, i) => ({
            item: l.item,
            poQty: +l.poQty || 0,
            recvQty: l.recvQty,
            rejQty: l.rejQty,
            poIdx: l.poIdx != null ? l.poIdx : i,
          }))
        : [],
    );
  }
  if (m.vblines && !renderModule._lk) {
    set_VBL(rec.vblines && rec.vblines.length ? JSON.parse(JSON.stringify(rec.vblines)) : []);
  }
  renderModule._lk = false;
  // Any field some OTHER field's showIf watches needs to re-run
  // applyConditionalFields the moment it's picked, not just on next render.
  const watchedFields = new Set(m.fields.filter((f) => f.showIf).map((f) => f.showIf.field));
  // a narrowed list has to be re-offered when the field it narrows on moves
  m.fields.forEach((f) => {
    if (f.narrowOn) watchedFields.add(f.narrowOn);
  });
  // a computed field flagged watchOn (Stock / Quantity watching Item) has
  // to recompute the moment that field changes
  m.fields.forEach((f) => {
    if (f.t === 'computed' && f.watchOn) watchedFields.add(f.watchOn);
  });
  /* A released work order is read, not retyped. */
  const lk = APPR_MODS.has(k) && editId && apprLocked(rec);
  const form = (
    <>
      <div className={`card${lk ? ' appr-locked' : ''}`}>
        <div className="card-h">
          {editId ? 'Edit record' : 'New record'}
          {' — '}
          {m.name}
        </div>
        <div className="card-b">
          {lk ? apprBarHtml(rec) : null}
          <div className="fgrid" style={m.cols ? { gridTemplateColumns: `repeat(${m.cols},minmax(0,1fr))` } : undefined}>
            {m.fields
              .filter((f) => !f.noform)
              .map((f, i) => (
                <Fragment key={i}>
                  {f.head ? <div className="nc-sec">{f.head}</div> : null}
                  <div className={`field${(f.t === 'area' && !f.half) || f.full ? ' full' : ''}`} id={`fw-f-${f.k}`}>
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
                      f.t === 'file' ? rec.id : (rec[f.k] == null || rec[f.k] === '') && f.auto ? f.fn(rec) : rec[f.k],
                      'f-',
                      m.onPick && m.onPick[f.k]
                        ? () => m.onPick[f.k]('f-')
                        : watchedFields.has(f.k)
                          ? () => applyConditionalFields(m, 'f-')
                          : null,
                    )}
                  </div>
                </Fragment>
              ))}
          </div>
          {m.lines ? <div id="ql-zone">{qlGrid(rec)}</div> : null}
          {m.plist ? <div id="pl-zone">{plGrid(rec)}</div> : null}
          {m.wlist ? <div id="wl-zone">{wlGrid(rec)}</div> : null}
          {m.polines ? <div id="po-zone">{poGrid(rec)}</div> : null}
          {m.smlines ? <div id="sm-zone">{smGrid(rec)}</div> : null}
          {m.grnlines ? <div id="grn-zone">{grnGrid(rec)}</div> : null}
          {m.vblines ? <div id="vb-zone">{vbGrid(rec)}</div> : null}
          <div className="actions">
            <button className="btn" onClick={() => saveRec()}>
              {editId ? 'Update record' : 'Save record'}
            </button>
            {editId ? (
              <button
                className="btn ghost"
                onClick={() => {
                  set_editId(null);
                  closeModal(str(MODAL_EDIT_ID[k] || 'grnmodal'));
                  render();
                }}
              >
                Cancel
              </button>
            ) : m.newScreen ? (
              <button
                className="btn ghost"
                onClick={() => {
                  set_ADD_SCREEN(false);
                  renderModule._lk = false;
                  render();
                }}
              >
                ← Back to list
              </button>
            ) : (
              <button
                className="btn ghost"
                onClick={() => {
                  renderModule._lk = false;
                  set_NCR_STAGE([]);
                  render();
                }}
              >
                Clear
              </button>
            )}
            {m.lines && editId ? (
              <>
                <span className="sp" />
                <button className="btn ghost" onClick={() => quotePreview(str(editId))}>
                  ⌘ Preview / Print
                </button>
                <button className="btn ghost" onClick={() => quotePdf(str(editId))}>
                  ↓ Download PDF
                </button>
                <button className="btn ghost" onClick={() => quoteEmail(str(editId))}>
                  ✉ Send by email
                </button>
              </>
            ) : null}
            {DOCPDF[k] && editId ? (
              <>
                <span className="sp" />
                <button className="btn ghost" onClick={() => docPdf(str(k), str(editId))}>
                  {'↓ Download PDF — '}
                  {DOCPDF[k].title.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
                </button>
              </>
            ) : null}
          </div>
        </div>
      </div>
      {m.actionsCol ? null : (
        <>
          {m.photo ? photoPanel(k, editId) : null}
          {k === 'ncrs' && !editId ? ncrStagePanel() : m.g === 'Compliance' || m.att ? attPanel(k, editId) : null}
        </>
      )}
    </>
  );
  const q = filterQ.toLowerCase();
  const rows = listTabRows(
    m,
    k,
    data.filter((r) => !q || JSON.stringify(r).toLowerCase().includes(q)),
  );
  if (m.sort) rows.sort(m.sort);
  const list = m.nolist ? (
    ''
  ) : (
    <div className="card">
      <div className="card-h">
        {m.name} <span className="pill b">{data.length}</span>
        <span className="sp" />
        {m.newScreen ? (
          <>
            <button
              className="btn"
              onClick={() => {
                set_ADD_SCREEN(true);
                render();
              }}
            >
              + New Record
            </button>{' '}
          </>
        ) : null}
        {k === 'items' ? (
          <>
            <button className="btn small" title="Add many items from a CSV file" onClick={() => itemImportOpen()}>
              ↑ Upload CSV
            </button>{' '}
          </>
        ) : null}
        {m.customReport ? (
          <button className="btn ghost small" title="Download PDF" onClick={() => window[m.customReport]()}>
            ↓ Download PDF
          </button>
        ) : (
          <ExportButtons id="list-zone" name={k} />
        )}
      </div>
      <div className="card-b">
        {m.tabs ? (
          <div className="ltabs no-print" id="list-tabs">
            {listTabsHtml(m, k)}
          </div>
        ) : null}
        <div className="searchrow no-print">
          <input
            type="search"
            placeholder="Filter…"
            defaultValue={str(filterQ)}
            onInput={(event) => {
              set_filterQ(event.currentTarget.value);
              set_LIST_PG({});
              renderListOnly();
            }}
          />
        </div>
        <div className="tblwrap" id="list-zone">
          {m.customList ? window[m.customList](rows, k) : listTable(m, listPaged(m, rows, k), k)}
        </div>
        <div id="list-pager">{listPagerHtml(m, rows, k)}</div>
      </div>
    </div>
  );
  // GRN specifically: editing an EXISTING record (not creating a new one)
  // opens this exact same form — fields, items grid, Payable panel, Save/
  // Cancel, all of it — inside a proper full-page modal instead of inline
  // at the top of the list, per how the user asked for it. Only ONE copy
  // of the form's `f-…` ids is ever live at a time (either here, inline,
  // for a brand-new GRN, or in the modal, for editing one — never both),
  // so every grnGrid()/grnPickPo()/saveRec() reference to `f-po` etc. still
  // resolves correctly with no change to any of that code.
  const modalEditId = MODAL_EDIT_ID[k] && editId ? MODAL_EDIT_ID[k] : null;
  // m.newScreen modules (Asset Register): adding a NEW record replaces the
  // list with the form as its own full screen instead of showing it inline
  // above the list; until "+ New Record" is clicked the list stands alone,
  // with no dead inline add-form sitting above it.
  const newScreenActive = m.newScreen && !editId && ADD_SCREEN;
  const newScreenIdle = m.newScreen && !editId && !ADD_SCREEN;
  if (!IM_KEY)
    show(
      document.getElementById('content'),
      <>
        {kpis}
        {newScreenActive ? <div className="newscreen-form">{form}</div> : null}
        {modalEditId || newScreenIdle || newScreenActive ? null : form}
        {newScreenActive ? null : list}
      </>,
    );
  if (modalEditId) {
    show(document.getElementById(modalEditId + '-body'), form);
    openModal(modalEditId);
  }
  if (watchedFields.size) applyConditionalFields(m, 'f-');
  if (m.polines) poSyncAmountField();
  if (m.fields.some((f) => f.t === 'file')) fileSummaryLoad(k);
  if (modalEditId === 'imedit') imEditDress(k, rec);
  if (k === 'stockmoves' || k === 'workorders')
    jobLocPull()
      .then((got) => {
        if (got) jobLocRefreshField();
      })
      .catch(() => {});
  FORM_INIT = formVals();
}
/* A new record's form as it was drawn, to tell whether anything has been
   entered since. A refresh arriving from the server in the background
   redraws the screen only while nothing has: otherwise it would wipe what
   is being typed - a work order's header went blank that way while its
   lines, kept by renderModule._lk, stayed. */
export var FORM_INIT = null;
export function formVals() {
  const m = MODULES[modKey()];
  if (!m) return null;
  return JSON.stringify([
    m.fields.map((f) => {
      const e = document.getElementById('f-' + f.k);
      return e ? e.value : null;
    }),
    WL,
    QL,
    PL,
    POL,
    SML,
  ]);
}
export function formBusy() {
  return route.startsWith('m_') && !editId && FORM_INIT != null && formVals() !== FORM_INIT;
}
// the module draws its own buttons: who may do what differs row by row
// A per-module bespoke View/Edit (e.g. Stock Transactions' own big
// modal, unlike the generic actionsCol one above) -- same three
// icons, pointed at the module's own function names instead.
// m.editModal (a function name string, like m.rowPdf) swaps the
// View👁 button for an Edit✎ one — used by modules (GRN) whose
// "view" and "edit" are the same screen anyway, so a separate
// view-only button is redundant busywork.
export function listTable(m, rows, k) {
  if (!rows.length)
    return (
      <div className="empty">
        {m.tabs && collRead(k).length ? 'Nothing here for this tab or filter.' : 'No records yet — add the first one above.'}
      </div>
    );
  const cols = m.list;
  const label = (k2) => {
    const f = m.fields.find((f) => f.k === k2);
    return (
      (m.labels && m.labels[k2]) ||
      (f ? f.l : '') ||
      { amount: 'Amount', attachment: 'Attachment', itemcode: 'Item Code', itemdesc: 'Item Description', sno: 'S.No' }[k2] ||
      k2
    );
  };
  const isNumCol = (c) => {
    const f = m.fields.find((f) => f.k === c);
    return (f && f.t === 'number') || (!f && c === 'amount');
  };
  const ac = m.actionsCol;
  const customAct = m.customView || m.customEdit || m.rowActs || m.icons;
  const fsum = FILE_SUMMARY[k];
  return (
    <table>
      <thead>
        <tr>
          {cols.map((c, i) => (
            <th key={i} className={isNumCol(c) ? 'num' : undefined}>
              {label(c)}
            </th>
          ))}
          <th className={`no-print${m.icons ? ' im-acts' : ''}`}>{ac || customAct ? 'Actions' : null}</th>
        </tr>
      </thead>
      <tbody>
        {(m.list_presorted ? rows.slice() : rows.slice().reverse()).map((r, ri) => (
          <tr
            key={ri}
            className={m.icons ? 'rowlink' : ac || customAct ? undefined : 'rowlink'}
            onClick={m.icons ? () => imView(str(k), str(r.id)) : ac || customAct ? undefined : () => editRec(str(r.id))}
          >
            {cols.map((c, i) => {
              // Virtual column — the file itself lives in erp_record_files, never
              // as a plain value on the record (see FILE_SUMMARY/fileSummaryLoad).
              if (c === 'attachment') {
                const has = !!(fsum && fsum[r.id]);
                return (
                  <td key={i}>
                    <span className={`pill ${has ? 'g' : ''}`}>{fsum ? (has ? 'Yes' : 'No') : '…'}</span>
                  </td>
                );
              }
              if (c === 'sno') return <td key={i}>{ri + 1}</td>;
              // Virtual column — the contract's price-list Item Description(s).
              if (c === 'itemcode')
                return (
                  <td key={i}>
                    {(r.pricelist || [])
                      .map((l) => l && l.code)
                      .filter(Boolean)
                      .join(', ')}
                  </td>
                );
              if (c === 'itemdesc')
                return (
                  <td key={i}>
                    {(r.pricelist || [])
                      .map((l) => l && l.desc)
                      .filter(Boolean)
                      .join(', ')}
                  </td>
                );
              if (m.cellHtml && m.cellHtml[c]) return <td key={i}>{m.cellHtml[c](r)}</td>;
              const f = m.fields.find((f) => f.k === c);
              let v = r[c];
              if (f && f.t === 'computed') v = f.fn(r);
              if (m.badge && v != null && v !== '' && String(v) === String(m.badge(r))) {
                return (
                  <td key={i}>
                    <span className={`pill ${pillCls(v)}`}>{v || ''}</span>
                  </td>
                );
              }
              if ((f && f.t === 'number') || (!f && c === 'amount'))
                return (
                  <td key={i} className="num">
                    {v ? fmt(+v) : null}
                  </td>
                );
              return (
                <td key={i} className={m.icons && f && (f.t === 'date' || f.k === 'no') ? 'im-nw' : undefined}>
                  {v || ''}
                </td>
              );
            })}
            {m.icons ? (
              imActs(k, r.id)
            ) : ac ? (
              <td className="no-print" style={{ whiteSpace: 'nowrap' }}>
                <button
                  className="btn ghost small"
                  title="View"
                  onClick={(event) => {
                    event.stopPropagation();
                    viewRec(str(r.id));
                  }}
                >
                  👁
                </button>{' '}
                <button
                  className="btn ghost small"
                  title="Edit"
                  onClick={(event) => {
                    event.stopPropagation();
                    editRecModal(str(r.id));
                  }}
                >
                  ✎
                </button>{' '}
                <button
                  className="del"
                  title="Delete"
                  onClick={(event) => {
                    event.stopPropagation();
                    delRec(str(r.id));
                  }}
                >
                  🗑
                </button>
              </td>
            ) : m.rowActs ? (
              <td className="no-print nc-acts">{window[m.rowActs](r)}</td>
            ) : customAct ? (
              <td className="no-print" style={{ whiteSpace: 'nowrap' }}>
                {m.customView ? (
                  <>
                    <button
                      className="btn ghost small"
                      title="View"
                      onClick={(event) => {
                        event.stopPropagation();
                        window[m.customView](str(r.id));
                      }}
                    >
                      👁
                    </button>{' '}
                  </>
                ) : null}
                {m.customEdit ? (
                  <>
                    <button
                      className="btn ghost small"
                      title="Edit"
                      onClick={(event) => {
                        event.stopPropagation();
                        window[m.customEdit](str(r.id));
                      }}
                    >
                      ✎
                    </button>{' '}
                  </>
                ) : null}
                <button
                  className="del"
                  title="Delete"
                  onClick={(event) => {
                    event.stopPropagation();
                    delRec(str(r.id));
                  }}
                >
                  🗑
                </button>
              </td>
            ) : m.rowPdf ? (
              <td className="no-print" style={{ whiteSpace: 'nowrap' }}>
                {m.editModal ? (
                  <>
                    <button
                      className="btn ghost small"
                      title="Edit"
                      onClick={(event) => {
                        event.stopPropagation();
                        window[m.editModal](str(r.id));
                      }}
                    >
                      ✎
                    </button>{' '}
                  </>
                ) : (
                  <>
                    <button
                      className="btn ghost small"
                      title="View"
                      onClick={(event) => {
                        event.stopPropagation();
                        window[m.rowPdf](str(r.id), 'view');
                      }}
                    >
                      👁
                    </button>{' '}
                  </>
                )}
                <button
                  className="btn ghost small"
                  title="Download PDF"
                  onClick={(event) => {
                    event.stopPropagation();
                    window[m.rowPdf](str(r.id));
                  }}
                >
                  ⬇
                </button>{' '}
                <button
                  className="del"
                  title="Delete"
                  onClick={(event) => {
                    event.stopPropagation();
                    delRec(str(r.id));
                  }}
                >
                  🗑
                </button>
              </td>
            ) : (
              <td className="no-print">
                <button
                  className="del"
                  onClick={(event) => {
                    event.stopPropagation();
                    delRec(str(r.id));
                  }}
                >
                  ✕
                </button>
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
