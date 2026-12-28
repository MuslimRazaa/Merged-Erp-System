import { Fragment } from 'react';
import { show } from '../../ui/show.jsx';
import { css, on, str } from '../../ui/dom.js';
import { esc, toast, today } from '../core/storage.jsx';
import { api } from '../core/auth.js';
import {
  CRM_QT_STATUSES,
  CRM_QUOTATIONS,
  crmFilterQuotations,
  crmMoney,
  crmQtSelectStyle,
  crmQtStatsRender,
  set_CRM_QUOTATIONS,
} from './quotations.jsx';
import { buildXlsxBlob, dlXlsx } from '../core/export.js';

/* ================= CRM: Quotation Report =================
   One row per Service (Equipment) + Category (Standard) + Sub Category
   (Item Description) that appears on any quotation line, with the clients
   it was quoted to. Built from the same /api/crm/quotations list the
   Quotations screen uses (it carries every line), so nothing new on the
   server. Only each quotation's current Rev is counted. */
export let QTR = { q: '', svc: '', cat: '', client: '', status: '', from: '', to: '' };
export async function renderCrmQtReport() {
  const c = document.getElementById('content');
  show(
    c,
    <>
      <div className="kpis" id="qtr-kpis" />
      <div className="card">
        <div className="card-h">
          Quotation Report
          <span className="hint" style={{ fontWeight: '400' }}>
            {
              ' — every Service · Category · Sub Category quoted, with the unit price quoted to each client (latest quotation; green = Won)'
            }
          </span>
          <span style={{ marginLeft: 'auto' }}>
            <button className="btn ghost" onClick={() => qtrXlsx()}>
              ↓ Excel
            </button>
          </span>
        </div>
        <div className="card-b">
          <div id="qtr-filters" />
          <div className="tblwrap" id="qtr-table">
            <div className="empty">Loading…</div>
          </div>
        </div>
      </div>
    </>,
  );
  try {
    set_CRM_QUOTATIONS(await api('/api/crm/quotations'));
    qtrFilters();
    qtrRefresh();
  } catch (e) {
    const t = document.getElementById('qtr-table');
    if (t)
      show(
        t,
        <div className="empty">
          {'Failed to load: '}
          {e.message}
        </div>,
      );
  }
}
export const qtrSvc = (it) => it.equipmentName || '',
  qtrCat = (it) => it.standardName || '',
  qtrSub = (it) => it.itemDescription || '';
