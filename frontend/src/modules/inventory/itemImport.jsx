import { show } from '../../ui/show.jsx';
import { api, editId, modKey } from '../core/auth.js';
import { csvParseText, fmtInt, jlOne } from '../core/jobLocations.jsx';
import { formBusy } from '../core/moduleScreen.jsx';
import { MODULES } from '../core/modules.jsx';
import { renderListOnly } from '../core/recordModals.jsx';
import { recPull } from '../core/records.jsx';
import { render } from '../core/router.jsx';
import { closeModal, openModal, toast } from '../core/storage.jsx';

/* ============ Item Master -> Upload CSV ============
   The file is read here and shown first; the server (routes/itemImport.js)
   says which rows are new, repeated in the file, or already in Item Master,
   gives the new ones their item codes and saves them. */

// Column headings (letters only) -> Item Master field.
const HEADS = {
  name: ['description', 'itemdescription', 'itemname', 'item', 'name'],
  manuf: ['manufacturer', 'make', 'brand'],
  model: ['modelno', 'model', 'modelnumber'],
  cat: ['category'],
  unit: ['uom', 'unit', 'unitofmeasure'],
  reorder: ['reorderlevel', 'reorder'],
  curr: ['currency'],
  cost: ['itemprice', 'price', 'unitprice', 'cost'],
  loc: ['defaultlocation', 'location'],
  notes: ['notes', 'note', 'remarks'],
};
const PICKS = { cat: 'Category', unit: 'UoM', curr: 'Currency' },
  NUMS = { reorder: 'Reorder level', cost: 'Item Price' };
