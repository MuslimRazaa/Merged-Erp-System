import { Fragment } from 'react';
import { show } from '../../ui/show.jsx';
import { css, on, str } from '../../ui/dom.js';
import { smQtyInput } from './stockLines.js';
import { grnPdf } from '../procurement/goodsReceipt.jsx';
import { closeModal } from '../core/storage.jsx';
import { delRec } from '../core/recordModals.jsx';
import { assetDisposalDate, assetTaggedQty, assetTotalQty, fmt, openModal, toast, today } from '../core/storage.jsx';
import { GRN_TYPE, SM_TYPES, smIsGrnPo, smSign, smType } from '../core/fields.jsx';
import { STOCK_LOCATIONS } from '../core/approval.jsx';
import { ASSET_GROUP_OPEN, ASSET_LIST_ITEMS, modKey, set_ASSET_LIST_ITEMS, set_editId } from '../core/auth.js';
import { coll, collRead } from '../crm/services.jsx';
import { SELX_CB, selx } from '../core/searchSelect.jsx';
import { renderModule } from '../core/moduleScreen.jsx';
import { pillCls } from '../core/recordModals.jsx';
import {
  SML,
  reportPull,
  smAvailStyle,
  smAvailText,
  smCheckLine,
  smLineOver,
  smTypeChanged,
  stockAvailable,
} from './stockLines.js';
import { GRL, grnGrid } from '../procurement/goodsReceipt.jsx';
import { PdfDoc } from '../pdf/engine.js';
import { render } from '../core/router.jsx';

/* ============ Stock Transaction Report (Inventory -> Stock Transaction Report) ============
   Every Stock Transaction line as a ledger row: Doc No., date, type, item, quantity and its effect on
   stock (same rule as stockAvailable(): Receipt / Adjustment + add, Issue / Adjustment - subtract,
   Transfer and PR move nothing in the total). Filters: dates, type, location (From or To), item,
   and a search on Doc No. / reference. Click a row to open the transaction. PDF like the Stock Report. */
