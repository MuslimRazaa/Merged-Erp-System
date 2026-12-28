import { show } from '../../ui/show.jsx';
import { css, str } from '../../ui/dom.js';
import { closeModal, lsGet, lsSet, openModal, toast, P, kvGet } from '../core/storage.jsx';
import { GRN_TYPE, smLineAccepted, smType } from '../core/fields.jsx';
import { api } from '../core/auth.js';
import { showErrEl } from '../hr/payroll.jsx';
import { REC_AT } from '../core/records.jsx';
import { plRefresh } from '../inspection/workOrderLines.jsx';

/* ---------- Service Catalogue: Equipment -> Standard -> Item Description ---------- */
export const CRM_CURRENCIES = [
  ['AED', 'UAE Dirham'],
  ['USD', 'US Dollar'],
  ['PKR', 'Pakistani Rupee'],
  ['SAR', 'Saudi Riyal'],
  ['QAR', 'Qatari Riyal'],
  ['KWD', 'Kuwaiti Dinar'],
  ['BHD', 'Bahraini Dinar'],
  ['OMR', 'Omani Rial'],
  ['EUR', 'Euro'],
  ['GBP', 'British Pound'],
  ['INR', 'Indian Rupee'],
  ['CNY', 'Chinese Yuan'],
  ['JPY', 'Japanese Yen'],
  ['CAD', 'Canadian Dollar'],
  ['AUD', 'Australian Dollar'],
  ['CHF', 'Swiss Franc'],
  ['SGD', 'Singapore Dollar'],
  ['MYR', 'Malaysian Ringgit'],
  ['IDR', 'Indonesian Rupiah'],
  ['THB', 'Thai Baht'],
  ['PHP', 'Philippine Peso'],
  ['VND', 'Vietnamese Dong'],
  ['BDT', 'Bangladeshi Taka'],
  ['LKR', 'Sri Lankan Rupee'],
  ['NPR', 'Nepalese Rupee'],
  ['AFN', 'Afghan Afghani'],
  ['IRR', 'Iranian Rial'],
  ['IQD', 'Iraqi Dinar'],
  ['TRY', 'Turkish Lira'],
  ['EGP', 'Egyptian Pound'],
  ['JOD', 'Jordanian Dinar'],
  ['LBP', 'Lebanese Pound'],
  ['ILS', 'Israeli Shekel'],
  ['ZAR', 'South African Rand'],
  ['NGN', 'Nigerian Naira'],
  ['KES', 'Kenyan Shilling'],
  ['GHS', 'Ghanaian Cedi'],
  ['MAD', 'Moroccan Dirham'],
  ['DZD', 'Algerian Dinar'],
  ['TND', 'Tunisian Dinar'],
  ['LYD', 'Libyan Dinar'],
  ['SDG', 'Sudanese Pound'],
  ['RUB', 'Russian Ruble'],
  ['KZT', 'Kazakhstani Tenge'],
  ['UZS', 'Uzbekistani Som'],
  ['AZN', 'Azerbaijani Manat'],
  ['GEL', 'Georgian Lari'],
  ['UAH', 'Ukrainian Hryvnia'],
  ['PLN', 'Polish Zloty'],
  ['CZK', 'Czech Koruna'],
  ['HUF', 'Hungarian Forint'],
  ['RON', 'Romanian Leu'],
  ['SEK', 'Swedish Krona'],
  ['NOK', 'Norwegian Krone'],
  ['DKK', 'Danish Krone'],
  ['NZD', 'New Zealand Dollar'],
  ['HKD', 'Hong Kong Dollar'],
  ['KRW', 'South Korean Won'],
  ['TWD', 'New Taiwan Dollar'],
  ['BRL', 'Brazilian Real'],
  ['MXN', 'Mexican Peso'],
  ['ARS', 'Argentine Peso'],
  ['CLP', 'Chilean Peso'],
  ['COP', 'Colombian Peso'],
  ['PEN', 'Peruvian Sol'],
];
// Picking one of these on a Quotation swaps the payment-days sentence inside
// the (shared) Terms Template for THIS quotation's PDF only — see
// crmApplyPaymentTermsToHtml() — the saved template itself is untouched.
export const CRM_PAYMENT_TERMS = [
  'Term 60 Days',
  'Term 90 Days',
  'Term 120 Days',
  'Term 150 Days',
  'BALANCE AFTER DELIVERY AND INSPECTION',
  'BALANCE PAYMENT AFTER DELIVERY',
  'DELIVERY AGAINST PAYMENT',
  'Term 30 Days',
  'Term 15 Days',
  'Advance Payment',
  'Term 45 Days',
  'Term 70 Days',
  'SERVICE AGAINST PAYMENT',
];
export let CRM_EQUIPMENT = [],
  CRM_STANDARDS = [],
  CRM_ITEMDESCS = [];
