import { fmt } from '../core/storage.jsx';
import { GIN_TYPE, GRN_TYPE, nextFyAutoCode, smDocPrefix, smSign, smType } from '../core/fields.jsx';
import { route } from '../core/navigation.js';
import { editId } from '../core/auth.js';
import { collRead } from '../crm/services.jsx';
import { isSrv, recPull } from '../core/records.jsx';
import { SELX_CB } from '../core/searchSelect.jsx';
import { assetPickItem } from '../procurement/purchaseOrderLines.jsx';
import { smRefresh } from './stockTransactionReport.jsx';
import { GRL, grnPickPo, set_GRL } from '../procurement/goodsReceipt.jsx';

/* ============ stock transaction line grid ============================
   One Stock Transaction (a branch -> branch, or branch -> rig, move) can
   carry several items at once — each its own item pick + quantity, same
   grid idea as the Purchase Order / Quotation line items above, just
   without price/tax since this is an internal stock move, not a sale or
   purchase. */
export let SML = [{}];
// Net stock on hand for an item, worked out from every saved Stock
// Transaction line that names it: Receipt / Adjustment + add, Issue /
// Adjustment - subtract, Transfer and PR (Purchase Request) don't change
// the total (a transfer just moves it between locations; a PR isn't a
// movement at all). null means the item has never appeared on any Stock
// Transaction -- "N/A" rather than a misleading 0.
export function stockAvailable(itemName) {
  if (!itemName) return null;
  // Item Master doesn't deal with stock at all -- this is the running total
  // of every saved Stock Transaction line that names this item (a Goods
  // Receipt's line holds what it accepted: received − rejected). null
  // (shown as "N/A") means it's never appeared on one yet.
  let total = 0,
    found = false;
  collRead('stockmoves').forEach((r) => {
    const sign = smSign(r.type);
    if (!sign) return;
    (r.smlines || []).forEach((l) => {
      if (l.item === itemName) {
        found = true;
        total += sign * (+l.qty || 0);
      }
    });
  });
  return found ? total : null;
}
/* What Goods Receipts (Stock Transactions of type GRN) brought in: each
   line's accepted quantity, priced at its PO line's price in the PO's
   currency (a GRN with no PO has no price). For the Stock Report's
   Received (GRN) and Unit Price; worked out again only when they change. */
