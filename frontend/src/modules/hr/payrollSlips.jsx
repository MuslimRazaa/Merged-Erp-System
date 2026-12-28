import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { closeModal, esc, fmt, openModal, toast } from '../core/storage.jsx';
import { api } from '../core/auth.js';
import { canManageRoles } from '../core/masterData.jsx';
import { rptFmtDate } from './attendanceReport.jsx';
import { pinTableHead, prBuildPdfDoc, prBuildRowsTableHtml, prModeLabel, prReportGrid, showErrEl } from './payroll.jsx';
import { set_EMP_LIST } from './businessCard.jsx';
import { buildXlsxBlob, dlXlsx } from '../core/export.js';
import { HBL_SALARY_PURPOSE_CODE, hblBankCodeFor } from '../accounting/ledger.jsx';

/* ================================================================
   PAYROLL / SLIPS — every SAVED (locked) month-wise payroll run, with
   filters, and a 2-step-confirmed delete that un-locks the month (see
   POST /save + the lock check on POST /generate). Second tab (month-wise
   PDF payslips) is a placeholder — that's a separate upcoming feature.
   ================================================================ */
export let PRS_TAB = 'payrolls',
  PRS_RUNS = [],
  PRS_YEAR = '';
export async function renderPayrollSlips() {
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h">
        Payroll / Slips
        <span className="hint" style={{ fontWeight: '400' }}>
          {
            " — once a month's payroll is saved here, it's locked: nobody can generate or save payroll for that month again (whole company, department-wise or employee-wise) until it's deleted"
          }
        </span>
      </div>
      <div className="card-b">
        <div className="att-tabs">
          <button className={`att-tab${PRS_TAB === 'payrolls' ? ' on' : ''}`} onClick={() => prsSwitchTab('payrolls')}>
            Payrolls
          </button>
          <button className={`att-tab${PRS_TAB === 'payslips' ? ' on' : ''}`} onClick={() => prsSwitchTab('payslips')}>
            Payslips
          </button>
        </div>
        <div id="prs-body" style={{ marginTop: '14px' }} />
      </div>
    </div>,
  );
  await prsRenderTab();
}
export function prsSwitchTab(tab) {
  PRS_TAB = tab;
  prsRenderTab();
}
export async function prsRenderTab() {
  const body = document.getElementById('prs-body');
  if (!body) return;
  if (PRS_TAB === 'payrolls') await prsLoadPayrolls();
  else show(body, <div className="empty">Month-wise PDF payslips — coming soon.</div>);
}
export async function prsLoadPayrolls() {
  const body = document.getElementById('prs-body');
  show(body, <div className="empty">Loading…</div>);
  try {
    const q = PRS_YEAR ? '?year=' + encodeURIComponent(PRS_YEAR) : '';
    PRS_RUNS = await api('/api/payroll/saved' + q);
    prsRenderPayrollsList();
  } catch (e) {
    show(
      body,
      <div className="empty">
        {'Failed to load: '}
        {e.message}
      </div>,
    );
  }
}
export function prsRenderPayrollsList() {
  const body = document.getElementById('prs-body');
  if (!body) return;
  const years = [...new Set(PRS_RUNS.map((r) => r.month_key.slice(0, 4)))].sort().reverse();
  const canDelete = canManageRoles();
  show(
    body,
    <>
      <div className="searchrow no-print" style={{ marginBottom: '10px' }}>
        <select
          id="prs-year-filter"
          onChange={(event) => prsYearChanged(event.currentTarget.value)}
          style={{ padding: '7px 10px', border: '1px solid var(--line)', borderRadius: '8px' }}
        >
          <option value="">All years</option>
          {years.map((y, i) => (
            <option key={i} value={y} selected={y === PRS_YEAR}>
              {y}
            </option>
          ))}
        </select>
      </div>
      {PRS_RUNS.length ? (
        <div className="tblwrap">
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th>From</th>
                <th>To</th>
                <th>Mode</th>
                <th className="num">Employees</th>
                <th className="num">Total Gross Payable</th>
                <th>Saved By</th>
                <th>Saved At</th>
                <th className="no-print" />
              </tr>
            </thead>
            <tbody>
              {PRS_RUNS.map((r, i) => (
                <tr key={i}>
                  <td>
                    <b>{r.month_label}</b>
                  </td>
                  <td>{rptFmtDate(r.from_date)}</td>
                  <td>{rptFmtDate(r.to_date)}</td>
                  <td>{prModeLabel(r.mode)}</td>
                  <td className="num">{r.employee_count}</td>
                  <td className="num">{fmt(r.total_gross_payable)}</td>
                  <td>{r.saved_by_name || ''}</td>
                  <td>
                    {String(r.saved_at || '')
                      .slice(0, 16)
                      .replace('T', ' ')}
                  </td>
                  <td className="no-print" style={{ whiteSpace: 'nowrap' }}>
                    <button
                      className="btn ghost small"
                      title={"View every employee's full payroll for this month"}
                      onClick={() => prsViewPayroll(r.id)}
                    >
                      👁 View
                    </button>{' '}
                    <button
                      className="btn ghost small"
                      title="Email every employee their payslip for this month"
                      onClick={() => prsSendPayslips(r.id, str(r.month_label), r.employee_count)}
                    >
                      ✉ Send Payslips
                    </button>{' '}
                    {canDelete ? (
                      <button className="del" title="Delete (unlocks this month)" onClick={() => prsOpenDelete(r.id)}>
                        🗑
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty">
          No payroll saved yet. Generate one on the Payroll page, then click "💾 Save Payroll" to lock it in here.
        </div>
      )}
      <div id="prs-detail" style={{ marginTop: '16px' }} />
    </>,
  );
}
export function prsYearChanged(y) {
  PRS_YEAR = y;
  prsLoadPayrolls();
}

// Bank disbursement file downloads for a saved payroll run (Payrolls tab).
// The two files are a SPLIT, not a duplicate: an employee whose Bank Name
// on file resolves to HBL (code 054) goes in HBL→HBL only; everyone else
// (a different bank, OR a bank name that's missing/didn't match anything —
// those still need SOME file, flagged rather than silently dropped) goes
// in HBL→IBFT only. Never both, so uploading both files to the bank can
// never double-pay anyone.
// Shared prep: loads the run + employee bank/contact details (the saved
// snapshot only has salary/attendance figures, never bank details — same
// "locked financial totals, present-day personal details" split
// buildPayslipData() already uses for payslips) and classifies each row.
// Deliberately does NOT reuse the page-lifetime EMP_LIST cache other
// screens rely on — this is building a real bank transfer file, so it
// always re-fetches live, to never disburse against a bank detail that was
// already stale by the time this export ran (e.g. HR corrected an account
// number minutes ago, same tab).
export async function prsHblLoadRows(id) {
  const run = await api('/api/payroll/saved/' + id);
  const freshEmpList = await api('/api/shared/employees');
  set_EMP_LIST(freshEmpList); // still refresh the shared cache for every OTHER screen that reads it
  const empById = new Map(freshEmpList.map((e) => [e.id, e]));
  const items = run.report.rows.map((r) => {
    const e = empById.get(r.employeeId);
    const p = (e && e.profile) || {};
    const bank = hblBankCodeFor(p.bankName);
    return { r, e, p, bank, isHbl: !!(bank && bank.code === '054') };
  });
  return { run, items };
}
export function prsHblIssuesFor(items, { needBankCode }) {
  const issues = [];
  items.forEach(({ r, p, bank }) => {
    if (!p.accountNo) issues.push(r.employeeName + ' (' + r.employeeCode + '): no bank account number on file');
    if (needBankCode) {
      if (!p.bankName) issues.push(r.employeeName + ' (' + r.employeeCode + '): no bank name on file — Bank Code left blank');
      else if (!bank)
        issues.push(
          r.employeeName +
            ' (' +
            r.employeeCode +
            '): bank name "' +
            p.bankName +
            '" did not match any known bank — Bank Code left blank',
        );
    }
  });
  return issues;
}
// Same-bank transfer (beneficiary's own account is at HBL) — no Bank Code
// column needed, the destination is always HBL.
export async function prsExportHblHbl(id) {
  try {
    const { run, items } = await prsHblLoadRows(id);
    const inFile = items.filter((x) => x.isHbl);
    const headers = [
      'Beneficiary Name',
      'Beneficiary Account Number',
      'Transaction Amount',
      'Customer Reference Number',
      'Contact Number',
      'Beneficiary Email Address',
      'Purpose of Payment',
      'Invoice Number',
      'Account Title',
    ];
    const rows = inFile.map(({ r, e, p }) => [
      r.employeeName,
      p.accountNo || 'MISSING — update employee profile',
      Math.round((+r.grossPayable || 0) * 100) / 100,
      r.employeeCode,
      (p.phoneCode || '') + (p.phoneNumber || '') || '',
      (e && e.email) || '',
      HBL_SALARY_PURPOSE_CODE,
      '',
      p.accountTitle || '',
    ]);
    const grid = [headers].concat(rows);
    dlXlsx(
      buildXlsxBlob(grid),
      'HBL-HBL_' + run.monthLabel.replace(/\s+/g, '_') + '_' + run.fromDate + '_to_' + run.toDate + '.xlsx',
    );
    const issues = prsHblIssuesFor(inFile, { needBankCode: false });
    const other = items.length - inFile.length;
    const tail = other ? ' (' + other + ' other employee(s) use a different bank — see HBL→IBFT.)' : '';
    if (issues.length)
      toast(
        issues.length + ' row(s) have missing bank details — check the sheet before uploading. First: ' + issues[0] + tail,
        'err',
      );
    else toast('HBL→HBL file downloaded — ' + rows.length + ' employee(s).' + tail, 'ok');
  } catch (e) {
    toast('Export failed — ' + e.message, 'err');
  }
}
// Inter-bank transfer (beneficiary's account is at a DIFFERENT bank, or a
// bank that couldn't be confidently identified — see hblBankCodeFor()).
// Column order and the Purpose of Payment code (021 = Salary, per the
// user's explicit instruction — NOT 012 "Employee Salary Payment") came
// straight from the two reference PDFs the user supplied; also shown on
// Accounting → "Purpose & Bank Codes".
export async function prsExportHblIbft(id) {
  try {
    const { run, items } = await prsHblLoadRows(id);
    const inFile = items.filter((x) => !x.isHbl);
    const headers = [
      'Beneficiary Name',
      'Beneficiary Account Number',
      'Transaction Amount',
      'Customer Reference No',
      'Bank Code',
      'Beneficiary Contact No',
      'Beneficiary Email Address',
      'Purpose of Payment',
      'Reference # 3',
      'Invoice Number',
      'Account Title',
    ];
    const rows = inFile.map(({ r, e, p, bank }) => [
      r.employeeName,
      p.accountNo || 'MISSING — update employee profile',
      Math.round((+r.grossPayable || 0) * 100) / 100,
      r.employeeCode,
      bank ? bank.code : '',
      (p.phoneCode || '') + (p.phoneNumber || '') || '',
      (e && e.email) || '',
      HBL_SALARY_PURPOSE_CODE,
      r.employeeCode,
      '',
      p.accountTitle || '',
    ]);
    const grid = [headers].concat(rows);
    dlXlsx(
      buildXlsxBlob(grid),
      'HBL-IBFT_' + run.monthLabel.replace(/\s+/g, '_') + '_' + run.fromDate + '_to_' + run.toDate + '.xlsx',
    );
    const issues = prsHblIssuesFor(inFile, { needBankCode: true });
    const other = items.length - inFile.length;
    const tail = other ? ' (' + other + ' other employee(s) bank with HBL — see HBL→HBL.)' : '';
    if (issues.length)
      toast(
        issues.length +
          ' row(s) have missing/unmatched bank details — check the sheet before uploading to the bank. First: ' +
          issues[0] +
          tail,
        'err',
      );
    else toast('HBL→IBFT file downloaded — ' + rows.length + ' employee(s).' + tail, 'ok');
  } catch (e) {
    toast('Export failed — ' + e.message, 'err');
  }
}
// PDF / Excel re-fetch the run's own locked snapshot (not a live
// re-generation) so what downloads always matches exactly what was saved,
// same guarantee prsViewPayroll() already relies on.
export async function prsExportSavedPdf(id) {
  try {
    const run = await api('/api/payroll/saved/' + id);
    const doc = prBuildPdfDoc(run.report);
    if (!doc) return toast('Nothing to export.', 'err');
    doc.out('Payroll_' + run.monthLabel.replace(/\s+/g, '_') + '_' + run.fromDate + '_to_' + run.toDate);
  } catch (e) {
    toast('Export failed — ' + e.message, 'err');
  }
}
export async function prsExportSavedXlsx(id) {
  try {
    const run = await api('/api/payroll/saved/' + id);
    const { headers, rows } = prReportGrid(run.report);
    const grid = [headers].concat(rows.map((r) => r.map((c) => (c == null ? '' : c))));
    dlXlsx(buildXlsxBlob(grid), 'payroll-' + run.fromDate + '_to_' + run.toDate + '.xlsx');
  } catch (e) {
    toast('Export failed — ' + e.message, 'err');
  }
}
// Expands the full employee-by-employee table for one saved month, right
// below the Payrolls list — reads straight from that run's stored snapshot
// (GET /saved/:id), never recomputed, so it always matches exactly what
// was saved regardless of anything that's changed in attendance/leave
// since. Same table layout as Generate Payroll (prBuildRowsTableHtml).
export async function prsViewPayroll(id) {
  const detail = document.getElementById('prs-detail');
  if (!detail) return;
  show(
    detail,
    <div className="card">
      <div className="card-b">
        <div className="empty">Loading…</div>
      </div>
    </div>,
  );
  detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  try {
    const run = await api('/api/payroll/saved/' + id);
    const rep = run.report;
    const missing = rep.rows.filter((r) => r.salaryMissing).length;
    show(
      detail,
      <div className="card">
        <div className="card-h">
          {run.monthLabel}
          {' — full payroll'}
          <span className="hint" style={{ fontWeight: '400' }}>
            {' — '}
            {run.fromDate}
            {' to '}
            {run.toDate}
            {' · '}
            {prModeLabel(run.mode)}
            {' · saved by '}
            {run.savedByName || ''}
            {' on '}
            {String(run.savedAt || '')
              .slice(0, 16)
              .replace('T', ' ')}
          </span>
          <span className="sp" />
          <button
            className="btn ghost small"
            title="HBL to HBL transfer format (coming soon)"
            onClick={() => prsExportHblHbl(id)}
          >
            HBL→HBL
          </button>{' '}
          <button
            className="btn ghost small"
            title="HBL to IBFT transfer format (coming soon)"
            onClick={() => prsExportHblIbft(id)}
          >
            HBL→IBFT
          </button>{' '}
          <button className="btn ghost small" title="Download as PDF" onClick={() => prsExportSavedPdf(id)}>
            ↓ PDF
          </button>{' '}
          <button className="btn ghost small" title="Download as Excel workbook" onClick={() => prsExportSavedXlsx(id)}>
            ↓ Excel
          </button>{' '}
          <button className="btn ghost small" onClick={() => show(document.getElementById('prs-detail'), null)}>
            ✕ Close
          </button>
        </div>
        <div className="card-b">
          <div className="kpis">
            <div className="kpi">
              <span>Employees</span>
              <b>{rep.rows.length}</b>
            </div>
            <div className="kpi">
              <span>Total Payable</span>
              <b>{fmt(rep.rows.reduce((s, r) => s + (r.grossPayable || 0), 0))}</b>
            </div>
            <div className="kpi">
              <span>Missing Salary</span>
              <b className={missing ? 'warn' : undefined}>{missing}</b>
            </div>
          </div>
          <div className="tblwrap sticky-thead" id="prs-detail-table" style={{ marginTop: '10px' }}>
            {prBuildRowsTableHtml(rep.rows, id)}
          </div>
        </div>
      </div>,
    );
    pinTableHead(document.getElementById('prs-detail-table'));
  } catch (e) {
    show(
      detail,
      <div className="card">
        <div className="card-b">
          <div className="empty">
            {'Failed to load: '}
            {e.message}
          </div>
        </div>
      </div>,
    );
  }
}

/* ---- Bulk "Send Payslips" — generates + emails every employee in this
   saved month's payslip. The server never stores the PDFs (built fresh
   per employee, in-memory, right before it's attached to that employee's
   email) and runs the actual sending in the background with a pause
   between each one (SMTP rate limits), so this can take a few minutes for
   a full roster — the UI polls for progress rather than blocking on one
   long request. ---- */
export async function prsSendPayslips(id, monthLabel, employeeCount) {
  if (
    !confirm(
      'Email payslips to all ' +
        employeeCount +
        ' employee(s) in ' +
        monthLabel +
        "?\n\nEach PDF is password-protected with that employee's own Employee Code. This cannot be undone once sending starts.",
    )
  )
    return;
  const detail = document.getElementById('prs-detail');
  if (!detail) return;
  show(
    detail,
    <div className="card">
      <div className="card-h">
        {'Sending Payslips — '}
        {monthLabel}
      </div>
      <div className="card-b">
        <div id="prs-send-progress">Starting…</div>
      </div>
    </div>,
  );
  detail.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  try {
    const { jobId, total } = await api('/api/payroll/saved/' + id + '/payslips/send', { method: 'POST' });
    prsPollPayslipJob(jobId, total);
  } catch (e) {
    const el = document.getElementById('prs-send-progress');
    if (el)
      show(
        el,
        <div className="empty">
          {'Could not start — '}
          {e.message}
        </div>,
      );
  }
}
export async function prsPollPayslipJob(jobId, total) {
  const el = document.getElementById('prs-send-progress');
  if (!el) return;
  let job;
  try {
    job = await api('/api/payroll/payslips/status/' + jobId);
  } catch (e) {
    show(
      el,
      <div className="empty">
        {'Lost track of this job — '}
        {e.message}
      </div>,
    );
    return;
  }
  const done = job.sent + job.failed + job.skipped;
  show(
    el,
    <>
      <div className="kpis">
        <div className="kpi">
          <span>Progress</span>
          <b>
            {done}
            {' / '}
            {job.total}
          </b>
        </div>
        <div className="kpi">
          <span>Sent</span>
          <b>{job.sent}</b>
        </div>
        <div className="kpi">
          <span>Failed</span>
          <b className={job.failed ? 'warn' : undefined}>{job.failed}</b>
        </div>
        <div className="kpi">
          <span>Skipped (no email)</span>
          <b className={job.skipped ? 'warn' : undefined}>{job.skipped}</b>
        </div>
      </div>
      {job.done ? null : (
        <div className="hint" style={{ marginTop: '8px' }}>
          Sending continues even if you leave this page — check back here, or the Audit Log, for the final result.
        </div>
      )}
      {job.results && job.results.length ? (
        <div className="tblwrap" style={{ marginTop: '10px' }}>
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {job.results.map((r, i) => (
                <tr key={i}>
                  <td>{r.employeeName}</td>
                  <td>{r.ok ? <span className="pill g">Sent</span> : <span className="pill r">{r.reason || 'Failed'}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </>,
  );
  if (!job.done) setTimeout(() => prsPollPayslipJob(jobId, total), 2000);
  else
    toast(
      'Payslips done — ' + job.sent + ' sent, ' + job.failed + ' failed, ' + job.skipped + ' skipped.',
      job.failed ? 'err' : 'ok',
    );
}

/* ---- Delete a saved payroll — 2-step confirmed (Administrator/Sub Admin
   only; same restriction the backend enforces). Un-locks the month. ---- */
export let PRS_DEL_ID = null,
  PRS_DEL_MONTHKEY = null,
  PRS_DEL_MONTHLABEL = null;
export function prsOpenDelete(id) {
  const row = PRS_RUNS.find((r) => r.id === id);
  if (!row) return;
  PRS_DEL_ID = id;
  PRS_DEL_MONTHKEY = row.month_key;
  PRS_DEL_MONTHLABEL = row.month_label;
  show(
    document.getElementById('prsdel-summary'),
    <>
      <b>{row.month_label}</b>
      {' — '}
      {row.employee_count}
      {' employee(s), total Gross Payable '}
      {fmt(row.total_gross_payable)}.
    </>,
  );
  const inp = document.getElementById('prsdel-type');
  inp.value = '';
  inp.placeholder = 'Type "' + row.month_label + '" to confirm';
  document.getElementById('prsdel-go').disabled = true;
  document.getElementById('prsdel-err').style.display = 'none';
  openModal('prsdelmodal');
}
export function prsDelTypeChecked() {
  document.getElementById('prsdel-go').disabled = document.getElementById('prsdel-type').value.trim() !== PRS_DEL_MONTHLABEL;
}
export async function prsConfirmDelete() {
  const err = document.getElementById('prsdel-err');
  err.style.display = 'none';
  const btn = document.getElementById('prsdel-go');
  btn.disabled = true;
  btn.textContent = 'Deleting…';
  try {
    await api('/api/payroll/saved/' + PRS_DEL_ID, {
      method: 'DELETE',
      body: JSON.stringify({ confirmMonthKey: PRS_DEL_MONTHKEY }),
    });
    closeModal('prsdelmodal');
    toast('Deleted — ' + PRS_DEL_MONTHLABEL + ' is unlocked and can be run again.', 'ok');
    await prsLoadPayrolls();
  } catch (e) {
    showErrEl(err, e.message);
    btn.disabled = false;
  } finally {
    btn.textContent = 'Delete permanently';
  }
}
