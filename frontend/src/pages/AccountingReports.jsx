/* Accounting's read-only screens: ledger, trial balance, profit & loss,
   balance sheet, group view, and the bank / purpose code tables. */
import { Fragment } from 'react';
import {
  HBL_BANK_CODES,
  HBL_PURPOSE_CODES,
  HBL_SALARY_PURPOSE_CODE,
  consCur,
  fxCross,
  glAcctSel,
  glBalances,
  glCo,
  glCoOpen,
  glData,
  glPlData,
  glSetActive,
  glTypeTotals,
  jeLabel,
  set_consCur,
  set_glAcctSel,
} from '../modules/accounting/ledger.jsx';
import { fmt } from '../modules/core/storage.jsx';
import { render } from '../modules/core/router.jsx';
import { ExportButtons } from '../ui/parts.jsx';
import { showPage } from '../ui/show.jsx';

const SELECT = { padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px' };
const Num = ({ children }) => <td className="num">{children}</td>;
const amount = (n) => (n ? fmt(n) : '');

function CompanyPicker({ g }) {
  return (
    <div className="field" style={{ maxWidth: '340px', marginBottom: '14px' }}>
      <label>Active company</label>
      <select
        key={g.activeCo}
        defaultValue={g.activeCo}
        onChange={(e) => {
          glSetActive(e.target.value);
          render();
        }}
      >
        {g.companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.code} — {c.name} ({c.cur})
          </option>
        ))}
      </select>
    </div>
  );
}

function NoCompany() {
  return (
    <div className="card">
      <div className="card-h">Accounting</div>
      <div className="card-b">
        <div className="empty">No companies yet.</div>
        <button className="btn" onClick={() => glCoOpen(null)}>
          + Add your first company
        </button>
      </div>
    </div>
  );
}

/* The card a report sits in, with its download buttons. */
function Report({ title, tools, id, file, children }) {
  return (
    <div className="card">
      <div className="card-h">
        {title}
        <span className="sp" />
        {tools}
        <ExportButtons id={id} name={file} />
      </div>
      <div className="card-b tblwrap" id={id}>
        {children}
      </div>
    </div>
  );
}

/* Every report but the group view is about one company. */
function forCompany(Screen) {
  return function CompanyScreen() {
    const g = glData(),
      c = glCo(g);
    return c ? (
      <>
        <CompanyPicker g={g} />
        <Screen g={g} c={c} />
      </>
    ) : (
      <NoCompany />
    );
  };
}

function Balance({ ok, good, bad }) {
  return (
    <div className={'balbar ' + (ok ? 'ok' : 'bad')} style={{ marginTop: '10px' }}>
      {ok ? good : bad}
    </div>
  );
}

