import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { esc } from '../core/storage.jsx';
import { CRM_EQUIPMENT, coll } from '../crm/services.jsx';
import { selxId } from '../core/searchSelect.jsx';
import { renderModule } from '../core/moduleScreen.jsx';
import { plGrid } from './contracts.jsx';
import { wlRefresh } from '../procurement/purchaseOrderLines.jsx';

export function plRefresh() {
  renderModule._lk = true;
  const z = document.getElementById('pl-zone');
  if (z) show(z, plGrid(null));
}
/* ============ work order line grid ============================
   Same columns as the work-order entry screen:
     SNo | Line No | Equipment Description | Category | Cost Center |
     Services | UOM | Quantity
   Cost Center is the contract line's Equipment, filled in when the
   Line No is picked.
   On the printed sheet (woPdf) one row becomes one numbered block
   under "Description of Goods and Services":
     Category ........................ UOM   Quantity   (bold line)
     Equipment Description                              (bracket note)
     Services                                           (criteria line)
   ============================================================= */
export let WL = [{}];
export const WO_UOM = ['', 'End', 'Joint', 'Each', 'AU', 'Set', 'Lot', 'Trip', 'Day', 'Hour', 'Meter', 'Foot', 'KM', 'Ton'];
/* A line saved before Cost Center was filled from the contract kept the
   contract's Equipment in its own column. */
export function wlCc(l) {
  return (l && (l.cc || l.equip)) || '';
}
export function wlGrid(rec) {
  const CL = woContractLines();
  const uomOpts = (sel) =>
    (sel && !WO_UOM.includes(sel) ? WO_UOM.concat([sel]) : WO_UOM).map((u, i) => (
      <option key={i} selected={u === (sel || '')}>
        {u}
      </option>
    ));
  return (
    <>
      <div style={{ margin: '14px 0 4px', fontWeight: '700', fontSize: '13px' }}>
        {'Work order lines '}
        <span style={{ fontWeight: '400', color: 'var(--faint,#98A2B3)', fontSize: '12px', marginLeft: '10px' }}>
          Category, Equipment Description and Services print as the three description lines
        </span>
      </div>
      <div className="tblwrap">
        <table>
          <thead>
            <tr>
              <th style={{ width: '34px' }}>SNo</th>
              <th style={{ width: '110px' }}>Line No</th>
              <th style={{ width: '170px' }}>Equipment Description</th>
              <th style={{ width: '170px' }}>Category</th>
              <th style={{ width: '150px' }}>Cost Center</th>
              <th style={{ width: '190px' }}>Services</th>
              <th style={{ width: '80px' }}>UOM</th>
              <th style={{ width: '80px' }} className="num">
                Quantity
              </th>
              <th style={{ width: '30px' }} />
            </tr>
          </thead>
          <tbody>
            {WL.map((l, i) => (
              <tr key={i}>
                <td className="num">{i + 1}</td>
                <td>
                  {CL ? (
                    selxId(
                      'wl-line-' + i,
                      l.lineno || '',
                      CL.map((x) => ({ id: String(x.code), label: x.code + ' — ' + (x.desc || ''), short: String(x.code) })),
                      (v) => wlLinePick(i, v),
                      '—',
                    )
                  ) : (
                    <input
                      defaultValue={l.lineno || ''}
                      readOnly
                      title="Choose a Contract No first"
                      style={{ background: 'var(--card2,#f3f4f6)', cursor: 'default' }}
                    />
                  )}
                </td>
                <td>
                  <textarea
                    defaultValue={l.eqdesc || ''}
                    rows="2"
                    onInput={(event) => (WL[i].eqdesc = event.currentTarget.value)}
                  />
                </td>
                <td>
                  <input defaultValue={l.cat || ''} onInput={(event) => (WL[i].cat = event.currentTarget.value)} />
                </td>
                <td>
                  <input
                    defaultValue={str(wlCc(l))}
                    title={"The contract line's Equipment, filled in from the Line No"}
                    onInput={(event) => (WL[i].cc = event.currentTarget.value)}
                  />
                </td>
                <td>
                  <textarea defaultValue={l.svc || ''} rows="2" onInput={(event) => (WL[i].svc = event.currentTarget.value)} />
                </td>
                <td>
                  <select onChange={(event) => (WL[i].uom = event.currentTarget.value)}>{uomOpts(l.uom)}</select>
                </td>
                <td>
                  <input
                    type="number"
                    step="0.01"
                    className="num"
                    defaultValue={l.qty || ''}
                    onInput={(event) => (WL[i].qty = event.currentTarget.value)}
                  />
                </td>
                <td>
                  <button
                    className="del"
                    onClick={() => {
                      WL.splice(i, 1);
                      wlRefresh();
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
      <div style={{ marginTop: '8px' }}>
        <button
          className="btn small"
          onClick={() => {
            WL.push({});
            wlRefresh();
          }}
        >
          + Add line
        </button>
      </div>
      <div className="hint" style={{ marginTop: '6px' }}>
        {WL.filter((l) => l.cat || l.svc || l.qty).length}
        {' line(s). Saved with the work order — use "Update record" to store changes.'}
      </div>
    </>
  );
}
/* Line No comes from the chosen contract's price list: the list shows
   "Item code — Item Description", the cell keeps just the code, and the
   pick fills Cost Center (the contract line's Equipment), Category (the
   Item Description), Services (the Standard) and UOM from that line. With no contract chosen it
   stays the plain 1-50 number it always was. */
export function woContractLines() {
  const ce = document.getElementById('f-contract');
  const no = ce ? String(ce.value || '') : '';
  if (!no) return null;
  const c = coll('contracts').find((r) => String(r.no) === no);
  return c ? (c.pricelist || []).filter((l) => l && l.code) : null;
}
export function wlLinePick(i, code) {
  const l = (woContractLines() || []).find((x) => String(x.code) === String(code));
  WL[i].lineno = code || '';
  if (l) {
    const eq = ((typeof CRM_EQUIPMENT !== 'undefined' && CRM_EQUIPMENT) || []).find(
      (x) => l.equipId && String(x.id) === String(l.equipId),
    );
    WL[i].cc = (eq && eq.name) || l.eqName || '';
    WL[i].cat = l.desc || '';
    WL[i].svc = l.stdName || '';
    WL[i].uom = l.unit || '';
  }
  wlRefresh();
}

/* Other files change these through here: an import is read-only. */
export function set_WL(v) {
  return (WL = v);
}
