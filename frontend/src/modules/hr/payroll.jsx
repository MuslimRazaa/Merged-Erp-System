import { show } from '../../ui/show.jsx';
import { on, str } from '../../ui/dom.js';
import { esc, fmt, toast, today } from '../core/storage.jsx';
import { api } from '../core/auth.js';
import { PdfDoc } from '../pdf/engine.js';
import { buildXlsxBlob, dlBlob, dlXlsx } from '../core/export.js';

/* ================================================================
   PAYROLL — pick a date range (the company's cycle is 25th-to-25th; e.g.
   25-Aug to 25-Sep = September's payroll, shown automatically), then either
   Department-wise or Employee-wise (multi-select, each revealed only after
   the mode is chosen), then Generate — pulls straight from the Attendance
   Report's own day-by-day data (routes/attendance.js) plus each employee's
   Gross Salary/Field Allowance already on file.
   ================================================================ */
export let PR_MODE = '',
  PR_DEPTS = new Set(),
  PR_EMPS = new Set(),
  PR_DEPT_LIST = [],
  PR_EMP_LIST = [],
  PR_REPORT = null,
  PR_SAVED = false;
export function prMonthLabel(toDateStr) {
  if (!toDateStr) return '';
  const d = new Date(toDateStr + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}
/* ---- Salaried income-tax calculator (same slabs the Payroll uses: backend FBR_SLABS_BY_TAX_YEAR) ---- */
export let TC = { salary: '', period: 'monthly', year: '', res: null, err: '' };
export async function renderTaxCalc() {
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h">
        Salaried Income Tax Calculator
        <span className="hint" style={{ fontWeight: '400' }}>
          {' — same FBR slabs the Payroll uses, so the numbers always match'}
        </span>
      </div>
      <div className="fgrid">
        <div className="field">
          <label>Tax Year</label>
          <select id="tc-year" onChange={() => tcRun()} />
        </div>
        <div className="field">
          <label>Salary is</label>
          <select id="tc-period" onChange={() => tcRun()}>
            <option value="monthly" selected={TC.period === 'monthly'}>
              Monthly (gross)
            </option>
            <option value="annual" selected={TC.period === 'annual'}>
              Annual (gross)
            </option>
          </select>
        </div>
        <div className="field">
          <label>Gross Salary (PKR)</label>
          <input
            id="tc-salary"
            type="number"
            min="0"
            step="any"
            placeholder="e.g. 200000"
            defaultValue={str(TC.salary)}
            onInput={() => tcRun()}
          />
        </div>
      </div>
      <div id="tc-err" className="hint" style={{ color: '#b00020' }} />
      <div id="tc-out" />
      <div className="hint" style={{ marginTop: '12px' }}>
        Estimate on salary income only (no surcharge, no other taxable heads or rebates). Confirm against the current FBR
        notification.
      </div>
    </div>,
  );
  await tcRun(true);
}
export let __tcT = null;
export function tcRun(now) {
  clearTimeout(__tcT);
  __tcT = setTimeout(
    async () => {
      const sal = document.getElementById('tc-salary'),
        per = document.getElementById('tc-period'),
        yr = document.getElementById('tc-year');
      if (!sal) return;
      TC.salary = sal.value;
      TC.period = per.value;
      if (yr.value) TC.year = yr.value;
      const out = document.getElementById('tc-out'),
        err = document.getElementById('tc-err');
      try {
        const q =
          '?salary=' +
          encodeURIComponent(TC.salary === '' ? 0 : TC.salary) +
          '&period=' +
          TC.period +
          (TC.year ? '&taxYear=' + TC.year : '');
        const r = await api('/api/payroll/tax-calc' + q);
        if (!yr.options.length) {
          show(
            yr,
            r.availableYears.map((y, i) => (
              <option key={i} value={y.taxYear}>
                {y.label}
              </option>
            )),
          );
        }
        yr.value = String(r.taxYear);
        TC.year = String(r.taxYear);
        err.textContent = '';
        if (TC.salary === '') {
          show(out, null);
          return;
        }
        const row = (a, b, c2, bold) => (
          <tr style={bold ? { fontWeight: '700' } : undefined}>
            <td>{a}</td>
            <td className="num">{fmt(b)}</td>
            <td className="num">{fmt(c2)}</td>
          </tr>
        );
        show(
          out,
          <>
            <div className="tbl-wrap" style={{ marginTop: '14px' }}>
              <table>
                <thead>
                  <tr>
                    <th />
                    <th className="num">Monthly (PKR)</th>
                    <th className="num">Annual (PKR)</th>
                  </tr>
                </thead>
                <tbody>
                  {row('Gross Income', r.monthlyGross, r.annualGross)}
                  {row('Income Tax', r.monthlyTax, r.annualTax, true)}
                  {row('Net Income', r.monthlyNet, r.annualNet, true)}
                </tbody>
              </table>
            </div>
            <div className="hint" style={{ margin: '8px 0' }}>
              {'Effective rate: '}
              <b>{r.effectiveRatePct.toFixed(2)}%</b>
            </div>
            <div className="tbl-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Slab (annual income)</th>
                    <th className="num">Rate</th>
                    <th className="num">Income in slab</th>
                  </tr>
                </thead>
                <tbody>
                  {r.slabs.map((x, i) => (
                    <tr key={i}>
                      <td>
                        {fmt(x.from).replace('.00', '')}
                        {' – '}
                        {x.to == null ? 'and above' : fmt(x.to).replace('.00', '')}
                      </td>
                      <td className="num">{(x.rate * 100).toFixed(0)}%</td>
                      <td className="num">{fmt(x.taxableInSlab)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>,
        );
      } catch (e) {
        err.textContent = e.message;
        show(out, null);
      }
    },
    now === true ? 0 : 250,
  );
}
export async function renderPayroll() {
  const c = document.getElementById('content');
  const to = window.__prTo || today();
  const from =
    window.__prFrom ||
    (() => {
      const d = new Date(to + 'T00:00:00');
      d.setMonth(d.getMonth() - 1);
      d.setDate(25);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    })();
  window.__prFrom = from;
  window.__prTo = to;
  show(
    c,
    <>
      <div className="card">
        <div className="card-h">
          Generate Payroll
          <span className="hint" style={{ fontWeight: '400' }}>
            {" — pulls from the live Attendance Report + each employee's Gross Salary on file"}
          </span>
        </div>
        <div className="card-b">
          <div className="fgrid">
            <div className="field">
              <label>From</label>
              <input type="date" id="pr-from" defaultValue={from} ref={on('change', () => prDateChanged())} />
            </div>
            <div className="field">
              <label>To</label>
              <input type="date" id="pr-to" defaultValue={to} ref={on('change', () => prDateChanged())} />
            </div>
            <div className="field">
              <label>Payroll Month</label>
              <input id="pr-month" defaultValue={str(prMonthLabel(to))} disabled />
            </div>
          </div>
          <div className="hint" style={{ margin: '6px 0 14px' }}>
            {'Company cycle: 25th of one month to 25th of the next — e.g. 25-Aug to 25-Sep is '}
            <b>September</b>'s payroll. The Payroll Month above always follows the "To" date.
          </div>
          <div className="fgrid">
            <div className="field">
              <label>Payroll For</label>
              <select id="pr-mode" onChange={(event) => prModeChanged(event.currentTarget.value)}>
                <option value="">— choose —</option>
                <option value="all">All-PTIS (whole company)</option>
                <option value="department">Department-wise</option>
                <option value="employee">Employee-wise</option>
              </select>
            </div>
          </div>
          <div id="pr-selector" style={{ marginTop: '6px' }} />
          <div className="actions" style={{ marginTop: '14px' }}>
            <button className="btn" onClick={() => prGenerate()}>
              ▸ Generate Payroll
            </button>
          </div>
          <div className="lerr" id="pr-err" style={{ display: 'none' }} />
          <div id="pr-lock-banner" />
        </div>
      </div>
      <div className="card" id="pr-result" style={{ display: 'none' }}>
        <div className="card-h">
          Payroll Report
          <span className="hint" style={{ fontWeight: '400' }} id="pr-result-hint" />
          <span className="sp" />
          <button className="btn small" id="pr-save-btn" onClick={() => prSavePayroll()}>
            💾 Save Payroll
          </button>
          <button className="btn ghost small" onClick={() => prExportPdf()}>
            ⬇ PDF
          </button>
          <button className="btn ghost small" onClick={() => prExportCsv()}>
            ⬇ CSV
          </button>
          <button className="btn ghost small" onClick={() => prExportXlsx()}>
            ⬇ Excel
          </button>
        </div>
        <div className="card-b">
          <div id="pr-kpis" />
          <div className="tblwrap sticky-thead" id="pr-preview" style={{ marginTop: '10px' }} />
          <div className="hint" style={{ marginTop: '14px' }}>
            PDF preview — one page, everyone's full payroll — exactly what the ⬇ PDF button downloads
          </div>
          <div style={{ border: '1px solid var(--line)', borderRadius: '8px', overflow: 'hidden', marginTop: '4px' }}>
            <iframe id="pr-pdf-frame" style={{ width: '100%', height: '60vh', border: '0', display: 'none' }} />
            <div id="pr-pdf-empty" className="empty">
              Generate the payroll to see a PDF preview here.
            </div>
          </div>
        </div>
      </div>
    </>,
  );
}
export function prDateChanged() {
  window.__prFrom = document.getElementById('pr-from').value || today();
  window.__prTo = document.getElementById('pr-to').value || today();
  const m = document.getElementById('pr-month');
  if (m) m.value = prMonthLabel(window.__prTo);
}
export function prModeLabel(mode) {
  return mode === 'department' ? 'Department-wise' : mode === 'all' ? 'All-PTIS' : mode === 'employee' ? 'Employee-wise' : '—';
}
export async function prModeChanged(mode) {
  PR_MODE = mode;
  const wrap = document.getElementById('pr-selector');
  if (mode === 'department') {
    show(wrap, <div className="empty">Loading departments…</div>);
    try {
      PR_DEPT_LIST = (await api('/api/shared/departments')).map((d) => d.name);
    } catch (e) {
      PR_DEPT_LIST = [];
    }
    PR_DEPTS.clear();
    show(
      wrap,
      <>
        <b style={{ fontSize: '12.5px' }}>Departments</b> <span className="hint">— select one or more</span>
        <div style={{ margin: '6px 0', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            id="pr-dept-q"
            placeholder="Search departments…"
            onInput={() => prFilterDepts()}
            style={{ flex: '1', minWidth: '180px', padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px' }}
          />
          <button className="btn ghost small" onClick={() => prSelAllDepts()}>
            Select all
          </button>{' '}
          <button className="btn ghost small" onClick={() => prSelNoneDepts()}>
            Clear
          </button>
        </div>
        <div className="fgrid" id="pr-dept-list" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(180px,1fr))' }}>
          {prDeptListHtml('')}
        </div>
      </>,
    );
  } else if (mode === 'employee') {
    show(wrap, <div className="empty">Loading employees…</div>);
    try {
      PR_EMP_LIST = await api('/api/shared/employees');
    } catch (e) {
      PR_EMP_LIST = [];
    }
    PR_EMPS.clear();
    show(
      wrap,
      <>
        <b style={{ fontSize: '12.5px' }}>Employees</b> <span className="hint">— select one or more</span>
        <div style={{ margin: '6px 0', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            id="pr-emp-q"
            placeholder="Search by ID or name…"
            onInput={() => prFilterEmps()}
            style={{ flex: '1', minWidth: '180px', padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px' }}
          />
          <button className="btn ghost small" onClick={() => prSelAllEmps()}>
            Select all
          </button>{' '}
          <button className="btn ghost small" onClick={() => prSelNoneEmps()}>
            Clear
          </button>
        </div>
        <div
          className="fgrid"
          id="pr-emp-list"
          style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', maxHeight: '260px', overflow: 'auto' }}
        >
          {prEmpListHtml('')}
        </div>
      </>,
    );
  } else if (mode === 'all') {
    show(wrap, <div className="hint">Every active employee, company-wide — no further selection needed.</div>);
  } else {
    show(wrap, null);
  }
}
export function prDeptListHtml(q) {
  q = (q || '').toLowerCase();
  const list = PR_DEPT_LIST.filter((d) => !q || d.toLowerCase().includes(q));
  if (!list.length) return <div className="empty">No departments match.</div>;
  return list.map((d, i) => (
    <label key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}>
      <input
        type="checkbox"
        className="pr-dept-cb"
        value={str(d)}
        defaultChecked={!!PR_DEPTS.has(d)}
        onChange={(event) => prToggleDept(str(d), event.currentTarget.checked)}
      />{' '}
      {d}
    </label>
  ));
}
export function prEmpListHtml(q) {
  q = (q || '').toLowerCase();
  const list = PR_EMP_LIST.filter(
    (e) =>
      !q ||
      String(e.employeeId || '')
        .toLowerCase()
        .includes(q) ||
      (e.name || '').toLowerCase().includes(q),
  );
  if (!list.length) return <div className="empty">No employees match.</div>;
  return list.map((e, i) => (
    <label key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}>
      <input
        type="checkbox"
        className="pr-emp-cb"
        value={e.id}
        defaultChecked={!!PR_EMPS.has(e.id)}
        onChange={(event) => prToggleEmp(e.id, event.currentTarget.checked)}
      />{' '}
      {e.employeeId}
      {' — '}
      {e.name}
    </label>
  ));
}
export function prFilterDepts() {
  show(document.getElementById('pr-dept-list'), prDeptListHtml(document.getElementById('pr-dept-q').value));
}
export function prFilterEmps() {
  show(document.getElementById('pr-emp-list'), prEmpListHtml(document.getElementById('pr-emp-q').value));
}
export function prToggleDept(name, checked) {
  if (checked) PR_DEPTS.add(name);
  else PR_DEPTS.delete(name);
}
export function prToggleEmp(id, checked) {
  if (checked) PR_EMPS.add(id);
  else PR_EMPS.delete(id);
}
export function prSelAllDepts() {
  PR_DEPT_LIST.forEach((d) => PR_DEPTS.add(d));
  document.querySelectorAll('.pr-dept-cb').forEach((cb) => (cb.checked = true));
}
export function prSelNoneDepts() {
  PR_DEPTS.clear();
  document.querySelectorAll('.pr-dept-cb').forEach((cb) => (cb.checked = false));
}
export function prSelAllEmps() {
  PR_EMP_LIST.forEach((e) => PR_EMPS.add(e.id));
  document.querySelectorAll('.pr-emp-cb').forEach((cb) => (cb.checked = true));
}
export function prSelNoneEmps() {
  PR_EMPS.clear();
  document.querySelectorAll('.pr-emp-cb').forEach((cb) => (cb.checked = false));
}
export async function prGenerate() {
  const err = document.getElementById('pr-err');
  err.style.display = 'none';
  show(document.getElementById('pr-lock-banner'), null);
  if (!PR_MODE) return showErrEl(err, 'Choose All-PTIS, Department-wise or Employee-wise first.');
  if (PR_MODE === 'department' && !PR_DEPTS.size) return showErrEl(err, 'Select at least one department.');
  if (PR_MODE === 'employee' && !PR_EMPS.size) return showErrEl(err, 'Select at least one employee.');
  document.getElementById('pr-result').style.display = 'block';
  show(document.getElementById('pr-preview'), <div className="empty">Generating…</div>);
  show(document.getElementById('pr-kpis'), null);
  PR_SAVED = false;
  const saveBtn = document.getElementById('pr-save-btn');
  if (saveBtn) {
    saveBtn.disabled = false;
    saveBtn.textContent = '💾 Save Payroll';
  }
  try {
    const body = { from: window.__prFrom, to: window.__prTo, mode: PR_MODE };
    if (PR_MODE === 'department') body.departments = [...PR_DEPTS];
    else if (PR_MODE === 'employee') body.employees = [...PR_EMPS];
    PR_REPORT = await api('/api/payroll/generate', { method: 'POST', body: JSON.stringify(body) });
    prRenderReport();
    toast('Payroll generated for ' + PR_REPORT.rows.length + ' employee(s).', 'ok');
  } catch (e) {
    // A locked month (already saved — see POST /save) gets its own clear
    // banner instead of the generic preview-failed message, since this
    // isn't really a failure, it's the lock working as designed.
    if (e.locked) {
      document.getElementById('pr-result').style.display = 'none';
      show(
        document.getElementById('pr-lock-banner'),
        <div className="lerr" style={{ display: 'block', marginTop: '10px' }}>
          {'🔒 '}
          {e.message}
        </div>,
      );
    } else {
      show(
        document.getElementById('pr-preview'),
        <div className="empty">
          {'Failed: '}
          {e.message}
        </div>,
      );
    }
    toast(e.message, 'err');
  }
}
// Persists the exact report already on screen as THIS month's final,
// locked payroll — after this, nobody can generate/save for this month
// again (any mode) until it's deleted from Payroll / Slips → Payrolls.
export async function prSavePayroll() {
  if (!PR_REPORT || !PR_REPORT.rows.length) return;
  const btn = document.getElementById('pr-save-btn');
  btn.disabled = true;
  btn.textContent = 'Saving…';
  try {
    const body = { from: window.__prFrom, to: window.__prTo, mode: PR_MODE };
    if (PR_MODE === 'department') body.departments = [...PR_DEPTS];
    else if (PR_MODE === 'employee') body.employees = [...PR_EMPS];
    const res = await api('/api/payroll/save', { method: 'POST', body: JSON.stringify(body) });
    PR_SAVED = true;
    btn.textContent = '✓ Saved';
    toast(
      'Payroll saved and locked for ' +
        res.monthLabel +
        ". No one can run payroll for this month again until it's deleted from Payroll / Slips.",
      'ok',
    );
  } catch (e) {
    btn.disabled = false;
    btn.textContent = '💾 Save Payroll';
    toast(e.message, 'err');
  }
}
export function showErrEl(el, msg) {
  el.textContent = msg;
  el.style.display = 'block';
  toast(msg, 'err');
}
export function prRenderReport() {
  const rep = PR_REPORT;
  document.getElementById('pr-result-hint').textContent =
    ' — ' +
    prMonthLabel(rep.to) +
    ' (' +
    rep.from +
    ' to ' +
    rep.to +
    ', ' +
    rep.totalDaysInRange +
    ' days) · Income tax: ' +
    (rep.taxYear || 'FBR slabs') +
    (rep.taxYearFallback ? ' (latest rates loaded — no newer year added yet)' : '');
  const missing = rep.rows.filter((r) => r.salaryMissing).length;
  const totalPayable = rep.rows.reduce((s, r) => s + (r.grossPayable || 0), 0);
  show(
    document.getElementById('pr-kpis'),
    <div className="kpis">
      <div className="kpi">
        <span>Employees</span>
        <b>{rep.rows.length}</b>
      </div>
      <div className="kpi">
        <span>Total Payable</span>
        <b>{fmt(totalPayable)}</b>
      </div>
      <div className="kpi">
        <span>Missing Salary</span>
        <b className={missing ? 'warn' : undefined}>{missing}</b>
      </div>
    </div>,
  );
  show(document.getElementById('pr-preview'), prBuildRowsTableHtml(rep.rows));
  pinTableHead(document.getElementById('pr-preview'));
  prRenderPdfPreview();
}
// The full per-employee payroll table — every column Generate Payroll
// shows. Shared with Payroll / Slips → Payrolls' "View" action, which
// reuses this on a SAVED run's stored snapshot (report.rows), so a saved
// month's full employee-by-employee breakdown always looks identical to
// what was actually generated and saved, not a re-derived summary.
// runId is optional — only a SAVED run can generate a payslip (the live
// Generate Payroll preview has no run id yet, so that caller just omits it
// and gets the table with no Payslip column, same as before).
export function prBuildRowsTableHtml(rows, runId) {
  if (!rows.length) return <div className="empty">No employees matched this selection.</div>;
  return (
    <table>
      <thead>
        <tr>
          <th>Emp Code</th>
          <th>Name</th>
          <th>Department</th>
          <th className="num">Gross Salary</th>
          <th className="num">Days in Calendar Month</th>
          <th className="num">Salary Divisor (Selected Days)</th>
          <th className="num">Per Day Rate</th>
          <th className="num">Present</th>
          <th className="num">Office Days</th>
          <th className="num">Field Days</th>
          <th className="num">Absent</th>
          <th className="num">Sunday (Gazetted Holiday)</th>
          <th className="num">Weekly Off (Sat)</th>
          <th className="num">Holiday</th>
          <th className="num">Paid Leave</th>
          <th className="num">Unpaid Leave</th>
          <th className="num">Lates</th>
          <th className="num">Late Penalty (days)</th>
          <th className="num">Late Sittings</th>
          <th className="num">Paid Days</th>
          <th className="num">Other Deductions</th>
          <th className="num">Late Deduction</th>
          <th>Late Deduction Waived</th>
          <th className="num">Income Tax (FBR)</th>
          <th className="num">Loan Deduction</th>
          <th className="num">Manual Deductions</th>
          <th className="num">Net Salary</th>
          <th className="num">Field Allowance</th>
          <th className="num">Other Allowances</th>
          <th className="num">Gross Payable</th>
          {runId ? <th className="no-print" /> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td>{r.employeeCode}</td>
            <td>
              {r.employeeName}
              {r.reviewFlags && r.reviewFlags.length ? (
                <>
                  {' '}
                  <span className="pill a" title={r.reviewFlags.join('; ')}>
                    review
                  </span>
                </>
              ) : null}
            </td>
            <td>{r.department || ''}</td>
            <td className="num">
              {r.salaryMissing ? (
                <span className="pill r">Salary not added</span>
              ) : r.grossSalary != null ? (
                fmt(r.grossSalary)
              ) : (
                <span className="pill b" title="Paid per day — see Per Day Rate">
                  Daily rate
                </span>
              )}
            </td>
            <td className="num">{r.daysInMonth}</td>
            <td className="num">{r.totalDaysInRange}</td>
            <td className="num">{r.perDayRate != null ? fmt(r.perDayRate) : '—'}</td>
            <td className="num">{r.presentDays}</td>
            <td className="num">{r.officeDays}</td>
            <td className="num">{r.fieldDays}</td>
            <td className="num">{r.absentDays}</td>
            <td className="num">{r.sundayDays}</td>
            <td className="num">{r.saturdayOffDays}</td>
            <td className="num">{r.holidayDays}</td>
            <td className="num">{r.paidLeaveDays}</td>
            <td className="num">{r.unpaidLeaveDays}</td>
            <td
              className="num"
              title={
                r.lateArrivals != null
                  ? `${r.lateArrivals} late arrival(s), ${r.lateForgivenByLateSitting} cancelled by a late sitting (1 sitting = 1 late, no matter the minutes), ${r.lateCount} counted (every 3 counted = 1 day deducted). A late sitting needs 60+ min past shift end to count at all.`
                  : ''
              }
            >
              {r.lateCount}
              {r.lateArrivals != null && r.lateArrivals !== r.lateCount ? (
                <div className="hint" style={{ fontSize: '10.5px', whiteSpace: 'nowrap' }}>
                  {r.lateArrivals}
                  {' late · '}
                  {r.lateForgivenByLateSitting}
                  {' cancelled'}
                </div>
              ) : null}
            </td>
            <td className="num">{r.latePenaltyDays}</td>
            <td className="num">{r.lateSittingsTotal}</td>
            <td className="num">{r.paidDays}</td>
            <td className="num">{r.otherDeductionAmount != null ? fmt(r.otherDeductionAmount) : '—'}</td>
            <td className="num">{r.lateDeductionAmount != null ? fmt(r.lateDeductionAmount) : '—'}</td>
            <td>
              {r.lateDeductionWaived ? (
                <span
                  className="pill g"
                  title={"Lates/Late Deduction still shown above, just not subtracted from this employee's pay"}
                >
                  Waived
                </span>
              ) : null}
            </td>
            <td className="num">{r.incomeTax != null ? fmt(r.incomeTax) : '—'}</td>
            <td className="num">{r.loanDeduction ? fmt(r.loanDeduction) : '—'}</td>
            <td className="num">{r.manualDeductionTotal ? fmt(r.manualDeductionTotal) : '—'}</td>
            <td className="num">{r.netSalary != null ? fmt(r.netSalary) : '—'}</td>
            <td className="num">{fmt(r.fieldAllowanceTotal)}</td>
            <td className="num">{r.manualAllowanceTotal ? fmt(r.manualAllowanceTotal) : '—'}</td>
            <td className="num">
              <b>{r.grossPayable != null ? fmt(r.grossPayable) : '—'}</b>
            </td>
            {runId ? (
              <td className="no-print">
                <button
                  className="btn ghost small"
                  title={"Download this employee's payslip"}
                  onClick={() => prsDownloadPayslip(runId, r.employeeId, str(r.employeeName))}
                >
                  📄
                </button>
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
// Authenticated binary download — the payslip endpoint needs the JWT
// header, so a plain <a href> / window.open() (no way to attach a header)
// won't work; fetch the bytes and hand the browser a blob instead, same
// pattern attDlSrv() already uses for attached documents.
export async function prsDownloadPayslip(runId, employeeId, employeeName) {
  try {
    const res = await fetch('/api/payroll/saved/' + runId + '/payslip/' + employeeId, {
      headers: { Authorization: 'Bearer ' + localStorage.getItem('erp_jwt') },
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'Payslip-' + employeeName + '.pdf';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast('Downloaded — password-protected with the employee\u2019s Employee Code.', 'ok');
  } catch (e) {
    toast('Could not download — ' + e.message, 'err');
  }
}
// Keeps a .sticky-thead table's header visually pinned to the top of its
// own scrollable box while scrolling — via JS, not CSS position:sticky
// (which never engaged for this table; see the CSS comment above
// .sticky-thead). Shifts <thead> down by exactly however far the box has
// scrolled, so it always renders at the box's own top edge no matter how
// far through the body the user has scrolled — same visual result sticky
// would give, with no browser-specific caveats. One listener per element
// (re-wrapping a function reference in the dataset guards against piling
// up duplicate listeners across repeated Generate clicks on the same box).
export function pinTableHead(el) {
  if (!el) return;
  const thead = el.querySelector('thead');
  if (!thead) return;
  if (el._pinTableHeadHandler) el.removeEventListener('scroll', el._pinTableHeadHandler);
  const handler = () => {
    thead.style.transform = 'translateY(' + el.scrollTop + 'px)';
  };
  el._pinTableHeadHandler = handler;
  el.addEventListener('scroll', handler);
  handler();
}
// rep defaults to the live Generate-Payroll preview (PR_REPORT) but takes
// any report shape — used directly with a SAVED run's own report (the
// Payrolls tab's download buttons) so that export matches exactly what was
// locked in, not a live re-generation.
export function prReportGrid(rep) {
  rep = rep || PR_REPORT;
  const headers = [
    'Emp Code',
    'Name',
    'Department',
    'Gross Salary',
    'Days in Calendar Month',
    'Salary Divisor (Selected Days)',
    'Per Day Rate',
    'Present',
    'Office Days',
    'Field Days',
    'Absent',
    'Sunday (Gazetted Holiday)',
    'Weekly Off (Sat)',
    'Holiday',
    'Paid Leave',
    'Unpaid Leave',
    'Original Lates',
    'Late Sittings (cancelled)',
    'Lates',
    'Late Penalty (days)',
    'Late Sittings',
    'Paid Days',
    'Other Deductions',
    'Late Deduction',
    'Late Deduction Waived',
    'Income Tax (FBR)',
    'Loan Deduction',
    'Manual Deductions',
    'Net Salary',
    'Field Allowance',
    'Other Allowances',
    'Gross Payable',
  ];
  const rows = rep.rows.map((r) => [
    r.employeeCode,
    r.employeeName,
    r.department || '',
    r.salaryMissing ? 'Salary not added' : r.grossSalary,
    r.daysInMonth,
    r.totalDaysInRange,
    r.perDayRate,
    r.presentDays,
    r.officeDays,
    r.fieldDays,
    r.absentDays,
    r.sundayDays,
    r.saturdayOffDays,
    r.holidayDays,
    r.paidLeaveDays,
    r.unpaidLeaveDays,
    r.lateArrivals,
    r.lateForgivenByLateSitting,
    r.lateCount,
    r.latePenaltyDays,
    r.lateSittingsTotal,
    r.paidDays,
    r.otherDeductionAmount,
    r.lateDeductionAmount,
    r.lateDeductionWaived ? 'Yes' : '',
    r.incomeTax,
    r.loanDeduction,
    r.manualDeductionTotal,
    r.netSalary,
    r.fieldAllowanceTotal,
    r.manualAllowanceTotal,
    r.grossPayable,
  ]);
  return { headers, rows };
}
// PDF — one page (per page break), A3 landscape — a payroll run's 31
// columns (Emp Code through Gross Payable) never fit legibly on A4
// landscape; A3 landscape gives roughly 40% more width, and table()'s own
// header-wrapping (see PdfDoc.table above) takes care of any column whose
// full name still doesn't fit on one line even at this size.
export function prBuildPdfDoc(rep) {
  rep = rep || PR_REPORT;
  if (!rep || !rep.rows.length) return null;
  const { headers, rows } = prReportGrid(rep);
  const fmtRows = rows.map((r) => r.map((c) => (typeof c === 'number' ? fmt(c) : c == null ? '' : c)));
  const doc = new PdfDoc({ landscape: true, w: 1191, h: 842 });
  doc.header('PAYROLL — ' + prMonthLabel(rep.to).toUpperCase(), rep.from + ' to ' + rep.to);
  doc.table(headers, fmtRows);
  return doc;
}
export async function prExportPdf() {
  const doc = prBuildPdfDoc();
  if (!doc) return alert('Generate a payroll first.');
  doc.out('Payroll_' + prMonthLabel(PR_REPORT.to).replace(' ', '_') + '_' + PR_REPORT.from + '_to_' + PR_REPORT.to);
}
export let PR_PDF_PREVIEW_URL = null;
export function prRenderPdfPreview() {
  const frame = document.getElementById('pr-pdf-frame');
  if (!frame) return;
  if (PR_PDF_PREVIEW_URL) {
    URL.revokeObjectURL(PR_PDF_PREVIEW_URL);
    PR_PDF_PREVIEW_URL = null;
  }
  const doc = prBuildPdfDoc();
  if (!doc) {
    frame.style.display = 'none';
    document.getElementById('pr-pdf-empty').style.display = 'block';
    return;
  }
  const blob = new Blob([doc.bytes()], { type: 'application/pdf' });
  PR_PDF_PREVIEW_URL = URL.createObjectURL(blob);
  frame.src = PR_PDF_PREVIEW_URL;
  frame.style.display = 'block';
  document.getElementById('pr-pdf-empty').style.display = 'none';
}
export function prExportCsv() {
  if (!PR_REPORT || !PR_REPORT.rows.length) return alert('Generate a payroll first.');
  const { headers, rows } = prReportGrid();
  // A real number is written UNQUOTED, to exactly 2 decimals, so Excel
  // parses it as a number (sortable, summable) instead of text — a string
  // is always quoted, which is what protects something like an employee
  // code from Excel "helpfully" reinterpreting it as a number and dropping
  // a leading zero.
  const cell = (v) =>
    typeof v === 'number' && Number.isFinite(v)
      ? (Math.round(v * 100) / 100).toFixed(2)
      : '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const lines = [headers.map((h) => '"' + h.replace(/"/g, '""') + '"').join(',')].concat(rows.map((r) => r.map(cell).join(',')));
  dlBlob('﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8', 'payroll-' + PR_REPORT.from + '_to_' + PR_REPORT.to + '.csv');
}
export function prExportXlsx() {
  if (!PR_REPORT || !PR_REPORT.rows.length) return alert('Generate a payroll first.');
  const { headers, rows } = prReportGrid();
  const grid = [headers].concat(rows.map((r) => r.map((c) => (c == null ? '' : c))));
  dlXlsx(buildXlsxBlob(grid), 'payroll-' + PR_REPORT.from + '_to_' + PR_REPORT.to + '.xlsx');
}
