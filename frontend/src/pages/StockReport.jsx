import { reportPull } from '../modules/inventory/stockLines.js';
import { stockReportPdf, stockReportRows, stockValueTotals } from '../modules/inventory/stockReport.js';
import { fmt } from '../modules/core/storage.jsx';
import { showPage } from '../ui/show.jsx';

const FAINT = { color: 'var(--faint,#98A2B3)' };
const BOLD = { fontWeight: 700 };
const money = (r, n) => (r.cur ? r.cur + ' ' : '') + fmt(n);

function Row({ r }) {
  const level = r.current == null ? FAINT : r.current < 0 ? { color: '#DC2626', fontWeight: 700 } : { fontWeight: 600 };
  return (
    <tr style={r.low ? { background: '#FEF2F2' } : undefined}>
      <td>{r.code}</td>
      <td>{r.desc}</td>
      <td>{r.cat}</td>
      <td>{r.unit}</td>
      <td className="num" style={r.received ? undefined : FAINT}>
        {r.received ? fmt(r.received) : '—'}
      </td>
      <td className="num" style={level}>
        {r.current == null ? 'N/A' : fmt(r.current)}
      </td>
      <td className="num" title={r.priceSrc ? 'Price from ' + r.priceSrc : undefined}>
        {r.price == null ? <span style={FAINT}>—</span> : money(r, r.price)}
      </td>
      <td className="num" style={r.value == null ? FAINT : BOLD}>
        {r.value == null ? '—' : money(r, r.value)}
      </td>
      <td className="num">{r.reorder == null ? '—' : fmt(r.reorder)}</td>
    </tr>
  );
}

function StockReport() {
  const rows = stockReportRows();
  const low = rows.filter((r) => r.low).length;
  return (
    <>
      <div className="kpis">
        <div className="kpi">
          <span>Total Items</span>
          <b>{rows.length}</b>
        </div>
        <div className="kpi">
          <span>At / Below Reorder Level</span>
          <b className={low ? 'warn' : undefined}>{low}</b>
        </div>
        <div className="kpi">
          <span>Total Stock Value</span>
          <b style={{ fontSize: '18px' }}>{stockValueTotals(rows)}</b>
        </div>
      </div>
      <div className="card">
        <div className="card-h">
          Stock Report
          <span className="hint" style={{ fontWeight: 400 }}>
            {' '}
            — current stock per item, from Stock Transactions (a Goods Receipt counts its accepted qty)
          </span>
          <span style={{ marginLeft: 'auto' }}>
            <button className="btn ghost" onClick={() => stockReportPdf()}>
              ↓ Download PDF
            </button>
          </span>
        </div>
        <div className="card-b">
          <div className="tblwrap">
            <table>
              <thead>
                <tr>
                  <th>Item No.</th>
                  <th>Item Description</th>
                  <th>Category</th>
                  <th>UoM</th>
                  <th className="num">Received (GRN)</th>
                  <th className="num">Current Stock Level</th>
                  <th className="num">Unit Price</th>
                  <th className="num">Stock Value</th>
                  <th className="num">Reorder Level</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <Row key={i} r={r} />
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan="9" className="empty">
                      No items in Item Master yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  );
}

export function renderStockReport() {
  // live with the latest Stock Transactions (Goods Receipts included)
  reportPull(['items', 'stockmoves', 'purchaseorders'], 'inv_stock_report', renderStockReport);
  showPage(<StockReport />);
}
