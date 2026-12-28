import { show } from '../../ui/show.jsx';
import { fmt, toast } from '../core/storage.jsx';
import { PR_TYPE } from '../core/fields.jsx';
import { editId, modKey } from '../core/auth.js';
import { coll, collRead } from '../crm/services.jsx';
import { SELX_CB, selx, selxPick } from '../core/searchSelect.jsx';
import { renderModule } from '../core/moduleScreen.jsx';
import { wlGrid } from '../inspection/workOrderLines.jsx';

export function wlRefresh() {
  renderModule._lk = true;
  const z = document.getElementById('wl-zone');
  if (z) show(z, wlGrid(null));
}
/* ============ purchase order line grid ============================
   Item is picked from Item Master; Category, UOM & Price auto-fill from
   the picked item (Price stays editable — a PO can agree a different
   rate than the item's standard cost). Tax is NOT per line — it's one
   Tax % entered once for the whole PO (the "Tax %" field up in the main
   form, f-taxpct) and applied to the line-items subtotal, same pattern
   Quotations' VAT field already uses. Capital Expense is likewise one
   flag for the whole PO (not per line) — it is driven automatically off
   PO type (checked only when PO type = "PO_FA"), never set by hand, so
   the checkbox shown in the totals footer is always disabled. */
export let POL = [{}];
export function poCapexOn(rec) {
  const el = document.getElementById('f-potype');
  const val = el ? el.value : (rec && rec.potype) || '';
  return val === 'PO_FA';
}
export function poSyncCapex() {
  const cb = document.getElementById('po-capex');
  if (cb) cb.checked = poCapexOn(null);
}
export function poLineTotals(l) {
  return { amount: (+l.qty || 0) * (+l.price || 0) };
}
export function poTotals(rec) {
  const sub = POL.reduce((s, l) => s + poLineTotals(l).amount, 0);
  const taxEl = document.getElementById('f-taxpct');
  const taxpct = +(taxEl ? taxEl.value : (rec && rec.taxpct) || 0) || 0;
  const tax = (sub * taxpct) / 100;
  return { sub, taxpct, tax, grand: sub + tax };
}
export function poGrid(rec) {
  const itemNames = collRead('items')
    .map((x) => x.name)
    .filter(Boolean);
  const t = poTotals(rec);
  return (
    <>
      <div style={{ margin: '14px 0 4px', fontWeight: '700', fontSize: '13px' }}>
        Line items
        <span style={{ fontWeight: '400', color: 'var(--faint,#98A2B3)', fontSize: '12px', marginLeft: '10px' }}>
          {'Pick an item from Item Master — Category, UOM & Price auto-fill'}
        </span>
      </div>
      <div className="tblwrap po-lines-wrap pogrid">
        <table>
          <thead>
            <tr>
              <th style={{ width: '26px' }}>#</th>
              <th style={{ width: '220px' }}>Item</th>
              <th style={{ width: '110px' }}>Category</th>
              <th style={{ width: '80px' }}>UOM</th>
              <th style={{ width: '80px' }}>Quantity</th>
              <th style={{ width: '100px' }}>Price</th>
              <th>Note to Vendor</th>
              <th style={{ width: '110px' }} className="num">
                Amount
              </th>
              <th style={{ width: '30px' }} />
            </tr>
          </thead>
          <tbody>
            {POL.map((l, i) => (
              <tr key={i}>
                <td className="num">{i + 1}</td>
                <td>{selx('po-item-' + i, l.item || '', itemNames, () => poPickItem(i), 'Select item…')}</td>
                <td>
                  <input defaultValue={l.cat || ''} disabled />
                </td>
                <td>
                  <input defaultValue={l.uom || ''} disabled />
                </td>
                <td>
                  <input
                    type="number"
                    step="0.01"
                    className="nospin-num"
                    defaultValue={l.qty || ''}
                    onInput={(event) => {
                      POL[i].qty = event.currentTarget.value;
                      poRefreshRow(i);
                    }}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    step="0.01"
                    className="nospin-num"
                    defaultValue={l.price || ''}
                    onInput={(event) => {
                      POL[i].price = event.currentTarget.value;
                      poRefreshRow(i);
                    }}
                  />
                </td>
                <td>
                  <input defaultValue={l.note || ''} onInput={(event) => (POL[i].note = event.currentTarget.value)} />
                </td>
                <td className="num" id={`po-amt-${i}`}>
                  {fmt(poLineTotals(l).amount)}
                </td>
                <td>
                  <button
                    className="del"
                    onClick={() => {
                      POL.splice(i, 1);
                      poRefresh();
                    }}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan="6" />
              <td style={{ textAlign: 'right' }}>Subtotal</td>
              <td className="num" id="po-subtotal">
                {fmt(t.sub)}
              </td>
              <td />
            </tr>
            <tr>
              <td colSpan="6" />
              <td style={{ textAlign: 'right' }}>
                Tax (<span id="po-taxpct-label">{t.taxpct}</span>%)
              </td>
              <td className="num" id="po-taxamt">
                {fmt(t.tax)}
              </td>
              <td />
            </tr>
            <tr>
              <td colSpan="6" />
              <td style={{ textAlign: 'right', fontWeight: '700' }}>Grand Total</td>
              <td className="num" style={{ fontWeight: '700' }} id="po-grand">
                {fmt(t.grand)}
              </td>
              <td />
            </tr>
            <tr>
              <td colSpan="6" />
              <td style={{ textAlign: 'right' }}>Capital Expense</td>
              <td style={{ textAlign: 'center' }}>
                <input type="checkbox" id="po-capex" disabled defaultChecked={!!poCapexOn(rec)} />
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <button
        type="button"
        className="btn ghost small"
        style={{ marginTop: '6px' }}
        onClick={() => {
          POL.push({});
          poRefresh();
        }}
      >
        + Add line
      </button>
    </>
  );
}
export function poRefresh() {
  renderModule._lk = true;
  const z = document.getElementById('po-zone');
  if (z) show(z, poGrid(null));
  poSyncAmountField();
  poSyncCapex();
}
export function poRefreshRow(i) {
  const ae = document.getElementById('po-amt-' + i);
  if (ae) ae.textContent = fmt(poLineTotals(POL[i]).amount);
  poRefreshTotals();
}
// Recomputes the Subtotal/Tax/Grand Total footer without re-rendering the
// whole grid — called on any line edit AND whenever the "Tax %" field (up
// in the main form, outside this grid) changes, via the input listener
// below.
export function poRefreshTotals() {
  const t = poTotals();
  const se = document.getElementById('po-subtotal');
  if (se) se.textContent = fmt(t.sub);
  const tpl = document.getElementById('po-taxpct-label');
  if (tpl) tpl.textContent = t.taxpct;
  const tae = document.getElementById('po-taxamt');
  if (tae) tae.textContent = fmt(t.tax);
  const ge = document.getElementById('po-grand');
  if (ge) ge.textContent = fmt(t.grand);
  poSyncAmountField();
}
// The top "Amount" field is a read-only computed field — it just mirrors the
// line-items grand total live, so it always matches what's about to be saved.
export function poSyncAmountField() {
  const el = document.getElementById('f-amount');
  if (el) el.value = fmt(poTotals().grand);
}
/* Requisition No. — a Purchase Request (a Stock Transaction of type PR).
   Picking one fills the line items (item, quantity, note, with Category /
   UOM / Price from Item Master), and Deliver to / Currency / Terms when they
   are still empty; everything else (vendor, PO type, prices …) is filled in
   by hand. A PR already used by another PO is not offered again. */
export function prUsedByOtherPo(no) {
  return !!no && collRead('purchaseorders').some((p) => p.prno === no && p.id !== editId);
}
export function poApplyPr(idPrefix) {
  const h = document.getElementById(idPrefix + 'prno');
  const no = h ? h.value : '';
  const pr = coll('stockmoves').find((r) => r.no === no && r.type === PR_TYPE);
  if (!pr) return;
  const lines = (pr.smlines || []).filter((l) => l.item);
  if (POL.some((l) => l.item) && !confirm('Replace the line items already on this PO with the items of ' + no + '?')) return;
  POL = lines.map((l) => {
    const it = collRead('items').find((x) => x.name === l.item) || {};
    return { item: l.item, cat: it.cat || '', uom: it.unit || '', qty: l.qty || '', price: it.cost || '', note: l.note || '' };
  });
  if (!POL.length) POL = [{}];
  const ship = document.getElementById(idPrefix + 'shipto');
  if (ship && !ship.value) ship.value = pr.to || pr.from || '';
  const curEl = document.getElementById(idPrefix + 'cur');
  const itemCur = (collRead('items').find((x) => x.name === (lines[0] || {}).item) || {}).curr;
  if (curEl && !curEl.value && itemCur) selxPick(idPrefix + 'cur', itemCur);
  const terms = document.getElementById(idPrefix + 'terms');
  if (terms && !terms.value) terms.value = 'Against Purchase Request ' + no + (pr.ref ? ' (' + pr.ref + ')' : '');
  poRefresh();
  toast(
    lines.length + ' item' + (lines.length === 1 ? '' : 's') + ' brought in from ' + no + ' — fill in the vendor and prices.',
  );
}
export function poPickItem(i) {
  const name = document.getElementById('po-item-' + i).value;
  POL[i].item = name;
  const it = coll('items').find((x) => x.name === name);
  if (it) {
    POL[i].cat = it.cat || '';
    POL[i].uom = it.unit || '';
    if (!POL[i].price) POL[i].price = it.cost || '';
  }
  poRefresh();
}
/* Asset Register's "Item (from Item Master)" dropdown — the list itself
   just shows item names, but picking one fills Asset description, Cost,
   Currency & Location from that Item Master record into their own fields
   (same auto-fill idea as poPickItem above, just for a whole-record form
   instead of a line-items grid). Registered globally on the shared
   SELX_CB map (the generic selx() widget's picked-callback registry) —
   guarded by modKey() since Stock Transactions also has a field named
   "item" and shares the same "f-item" element id. */
export function assetPickItem() {
  if (modKey() !== 'assets') return;
  const el = document.getElementById('f-item');
  const it = coll('items').find((x) => x.name === (el ? el.value : ''));
  if (!it) return;
  const nameEl = document.getElementById('f-name');
  if (nameEl) nameEl.value = it.name || '';
  const costEl = document.getElementById('f-cost');
  if (costEl) costEl.value = it.cost || '';
  if (it.curr && document.getElementById('f-cur')) selxPick('f-cur', it.curr);
  const locEl = document.getElementById('f-loc');
  if (locEl) locEl.value = it.loc || '';
}

/* Other files change these through here: an import is read-only. */
export function set_POL(v) {
  return (POL = v);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  SELX_CB['f-potype'] = poSyncCapex;
  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'f-taxpct') poRefreshTotals();
  });
}