const headOf = (h) =>
  String(h || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
// A cell with only a dash in it is an empty one.
const cellOf = (v) => {
  const s = String(v == null ? '' : v).trim();
  return /^[-\u2010-\u2015\u2212]+$/.test(s) ? '' : s;
};

/* Rows of the file -> { rows, problems: [{line, name, why}], ignored: [headings] }.
   A value that the form's own lists do not offer is reported, not saved:
   the form could not show it, and the next edit would lose it. */
export function itemRowsOf(table) {
  const top = table.findIndex((cells) => cells.some((c) => String(c).trim() !== ''));
  if (top < 0) throw new Error('The file is empty.');
  const col = {},
    ignored = [];
  table[top].forEach((h, i) => {
    const key = Object.keys(HEADS).find((k) => col[k] === undefined && HEADS[k].includes(headOf(h)));
    if (key) col[key] = i;
    else if (jlOne(h)) ignored.push(jlOne(h));
  });
  if (col.name === undefined)
    throw new Error('There is no "Description" column. The first row of the file must have the column headings.');
  const offered = (k) => MODULES.items.fields.find((f) => f.k === k).o;
  const rows = [],
    problems = [];
  table.slice(top + 1).forEach((cells, i) => {
    const r = {},
      why = [];
    Object.keys(HEADS).forEach((k) => {
      const v = col[k] === undefined ? '' : cellOf(cells[col[k]]);
      r[k] = k === 'notes' ? v : jlOne(v);
    });
    if (!Object.values(r).some(Boolean)) return;
    if (!r.name) why.push('no Description');
    Object.keys(PICKS).forEach((k) => {
      if (!r[k]) return;
      const hit = offered(k).find((o) => o.toLowerCase() === r[k].toLowerCase());
      if (hit) r[k] = hit;
      else why.push(PICKS[k] + ' "' + r[k] + '" is not in the list');
    });
    Object.keys(NUMS).forEach((k) => {
      if (!r[k]) return;
      const n = r[k].replace(/,/g, '');
      if (/^\d*\.?\d+$/.test(n)) r[k] = n;
      else why.push(NUMS[k] + ' "' + r[k] + '" is not a number');
    });
    if (why.length) problems.push({ line: top + i + 2, name: r.name, why: why.join('; ') });
    else rows.push(r);
  });
  return { rows, problems, ignored };
}

export let ITI = null; // {file, rows, problems, ignored, every, sum}
export function itemImportOpen() {
  ITI = null;
  document.getElementById('itemimport-file').value = '';
  itemImportErr('');
  itemImportDraw();
  openModal('itemimportmodal');
}
function itemImportErr(msg) {
  const el = document.getElementById('itemimport-err');
  el.textContent = msg;
  el.style.display = msg ? 'block' : 'none';
}
const send = (dryRun) =>
  api('/api/item-import', {
    method: 'POST',
    body: JSON.stringify({ rows: ITI.rows, every: ITI.every, dryRun }),
    busy: dryRun ? 'Checking the file…' : 'Adding the items…',
  });
export async function itemImportFile(ev) {
  const f = ev.target.files[0];
  ITI = null;
  itemImportErr('');
  itemImportDraw();
  if (!f) return;
  try {
    if (!/\.(csv|txt)$/i.test(f.name)) throw new Error('Choose a .csv file (in Excel: File → Save As → CSV).');
    const bytes = await f.arrayBuffer();
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (e) {
      text = new TextDecoder('windows-1252').decode(bytes); // Excel's plain "CSV"
    }
    const got = { file: f.name, every: false, ...itemRowsOf(csvParseText(text, true)) };
    if (!got.rows.length && !got.problems.length) throw new Error('The file has no items under its headings.');
    ITI = got;
    await itemImportCheck();
  } catch (e) {
    ITI = null;
    itemImportErr(e.message || 'Could not read the file.');
  }
  itemImportDraw();
}
async function itemImportCheck() {
  ITI.sum = ITI.rows.length ? await send(true) : { status: [], added: 0, repeats: 0, exists: 0 };
}
export async function itemImportEvery(on) {
  const was = ITI.every;
  ITI.every = on;
  itemImportErr('');
  try {
    await itemImportCheck();
  } catch (e) {
    ITI.every = was;
    itemImportErr(e.message);
  }
  itemImportDraw();
}
export async function itemImportRun() {
  const go = document.getElementById('itemimport-go');
  if (!ITI || go.disabled) return;
  go.disabled = true;
  itemImportErr('');
  try {
    const r = await send(false);
    closeModal('itemimportmodal');
    ITI = null;
    toast(fmtInt(r.added) + ' item(s) added to Item Master' + (r.added ? codesOf(r) : '') + '.');
    await recPull('items', true);
    if (modKey() !== 'items') return;
    // what is being typed in the form above the list stays
    if (editId || formBusy()) renderListOnly();
    else render();
  } catch (e) {
    itemImportErr(e.message);
    itemImportDraw();
  }
}
// The item codes given: "ITM-26/004 to ITM-26/097", or the only one.
const codesOf = (r) => ' (' + r.first + (r.added > 1 ? ' to ' + r.last : '') + ')';
const STATUS = { new: ['g', 'New'], repeat: ['a', 'Repeated'], exists: ['', 'Already there'] };
export function itemImportDraw() {
  const go = document.getElementById('itemimport-go'),
    n = ITI && ITI.sum ? ITI.sum.added : 0;
  go.disabled = !n;
  go.textContent = n ? 'Add ' + fmtInt(n) + ' item' + (n === 1 ? '' : 's') : 'Add items';
  const body = document.getElementById('itemimport-body');
  if (!ITI || !ITI.sum) return show(body, null);
  const { rows, problems, ignored, every, sum } = ITI;
  show(
    body,
    <>
      <div style={{ fontSize: '13px' }}>
        {fmtInt(rows.length + problems.length)}
        {' rows in the file · '}
        <b>{fmtInt(sum.added)}</b>
        {' new' + (sum.added ? codesOf(sum) : '')}
        {sum.repeats ? ' · ' + fmtInt(sum.repeats) + ' repeated' : null}
        {sum.exists ? ' · ' + fmtInt(sum.exists) + ' already in Item Master' : null}
      </div>
      {sum.repeats || every ? (
        <label style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', margin: '10px 0 0', fontSize: '12.5px' }}>
          <input
            type="checkbox"
            id="itemimport-every"
            style={{ width: 'auto', marginTop: '2px' }}
            checked={every}
            onChange={(event) => itemImportEvery(event.currentTarget.checked)}
          />
          <span>
            Add repeated rows as separate items too
            <span className="hint" style={{ display: 'block' }}>
              Stock is counted by description, so items with the same description share one stock quantity.
            </span>
          </span>
        </label>
      ) : null}
      {ignored.length ? (
        <div className="hint" style={{ marginTop: '8px' }}>
          {'Columns not used: '}
          {ignored.join(', ')}
        </div>
      ) : null}
      {problems.length ? (
        <div style={{ color: '#B42318', fontSize: '12.5px', marginTop: '10px' }}>
          <b>{fmtInt(problems.length) + ' row(s) will not be added. Correct them in the file and upload it again:'}</b>
          <ul style={{ margin: '4px 0 0 18px', padding: '0', maxHeight: '120px', overflow: 'auto' }}>
            {problems.map((p) => (
              <li key={p.line}>{'Row ' + p.line + (p.name ? ' (' + p.name + ')' : '') + ': ' + p.why}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {rows.length ? (
        <div className="tblwrap" style={{ marginTop: '12px', maxHeight: '42vh', overflow: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Description</th>
                <th>Manufacturer</th>
                <th>Model No.</th>
                <th>Category</th>
                <th>UoM</th>
                <th className="num">Reorder level</th>
                <th className="num">Item Price</th>
                <th>Default location</th>
                <th>Notes</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} style={sum.status[i] === 'new' ? undefined : { opacity: 0.6 }}>
                  <td>{r.name}</td>
                  <td>{r.manuf}</td>
                  <td>{r.model}</td>
                  <td>{r.cat}</td>
                  <td>{r.unit}</td>
                  <td className="num">{r.reorder}</td>
                  <td className="num">{r.cost ? (r.curr + ' ' + r.cost).trim() : r.curr}</td>
                  <td>{r.loc}</td>
                  <td>{r.notes}</td>
                  <td>
                    <span className={'pill ' + STATUS[sum.status[i]][0]}>{STATUS[sum.status[i]][1]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>,
  );
}
