import { show } from '../../ui/show.jsx';
import { on, str } from '../../ui/dom.js';
import { fmt } from '../core/storage.jsx';
import { coll, collRead } from '../crm/services.jsx';
import { renderModule } from '../core/moduleScreen.jsx';

/* ---- quotation line grid ---- */
export let QL = [{}];
export function qlTotals(rec) {
  const vat = +(document.getElementById('f-vat') ? document.getElementById('f-vat').value : (rec && rec.vat) || 0) || 0;
  let sub = 0;
  QL.forEach((l) => {
    sub += qlLineTotal(l);
  });
  const vamt = (sub * vat) / 100;
  return { sub, vat, vamt, grand: sub + vamt };
}
export function qlLineTotal(l) {
  const q = +l.qty || 0,
    p = +l.price || 0,
    d = +l.disc || 0;
  return q * p * (1 - d / 100);
}
export function qlGrid(rec) {
  const svc = collRead('services');
  const itemOpts = (
    <>
      {svc.map((x, i) => (
        <option key={i} value={str(x.name)}>
          {(x.code ? x.code + ' · ' : '') +
            (x.cat || 'Service') +
            (x.price ? ' — ' + x.price + ' ' + (x.cur || '') + '/' + (x.unit || '') : '')}
        </option>
      ))}
      {collRead('items').map((x, i) => (
        <option key={i} value={str(x.name)}>
          {(x.code ? x.code + ' · ' : '') + 'Inventory item'}
        </option>
      ))}
    </>
  );
  const t = qlTotals(rec);
  const cur = document.getElementById('f-cur') ? document.getElementById('f-cur').value : (rec && rec.cur) || 'AED';
  return (
    <>
      <div style={{ margin: '14px 0 4px', fontWeight: '700', fontSize: '13px' }}>
        {'Line items '}
        <button
          className="btn ghost small"
          style={{ marginLeft: '8px' }}
          onClick={() => {
            QL.push({});
            qlRefresh();
          }}
        >
          + Add line
        </button>
        <span style={{ fontWeight: '400', color: 'var(--faint,#98A2B3)', fontSize: '12px', marginLeft: '10px' }}>
          {'Type to search the Service Catalogue & Item Master — rates auto-fill'}
        </span>
      </div>
      <div className="tblwrap">
        <table>
          <thead>
            <tr>
              <th style={{ width: '26px' }}>#</th>
              <th>Item / service description</th>
              <th style={{ width: '70px' }}>Qty</th>
              <th style={{ width: '70px' }}>Unit</th>
              <th style={{ width: '100px' }}>Unit price</th>
              <th style={{ width: '70px' }}>Disc %</th>
              <th style={{ width: '110px' }} className="num">
                Line total
              </th>
              <th style={{ width: '30px' }} />
            </tr>
          </thead>
          <tbody>
            {QL.map((l, i) => (
              <tr key={i}>
                <td className="num">{i + 1}</td>
                <td>
                  <input
                    list="dl-items"
                    style={{ width: '100%' }}
                    defaultValue={l.desc || ''}
                    onInput={(event) => (QL[i].desc = event.currentTarget.value)}
                    ref={on('change', (event) => qlPickItem(i, event.currentTarget.value))}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    step="0.01"
                    defaultValue={l.qty || ''}
                    onInput={(event) => {
                      QL[i].qty = event.currentTarget.value;
                      qlRefreshTotals();
                    }}
                  />
                </td>
                <td>
                  <input
                    defaultValue={l.unit || ''}
                    onInput={(event) => (QL[i].unit = event.currentTarget.value)}
                    placeholder="ea"
                  />
                </td>
                <td>
                  <input
                    type="number"
                    step="0.01"
                    defaultValue={l.price || ''}
                    onInput={(event) => {
                      QL[i].price = event.currentTarget.value;
                      qlRefreshTotals();
                    }}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    step="0.01"
                    defaultValue={l.disc || ''}
                    onInput={(event) => {
                      QL[i].disc = event.currentTarget.value;
                      qlRefreshTotals();
                    }}
                  />
                </td>
                <td className="num" id={`ql-lt-${i}`}>
                  {fmt(qlLineTotal(l))}
                </td>
                <td>
                  <button
                    className="del"
                    onClick={() => {
                      QL.splice(i, 1);
                      qlRefresh();
                    }}
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <datalist id="dl-items">{itemOpts}</datalist>
      <div className="kpis" style={{ marginTop: '10px' }} id="ql-tot">
        {qlTotHtml(t, cur)}
      </div>
    </>
  );
}
export function qlTotHtml(t, cur) {
  return (
    <>
      <div className="kpi">
        <span>Subtotal</span>
        <b>
          {fmt(t.sub)} {cur}
        </b>
      </div>
      <div className="kpi">
        <span>
          {'VAT '}
          {t.vat}%
        </span>
        <b>{fmt(t.vamt)}</b>
      </div>
      <div className="kpi">
        <span>Grand total</span>
        <b>
          {fmt(t.grand)} {cur}
        </b>
      </div>
    </>
  );
}
export function qlRefresh() {
  renderModule._lk = true;
  const z = document.getElementById('ql-zone');
  if (z) show(z, qlGrid(null));
}
export function qlRefreshTotals() {
  QL.forEach((l, i) => {
    const el = document.getElementById('ql-lt-' + i);
    if (el) el.textContent = fmt(qlLineTotal(l));
  });
  const t = qlTotals(null);
  const cur = document.getElementById('f-cur') ? document.getElementById('f-cur').value : 'AED';
  const z = document.getElementById('ql-tot');
  if (z) show(z, qlTotHtml(t, cur));
}
export function qlPickItem(i, name) {
  const sv = coll('services').find((x) => x.name === name);
  if (sv) {
    if (sv.unit && !QL[i].unit) QL[i].unit = sv.unit;
    if (sv.price && !QL[i].price) QL[i].price = sv.price;
    if (sv.code) QL[i].svc = sv.code;
    const curEl = document.getElementById('f-cur');
    if (sv.cur && curEl && !curEl.value) curEl.value = sv.cur;
    qlRefresh();
    qlRefreshTotals();
    return;
  }
  const it = coll('items').find((x) => x.name === name);
  if (!it) return;
  if (it.unit && !QL[i].unit) QL[i].unit = it.unit;
  if (it.cost && !QL[i].price) QL[i].price = it.cost;
  qlRefresh();
  qlRefreshTotals();
}

/* Other files change these through here: an import is read-only. */
export function set_QL(v) {
  return (QL = v);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  document.addEventListener('input', (e) => {
    if (e.target && (e.target.id === 'f-vat' || e.target.id === 'f-cur')) qlRefreshTotals();
  });
}