const Ledger = forCompany(({ g, c }) => {
  const acct = c.coa.find((a) => a.code === glAcctSel);
  const rows = [];
  if (acct) {
    let run = 0;
    g.journals
      .filter((j) => j.co === c.id)
      .forEach((j) =>
        j.lines.forEach((l) => {
          if (l.acct !== acct.code) return;
          const dr = l.dr * j.rate,
            cr = l.cr * j.rate;
          run += acct.type === 'Asset' || acct.type === 'Expense' ? dr - cr : cr - dr;
          rows.push({ j, l, dr, cr, run });
        }),
      );
  }
  const pick = (
    <select
      key={glAcctSel}
      defaultValue={glAcctSel}
      style={SELECT}
      onChange={(e) => {
        set_glAcctSel(e.target.value);
        render();
      }}
    >
      <option value="">— choose account —</option>
      {c.coa.map((a) => (
        <option key={a.code} value={a.code}>
          {a.code} · {a.name}
        </option>
      ))}
    </select>
  );
  return (
    <Report title={'General ledger — ' + c.code} tools={pick} id="xt-led" file="general-ledger">
      {!acct ? (
        <div className="hint">Choose an account to view its ledger.</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Entry</th>
              <th>Ref</th>
              <th>Description</th>
              <th>Cur</th>
              <th className="num">Debit</th>
              <th className="num">Credit</th>
              <th className="num">Balance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ j, l, dr, cr, run }, i) => (
              <tr key={i}>
                <td>{j.date}</td>
                <td>{jeLabel(j)}</td>
                <td>{j.ref || ''}</td>
                <td>{l.desc || j.memo || ''}</td>
                <td>
                  {j.cur}
                  {j.cur !== c.cur ? ' @ ' + j.rate : ''}
                </td>
                <Num>{amount(dr)}</Num>
                <Num>{amount(cr)}</Num>
                <Num>{fmt(run)}</Num>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan="8" className="empty">
                  No postings.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </Report>
  );
});

const TrialBalance = forCompany(({ g, c }) => {
  const bal = glBalances(g, c.id);
  const rows = c.coa
    .filter((a) => bal[a.code])
    .map((a) => {
      const net = bal[a.code].dr - bal[a.code].cr;
      return { a, dr: net > 0 ? net : 0, cr: net < 0 ? -net : 0 };
    });
  const dr = rows.reduce((s, r) => s + r.dr, 0),
    cr = rows.reduce((s, r) => s + r.cr, 0);
  return (
    <Report title={`Trial balance — ${c.code} (${c.cur})`} id="xt-tb" file="trial-balance">
      <table>
        <thead>
          <tr>
            <th>Code</th>
            <th>Account</th>
            <th>Type</th>
            <th className="num">Debit</th>
            <th className="num">Credit</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.a.code}>
              <Num>{r.a.code}</Num>
              <td>{r.a.name}</td>
              <td>{r.a.type}</td>
              <Num>{amount(r.dr)}</Num>
              <Num>{amount(r.cr)}</Num>
            </tr>
          ))}
          <tr className="tot">
            <td colSpan="3">TOTAL</td>
            <Num>{fmt(dr)}</Num>
            <Num>{fmt(cr)}</Num>
          </tr>
        </tbody>
      </table>
      <Balance
        ok={Math.abs(dr - cr) < 0.01}
        good="Trial balance is in balance."
        bad={'Out of balance by ' + fmt(Math.abs(dr - cr))}
      />
    </Report>
  );
});

/* Sections of [heading, lines, total label, total]; `extra` goes under a section's lines. */
function Statement({ sections, children }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Code</th>
          <th>Account</th>
          <th className="num">Amount</th>
        </tr>
      </thead>
      <tbody>
        {sections.map((s) => (
          <Fragment key={s.name}>
            <tr className="tot">
              <td colSpan="3">{s.name}</td>
            </tr>
            {s.lines.map((l) => (
              <tr key={l.code}>
                <Num>{l.code}</Num>
                <td>{l.name}</td>
                <Num>{fmt(l.net)}</Num>
              </tr>
            ))}
            {s.extra}
            <Total label={s.label} n={s.total} />
          </Fragment>
        ))}
        {children}
      </tbody>
    </table>
  );
}
const Total = ({ label, n }) => (
  <tr className="tot">
    <td colSpan="2">{label}</td>
    <Num>{fmt(n)}</Num>
  </tr>
);

const ProfitLoss = forCompany(({ g, c }) => {
  const d = glPlData(g, c),
    net = d.inc.tot - d.exp.tot;
  return (
    <Report title={`Profit & loss — ${c.code} (${c.cur})`} id="xt-pl" file="profit-and-loss">
      <Statement
        sections={[
          { name: 'REVENUE', lines: d.inc.lines, label: 'Total revenue', total: d.inc.tot },
          { name: 'EXPENSES', lines: d.exp.lines, label: 'Total expenses', total: d.exp.tot },
        ]}
      >
        <Total label={'NET ' + (net >= 0 ? 'PROFIT' : 'LOSS')} n={net} />
      </Statement>
    </Report>
  );
});

const BalanceSheet = forCompany(({ g, c }) => {
  const d = glPlData(g, c),
    ni = d.inc.tot - d.exp.tot,
    other = d.li.tot + d.eq.tot + ni;
  return (
    <Report title={`Balance sheet — ${c.code} (${c.cur})`} id="xt-bs" file="balance-sheet">
      <Statement
        sections={[
          { name: 'ASSETS', lines: d.as.lines, label: 'Total assets', total: d.as.tot },
          { name: 'LIABILITIES', lines: d.li.lines, label: 'Total liabilities', total: d.li.tot },
          {
            name: 'EQUITY',
            lines: d.eq.lines,
            label: 'Total equity',
            total: d.eq.tot + ni,
            extra: (
              <tr>
                <Num>—</Num>
                <td>Current period net income</td>
                <Num>{fmt(ni)}</Num>
              </tr>
            ),
          },
        ]}
      >
        <Total label="LIABILITIES + EQUITY" n={other} />
      </Statement>
      <Balance
        ok={Math.abs(d.as.tot - other) < 0.01}
        good="Balance sheet balances."
        bad={'Difference: ' + fmt(d.as.tot - other)}
      />
    </Report>
  );
});

