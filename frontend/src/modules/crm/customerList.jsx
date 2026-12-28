import { show } from '../../ui/show.jsx';
import { startDisabled } from '../../ui/dom.js';
import { crmOpenCustomerForm, crmOpenCustomerImport } from './customerImport.jsx';
import { esc, toast } from '../core/storage.jsx';
import { api } from '../core/auth.js';
import { CRM_CUSTOMERS, CRM_CUST_SELECTED, CRM_CUST_TYPE_LABEL, crmLoadCustomers, set_CRM_CUST_SELECTED } from './customers.js';
import { CRM_CUST_TYPE_PILL } from '../compliance/documentChange.jsx';

export async function renderCrmCustomers() {
  set_CRM_CUST_SELECTED(new Set());
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h">
        {'Customers & Vendors'}
        <span className="hint" style={{ fontWeight: '400' }}>
          {' — CRM master list'}
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
          <input
            id="crmcust-search"
            placeholder="Search code or name"
            onInput={() => crmFilterCustomers()}
            style={{ padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px' }}
          />
          <select
            id="crmcust-typefilter"
            onChange={() => crmFilterCustomers()}
            style={{ padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px' }}
          >
            <option value="">All types</option>
            <option value="Customer">Customers only</option>
            <option value="Vendor">Vendors only</option>
            <option value="Both">Both only</option>
          </select>
          <button className="btn ghost" onClick={() => crmOpenCustomerImport()}>
            ⇪ Import Customers
          </button>
          <button className="btn" onClick={() => crmOpenCustomerForm(null)}>
            + Add Customer / Vendor
          </button>
        </span>
      </div>
      <div className="card-b">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
          <button
            className="btn ghost small"
            id="crmcust-delsel-btn"
            onClick={() => crmDeleteSelectedCustomers()}
            ref={startDisabled}
          >
            🗑 Delete Selected (0)
          </button>
          <button
            className="btn ghost small"
            style={{ color: '#b42318', borderColor: '#f3b6ac' }}
            onClick={() => crmDeleteAllCustomers()}
          >
            🗑 Delete All
          </button>
        </div>
        <div id="crmcust-list" className="tblwrap">
          <div className="empty">Loading…</div>
        </div>
      </div>
    </div>,
  );
  try {
    await crmLoadCustomers();
    crmFilterCustomers();
  } catch (e) {
    const el = document.getElementById('crmcust-list');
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
export function crmCustFilteredRows() {
  const qEl = document.getElementById('crmcust-search');
  const q = qEl ? qEl.value.trim().toLowerCase() : '';
  const tEl = document.getElementById('crmcust-typefilter');
  const t = tEl ? tEl.value : '';
  return CRM_CUSTOMERS.filter(
    (c) =>
      (!q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)) &&
      (!t || (c.customerType || 'Customer') === t),
  );
}
export function crmFilterCustomers() {
  const rows = crmCustFilteredRows();
  const allChecked = rows.length > 0 && rows.every((c) => CRM_CUST_SELECTED.has(c.id));
  const body = (
    <table>
      <thead>
        <tr>
          <th style={{ width: '28px' }}>
            <input
              type="checkbox"
              defaultChecked={!!allChecked}
              onClick={(event) => crmToggleSelectAllCustomers(event.currentTarget.checked)}
            />
          </th>
          <th>Code</th>
          <th>Business Partner Name</th>
          <th>Type</th>
          <th>Mobile</th>
          <th>Email</th>
          <th>City</th>
          <th>Country</th>
          <th>Status</th>
          <th className="no-print" />
        </tr>
      </thead>
      <tbody>
        {rows.map((c, i) => (
          <tr key={i} style={{ cursor: 'pointer' }} onClick={() => crmOpenCustomerForm(c.id)}>
            <td onClick={(event) => event.stopPropagation()}>
              <input
                type="checkbox"
                defaultChecked={!!CRM_CUST_SELECTED.has(c.id)}
                onChange={(event) => crmToggleSelectCustomer(c.id, event.currentTarget.checked)}
              />
            </td>
            <td>
              <b>{c.code}</b>
            </td>
            <td>{c.name}</td>
            <td>
              <span className={`pill ${CRM_CUST_TYPE_PILL[c.customerType] || 'b'}`}>
                {CRM_CUST_TYPE_LABEL[c.customerType] || 'Customer'}
              </span>
            </td>
            <td>{c.phone || ''}</td>
            <td>{c.email || ''}</td>
            <td>{c.city || ''}</td>
            <td>{c.country || ''}</td>
            <td>
              <span className={`pill ${c.status === 'Active' ? 'g' : 'r'}`}>{c.status || ''}</span>
            </td>
            <td className="no-print">
              <button
                className="btn ghost small"
                onClick={(event) => {
                  event.stopPropagation();
                  crmOpenCustomerForm(c.id);
                }}
              >
                Edit
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const el = document.getElementById('crmcust-list');
  if (el) show(el, rows.length ? body : <div className="empty">No matching records.</div>);
  crmUpdateCustSelBar();
}
export function crmToggleSelectCustomer(id, checked) {
  if (checked) CRM_CUST_SELECTED.add(id);
  else CRM_CUST_SELECTED.delete(id);
  crmUpdateCustSelBar();
}
export function crmToggleSelectAllCustomers(checked) {
  const rows = crmCustFilteredRows();
  rows.forEach((c) => {
    if (checked) CRM_CUST_SELECTED.add(c.id);
    else CRM_CUST_SELECTED.delete(c.id);
  });
  crmFilterCustomers();
}
export function crmUpdateCustSelBar() {
  const btn = document.getElementById('crmcust-delsel-btn');
  if (!btn) return;
  btn.textContent = '🗑 Delete Selected (' + CRM_CUST_SELECTED.size + ')';
  btn.disabled = CRM_CUST_SELECTED.size === 0;
}
// Deletion here always needs a typed "DELETE"/"DELETE ALL" confirmation —
// customer records carry bank details/tax numbers, so a plain OK/Cancel
// confirm() isn't enough of a speed-bump for this screen.
export async function crmDeleteSelectedCustomers() {
  const n = CRM_CUST_SELECTED.size;
  if (!n) return;
  const typed = prompt('Delete ' + n + ' selected customer(s)? This cannot be undone.\n\nType DELETE to confirm:');
  if (typed !== 'DELETE') {
    if (typed !== null) toast('Confirmation text did not match — nothing deleted.', 'info');
    return;
  }
  try {
    const res = await api('/api/crm/customers', { method: 'DELETE', body: JSON.stringify({ ids: [...CRM_CUST_SELECTED] }) });
    let msg = res.deleted + ' customer(s) deleted.';
    if (res.skipped && res.skipped.length) {
      msg += ' ' + res.skipped.length + ' skipped (has RFQs on file).';
      console.warn('Bulk delete skipped:', res.skipped);
    }
    toast(msg, res.skipped && res.skipped.length ? 'info' : 'ok');
    set_CRM_CUST_SELECTED(new Set());
    await renderCrmCustomers();
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function crmDeleteAllCustomers() {
  const n = CRM_CUSTOMERS.length;
  if (!n) {
    toast('No customers to delete.', 'info');
    return;
  }
  const typed = prompt('This deletes ALL ' + n + ' customer(s). This cannot be undone.\n\nType DELETE ALL to confirm:');
  if (typed !== 'DELETE ALL') {
    if (typed !== null) toast('Confirmation text did not match — nothing deleted.', 'info');
    return;
  }
  try {
    const res = await api('/api/crm/customers', { method: 'DELETE', body: JSON.stringify({ all: true }) });
    let msg = res.deleted + ' customer(s) deleted.';
    if (res.skipped && res.skipped.length) {
      msg += ' ' + res.skipped.length + ' skipped (has RFQs on file).';
      console.warn('Bulk delete skipped:', res.skipped);
    }
    toast(msg, res.skipped && res.skipped.length ? 'info' : 'ok');
    set_CRM_CUST_SELECTED(new Set());
    await renderCrmCustomers();
  } catch (e) {
    toast(e.message, 'err');
  }
}