export async function crmLoadCatalogRef() {
  const ref = await api('/api/crm/equipment-catalog');
  CRM_EQUIPMENT = ref.equipment;
  CRM_STANDARDS = ref.standards;
  CRM_ITEMDESCS = ref.itemDescriptions;
}
// Other screens (Contract price list grid) need this same reference data
// but aren't the Service Catalogue page itself, so they can't rely on
// crmLoadCatalogRef() already having run. This lazily kicks off the fetch
// (throttled to once per 15s) and, once it lands, re-renders the price
// list grid so the Equipment/Standard/Item Description dropdowns populate
// without the user having to do anything.
export let CRM_EQUIP_REF_AT = 0;
export function crmEquipRefEnsure() {
  if (Date.now() - CRM_EQUIP_REF_AT < 15000 && CRM_EQUIPMENT.length) return;
  CRM_EQUIP_REF_AT = Date.now();
  crmLoadCatalogRef()
    .then(() => {
      if (document.getElementById('pl-zone')) plRefresh();
    })
    .catch(() => {});
}
// This screen is purely reference data — there's no priced "Service"
// record to save. The modal's job is just letting someone add a missing
// Equipment/Standard/Item Description (each "+ New" saves immediately);
// this list below is a read-only browse of what's on file.
export async function renderCrmServices() {
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h">
        Service Catalogue
        <span className="hint" style={{ fontWeight: '400' }}>
          {' — Equipment → Standard → Item Description reference data'}
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
          <button className="btn ghost" onClick={() => crmOpenServiceImport()}>
            ⇪ Import Equipment Catalog
          </button>
          <button className="btn" onClick={() => crmOpenServiceForm()}>
            + Add Equipment / Standard / Item
          </button>
        </span>
      </div>
      <div className="card-b">
        <div className="field" style={{ maxWidth: '420px', marginBottom: '12px' }}>
          <input
            type="text"
            id="crmsvc-search"
            placeholder="Search Equipment, Standard or Item Description…"
            autoComplete="off"
            style={{ width: '100%' }}
            onInput={(event) => crmSvcSearchInput(event.currentTarget.value)}
          />
        </div>
        <div id="crmsvc-list" className="tblwrap">
          <div className="empty">Loading…</div>
        </div>
      </div>
    </div>,
  );
  try {
    await crmLoadCatalogRef();
    crmRenderCatalogBrowse();
  } catch (e) {
    const el = document.getElementById('crmsvc-list');
    if (el)
      show(
        el,
        <div className="empty">
          {'Failed to load: '}
          {e.message}
        </div>,
      );
  }
}
// Browse view: a 3-level expandable tree (Equipment -> Standard -> Item
// Description), not just the old flat "name + two counts" row — the point
// is to actually be able to drill into what's under an Equipment/Standard
// without leaving this page. Typing in the search box auto-expands and
// filters down to whatever level matched (an Item Description match pulls
// its Standard and Equipment into view too, so the hit is never orphaned).
export let CRM_SVC_EXP_EQ = new Set(),
  CRM_SVC_EXP_STD = new Set(),
  CRM_SVC_Q = '';