export function qtrFilters() {
  const z = document.getElementById('qtr-filters');
  if (!z) return;
  const lines = CRM_QUOTATIONS.flatMap((r) => r.items || []);
  const uniq = (a) => [...new Set(a.filter(Boolean))].sort((x, y) => x.localeCompare(y));
  const svcs = uniq(lines.map(qtrSvc));
  if (QTR.svc && !svcs.includes(QTR.svc)) QTR.svc = '';
  const cats = uniq(lines.filter((it) => !QTR.svc || qtrSvc(it) === QTR.svc).map(qtrCat));
  if (QTR.cat && !cats.includes(QTR.cat)) QTR.cat = '';
  const clients = uniq(CRM_QUOTATIONS.map((r) => r.customerName));
  const statuses = CRM_QT_STATUSES.concat(uniq(CRM_QUOTATIONS.map((r) => r.status)).filter((s) => !CRM_QT_STATUSES.includes(s)));
  const ctl = 'padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:#fff';
  const opt = (v, label, cur) => (
    <option value={str(v)} selected={v === cur}>
      {label}
    </option>
  );
  const lab = (t, inner, extra) => (
    <label className="hint" style={css(`display:flex;flex-direction:column;gap:3px;margin:0;${extra || ''}`)}>
      {t}
      {inner}
    </label>
  );
  const sel = (key, all, list, w) => (
    <select
      style={css(`${ctl};max-width:${w || 220}px`)}
      onChange={(event) => {
        QTR[key] = event.currentTarget.value;
        if (key === 'svc') qtrFilters();
        qtrRefresh();
      }}
    >
      {opt('', all, QTR[key])}
      {list.map((v, i) => (
        <Fragment key={i}>{opt(v, v, QTR[key])}</Fragment>
      ))}
    </select>
  );
  show(
    z,
    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '12px' }}>
      {lab(
        'Search',
        <input
          type="search"
          id="qtr-q"
          style={css(ctl)}
          placeholder="Service, category, description, client, quotation no."
          defaultValue={str(QTR.q)}
          onInput={(event) => {
            QTR.q = event.currentTarget.value;
            qtrRefresh();
          }}
        />,
        'flex:1;min-width:220px',
      )}
      {lab('Service', sel('svc', 'All services', svcs))}
      {lab('Category', sel('cat', 'All categories', cats))}
      {lab('Client', sel('client', 'All clients', clients))}
      {lab('Status', sel('status', 'All statuses', statuses, 150))}
      {lab(
        'From',
        <input
          type="date"
          style={css(ctl)}
          defaultValue={str(QTR.from)}
          ref={on('change', (event) => {
            QTR.from = event.currentTarget.value;
            qtrRefresh();
          })}
        />,
      )}
      {lab(
        'To',
        <input
          type="date"
          style={css(ctl)}
          defaultValue={str(QTR.to)}
          ref={on('change', (event) => {
            QTR.to = event.currentTarget.value;
            qtrRefresh();
          })}
        />,
      )}
      <button
        className="btn ghost small"
        onClick={() => {
          QTR = { q: '', svc: '', cat: '', client: '', status: '', from: '', to: '' };
          qtrFilters();
          qtrRefresh();
        }}
      >
        Clear
      </button>
    </div>,
  );
}
export function qtrRows() {
  const f = QTR,
    q = (f.q || '').trim().toLowerCase();
  const qts = CRM_QUOTATIONS.filter(
    (r) =>
      (!f.status || r.status === f.status) &&
      (!f.client || r.customerName === f.client) &&
      (!f.from || (r.quotationDate || '') >= f.from) &&
      (!f.to || (r.quotationDate || '') <= f.to),
  );
  const map = new Map();
  qts.forEach((r) =>
    (r.items || []).forEach((it) => {
      const svc = qtrSvc(it),
        cat = qtrCat(it),
        sub = qtrSub(it);
      if (!svc && !cat && !sub) return;
      if ((f.svc && svc !== f.svc) || (f.cat && cat !== f.cat)) return;
      const key = svc + '\u0001' + cat + '\u0001' + sub;
      let g = map.get(key);
      if (!g) {
        g = { svc, cat, sub, clients: new Map(), qtns: new Map() };
        map.set(key, g);
      }
      const cn = r.customerName || '—';
      let cl = g.clients.get(cn);
      if (!cl) {
        cl = { name: cn, qtns: new Map(), prices: [] };
        g.clients.set(cn, cl);
      }
      cl.qtns.set(r.id, { no: r.quotationNo || '#' + r.id, status: r.status });
      g.qtns.set(r.id, { no: r.quotationNo || '', status: r.status });
      if (it.rate != null && it.rate !== '')
        cl.prices.push({
          cur: r.currency || '',
          rate: +it.rate || 0,
          date: r.quotationDate || '',
          id: +r.id || 0,
          no: r.quotationNo || '#' + r.id,
          status: r.status,
        });
    }),
  );
  let rows = [...map.values()];
  if (q)
    rows = rows.filter((g) =>
      [g.svc, g.cat, g.sub, ...g.clients.keys(), ...[...g.qtns.values()].map((x) => x.no)].some((v) =>
        String(v || '')
          .toLowerCase()
          .includes(q),
      ),
    );
  const cmp = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  return rows.sort((a, b) => cmp(a.svc, b.svc) || cmp(a.cat, b.cat) || cmp(a.sub, b.sub));
}
// A cell is the UNIT PRICE (rate) that client was quoted for that line, per
// currency. Quoted more than once: the latest quotation's rate is shown
// (by quotation date, then newest record), with any different earlier
// rates under it in grey. Green = the shown price is from a Won quotation.
export function qtrClientPrice(cl) {
  const by = {};
  cl.prices.forEach((p) => {
    (by[p.cur] = by[p.cur] || []).push(p);
  });
  const out = {};
  Object.keys(by).forEach((c) => {
    const list = by[c].sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id - a.id);
    const last = list[0];
    out[c] = {
      rate: last.rate,
      won: last.status === 'Won',
      earlier: [
        ...new Set(
          list
            .slice(1)
            .map((p) => p.rate)
            .filter((r) => r !== last.rate),
        ),
      ],
    };
  });
  return out;
}
export const qtrMoneyC = (c, n) => (c ? c + ' ' : '') + crmMoney(n);
export function qtrClientCols(rows) {
  const s = new Set();
  rows.forEach((g) => g.clients.forEach((_, n) => s.add(n)));
  return [...s].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}
