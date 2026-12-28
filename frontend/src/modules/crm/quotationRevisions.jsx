import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { go } from '../core/navigation.js';
import { crmDownloadQuotationPdf, crmDownloadQuotationXlsx } from './quotationPdf.js';
import { closeModal, esc, lsSet, openModal, toast } from '../core/storage.jsx';
import { nav, route, set_route } from '../core/navigation.js';
import { api } from '../core/auth.js';
import { evField } from '../hr/employeeView.jsx';
import { set_CRM_RFQ_VIEW_ID } from './rfqs.jsx';
import {
  CRM_CFG,
  CRM_QT_STATUS_PILL,
  CRM_QT_VIEW_ID,
  CRM_QUOTATIONS,
  crmMoney,
  crmOpenQuotationEditPage,
  set_CRM_QT_VIEW_ID,
} from './quotations.jsx';
import { crmApplyPaymentTermsToHtml, crmBuildQuotationPdf, crmLoadLogoJpeg, crmQuotationXlsx } from './quotationPdf.js';
import { CRM_EQUIPMENT, crmLoadCatalogRef } from './services.jsx';
import { buildXlsxBlob, dlXlsx } from '../core/export.js';
import { render } from '../core/router.jsx';

/* ---------------- Quotation revisions ----------------
   ↻ Revise keeps the quotation as it stands (header, lines, totals, terms) in
   its history under the current Rev, then moves it to Rev + 1, back to Draft,
   and opens it for editing. Same quotation number, one row in the list; each
   earlier Rev can be viewed or printed (PDF / Excel) exactly as it was. */
export let CRM_QT_VIEW_Q = null;
export const CRM_QT_REV_SNAP = {};
export function crmQtRevBadge(n) {
  n = +n || 0;
  return (
    <span className={`qt-rev${n ? ' up' : ''}`}>
      {'Rev '}
      {n}
    </span>
  );
}
export function crmQtFileName(q) {
  return 'Quotation_' + String(q.quotationNo || q.id).replace(/[^\w-]/g, '_') + '_Rev' + (+q.revision || 0);
}
export function crmQtItemsRowsHtml(items) {
  return (items || []).map((it, i) => (
    <tr key={i}>
      <td>{i + 1}</td>
      <td>{it.equipmentName || ''}</td>
      <td>{it.standardName || ''}</td>
      <td>{it.itemDescription || ''}</td>
      <td>{it.size || ''}</td>
      <td>{it.unit || ''}</td>
      <td className="num">{it.qty != null ? it.qty : ''}</td>
      <td className="num">{crmMoney(it.rate)}</td>
      <td className="num">{crmMoney(it.total)}</td>
    </tr>
  ));
}
export function crmQtWhen(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return isNaN(d)
    ? String(ts)
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) +
        ' ' +
        d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}