export function crmSvcSearchInput(v) {
  CRM_SVC_Q = (v || '').trim().toLowerCase();
  crmRenderCatalogBrowse();
}
export function crmSvcToggleEq(id) {
  if (CRM_SVC_EXP_EQ.has(id)) CRM_SVC_EXP_EQ.delete(id);
  else CRM_SVC_EXP_EQ.add(id);
  crmRenderCatalogBrowse();
}
export function crmSvcToggleStd(id) {
  if (CRM_SVC_EXP_STD.has(id)) CRM_SVC_EXP_STD.delete(id);
  else CRM_SVC_EXP_STD.add(id);
  crmRenderCatalogBrowse();
}
export function crmSvcChev(open) {
  return (
    <span style={css(`display:inline-block;width:14px;transition:transform .15s${open ? ';transform:rotate(90deg)' : ''}`)}>
      ▸
    </span>
  );
}
// "SER-CAT-2026/0001"+"SER-CAT-2026/0138" -> "SER-CAT-2026/0001–0138" (or
// just the one code if there's only one / they all collapse to one number)
// — a quick-glance range so an Equipment row gives some Service Item Code
// identification without needing to expand every Standard under it.
export function crmSvcCodeRangeLabel(codes) {
  const nums = codes
    .map((c) => {
      const m = /\/(\d+)$/.exec(c);
      return m ? { n: +m[1], prefix: c.slice(0, c.length - m[1].length) } : null;
    })
    .filter(Boolean);
  if (!nums.length) return '';
  nums.sort((a, b) => a.n - b.n);
  const lo = nums[0],
    hi = nums[nums.length - 1];
  const pad = (n) => String(n).padStart(4, '0');
  return lo.n === hi.n ? lo.prefix + pad(lo.n) : lo.prefix + pad(lo.n) + '–' + pad(hi.n);
}
export function crmRenderCatalogBrowse() {
  const el = document.getElementById('crmsvc-list');
  if (!el) return;
  if (!CRM_EQUIPMENT.length) {
    show(el, <div className="empty">No equipment catalog yet — import the CSV or add entries manually.</div>);
    return;
  }
  const q = CRM_SVC_Q;
  const rows = [];
  CRM_EQUIPMENT.slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((e) => {
      const eqMatch = !q || e.name.toLowerCase().includes(q);
      const stds = CRM_STANDARDS.filter((s) => s.equipmentId === e.id)
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name));
      const stdInfo = stds
        .map((s) => {
          const items = CRM_ITEMDESCS.filter((it) => it.standardId === s.id)
            .slice()
            .sort((a, b) => a.description.localeCompare(b.description));
          const stdMatch = eqMatch || !q || s.name.toLowerCase().includes(q);
          const matchingItems =
            q && !eqMatch && !stdMatch
              ? items.filter((it) => it.description.toLowerCase().includes(q) || (it.code && it.code.toLowerCase().includes(q)))
              : items;
          const itemHit = !!q && !eqMatch && !stdMatch && matchingItems.length > 0;
          return {
            s,
            items,
            matchingItems,
            visible: eqMatch || stdMatch || itemHit,
            forceOpen: !!q && ((stdMatch && !eqMatch) || itemHit),
          };
        })
        .filter((x) => x.visible);
      if (!eqMatch && !stdInfo.length) return;
      const itemTotal = stds.reduce((n, s) => n + CRM_ITEMDESCS.filter((it) => it.standardId === s.id).length, 0);
      const eqOpen = CRM_SVC_EXP_EQ.has(e.id) || stdInfo.some((x) => x.forceOpen);
      // A quick-glance Service Item Code range for everything under this
      // Equipment (across all its Standards), so there's some identification
      // visible right on the Equipment row without having to expand it.
      const eqCodes = stds
        .flatMap((s) => CRM_ITEMDESCS.filter((it) => it.standardId === s.id).map((it) => it.code))
        .filter(Boolean);
      const eqCodeLabel = crmSvcCodeRangeLabel(eqCodes);
      rows.push(
        <tr style={{ cursor: 'pointer' }} onClick={() => crmSvcToggleEq(e.id)}>
          <td colSpan="2">
            {crmSvcChev(eqOpen)} <b>{e.name}</b>
            {eqCodeLabel ? (
              <>
                {' '}
                <span className="hint" style={{ fontFamily: 'monospace', fontWeight: '400' }}>
                  {eqCodeLabel}
                </span>
              </>
            ) : null}
          </td>
          <td className="num">{stds.length}</td>
          <td className="num">{itemTotal}</td>
          <td className="no-print" style={{ whiteSpace: 'nowrap' }} onClick={(event) => event.stopPropagation()}>
            <button
              className="btn ghost small"
              title="Rename Equipment"
              onClick={() => crmSvcRename('equipment', e.id, str(e.name))}
            >
              ✎
            </button>{' '}
            <button className="del" title="Delete Equipment" onClick={() => crmSvcDelete('equipment', e.id, str(e.name))}>
              🗑
            </button>
          </td>
        </tr>,
      );
      if (!eqOpen) return;
      if (!stdInfo.length) {
        rows.push(
          <tr>
            <td colSpan="5" className="hint" style={{ paddingLeft: '34px' }}>
              No Standards under this Equipment yet.
            </td>
          </tr>,
        );
        return;
      }
      stdInfo.forEach(({ s, items, matchingItems, forceOpen }) => {
        const stdOpen = CRM_SVC_EXP_STD.has(s.id) || forceOpen;
        rows.push(
          <tr style={{ cursor: 'pointer', background: 'var(--card2,#f8f9fb)' }} onClick={() => crmSvcToggleStd(s.id)}>
            <td style={{ paddingLeft: '28px' }} />
            <td>
              {crmSvcChev(stdOpen)} {s.name}
            </td>
            <td className="num">—</td>
            <td className="num">{items.length}</td>
            <td className="no-print" style={{ whiteSpace: 'nowrap' }} onClick={(event) => event.stopPropagation()}>
              <button
                className="btn ghost small"
                title="Rename Standard"
                onClick={() => crmSvcRename('standard', s.id, str(s.name))}
              >
                ✎
              </button>{' '}
              <button className="del" title="Delete Standard" onClick={() => crmSvcDelete('standard', s.id, str(s.name))}>
                🗑
              </button>
            </td>
          </tr>,
        );
        if (!stdOpen) return;
        const list = q && !CRM_SVC_EXP_STD.has(s.id) ? matchingItems : items;
        if (!list.length) {
          rows.push(
            <tr>
              <td colSpan="5" className="hint" style={{ paddingLeft: '56px' }}>
                No Item Descriptions under this Standard yet.
              </td>
            </tr>,
          );
          return;
        }
        list.forEach((it) => {
          rows.push(
            <tr>
              <td colSpan="2" style={{ paddingLeft: '56px', color: 'var(--faint,#667085)' }}>
                {it.code ? (
                  <span className="pill b" style={{ marginRight: '8px', fontFamily: 'monospace' }}>
                    {it.code}
                  </span>
                ) : null}
                {it.description}
              </td>
              <td />
              <td />
              <td className="no-print" style={{ whiteSpace: 'nowrap' }}>
                <button
                  className="btn ghost small"
                  title="Rename Item Description"
                  onClick={() => crmSvcRename('itemdesc', it.id, str(it.description))}
                >
                  ✎
                </button>{' '}
                <button
                  className="del"
                  title="Delete Item Description"
                  onClick={() => crmSvcDelete('itemdesc', it.id, str(it.description))}
                >
                  🗑
                </button>
              </td>
            </tr>,
          );
        });
      });
    });
  if (!rows.length) {
    show(el, <div className="empty">No matches for "{CRM_SVC_Q}".</div>);
    return;
  }
  show(
    el,
    <table>
      <thead>
        <tr>
          <th colSpan="2">Equipment / Standard / Item Description</th>
          <th className="num">Standards</th>
          <th className="num">Item Descriptions</th>
          <th className="no-print" />
        </tr>
      </thead>
      <tbody>{rows}</tbody>
    </table>,
  );
}
export async function crmSvcRename(kind, id, current) {
  const label = kind === 'equipment' ? 'Equipment' : kind === 'standard' ? 'Standard' : 'Item Description';
  const val = prompt('Rename ' + label + ':', current);
  if (val == null) return;
  const trimmed = val.trim();
  if (!trimmed || trimmed === current) return;
  const path =
    kind === 'equipment'
      ? '/api/crm/equipment/' + id
      : kind === 'standard'
        ? '/api/crm/standards/' + id
        : '/api/crm/item-descriptions/' + id;
  const body = kind === 'itemdesc' ? { description: trimmed } : { name: trimmed };
  try {
    await api(path, { method: 'PUT', body: JSON.stringify(body) });
    await crmLoadCatalogRef();
    crmRenderCatalogBrowse();
    toast(label + ' renamed.', 'ok');
  } catch (err) {
    toast(err.message, 'err');
  }
}
export async function crmSvcDelete(kind, id, label) {
  const kindLabel = kind === 'equipment' ? 'Equipment' : kind === 'standard' ? 'Standard' : 'Item Description';
  const warn =
    kind === 'equipment'
      ? ' This also removes all its Standards and Item Descriptions.'
      : kind === 'standard'
        ? ' This also removes all its Item Descriptions.'
        : '';
  if (!confirm('Delete ' + kindLabel + ' "' + label + '"?' + warn + ' This cannot be undone.')) return;
  const path =
    kind === 'equipment'
      ? '/api/crm/equipment/' + id
      : kind === 'standard'
        ? '/api/crm/standards/' + id
        : '/api/crm/item-descriptions/' + id;
  try {
    await api(path, { method: 'DELETE' });
    await crmLoadCatalogRef();
    crmRenderCatalogBrowse();
    toast(kindLabel + ' deleted.', 'ok');
  } catch (err) {
    toast(err.message, 'err');
  }
}

