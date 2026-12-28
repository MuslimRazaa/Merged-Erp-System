import { collRead } from '../modules/crm/services.jsx';
import { fmt, lsGet, today } from '../modules/core/storage.jsx';
import { go } from '../modules/core/navigation.js';
import { stdList } from '../modules/home/dashboard.js';
import { glCo, glData, glTypeTotals } from '../modules/accounting/ledger.jsx';
import { Kpis } from '../ui/parts.jsx';
import { showPage } from '../ui/show.jsx';

const QUICK = [
  ['crm_customers', 'Customers'],
  ['crm_rfqs', 'RFQs'],
  ['m_leads', 'Leads'],
  ['m_invoices', 'Invoices'],
  ['m_purchaseorders', 'Purchase Orders'],
  ['m_items', 'Item Master'],
  ['m_assets', 'Assets'],
  ['hr_employees', 'Employees'],
  ['m_ncrs', 'NCR / CAPA'],
  ['m_audits', 'Audits'],
  ['gl_je', 'Journal Entry'],
  ['insp_report', 'Inspection Report'],
  ['m_calibrations', 'M&TE Register'],
];
const STANDARDS = ['ISO 9001', 'ISO 14001', 'ISO 45001', 'API Q2', 'ISO 17020', 'ISO 17025', 'ISO 27001'];

function ComplianceSnapshot() {
  const docs = collRead('docs'),
    audits = collRead('audits'),
    ncrs = collRead('ncrs'),
    risks = collRead('risks'),
    tr = collRead('trainings');
  const yr = String(new Date().getFullYear());
  const openRisks = risks.filter((r) => r.status !== 'Closed' && r.status !== 'Accepted');
  const noStdRisks = openRisks.filter((r) => !stdList(r).some((x) => STANDARDS.includes(x))).length;
  const soon = today(new Date(Date.now() + 30 * 864e5));
  return (
    <>
      <table>
        <thead>
          <tr>
            <th>Standard</th>
            <th className="num">Approved docs</th>
            <th className="num">Audits (year)</th>
            <th className="num">Open NCRs</th>
            <th className="num">Open risks</th>
          </tr>
        </thead>
        <tbody>
          {STANDARDS.map((s) => {
            // an older audit saved as "Integrated" covered every standard
            const a = audits.filter(
              (r) => (stdList(r).includes(s) || r.std === 'Integrated') && String(r.date || '').slice(0, 4) === yr,
            ).length;
            const n = ncrs.filter((r) => stdList(r).includes(s) && r.status !== 'Closed').length;
            return (
              <tr key={s}>
                <td>
                  <b>{s}</b>
                </td>
                <td className="num">{docs.filter((r) => stdList(r).includes(s) && r.status === 'Approved').length}</td>
                <td className="num">{a}</td>
                <td className="num" style={n ? { color: 'var(--rose)', fontWeight: 700 } : undefined}>
                  {n}
                </td>
                <td className="num">{openRisks.filter((r) => stdList(r).includes(s)).length}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="hint">
        Expired training certificates: {tr.filter((r) => r.status === 'Expired').length} · Docs due for review in 30 days:{' '}
        {docs.filter((r) => r.review && r.review <= soon && r.status === 'Approved').length}
        {noStdRisks ? ' · Open risks with no standard set: ' + noStdRisks : ''}
      </div>
    </>
  );
}

function Dashboard() {
  const g = glData(),
    c = glCo(g),
    t = c ? glTypeTotals(g, c) : null;
  const inv = collRead('invoices'),
    ncr = collRead('ncrs'),
    cal = collRead('calibrations'),
    emp = collRead('employees'),
    lib = lsGet('ir_library', []);
  const ar = inv
    .filter((r) => ['Issued', 'Partially paid', 'Overdue'].includes(r.status))
    .reduce((s, r) => s + (+r.amount || 0) + (+r.tax || 0), 0);
  const openNcr = ncr.filter((r) => r.status !== 'Closed').length;
  const overdue = cal.filter((r) => r.status === 'Overdue').length;
  return (
    <>
      <Kpis
        items={[
          { l: 'Outstanding AR', n: fmt(ar) },
          ...(c ? [{ l: 'Net income — ' + c.code + ' (' + c.cur + ')', n: fmt(t.Income - t.Expense) }] : []),
          { l: 'Open NCRs', n: openNcr, warn: openNcr > 0 },
          { l: 'Calibration overdue', n: overdue, warn: overdue > 0 },
          { l: 'Active employees', n: emp.filter((r) => r.status === 'Active').length },
          { l: 'Saved inspection reports', n: lib.length },
        ]}
      />
      <div className="card">
        <div className="card-h">Quick actions</div>
        <div className="card-b">
          <div className="fgrid">
            {QUICK.map(([id, name]) => (
              <button key={id} className="btn ghost" style={{ justifyContent: 'center' }} onClick={() => go(id)}>
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="card">
        <div className="card-h">Compliance snapshot — ISO 9001 / 14001 / 45001 · API Q2 · ISO 17020 / 17025 · ISO 27001</div>
        <div className="card-b tblwrap">
          <ComplianceSnapshot />
        </div>
      </div>
    </>
  );
}

export function renderDashboard() {
  showPage(<Dashboard />);
}