export async function crmQtnRevise(id) {
  const q = CRM_QT_VIEW_Q && CRM_QT_VIEW_Q.id === id ? CRM_QT_VIEW_Q : CRM_QUOTATIONS.find((x) => x.id === id);
  if (!q) return;
  if (q.status === 'Won') return toast('A Won quotation is locked and cannot be revised.', 'err');
  const cur = +q.revision || 0;
  if (
    !confirm(
      'Revise ' +
        (q.quotationNo || 'this quotation') +
        '?\n\n• Rev ' +
        cur +
        ' is kept in its history exactly as it is now (view / PDF any time).\n• The quotation becomes Rev ' +
        (cur + 1) +
        ', goes back to Draft, and opens for editing.',
    )
  )
    return;
  try {
    const r = await api('/api/crm/quotations/' + id + '/revise', { method: 'POST', body: '{}' });
    const row = CRM_QUOTATIONS.find((x) => x.id === id);
    if (row) {
      row.revision = r.revision;
      row.status = 'Draft';
    }
    toast((q.quotationNo || 'Quotation') + ' is now Rev ' + r.revision + ' — make the changes and save.', 'ok');
    crmOpenQuotationEditPage(id);
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function crmQtnUndoRevise(id, rev) {
  const q = CRM_QT_VIEW_Q && CRM_QT_VIEW_Q.id === id ? CRM_QT_VIEW_Q : CRM_QUOTATIONS.find((x) => x.id === id);
  if (!q) return;
  if (
    !confirm(
      'Undo the Revise of ' +
        (q.quotationNo || 'this quotation') +
        '?\n\n• It goes back to Rev ' +
        rev +
        ' exactly as it was (lines, totals, status).\n• Anything changed in Rev ' +
        (+q.revision || 0) +
        ' is discarded.',
    )
  )
    return;
  try {
    const r = await api('/api/crm/quotations/' + id + '/undo-revise', { method: 'POST', body: '{}' });
    Object.keys(CRM_QT_REV_SNAP).forEach((k) => {
      if (k.indexOf(id + ':') === 0) delete CRM_QT_REV_SNAP[k];
    });
    const row = CRM_QUOTATIONS.find((x) => x.id === id);
    if (row) {
      row.revision = r.revision;
      row.status = r.status;
    }
    toast((q.quotationNo || 'Quotation') + ' is back to Rev ' + r.revision + '.', 'ok');
    if (route === 'crm_quotation_view') renderCrmQuotationView();
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function crmQtLoadRevisions(q) {
  const el = document.getElementById('crmqt-revs');
  if (!el) return;
  let list = [];
  try {
    list = await api('/api/crm/quotations/' + q.id + '/revisions');
  } catch (e) {
    show(
      el,
      <div className="empty">
        {'Could not load the revisions: '}
        {e.message}
      </div>,
    );
    return;
  }
  const cur = (
    <tr className="qt-rev-cur">
      <td>
        {crmQtRevBadge(q.revision)} <span className="hint">current</span>
      </td>
      <td>{q.quotationDate || ''}</td>
      <td className="num">
        {crmMoney(q.grandTotal)} {q.currency || ''}
      </td>
      <td>
        <span className={`pill ${CRM_QT_STATUS_PILL(q.status)}`}>{q.status || ''}</span>
      </td>
      <td>
        <span className="hint">—</span>
      </td>
      <td className="no-print">
        <span className="hint">Shown above</span>
      </td>
    </tr>
  );
  const old = list.map((v, i) => (
    <tr key={i}>
      <td>{crmQtRevBadge(v.revision)}</td>
      <td>{v.quotationDate || ''}</td>
      <td className="num">
        {crmMoney(v.grandTotal)} {v.currency || ''}
      </td>
      <td>
        <span className={`pill ${CRM_QT_STATUS_PILL(v.status)}`}>{v.status || ''}</span>
      </td>
      <td>
        {v.revisedByName || '—'}
        <div className="hint">{crmQtWhen(v.revisedAt)}</div>
      </td>
      <td className="no-print" style={{ whiteSpace: 'nowrap' }}>
        <button className="btn ghost small" title="View" onClick={() => crmQtRevView(q.id, v.revision)}>
          👁 View
        </button>{' '}
        <button className="btn ghost small" onClick={() => crmQtRevPdf(q.id, v.revision)}>
          ⬇ PDF
        </button>{' '}
        <button className="btn ghost small" onClick={() => crmQtRevXlsx(q.id, v.revision)}>
          ⬇ Excel
        </button>
        {i === 0 && q.status !== 'Won' ? (
          <>
            {' '}
            <button
              className="btn ghost small"
              style={{ color: '#B54708', borderColor: '#FEDF89' }}
              title={`Revised by mistake? Go back to Rev ${v.revision} exactly as it was`}
              onClick={() => crmQtnUndoRevise(q.id, v.revision)}
            >
              ↶ Undo Revise
            </button>
          </>
        ) : null}
      </td>
    </tr>
  ));
  show(
    el,
    <>
      <table>
        <thead>
          <tr>
            <th>Revision</th>
            <th>Quotation date</th>
            <th className="num">Grand total</th>
            <th>Status at the time</th>
            <th>Revised by</th>
            <th className="no-print" />
          </tr>
        </thead>
        <tbody>
          {cur}
          {old}
        </tbody>
      </table>
      {list.length ? null : (
        <div className="hint" style={{ padding: '10px 4px 2px' }}>
          No earlier revisions yet.
          {q.status === 'Won' ? null : (
            <>
              {' Use '}
              <b>↻ Revise</b>
              {' to keep this version and start Rev '}
              {(+q.revision || 0) + 1}.
            </>
          )}
        </div>
      )}
    </>,
  );
}
export async function crmQtRevGet(id, rev) {
  const k = id + ':' + rev;
  if (!CRM_QT_REV_SNAP[k]) CRM_QT_REV_SNAP[k] = await api('/api/crm/quotations/' + id + '/revisions/' + rev);
  return CRM_QT_REV_SNAP[k];
}
export async function crmQtRevView(id, rev) {
  let el = document.getElementById('qtrevmodal');
  if (!el) {
    el = document.createElement('div');
    el.className = 'modal';
    el.id = 'qtrevmodal';
    show(el, <div className="box" style={{ maxWidth: '980px', width: '95%' }} />);
    el.addEventListener('mousedown', (e) => {
      if (e.target === el) closeModal('qtrevmodal');
    });
    document.body.appendChild(el);
  }
  const box = el.querySelector('.box');
  show(box, <div className="empty">Loading…</div>);
  openModal('qtrevmodal');
  try {
    const q = await crmQtRevGet(id, rev);
    show(
      box,
      <>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            paddingBottom: '12px',
            borderBottom: '1px solid var(--line)',
            marginBottom: '14px',
          }}
        >
          <div style={{ fontSize: '18px', fontWeight: '700' }}>{q.quotationNo || '—'}</div>
          {crmQtRevBadge(q.revision)}
          <span className={`pill ${CRM_QT_STATUS_PILL(q.status)}`}>{q.status || ''}</span>
          <span className="qt-rev-old">Earlier version — read only</span>
          <button className="btn ghost small" style={{ marginLeft: 'auto' }} onClick={() => closeModal('qtrevmodal')}>
            ✕
          </button>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '10px 20px',
            paddingBottom: '12px',
            borderBottom: '1px solid var(--line)',
            marginBottom: '12px',
          }}
        >
          {evField('Quotation Date', q.quotationDate)}
          {evField('Customer', q.customerName)}
          {evField('Service Type', q.serviceType)}
          {evField('Currency', q.currency)}
          {evField('Attention', q.attentionName)}
          {evField('Client Reference No.', q.clientReferenceNo)}
          {evField('Payment Terms', q.paymentTerms)}
          {evField('Revised by', q.revisedByName || '—')}
          <div style={{ gridColumn: '1/-1' }}>{evField('Subject', q.subject)}</div>
        </div>
        <div className="tblwrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Equipment</th>
                <th>Standard</th>
                <th>Item Description</th>
                <th>Size</th>
                <th>Unit</th>
                <th className="num">Qty</th>
                <th className="num">Rate</th>
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {q.items && q.items.length ? (
                crmQtItemsRowsHtml(q.items)
              ) : (
                <tr>
                  <td colSpan="9">
                    <span className="hint">No line items.</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div style={{ textAlign: 'right', marginTop: '12px', fontSize: '13px' }}>
          <div>
            <b>Total Cost:</b> {crmMoney(q.totalCost)} {q.currency}
          </div>
          <div>
            <b>
              {q.taxKey || 'SRB'} {q.srbPercent}%:
            </b>{' '}
            {crmMoney(q.srbAmount)}
          </div>
          <div style={{ fontSize: '15px', marginTop: '4px' }}>
            <b>GRAND TOTAL:</b> {crmMoney(q.grandTotal)} {q.currency}
          </div>
        </div>
        <div
          style={{
            display: 'flex',
            gap: '8px',
            justifyContent: 'flex-end',
            marginTop: '16px',
            paddingTop: '12px',
            borderTop: '1px solid var(--line)',
          }}
        >
          <button className="btn ghost" onClick={() => closeModal('qtrevmodal')}>
            Close
          </button>
          <button className="btn ghost" onClick={() => crmQtRevXlsx(id, rev)}>
            ⬇ Excel
          </button>
          <button className="btn" onClick={() => crmQtRevPdf(id, rev)}>
            {'⬇ Rev '}
            {rev}
            {' PDF'}
          </button>
        </div>
      </>,
    );
  } catch (e) {
    show(
      box,
      <div className="empty">
        {'Could not load Rev '}
        {rev}
        {': '}
        {e.message}
      </div>,
    );
  }
}
export async function crmQtRevPdf(id, rev) {
  try {
    await crmLoadLogoJpeg();
    const q = await crmQtRevGet(id, rev);
    const termsHtml = crmApplyPaymentTermsToHtml(q.termsHtml || (CRM_CFG && CRM_CFG.quotationTermsHtml) || '', q.paymentTerms);
    crmBuildQuotationPdf(q, termsHtml).out(crmQtFileName(q));
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function crmQtRevXlsx(id, rev) {
  try {
    const q = await crmQtRevGet(id, rev);
    dlXlsx(buildXlsxBlob(crmQuotationXlsx(q)), crmQtFileName(q) + '.xlsx');
  } catch (e) {
    toast(e.message, 'err');
  }
}
export function crmOpenQuotationView(id) {
  set_CRM_QT_VIEW_ID(id);
  set_route('crm_quotation_view');
  lsSet('ui_route', route);
  nav();
  render();
  window.scrollTo(0, 0);
}
export async function renderCrmQuotationView() {
  closeModal('qtrevmodal');
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-b">
        <div className="empty">Loading…</div>
      </div>
    </div>,
  );
  try {
    if (!CRM_EQUIPMENT.length) {
      try {
        await crmLoadCatalogRef();
      } catch (e) {}
    }
    const q = await api('/api/crm/quotations/' + CRM_QT_VIEW_ID);
    CRM_QT_VIEW_Q = q;
    const itemsBody = crmQtItemsRowsHtml(q.items);
    show(
      c,
      <>
        <div className="card">
          <div className="card-h">
            <button className="btn ghost small" onClick={() => go('crm_quotations')}>
              ‹ Quotations
            </button>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
              <button className="btn ghost" onClick={() => crmOpenQuotationEditPage(q.id)}>
                ✎ Edit
              </button>
              {q.status === 'Won' ? null : (
                <button
                  className="btn ghost"
                  title="Keep this version in the history and start the next Rev"
                  onClick={() => crmQtnRevise(q.id)}
                >
                  ↻ Revise
                </button>
              )}
              <button className="btn ghost" onClick={() => crmDownloadQuotationXlsx(q.id)}>
                ⬇ Excel
              </button>
              <button className="btn" onClick={() => crmDownloadQuotationPdf(q.id)}>
                ⬇ Quotation PDF
              </button>
            </span>
          </div>
          <div className="card-b">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                paddingBottom: '14px',
                borderBottom: '1px solid var(--line)',
                marginBottom: '14px',
              }}
            >
              <div style={{ fontSize: '18px', fontWeight: '700' }}>{q.quotationNo || '—'}</div>
              <span className={`pill ${CRM_QT_STATUS_PILL(q.status)}`}>{q.status || ''}</span>
              {crmQtRevBadge(q.revision)}
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px 20px',
                paddingBottom: '14px',
                borderBottom: '1px solid var(--line)',
                marginBottom: '14px',
              }}
            >
              {evField('Quotation Date', q.quotationDate)}
              {evField('Customer', q.customerName)}
              {evField('Service Type', q.serviceType)}
              {evField('Currency', q.currency)}
              {evField('Attention', q.attentionName)}
              {evField('Client Reference No.', q.clientReferenceNo)}
              {evField('Payment Terms', q.paymentTerms)}
              <div style={{ gridColumn: '1/-1' }}>{evField('Subject', q.subject)}</div>
            </div>
            {q.rfqId ? (
              <div style={{ margin: '-8px 0 14px' }}>
                <button className="btn ghost small" onClick={() => crmOpenRfqViewById(q.rfqId)}>
                  {'Open linked RFQ: '}
                  {q.rfqNo || ''}
                  {' ›'}
                </button>
              </div>
            ) : null}
            <div className="tblwrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Equipment</th>
                    <th>Standard</th>
                    <th>Item Description</th>
                    <th>Size</th>
                    <th>Unit</th>
                    <th className="num">Qty</th>
                    <th className="num">Rate</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {itemsBody.length ? (
                    itemsBody
                  ) : (
                    <tr>
                      <td colSpan="9">
                        <span className="hint">No line items.</span>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div style={{ textAlign: 'right', marginTop: '12px', fontSize: '13px' }}>
              <div>
                <b>Total Cost:</b> {crmMoney(q.totalCost)} {q.currency}
              </div>
              <div>
                <b>
                  {q.taxKey || 'SRB'} {q.srbPercent}%:
                </b>{' '}
                {crmMoney(q.srbAmount)}
              </div>
              <div style={{ fontSize: '15px', marginTop: '4px' }}>
                <b>GRAND TOTAL:</b> {crmMoney(q.grandTotal)} {q.currency}
              </div>
            </div>
          </div>
        </div>
        <div className="card" style={{ marginTop: '16px' }}>
          <div className="card-h">
            <h3>Revisions</h3>
            <span className="hint" style={{ marginLeft: '10px' }}>
              Every earlier version, kept exactly as it was
            </span>
          </div>
          <div className="card-b">
            <div id="crmqt-revs" className="tblwrap">
              <div className="empty">Loading…</div>
            </div>
          </div>
        </div>
      </>,
    );
    crmQtLoadRevisions(q);
  } catch (err) {
    show(
      c,
      <div className="card">
        <div className="card-b">
          <div className="empty">
            {'Failed to load: '}
            {err.message}
          </div>
        </div>
      </div>,
    );
  }
}
export async function crmOpenRfqViewById(rfqId) {
  set_CRM_RFQ_VIEW_ID(rfqId);
  set_route('crm_rfq_view');
  lsSet('ui_route', route);
  nav();
  render();
  window.scrollTo(0, 0);
}

/* ================= Procurement: RFQ Recycle Bin ================= */
export async function renderCrmRecycleBin() {
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h">
        <button className="btn ghost small" onClick={() => go('crm_rfqs')}>
          ‹ RFQs
        </button>
        <span style={{ marginLeft: '8px', fontWeight: '700' }}>Recycle Bin</span>
        <span className="hint" style={{ fontWeight: '400', marginLeft: '8px' }}>
          — deleted RFQs. Restore, or delete permanently.
        </span>
      </div>
      <div className="card-b">
        <div id="crm-rb-list" className="tblwrap">
          <div className="empty">Loading…</div>
        </div>
      </div>
    </div>,
  );
  try {
    const rows = await api('/api/crm/recycle-bin');
    const el = document.getElementById('crm-rb-list');
    show(
      el,
      rows.length ? (
        <table>
          <thead>
            <tr>
              <th>RFQ No.</th>
              <th>Quotation(s)</th>
              <th>Customer</th>
              <th>Subject</th>
              <th>Deleted</th>
              <th className="no-print" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>
                  <b>{r.rfqNo || '—'}</b>
                </td>
                <td>{r.quotations.map((q) => str(q.quotationNo || '—')).join(', ')}</td>
                <td>{r.customerName || ''}</td>
                <td>{r.subject || ''}</td>
                <td>
                  {String(r.deletedAt || '')
                    .slice(0, 16)
                    .replace('T', ' ')}
                </td>
                <td className="no-print">
                  <button className="btn ghost small" onClick={() => crmRbRestore(r.rfqId)}>
                    Restore
                  </button>{' '}
                  <button
                    className="btn ghost small"
                    style={{ color: '#b42318' }}
                    onClick={() => crmRbPurge(r.rfqId, str(r.rfqNo || ''))}
                  >
                    Delete permanently
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="empty">Recycle Bin is empty.</div>
      ),
    );
  } catch (e) {
    const el = document.getElementById('crm-rb-list');
    if (el)
      show(
        el,
        <div className="empty">
          {'Failed to load: '}
          {e.message}
        </div>,
      );
  }
}
export async function crmRbRestore(rfqId) {
  try {
    await api('/api/crm/recycle-bin/restore', { method: 'POST', body: JSON.stringify({ rfqId }) });
    toast('Restored.', 'ok');
    renderCrmRecycleBin();
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function crmRbPurge(rfqId, label) {
  const typed = prompt(
    'Permanently delete ' + label + ' and its Quotation(s)? This CANNOT be undone.\n\nType DELETE to confirm:',
  );
  if (typed !== 'DELETE') {
    if (typed !== null) toast('Confirmation did not match.', 'info');
    return;
  }
  try {
    await api('/api/crm/recycle-bin/' + rfqId, { method: 'DELETE' });
    toast('Permanently deleted.', 'ok');
    renderCrmRecycleBin();
  } catch (e) {
    toast(e.message, 'err');
  }
}

/* ================= CRM: Quotations Recycle Bin (separate from RFQ's) ================= */
export async function renderCrmQuotationRecycleBin() {
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h">
        <button className="btn ghost small" onClick={() => go('crm_quotations')}>
          ‹ Quotations
        </button>
        <span style={{ marginLeft: '8px', fontWeight: '700' }}>Recycle Bin</span>
        <span className="hint" style={{ fontWeight: '400', marginLeft: '8px' }}>
          — deleted Quotations. Restore, or delete permanently.
        </span>
      </div>
      <div className="card-b">
        <div id="crm-qrb-list" className="tblwrap">
          <div className="empty">Loading…</div>
        </div>
      </div>
    </div>,
  );
  try {
    const rows = await api('/api/crm/quotations-recycle-bin');
    const el = document.getElementById('crm-qrb-list');
    show(
      el,
      rows.length ? (
        <table>
          <thead>
            <tr>
              <th>Quotation No.</th>
              <th>Customer</th>
              <th>Subject</th>
              <th>Status</th>
              <th>Deleted</th>
              <th className="no-print" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>
                  <b>{r.quotationNo || '—'}</b>
                </td>
                <td>{r.customerName || ''}</td>
                <td>{r.subject || ''}</td>
                <td>{r.status || ''}</td>
                <td>
                  {String(r.deletedAt || '')
                    .slice(0, 16)
                    .replace('T', ' ')}
                </td>
                <td className="no-print">
                  <button className="btn ghost small" onClick={() => crmQrbRestore(r.id)}>
                    Restore
                  </button>{' '}
                  <button
                    className="btn ghost small"
                    style={{ color: '#b42318' }}
                    onClick={() => crmQrbPurge(r.id, str(r.quotationNo || ''))}
                  >
                    Delete permanently
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="empty">Recycle Bin is empty.</div>
      ),
    );
  } catch (e) {
    const el = document.getElementById('crm-qrb-list');
    if (el)
      show(
        el,
        <div className="empty">
          {'Failed to load: '}
          {e.message}
        </div>,
      );
  }
}
export async function crmQrbRestore(id) {
  try {
    await api('/api/crm/quotations-recycle-bin/restore', { method: 'POST', body: JSON.stringify({ id }) });
    toast('Restored.', 'ok');
    renderCrmQuotationRecycleBin();
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function crmQrbPurge(id, label) {
  const typed = prompt('Permanently delete Quotation ' + label + '? This CANNOT be undone.\n\nType DELETE to confirm:');
  if (typed !== 'DELETE') {
    if (typed !== null) toast('Confirmation did not match.', 'info');
    return;
  }
  try {
    await api('/api/crm/quotations-recycle-bin/' + id, { method: 'DELETE' });
    toast('Permanently deleted.', 'ok');
    renderCrmQuotationRecycleBin();
  } catch (e) {
    toast(e.message, 'err');
  }
}
