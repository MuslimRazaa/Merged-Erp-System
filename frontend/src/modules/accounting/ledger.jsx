import { show } from '../../ui/show.jsx';
import { on, str } from '../../ui/dom.js';
import { closeModal, esc, fmt, lsGet, lsSet, openModal, toast, today, uid } from '../core/storage.jsx';
import { route } from '../core/navigation.js';
import { api, editId } from '../core/auth.js';
import { coll, recRemoveLocal, recUpsertLocal } from '../crm/services.jsx';
import { recPull } from '../core/records.jsx';
import { ExportButtons } from '../../ui/parts.jsx';
import { render } from '../core/router.jsx';

/* ================================================================
   ACCOUNTING — multi-company / multi-currency double-entry GL.
   Server-backed (erp_records, same engine Item Master etc. use) via three
   modules — glcompanies (each company's own chart of accounts lives
   EMBEDDED in its own record, same shape as before), glcurrencies (global,
   shared across companies) and gljournals (one record per posted entry).
   Used to be ONE JSON blob in localStorage ('gl') — invisible to every
   sign-in but whichever single browser entered it; glMigrateOldLocal()
   below rescues anything already sitting in a browser's old 'gl' key the
   first time this module loads after the fix, same rescue pattern as
   Item Master's old localStorage attachments.
   ================================================================ */