function Consolidated() {
  const g = glData();
  const rows = g.companies.map((x) => {
    const t = glTypeTotals(g, x),
      r = fxCross(g, x.cur, consCur);
    return { x, r, v: [t.Asset * r, t.Liability * r, t.Income * r, t.Expense * r], net: (t.Income - t.Expense) * r };
  });
  const sum = [0, 1, 2, 3].map((i) => rows.reduce((s, r) => s + r.v[i], 0));
  const pick = (
    <select
      key={consCur}
      defaultValue={consCur}
      style={SELECT}
      onChange={(e) => {
        set_consCur(e.target.value);
        render();
      }}
    >
      {g.currencies.map((x) => (
        <option key={x.code}>{x.code}</option>
      ))}
    </select>
  );
  return (
    <Report title="Consolidated group view" tools={pick} id="xt-cons" file="consolidated-group">
      <table>
        <thead>
          <tr>
            <th>Code</th>
            <th>Company</th>
            <th>Base → {consCur}</th>
            <th className="num">Assets</th>
            <th className="num">Liabilities</th>
            <th className="num">Revenue</th>
            <th className="num">Expenses</th>
            <th className="num">Net income</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ x, r, v, net }) => (
            <tr key={x.id}>
              <Num>{x.code}</Num>
              <td>{x.name}</td>
              <td>
                {x.cur} @ {+r.toFixed(4)}
              </td>
              {v.map((n, i) => (
                <Num key={i}>{fmt(n)}</Num>
              ))}
              <Num>{fmt(net)}</Num>
            </tr>
          ))}
          <tr className="tot">
            <td colSpan="3">GROUP TOTAL ({consCur})</td>
            {sum.map((n, i) => (
              <Num key={i}>{fmt(n)}</Num>
            ))}
            <Num>{fmt(sum[2] - sum[3])}</Num>
          </tr>
        </tbody>
      </table>
      <div className="hint">
        Each company converts from its base currency at the current FX table rate (period-end method). Posted entries are never
        restated.
      </div>
    </Report>
  );
}

function Codes() {
  return (
    <>
      <Report title="1-Link Bank Codes" id="xt-bankcodes" file="hbl-bank-codes">
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Bank</th>
            </tr>
          </thead>
          <tbody>
            {HBL_BANK_CODES.map(([code, name]) => (
              <tr key={code + name}>
                <Num>{code}</Num>
                <td>{name}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="hint">
          Used by Payroll / Slips → a saved month → "HBL→IBFT" to turn each employee’s Bank Name on file into the code the bank’s
          upload format expects.
        </div>
      </Report>
      <Report title="HBL Purpose of Payment Codes" id="xt-purposecodes" file="hbl-purpose-of-payment-codes">
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Purpose of Payment</th>
            </tr>
          </thead>
          <tbody>
            {HBL_PURPOSE_CODES.map(([code, name]) => {
              const salary = code === HBL_SALARY_PURPOSE_CODE;
              return (
                <tr key={code + name} style={salary ? { background: 'var(--teal-t)' } : undefined}>
                  <Num>{code}</Num>
                  <td>
                    {name}
                    {salary && (
                      <>
                        {' '}
                        <span className="pill g">used for Payroll</span>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="hint">Payroll’s HBL→IBFT export always uses code {HBL_SALARY_PURPOSE_CODE} (Salary).</div>
      </Report>
    </>
  );
}

export function renderGlLedger() {
  showPage(<Ledger />);
}
export function renderGlTb() {
  showPage(<TrialBalance />);
}
export function renderGlPl() {
  showPage(<ProfitLoss />);
}
export function renderGlBs() {
  showPage(<BalanceSheet />);
}
export function renderGlCons() {
  showPage(<Consolidated />);
}
export function renderGlRefs() {
  showPage(<Codes />);
}
