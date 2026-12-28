import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { esc, lsGet } from '../core/storage.jsx';
import { financialYearLabelJs } from '../core/fields.jsx';
import { MODULES } from '../core/modules.jsx';
import { api, editId, modKey } from '../core/auth.js';
import { crmMoney } from '../crm/quotations.jsx';
import { CRM_EQUIPMENT, CRM_ITEMDESCS, CRM_STANDARDS, coll } from '../crm/services.jsx';
import { fieldInput, selxId, selxPick } from '../core/searchSelect.jsx';
import { plRefresh } from './workOrderLines.jsx';

/* ============ contract price list (rate sheet grid) ============ */
/* ============ Client Contracts — company code, contract no., Won quotation ============
   Contract no. = <company code>-CTR-<financial year>-<5-digit seq>, e.g.
   PTIS-CTR-2026-27-00001; the sequence runs per company code per FY
   (Jul–Jun, financialYearLabelJs) and is assigned on first save like every
   other auto-number here. Company codes come from Accounting > Companies
   (routes/accounting.js /companies — readable without Accounting access);
   the default is whichever company is selected in Accounting. */
export let ACCT_COMPANIES = null,
  CTR_WON_QTNS = null,
  CTR_REF_AT = 0;
export function ctrDefaultCompanyCode() {
  const list = ACCT_COMPANIES || [];
  const act = lsGet('gl_activeco', null);
  const c =
    list.find((x) => x.id === act && x.code) ||
    list.find((x) => String(x.code).toUpperCase() === 'PTIS') ||
    list.find((x) => x.code);
  return c ? String(c.code) : 'PTIS';
}
export function nextContractNo(code) {
  code = String(code || ctrDefaultCompanyCode())
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  const prefix = code + '-CTR-' + financialYearLabelJs() + '-';
  const re = new RegExp('^' + prefix.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + '(\\d+)$');
  const maxSeq = coll('contracts').reduce((mx, r) => {
    const mt = re.exec(r.no || '');
    return mt ? Math.max(mx, +mt[1]) : mx;
  }, 0);
  return prefix + String(maxSeq + 1).padStart(5, '0');
}
export function ctrRefsEnsure() {
  if (Date.now() - CTR_REF_AT < 15000 && ACCT_COMPANIES && CTR_WON_QTNS) return;
  CTR_REF_AT = Date.now();
  Promise.all([
    api('/api/accounting/companies')
      .then((r) => {
        ACCT_COMPANIES = r;
      })
      .catch(() => {
        ACCT_COMPANIES = ACCT_COMPANIES || [];
      }),
    api('/api/crm/won-quotations')
      .then((r) => {
        CTR_WON_QTNS = r;
      })
      .catch(() => {
        CTR_WON_QTNS = CTR_WON_QTNS || [];
      }),
  ]).then(() => {
    if (modKey() === 'contracts') ctrRefreshWidgets();
  });
}
// Re-draw just the Company / Quotation pickers once their lists arrive —
// the rest of the form (anything already typed) is left alone.
export function ctrRefreshWidgets() {
  const m = MODULES.contracts;
  ['company', 'quote'].forEach((k) => {
    const w = document.getElementById('selx-f-' + k),
      h = document.getElementById('f-' + k);
    if (!w || !h) return;
    const f = m.fields.find((x) => x.k === k);
    const wrap = document.getElementById('fw-f-' + k),
      lab = wrap.querySelector('label');
    show(
      wrap,
      <>
        {lab ? <label dangerouslySetInnerHTML={{ __html: lab.innerHTML }} /> : null}
        {fieldInput(f, h.value, 'f-', () => m.onPick[k]('f-'))}
      </>,
    );
  });
  ctrCompanyPicked('f-');
}
export function ctrCompanyPicked(pfx) {
  if (editId) return; // a saved contract keeps the number it was given
  const no = document.getElementById(pfx + 'no'),
    co = document.getElementById(pfx + 'company');
  if (no && co) no.value = nextContractNo(co.value);
}
// Quotation picked: carry over everything the quotation already knows —
// client, currency, value, subject, client reference, prepared-by, payment
// terms — and its line items into the price list. Discount / terms and
// anything else the quotation doesn't hold stays to be filled by hand.
export function ctrApplyQuote(pfx) {
  const h = document.getElementById(pfx + 'quote');
  const q = (CTR_WON_QTNS || []).find((x) => x.quotationNo === (h ? h.value : ''));
  if (!q) return;
  const setv = (k, v, onlyIfEmpty) => {
    const el = document.getElementById(pfx + k);
    if (!el || (onlyIfEmpty && el.value.trim())) return;
    el.value = v == null ? '' : v;
  };
  if (q.customerName) selxPick(pfx + 'client', q.customerName);
  if (q.currency) selxPick(pfx + 'cur', q.currency);
  setv('value', q.grandTotal != null ? q.grandTotal : '');
  if (q.subject) setv('scope', q.subject);
  if (q.clientReferenceNo) setv('rates', q.clientReferenceNo);
  if (q.createdByName) setv('kam', q.createdByName, true);
  if (q.paymentTerms) setv('notes', 'Payment terms: ' + q.paymentTerms, true);
  const items = (q.items || []).filter((it) => it.itemDescriptionId || it.itemDescription || it.rate != null);
  if (!items.length) return;
  const hasLines = PL.some((l) => l.desc || l.rate || l.equipId);
  if (hasLines && !confirm('Replace the current price list with the ' + items.length + ' line(s) from ' + q.quotationNo + '?'))
    return;
  PL = items.map((it) => ({
    equipId: it.equipmentId || null,
    stdId: it.standardId || null,
    itemDescId: it.itemDescriptionId || null,
    desc: it.itemDescription || '',
    code: it.itemCode || '',
    unit: it.unit || '',
    qty: it.qty != null ? String(it.qty) : '',
    rate: it.rate != null ? String(it.rate) : '',
    disc: '',
    rem: it.size || '',
  }));
  PLTAX = { key: q.taxKey || 'SRB', pct: q.srbPercent != null ? q.srbPercent : '' };
  plRefresh();
  plRecalc();
}
export let PL = [{}];
// Equipment -> Standard -> Item Description cascade, same reference data
// as the Service Catalogue (CRM_EQUIPMENT/CRM_STANDARDS/CRM_ITEMDESCS,
// loaded via crmEquipRefEnsure() in renderModule()). Picking an Item
// Description fills the line's `desc` (what actually prints on the
// Contract Rate Sheet PDF) -- that field stays editable afterwards for
// one-off wording tweaks. A line saved before this existed (plain typed
// desc, no catalog ids) still shows that text via the "Other / type
// manually" fallback, so nothing already on a contract gets blanked out.
export function plEquipItems() {
  return CRM_EQUIPMENT.slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((e) => ({ id: e.id, label: e.name }));
}
export function plStdItems(equipId) {
  return CRM_STANDARDS.filter((s) => String(s.equipmentId) === String(equipId))
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((s) => ({ id: s.id, label: s.name }));
}
export function plItemItems(stdId) {
  return CRM_ITEMDESCS.filter((it) => String(it.standardId) === String(stdId))
    .slice()
    .sort((a, b) => a.description.localeCompare(b.description))
    .map((it) => ({ id: it.id, label: (it.code ? it.code + ' — ' : '') + it.description }));
}
export function plLockedCell(msg) {
  return (
    <div className="selx-btn" style={{ opacity: '.55', cursor: 'not-allowed', pointerEvents: 'none' }}>
      {msg}
    </div>
  );
}
export function plEquipPick(i, val) {
  PL[i].equipId = val || null;
  PL[i].stdId = null;
  PL[i].itemDescId = null;
  plRefresh();
}
export function plStdPick(i, val) {
  PL[i].stdId = val || null;
  PL[i].itemDescId = null;
  plRefresh();
}
export function plItemPick(i, val) {
  PL[i].itemDescId = val || null;
  const it = CRM_ITEMDESCS.find((x) => String(x.id) === String(val));
  PL[i].desc = it ? it.description : '';
  if (it && it.code) PL[i].code = it.code; // Item code column auto-fills from the Service Catalogue's own SER-CAT code
  plRefresh();
}
/* A line that carries the Service Catalogue's names but not its ids - the
   Pakistan Oil Field Limited contract's lines were entered from the
   client's sheet that way, by someone who cannot read the catalogue - is
   joined up to the catalogue here, once it has loaded: exactly the same
   name, ignoring case and spacing, or nothing. What the catalogue does not
   have stays blank, to be picked by hand. The line's own code (the
   client's contract line number) is left as it is. */