export let GRN_STOCK_CACHE = { key: null, rows: [] };
export function grnStockLines() {
  const grns = collRead('stockmoves').filter((g) => smType(g.type) === GRN_TYPE),
    pos = collRead('purchaseorders');
  const key = JSON.stringify([
    grns
      .map(
        (g) =>
          g.id +
          '|' +
          g.no +
          '|' +
          g.date +
          '|' +
          g.po +
          '|' +
          (g.smlines || []).map((l) => (l && l.item) + '=' + (l && l.qty) + '@' + (l && l.poIdx)).join(','),
      )
      .join(';'),
    pos.map((p) => p.no + '|' + p.cur + '|' + (p.polines || []).map((l) => l.item + '@' + l.price).join(',')).join(';'),
  ]);
  if (GRN_STOCK_CACHE.key === key) return GRN_STOCK_CACHE.rows;
  const poByNo = new Map(pos.map((p) => [p.no, p]));
  const rows = [];
  grns.forEach((g) => {
    const po = g.po ? poByNo.get(g.po) || {} : {};
    (g.smlines || []).forEach((gl, i) => {
      if (!gl || !gl.item) return;
      const qty = +gl.qty || 0;
      if (qty <= 0) return;
      const pl = (po.polines || [])[gl.poIdx != null ? +gl.poIdx : i] || {};
      rows.push({
        id: g.id,
        no: g.no || '',
        date: g.date || '',
        item: gl.item,
        qty,
        price: pl.item === gl.item ? +pl.price || 0 : 0,
        cur: po.cur || '',
        po: g.po || '',
      });
    });
  });
  GRN_STOCK_CACHE = { key, rows };
  return rows;
}
// The price an item's stock is valued at: what it cost on its latest Goods
// Receipt, otherwise the Item Master's Item Price.
export function stockUnitPrice(it) {
  const last = grnStockLines()
    .filter((l) => l.item === it.name && l.price > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no, undefined, { numeric: true }))[0];
  if (last) return { price: last.price, cur: last.cur || it.curr || '', src: 'GRN ' + last.no };
  if (it.cost != null && it.cost !== '' && +it.cost > 0) return { price: +it.cost, cur: it.curr || '', src: 'Item Master' };
  return null;
}
// A report page reads other registers from the cache; pull them fresh and,
// when anything changed, draw the page again (if it is still open).
export function reportPull(keys, routeId, redraw) {
  Promise.all(keys.filter(isSrv).map((k) => recPull(k).catch(() => false))).then((ch) => {
    if (ch.some(Boolean) && route === routeId) redraw();
  });
}
export function smAvailText(itemName) {
  const v = stockAvailable(itemName);
  return v == null ? 'N/A' : fmt(v);
}
// A line risks over-drawing stock on Issue/Adjustment - (the two types that
// actually subtract from stockAvailable()'s running total) AND on Transfer:
// a transfer nets to zero system-wide (stockAvailable() gives it sign 0 —
// it's just moving stock between locations, see that function's own
// comment), but you still can't physically move more units out of a
// location than are on hand right now, so it needs the same check even
// though it doesn't change the total itself. Receipt/Adjustment +/PR never
// need this warning. N/A (never seen on a Stock Transaction before) is left
// alone too: there's no real number to compare against, so flagging it
// would just be noise.
export let STOCK_DECREASE_TYPES;
export function smLineOver(l, type) {
  if (!l || !l.item || !STOCK_DECREASE_TYPES.includes(smType(type))) return false;
  const avail = stockAvailable(l.item);
  if (avail == null) return false;
  return (+l.qty || 0) > avail;
}
// Stock Transaction quantities are whole units, never fractional and never
// negative — "Issue"/"Adjustment -" in the Type dropdown is already how a
// decrease gets expressed, so the Quantity box itself has no business
// accepting a "-" or a ".". Strips anything else typed, right in the input
// event, before SML[i].qty ever sees it.
export function smQtyInput(el, i) {
  const cleaned = el.value.replace(/[^0-9]/g, '');
  if (cleaned !== el.value) el.value = cleaned;
  SML[i].qty = cleaned;
  smCheckLine(i);
}
// Re-checks one line in place (border + the small red note under the
// Quantity box) without re-rendering the whole grid — called on every
// keystroke in that line's Quantity field, so it can't afford to cost a
// full smRefresh() and the typing cursor with it.
export function smCheckLine(i) {
  const l = SML[i];
  if (!l) return;
  const qtyEl = document.getElementById('sm-qty-' + i),
    warnEl = document.getElementById('sm-qty-warn-' + i);
  if (!qtyEl) return;
  const typeEl = document.getElementById('f-type');
  const over = smLineOver(l, typeEl ? typeEl.value : '');
  qtyEl.style.border = over ? '1.5px solid #DC2626' : '';
  if (warnEl) warnEl.style.display = over ? '' : 'none';
}
// Type is a plain selx() dropdown (see SELX_CB['f-type'] below) — switching
// it can turn every already-typed quantity into an over-draw (or clear one),
// so every line needs re-checking, not just the one being edited.
export function smTypeChanged() {
  // Switching to / from a Goods Receipt against a PO changes which grid is shown.
  const poEl = document.getElementById('f-po');
  const tEl = document.getElementById('f-type');
  if (smType(tEl ? tEl.value : '') !== GRN_TYPE) set_GRL([]);
  else if (poEl && poEl.value && !GRL.length) grnPickPo();
  smRefresh();
  SML.forEach((_, i) => smCheckLine(i));
  // A new transaction's Doc No. preview follows its type (PR … for a Purchase Request).
  const noEl = document.getElementById('f-no'),
    typeEl = document.getElementById('f-type');
  if (noEl && !editId) noEl.value = nextFyAutoCode('stockmoves', 'no', smDocPrefix(typeEl ? typeEl.value : ''));
}
// Negative on-hand stock is worth a glance of red; N/A stays a plain
// faint grey (it's a "don't know", not a problem). Shared by the grid
// and the View modal so the two never disagree on what counts as low.
export function smAvailStyle(itemName) {
  const v = stockAvailable(itemName);
  if (v == null) return 'color:var(--faint,#98A2B3)';
  if (v < 0) return 'color:#DC2626;font-weight:700';
  return 'font-weight:600';
}

/* Other files change these through here: an import is read-only. */
export function set_SML(v) {
  return (SML = v);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  SELX_CB['f-item'] = assetPickItem;
  STOCK_DECREASE_TYPES = [GIN_TYPE, 'Adjustment -', 'Transfer'];
}
