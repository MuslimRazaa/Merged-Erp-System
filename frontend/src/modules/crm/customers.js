import { P, kvGet, lsSet } from '../core/storage.jsx';
import { route } from '../core/navigation.js';
import { api } from '../core/auth.js';
import { CRM_QUOTATIONS, set_CRM_QUOTATIONS } from './quotations.jsx';
import { coll } from './services.jsx';
import { recRefreshRefs } from '../core/records.jsx';
import { selxPick } from '../core/searchSelect.jsx';

/* ---------- CRM: Customers ---------- */
export let CRM_CUSTOMERS = [],
  CRM_CUST_EDIT = null;
// Mirrors the backend customer list into the same localStorage shape the
// still-local Quotations/Sales Orders/Activities screens read via their
// REF('customer',...,'customers','name') fields, so those keep working
// against real customers until they're moved to the backend too.
export function crmMirrorCustomersToLocalStorage() {
  lsSet(
    'customers',
    CRM_CUSTOMERS.map((c) => ({
      code: c.code,
      name: c.name,
      contact: c.contactPerson,
      email: c.email,
      phone: c.phone,
      ctype: c.customerType,
      trn: c.taxRegNo,
      terms: c.paymentTerms,
      addr: c.address,
    })),
  );
  // Separate mirror, Vendor/Both only — procurement screens (Purchase
  // Orders, Goods Receipts, Payment Vouchers) pick their "Vendor" dropdown
  // from THIS collection instead of 'customers' above, so a plain Customer
  // never shows up there.
  lsSet(
    'vendors',
    CRM_CUSTOMERS.filter((c) => c.customerType === 'Vendor' || c.customerType === 'Both').map((c) => ({
      code: c.code,
      name: c.name,
      contact: c.contactPerson,
      email: c.email,
      phone: c.phone,
      ctype: c.customerType,
      trn: c.taxRegNo,
      terms: c.paymentTerms,
      addr: c.address,
    })),
  );
}
export async function crmLoadCustomers() {
  CRM_CUSTOMERS = await api('/api/crm/customers');
  crmMirrorCustomersToLocalStorage();
}
/* Same idea for quotations: Sales Orders' "Quotation ref" dropdown reads the
   local 'quotes' collection (its old home, long since replaced by the CRM
   Quotations screen), so mirror the real, server-side quotations into it. */
export function crmMirrorQuotationsToLocalStorage() {
  lsSet(
    'quotes',
    CRM_QUOTATIONS.map((q) => ({
      id: 'crmq' + q.id,
      no: q.quotationNo,
      customer: q.customerName,
      amount: q.grandTotal,
      currency: q.currency,
      status: q.status,
      date: q.quotationDate,
    })),
  );
}
// Sales Order's "Quotation ref" field, picked: pull that quote's own
// customer/amount/currency/status straight onto the Sales Order form —
// Customer and Status are selx() widgets (see fieldInput's t:'select'/'ref'
// cases), so they're set through selxPick, not .value.
export function soApplyQuoteRef(idPrefix) {
  const h = document.getElementById(idPrefix + 'quote');
  const no = h ? h.value : '';
  const q = coll('quotes').find((r) => r.no === no);
  if (!q) return;
  selxPick(idPrefix + 'customer', q.customer || '');
  selxPick(idPrefix + 'status', q.status || '');
  const amtEl = document.getElementById(idPrefix + 'amount');
  if (amtEl) amtEl.value = q.amount != null ? q.amount : '';
  const curEl = document.getElementById(idPrefix + 'cur');
  if (curEl) curEl.value = q.currency || '';
}
export async function crmLoadQuotationRefs() {
  set_CRM_QUOTATIONS(await api('/api/crm/quotations'));
  crmMirrorQuotationsToLocalStorage();
}
export let CRM_QREF_AT = 0;
export function crmQuoteRefEnsure() {
  if (Date.now() - CRM_QREF_AT < 15000 && kvGet(P + 'quotes') != null) return;
  CRM_QREF_AT = Date.now();
  crmLoadQuotationRefs()
    .then(() => {
      if (route.startsWith('m_')) recRefreshRefs('quotes');
    })
    .catch(() => {});
}
export let CRM_CUST_SELECTED = new Set();
// What a stored customer_type ('Customer'/'Vendor'/'Both') shows as, and how
// its pill is coloured on the list — kept in one place so the list, the
// type-choice page and the form's own Type field never drift from each other.
export const CRM_CUST_TYPE_LABEL = { Customer: 'Customer', Vendor: 'Vendor', Both: 'Customer & Vendor' };

/* Other files change these through here: an import is read-only. */
export function set_CRM_CUST_SELECTED(v) {
  return (CRM_CUST_SELECTED = v);
}
export function set_CRM_CUST_EDIT(v) {
  return (CRM_CUST_EDIT = v);
}
export function set_CRM_QREF_AT(v) {
  return (CRM_QREF_AT = v);
}