export function plResolveNames() {
  if (!CRM_EQUIPMENT.length) return;
  const key = (v) =>
    String(v || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
  PL.forEach((l) => {
    if (!l.equipId && l.eqName) {
      const e = CRM_EQUIPMENT.find((x) => key(x.name) === key(l.eqName));
      if (e) l.equipId = e.id;
    }
    if (l.equipId && !l.stdId && l.stdName) {
      const st = CRM_STANDARDS.find((x) => String(x.equipmentId) === String(l.equipId) && key(x.name) === key(l.stdName));
      if (st) l.stdId = st.id;
    }
    if (l.equipId && l.stdId && !l.itemDescId && l.desc) {
      const it = CRM_ITEMDESCS.find((x) => String(x.standardId) === String(l.stdId) && key(x.description) === key(l.desc));
      if (it) l.itemDescId = it.id;
    }
  });
}
/* a description with no catalogue entry behind it is still shown -
        it is what the rate sheet prints - and can be corrected */
export function plGrid(rec) {
  plResolveNames();
  return (
    <>
      <div style={{ margin: '14px 0 4px', fontWeight: '700', fontSize: '13px' }}>
        {'Contract price list '}
        <span style={{ fontWeight: '400', color: 'var(--faint,#98A2B3)', fontSize: '12px', marginLeft: '10px' }}>
          Pick Equipment → Standard → Item Description from the Service Catalogue — rate stays editable
        </span>
      </div>
      <div className="tblwrap pl-lines-wrap pogrid">
        <table style={{ minWidth: '1330px', tableLayout: 'fixed' }}>
          <thead>
            <tr>
              <th style={{ width: '26px' }}>#</th>
              <th style={{ width: '150px' }}>Item code</th>
              <th style={{ width: '190px' }}>Equipment</th>
              <th style={{ width: '190px' }}>Standard</th>
              <th style={{ width: '250px' }}>Item Description</th>
              <th style={{ width: '90px' }}>Unit</th>
              <th style={{ width: '100px' }} className="num">
                Rate
              </th>
              <th style={{ width: '130px' }}>Discount / terms</th>
              <th style={{ width: '150px' }}>Remarks</th>
              <th style={{ width: '40px' }} />
            </tr>
          </thead>
          <tbody>
            {PL.map((l, i) => {
              const equipId = l.equipId || '',
                stdId = l.stdId || '',
                itemDescId = l.itemDescId && l.itemDescId !== '__custom__' ? l.itemDescId : '';
              return (
                <tr key={i}>
                  <td className="num">{i + 1}</td>
                  <td>
                    <input
                      defaultValue={l.code || ''}
                      readOnly
                      title="Auto-filled from the Service Catalogue when an Item Description is picked"
                      style={{ background: 'var(--card2,#f3f4f6)', cursor: 'default' }}
                      placeholder="—"
                    />
                  </td>
                  <td>{selxId('pl-eq-' + i, equipId, plEquipItems(), (v) => plEquipPick(i, v), '— choose equipment —')}</td>
                  <td>
                    {equipId
                      ? selxId('pl-std-' + i, stdId, plStdItems(equipId), (v) => plStdPick(i, v), '— choose standard —')
                      : plLockedCell('Choose Equipment first')}
                  </td>
                  <td>
                    {!itemDescId && l.desc ? (
                      <input
                        defaultValue={str(l.desc)}
                        title={l.desc}
                        onInput={(event) => (PL[i].desc = event.currentTarget.value)}
                      />
                    ) : equipId && stdId ? (
                      selxId(
                        'pl-item-' + i,
                        itemDescId,
                        plItemItems(stdId),
                        (v) => plItemPick(i, v),
                        '— choose item description —',
                      )
                    ) : (
                      plLockedCell(equipId ? 'Choose Standard first' : 'Choose Equipment & Standard first')
                    )}
                  </td>
                  <td>
                    <input
                      defaultValue={l.unit || ''}
                      onInput={(event) => (PL[i].unit = event.currentTarget.value)}
                      placeholder="per joint"
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      step="0.01"
                      className="num"
                      defaultValue={l.rate || ''}
                      onInput={(event) => {
                        PL[i].rate = event.currentTarget.value;
                        plRecalc();
                      }}
                    />
                  </td>
                  <td>
                    <input
                      defaultValue={l.disc || ''}
                      onInput={(event) => (PL[i].disc = event.currentTarget.value)}
                      placeholder={'e.g. 5% >500 jts'}
                    />
                  </td>
                  <td>
                    <input defaultValue={l.rem || ''} onInput={(event) => (PL[i].rem = event.currentTarget.value)} />
                  </td>
                  <td>
                    <button
                      className="del"
                      onClick={() => {
                        PL.splice(i, 1);
                        plRefresh();
                      }}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: '8px' }}>
        <button
          className="btn small"
          onClick={() => {
            PL.push({});
            plRefresh();
          }}
        >
          + Add line
        </button>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', marginTop: '8px' }}>
        <div className="hint">
          {PL.filter((l) => l.desc || l.rate).length}
          {' rate line(s). Saved with the contract — use "Update record" to store changes.'}
        </div>
      </div>
    </>
  );
}
/* Totals under the price list, same as a quotation's: Total Cost (sum of
   Qty x Rate), the selected quotation's own sales tax (key + %, fixed —
   not editable on the contract), and the Grand Total. A line
   with no Qty is a plain rate and adds nothing to the totals. */
export let PLTAX = { key: '', pct: '' };
export function plLineTotal(l) {
  return l.qty === '' || l.qty == null || l.rate === '' || l.rate == null ? null : (+l.qty || 0) * (+l.rate || 0);
}
export function plLineTotalTxt(l) {
  const t = plLineTotal(l);
  return t == null ? <span style={{ opacity: '.4' }}>—</span> : crmMoney(t);
}
export function plTotals() {
  const cost = PL.reduce((s, l) => s + (plLineTotal(l) || 0), 0);
  const pct = PLTAX.key ? +PLTAX.pct || 0 : 0,
    tax = +((cost * pct) / 100).toFixed(2);
  return { cost, pct, tax, grand: cost + tax };
}
// The tax is the quotation's own (key + %), fixed: shown, never edited here.
export function plTotalsHtml() {
  const t = plTotals();
  const taxLbl = PLTAX.key ? str(PLTAX.key) + ' ' + (+PLTAX.pct || 0) + '%' : 'Tax';
  return (
    <div id="pl-totals" style={{ textAlign: 'right', fontSize: '13px', lineHeight: '1.9', minWidth: '280px' }}>
      <div>
        <b>Total Cost:</b> <span id="pl-tc">{crmMoney(t.cost)}</span> <span className="pl-cur">{plCur()}</span>
      </div>
      <div title="Taken from the selected quotation">
        <b>{taxLbl}:</b> <span id="pl-taxamt">{crmMoney(t.tax)}</span>
      </div>
      <div style={{ fontSize: '15px' }}>
        <b>GRAND TOTAL:</b> <span id="pl-gt">{crmMoney(t.grand)}</span> <span className="pl-cur">{plCur()}</span>
      </div>
    </div>
  );
}
export function plCur() {
  const el = document.getElementById('f-cur');
  return el ? el.value : '';
}
// Live update while typing — no grid re-render, so the cursor stays put.
// Contract value follows the Grand Total whenever the lines have one.
export function plRecalc() {
  PL.forEach((l, i) => {
    const c = document.getElementById('pl-tot-' + i);
    if (c) show(c, plLineTotalTxt(l));
  });
  const t = plTotals(),
    set = (id, v) => {
      const e = document.getElementById(id);
      if (e) e.textContent = v;
    };
  set('pl-tc', crmMoney(t.cost));
  set('pl-taxamt', crmMoney(t.tax));
  set('pl-gt', crmMoney(t.grand));
  document.querySelectorAll('#pl-totals .pl-cur').forEach((e) => (e.textContent = plCur()));
}

/* Other files change these through here: an import is read-only. */
export function set_ACCT_COMPANIES(v) {
  return (ACCT_COMPANIES = v);
}
export function set_CTR_WON_QTNS(v) {
  return (CTR_WON_QTNS = v);
}
export function set_CTR_REF_AT(v) {
  return (CTR_REF_AT = v);
}
export function set_PL(v) {
  return (PL = v);
}
export function set_PLTAX(v) {
  return (PLTAX = v);
}
