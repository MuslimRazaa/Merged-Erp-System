import { ASSET_ITEM_CATS, fmt, toast, today } from '../core/storage.jsx';
import { collRead } from '../crm/services.jsx';
import { grnStockLines, stockAvailable, stockUnitPrice } from './stockLines.js';
import { PdfDoc } from '../pdf/engine.js';

/* ============ Stock Report (Inventory -> Stock Reports) ============
   Read-only — every Item Master item, its Current Stock Level (from
   Stock Transactions, see stockAvailable() above) and its Reorder Level
   side by side, so it's obvious at a glance which items need reordering.
   Not a saved/editable record of its own, so it isn't one of MODULES —
   just a plain computed view + a PDF export, wired into EXTRA_NAV. */
export function stockReportRows() {
  const grn = grnStockLines();
  return collRead('items')
    .filter((it) => !ASSET_ITEM_CATS.includes(it.cat))
    .slice()
    .sort((a, b) => (a.code || '').localeCompare(b.code || ''))
    .map((it) => {
      const current = stockAvailable(it.name);
      const reorder = it.reorder != null && it.reorder !== '' ? +it.reorder : null;
      const up = stockUnitPrice(it);
      const received = grn.filter((l) => l.item === it.name).reduce((s, l) => s + l.qty, 0);
      return {
        code: it.code || '',
        desc: it.name || '',
        cat: it.cat || '',
        unit: it.unit || '',
        current,
        reorder,
        received,
        price: up ? up.price : null,
        cur: up ? up.cur : '',
        priceSrc: up ? up.src : '',
        value: up && current != null ? current * up.price : null,
        low: current != null && reorder != null && current <= reorder,
      };
    });
}
// Stock value added up per currency, e.g. "PKR 120,000.00 · USD 450.00".
export function stockValueTotals(rows) {
  const by = {};
  rows.forEach((r) => {
    if (r.value != null && r.value > 0) {
      const k = r.cur || '—';
      by[k] = (by[k] || 0) + r.value;
    }
  });
  const parts = Object.keys(by)
    .sort()
    .map((k) => (k === '—' ? '' : k + ' ') + fmt(by[k]));
  return parts.length ? parts.join(' · ') : '—';
}

export function stockReportPdf() {
  const rows = stockReportRows();
  if (!rows.length) return toast('No items to report.', 'err');
  const doc = new PdfDoc({ landscape: true });
  doc.header('STOCK REPORT', 'As of ' + today() + ' — total stock value: ' + stockValueTotals(rows));
  doc.table(
    [
      'Item No.',
      'Item Description',
      'Category',
      'UoM',
      'Received (GRN)',
      'Current Stock Level',
      'Unit Price',
      'Stock Value',
      'Reorder Level',
    ],
    rows.map((r) => [
      r.code,
      r.desc,
      r.cat,
      r.unit,
      r.received ? fmt(r.received) : '—',
      r.current == null ? 'N/A' : fmt(r.current),
      r.price == null ? '—' : (r.cur ? r.cur + ' ' : '') + fmt(r.price),
      r.value == null ? '—' : (r.cur ? r.cur + ' ' : '') + fmt(r.value),
      r.reorder == null ? '—' : fmt(r.reorder),
    ]),
  );
  doc.out('Stock-Report-' + today());
}
