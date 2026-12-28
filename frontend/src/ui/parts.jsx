import { expT } from '../modules/core/export.js';
import { NAV_ICON, NAV_SVG } from '../modules/core/shell.jsx';

/* The number tiles across the top of a screen: [{ l: label, n: value, warn }] */
export function Kpis({ items }) {
  return (
    <div className="kpis">
      {items.map((x) => (
        <div className="kpi" key={x.l}>
          <span>{x.l}</span>
          <b className={x.warn ? 'warn' : undefined}>{x.n}</b>
        </div>
      ))}
    </div>
  );
}

/* CSV / Excel / PDF of the table inside the element with this id. */
export function ExportButtons({ id, name }) {
  return (
    <>
      <button className="btn ghost small" title="Download CSV" onClick={() => expT(id, name, 'csv')}>
        CSV
      </button>
      <button className="btn ghost small" title="Download Excel" onClick={() => expT(id, name, 'xls')}>
        Excel
      </button>
      <button className="btn ghost small" title="Print / save as PDF" onClick={() => expT(id, name, 'pdf')}>
        PDF
      </button>
    </>
  );
}

export function Icon({ name }) {
  if (!NAV_SVG[name]) return null;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {NAV_SVG[name]}
    </svg>
  );
}

/* A menu entry's icon; anything without one keeps its glyph. */
export function NavIcon({ id, glyph }) {
  return <span className="ic">{NAV_SVG[NAV_ICON[id]] ? <Icon name={NAV_ICON[id]} /> : glyph}</span>;
}
