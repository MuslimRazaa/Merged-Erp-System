import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { append } from '../../ui/show.jsx';
import { closeModal, esc, lsSet, openModal, toast } from '../core/storage.jsx';
import { nav, route, set_route } from '../core/navigation.js';
import { api } from '../core/auth.js';
import { showErrEl } from '../hr/payroll.jsx';
import { empCsvParseLine } from '../hr/employeeBulk.jsx';
import { CRM_CUSTOMERS, CRM_CUST_EDIT, CRM_CUST_TYPE_LABEL, set_CRM_CUST_EDIT } from './customers.js';
import { renderCrmCustomers } from './customerList.jsx';
import { render } from '../core/router.jsx';

/* ---- Customers: bulk CSV import (Name + Address only — everything else via Edit) ---- */
export let CRM_CUST_IMPORT_ROWS = [];
export function crmOpenCustomerImport() {
  CRM_CUST_IMPORT_ROWS = [];
  document.getElementById('crmcustimport-file').value = '';
  document.getElementById('crmcustimport-type').value = 'Customer';
  show(document.getElementById('crmcustimport-preview'), null);
  const err = document.getElementById('crmcustimport-err');
  err.style.display = 'none';
  err.textContent = '';
  document.getElementById('crmcustimport-go').disabled = true;
  openModal('crmcustimportmodal');
}
export function crmCustImportFileChosen(ev) {
  const file = ev.target.files && ev.target.files[0];
  const err = document.getElementById('crmcustimport-err');
  err.style.display = 'none';
  document.getElementById('crmcustimport-go').disabled = true;
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const text = String(reader.result || '').replace(/^﻿/, '');
      const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim() !== '');
      if (lines.length < 2) throw new Error('CSV has no data rows.');
      const headers = empCsvParseLine(lines[0]).map((h) => h.trim().toLowerCase());
      const nameIdx = headers.findIndex(
        (h) =>
          h === 'name' ||
          h === 'business partner name' ||
          h === 'business partner name (vendor)' ||
          h === 'customer name' ||
          h === 'vendor name',
      );
      const addrIdx = headers.findIndex((h) => h === 'address' || h === 'address1' || h === 'address 1');
      const phoneIdx = headers.findIndex(
        (h) =>
          h === 'phone' ||
          h === 'contact no.' ||
          h === 'contact no' ||
          h === 'mobile' ||
          h === 'mobile number' ||
          h === 'telephone',
      );
      const contactIdx = headers.findIndex((h) => h === 'contact person' || h === 'contactperson');
      const payIdx = headers.findIndex((h) => h === 'payment type' || h === 'payment terms' || h === 'paymentterms');
      const cnicIdx = headers.findIndex((h) => h === 'cnic');
      if (nameIdx < 0) throw new Error('Could not find a "Name" column in the CSV header.');
      // "Business Partner Name (Vendor)" / "Vendor Name" headers are a strong
      // signal this sheet is vendors — auto-select it, but it's still a
      // plain dropdown the user can change before importing.
      if (/vendor/.test(headers[nameIdx])) document.getElementById('crmcustimport-type').value = 'Vendor';
      const rows = [];
      for (let i = 1; i < lines.length; i++) {
        const cells = empCsvParseLine(lines[i]);
        const name = (cells[nameIdx] || '').trim();
        if (!name) continue;
        rows.push({
          name,
          address: addrIdx >= 0 ? (cells[addrIdx] || '').trim() : '',
          phone: phoneIdx >= 0 ? (cells[phoneIdx] || '').trim() : '',
          contactPerson: contactIdx >= 0 ? (cells[contactIdx] || '').trim() : '',
          paymentTerms: payIdx >= 0 ? (cells[payIdx] || '').trim() : '',
          cnic: cnicIdx >= 0 ? (cells[cnicIdx] || '').trim() : '',
        });
      }
      CRM_CUST_IMPORT_ROWS = rows;
      show(
        document.getElementById('crmcustimport-preview'),
        <>
          <div className="hint">
            {rows.length}
            {' row(s) found.'}
          </div>
          <div className="tblwrap" style={{ maxHeight: '260px', overflow: 'auto', marginTop: '8px' }}>
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Address</th>
                  <th>Phone</th>
                  <th>Contact</th>
                  <th>Payment</th>
                  <th>CNIC</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 50).map((r, i) => (
                  <tr key={i}>
                    <td>{r.name}</td>
                    <td>{r.address}</td>
                    <td>{r.phone}</td>
                    <td>{r.contactPerson}</td>
                    <td>{r.paymentTerms}</td>
                    <td>{r.cnic}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 50 ? (
            <div className="hint">
              {'…and '}
              {rows.length - 50}
              {' more.'}
            </div>
          ) : null}
        </>,
      );
      document.getElementById('crmcustimport-go').disabled = rows.length === 0;
    } catch (e) {
      CRM_CUST_IMPORT_ROWS = [];
      show(document.getElementById('crmcustimport-preview'), null);
      showErrEl(err, e.message);
    }
  };
  reader.onerror = () => showErrEl(err, 'Could not read the file.');
  reader.readAsText(file);
}
export async function crmCustImportRun() {
  const err = document.getElementById('crmcustimport-err');
  err.style.display = 'none';
  if (!CRM_CUST_IMPORT_ROWS.length) return;
  const btn = document.getElementById('crmcustimport-go');
  btn.disabled = true;
  btn.textContent = 'Importing…';
  try {
    const customerType = document.getElementById('crmcustimport-type').value;
    const res = await api('/api/crm/customers/import', {
      method: 'POST',
      body: JSON.stringify({ rows: CRM_CUST_IMPORT_ROWS, customerType }),
    });
    let msg = res.created + ' created, ' + (res.merged || 0) + ' merged into existing records.';
    if (res.errors && res.errors.length) {
      msg += ' ' + res.errors.length + ' row(s) skipped.';
      append(
        document.getElementById('crmcustimport-preview'),
        <div className="lerr" style={{ display: 'block', marginTop: '10px' }}>
          Skipped rows:
          <br />
          {res.errors.slice(0, 30).map((e, i) => (
            <div key={i}>{'Row ' + e.row + ': ' + str(e.message)}</div>
          ))}
        </div>,
      );
      toast(msg, 'info');
    } else {
      toast(msg, 'ok');
      closeModal('crmcustimportmodal');
    }
    await renderCrmCustomers();
  } catch (e) {
    showErrEl(err, e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Import';
  }
}

// 'choose' = the "what are you adding?" page a brand-new record starts on;
// 'form' = the actual Business Partner form. Editing an existing record skips
// straight to 'form' — its type is already on file, just shown/changeable
// there via the Type field instead of asked again as a separate step.
export let CRM_CUST_STEP = 'choose',
  CRM_CUST_TYPE = null;
export function crmOpenCustomerForm(id) {
  set_CRM_CUST_EDIT(id ? CRM_CUSTOMERS.find((c) => c.id === id) : null);
  CRM_CUST_TYPE = CRM_CUST_EDIT ? CRM_CUST_EDIT.customerType || 'Customer' : null;
  CRM_CUST_STEP = CRM_CUST_EDIT ? 'form' : 'choose';
  set_route('crm_customer_form');
  lsSet('ui_route', route);
  nav();
  render();
  window.scrollTo(0, 0);
}
export function crmChooseCustType(type) {
  CRM_CUST_TYPE = type;
  CRM_CUST_STEP = 'form';
  render();
  window.scrollTo(0, 0);
}
export function crmCustFormCancel() {
  set_route('crm_customers');
  lsSet('ui_route', route);
  nav();
  render();
}
export function renderCrmCustomerForm() {
  const c = document.getElementById('content');
  if (CRM_CUST_STEP === 'choose') {
    const choice = (type, icon, desc) => (
      <div
        className="card"
        style={{ cursor: 'pointer', textAlign: 'center', padding: '28px 16px' }}
        onClick={() => crmChooseCustType(str(type))}
      >
        <div style={{ fontSize: '30px', marginBottom: '8px' }}>{icon}</div>
        <div style={{ fontWeight: '700', fontSize: '15px' }}>{CRM_CUST_TYPE_LABEL[type]}</div>
        <div className="hint" style={{ marginTop: '4px' }}>
          {desc}
        </div>
      </div>
    );
    show(
      c,
      <div className="card">
        <div className="card-h">
          Add Customer / Vendor
          <span style={{ marginLeft: 'auto' }}>
            <button className="btn ghost small" onClick={() => crmCustFormCancel()}>
              ‹ Back to list
            </button>
          </span>
        </div>
        <div className="card-b">
          <div style={{ fontSize: '15px', fontWeight: '700', marginBottom: '4px' }}>What are you adding?</div>
          <div className="hint" style={{ marginBottom: '18px' }}>
            This decides how it's labelled and filtered on the list — the form itself is the same either way, and the type can
            still be changed later from Edit.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '14px', maxWidth: '760px' }}>
            {choice('Customer', '◆', 'Someone PTIS sells to / invoices')}
            {choice('Vendor', '▣', 'Someone PTIS buys from / pays')}
            {choice('Both', '⇄', 'Acts as both a customer and a vendor')}
          </div>
        </div>
      </div>,
    );
    return;
  }
  const cEdit = CRM_CUST_EDIT || {};
  show(
    c,
    <div className="card">
      <div className="card-h">
        {CRM_CUST_EDIT ? 'Edit' : 'Add'} {CRM_CUST_TYPE_LABEL[CRM_CUST_TYPE] || 'Customer'}
        <span className="hint" style={{ fontWeight: '400' }}>
          {' — CRM Business Partner'}
        </span>
        <span style={{ marginLeft: 'auto' }}>
          <button className="btn ghost small" onClick={() => crmCustFormCancel()}>
            ‹ Back to list
          </button>
        </span>
      </div>
      <div className="card-b">
        <div className="field">
          <label>Business Partner Name *</label>
          <input id="cc-name" defaultValue={cEdit.name || ''} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px', marginTop: '9px' }}>
          <div className="field">
            <label>Type</label>
            <select id="cc-type">
              <option selected={CRM_CUST_TYPE === 'Customer'}>Customer</option>
              <option selected={CRM_CUST_TYPE === 'Vendor'}>Vendor</option>
              <option selected={CRM_CUST_TYPE === 'Both'}>Both</option>
            </select>
          </div>
          <div className="field">
            <label>Mobile Number</label>
            <input id="cc-phone" defaultValue={cEdit.phone || ''} />
          </div>
          <div className="field">
            <label>Telephone Number</label>
            <input id="cc-telephone" defaultValue={cEdit.telephoneNumber || ''} />
          </div>
          <div className="field">
            <label>Email</label>
            <input id="cc-email" type="email" defaultValue={cEdit.email || ''} />
          </div>
          <div className="field">
            <label>Preferred Currency</label>
            <input id="cc-currency" placeholder="AED" defaultValue={cEdit.preferredCurrency || ''} />
          </div>
          <div className="field">
            <label>Country</label>
            <input id="cc-country" defaultValue={cEdit.country || ''} />
          </div>
          <div className="field">
            <label>District</label>
            <input id="cc-district" defaultValue={cEdit.district || ''} />
          </div>
          <div className="field">
            <label>City</label>
            <input id="cc-city" defaultValue={cEdit.city || ''} />
          </div>
          <div className="field">
            <label>Payment Terms</label>
            <input id="cc-terms" placeholder="Net 30" defaultValue={cEdit.paymentTerms || ''} />
          </div>
          <div className="field">
            <label>CNIC#</label>
            <input id="cc-cnic" defaultValue={cEdit.cnic || ''} />
          </div>
          <div className="field">
            <label>NTN#</label>
            <input id="cc-ntn" defaultValue={cEdit.ntn || ''} />
          </div>
          <div className="field">
            <label>STRN</label>
            <input id="cc-strn" defaultValue={cEdit.strn || ''} />
          </div>
          <div className="field">
            <label>Status</label>
            <select id="cc-status">
              <option selected={cEdit.status !== 'Inactive'}>Active</option>
              <option selected={cEdit.status === 'Inactive'}>Inactive</option>
            </select>
          </div>
        </div>
        <div className="field" style={{ marginTop: '9px' }}>
          <label>Address</label>
          <textarea
            defaultValue={cEdit.address || ''}
            id="cc-addr"
            rows="2"
            style={{ width: '100%', border: '1px solid var(--line)', borderRadius: '8px', padding: '8px 10px', font: 'inherit' }}
          />
        </div>
        <h3 style={{ marginTop: '18px', fontSize: '14px' }}>Bank Details</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
          <div className="field">
            <label>Bank Name</label>
            <input id="cc-bankname" defaultValue={cEdit.bankName || ''} />
          </div>
          <div className="field">
            <label>Branch Code</label>
            <input id="cc-branchcode" defaultValue={cEdit.branchCode || ''} />
          </div>
          <div className="field">
            <label>Bank Account Number</label>
            <input id="cc-bankacc" defaultValue={cEdit.bankAccountNumber || ''} />
          </div>
          <div className="field">
            <label>Account Type</label>
            <input id="cc-accttype" defaultValue={cEdit.accountType || ''} />
          </div>
          <div className="field">
            <label>IBAN Number</label>
            <input id="cc-iban" defaultValue={cEdit.iban || ''} />
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '9px' }}>
          <div className="field">
            <label>Bank Address</label>
            <input id="cc-bankaddr" defaultValue={cEdit.bankAddress || ''} />
          </div>
          <div className="field">
            <label>Address 1</label>
            <input id="cc-bankaddr2" defaultValue={cEdit.bankAddress2 || ''} />
          </div>
        </div>
        <div className="lerr" id="crmcust-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'space-between' }}>
          {CRM_CUST_EDIT ? (
            <button className="btn ghost" style={{ color: '#b42318' }} onClick={() => crmDeleteCustomer()}>
              Delete
            </button>
          ) : (
            <span />
          )}
          <span style={{ display: 'flex', gap: '8px' }}>
            <button className="btn ghost" onClick={() => crmCustFormCancel()}>
              Cancel
            </button>
            <button className="btn" onClick={() => crmSaveCustomer()}>
              Save
            </button>
          </span>
        </div>
      </div>
    </div>,
  );
}
export async function crmSaveCustomer() {
  const err = document.getElementById('crmcust-err');
  err.style.display = 'none';
  const name = document.getElementById('cc-name').value.trim();
  if (!name) return showErrEl(err, 'Business Partner Name is required.');
  const body = {
    name,
    customerType: document.getElementById('cc-type').value,
    phone: document.getElementById('cc-phone').value.trim(),
    telephoneNumber: document.getElementById('cc-telephone').value.trim(),
    email: document.getElementById('cc-email').value.trim(),
    preferredCurrency: document.getElementById('cc-currency').value.trim(),
    country: document.getElementById('cc-country').value.trim(),
    district: document.getElementById('cc-district').value.trim(),
    city: document.getElementById('cc-city').value.trim(),
    paymentTerms: document.getElementById('cc-terms').value.trim(),
    cnic: document.getElementById('cc-cnic').value.trim(),
    ntn: document.getElementById('cc-ntn').value.trim(),
    strn: document.getElementById('cc-strn').value.trim(),
    address: document.getElementById('cc-addr').value.trim(),
    status: document.getElementById('cc-status').value,
    bankName: document.getElementById('cc-bankname').value.trim(),
    branchCode: document.getElementById('cc-branchcode').value.trim(),
    bankAccountNumber: document.getElementById('cc-bankacc').value.trim(),
    accountType: document.getElementById('cc-accttype').value.trim(),
    iban: document.getElementById('cc-iban').value.trim(),
    bankAddress: document.getElementById('cc-bankaddr').value.trim(),
    bankAddress2: document.getElementById('cc-bankaddr2').value.trim(),
  };
  try {
    if (CRM_CUST_EDIT) await api('/api/crm/customers/' + CRM_CUST_EDIT.id, { method: 'PUT', body: JSON.stringify(body) });
    else await api('/api/crm/customers', { method: 'POST', body: JSON.stringify(body) });
    toast((CRM_CUST_TYPE_LABEL[body.customerType] || 'Customer') + ' saved.', 'ok');
    crmCustFormCancel();
  } catch (e) {
    showErrEl(err, e.message);
  }
}
export async function crmDeleteCustomer() {
  if (!CRM_CUST_EDIT) return;
  if (!confirm('Delete "' + CRM_CUST_EDIT.name + '"?')) return;
  try {
    await api('/api/crm/customers/' + CRM_CUST_EDIT.id, { method: 'DELETE' });
    toast('Deleted.', 'ok');
    crmCustFormCancel();
  } catch (e) {
    toast(e.message, 'err');
  }
}