//hello change
// Searchable Equipment/Standard/Item Description combos — a plain <select>
// gets unusable once a list runs into the hundreds (Calibration alone has
// 500+ items), so these are a text-input + filtered-list widget instead:
// type to filter, click a row to pick it (writes both the hidden id input
// and the visible search-box text), each level cascading into the next.
export function crmSvcOptionsFor(kind) {
  if (kind === 'equipment') return CRM_EQUIPMENT.map((e) => ({ id: e.id, label: e.name }));
  if (kind === 'standard') {
    const equipmentId = +document.getElementById('sv-equipment').value || null;
    return CRM_STANDARDS.filter((s) => s.equipmentId === equipmentId).map((s) => ({ id: s.id, label: s.name }));
  }
  if (kind === 'itemdesc') {
    const standardId = +document.getElementById('sv-standard').value || null;
    return CRM_ITEMDESCS.filter((it) => it.standardId === standardId).map((it) => ({ id: it.id, label: it.description }));
  }
  return [];
}
export function crmSvcFilterDropdown(kind) {
  const q = (document.getElementById('sv-' + kind + '-q').value || '').trim().toLowerCase();
  const all = crmSvcOptionsFor(kind);
  const matches = (q ? all.filter((o) => o.label.toLowerCase().includes(q)) : all).slice(0, 200);
  const listEl = document.getElementById('sv-' + kind + '-list');
  show(
    listEl,
    matches.length ? (
      <>
        {matches.map((o, i) => (
          <div key={i} className="crm-dd-item" onMouseDown={() => crmSvcPick(str(kind), o.id, str(o.label))}>
            {o.label}
          </div>
        ))}
        {all.length > matches.length ? (
          <div className="crm-dd-item hint" style={{ cursor: 'default' }}>
            …{all.length - matches.length}
            {' more, keep typing to narrow down'}
          </div>
        ) : null}
      </>
    ) : (
      <div className="crm-dd-item hint" style={{ cursor: 'default' }}>
        No matches.
      </div>
    ),
  );
  listEl.style.display = 'block';
}
export function crmSvcHideDropdown(kind) {
  setTimeout(() => {
    const el = document.getElementById('sv-' + kind + '-list');
    if (el) el.style.display = 'none';
  }, 150);
}
export function crmSvcPick(kind, id, label) {
  document.getElementById('sv-' + kind).value = id;
  document.getElementById('sv-' + kind + '-q').value = label;
  document.getElementById('sv-' + kind + '-list').style.display = 'none';
  if (kind === 'equipment') {
    document.getElementById('sv-standard').value = '';
    document.getElementById('sv-standard-q').value = '';
    document.getElementById('sv-itemdesc').value = '';
    document.getElementById('sv-itemdesc-q').value = '';
  } else if (kind === 'standard') {
    document.getElementById('sv-itemdesc').value = '';
    document.getElementById('sv-itemdesc-q').value = '';
  }
}
// "+ New" at each level used to pop a native browser prompt() — jarring
// and inconsistent with the rest of the UI. Instead it now reveals a small
// inline text box right under that level's search field; Enter or the
// "Add" button saves it immediately (same behavior as before: it saves
// right away and becomes the selection), Escape/Cancel just hides it again.
export function crmSvcShowAddNew(kind) {
  if (kind === 'standard' && !+document.getElementById('sv-equipment').value) return toast('Choose an Equipment first.', 'err');
  if (kind === 'itemdesc' && !+document.getElementById('sv-standard').value) return toast('Choose a Standard first.', 'err');
  const box = document.getElementById('sv-' + kind + '-newbox');
  box.style.display = 'flex';
  const inp = document.getElementById('sv-' + kind + '-new-input');
  inp.value = '';
  inp.focus();
}
export function crmSvcCancelAddNew(kind) {
  document.getElementById('sv-' + kind + '-newbox').style.display = 'none';
}
export function crmSvcNewKeydown(ev, kind) {
  if (ev.key === 'Enter') {
    ev.preventDefault();
    crmSvcConfirmAddNew(kind);
  } else if (ev.key === 'Escape') {
    ev.preventDefault();
    crmSvcCancelAddNew(kind);
  }
}
export async function crmSvcConfirmAddNew(kind) {
  const inp = document.getElementById('sv-' + kind + '-new-input');
  const val = (inp.value || '').trim();
  const label = kind === 'equipment' ? 'Equipment name' : kind === 'standard' ? 'Standard name' : 'Item description';
  if (!val) return toast(label + ' is required.', 'err');
  try {
    let newCode = null;
    if (kind === 'equipment') {
      const e = await api('/api/crm/equipment', { method: 'POST', body: JSON.stringify({ name: val }) });
      if (!CRM_EQUIPMENT.some((x) => x.id === e.id)) CRM_EQUIPMENT.push(e);
      crmSvcPick('equipment', e.id, e.name);
    } else if (kind === 'standard') {
      const equipmentId = +document.getElementById('sv-equipment').value;
      const s = await api('/api/crm/standards', { method: 'POST', body: JSON.stringify({ equipmentId, name: val }) });
      if (!CRM_STANDARDS.some((x) => x.id === s.id)) CRM_STANDARDS.push(s);
      crmSvcPick('standard', s.id, s.name);
    } else {
      const standardId = +document.getElementById('sv-standard').value;
      const it = await api('/api/crm/item-descriptions', {
        method: 'POST',
        body: JSON.stringify({ standardId, description: val }),
      });
      if (!CRM_ITEMDESCS.some((x) => x.id === it.id)) CRM_ITEMDESCS.push(it);
      crmSvcPick('itemdesc', it.id, it.description);
      newCode = it.code;
    }
    document.getElementById('sv-' + kind + '-newbox').style.display = 'none';
    toast(newCode ? 'Added — Service Item Code ' + newCode : 'Added.', 'ok');
  } catch (err) {
    toast(err.message, 'err');
  }
}
export function crmOpenServiceForm() {
  document.getElementById('sv-equipment').value = '';
  document.getElementById('sv-equipment-q').value = '';
  document.getElementById('sv-standard').value = '';
  document.getElementById('sv-standard-q').value = '';
  document.getElementById('sv-itemdesc').value = '';
  document.getElementById('sv-itemdesc-q').value = '';
  ['equipment', 'standard', 'itemdesc'].forEach((k) => {
    document.getElementById('sv-' + k + '-list').style.display = 'none';
    document.getElementById('sv-' + k + '-newbox').style.display = 'none';
  });
  openModal('crmsvcmodal');
}
export function crmSvcModalDone() {
  closeModal('crmsvcmodal');
  crmRenderCatalogBrowse(); // reflect anything added while the modal was open
}
export function crmOpenServiceImport() {
  document.getElementById('crmsvcimport-file').value = '';
  show(document.getElementById('crmsvcimport-result'), null);
  const err = document.getElementById('crmsvcimport-err');
  err.style.display = 'none';
  err.textContent = '';
  openModal('crmsvcimportmodal');
}
export async function crmSvcImportRun() {
  const err = document.getElementById('crmsvcimport-err');
  err.style.display = 'none';
  const fileEl = document.getElementById('crmsvcimport-file');
  const file = fileEl.files && fileEl.files[0];
  if (!file) return showErrEl(err, 'Choose a CSV file first.');
  const btn = document.getElementById('crmsvcimport-go');
  btn.disabled = true;
  btn.textContent = 'Importing…';
  try {
    const fd = new FormData();
    fd.append('file', file, file.name);
    const res = await api('/api/crm/equipment-catalog/import', { method: 'POST', body: fd });
    show(
      document.getElementById('crmsvcimport-result'),
      <div className="hint">
        {'Done — '}
        {res.equipmentAdded}
        {' new Equipment, '}
        {res.standardsAdded}
        {' new Standards, '}
        {res.itemsAdded}
        {' new Item Descriptions added ('}
        {res.equipmentInFile}
        {' Equipment blocks found in the file).'}
      </div>,
    );
    toast('Equipment catalog imported.', 'ok');
  } catch (e) {
    showErrEl(err, e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Import';
  }
}

/* A fresh copy, the caller's to change. */
export function coll(k) {
  return lsGet(k, []);
}
/* The same list without a copy, for code that only looks. It is parsed once
   and kept until the list is saved again: a table that looks up another list
   for every row would otherwise parse that list for every row. */
const seen = new Map(); // key -> { text, rows }
export function collRead(k) {
  const text = kvGet(P + k);
  let now = seen.get(k);
  if (!now || now.text !== text) {
    now = { text, rows: coll(k) };
    if (import.meta.env.DEV) freeze(now.rows); // changing it is a mistake: say so while developing
    seen.set(k, now);
  }
  return now.rows;
}
function freeze(v) {
  if (v && typeof v === 'object') {
    Object.values(v).forEach(freeze);
    Object.freeze(v);
  }
}
export function collSet(k, v) {
  lsSet(k, v);
}
// Drops a server-confirmed save into the local cache immediately (so the
// very next render shows it, without waiting for the next background
// recPull) — same thing saveRec()/recEditSave() already do inline, pulled
// out here since the Accounting module's several small server-backed
// mutations (company, currency, account-within-a-company, journal entry)
// all need the exact same two lines.
export function recUpsertLocal(k, saved) {
  const cur = coll(k);
  const i = cur.findIndex((r) => r.id === saved.id);
  if (i >= 0) cur[i] = saved;
  else cur.push(saved);
  collSet(k, cur);
  REC_AT[k] = 0;
}
export function recRemoveLocal(k, id) {
  collSet(
    k,
    coll(k).filter((r) => r.id !== id),
  );
  REC_AT[k] = 0;
}
// Per PO line, net quantity actually accepted so far — Receive Qty minus
// Rejected Qty, summed across every GRN raised against that PO (rejected
// units were received at the dock but failed inspection, so they're taken
// back out; what's left is both "received" for grnSyncPoStatus's status
// check AND, priced out, what's actually payable — see grnPayable()).
// `excludeId` leaves one GRN's own saved line out of the sum — used while
// that very GRN is open for editing, so its own prior numbers aren't
// double-counted against the fresh ones still sitting in GRL.
export function grnReceivedQty(po, excludeId) {
  // Goods Receipts are Stock Transactions of type GRN (the old Goods Receipts
  // page's records were moved in there); each line knows its PO line (poIdx).
  const grnsForPo = collRead('stockmoves').filter((g) => smType(g.type) === GRN_TYPE && g.po === po.no && g.id !== excludeId);
  return (po.polines || []).map((l, i) =>
    grnsForPo.reduce((s, g) => {
      const gl = (g.smlines || []).find((x) => x && x.poIdx != null && +x.poIdx === i) || (g.smlines || [])[i];
      return s + Math.max(0, smLineAccepted(gl));
    }, 0),
  );
}
// Saving a GRN re-totals, per PO line, everything received so far across
// EVERY GRN raised against that PO (this one included — it's already in
// the local cache by the time this runs), and sets the PO's status from
// that: 'Received' once every line's cumulative (receive − rejected) has
// reached its PO qty, 'Partially received' while any line has progress
// but isn't there yet, otherwise left alone. Best-effort: if this PUT
// fails the GRN itself has already saved, so it's not worth blocking or
// alarming the user over.
export async function grnSyncPoStatus(poNo) {
  const po = collRead('purchaseorders').find((r) => r.no === poNo);
  if (!po || !po.polines || !po.polines.length) return;
  const received = grnReceivedQty(po);
  const allDone = po.polines.every((l, i) => received[i] >= (+l.qty || 0));
  const anyProgress = received.some((n) => n > 0);
  const newStatus = allDone ? 'Received' : anyProgress ? 'Partially received' : po.status;
  if (newStatus === po.status) return;
  try {
    const saved = await api('/api/records/purchaseorders/' + encodeURIComponent(po.id), {
      method: 'PUT',
      body: JSON.stringify({ ...po, status: newStatus }),
    });
    recUpsertLocal('purchaseorders', saved);
  } catch (e) {}
}
