import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { crmOpenQuotationView } from './quotationRevisions.jsx';
import { closeModal, esc, lsSet, openModal, toast, today } from '../core/storage.jsx';
import { go, nav, route, set_route } from '../core/navigation.js';
import { api } from '../core/auth.js';
import { showErrEl } from '../hr/payroll.jsx';
import { evField } from '../hr/employeeView.jsx';
import { CRM_CUSTOMERS, crmLoadCustomers } from './customers.js';
import { render } from '../core/router.jsx';

/* ---------- CRM: RFQs ---------- */
export let CRM_RFQS = [],
  CRM_RFQ_EDIT = null,
  CRM_RFQ_ITEMS = [];
export async function renderCrmRfqs() {
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h">
        RFQs
        <span className="hint" style={{ fontWeight: '400' }}>
          {' — Procurement'}
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
          <input
            id="crmrfq-search"
            placeholder="Search RFQ no., customer or subject"
            onInput={() => crmFilterRfqs()}
            style={{ padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px', minWidth: '220px' }}
          />
        </span>
      </div>
      <div className="card-b">
        <div id="crmrfq-list" className="tblwrap">
          <div className="empty">Loading…</div>
        </div>
      </div>
    </div>,
  );
  try {
    await crmLoadCustomers();
    CRM_RFQS = await api('/api/crm/rfqs');
    crmFilterRfqs();
  } catch (e) {
    const el = document.getElementById('crmrfq-list');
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
export function crmFilterRfqs() {
  const qEl = document.getElementById('crmrfq-search');
  const q = qEl ? qEl.value.trim().toLowerCase() : '';
  const rows = CRM_RFQS.filter(
    (r) =>
      !q ||
      (r.rfqNo || '').toLowerCase().includes(q) ||
      (r.customerName || '').toLowerCase().includes(q) ||
      (r.subject || '').toLowerCase().includes(q),
  );
  const statusPill = (s) => (s === 'Open' ? 'b' : s === 'Quoted' ? 'g' : s === 'Declined' ? 'r' : '');
  const body = (
    <table>
      <thead>
        <tr>
          <th>Serial No.</th>
          <th>RFQ-Quotation Date</th>
          <th>Source</th>
          <th>Customer</th>
          <th>Subject</th>
          <th>Remarks</th>
          <th>Items</th>
          <th>Attach.</th>
          <th>Status</th>
          <th>Entered By</th>
          <th className="no-print" />
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} style={{ cursor: 'pointer' }} onClick={() => crmOpenRfqForm(r.id)}>
            <td>
              <b>{r.rfqNo || '—'}</b>
            </td>
            <td>{r.receivedDate || ''}</td>
            <td>
              <b>{r.source || ''}</b>
            </td>
            <td>
              <b>{r.customerName || ''}</b>
            </td>
            <td>{r.subject || ''}</td>
            <td>{r.notes || ''}</td>
            <td>{r.items ? r.items.length : 0}</td>
            <td>{r.attachments && r.attachments.length ? '📎 ' + r.attachments.length : null}</td>
            <td>
              <span className={`pill ${statusPill(r.status)}`}>{r.status || ''}</span>
            </td>
            <td>{r.enteredByName || ''}</td>
            <td className="no-print">
              <button
                className="btn ghost small"
                onClick={(event) => {
                  event.stopPropagation();
                  crmOpenRfqView(r.id);
                }}
              >
                View
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const el = document.getElementById('crmrfq-list');
  if (el) show(el, rows.length ? body : <div className="empty">No RFQs yet.</div>);
}
export function crmOpenRfqForm(id) {
  CRM_RFQ_EDIT = id ? CRM_RFQS.find((r) => r.id === id) : null;
  const r = CRM_RFQ_EDIT || {};
  CRM_RFQ_ITEMS =
    r.items && r.items.length
      ? r.items.map((it) => ({ itemDesc: it.itemDesc, qty: it.qty, unit: it.unit, spec: it.spec, scope: it.scope }))
      : [{ itemDesc: '', qty: '', unit: '', spec: '', scope: 'Scope' }];
  document.getElementById('crmrfq-modal-title').textContent = CRM_RFQ_EDIT ? 'Edit RFQ ' + (r.rfqNo || '') : 'New RFQ';
  document.getElementById('rf-received').value = r.receivedDate || today();
  document.getElementById('rf-source').value = r.source || 'Email';
  show(
    document.getElementById('rf-customer'),
    <>
      <option value="">— choose —</option>
      {CRM_CUSTOMERS.map((c, i) => (
        <option key={i} value={c.id} selected={r.customerId === c.id}>
          {c.name}
          {' ('}
          {c.code})
        </option>
      ))}
    </>,
  );
  document.getElementById('rf-subject').value = r.subject || '';
  document.getElementById('rf-notes').value = r.notes || '';
  const statusWrap = document.getElementById('rf-status-wrap');
  statusWrap.style.display = CRM_RFQ_EDIT ? '' : 'none';
  if (CRM_RFQ_EDIT) document.getElementById('rf-status').value = r.status || 'Open';
  document.getElementById('rf-delete-btn').style.display = CRM_RFQ_EDIT ? '' : 'none';
  crmRenderRfqItems();
  CRM_RFQ_PENDING_ATTACHMENTS = [];
  CRM_RFQ_ATTACHMENTS = CRM_RFQ_EDIT && CRM_RFQ_EDIT.attachments ? CRM_RFQ_EDIT.attachments : [];
  crmRenderAttachments();
  document.getElementById('crmrfq-err').style.display = 'none';
  openModal('crmrfqmodal');
}
export function crmRenderRfqItems() {
  const wrap = document.getElementById('rf-items');
  show(
    wrap,
    <>
      <table style={{ width: '100%' }}>
        <thead>
          <tr>
            <th>Item / Description</th>
            <th style={{ width: '70px' }}>Qty</th>
            <th style={{ width: '80px' }}>Unit</th>
            <th>Spec / Remarks</th>
            <th style={{ width: '110px' }}>Scope</th>
            <th style={{ width: '30px' }} />
          </tr>
        </thead>
        <tbody>
          {CRM_RFQ_ITEMS.map((it, i) => (
            <tr key={i}>
              <td>
                <input
                  defaultValue={str(it.itemDesc)}
                  onInput={(event) => (CRM_RFQ_ITEMS[i].itemDesc = event.currentTarget.value)}
                  style={{ width: '100%' }}
                />
              </td>
              <td>
                <input
                  defaultValue={str(it.qty)}
                  onInput={(event) => (CRM_RFQ_ITEMS[i].qty = event.currentTarget.value)}
                  style={{ width: '100%' }}
                />
              </td>
              <td>
                <input
                  defaultValue={str(it.unit)}
                  onInput={(event) => (CRM_RFQ_ITEMS[i].unit = event.currentTarget.value)}
                  style={{ width: '100%' }}
                />
              </td>
              <td>
                <input
                  defaultValue={str(it.spec)}
                  onInput={(event) => (CRM_RFQ_ITEMS[i].spec = event.currentTarget.value)}
                  style={{ width: '100%' }}
                />
              </td>
              <td>
                <select onInput={(event) => (CRM_RFQ_ITEMS[i].scope = event.currentTarget.value)} style={{ width: '100%' }}>
                  <option selected={it.scope !== 'Out of Scope'}>Scope</option>
                  <option selected={it.scope === 'Out of Scope'}>Out of Scope</option>
                </select>
              </td>
              <td>
                <button type="button" className="btn ghost small" onClick={() => crmRemoveRfqItem(i)}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="btn ghost small" style={{ marginTop: '6px' }} onClick={() => crmAddRfqItem()}>
        + Add line
      </button>
    </>,
  );
}
export function crmAddRfqItem() {
  CRM_RFQ_ITEMS.push({ itemDesc: '', qty: '', unit: '', spec: '', scope: 'Scope' });
  crmRenderRfqItems();
}
export function crmRemoveRfqItem(i) {
  CRM_RFQ_ITEMS.splice(i, 1);
  if (!CRM_RFQ_ITEMS.length) CRM_RFQ_ITEMS.push({ itemDesc: '', qty: '', unit: '', spec: '', scope: 'Scope' });
  crmRenderRfqItems();
}

/* ---- RFQ attachments: staged (unsaved, new RFQ) vs already-uploaded (existing RFQ) ---- */
export let CRM_RFQ_PENDING_ATTACHMENTS = []; // raw File objects — sent as multipart/form-data with the create POST (never base64/JSON — see backend/routes/crm.js's note on why)
export let CRM_RFQ_ATTACHMENTS = []; // {id,fileName,mimeType,fileSize,uploadedAt} — already on the server (edit mode)
export const CRM_MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
export function crmFmtBytes(n) {
  n = +n || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}
export function crmRenderAttachments() {
  const wrap = document.getElementById('rf-attachments');
  const existing = CRM_RFQ_ATTACHMENTS.map((a, i) => (
    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0' }}>
      <span>
        {'📎 '}
        {a.fileName} <span className="hint">({crmFmtBytes(a.fileSize)})</span>
      </span>
      <button type="button" className="btn ghost small" onClick={() => crmViewAttachment(CRM_RFQ_EDIT.id, a.id)}>
        View
      </button>
      <button
        type="button"
        className="btn ghost small"
        onClick={() => crmDownloadAttachment(CRM_RFQ_EDIT.id, a.id, str(a.fileName))}
      >
        Download
      </button>
      <button type="button" className="btn ghost small" style={{ color: '#b42318' }} onClick={() => crmDeleteAttachment(a.id)}>
        Remove
      </button>
    </div>
  ));
  const pending = CRM_RFQ_PENDING_ATTACHMENTS.map((f, i) => (
    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0' }}>
      <span>
        {'📎 '}
        {f.name}{' '}
        <span className="hint">
          ({crmFmtBytes(f.size)}
          {' — not yet saved)'}
        </span>
      </span>
      <button
        type="button"
        className="btn ghost small"
        style={{ color: '#b42318' }}
        onClick={() => crmRemovePendingAttachment(i)}
      >
        Remove
      </button>
    </div>
  ));
  show(
    wrap,
    existing.length || pending.length ? (
      <>
        {existing}
        {pending}
      </>
    ) : (
      <div className="hint">No attachments yet.</div>
    ),
  );
}
export async function crmAttachFilePicked(ev) {
  const files = [...(ev.target.files || [])];
  ev.target.value = '';
  for (const f of files) {
    if (f.size > CRM_MAX_ATTACHMENT_BYTES) {
      toast('"' + f.name + '" is too large (max 15MB per file).', 'err');
      continue;
    }
    if (CRM_RFQ_EDIT) {
      const fd = new FormData();
      fd.append('files', f, f.name);
      try {
        CRM_RFQ_ATTACHMENTS = await api('/api/crm/rfqs/' + CRM_RFQ_EDIT.id + '/attachments', { method: 'POST', body: fd });
        crmRenderAttachments();
        toast('Attachment uploaded.', 'ok');
      } catch (e) {
        toast(e.message, 'err');
      }
    } else {
      CRM_RFQ_PENDING_ATTACHMENTS.push(f);
      crmRenderAttachments();
    }
  }
}
export function crmRemovePendingAttachment(i) {
  CRM_RFQ_PENDING_ATTACHMENTS.splice(i, 1);
  crmRenderAttachments();
}
export async function crmDeleteAttachment(attId) {
  if (!CRM_RFQ_EDIT) return;
  if (!confirm('Remove this attachment?')) return;
  try {
    await api('/api/crm/rfqs/' + CRM_RFQ_EDIT.id + '/attachments/' + attId, { method: 'DELETE' });
    CRM_RFQ_ATTACHMENTS = CRM_RFQ_ATTACHMENTS.filter((a) => a.id !== attId);
    crmRenderAttachments();
    toast('Attachment removed.', 'ok');
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function crmDownloadAttachment(rfqId, attId, fileName) {
  try {
    const token = localStorage.getItem('erp_jwt');
    const res = await fetch('/api/crm/rfqs/' + rfqId + '/attachments/' + attId + '/download', {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
    if (!res.ok) throw new Error('Download failed.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch (e) {
    toast(e.message, 'err');
  }
}
// Opens the file in a new tab for inline viewing (PDF/image render in the
// browser) instead of forcing a save — the ?inline=1 flag flips the
// server's Content-Disposition from attachment to inline.
export async function crmViewAttachment(rfqId, attId) {
  try {
    const token = localStorage.getItem('erp_jwt');
    const res = await fetch('/api/crm/rfqs/' + rfqId + '/attachments/' + attId + '/download?inline=1', {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
    if (!res.ok) throw new Error('Could not open this attachment.');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function crmSaveRfq() {
  const err = document.getElementById('crmrfq-err');
  err.style.display = 'none';
  const customerId = +document.getElementById('rf-customer').value;
  const receivedDate = document.getElementById('rf-received').value;
  if (!customerId) return showErrEl(err, 'Please select a customer.');
  if (!receivedDate) return showErrEl(err, 'RFQ-Quotation Date is required.');
  const items = CRM_RFQ_ITEMS.filter((it) => it.itemDesc && it.itemDesc.trim());
  const subject = document.getElementById('rf-subject').value.trim();
  const source = document.getElementById('rf-source').value;
  const notes = document.getElementById('rf-notes').value.trim();
  try {
    if (CRM_RFQ_EDIT) {
      const body = {
        customerId,
        receivedDate,
        source,
        subject,
        notes,
        items,
        status: document.getElementById('rf-status').value,
      };
      await api('/api/crm/rfqs/' + CRM_RFQ_EDIT.id, { method: 'PUT', body: JSON.stringify(body) });
    } else {
      // multipart/form-data — text fields plus raw files, not JSON+base64
      // (see backend/routes/crm.js's note on why: a base64 blob embedded in
      // a JSON body is a pattern some hosts' firewalls flag/block outright).
      const fd = new FormData();
      fd.append('customerId', customerId);
      fd.append('receivedDate', receivedDate);
      fd.append('source', source);
      fd.append('subject', subject);
      fd.append('notes', notes);
      fd.append('items', JSON.stringify(items));
      CRM_RFQ_PENDING_ATTACHMENTS.forEach((f) => fd.append('attachments', f, f.name));
      await api('/api/crm/rfqs', { method: 'POST', body: fd });
    }
    CRM_RFQ_PENDING_ATTACHMENTS = [];
    closeModal('crmrfqmodal');
    toast('RFQ saved.', 'ok');
    await renderCrmRfqs();
  } catch (e) {
    showErrEl(err, e.message);
  }
}
export async function crmDeleteRfq() {
  if (!CRM_RFQ_EDIT) return;
  const qn =
    CRM_RFQ_EDIT.quotations && CRM_RFQ_EDIT.quotations.length
      ? CRM_RFQ_EDIT.quotations.map((x) => x.quotationNo).join(', ')
      : null;
  if (
    !confirm(
      'Delete RFQ ' +
        (CRM_RFQ_EDIT.rfqNo || '') +
        '?' +
        (qn
          ? '\n\nIts linked Quotation(s) ' + qn + ' will ALSO be moved to the Recycle Bin.'
          : '\n\nIt will be moved to the Recycle Bin.') +
        ' You can restore from there.',
    )
  )
    return;
  try {
    await api('/api/crm/rfqs/' + CRM_RFQ_EDIT.id, { method: 'DELETE' });
    closeModal('crmrfqmodal');
    toast('Moved to Recycle Bin.', 'ok');
    await renderCrmRfqs();
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function crmRfqRecycle(rfqId, rfqNo) {
  let qn = null;
  try {
    const r = await api('/api/crm/rfqs/' + rfqId);
    qn = r.quotations && r.quotations.length ? r.quotations.map((x) => x.quotationNo).join(', ') : null;
  } catch (e) {}
  if (
    !confirm(
      'Delete RFQ ' +
        (rfqNo || '') +
        '?' +
        (qn
          ? '\n\nIts linked Quotation(s) ' + qn + ' will ALSO be moved to the Recycle Bin.'
          : '\n\nIt will be moved to the Recycle Bin.') +
        ' You can restore from there.',
    )
  )
    return;
  try {
    await api('/api/crm/rfqs/' + rfqId, { method: 'DELETE' });
    toast('Moved to Recycle Bin.', 'ok');
    go('crm_rfqs');
  } catch (e) {
    toast(e.message, 'err');
  }
}

/* ---------- RFQ detail (read-only "View") — separate page, matches Employee View ---------- */
export let CRM_RFQ_VIEW_ID = null;
export function crmOpenRfqView(id) {
  CRM_RFQ_VIEW_ID = id;
  set_route('crm_rfq_view');
  lsSet('ui_route', route);
  nav();
  render();
  window.scrollTo(0, 0);
}
export async function renderCrmRfqView() {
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
    if (!CRM_RFQS || !CRM_RFQS.length) CRM_RFQS = await api('/api/crm/rfqs');
    let r = CRM_RFQS.find((x) => String(x.id) === String(CRM_RFQ_VIEW_ID));
    if (!r) {
      r = await api('/api/crm/rfqs/' + CRM_RFQ_VIEW_ID);
    }
    if (!r) {
      show(
        c,
        <div className="card">
          <div className="card-b">
            <div className="empty">RFQ not found.</div>
          </div>
        </div>,
      );
      return;
    }
    const statusPill = (s) => (s === 'Open' ? 'b' : s === 'Quoted' ? 'g' : s === 'Declined' ? 'r' : '');
    const itemsBody = (r.items || []).map((it, i) => (
      <tr key={i}>
        <td>{it.itemDesc}</td>
        <td>{it.qty || ''}</td>
        <td>{it.unit || ''}</td>
        <td>{it.spec || ''}</td>
        <td>{it.scope || 'Scope'}</td>
      </tr>
    ));
    const attBody = (r.attachments || []).map((a, i) => (
      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0' }}>
        <span>
          {'📎 '}
          {a.fileName} <span className="hint">({crmFmtBytes(a.fileSize)})</span>
        </span>
        <button className="btn ghost small" onClick={() => crmViewAttachment(r.id, a.id)}>
          View
        </button>
        <button className="btn ghost small" onClick={() => crmDownloadAttachment(r.id, a.id, str(a.fileName))}>
          Download
        </button>
      </div>
    ));

    show(
      c,
      <div className="card">
        <div className="card-h">
          <button className="btn ghost small" onClick={() => go('crm_rfqs')}>
            ‹ RFQs
          </button>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
            <button className="btn ghost" onClick={() => crmOpenRfqForm(r.id)}>
              ✎ Edit
            </button>
            <button className="btn ghost" style={{ color: '#b42318' }} onClick={() => crmRfqRecycle(r.id, str(r.rfqNo || ''))}>
              🗑 Delete
            </button>
          </span>
        </div>
        <div className="card-b">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              paddingBottom: '16px',
              borderBottom: '1px solid var(--line)',
              marginBottom: '16px',
            }}
          >
            <div style={{ fontSize: '18px', fontWeight: '700' }}>{r.rfqNo || '—'}</div>
            <span className={`pill ${statusPill(r.status)}`}>{r.status || ''}</span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '14px 20px',
              paddingBottom: '16px',
              borderBottom: '1px solid var(--line)',
              marginBottom: '16px',
            }}
          >
            {evField('RFQ-Quotation Date', r.receivedDate)}
            {evField('Source', r.source)}
            {evField('Customer', r.customerName + (r.customerCode ? ' (' + r.customerCode + ')' : ''))}
            {evField('Subject / Scope', r.subject)}
            {evField('Entered By', r.enteredByName)}
            {evField('Remarks', r.notes)}
          </div>
          <div style={{ fontWeight: '700', marginBottom: '8px' }}>Items</div>
          <div className="tblwrap" style={{ marginBottom: '16px' }}>
            {itemsBody.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Item / Description</th>
                    <th>Qty</th>
                    <th>Unit</th>
                    <th>Spec / Remarks</th>
                    <th>Scope</th>
                  </tr>
                </thead>
                <tbody>{itemsBody}</tbody>
              </table>
            ) : (
              <div className="empty">No items.</div>
            )}
          </div>
          <div style={{ fontWeight: '700', marginBottom: '8px' }}>Attachments</div>
          <div style={{ marginBottom: '16px' }}>{attBody.length ? attBody : <div className="empty">No attachments.</div>}</div>
          <div style={{ fontWeight: '700', marginBottom: '8px' }}>Linked Quotation(s)</div>
          <div>
            {r.quotations && r.quotations.length ? (
              r.quotations.map((qq, i) => (
                <button
                  key={i}
                  className="btn ghost small"
                  style={{ margin: '0 6px 6px 0' }}
                  onClick={() => crmOpenQuotationView(qq.id)}
                >
                  {qq.quotationNo || '—'}
                  {' (Rev '}
                  {qq.revision}
                  {', '}
                  {qq.status}) ›
                </button>
              ))
            ) : (
              <div className="empty">No quotation linked to this RFQ yet.</div>
            )}
          </div>
        </div>
      </div>,
    );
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

/* Other files change these through here: an import is read-only. */
export function set_CRM_RFQ_VIEW_ID(v) {
  return (CRM_RFQ_VIEW_ID = v);
}
