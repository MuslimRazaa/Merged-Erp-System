import { Fragment } from 'react';
import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { append } from '../../ui/show.jsx';
import { esc, toast } from '../core/storage.jsx';
import { SESSION, api } from '../core/auth.js';
import { render } from '../core/router.jsx';

// Reference tables for the bank-file exports used elsewhere (Payroll /
// Slips → a saved run → "HBL→IBFT"): the 1-Link bank codes HBL's upload
// format expects, and HBL's Purpose-of-Payment codes. Static reference
// data, not pulled from the server — these only change if HBL reissues the
// lists, at which point HBL_BANK_CODES/HBL_PURPOSE_CODES above get edited
// directly. (The two source PDFs themselves aren't hosted here — only
// their contents, transcribed into these two tables.)
/* ================================================================
   Accounting > Taxes — sales-tax-on-services keys and rates (KPK, SRB,
   ICT, BRA, PRA ...), kept server-side in erp_tax_rates (routes/
   accounting.js). CRM Quotations take their tax key + % from this list.
   ================================================================ */
export let ACCT_TAXES = [];
export async function acctLoadTaxes() {
  ACCT_TAXES = await api('/api/accounting/taxes');
  return ACCT_TAXES;
}
export function acctTaxCanEdit() {
  return !!SESSION && SESSION.role !== 'Viewer';
}
export async function renderGlTaxes() {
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
    await acctLoadTaxes();
  } catch (e) {
    show(
      c,
      <div className="card">
        <div className="card-b">
          <div className="empty">
            {'Failed to load taxes: '}
            {e.message}
          </div>
        </div>
      </div>,
    );
    return;
  }
  const ed = acctTaxCanEdit();
  show(
    c,
    <div className="card">
      <div className="card-h">
        Taxes
        <span className="sp" />
        {ed ? (
          <button className="btn" onClick={() => glTaxAddRow()}>
            + Add tax
          </button>
        ) : null}
      </div>
      <div className="card-b tblwrap">
        <table>
          <thead>
            <tr>
              <th style={{ width: '120px' }}>Key</th>
              <th>Description</th>
              <th className="num" style={{ width: '140px' }}>
                Rate %
              </th>
              {ed ? <th style={{ width: '150px' }} /> : null}
            </tr>
          </thead>
          <tbody id="gltax-body">
            {ACCT_TAXES.length ? (
              ACCT_TAXES.map((t, i) => <Fragment key={i}>{glTaxRowHtml(t, ed)}</Fragment>)
            ) : (
              <tr>
                <td colSpan="4">
                  <span className="hint">No taxes yet.</span>
                </td>
              </tr>
            )}
          </tbody>
        </table>
        <div className="hint">
          CRM › Quotations › Sales Tax picks its key and % from this list. A changed rate applies to quotations saved after the
          change; a quotation already saved keeps its own % until it is edited and the tax is picked again.
        </div>
      </div>
    </div>,
  );
}
export function glTaxRowHtml(t, ed) {
  if (!ed)
    return (
      <tr>
        <td>
          <b>{t.key}</b>
        </td>
        <td>{t.description}</td>
        <td className="num">{t.rate}%</td>
      </tr>
    );
  return (
    <tr>
      <td>
        <input
          id={`gltax-key-${t.id}`}
          defaultValue={str(t.key)}
          style={{ width: '100%', textTransform: 'uppercase', fontWeight: '700' }}
        />
      </td>
      <td>
        <input id={`gltax-desc-${t.id}`} defaultValue={str(t.description)} style={{ width: '100%' }} />
      </td>
      <td>
        <input
          id={`gltax-rate-${t.id}`}
          type="number"
          step="0.01"
          min="0"
          max="100"
          className="num"
          defaultValue={t.rate}
          style={{ width: '100%' }}
        />
      </td>
      <td style={{ whiteSpace: 'nowrap' }}>
        <button className="btn small" onClick={() => glTaxSave(t.id)}>
          Save
        </button>{' '}
        <button className="del" title="Delete" onClick={() => glTaxDel(t.id)}>
          🗑
        </button>
      </td>
    </tr>
  );
}
export function glTaxAddRow() {
  if (document.getElementById('gltax-key-new')) return;
  const tb = document.getElementById('gltax-body');
  if (!tb) return;
  if (!ACCT_TAXES.length) show(tb, null);
  append(
    tb,
    <tr>
      <td>
        <input
          id="gltax-key-new"
          placeholder="e.g. AJK"
          style={{ width: '100%', textTransform: 'uppercase', fontWeight: '700' }}
        />
      </td>
      <td>
        <input id="gltax-desc-new" placeholder="Authority / description" style={{ width: '100%' }} />
      </td>
      <td>
        <input id="gltax-rate-new" type="number" step="0.01" min="0" max="100" className="num" style={{ width: '100%' }} />
      </td>
      <td style={{ whiteSpace: 'nowrap' }}>
        <button className="btn small" onClick={() => glTaxSave('new')}>
          Add
        </button>{' '}
        <button className="btn ghost small" onClick={() => render()}>
          Cancel
        </button>
      </td>
    </tr>,
  );
  document.getElementById('gltax-key-new').focus();
}
export async function glTaxSave(id) {
  const key = document
    .getElementById('gltax-key-' + id)
    .value.trim()
    .toUpperCase();
  const description = document.getElementById('gltax-desc-' + id).value.trim();
  const rate = document.getElementById('gltax-rate-' + id).value;
  if (!key) return toast('Tax key is required.', 'err');
  if (rate === '' || isNaN(+rate) || +rate < 0 || +rate > 100) return toast('Rate must be a number between 0 and 100.', 'err');
  try {
    if (id === 'new')
      await api('/api/accounting/taxes', { method: 'POST', body: JSON.stringify({ key, description, rate: +rate }) });
    else await api('/api/accounting/taxes/' + id, { method: 'PUT', body: JSON.stringify({ key, description, rate: +rate }) });
    toast('Saved.', 'ok');
    render();
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function glTaxDel(id) {
  const t = ACCT_TAXES.find((x) => x.id === id);
  if (!confirm('Delete tax "' + (t ? t.key : '') + '"? Quotations already saved with it keep their % and label.')) return;
  try {
    await api('/api/accounting/taxes/' + id, { method: 'DELETE' });
    toast('Deleted.', 'ok');
    render();
  } catch (e) {
    toast(e.message, 'err');
  }
}