export let STXR = { from: '', to: '', type: '', loc: '', item: '', q: '' };
export function stxrOpen(id) {
  return smViewOpen(id);
}
export const stxrQty = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }); // stock moves in whole units
export function stxrSign(type) {
  return smSign(type);
}
export function stxrRows() {
  const codeOf = new Map(collRead('items').map((it) => [it.name, it.code || '']));
  const q = STXR.q.trim().toLowerCase();
  const out = [];
  collRead('stockmoves').forEach((r) => {
    if (STXR.from && (r.date || '') < STXR.from) return;
    if (STXR.to && (r.date || '') > STXR.to) return;
    if (STXR.type && smType(r.type) !== STXR.type) return;
    if (STXR.loc && r.from !== STXR.loc && r.to !== STXR.loc) return;
    if (
      q &&
      !(
        (r.no || '').toLowerCase().includes(q) ||
        (r.ref || '').toLowerCase().includes(q) ||
        (r.po || '').toLowerCase().includes(q)
      )
    )
      return;
    const sign = stxrSign(r.type);
    (r.smlines || [])
      .filter((l) => l.item || l.qty)
      .forEach((l) => {
        if (STXR.item && l.item !== STXR.item) return;
        const qty = +l.qty || 0;
        const grnNote =
          l.recvQty !== undefined && +l.rejQty ? 'Received ' + fmt(+l.recvQty || 0) + ', rejected ' + fmt(+l.rejQty || 0) : '';
        out.push({
          id: r.id,
          no: r.no || '',
          date: r.date || '',
          type: smType(r.type),
          code: codeOf.get(l.item) || '',
          item: l.item || '',
          qty,
          effect: sign * qty,
          sign,
          from: smType(r.type) === GRN_TYPE ? r.vendor || r.from || '' : r.from || '',
          to: r.to || '',
          ref: r.ref || (r.po ? 'PO ' + r.po : ''),
          who: r.who || '',
          note: [l.note, grnNote].filter(Boolean).join(' · '),
        });
      });
  });
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no, undefined, { numeric: true }));
}
export function stxrEffectText(r) {
  return r.sign > 0
    ? '+' + stxrQty(r.qty)
    : r.sign < 0
      ? '−' + stxrQty(r.qty)
      : '0 (' + (r.type === 'Transfer' ? 'transfer' : 'no movement') + ')';
}
export function renderStockTxnReport() {
  reportPull(['items', 'stockmoves', 'purchaseorders'], 'inv_stock_txn_report', renderStockTxnReport); // live with the latest Stock Transactions
  const c = document.getElementById('content');
  const opt = (v, label, cur) => (
    <option value={str(v)} selected={v === cur}>
      {label}
    </option>
  );
  const types = SM_TYPES;
  const items = [...new Set(collRead('stockmoves').flatMap((r) => (r.smlines || []).map((l) => l.item).filter(Boolean)))].sort(
    (a, b) => a.localeCompare(b),
  );
  const ctl = 'padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:#fff';
  show(
    c,
    <>
      <div className="kpis" id="stxr-kpis" />
      <div className="card">
        <div className="card-h">
          Stock Transaction Report
          <span className="hint" style={{ fontWeight: '400' }}>
            {' — every Stock Transaction line (Goods Receipts and Issues included), with its document number and effect on stock'}
          </span>
          <span style={{ marginLeft: 'auto' }}>
            <button className="btn ghost" onClick={() => stockTxnReportPdf()}>
              ↓ Download PDF
            </button>
          </span>
        </div>
        <div className="card-b">
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '12px' }}>
            <label className="hint" style={{ display: 'flex', flexDirection: 'column', gap: '3px', margin: '0' }}>
              From
              <input
                type="date"
                style={css(ctl)}
                defaultValue={str(STXR.from)}
                ref={on('change', (event) => {
                  STXR.from = event.currentTarget.value;
                  stxrRefresh();
                })}
              />
            </label>
            <label className="hint" style={{ display: 'flex', flexDirection: 'column', gap: '3px', margin: '0' }}>
              To
              <input
                type="date"
                style={css(ctl)}
                defaultValue={str(STXR.to)}
                ref={on('change', (event) => {
                  STXR.to = event.currentTarget.value;
                  stxrRefresh();
                })}
              />
            </label>
            <label className="hint" style={{ display: 'flex', flexDirection: 'column', gap: '3px', margin: '0' }}>
              Type
              <select
                style={css(ctl)}
                onChange={(event) => {
                  STXR.type = event.currentTarget.value;
                  stxrRefresh();
                }}
              >
                {opt('', 'All types', STXR.type)}
                {types.map((t, i) => (
                  <Fragment key={i}>{opt(t, t, STXR.type)}</Fragment>
                ))}
              </select>
            </label>
            <label className="hint" style={{ display: 'flex', flexDirection: 'column', gap: '3px', margin: '0' }}>
              Location
              <select
                style={css(ctl)}
                onChange={(event) => {
                  STXR.loc = event.currentTarget.value;
                  stxrRefresh();
                }}
              >
                {opt('', 'All locations', STXR.loc)}
                {STOCK_LOCATIONS.map((t, i) => (
                  <Fragment key={i}>{opt(t, t, STXR.loc)}</Fragment>
                ))}
              </select>
            </label>
            <label className="hint" style={{ display: 'flex', flexDirection: 'column', gap: '3px', margin: '0' }}>
              Item
              <select
                style={css(`${ctl};max-width:240px`)}
                onChange={(event) => {
                  STXR.item = event.currentTarget.value;
                  stxrRefresh();
                }}
              >
                {opt('', 'All items', STXR.item)}
                {items.map((t, i) => (
                  <Fragment key={i}>{opt(t, t, STXR.item)}</Fragment>
                ))}
              </select>
            </label>
            <label
              className="hint"
              style={{ display: 'flex', flexDirection: 'column', gap: '3px', margin: '0', flex: '1', minWidth: '180px' }}
            >
              Search
              <input
                type="search"
                style={css(ctl)}
                placeholder="Doc No. or reference"
                defaultValue={str(STXR.q)}
                onInput={(event) => {
                  STXR.q = event.currentTarget.value;
                  stxrRefresh();
                }}
              />
            </label>
            <button
              className="btn ghost small"
              onClick={() => {
                STXR = { from: '', to: '', type: '', loc: '', item: '', q: '' };
                renderStockTxnReport();
              }}
            >
              Clear
            </button>
          </div>
          <div className="tblwrap" id="stxr-table" />
        </div>
      </div>
    </>,
  );
  stxrRefresh();
}
export function stxrRefresh() {
  const rows = stxrRows();
  const docs = new Set(rows.map((r) => r.id)).size;
  const tin = rows.filter((r) => r.sign > 0).reduce((s, r) => s + r.qty, 0),
    tout = rows.filter((r) => r.sign < 0).reduce((s, r) => s + r.qty, 0);
  const k = document.getElementById('stxr-kpis');
  if (k)
    show(
      k,
      <>
        <div className="kpi">
          <span>Transactions</span>
          <b>{docs}</b>
        </div>
        <div className="kpi">
          <span>Item Lines</span>
          <b>{rows.length}</b>
        </div>
        <div className="kpi">
          <span>Total In (qty)</span>
          <b>{stxrQty(tin)}</b>
        </div>
        <div className="kpi">
          <span>Total Out (qty)</span>
          <b className={tout ? 'warn' : undefined}>{stxrQty(tout)}</b>
        </div>
      </>,
    );
  const t = document.getElementById('stxr-table');
  if (!t) return;
  show(
    t,
    <table>
      <thead>
        <tr>
          <th>Doc No.</th>
          <th>Date</th>
          <th>Type</th>
          <th>Item No.</th>
          <th>Item Description</th>
          <th className="num">Qty</th>
          <th className="num">Stock Effect</th>
          <th>From</th>
          <th>To</th>
          <th>Reference</th>
          <th>By</th>
        </tr>
      </thead>
      <tbody>
        {rows.length ? (
          rows.map((r, i) => (
            <tr key={i} className="rowlink" onClick={() => stxrOpen(str(r.id))} title={r.note ? r.note : undefined}>
              <td style={{ whiteSpace: 'nowrap' }}>
                <b>{r.no || '—'}</b>
              </td>
              <td style={{ whiteSpace: 'nowrap' }}>{r.date}</td>
              <td>
                <span className={`pill ${pillCls(r.type)}`}>{r.type || '—'}</span>
              </td>
              <td>{r.code}</td>
              <td>{r.item}</td>
              <td className="num">{stxrQty(r.qty)}</td>
              <td
                className="num"
                style={{ fontWeight: '700', color: r.sign > 0 ? 'var(--teal)' : r.sign < 0 ? 'var(--rose)' : 'var(--faint)' }}
              >
                {stxrEffectText(r)}
              </td>
              <td>{r.from}</td>
              <td>{r.to}</td>
              <td>{r.ref}</td>
              <td>{r.who}</td>
            </tr>
          ))
        ) : (
          <tr>
            <td colSpan="11" className="empty">
              No stock transactions match these filters.
            </td>
          </tr>
        )}
      </tbody>
    </table>,
  );
}
export function stockTxnReportPdf() {
  const rows = stxrRows();
  if (!rows.length) return toast('No stock transactions to report.', 'err');
  const parts = [];
  if (STXR.from || STXR.to) parts.push((STXR.from || 'start') + ' to ' + (STXR.to || 'today'));
  if (STXR.type) parts.push(STXR.type);
  if (STXR.loc) parts.push(STXR.loc);
  if (STXR.item) parts.push(STXR.item);
  if (STXR.q) parts.push('"' + STXR.q + '"');
  const doc = new PdfDoc({ landscape: true });
  doc.header('STOCK TRANSACTION REPORT', (parts.length ? parts.join(' · ') + ' — ' : 'All transactions — ') + 'as of ' + today());
  doc.table(
    ['Doc No.', 'Date', 'Type', 'Item No.', 'Item Description', 'Qty', 'Stock Effect', 'From', 'To', 'Reference', 'By'],
    rows.map((r) => [
      r.no,
      r.date,
      r.type,
      r.code,
      r.item,
      stxrQty(r.qty),
      stxrEffectText(r).replace('−', '-'),
      r.from,
      r.to,
      r.ref,
      r.who,
    ]),
  );
  doc.out('Stock-Transaction-Report-' + today());
}
export function smPickItem(i, v) {
  SML[i].item = v;
  const el = document.getElementById('sm-avail-' + i);
  if (el) {
    el.textContent = smAvailText(v);
    el.style.cssText = smAvailStyle(v);
  }
  smCheckLine(i);
}
export function smGrid(rec) {
  const itemNames = collRead('items')
    .map((x) => x.name)
    .filter(Boolean);
  // f-type doesn't exist yet the very first time this runs (it's part of the
  // same innerHTML string as the rest of the form) — rec.type covers that
  // one case; every re-render after that (smRefresh/smTypeChanged) has it.
  const typeEl = document.getElementById('f-type');
  const type = typeEl ? typeEl.value : (rec && rec.type) || '';
  // A Goods Receipt against a PO shows the PO's lines with Receive / Rejected
  // Qty (the grid the old Goods Receipts page had); without a PO it is an
  // ordinary list of items received.
  if (smType(type) === GRN_TYPE && GRL.length) return grnGrid(rec);
  const grnHint =
    smType(type) === GRN_TYPE ? (
      <div className="hint" style={{ margin: '10px 0 0' }}>
        {'Pick a '}
        <b>PO ref</b>
        {' above to receive against a Purchase Order, or list the items received below.'}
      </div>
    ) : (
      ''
    );
  return (
    <>
      {grnHint}
      <div style={{ margin: '14px 0 4px', fontWeight: '700', fontSize: '13px' }}>
        Items
        <span style={{ fontWeight: '400', color: 'var(--faint,#98A2B3)', fontSize: '12px', marginLeft: '10px' }}>
          Pick items from Item Master, one line per item — Available Stock updates as you pick
        </span>
      </div>
      <div className="tblwrap sm-lines-wrap pogrid">
        <table>
          <thead>
            <tr>
              <th style={{ width: '26px' }}>#</th>
              <th style={{ width: '280px' }}>Item</th>
              <th style={{ width: '130px' }} className="num">
                Available Stock
              </th>
              <th style={{ width: '110px' }}>Quantity</th>
              <th>Note</th>
              <th style={{ width: '36px' }} />
            </tr>
          </thead>
          <tbody>
            {SML.map((l, i) => {
              const over = smLineOver(l, type);
              return (
                <tr key={i}>
                  <td className="num">{i + 1}</td>
                  <td>{selx('sm-item-' + i, l.item || '', itemNames, (v) => smPickItem(i, v), 'Select item…')}</td>
                  <td className="num" id={`sm-avail-${i}`} style={css(smAvailStyle(l.item))}>
                    {smAvailText(l.item)}
                  </td>
                  <td>
                    <input
                      id={`sm-qty-${i}`}
                      type="number"
                      step="1"
                      min="0"
                      className="nospin-num"
                      style={css(over ? 'border:1.5px solid #DC2626' : '')}
                      defaultValue={l.qty || ''}
                      onInput={(event) => smQtyInput(event.currentTarget, i)}
                    />
                    <div
                      id={`sm-qty-warn-${i}`}
                      className="hint"
                      style={css(`color:#DC2626;margin-top:2px;${over ? '' : 'display:none'}`)}
                    >
                      Exceeds available stock
                    </div>
                  </td>
                  <td>
                    <input defaultValue={l.note || ''} onInput={(event) => (SML[i].note = event.currentTarget.value)} />
                  </td>
                  <td>
                    <button
                      className="del"
                      onClick={() => {
                        SML.splice(i, 1);
                        smRefresh();
                      }}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button
        className="btn ghost small"
        style={{ marginTop: '8px' }}
        onClick={() => {
          SML.push({});
          smRefresh();
        }}
      >
        + Add item
      </button>
    </>
  );
}
export function smRefresh() {
  renderModule._lk = true;
  const z = document.getElementById('sm-zone');
  if (z) show(z, smGrid(null));
}
// Custom View / Edit for Stock Transactions (see m.customView/m.customEdit
// in MODULES.stockmoves, and the generic listTable() branch that reads
// them) -- both open a big (~95vw/95vh) modal instead of the small
// generic recviewmodal/recimodal, since those know nothing about the
// Items grid. Edit reuses the exact top-of-page form (see renderModule()'s
// modalEditId branch); View is a separate, fully read-only renderer that
// never touches editId/SML, so just looking at a request can't
// accidentally put the page into "editing" state.
export function smEditOpen(id) {
  set_editId(id);
  renderModule._lk = false;
  render();
}
export function smViewOpen(id) {
  const rec = coll('stockmoves').find((r) => r.id === id);
  if (!rec) return;
  document.getElementById('smviewmodal-title').textContent =
    'Stock Transaction' + (rec.no ? ' ' + rec.no : '') + (rec.ref ? ' — ' + rec.ref : '') + (rec.date ? ' — ' + rec.date : '');
  show(document.getElementById('smviewmodal-body'), smViewHtml(rec));
  openModal('smviewmodal');
}
export function smViewHtml(rec) {
  const detail = (label, html) => (
    <div>
      <div className="hint" style={{ marginBottom: '3px' }}>
        {label}
      </div>
      <div style={{ fontSize: '14.5px', fontWeight: '600' }}>{html || <span style={{ opacity: '.4' }}>—</span>}</div>
    </div>
  );
  const lines = rec.smlines || [];
  const grnPo = smIsGrnPo(rec.type, rec.po);
  return (
    <>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))',
          gap: '18px',
          padding: '2px 2px 20px',
          borderBottom: '1px solid var(--line)',
          marginBottom: '16px',
        }}
      >
        {detail('Doc No.', str(rec.no || ''))}
        {detail('Date', str(rec.date || ''))}
        {detail(
          'Type',
          <span className={`pill ${pillCls(smType(rec.type))}`} style={{ fontSize: '13px' }}>
            {smType(rec.type) || '—'}
          </span>,
        )}
        {smType(rec.type) === GRN_TYPE ? (
          <>
            {detail('PO ref', str(rec.po || ''))}
            {detail('Vendor', str(rec.vendor || ''))}
          </>
        ) : (
          detail('From Location', str(rec.from || ''))
        )}
        {detail('To Location', str(rec.to || ''))}
        {detail('Reference (PO/WO)', str(rec.ref || ''))}
        {detail('By', str(rec.who || ''))}
      </div>
      <div style={{ fontWeight: '700', fontSize: '13.5px', marginBottom: '8px' }}>Items</div>
      {grnPo ? (
        <div className="tblwrap pogrid">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th className="num">PO Qty</th>
                <th className="num">Received</th>
                <th className="num">Rejected</th>
                <th className="num">Into Stock</th>
                <th className="num">Available Stock</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i}>
                  <td>{l.item || '—'}</td>
                  <td className="num">{fmt(+l.poQty || 0)}</td>
                  <td className="num">{fmt(+l.recvQty || 0)}</td>
                  <td className="num">{fmt(+l.rejQty || 0)}</td>
                  <td className="num" style={{ fontWeight: '700', color: 'var(--teal)' }}>
                    +{fmt(+l.qty || 0)}
                  </td>
                  <td className="num" style={css(smAvailStyle(l.item))}>
                    {smAvailText(l.item)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="tblwrap pogrid">
          <table>
            <thead>
              <tr>
                <th>Item</th>
                <th className="num">Available Stock</th>
                <th className="num">Quantity</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {lines.length ? (
                lines.map((l, i) => {
                  const over = smLineOver(l, rec.type);
                  return (
                    <tr key={i}>
                      <td>{l.item || '—'}</td>
                      <td className="num" style={css(smAvailStyle(l.item))}>
                        {smAvailText(l.item)}
                      </td>
                      <td className="num" style={css(over ? 'color:#DC2626;font-weight:700' : '')}>
                        {l.qty ? fmt(+l.qty) : '—'}
                        {over ? (
                          <>
                            {' '}
                            <span className="hint" style={{ color: '#DC2626' }}>
                              (exceeded)
                            </span>
                          </>
                        ) : null}
                      </td>
                      <td>{l.note || ''}</td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="4" className="hint">
                    No items on this transaction.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <div className="actions" style={{ justifyContent: 'flex-end', marginTop: '18px' }}>
        {grnPo ? (
          <button className="btn ghost" onClick={() => grnPdf(str(rec.id))}>
            ↓ GRN PDF
          </button>
        ) : null}
        <button className="btn ghost" onClick={() => closeModal('smviewmodal')}>
          Close
        </button>
        <button
          className="btn"
          onClick={() => {
            closeModal('smviewmodal');
            smEditOpen(str(rec.id));
          }}
        >
          ✎ Edit
        </button>
      </div>
    </>
  );
}
// Custom View / Edit for the Asset Register (see m.customView/m.customEdit
// in MODULES.assets) -- same pattern as Stock Transactions above, just at
// 70vw/70vh instead of 95vw/95vh. Edit reuses the exact top-of-page form
// (see renderModule()'s modalEditId branch); View is a bespoke, read-only
// card so just looking at an asset can never leave it mid-edit.
export function assetEditOpen(id) {
  set_editId(id);
  renderModule._lk = false;
  render();
}
export function assetViewOpen(id) {
  const rec = coll('assets').find((r) => r.id === id);
  if (!rec) return;
  document.getElementById('assetviewmodal-title').textContent =
    'Asset' + (rec.assettag ? ' — ' + rec.assettag : '') + (rec.name ? ' — ' + rec.name : '');
  show(document.getElementById('assetviewmodal-body'), assetViewHtml(rec));
  openModal('assetviewmodal');
}
export function assetViewHtml(rec) {
  const detail = (label, html) => (
    <div className="asset-view-f">
      <div className="hint" style={{ marginBottom: '3px' }}>
        {label}
      </div>
      <div style={{ fontSize: '14.5px', fontWeight: '600' }}>{html || <span style={{ opacity: '.4' }}>—</span>}</div>
    </div>
  );
  const section = (title, ...fields) => (
    <div className="asset-view-sec">
      <div className="asset-view-sec-h">{title}</div>
      <div className="asset-view-grid">
        {fields.map((f, i) => (
          <Fragment key={i}>{f}</Fragment>
        ))}
      </div>
    </div>
  );
  const disp = assetDisposalDate(rec.acq, rec.life);
  return (
    <>
      <div className="asset-view-top">
        <div>
          <div className="asset-view-tag">{rec.assettag || '—'}</div>
          <div className="asset-view-sub">
            {rec.code || ''}
            {rec.item ? (
              <>
                {' \u00a0·\u00a0 '}
                {rec.item}
              </>
            ) : null}
          </div>
        </div>
        <span className={`pill ${pillCls(rec.status)}`} style={{ fontSize: '13px' }}>
          {rec.status || '—'}
        </span>
      </div>
      {section(
        'Identification',
        detail('Asset code', str(rec.code || '')),
        detail('Asset Description', str(rec.name || '')),
        detail('Category', str(rec.cat || '')),
        detail('Location / Custodian', str(rec.loc || '')),
      )}
      {section(
        'Item & Stock',
        detail('Item (from Item Master)', str(rec.item || '')),
        detail('Total Quantity', fmt(assetTotalQty(rec.item))),
        detail('Tagged Quantity', fmt(assetTaggedQty(rec.item))),
      )}
      {section(
        'Lifecycle',
        detail('Acquisition date', str(rec.acq || '')),
        detail('Useful life (years)', rec.life ? fmt(+rec.life) : ''),
        detail('Disposal date', str(disp || '')),
      )}
      {section(
        'Financial',
        detail('Currency', str(rec.cur || '')),
        detail('Cost', rec.cost ? fmt(+rec.cost) : ''),
        detail('Salvage value', rec.salvage ? fmt(+rec.salvage) : ''),
      )}
      <div className="actions" style={{ justifyContent: 'flex-end', marginTop: '4px' }}>
        <button className="btn ghost" onClick={() => closeModal('assetviewmodal')}>
          Close
        </button>
        <button
          className="btn"
          onClick={() => {
            closeModal('assetviewmodal');
            assetEditOpen(str(rec.id));
          }}
        >
          ✎ Edit
        </button>
      </div>
    </>
  );
}
// Asset Register's own list (see m.customList in MODULES.assets, and the
// renderModule()/renderListOnly() branches that call it instead of the
// generic listTable()) -- one item at a time: a header row with the Item
// Code / Item Description / Category / Quantity-Stock the user asked for,
// expanding on click into every individual asset-tagged entry registered
// under that item, each with its own View/Edit/Delete.
export function assetGroupToggle(i) {
  const item = ASSET_LIST_ITEMS[i];
  if (item == null) return;
  if (ASSET_GROUP_OPEN.has(item)) ASSET_GROUP_OPEN.delete(item);
  else ASSET_GROUP_OPEN.add(item);
  render();
}
export function assetListHtml(rows) {
  if (!rows.length) return <div className="empty">No records yet — add the first one above.</div>;
  const all = coll('assets');
  const groups = new Map();
  rows.forEach((r) => {
    const key = r.item || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  });
  const items = [...groups.keys()].sort((a, b) => a.localeCompare(b));
  set_ASSET_LIST_ITEMS(items);
  return (
    <>
      <div
        className="asset-grp-h"
        style={{ cursor: 'default', fontSize: '12px', color: 'var(--faint,#98A2B3)', fontWeight: '700', padding: '4px 14px' }}
      >
        <span />
        <span>Item Code</span>
        <span>Item Description</span>
        <span>Category</span>
        <span>Total Quantity</span>
        <span>Tagged Quantity</span>
      </div>
      {items.map((itemName, i) => {
        const entries = groups
          .get(itemName)
          .slice()
          .sort((a, b) => (a.assettag || '').localeCompare(b.assettag || ''));
        const it = collRead('items').find((x) => x.name === itemName);
        // these always reflect EVERY saved asset against this item, not just
        // the ones the search filter kept, so filtering down to one tag
        // never makes its siblings look uncounted
        const totalReg = all.filter((a) => a.item === itemName).length;
        const totalStock = stockAvailable(itemName);
        const open = ASSET_GROUP_OPEN.has(itemName);
        return (
          <div key={i} className="asset-grp">
            <div className="asset-grp-h" onClick={() => assetGroupToggle(i)}>
              <span className="asset-grp-car">{open ? '▾' : '▸'}</span>
              <span>{it ? it.code : ''}</span>
              <span>{itemName || '—'}</span>
              <span>{it ? it.cat : ''}</span>
              <span>{fmt(totalStock == null ? 0 : totalStock)}</span>
              <span>{fmt(totalReg)}</span>
            </div>
            {open ? (
              <div className="asset-grp-b">
                <table>
                  <thead>
                    <tr>
                      <th>Item Code</th>
                      <th>Asset code</th>
                      <th>Asset Tag Number</th>
                      <th>Item Description</th>
                      <th>Status</th>
                      <th>Location / custodian</th>
                      <th className="no-print">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((r, i) => (
                      <tr key={i}>
                        <td>{it ? it.code : ''}</td>
                        <td>{r.code || ''}</td>
                        <td>{r.assettag || ''}</td>
                        <td>{itemName || ''}</td>
                        <td>
                          <span className={`pill ${pillCls(r.status)}`}>{r.status || '—'}</span>
                        </td>
                        <td>{r.loc || ''}</td>
                        <td className="no-print" style={{ whiteSpace: 'nowrap' }}>
                          <button
                            className="btn ghost small"
                            title="View"
                            onClick={(event) => {
                              event.stopPropagation();
                              assetViewOpen(str(r.id));
                            }}
                          >
                            👁
                          </button>{' '}
                          <button
                            className="btn ghost small"
                            title="Edit"
                            onClick={(event) => {
                              event.stopPropagation();
                              assetEditOpen(str(r.id));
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
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        );
      })}
    </>
  );
}
// Asset Register's own downloadable report (see m.customReport in
// MODULES.assets, and the renderModule() list-header branch that shows
// this button instead of the generic CSV/Excel/PDF ones — those read a
// single flat table out of the page, which the grouped list above isn't).
// One section per item, same Item Code / Description / Category / Total
// Quantity / Tagged Quantity the on-screen group header shows, followed
// by a table of every asset tag registered under it.
export function assetReportPdf() {
  const all = coll('assets');
  if (!all.length) return toast('No assets registered yet.', 'err');
  const groups = new Map();
  all.forEach((r) => {
    const key = r.item || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  });
  const items = [...groups.keys()].sort((a, b) => a.localeCompare(b));
  const doc = new PdfDoc({ landscape: true });
  const avail = doc.w - doc.mL - doc.mR;
  doc.header('ASSET REGISTER REPORT', items.length + ' item(s)  ·  ' + all.length + ' tagged asset(s)  ·  As of ' + today());
  items.forEach((itemName, idx) => {
    const entries = groups
      .get(itemName)
      .slice()
      .sort((a, b) => (a.assettag || '').localeCompare(b.assettag || ''));
    const it = collRead('items').find((x) => x.name === itemName);
    // a generous, fixed gap ABOVE every heading (not just enough room for
    // its own line) is what keeps one item's section from visually
    // running into the previous item's table; need() alone only avoids a
    // page break, it doesn't add breathing room.
    if (idx > 0) doc.y -= 12;
    doc.need(34);
    const heading =
      (it && it.code ? it.code + ' — ' : '') +
      (itemName || '—') +
      '   |   Category: ' +
      (it && it.cat ? it.cat : '—') +
      '   |   Total Quantity: ' +
      assetTotalQty(itemName) +
      '   |   Tagged Quantity: ' +
      assetTaggedQty(itemName);
    // truncated to the printable width (not left to just run past the
    // page margin) — a long item name/category is what was overlapping
    // the table below it
    doc.text(doc.mL, doc.y, doc.fit(heading, avail, 9.5, true), 9.5, true, '0.10 0.16 0.30');
    doc.y -= 8;
    doc.line(doc.mL, doc.y, doc.mL + avail, doc.y);
    doc.y -= 12;
    doc.table(
      ['Item Code', 'Asset code', 'Asset Tag Number', 'Asset Description', 'Status', 'Location / Custodian', 'Acquisition Date'],
      entries.map((r) => [
        it && it.code ? it.code : '',
        r.code || '',
        r.assettag || '',
        r.name || '',
        r.status || '',
        r.loc || '',
        r.acq || '',
      ]),
    );
  });
  doc.out('Asset-Register-Report-' + today());
}

/* Other files change these through here: an import is read-only. */
export function set_STXR(v) {
  return (STXR = v);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  // Guarded like assetPickItem/poSyncCapex above it — "type" is also a field
  // name on CRM Activities and Maintenance, both of which share this same
  // idPrefix-'f-' element id, so this must only fire while Stock Transactions
  // is actually the open module.
  SELX_CB['f-type'] = function () {
    if (modKey() === 'stockmoves') smTypeChanged();
  };
}