// 1-Link member bank codes (HBL Pay Business Banking platform) — used by
// the Payroll / Slips "HBL → IBFT" bank disbursement export to turn each
// employee's free-text Bank Name on file into the numeric code the bank's
// own upload format expects. Also shown as a reference table on the
// Accounting → "Purpose & Bank Codes" tab. Source: "Bank Codes List.pdf"
// supplied by the user, Oct 2026.
export const HBL_BANK_CODES = [
  ['054', 'Habib Bank Ltd/Konnect'],
  ['095', 'Advans Microfinance Bank Ltd'],
  ['031', 'Al Baraka Islamic Bank Limited'],
  ['014', 'Allied Bank Limited'],
  ['011', 'Apna Microfinance Bank'],
  ['017', 'Askari Bank Limited'],
  ['053', 'Bank Alfalah Limited'],
  ['023', 'Bank Al Habib Limited'],
  ['021', 'Bank Islami Pakistan Limited'],
  ['061', 'Bank Of Khyber'],
  ['083', 'Bank Of Punjab'],
  ['013', 'Dubai Islamic Bank Limited'],
  ['060', 'Faysal Bank Limited'],
  ['091', 'Finca Microfinance Bank'],
  ['106', 'FINJA Emi Bank'],
  ['092', 'First Women Bank Limited'],
  ['064', 'Habib Metropolitan Bank Ltd'],
  ['101', 'HBL Microfinance Bank/FirstPay'],
  ['094', 'ICBC'],
  ['018', 'JS Bank Limited'],
  ['102', 'Khushhali Microfinance Bank Ltd'],
  ['062', 'MCB Bank Limited'],
  ['097', 'MCB Islamic Banking'],
  ['089', 'Meezan Bank Ltd'],
  ['093', 'Mobilink Microfinance Bank Ltd/Jazz Cash'],
  ['070', 'National Bank Pakistan'],
  ['104', 'NayaPay'],
  ['096', 'NRSP Microfinance Bank Ltd'],
  ['0091', 'PayMax'],
  ['107', 'SadaPay'],
  ['028', 'SAMBA Bank'],
  ['066', 'Silk Bank Limited'],
  ['043', 'Sindh Bank Limited'],
  ['085', 'Soneri Bank Limited'],
  ['038', 'Standard Chartered Bank'],
  ['081', 'Summit Bank'],
  ['105', 'TAG'],
  ['019', 'Easypaisa / Telenor Microfinance Bank'],
  ['090', 'UBank / UPaisa'],
  ['086', 'United Bank Limited'],
  ['0092', 'Zarai Taraqiati Bank Limited'],
];
// Common short names/abbreviations an employee's free-text Bank Name field
// might actually contain, mapped to the exact official name above — tried
// FIRST (exact alias match) before falling back to fuzzy substring
// matching against the official names themselves.
export const HBL_BANK_ALIASES = {
  hbl: 'Habib Bank Ltd/Konnect',
  'habib bank': 'Habib Bank Ltd/Konnect',
  konnect: 'Habib Bank Ltd/Konnect',
  'al baraka': 'Al Baraka Islamic Bank Limited',
  abl: 'Allied Bank Limited',
  'allied bank': 'Allied Bank Limited',
  askari: 'Askari Bank Limited',
  'bank alfalah': 'Bank Alfalah Limited',
  alfalah: 'Bank Alfalah Limited',
  'al habib': 'Bank Al Habib Limited',
  'bank al habib': 'Bank Al Habib Limited',
  bankislami: 'Bank Islami Pakistan Limited',
  'bank islami': 'Bank Islami Pakistan Limited',
  bop: 'Bank Of Punjab',
  'bank of punjab': 'Bank Of Punjab',
  bok: 'Bank Of Khyber',
  'bank of khyber': 'Bank Of Khyber',
  dib: 'Dubai Islamic Bank Limited',
  'dubai islamic': 'Dubai Islamic Bank Limited',
  faysal: 'Faysal Bank Limited',
  'js bank': 'JS Bank Limited',
  'mcb islamic': 'MCB Islamic Banking',
  mcb: 'MCB Bank Limited',
  meezan: 'Meezan Bank Ltd',
  jazzcash: 'Mobilink Microfinance Bank Ltd/Jazz Cash',
  'jazz cash': 'Mobilink Microfinance Bank Ltd/Jazz Cash',
  mobilink: 'Mobilink Microfinance Bank Ltd/Jazz Cash',
  nbp: 'National Bank Pakistan',
  'national bank': 'National Bank Pakistan',
  samba: 'SAMBA Bank',
  silkbank: 'Silk Bank Limited',
  'silk bank': 'Silk Bank Limited',
  'sindh bank': 'Sindh Bank Limited',
  soneri: 'Soneri Bank Limited',
  scb: 'Standard Chartered Bank',
  'standard chartered': 'Standard Chartered Bank',
  telenor: 'Easypaisa / Telenor Microfinance Bank',
  easypaisa: 'Easypaisa / Telenor Microfinance Bank',
  ubl: 'United Bank Limited',
  'united bank': 'United Bank Limited',
  ztbl: 'Zarai Taraqiati Bank Limited',
  'habib metro': 'Habib Metropolitan Bank Ltd',
  hmb: 'Habib Metropolitan Bank Ltd',
  icbc: 'ICBC',
};
export function hblNorm(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\b(limited|ltd|bank|the)\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
// Returns {code,name} for the best match, or null if nothing matches —
// callers must handle null explicitly (flag it, never silently guess a
// wrong bank code on a real money-transfer file).
export function hblBankCodeFor(bankNameText) {
  const raw = String(bankNameText || '')
    .trim()
    .toLowerCase();
  if (!raw) return null;
  if (HBL_BANK_ALIASES[raw]) {
    const name = HBL_BANK_ALIASES[raw];
    const hit = HBL_BANK_CODES.find((b) => b[1] === name);
    return hit ? { code: hit[0], name: hit[1] } : null;
  }
  const n = hblNorm(bankNameText);
  if (!n) return null;
  for (const [alias, name] of Object.entries(HBL_BANK_ALIASES)) {
    if (n === hblNorm(alias)) {
      const hit = HBL_BANK_CODES.find((b) => b[1] === name);
      if (hit) return { code: hit[0], name: hit[1] };
    }
  }
  let best = null,
    bestLen = 0;
  for (const [code, name] of HBL_BANK_CODES) {
    const bn = hblNorm(name);
    if ((n.includes(bn) || bn.includes(n)) && bn.length > bestLen) {
      best = { code, name };
      bestLen = bn.length;
    }
  }
  return best;
}
// HBL Pay Business Banking "Purpose of Payment" codes — Payroll's IBFT
// export always uses 021 (Salary) per the user's instruction; the rest are
// kept here purely as an on-screen reference (Accounting → "Purpose & Bank
// Codes" tab) since some OTHER payment type might need a different code
// one day. Source: "Purpose_of_Payment_User_Guide_HBL_Pay_Business_Banking.pdf".
export const HBL_PURPOSE_CODES = [
  ['011', 'Vendor and Supply Payments'],
  ['012', 'Employee Salary Payment'],
  ['013', 'Employee Compensation'],
  ['014', 'Pension Payment'],
  ['015', 'Miscellaneous expense'],
  ['016', 'Loan Payment'],
  ['017', 'Charity, Donations and Aid'],
  ['018', 'Fund Management'],
  ['019', 'Consultant Payments'],
  ['020', 'Procurement of Raw Goods'],
  ['022', 'Logistics'],
  ['023', 'Rental and Lease Payments'],
  ['024', 'Insurance Premium and Claim Settlements'],
  ['025', 'Coupon'],
  ['026', 'Treasury Payments'],
  ['028', 'Custom Duties and Taxes'],
  ['029', 'Dividends'],
  ['032', 'Payment to Growers and Farmers'],
  ['034', 'Merchant Payment'],
  ['035', 'POS Merchant Settlement'],
  ['036', 'Fund investment'],
  ['037', 'Bill Payment'],
  ['038', 'Educational Payment'],
  ['039', 'Credit Card Payments'],
  ['040', 'Subscription / Membership Fee / Rental Payments'],
  ['041', 'Travelling'],
  ['030', 'Corporate Payment'],
  ['033', 'Government Payments'],
  ['027', 'Dividends'],
  ['031', 'Vendor Payments'],
  ['021', 'Salary'],
  ['042', 'Research and Development Service'],
  ['043', 'Freight on Import and Export'],
  ['044', 'Refunds, Reversals on IPO Subscriptions'],
  ['045', 'Loan Repayment and Settlement'],
  ['046', 'Remittance Payment for other Bank Account holders'],
];
export const HBL_SALARY_PURPOSE_CODE = '021'; // "Salary" — per the user's explicit instruction, not "012 Employee Salary Payment"
export const DEF_COA = [
  ['1000', 'Cash & Bank', 'Asset'],
  ['1100', 'Accounts Receivable', 'Asset'],
  ['1200', 'Inventory', 'Asset'],
  ['1500', 'Fixed Assets', 'Asset'],
  ['1510', 'Accumulated Depreciation', 'Asset'],
  ['2000', 'Accounts Payable', 'Liability'],
  ['2100', 'Accrued Expenses', 'Liability'],
  ['2200', 'Taxes Payable', 'Liability'],
  ['2500', 'Loans Payable', 'Liability'],
  ['3000', 'Share Capital', 'Equity'],
  ['3100', 'Retained Earnings', 'Equity'],
  ['4000', 'Inspection Services Revenue', 'Income'],
  ['4100', 'Calibration Revenue', 'Income'],
  ['4200', 'Rental & Other Income', 'Income'],
  ['4900', 'FX Gain', 'Income'],
  ['5000', 'Direct Cost of Services', 'Expense'],
  ['5100', 'Salaries & Wages', 'Expense'],
  ['5200', 'Rent & Utilities', 'Expense'],
  ['5300', 'Consumables & Supplies', 'Expense'],
  ['5400', 'Depreciation Expense', 'Expense'],
  ['5500', 'Travel & Transport', 'Expense'],
  ['5900', 'FX Loss', 'Expense'],
  ['5950', 'Bank Charges', 'Expense'],
];
export const GL_DEF_CURRENCIES = [
  { code: 'USD', name: 'US Dollar', rate: 1 },
  { code: 'AED', name: 'UAE Dirham', rate: 0.2723 },
  { code: 'EUR', name: 'Euro', rate: 1.09 },
  { code: 'GBP', name: 'Pound Sterling', rate: 1.27 },
  { code: 'SAR', name: 'Saudi Riyal', rate: 0.2667 },
  { code: 'PKR', name: 'Pakistani Rupee', rate: 0.0036 },
];
// activeCo is a per-browser UI preference (which company you're currently
// looking at) — deliberately NOT synced, so different people can browse
// different companies at once without fighting over one shared value.
export function glData() {
  const companies = coll('glcompanies'),
    currencies = coll('glcurrencies'),
    journals = coll('gljournals');
  let activeCo = lsGet('gl_activeco', null);
  if (!activeCo || !companies.some((c) => c.id === activeCo)) activeCo = companies[0] ? companies[0].id : null;
  return { companies, currencies, journals, activeCo };
}
export function glSetActive(id) {
  lsSet('gl_activeco', id);
}
export function glCo(g) {
  return g.companies.find((c) => c.id === g.activeCo) || g.companies[0];
}
export function glCur(g, code) {
  return g.currencies.find((c) => c.code === code);
}
export function fxCross(g, from, to) {
  const f = glCur(g, from),
    t = glCur(g, to);
  if (!f || !t || !t.rate) return 1;
  return f.rate / t.rate;
}
export function jeLabel(j) {
  return 'JE-' + String(j.jeno || 0).padStart(5, '0');
}
export function glBalances(g, coId) {
  const map = {};
  g.journals
    .filter((j) => j.co === coId)
    .forEach((j) =>
      j.lines.forEach((l) => {
        if (!map[l.acct]) map[l.acct] = { dr: 0, cr: 0 };
        map[l.acct].dr += l.dr * j.rate;
        map[l.acct].cr += l.cr * j.rate;
      }),
    );
  return map;
}
export function glTypeTotals(g, c) {
  const bal = glBalances(g, c.id);
  const t = { Asset: 0, Liability: 0, Equity: 0, Income: 0, Expense: 0 };
  c.coa.forEach((a) => {
    const b = bal[a.code];
    if (!b) return;
    t[a.type] += a.type === 'Asset' || a.type === 'Expense' ? b.dr - b.cr : b.cr - b.dr;
  });
  return t;
}
export function coPicker(g) {
  return (
    <div className="field" style={{ maxWidth: '340px', marginBottom: '14px' }}>
      <label>Active company</label>
      <select
        onChange={(event) => {
          glSetActive(event.currentTarget.value);
          render();
        }}
      >
        {g.companies.map((c, i) => (
          <option key={i} value={c.id} selected={c.id === g.activeCo}>
            {c.code}
            {' — '}
            {c.name}
            {' ('}
            {c.cur})
          </option>
        ))}
      </select>
    </div>
  );
}
// One-time rescue of whatever's sitting in the OLD single-blob 'gl'
// localStorage key (companies with their embedded coa, currencies,
// journals) — uploaded via the same INSERT-IGNORE-safe /import endpoint
// recMigrateLocal() already uses elsewhere, so running it twice (or from
// two different browsers that both had local data) never duplicates.
// In-flight guard (same idea as recPull()'s REC_BUSY) — glEnsure() runs on
// every render() of a gl_* route, and render() can fire multiple times in
// quick succession (e.g. a reload immediately followed by navigation).
// Without this, two overlapping calls both see the 'glmig2' flag as not-yet-
// set (it's only written at the very end, after several awaited uploads)
// and BOTH re-run the whole migration, posting every old journal entry
// twice with two different fresh uid()s. Caching the in-flight promise
// means the second caller just awaits the first call's own result instead
// of starting a second one.
export let GL_MIGRATE_PROMISE = null;
export function glMigrateOldLocal() {
  if (lsGet('glmig2', false)) return Promise.resolve();
  if (GL_MIGRATE_PROMISE) return GL_MIGRATE_PROMISE;
  GL_MIGRATE_PROMISE = (async () => {
    const old = lsGet('gl', null);
    try {
      if (old && old.companies && old.companies.length) {
        const companies = old.companies.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          cur: c.cur,
          notes: c.notes || '',
          coa: c.coa || [],
        }));
        await api('/api/records/glcompanies/import', { method: 'POST', body: JSON.stringify({ records: companies }) });
        if (old.currencies && old.currencies.length) {
          const currencies = old.currencies.map((x) => ({ id: x.code, code: x.code, name: x.name, rate: x.rate }));
          await api('/api/records/glcurrencies/import', { method: 'POST', body: JSON.stringify({ records: currencies }) });
        }
        if (old.journals && old.journals.length) {
          // Deterministic id (derived from the OLD entry's own co+id, not a
          // fresh uid()) so a retried/interrupted migration — e.g. the
          // browser closed between this import call succeeding and the
          // 'glmig2' flag being written — lands on the SAME id next time
          // and the server's INSERT IGNORE naturally no-ops it, rather than
          // posting the same old entry again under a new random id.
          const journals = old.journals.map((j, i) => {
            const m = /^JE-0*(\d+)$/.exec(j.id);
            const safeOld = String(j.id || i).replace(/[^A-Za-z0-9_-]/g, '');
            return {
              id: ('mig' + (j.co || 'nc') + '_' + safeOld).slice(0, 64),
              jeno: m ? +m[1] : i + 1,
              co: j.co,
              date: j.date,
              ref: j.ref,
              memo: j.memo,
              cur: j.cur,
              rate: j.rate,
              lines: j.lines,
            };
          });
          await api('/api/records/gljournals/import', { method: 'POST', body: JSON.stringify({ records: journals }) });
        }
        if (lsGet('gl_activeco', null) == null) lsSet('gl_activeco', old.activeCo || companies[0].id);
      }
      lsSet('glmig2', true);
    } catch (e) {
      console.warn('Accounting migrate failed:', e.message);
    } finally {
      // don't set the flag — retry next visit
      GL_MIGRATE_PROMISE = null;
    }
  })();
  return GL_MIGRATE_PROMISE;
}
// Makes sure the standard currency list exists even on a brand-new install
// that never had any local data to migrate — otherwise "Add company" would
// have no base currency to offer. Also INSERT-IGNORE-safe, and same
// in-flight guard as above.
export let GL_CURSEED_PROMISE = null;
export function glEnsureDefaultCurrencies() {
  if (lsGet('glcurseed', false)) return Promise.resolve();
  if (GL_CURSEED_PROMISE) return GL_CURSEED_PROMISE;
  GL_CURSEED_PROMISE = (async () => {
    try {
      await api('/api/records/glcurrencies/import', {
        method: 'POST',
        body: JSON.stringify({ records: GL_DEF_CURRENCIES.map((x) => ({ id: x.code, ...x })) }),
      });
      lsSet('glcurseed', true);
    } catch (e) {
      /* retry next visit */
    } finally {
      GL_CURSEED_PROMISE = null;
    }
  })();
  return GL_CURSEED_PROMISE;
}
export function glEnsure() {
  glMigrateOldLocal()
    .then(() => glEnsureDefaultCurrencies())
    .then(() => {
      Promise.all(['glcompanies', 'glcurrencies', 'gljournals'].map((k) => recPull(k))).then((results) => {
        if (results.some(Boolean) && route.startsWith('gl_') && !editId) render();
      });
    });
}
export function glEmptyState(msg, btn) {
  show(
    document.getElementById('content'),
    <div className="card">
      <div className="card-h">Accounting</div>
      <div className="card-b">
        <div className="empty">{msg}</div>
        {btn}
      </div>
    </div>,
  );
}
/* ---- small shared Add/Edit form modal (Company / Currency / Account) ---- */
export function glFormShow(title, bodyHtml, onSave) {
  document.getElementById('glform-title').textContent = title;
  show(document.getElementById('glform-body'), bodyHtml);
  document.getElementById('glform-err').style.display = 'none';
  document.getElementById('glform-save-btn').onclick = onSave;
  openModal('glformmodal');
}
export function glFormErr(msg) {
  const el = document.getElementById('glform-err');
  el.textContent = msg;
  el.style.display = 'block';
}
/* ---- companies ---- */
export function renderGlCompanies() {
  const g = glData();
  if (!g.companies.length)
    return glEmptyState(
      'No companies yet.',
      <button className="btn" onClick={() => glCoOpen(null)}>
        + Add your first company
      </button>,
    );
  show(
    document.getElementById('content'),
    <>
      {coPicker(g)}
      <div className="card">
        <div className="card-h">
          Companies
          <span className="sp" />
          <button className="btn" onClick={() => glCoOpen(null)}>
            + Add company
          </button>
        </div>
        <div className="card-b tblwrap">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Base currency</th>
                <th>Notes</th>
                <th className="num">Accounts</th>
                <th className="num">Entries</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {g.companies.map((c, i) => (
                <tr key={i}>
                  <td className="num">{c.code}</td>
                  <td>
                    <b>{c.name}</b>
                  </td>
                  <td>
                    <span className="pill b">{c.cur}</span>
                  </td>
                  <td>{c.notes || ''}</td>
                  <td className="num">{c.coa.length}</td>
                  <td className="num">{g.journals.filter((j) => j.co === c.id).length}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn ghost small" onClick={() => glCoOpen(str(c.id))}>
                      Edit
                    </button>{' '}
                    <button className="del" onClick={() => glCoDel(str(c.id))}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="hint">
            Each company keeps its own chart of accounts and ledger in its own base currency. New companies start with the
            standard COA.
          </div>
        </div>
      </div>
    </>,
  );
}
export function glCoOpen(id) {
  const g = glData();
  const c = id ? g.companies.find((x) => x.id === id) : null;
  if (!g.currencies.length) {
    alert('No currencies set up yet — that should not happen; reload the page and try again.');
    return;
  }
  glFormShow(
    c ? 'Edit company' : 'Add company',
    <div className="fgrid">
      <div className="field">
        <label>Code</label>
        <input id="glf-code" defaultValue={str(c ? c.code : '')} placeholder="e.g. PT-KSA" />
      </div>
      <div className="field">
        <label>Name</label>
        <input id="glf-name" defaultValue={str(c ? c.name : '')} placeholder="Company legal name" />
      </div>
      <div className="field">
        <label>Base currency</label>
        <select id="glf-cur">
          {g.currencies.map((x, i) => (
            <option key={i} selected={(c ? c.cur : 'USD') === x.code}>
              {x.code}
            </option>
          ))}
        </select>
      </div>
      <div className="field full">
        <label>Notes</label>
        <input id="glf-notes" defaultValue={str(c ? c.notes || '' : '')} />
      </div>
    </div>,
    () => glCoSave(id),
  );
}
export async function glCoSave(id) {
  const code = document.getElementById('glf-code').value.trim();
  const name = document.getElementById('glf-name').value.trim();
  const cur = document.getElementById('glf-cur').value;
  const notes = document.getElementById('glf-notes').value.trim();
  if (!code || !name) return glFormErr('Code and Name are required.');
  const g = glData();
  if (g.companies.some((c) => c.code.toLowerCase() === code.toLowerCase() && c.id !== id))
    return glFormErr('A company with this code already exists.');
  try {
    let saved;
    if (id) {
      const existing = g.companies.find((c) => c.id === id);
      saved = await api('/api/records/glcompanies/' + encodeURIComponent(id), {
        method: 'PUT',
        body: JSON.stringify({ ...existing, code, name, cur, notes }),
      });
    } else {
      saved = await api('/api/records/glcompanies', {
        method: 'POST',
        body: JSON.stringify({
          id: uid(),
          code,
          name,
          cur,
          notes,
          coa: DEF_COA.map((a) => ({ code: a[0], name: a[1], type: a[2] })),
        }),
      });
      glSetActive(saved.id);
    }
    recUpsertLocal('glcompanies', saved);
    closeModal('glformmodal');
    render();
    toast('Saved.', 'ok');
  } catch (e) {
    glFormErr(e.message);
  }
}
export async function glCoDel(id) {
  const g = glData();
  if (g.companies.length < 2) {
    alert('At least one company is required.');
    return;
  }
  const entries = g.journals.filter((j) => j.co === id);
  if (entries.length && !confirm('Company has ' + entries.length + ' journal entries. Delete company AND entries?')) return;
  try {
    for (const j of entries) {
      await api('/api/records/gljournals/' + encodeURIComponent(j.id), { method: 'DELETE' });
      recRemoveLocal('gljournals', j.id);
    }
    await api('/api/records/glcompanies/' + encodeURIComponent(id), { method: 'DELETE' });
    recRemoveLocal('glcompanies', id);
    if (g.activeCo === id) {
      const left = coll('glcompanies');
      glSetActive(left[0] ? left[0].id : null);
    }
    render();
    toast('Company deleted.', 'ok');
  } catch (e) {
    toast('NOT deleted — ' + e.message, 'err');
  }
}
/* ---- fx ---- */
export function renderGlFx() {
  const g = glData(),
    c = glCo(g);
  show(
    document.getElementById('content'),
    <div className="card">
      <div className="card-h">
        {'Currencies & exchange rates'}
        <span className="sp" />
        <button className="btn" onClick={() => glFxOpen(null)}>
          + Add currency
        </button>
      </div>
      <div className="card-b tblwrap">
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Name</th>
              <th className="num">USD per 1 unit</th>
              {c ? (
                <th>
                  {'Cross to '}
                  {c.cur}
                </th>
              ) : null}
              <th />
            </tr>
          </thead>
          <tbody>
            {g.currencies.map((x, i) => (
              <tr key={i}>
                <td>
                  <b>{x.code}</b>
                </td>
                <td>{x.name}</td>
                <td className="num">
                  <input
                    type="number"
                    step="0.000001"
                    defaultValue={x.rate}
                    style={{
                      width: '110px',
                      textAlign: 'right',
                      border: '1px solid var(--line)',
                      borderRadius: '7px',
                      padding: '5px 8px',
                    }}
                    disabled={x.code === 'USD'}
                    ref={on('change', (event) => glFxRateChange(str(x.code), event.currentTarget))}
                  />
                </td>
                {c ? (
                  <td className="num">
                    {'1 '}
                    {x.code}
                    {' = '}
                    {+fxCross(g, x.code, c.cur).toFixed(4)} {c.cur}
                  </td>
                ) : null}
                <td>
                  {x.code !== 'USD' ? (
                    <button className="del" onClick={() => glFxDel(str(x.code))}>
                      ✕
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="hint">
          All rates stored against USD. Cross rates derive automatically. Journal entries capture the rate at posting time —
          history never restates.
        </div>
      </div>
    </div>,
  );
}
export async function glFxRateChange(code, el) {
  const rate = parseFloat(el.value) || 0;
  const g = glData();
  const x = g.currencies.find((y) => y.code === code);
  if (!x) return;
  try {
    const saved = await api('/api/records/glcurrencies/' + encodeURIComponent(code), {
      method: 'PUT',
      body: JSON.stringify({ ...x, rate }),
    });
    recUpsertLocal('glcurrencies', saved);
  } catch (e) {
    toast('Rate NOT saved — ' + e.message, 'err');
    el.value = x.rate;
  }
}
export function glFxOpen(code) {
  const g = glData();
  const x = code ? g.currencies.find((c) => c.code === code) : null;
  glFormShow(
    x ? 'Edit currency' : 'Add currency',
    <div className="fgrid">
      <div className="field">
        <label>ISO code</label>
        <input id="glf-code" defaultValue={str(x ? x.code : '')} placeholder="e.g. QAR" disabled={!!x} />
      </div>
      <div className="field">
        <label>Name</label>
        <input id="glf-name" defaultValue={str(x ? x.name : '')} placeholder="Currency name" />
      </div>
      <div className="field">
        <label>USD per 1 unit</label>
        <input id="glf-rate" type="number" step="0.000001" defaultValue={x ? x.rate : ''} />
      </div>
    </div>,
    () => glFxSave(code),
  );
}
export async function glFxSave(code) {
  const newCode = code || document.getElementById('glf-code').value.trim().toUpperCase();
  const name = document.getElementById('glf-name').value.trim();
  const rate = parseFloat(document.getElementById('glf-rate').value);
  if (!newCode || !name || !(rate > 0)) return glFormErr('Code, name and a positive rate are required.');
  const g = glData();
  if (!code && g.currencies.some((c) => c.code === newCode)) return glFormErr(newCode + ' already exists.');
  try {
    const saved = await api('/api/records/glcurrencies' + (code ? '/' + encodeURIComponent(code) : ''), {
      method: code ? 'PUT' : 'POST',
      body: JSON.stringify({ id: newCode, code: newCode, name, rate }),
    });
    recUpsertLocal('glcurrencies', saved);
    closeModal('glformmodal');
    render();
    toast('Saved.', 'ok');
  } catch (e) {
    glFormErr(e.message);
  }
}
export async function glFxDel(code) {
  const g = glData();
  if (g.companies.some((c) => c.cur === code)) {
    alert('A company uses ' + code + ' as base.');
    return;
  }
  try {
    await api('/api/records/glcurrencies/' + encodeURIComponent(code), { method: 'DELETE' });
    recRemoveLocal('glcurrencies', code);
    render();
  } catch (e) {
    toast('NOT deleted — ' + e.message, 'err');
  }
}
/* ---- coa ---- */
export function renderGlCoa() {
  const g = glData(),
    c = glCo(g);
  if (!c)
    return glEmptyState(
      'No companies yet.',
      <button className="btn" onClick={() => glCoOpen(null)}>
        + Add your first company
      </button>,
    );
  const bal = glBalances(g, c.id);
  show(
    document.getElementById('content'),
    <>
      {coPicker(g)}
      <div className="card">
        <div className="card-h">
          {'Chart of accounts — '}
          {c.code}
          <span className="sp" />
          <button className="btn" onClick={() => glCoaOpen()}>
            + Add account
          </button>
        </div>
        <div className="card-b tblwrap">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>Account</th>
                <th>Type</th>
                <th className="num">Balance ({c.cur})</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {c.coa.map((a, i) => {
                const b = bal[a.code] || { dr: 0, cr: 0 };
                const net = a.type === 'Asset' || a.type === 'Expense' ? b.dr - b.cr : b.cr - b.dr;
                return (
                  <tr key={i}>
                    <td className="num">{a.code}</td>
                    <td>{a.name}</td>
                    <td>
                      <span className="pill b">{a.type}</span>
                    </td>
                    <td className="num">{fmt(net)}</td>
                    <td>
                      <button className="del" onClick={() => glCoaDel(str(a.code))}>
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>,
  );
}
export function glCoaOpen() {
  glFormShow(
    'Add account',
    <div className="fgrid">
      <div className="field">
        <label>Account code</label>
        <input id="glf-code" placeholder="e.g. 5600" />
      </div>
      <div className="field">
        <label>Account name</label>
        <input id="glf-name" placeholder="e.g. Marketing Expense" />
      </div>
      <div className="field">
        <label>Type</label>
        <select id="glf-type">
          <option>Asset</option>
          <option>Liability</option>
          <option>Equity</option>
          <option>Income</option>
          <option selected>Expense</option>
        </select>
      </div>
    </div>,
    glCoaSave,
  );
}
export async function glCoaSave() {
  const code = document.getElementById('glf-code').value.trim();
  const name = document.getElementById('glf-name').value.trim();
  const type = document.getElementById('glf-type').value;
  if (!code || !name) return glFormErr('Code and name are required.');
  const g = glData(),
    c = glCo(g);
  if (c.coa.some((a) => a.code === code)) return glFormErr('Code already exists.');
  const coa = [...c.coa, { code, name, type }].sort((a, b) => a.code.localeCompare(b.code));
  try {
    const saved = await api('/api/records/glcompanies/' + encodeURIComponent(c.id), {
      method: 'PUT',
      body: JSON.stringify({ ...c, coa }),
    });
    recUpsertLocal('glcompanies', saved);
    closeModal('glformmodal');
    render();
    toast('Account added.', 'ok');
  } catch (e) {
    glFormErr(e.message);
  }
}
export async function glCoaDel(code) {
  const g = glData(),
    c = glCo(g);
  if (g.journals.some((j) => j.co === c.id && j.lines.some((l) => l.acct === code))) {
    alert('Account has postings — cannot delete.');
    return;
  }
  const coa = c.coa.filter((a) => a.code !== code);
  try {
    const saved = await api('/api/records/glcompanies/' + encodeURIComponent(c.id), {
      method: 'PUT',
      body: JSON.stringify({ ...c, coa }),
    });
    recUpsertLocal('glcompanies', saved);
    render();
  } catch (e) {
    toast('NOT deleted — ' + e.message, 'err');
  }
}

/* ---- journal entries ---- */
export let JE_LINES = [];
export function renderGlJe() {
  const g = glData(),
    c = glCo(g);
  if (!c)
    return glEmptyState(
      'No companies yet.',
      <button className="btn" onClick={() => glCoOpen(null)}>
        + Add your first company
      </button>,
    );
  if (!JE_LINES.length)
    JE_LINES = [
      { acct: '', desc: '', dr: '', cr: '' },
      { acct: '', desc: '', dr: '', cr: '' },
    ];
  show(
    document.getElementById('content'),
    <>
      {coPicker(g)}
      <div className="card">
        <div className="card-h">
          {'New journal entry — '}
          {c.code}
          {' ('}
          {c.cur})
        </div>
        <div className="card-b">
          <div className="fgrid">
            <div className="field">
              <label>Date</label>
              <input type="date" id="je-date" defaultValue={today()} />
            </div>
            <div className="field">
              <label>Reference</label>
              <input id="je-ref" placeholder="INV-001 / bank ref" />
            </div>
            <div className="field">
              <label>Currency</label>
              <select
                id="je-cur"
                onChange={(event) =>
                  (document.getElementById('je-rate').value = +fxCross(glData(), event.currentTarget.value, str(c.cur)).toFixed(
                    6,
                  ))
                }
              >
                {g.currencies.map((x, i) => (
                  <option key={i} selected={x.code === c.cur}>
                    {x.code}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>
                {'Rate → '}
                {c.cur}
              </label>
              <input id="je-rate" type="number" step="0.000001" defaultValue="1" />
            </div>
            <div className="field full">
              <label>Memo</label>
              <input id="je-memo" />
            </div>
          </div>
          <div style={{ marginTop: '13px' }}>
            <div className="jl jl-h">
              <div>Account</div>
              <div>Line description</div>
              <div style={{ textAlign: 'right' }}>Debit</div>
              <div style={{ textAlign: 'right' }}>Credit</div>
              <div />
            </div>
            <div id="je-lines" />
            <button
              className="btn ghost small"
              onClick={() => {
                JE_LINES.push({ acct: '', desc: '', dr: '', cr: '' });
                drawJeLines();
              }}
            >
              + Add line
            </button>
          </div>
          <div className="balbar bad" id="je-bal" />
          <div className="actions">
            <button className="btn" id="je-post-btn" onClick={() => jePost()}>
              Post entry
            </button>
            <button
              className="btn ghost"
              onClick={() => {
                JE_LINES = [];
                renderGlJe();
              }}
            >
              Clear
            </button>
          </div>
        </div>
      </div>
      <div className="card">
        <div className="card-h">
          {'Posted entries — '}
          {c.code}
          <span className="sp" />
          <ExportButtons id="xt-je" name="journal-entries" />
        </div>
        <div className="card-b tblwrap" id="xt-je">
          {glJeTable(g, c)}
        </div>
      </div>
    </>,
  );
  drawJeLines();
}
export function drawJeLines() {
  const g = glData(),
    c = glCo(g);
  const opts = c.coa.map((a, i) => (
    <option key={i} value={a.code}>
      {a.code}
      {' · '}
      {a.name}
    </option>
  ));
  show(
    document.getElementById('je-lines'),
    JE_LINES.map((l, i) => (
      <div key={i} className="jl">
        <select defaultValue={str(l.acct)} onChange={(event) => (JE_LINES[i].acct = event.currentTarget.value)}>
          <option value="" />
          {opts}
        </select>
        <input defaultValue={str(l.desc)} onInput={(event) => (JE_LINES[i].desc = event.currentTarget.value)} />
        <input
          type="number"
          step="0.01"
          style={{ textAlign: 'right' }}
          defaultValue={str(l.dr)}
          onInput={(event) => {
            JE_LINES[i].dr = event.currentTarget.value;
            jeBal();
          }}
        />
        <input
          type="number"
          step="0.01"
          style={{ textAlign: 'right' }}
          defaultValue={str(l.cr)}
          onInput={(event) => {
            JE_LINES[i].cr = event.currentTarget.value;
            jeBal();
          }}
        />
        <button
          className="del"
          onClick={() => {
            JE_LINES.splice(i, 1);
            drawJeLines();
          }}
        >
          ✕
        </button>
      </div>
    )),
  );
  jeBal();
}
export function jeTotals() {
  let dr = 0,
    cr = 0;
  JE_LINES.forEach((l) => {
    dr += parseFloat(l.dr) || 0;
    cr += parseFloat(l.cr) || 0;
  });
  return { dr, cr };
}
export function jeBal() {
  const { dr, cr } = jeTotals();
  const el = document.getElementById('je-bal');
  if (!el) return;
  const ok = dr > 0 && Math.abs(dr - cr) < 0.005;
  el.className = 'balbar ' + (ok ? 'ok' : 'bad');
  el.textContent = 'Dr ' + fmt(dr) + ' / Cr ' + fmt(cr) + (ok ? ' — balanced' : ' — not balanced');
}
export async function jePost() {
  const g = glData(),
    c = glCo(g);
  const { dr, cr } = jeTotals();
  if (!(dr > 0 && Math.abs(dr - cr) < 0.005)) {
    alert('Entry must balance (debits = credits, > 0).');
    return;
  }
  if (JE_LINES.some((l) => (parseFloat(l.dr) || 0 || parseFloat(l.cr) || 0) && !l.acct)) {
    alert('Every line with an amount needs an account.');
    return;
  }
  const btn = document.getElementById('je-post-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Posting…';
  }
  const nextNo = g.journals.reduce((m, j) => Math.max(m, +j.jeno || 0), 0) + 1;
  const rec = {
    id: uid(),
    jeno: nextNo,
    co: c.id,
    date: document.getElementById('je-date').value || today(),
    ref: document.getElementById('je-ref').value,
    memo: document.getElementById('je-memo').value,
    cur: document.getElementById('je-cur').value,
    rate: parseFloat(document.getElementById('je-rate').value) || 1,
    lines: JE_LINES.filter((l) => parseFloat(l.dr) || 0 || parseFloat(l.cr) || 0).map((l) => ({
      acct: l.acct,
      desc: l.desc,
      dr: parseFloat(l.dr) || 0,
      cr: parseFloat(l.cr) || 0,
    })),
  };
  try {
    const saved = await api('/api/records/gljournals', { method: 'POST', body: JSON.stringify(rec) });
    recUpsertLocal('gljournals', saved);
    JE_LINES = [];
    render();
    toast('Entry posted — ' + jeLabel(saved) + '.', 'ok');
  } catch (e) {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Post entry';
    }
    toast('NOT posted — ' + e.message, 'err');
  }
}
export async function glJeDel(id) {
  if (!confirm('Delete this entry?')) return;
  try {
    await api('/api/records/gljournals/' + encodeURIComponent(id), { method: 'DELETE' });
    recRemoveLocal('gljournals', id);
    render();
  } catch (e) {
    toast('NOT deleted — ' + e.message, 'err');
  }
}
export function glJeTable(g, c) {
  const list = g.journals
    .filter((j) => j.co === c.id)
    .slice()
    .sort((a, b) => (+a.jeno || 0) - (+b.jeno || 0))
    .reverse();
  if (!list.length) return <div className="empty">No journal entries yet.</div>;
  return (
    <table>
      <thead>
        <tr>
          <th>Entry</th>
          <th>Date</th>
          <th>Ref</th>
          <th>Memo</th>
          <th>Cur</th>
          <th className="num">Rate</th>
          <th className="num">Amount</th>
          <th className="num">Base ({c.cur})</th>
          <th className="no-print" />
        </tr>
      </thead>
      <tbody>
        {list.map((j, i) => {
          const amt = j.lines.reduce((s, l) => s + l.dr, 0);
          return (
            <tr key={i}>
              <td>
                <b>{jeLabel(j)}</b>
              </td>
              <td>{j.date}</td>
              <td>{j.ref || ''}</td>
              <td>{j.memo || ''}</td>
              <td>{j.cur}</td>
              <td className="num">{j.rate}</td>
              <td className="num">{fmt(amt)}</td>
              <td className="num">{fmt(amt * j.rate)}</td>
              <td className="no-print">
                <button className="del" onClick={() => glJeDel(str(j.id))}>
                  ✕
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
/* ---- ledger ---- */
export let glAcctSel = '';

/* ---- statements ---- */

export function glPlData(g, c) {
  const bal = glBalances(g, c.id);
  const sec = (type, sign) => {
    let tot = 0;
    const lines = c.coa
      .filter((a) => a.type === type && bal[a.code])
      .map((a) => {
        const b = bal[a.code];
        const net = sign > 0 ? b.cr - b.dr : b.dr - b.cr;
        tot += net;
        return { code: a.code, name: a.name, net };
      });
    return { lines, tot };
  };
  return {
    inc: sec('Income', 1),
    exp: sec('Expense', -1),
    as: sec2(g, c, 'Asset', 1),
    li: sec2(g, c, 'Liability', -1),
    eq: sec2(g, c, 'Equity', -1),
  };
}
export function sec2(g, c, type, sign) {
  const bal = glBalances(g, c.id);
  let tot = 0;
  const lines = c.coa
    .filter((a) => a.type === type && bal[a.code])
    .map((a) => {
      const b = bal[a.code];
      const net = sign > 0 ? b.dr - b.cr : b.cr - b.dr;
      tot += net;
      return { code: a.code, name: a.name, net };
    });
  return { lines, tot };
}

export let consCur = 'USD';

/* Other files change these through here: an import is read-only. */
export function set_JE_LINES(v) {
  return (JE_LINES = v);
}
export function set_glAcctSel(v) {
  return (glAcctSel = v);
}
export function set_consCur(v) {
  return (consCur = v);
}