// lowest - highest of the prices shown in the row, per currency
export function qtrRange(g) {
  const by = {};
  g.clients.forEach((cl) => {
    const p = qtrClientPrice(cl);
    Object.keys(p).forEach((c) => {
      (by[c] = by[c] || []).push(p[c].rate);
    });
  });
  return Object.keys(by)
    .sort()
    .map((c) => {
      const lo = Math.min(...by[c]),
        hi = Math.max(...by[c]);
      return lo === hi ? qtrMoneyC(c, lo) : qtrMoneyC(c, lo) + ' – ' + crmMoney(hi);
    });
}
export function qtrRefresh() {
  const rows = qtrRows(),
    cols = qtrClientCols(rows);
  const qset = new Set(),
    wset = new Set();
  rows.forEach((g) =>
    g.qtns.forEach((x, id) => {
      qset.add(id);
      if (x.status === 'Won') wset.add(id);
    }),
  );
  const k = document.getElementById('qtr-kpis');
  if (k)
    show(
      k,
      <>
        <div className="kpi">
          <span>Service lines</span>
          <b>{rows.length}</b>
        </div>
        <div className="kpi">
          <span>Quotations</span>
          <b>{qset.size}</b>
        </div>
        <div className="kpi">
          <span>Clients</span>
          <b>{cols.length}</b>
        </div>
        <div className="kpi">
          <span>Won quotations</span>
          <b>{wset.size}</b>
        </div>
      </>,
    );
  const t = document.getElementById('qtr-table');
  if (!t) return;
  if (!rows.length) {
    show(
      t,
      <div className="empty">{CRM_QUOTATIONS.length ? 'No quoted services match these filters.' : 'No quotations yet.'}</div>,
    );
    return;
  }
  const dash = <span className="qtr-none">—</span>;
  const cell = (cl) => {
    if (!cl) return <td className="num qtr-amt">{dash}</td>;
    const p = qtrClientPrice(cl),
      cs = Object.keys(p).sort();
    if (!cs.length) return <td className="num qtr-amt">{dash}</td>;
    const won = cs.some((c) => p[c].won);
    const tip =
      cl.name +
      ': ' +
      cl.prices
        .slice()
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .map((x) => x.no + ' ' + qtrMoneyC(x.cur, x.rate) + ' (' + (x.status || '—') + ')')
        .join(', ');
    return (
      <td className={`num qtr-amt${won ? ' won' : ''}`} title={tip}>
        {cs.map((c, i) => (
          <Fragment key={i}>
            <div>{qtrMoneyC(c, p[c].rate)}</div>
            {p[c].earlier.length ? (
              <div className="qtr-old">
                {'earlier '}
                {p[c].earlier.slice(0, 2).map(crmMoney).join(', ')}
                {p[c].earlier.length > 2 ? '…' : null}
              </div>
            ) : null}
          </Fragment>
        ))}
      </td>
    );
  };
  const fix = (i, txt, cls) => <th className={`qtr-fix qtr-f${i}${cls ? ` ${cls}` : ''}`}>{txt}</th>;
  show(
    t,
    <table className="qtr-tbl">
      <thead>
        <tr>
          {fix(0, '#')}
          {fix(1, 'Service')}
          {fix(2, 'Category')}
          {fix(3, 'Sub Category (Description)', 'qtr-edge')}
          {cols.map((n, i) => (
            <th key={i} className="num qtr-cli" title={n}>
              {n}
            </th>
          ))}
          <th className="num qtr-tot">Price range</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((g, i) => (
          <tr key={i}>
            <td className="qtr-fix qtr-f0 hint">{i + 1}</td>
            <td className="qtr-fix qtr-f1">
              <b>{g.svc || dash}</b>
            </td>
            <td className="qtr-fix qtr-f2">{g.cat || dash}</td>
            <td className="qtr-fix qtr-f3 qtr-edge">{g.sub || dash}</td>
            {cols.map((n, i) => (
              <Fragment key={i}>{cell(g.clients.get(n))}</Fragment>
            ))}
            <td className="num qtr-tot">{qtrRange(g).length ? qtrRange(g).map((x, i) => <div key={i}>{x}</div>) : dash}</td>
          </tr>
        ))}
      </tbody>
    </table>,
  );
}
// Excel: same grid. One currency in the whole sheet -> unit prices are real
// numbers (currency in the headers); mixed currencies -> text.
export function qtrXlsx() {
  const rows = qtrRows();
  if (!rows.length) return toast('Nothing to export — no rows match these filters.', 'err');
  const cols = qtrClientCols(rows);
  const curs = new Set();
  rows.forEach((g) => g.clients.forEach((cl) => cl.prices.forEach((p) => curs.add(p.cur))));
  const one = curs.size <= 1 ? [...curs][0] || '' : null;
  const val = (cl) => {
    if (!cl) return '';
    const p = qtrClientPrice(cl),
      cs = Object.keys(p).sort();
    if (!cs.length) return '';
    return one !== null ? Math.round(p[cs[0]].rate * 100) / 100 : cs.map((c) => qtrMoneyC(c, p[c].rate)).join(' + ');
  };
  const suf = one ? ' (' + one + ')' : '';
  const grid = [
    ['#', 'Service', 'Category', 'Sub Category (Description)'].concat(
      cols.map((n) => n + ' — unit price' + suf),
      ['Price range'],
    ),
  ].concat(
    rows.map((g, i) =>
      [i + 1, g.svc, g.cat, g.sub].concat(
        cols.map((n) => val(g.clients.get(n))),
        [qtrRange(g).join(' + ')],
      ),
    ),
  );
  dlXlsx(buildXlsxBlob(grid), 'Quotation-Report-' + today() + '.xlsx');
}
export async function crmQtnQuickDelete(id, quotationNo) {
  if (!confirm('Delete Quotation ' + (quotationNo || '') + '? You can restore it from the Recycle Bin.')) return;
  try {
    await api('/api/crm/quotations/' + id, { method: 'DELETE' });
    toast('Moved to Recycle Bin.', 'ok');
    set_CRM_QUOTATIONS(CRM_QUOTATIONS.filter((r) => r.id !== id));
    crmFilterQuotations();
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function crmQtnStatusChange(id, status, selEl) {
  if (selEl) selEl.setAttribute('style', crmQtSelectStyle(status));
  try {
    await api('/api/crm/quotations/' + id, { method: 'PUT', body: JSON.stringify({ status }) });
    const r = CRM_QUOTATIONS.find((x) => x.id === id);
    if (r) r.status = status;
    crmQtStatsRender();
    toast('Status updated.', 'ok');
  } catch (e) {
    toast(e.message, 'err');
    crmFilterQuotations();
  }
}

/* Other files change these through here: an import is read-only. */
export function set_QTR(v) {
  return (QTR = v);
}
