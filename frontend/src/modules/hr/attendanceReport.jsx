import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { esc, openModal, toast, today } from '../core/storage.jsx';
import { api } from '../core/auth.js';
import { pinTableHead } from './payroll.jsx';
import { coll } from '../crm/services.jsx';
import { PdfDoc } from '../pdf/engine.js';
import { buildXlsxBlob, dlBlob, dlXlsx } from '../core/export.js';

/* ================================================================
   ATTENDANCE REPORT — HR/Manager date-range + employee-picker export.
   A separate tab from Live Attendance above (which is untouched) — this
   one is for producing monthly timesheets/rosters, reusing the same
   /api/attendance/summary data (one row per employee per day, with the
   day's first check-in and last check-out already resolved server-side).
   ================================================================ */
export let RPT_SEL = new Set(); // selected employee codes (empno); empty set = "All employees"
export let RPT_SUMMARY = []; // last-fetched summary rows, filtered to the current selection
export let RPT_SUMMARY_KEY = null; // "from|to" the above was fetched for — null/stale forces a refetch
export let RPT_TITLE = {},
  RPT_TITLE_LOADED = false; // employeeId -> 'Mr'/'Ms', for the roster's Employee Name column
export function renderAttendanceReport() {
  const from = window.__rptFrom || today(),
    to = window.__rptTo || today();
  const emps = coll('employees')
    .slice()
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const c = document.getElementById('content');
  show(
    c,
    <>
      <div className="card">
        <div className="card-h">
          Attendance Report
          <span className="hint" style={{ fontWeight: '400' }}>
            {' — pick a date range and employees, then export for HR / payroll'}
          </span>
        </div>
        <div className="card-b">
          <div className="fgrid" style={{ marginBottom: '14px' }}>
            <div className="field">
              <label>From</label>
              <input type="date" id="rpt-from" defaultValue={from} />
            </div>
            <div className="field">
              <label>To</label>
              <input type="date" id="rpt-to" defaultValue={to} />
            </div>
            <div className="field" style={{ alignSelf: 'end' }}>
              <button className="btn" onClick={() => rptGenerate()}>
                ▸ Generate report
              </button>
            </div>
          </div>
          <div style={{ marginBottom: '6px' }}>
            <b style={{ fontSize: '12.5px' }}>Employees</b> <span className="hint">— leave none ticked for "All employees"</span>
          </div>
          <div style={{ position: 'relative', maxWidth: '420px', marginBottom: '14px' }}>
            <button
              type="button"
              className="btn ghost"
              style={{ width: '100%', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              onClick={(event) => rptToggleDropdown(event)}
            >
              <span id="rpt-emp-summary">{rptEmpSummaryText()}</span>
              <span>▾</span>
            </button>
            <div
              id="rpt-emp-dropdown"
              style={{
                display: 'none',
                position: 'absolute',
                top: '100%',
                left: '0',
                right: '0',
                zIndex: '30',
                background: '#fff',
                border: '1px solid var(--line)',
                borderRadius: '8px',
                boxShadow: '0 10px 28px rgba(0,0,0,.15)',
                marginTop: '4px',
                padding: '10px',
              }}
              onClick={(event) => event.stopPropagation()}
            >
              <input
                id="rpt-emp-q"
                placeholder="Filter by ID or name…"
                style={{
                  width: '100%',
                  padding: '7px 10px',
                  border: '1px solid var(--line)',
                  borderRadius: '8px',
                  marginBottom: '8px',
                }}
                onInput={() => rptFilterEmp()}
              />
              <div style={{ display: 'flex', gap: '8px', marginBottom: '8px' }}>
                <button className="btn ghost small" onClick={() => rptSelAll()}>
                  Select all
                </button>
                <button className="btn ghost small" onClick={() => rptSelNone()}>
                  Clear
                </button>
              </div>
              <div id="rpt-emp-list" style={{ maxHeight: '220px', overflow: 'auto' }}>
                {rptEmpListHtml(emps, '')}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="card" id="rpt-result" style={{ display: 'none' }}>
        <div className="card-h">
          Report preview
          <span className="hint" style={{ fontWeight: '400' }} id="rpt-result-hint" />
        </div>
        <div className="card-b">
          <div style={{ marginBottom: '12px' }}>
            <b style={{ fontSize: '12.5px' }}>Detailed Timesheet</b>{' '}
            <span className="hint">
              — one row per employee per day: that day's first punch-in and last punch-out (same layout as the official TMS Time
              Sheet)
            </span>
            <div style={{ marginTop: '6px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button className="btn ghost small" onClick={() => rptExportPdf()}>
                ⬇ PDF
              </button>
              <button className="btn ghost small" onClick={() => rptExportXls('detailed')}>
                ⬇ Excel
              </button>
              <button className="btn ghost small" onClick={() => rptExportCsv('detailed')}>
                ⬇ CSV
              </button>
              <button className="btn ghost small" onClick={() => rptExportXlsx('detailed')}>
                ⬇ Excel Workbook
              </button>
            </div>
            <div className="hint" style={{ marginTop: '8px' }}>
              PDF preview — exactly what the ⬇ PDF button downloads
            </div>
            <div style={{ border: '1px solid var(--line)', borderRadius: '8px', overflow: 'hidden', marginTop: '4px' }}>
              <iframe id="rpt-pdf-frame" style={{ width: '100%', height: '60vh', border: '0', display: 'none' }} />
              <div id="rpt-pdf-empty" className="empty">
                Generate the report to see a PDF preview here.
              </div>
            </div>
          </div>
          <div style={{ marginBottom: '10px' }}>
            <b style={{ fontSize: '12.5px' }}>HR Roster</b>{' '}
            <span className="hint">— one row per selected employee, for HR/payroll rosters</span>
            <div style={{ marginTop: '6px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button className="btn ghost small" onClick={() => rptExportXls('roster')}>
                ⬇ Excel
              </button>
              <button className="btn ghost small" onClick={() => rptExportCsv('roster')}>
                ⬇ CSV
              </button>
              <button className="btn ghost small" onClick={() => rptExportXlsx('roster')}>
                ⬇ Excel Workbook
              </button>
            </div>
          </div>
          <div className="tblwrap" id="rpt-preview" />
        </div>
      </div>
    </>,
  );
}
export function rptEmpListHtml(emps, q) {
  q = (q || '').toLowerCase();
  const rows = emps.filter(
    (e) =>
      !q ||
      String(e.empno || '')
        .toLowerCase()
        .includes(q) ||
      (e.name || '').toLowerCase().includes(q),
  );
  if (!rows.length) return <div className="empty">No employees match.</div>;
  return (
    <div className="fgrid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(200px,1fr))' }}>
      {rows.map((e, i) => (
        <label key={i} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}>
          <input
            type="checkbox"
            className="rpt-emp-cb"
            value={str(e.empno)}
            defaultChecked={!!RPT_SEL.has(e.empno)}
            onChange={(event) => rptToggleEmp(str(e.empno), event.currentTarget.checked)}
          />{' '}
          {e.empno}
          {' — '}
          {e.name}
        </label>
      ))}
    </div>
  );
}
export function rptFilterEmp() {
  show(document.getElementById('rpt-emp-list'), rptEmpListHtml(coll('employees'), document.getElementById('rpt-emp-q').value));
}
export function rptEmpSummaryText() {
  if (!RPT_SEL.size) return 'All employees';
  if (RPT_SEL.size === 1) {
    const e = coll('employees').find((e) => e.empno === [...RPT_SEL][0]);
    return e ? e.empno + ' — ' + e.name : '1 employee selected';
  }
  return RPT_SEL.size + ' employees selected';
}
export function rptUpdateEmpSummary() {
  const el = document.getElementById('rpt-emp-summary');
  if (el) el.textContent = rptEmpSummaryText();
}
export function rptToggleEmp(code, checked) {
  if (checked) RPT_SEL.add(code);
  else RPT_SEL.delete(code);
  RPT_SUMMARY_KEY = null;
  rptUpdateEmpSummary();
}
export function rptSelAll() {
  coll('employees').forEach((e) => RPT_SEL.add(e.empno));
  RPT_SUMMARY_KEY = null;
  rptFilterEmp();
  rptUpdateEmpSummary();
}
export function rptSelNone() {
  RPT_SEL.clear();
  RPT_SUMMARY_KEY = null;
  rptFilterEmp();
  rptUpdateEmpSummary();
}
// Dropdown: click the button to open/close; click anywhere outside (a single
// document-level listener, attached once) closes it. Clicks inside the panel
// itself are stopped from bubbling (see the onclick on #rpt-emp-dropdown) so
// ticking a checkbox doesn't also trigger the outside-click close.
export function rptToggleDropdown(ev) {
  if (ev) ev.stopPropagation();
  const dd = document.getElementById('rpt-emp-dropdown');
  if (!dd) return;
  dd.style.display = dd.style.display === 'none' ? 'block' : 'none';
  if (!window.__rptDropdownListenerAdded) {
    window.__rptDropdownListenerAdded = true;
    document.addEventListener('click', () => {
      const el = document.getElementById('rpt-emp-dropdown');
      if (el) el.style.display = 'none';
    });
  }
}
export function rptDateList(from, to) {
  // Build YYYY-MM-DD from local getFullYear/Month/Date, NOT toISOString() (which is
  // UTC-based and would shift every date back a day for any timezone ahead of UTC,
  // e.g. Pakistan Standard Time — silently wrong dates in the HR roster export).
  const fmt = (x) =>
    x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
  const out = [];
  let d = new Date(from + 'T00:00:00');
  const end = new Date(to + 'T00:00:00');
  while (d <= end) {
    out.push(fmt(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
}
// Fetches /api/attendance/summary for the current From/To + employee selection,
// but only when that combination actually changed since the last fetch (tracked
// via RPT_SUMMARY_KEY) — so every export button can just call this and always
// have correct data, instead of depending on "Generate report" having been
// clicked first (that was the "Generate the report first" trap: the export
// buttons used to read RPT_SUMMARY directly, which was still empty if you
// changed the date/employees after generating, or exported before generating
// at all).
export async function rptEnsureData() {
  const fromEl = document.getElementById('rpt-from'),
    toEl = document.getElementById('rpt-to');
  const from = (fromEl && fromEl.value) || window.__rptFrom || today();
  const to = (toEl && toEl.value) || window.__rptTo || today();
  window.__rptFrom = from;
  window.__rptTo = to;
  const key = from + '|' + to + '|' + [...RPT_SEL].sort().join(',');
  if (RPT_SUMMARY_KEY !== key) {
    const rows = await api('/api/attendance/summary?from=' + from + '&to=' + to);
    RPT_SUMMARY = RPT_SEL.size ? rows.filter((r) => RPT_SEL.has(r.employeeCode)) : rows;
    RPT_SUMMARY_KEY = key;
  }
  if (!RPT_TITLE_LOADED) {
    // fetched once — Mr/Ms prefix for the roster's Employee Name column
    try {
      const emps = await api('/api/shared/employees');
      emps.forEach((e) => {
        const g = e.profile && e.profile.gender;
        RPT_TITLE[e.employeeId] = g === 'Female' ? 'Ms' : 'Mr';
      });
      RPT_TITLE_LOADED = true;
    } catch (e) {
      /* non-fatal — roster just shows names without a title if this fails */
    }
  }
}
export async function rptGenerate() {
  document.getElementById('rpt-result').style.display = 'block';
  show(document.getElementById('rpt-preview'), <div className="empty">Loading…</div>);
  try {
    await rptEnsureData();
    document.getElementById('rpt-result-hint').textContent =
      ' — ' +
      window.__rptFrom +
      ' to ' +
      window.__rptTo +
      ' · ' +
      (RPT_SEL.size ? RPT_SEL.size + ' employee(s) selected' : 'all employees');
    const det = rptBuildDetailed();
    show(
      document.getElementById('rpt-preview'),
      det.rows.length ? (
        <>
          {rptSummaryHtml()}
          <div className="tblwrap sticky-thead" id="rpt-detail-table">
            <table>
              <thead>
                <tr>
                  {det.headers.map((h, i) => (
                    <th key={i}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {det.rows.slice(0, 50).map((r, i) => (
                  <tr key={i}>
                    {r.map((cel, i) => (
                      <td key={i}>{cel}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {det.rows.length > 50 ? (
            <div className="hint" style={{ padding: '8px' }}>
              {'Showing first 50 of '}
              {det.rows.length}
              {' rows — the full data is included in every export.'}
            </div>
          ) : null}
        </>
      ) : (
        <div className="empty">No attendance found for this range/selection — check the dates and try again.</div>
      ),
    );
    rptRenderPdfPreview();
    if (det.rows.length) {
      pinTableHead(document.getElementById('rpt-detail-table'));
      pinTableHead(document.getElementById('rpt-summary-table'));
    }
  } catch (e) {
    show(
      document.getElementById('rpt-preview'),
      <div className="empty">
        {'Failed to load: '}
        {e.message}
      </div>,
    );
  }
}
export function rptFmtTime(t) {
  if (!t) return '----';
  return new Date(t).toLocaleTimeString('en-GB', { hour12: false });
}
export function rptFmtDate(d) {
  const dt = new Date(d + 'T00:00:00');
  return (
    String(dt.getDate()).padStart(2, '0') + '-' + dt.toLocaleDateString('en-US', { month: 'short' }) + '-' + dt.getFullYear()
  );
}
export function rptFmtDay(d) {
  return new Date(d + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'long' });
}
// dayType (from GET /api/attendance/summary) drives what Time In/Time Out
// show for a day that isn't a normal punched attendance day — Holiday/
// CompanyOff/WeeklyOff/Absent all come from the server's own calendar +
// Saturday-rotation + leave logic now, not from a manually-filled sheet.
// A Remote Work Attendance punch (Offsite working / Work From Home) is
// labelled next to its time, e.g. "09:05 AM (Work From Home)".
/* A punch counts on its shift's work day (server: workdayOf), so a night shift's or a late sitting's
   check-out can fall on the next calendar day: shown as "03:10 (+1)". */
export function attDayTag(t, day) {
  if (!t || !day) return '';
  const d = new Date(t);
  const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return k > day ? ' (+1)' : k < day ? ' (-1)' : '';
}
export function rptTimeMode(t, mode, day) {
  const s = rptFmtTime(t);
  if (!t) return s;
  const v = s + attDayTag(t, day);
  return mode ? v + ' (' + mode + ')' : v;
}
export function rptDayTypeLabel(r) {
  switch (r.dayType) {
    case 'Holiday':
      return 'Holiday — ' + (r.holidayName || '');
    case 'CompanyOff':
      return 'Company Off — ' + (r.holidayName || '');
    case 'WeeklyOff':
      return (r.dayOfWeek === 0 ? 'Gazetted Holiday (Sunday)' : 'Weekly Off') + (r.fieldPausedRef ? ' — field job paused' : '');
    case 'Leave':
      return 'On Leave — ' + (r.leaveType || '');
    case 'LeaveWithoutPay':
      return 'Leave Without Pay — ' + (r.leaveType || '');
    case 'Field': {
      // A field day that falls on a day off says so (Sunday / the holiday's
      // name / Saturday) — that is exactly what earns the Field Break.
      const note = r.holidayName ? r.holidayName : r.dayOfWeek === 0 ? 'Sunday' : r.dayOfWeek === 6 ? 'Saturday' : '';
      return (
        'Present (Field' +
        (note ? ' · ' + note : '') +
        ')' +
        (r.fieldJobRef ? ' — ' + r.fieldJobRef : '') +
        (r.fieldJobOpen ? ' — job open (no end date)' : '')
      );
    }
    case 'Absent':
      return 'Absent' + (r.fieldPausedRef ? ' — field job paused (' + r.fieldPausedRef + ')' : '');
    default:
      if (r.workMode) return 'Present (' + r.workMode + ')';
      return null; // 'Present' — show the real times
  }
}
/* ---------- Apply Attendance Sheet (Attendance Report) ----------
   HR's monthly CSV (one row per employee, one column per day). The server
   compares it with the ERP's attendance (routes/attendanceSheet.js): leaves
   and Work From Home go onto the ERP's Absent days, and the days the sheet
   has as present but the ERP has as absent are listed for HR. */
export let ATS = null; // {csv, plan}
export function atsOpen() {
  ATS = null;
  document.getElementById('attsheet-file').value = '';
  document.getElementById('attsheet-from').value = '';
  show(document.getElementById('attsheet-body'), null);
  document.getElementById('attsheet-err').style.display = 'none';
  atsButton();
  openModal('attsheetmodal');
}
export function atsButton() {
  const n = ATS && ATS.plan ? ATS.plan.apply.length : 0,
    go = document.getElementById('attsheet-go');
  go.disabled = !n;
  go.textContent = n ? 'Apply ' + n + ' day' + (n === 1 ? '' : 's') : 'Apply';
}
export async function atsCall(fn) {
  const err = document.getElementById('attsheet-err');
  err.style.display = 'none';
  const go = document.getElementById('attsheet-go');
  go.disabled = true;
  try {
    ATS.plan = await fn();
    atsRender();
  } catch (e) {
    err.textContent = e.message;
    err.style.display = 'block';
  }
  atsButton();
}
export async function atsFile(ev) {
  const f = ev.target.files[0];
  if (!f) return;
  ATS = { csv: await f.text(), plan: null };
  document.getElementById('attsheet-from').value = '';
  show(document.getElementById('attsheet-body'), <div className="hint">Comparing with the ERP attendance…</div>);
  atsPreview();
}
export function atsPreview() {
  if (!ATS) return;
  ATS.plan = null;
  return atsCall(() =>
    api('/api/attendance-sheet/preview', {
      method: 'POST',
      body: JSON.stringify({ csv: ATS.csv, from: document.getElementById('attsheet-from').value || undefined }),
    }),
  );
}
export function atsRender() {
  const p = ATS.plan,
    body = document.getElementById('attsheet-body');
  document.getElementById('attsheet-from').value = p.from;
  const table = (k, title, hint) => {
    const rows = p[k];
    return (
      <>
        <div style={{ marginTop: '14px', fontSize: '12.5px', fontWeight: '700' }}>
          {title}
          {' ('}
          {rows.length})
          {rows.length ? (
            <>
              {' '}
              <button className="btn ghost small" style={{ marginLeft: '6px' }} onClick={() => atsExport(str(k))}>
                ⬇ Excel
              </button>
            </>
          ) : null}
        </div>
        <div className="hint" style={{ margin: '4px 0 6px' }}>
          {hint}
        </div>
        {rows.length ? (
          <div className="tblwrap eshift-list">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Date</th>
                  <th>Day</th>
                  <th>Sheet</th>
                  <th>ERP</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td>{r.code}</td>
                    <td>{r.name}</td>
                    <td>{rptFmtDate(r.date)}</td>
                    <td>{rptFmtDay(r.date)}</td>
                    <td className="new">{r.sheet}</td>
                    <td>{r.erp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </>
    );
  };
  const imp = p.imported.leaves || p.imported.wfhDays;
  show(
    body,
    <>
      <div style={{ fontSize: '12.5px' }}>
        <b>
          {rptFmtDate(p.from)}
          {' → '}
          {rptFmtDate(p.to)}
        </b>
        {' · '}
        {p.employees}
        {' employees matched'}
      </div>
      {p.lockedPayroll.length ? (
        <div className="lerr" style={{ display: 'block', marginTop: '8px' }}>
          {'Payroll '}
          {p.lockedPayroll.join(', ')}
          {' is already saved. It will not change until it is deleted and generated again.'}
        </div>
      ) : null}
      {imp ? (
        <div className="hint" style={{ marginTop: '8px' }}>
          {'Already applied for this period: '}
          {p.imported.leaves}
          {' leave request(s), '}
          {p.imported.wfhDays}
          {' Work From Home day(s). '}
          <button className="btn ghost small" onClick={() => atsUndo()}>
            Undo
          </button>
        </div>
      ) : null}
      {p.unknownEmployees.length ? (
        <div style={{ marginTop: '10px', fontSize: '12.5px' }}>
          <b>Employees not matched ({p.unknownEmployees.length})</b>
          {' — skipped:'}
          <br />
          {p.unknownEmployees.map((u, i) => (
            <div key={i}>{u.code + ' ' + u.name + ' — ' + u.why}</div>
          ))}
        </div>
      ) : null}
      {table('missing', 'Sheet: Present — ERP: Absent', 'Only listed, nothing is changed on these days.')}
      {table('apply', 'Will be applied', 'Absent in the ERP, leave or Work From Home in the sheet.')}
      {p.unknownCodes.length ? (
        <div className="hint" style={{ marginTop: '10px' }}>
          {'Skipped, code not known: '}
          {p.unknownCodes.map((r) => str(r.code + ' ' + rptFmtDate(r.date) + ' “' + r.sheet + '”')).join(', ')}
        </div>
      ) : null}
    </>,
  );
}
export function atsExport(k) {
  const p = ATS.plan;
  dlXlsx(
    buildXlsxBlob(
      [['ID', 'Name', 'Date', 'Day', 'Sheet', 'ERP']].concat(
        p[k].map((r) => [String(r.code), r.name, r.date, rptFmtDay(r.date), r.sheet, r.erp]),
      ),
    ),
    (k === 'apply' ? 'attendance-sheet-to-apply-' : 'sheet-present-erp-absent-') + p.from + '_to_' + p.to + '.xlsx',
  );
}
export async function atsApply() {
  const p = ATS.plan;
  if (!confirm('Apply ' + p.apply.length + ' day(s) to the attendance of ' + rptFmtDate(p.from) + ' → ' + rptFmtDate(p.to) + '?'))
    return;
  await atsCall(async () => {
    const r = await api('/api/attendance-sheet/apply', { method: 'POST', body: JSON.stringify({ csv: ATS.csv, from: p.from }) });
    toast(r.applied + ' day(s) applied to attendance.', 'ok');
    RPT_SUMMARY_KEY = null;
    return r;
  });
}
export async function atsUndo() {
  const p = ATS.plan;
  if (
    !confirm(
      'Remove everything this sheet added for ' +
        rptFmtDate(p.from) +
        ' → ' +
        rptFmtDate(p.to) +
        '? Those days go back to Absent.',
    )
  )
    return;
  await atsCall(async () => {
    await api('/api/attendance-sheet?from=' + p.from + '&to=' + p.to, { method: 'DELETE' });
    toast('Removed.', 'ok');
    RPT_SUMMARY_KEY = null;
    return api('/api/attendance-sheet/preview', { method: 'POST', body: JSON.stringify({ csv: ATS.csv, from: p.from }) });
  });
}
export function rptBuildDetailed() {
  const headers = ['Sr#', 'Department', 'Emp Code', 'Name', 'Date', 'Day', 'Time In', 'Time Out'];
  const sorted = RPT_SUMMARY.slice().sort((a, b) =>
    a.date === b.date ? String(a.name).localeCompare(b.name) : a.date.localeCompare(b.date),
  );
  const rows = sorted.map((r, i) => {
    const label = rptDayTypeLabel(r);
    return [
      i + 1,
      r.department || '',
      r.employeeCode || '',
      r.name || '(Unmapped)',
      rptFmtDate(r.date),
      rptFmtDay(r.date),
      label || rptTimeMode(r.checkIn, r.checkInMode, r.date),
      label ? r.leaveDocNo || '' : rptTimeMode(r.checkOut, r.checkOutMode, r.date),
    ];
  });
  return { headers, rows };
}
// Per-employee totals for the selected range/employees, straight from the same
// day rows the timesheet lists. Present (Punch) = days with a real machine punch,
// Field = days covered by a JLR field job, Total Present = the two together.
// Late = days the first check-in was after shift start + grace (before payroll's
// overtime offset — Payroll shows the counted figure).
export function rptSummaryRows() {
  const by = new Map();
  for (const r of RPT_SUMMARY) {
    if (r.unmapped || !r.employeeId) continue;
    let s = by.get(r.employeeId);
    if (!s) {
      s = {
        empId: r.employeeId,
        code: r.employeeCode || '',
        name: r.name || '',
        dept: r.department || '',
        punch: 0,
        field: 0,
        absent: 0,
        late: 0,
        lateMin: 0,
        leave: 0,
        lwp: 0,
        off: 0,
        lateSittings: 0,
      };
      by.set(r.employeeId, s);
    }
    switch (r.dayType) {
      case 'Present':
        s.punch++;
        if (r.late) {
          s.late++;
          s.lateMin += r.lateMinutes || 0;
        }
        break;
      case 'Field':
        s.field++;
        break;
      case 'Absent':
        s.absent++;
        break;
      case 'Leave':
        s.leave += r.leaveRequestType === 'Half Day' ? 0.5 : 1;
        break;
      case 'LeaveWithoutPay':
        s.lwp += r.leaveRequestType === 'Half Day' ? 0.5 : 1;
        break;
      default:
        s.off++; // WeeklyOff / Holiday / CompanyOff
    }
    if (r.lateSitting) s.lateSittings++;
  }
  return [...by.values()].sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true }));
}
// Same flat count-for-count swap payroll.js's monthly late-sitting pool
// uses — kept here as its own small function so the Attendance Report's
// "Lates after Late-Sitting Offset" card always matches what payroll would
// actually deduct for the same days, without needing a payroll run to see it.
// One late sitting cancels exactly one late arrival — a flat count, not
// weighted by minutes — so only the totals matter.
export function rptSettledLates(late, lateSittings) {
  return Math.max(0, (late || 0) - (lateSittings || 0));
}
// The Late Sittings card's click target — every day in the current report
// range where this employee sat 60+ min past shift end (reuses the same
// Punches modal the Live Attendance screen's day rows open).
export function rptShowLateSittingDays(empId) {
  const days = RPT_SUMMARY.filter((r) => String(r.employeeId) === String(empId) && r.lateSitting).sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const name = days.length ? days[0].name : '';
  document.getElementById('attmodal-title').textContent = (name ? name + ' — ' : '') + 'Late sitting days';
  show(
    document.getElementById('attmodal-body'),
    days.length ? (
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Check Out</th>
            <th className="num">Minutes past shift end</th>
          </tr>
        </thead>
        <tbody>
          {days.map((r, i) => (
            <tr key={i}>
              <td>{rptFmtDate(r.date)}</td>
              <td>
                {rptFmtTime(r.checkOut)}
                {attDayTag(r.checkOut, r.date)}
              </td>
              <td className="num">{r.lateSittingMinutes || 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    ) : (
      <div className="empty">No late sittings in this range.</div>
    ),
  );
  openModal('attmodal');
}
export function rptBuildSummary() {
  const headers = [
    'Emp Code',
    'Name',
    'Department',
    'Present (Punch)',
    'Field Days',
    'Total Present',
    'Absent',
    'Late',
    'Late (min)',
    'Paid Leave',
    'Unpaid Leave',
    'Off / Holidays',
    'Late Sittings',
  ];
  const list = rptSummaryRows();
  const rows = list.map((s) => [
    s.code,
    s.name,
    s.dept,
    s.punch,
    s.field,
    s.punch + s.field,
    s.absent,
    s.late,
    s.lateMin,
    s.leave,
    s.lwp,
    s.off,
    s.lateSittings,
  ]);
  if (list.length > 1) {
    const t = (i) => rows.reduce((a, r) => a + r[i], 0);
    rows.push(['', 'TOTAL (' + list.length + ' employees)', '', t(3), t(4), t(5), t(6), t(7), t(8), t(9), t(10), t(11), t(12)]);
  }
  return { headers, rows };
}
export function rptBuild(kind) {
  return kind === 'roster' ? rptBuildRoster() : kind === 'summary' ? rptBuildSummary() : rptBuildDetailed();
}
export function rptSummaryHtml() {
  const { headers, rows } = rptBuildSummary();
  if (!rows.length) return '';
  const list = rptSummaryRows();
  const one = list.length === 1 ? list[0] : null;
  const tile = (l, v, cls, extra) => (
    <div className="kpi" {...extra}>
      <span>{l}</span>
      <b className={cls || undefined}>{v}</b>
    </div>
  );
  let kpis = '';
  if (one) {
    const settled = rptSettledLates(one.late, one.lateSittings);
    kpis = (
      <div className="kpis" style={{ marginBottom: '12px' }}>
        {tile('Present (Punch)', one.punch)}
        {tile('Field Days', one.field)}
        {tile('Total Present', one.punch + one.field)}
        {tile('Absent', one.absent, one.absent ? 'warn' : '')}
        {tile('Late', one.late, one.late ? 'warn' : '')}
        {tile(
          'Late Sittings',
          one.lateSittings,
          '',
          one.lateSittings
            ? {
                style: { cursor: 'pointer' },
                onClick: () => rptShowLateSittingDays(String(one.empId)),
                title: 'Click to see which days had a late sitting (60+ min past shift end)',
              }
            : null,
        )}
        {tile('Lates after Late-Sitting Offset', settled, settled ? 'warn' : '', {
          title: 'Each late sitting cancels exactly one late arrival, 1-for-1 — same rule Payroll uses',
        })}
        {tile('Leave', one.leave + one.lwp)}
      </div>
    );
  }
  return (
    <div style={{ marginBottom: '16px' }}>
      <b style={{ fontSize: '12.5px' }}>Summary</b>{' '}
      <span className="hint">
        — Total Present = Present (Punch) + Field Days
        {one ? (
          <>
            {' · '}
            {one.name}
          </>
        ) : null}
      </span>
      <div style={{ margin: '6px 0 10px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button className="btn ghost small" onClick={() => rptExportXls('summary')}>
          ⬇ Excel
        </button>
        <button className="btn ghost small" onClick={() => rptExportCsv('summary')}>
          ⬇ CSV
        </button>
        <button className="btn ghost small" onClick={() => rptExportXlsx('summary')}>
          ⬇ Excel Workbook
        </button>
      </div>
      {kpis}
      <div className="tblwrap sticky-thead" id="rpt-summary-table" style={{ maxHeight: '40vh' }}>
        <table>
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th key={i} className={/Code|Name|Department/.test(h) ? undefined : 'num'}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} style={i === rows.length - 1 && list.length > 1 ? { fontWeight: '700' } : undefined}>
                {r.map((c, j) => (
                  <td key={j} className={j > 2 ? 'num' : undefined}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
export function rptBuildRoster() {
  // One row per employee — not per day, so a 4-day range doesn't repeat the
  // same name 4 times. Status is always YES: this roster simply lists every
  // selected (or all) employee that exists, per how it was asked for — it's
  // not an attendance present/absent check (that's what the Detailed
  // Timesheet's Time In/Time Out columns are for).
  const headers = ['SR#', 'Emp Code.', 'Employee Name', 'Status'];
  const emps = coll('employees').filter((e) => !RPT_SEL.size || RPT_SEL.has(e.empno));
  const rows = emps.map((e, i) => {
    const title = RPT_TITLE[e.empno];
    return [i + 1, e.empno, (title ? title + ' ' : '') + (e.name || ''), 'yes'];
  });
  return { headers, rows };
}
export async function rptExportCsv(kind) {
  try {
    await rptEnsureData();
  } catch (e) {
    return alert('Could not load attendance data: ' + e.message);
  }
  const { headers, rows } = rptBuild(kind);
  if (!rows.length) return alert('No attendance found for this date range/selection.');
  const cell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const lines = [headers.map(cell).join(',')].concat(rows.map((r) => r.map(cell).join(',')));
  dlBlob(
    '﻿' + lines.join('\r\n'),
    'text/csv;charset=utf-8',
    'attendance-' + kind + '-' + window.__rptFrom + '_to_' + window.__rptTo + '.csv',
  );
}
export async function rptExportXls(kind) {
  try {
    await rptEnsureData();
  } catch (e) {
    return alert('Could not load attendance data: ' + e.message);
  }
  const { headers, rows } = rptBuild(kind);
  if (!rows.length) return alert('No attendance found for this date range/selection.');
  const title = kind === 'roster' ? 'HR Attendance Roster' : kind === 'summary' ? 'Attendance Summary' : 'Attendance Timesheet';
  const html =
    '<html><head><meta charset="utf-8"><title>' +
    title +
    '</title><style>body{font-family:Arial,Helvetica,sans-serif;font-size:12px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:5px 7px;text-align:left}th{background:#EEF1F5}</style></head><body><h2>' +
    title +
    '</h2><p>' +
    window.__rptFrom +
    ' to ' +
    window.__rptTo +
    '</p><table><thead><tr>' +
    headers.map((h) => '<th>' + esc(h) + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.map((r) => '<tr>' + r.map((cel) => '<td>' + esc(cel) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></body></html>';
  dlBlob(html, 'application/vnd.ms-excel', 'attendance-' + kind + '-' + window.__rptFrom + '_to_' + window.__rptTo + '.xls');
}
export async function rptExportXlsx(kind) {
  try {
    await rptEnsureData();
  } catch (e) {
    return alert('Could not load attendance data: ' + e.message);
  }
  const { headers, rows } = rptBuild(kind);
  if (!rows.length) return alert('No attendance found for this date range/selection.');
  const grid = [headers.map(String)].concat(rows.map((r) => r.map((cel) => (cel == null ? '' : String(cel)))));
  dlXlsx(buildXlsxBlob(grid), 'attendance-' + kind + '-' + window.__rptFrom + '_to_' + window.__rptTo + '.xlsx');
}
// Shared by the download button and the inline preview below — builds the
// PdfDoc but doesn't decide what to do with it (out() vs bytes()).
export function rptBuildPdfDoc() {
  const { headers, rows } = rptBuildDetailed();
  if (!rows.length) return null;
  const doc = new PdfDoc({ landscape: true });
  doc.header('TMS TIME SHEET', window.__rptFrom + ' to ' + window.__rptTo);
  // The on-screen Summary (stat cards + per-employee table) stays
  // screen/Excel/CSV-only — it doesn't belong on the printed timesheet.
  doc.table(headers, rows);
  return doc;
}
export async function rptExportPdf() {
  try {
    await rptEnsureData();
  } catch (e) {
    return alert('Could not load attendance data: ' + e.message);
  }
  const doc = rptBuildPdfDoc();
  if (!doc) return alert('No attendance found for this date range/selection.');
  doc.out('TMSTimeSheet_' + window.__rptFrom + '_to_' + window.__rptTo);
}
// Inline PDF preview — lets HR see exactly what the download will look like
// (and how many pages/rows it covers) before committing to it. Rebuilt every
// time Generate report runs; the previous preview's Blob URL is revoked
// first so repeated generates don't leak memory.
export let RPT_PDF_PREVIEW_URL = null;
export function rptRenderPdfPreview() {
  const frame = document.getElementById('rpt-pdf-frame');
  if (!frame) return;
  if (RPT_PDF_PREVIEW_URL) {
    URL.revokeObjectURL(RPT_PDF_PREVIEW_URL);
    RPT_PDF_PREVIEW_URL = null;
  }
  const doc = rptBuildPdfDoc();
  if (!doc) {
    frame.style.display = 'none';
    document.getElementById('rpt-pdf-empty').style.display = 'block';
    return;
  }
  const blob = new Blob([doc.bytes()], { type: 'application/pdf' });
  RPT_PDF_PREVIEW_URL = URL.createObjectURL(blob);
  frame.src = RPT_PDF_PREVIEW_URL;
  frame.style.display = 'block';
  document.getElementById('rpt-pdf-empty').style.display = 'none';
}

/* Other files change these through here: an import is read-only. */
export function set_RPT_SUMMARY_KEY(v) {
  return (RPT_SUMMARY_KEY = v);
}
