import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { openModal, toast, today } from '../core/storage.jsx';
import { api } from '../core/auth.js';
import { attDayTag, rptDayTypeLabel } from './attendanceReport.jsx';

/* ---------- Live Attendance (ZKTeco K70, via backend/routes/attendance.js) ---------- */
export let ATT_ROWS = [];
export function attInitials(name) {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}
export function attAvatar(r, nameField) {
  const unmapped = r.unmapped;
  const name = r[nameField] || 'Unmapped';
  const bg = unmapped ? 'var(--rose-t)' : 'var(--brand-t)',
    fg = unmapped ? 'var(--rose)' : 'var(--brand)';
  return (
    <span className="att-av" style={{ background: bg, color: fg }}>
      {attInitials(name)}
    </span>
  );
}
export function attEmpCell(r, nameField, codeField) {
  const name = r[nameField] || 'Unmapped';
  const badge = r.unmapped ? (
    <>
      {' '}
      <span className="pill r" title="No employee record matches this device ID yet — shown anyway so nothing is hidden.">
        Unmapped
      </span>
    </>
  ) : (
    ''
  );
  return (
    <>
      <div className="att-who">
        {attAvatar(r, nameField)}
        <span>
          <b>{name}</b>
          <span className="hint" style={{ display: 'block' }}>
            {r[codeField]}
          </span>
        </span>
      </div>
      {badge}
    </>
  );
}
export async function renderLiveAttendance() {
  const from = window.__attFrom || today(),
    to = window.__attTo || today(),
    q = window.__attQ || '',
    view = window.__attView || 'raw';
  const sameDay = from === to;
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h">
        {'Live Attendance '}
        <span className="hint" style={{ fontWeight: '400' }}>
          — real-time from the ZKTeco attendance machine
        </span>
      </div>
      <div className="card-b">
        <div className="fgrid" style={{ marginBottom: '16px' }}>
          <div className="field">
            <label>From</label>
            <input type="date" id="att-from" defaultValue={from} />
          </div>
          <div className="field">
            <label>To</label>
            <input type="date" id="att-to" defaultValue={to} />
          </div>
          <div className="field" style={{ flex: '1', minWidth: '180px' }}>
            <label>Search employee (ID or name)</label>
            <input
              id="att-q"
              defaultValue={str(q)}
              placeholder="e.g. 1878 or Ahmed"
              onKeyDown={(event) => {
                if (event.key === 'Enter') attApply();
              }}
            />
          </div>
          <div className="field" style={{ alignSelf: 'end' }}>
            <button className="btn" onClick={() => attApply()}>
              ⌕ Search
            </button>
          </div>
          <div className="field" style={{ alignSelf: 'end' }}>
            <button className="btn ghost" onClick={() => attExportCsv()}>
              ⬇ Export to Excel
            </button>
          </div>
          <div className="field" style={{ alignSelf: 'end' }}>
            <button
              className="btn ghost"
              onClick={() => attRelink()}
              title={
                "A new employee's old machine punches, made before their ERP record existed, sit unmapped forever unless re-checked. Run this after adding someone whose thumb was already enrolled on the machine."
              }
            >
              ⟳ Re-match unmapped punches
            </button>
          </div>
          <div className="field" style={{ alignSelf: 'end' }}>
            <button
              className="btn ghost"
              onClick={() => attOutages()}
              title="Days an office's attendance machine was out of order: staff with no punch count as Work From Home (Present in payroll)."
            >
              ⚙ Machine outages
            </button>
          </div>
        </div>
        <div className="att-tabs">
          <button className={`att-tab${view === 'raw' ? ' on' : ''}`} onClick={() => attSetView('raw')}>
            Latest punches
          </button>
          <button className={`att-tab${view === 'summary' ? ' on' : ''}`} onClick={() => attSetView('summary')}>
            Daily summary
          </button>
        </div>
        <div id="att-kpis" />
        <div id="att-body">
          {view === 'raw' ? (
            <div className="att-feed">
              <div className="empty">Loading…</div>
            </div>
          ) : (
            <div className="tblwrap">
              <div className="empty">Loading…</div>
            </div>
          )}
        </div>
      </div>
    </div>,
  );
  try {
    let url = '/api/attendance/' + (view === 'raw' ? 'logs' : 'summary') + '?from=' + from + '&to=' + to;
    if (q) url += '&q=' + encodeURIComponent(q);
    const rows = await api(url);
    ATT_ROWS = rows;

    if (view === 'raw') {
      const checkins = rows.filter((r) => r.type === 'Check-in').length;
      const checkouts = rows.filter((r) => r.type === 'Check-out').length;
      const unmapped = rows.filter((r) => r.unmapped).length;
      show(
        document.getElementById('att-kpis'),
        <div className="kpis" style={{ marginBottom: '16px' }}>
          <div className="kpi">
            <span>Total punches</span>
            <b>{rows.length}</b>
          </div>
          <div className="kpi">
            <span>Check-ins</span>
            <b>{checkins}</b>
          </div>
          <div className="kpi">
            <span>Check-outs</span>
            <b>{checkouts}</b>
          </div>
          <div className="kpi">
            <span>Unmapped</span>
            <b className={unmapped ? 'warn' : undefined}>{unmapped}</b>
          </div>
        </div>,
      );
      const feed = rows.map((r, i) => {
        const d = new Date(r.time);
        const when = sameDay
          ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          : d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        return (
          <div key={i} className="att-row">
            {attEmpCell(r, 'employeeName', 'employeeCode')}
            <span className="att-time">{when}</span>
            <span className={`pill ${r.type === 'Check-in' ? 'g' : r.type === 'Check-out' ? 'v' : 'a'}`}>{r.type}</span>
          </div>
        );
      });
      show(
        document.getElementById('att-body'),
        <div className="att-feed">{rows.length ? feed : <div className="empty">No punches recorded for this range.</div>}</div>,
      );
    } else {
      const late = rows.filter((r) => r.late).length;
      const unmapped = rows.filter((r) => r.unmapped).length;
      show(
        document.getElementById('att-kpis'),
        <div className="kpis" style={{ marginBottom: '16px' }}>
          <div className="kpi">
            <span>Days · Employees</span>
            <b>{rows.length}</b>
          </div>
          <div className="kpi">
            <span>Late</span>
            <b className={late ? 'warn' : undefined}>{late}</b>
          </div>
          <div className="kpi">
            <span>Unmapped</span>
            <b className={unmapped ? 'warn' : undefined}>{unmapped}</b>
          </div>
        </div>,
      );

      // Grouped by date — one collapsible header per date, expand to see
      // that day's employees; click an employee row to drill into every
      // punch (attShowDay modal).
      const byDate = {};
      rows.forEach((r) => {
        (byDate[r.date] = byDate[r.date] || []).push(r);
      });
      const dates = Object.keys(byDate).sort((a, b) => b.localeCompare(a));
      if (!window.__attOpenDates) window.__attOpenDates = {};
      if (dates.length && window.__attOpenDates[dates[0]] === undefined) window.__attOpenDates[dates[0]] = true; // most recent date starts open

      const groups = dates.map((date, i) => {
        const dayRows = byDate[date];
        const dayLate = dayRows.filter((r) => r.late).length;
        const open = !!window.__attOpenDates[date];
        const dow = new Date(date + 'T00:00:00').toLocaleDateString([], {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
        const table = (
          <table>
            <thead>
              <tr>
                <th>Employee</th>
                <th>Dept / Location</th>
                <th>Check-in</th>
                <th>Check-out</th>
                <th>Hours</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {dayRows.map((r, i) => {
                const ci = r.checkIn ? new Date(r.checkIn) : null,
                  co = r.checkOut ? new Date(r.checkOut) : null;
                const hrs = ci && co ? ((co - ci) / 3600000).toFixed(1) + 'h' : '';
                const dtLabel = rptDayTypeLabel(r);
                const pillClass =
                  r.dayType === 'Absent' ? 'a' : r.dayType === 'LeaveWithoutPay' ? 'a' : r.dayType === 'Field' ? 'g' : 'v';
                return (
                  <tr
                    key={i}
                    style={{ cursor: 'pointer' }}
                    title="Click to see every punch this day"
                    data-emp={str(r.employeeCode)}
                    data-name={r.name || 'Unmapped'}
                    data-date={str(r.date)}
                    onClick={(event) =>
                      attShowDay(
                        event.currentTarget.dataset.emp,
                        event.currentTarget.dataset.name,
                        event.currentTarget.dataset.date,
                      )
                    }
                  >
                    <td>{attEmpCell(r, 'name', 'employeeCode')}</td>
                    <td>
                      {r.department || ''}
                      {r.department && r.location ? ' · ' : null}
                      {r.location || ''}
                    </td>
                    {dtLabel ? (
                      <td colSpan="3">
                        <span className={`pill ${pillClass}`}>{dtLabel}</span>
                      </td>
                    ) : (
                      <>
                        <td>
                          {ci ? (
                            <>
                              {ci.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              {r.checkInMode ? (
                                <>
                                  {' '}
                                  <span className="hint">({r.checkInMode})</span>
                                </>
                              ) : null}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td>
                          {co ? (
                            <>
                              {co.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + attDayTag(r.checkOut, r.date)}
                              {r.checkOutMode ? (
                                <>
                                  {' '}
                                  <span className="hint">({r.checkOutMode})</span>
                                </>
                              ) : null}
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="num">{hrs}</td>
                      </>
                    )}
                    <td>
                      {dtLabel || r.unmapped || !ci ? (
                        '—'
                      ) : (
                        <span className={`pill ${r.late ? 'a' : 'g'}`}>{r.late ? 'Late' : 'On time'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        );
        return (
          <div key={i} className="att-daygroup">
            <div className="att-day-head" onClick={() => attToggleDay(str(date))}>
              <span className={`att-chev${open ? ' open' : ''}`}>▸</span>
              <b>{dow}</b>
              <span className="pill b">
                {dayRows.length}
                {' employee'}
                {dayRows.length === 1 ? null : 's'}
              </span>
              {dayLate ? (
                <span className="pill a">
                  {dayLate}
                  {' late'}
                </span>
              ) : null}
            </div>
            <div className="att-day-body" id={`att-day-${date}`} style={{ display: open ? 'block' : 'none' }}>
              {table}
            </div>
          </div>
        );
      });
      show(
        document.getElementById('att-body'),
        rows.length ? groups : <div className="empty">No punches recorded for this range.</div>,
      );
    }
  } catch (e) {
    show(
      document.getElementById('att-body'),
      <div className="empty">
        {'Failed to load: '}
        {e.message}
      </div>,
    );
  }
}
export function attSetView(v) {
  window.__attView = v;
  renderLiveAttendance();
}
// Re-checks every unmapped punch already sitting in the log against the
// current employee roster — covers a new employee whose thumb was already
// enrolled on the machine, so their old punches (back to whenever the
// machine first saw them) were ingested as "unmapped" before their ERP
// record existed. Safe to click any time; only ever touches rows still
// unmapped.
export async function attRelink() {
  try {
    const r = await api('/api/attendance/relink', { method: 'POST' });
    toast(
      r.relinked
        ? 'Matched ' + r.relinked + ' old punch(es) to employees — refreshing…'
        : 'Nothing to match — every punch is already linked to an employee.',
      'ok',
    );
    if (r.relinked) renderLiveAttendance();
  } catch (e) {
    toast(e.message, 'err');
  }
}
/* Attendance-machine outages: while an office's machine was out of order, its staff with no punch
   (and no leave, field job, holiday or weekly off) count as Work From Home — Present in payroll.
   Nothing is written per employee, so deleting a period undoes it. */
let ATT_OUTAGE_LOCS = null;
export async function attOutages() {
  document.getElementById('attmodal-title').textContent = 'Work From Home periods (machine outages)';
  show(document.getElementById('attmodal-body'), <div className="empty">Loading…</div>);
  openModal('attmodal');
  let list;
  try {
    list = await api('/api/attendance/outages');
    if (!ATT_OUTAGE_LOCS) {
      ATT_OUTAGE_LOCS = (await api('/api/shared/locations').catch(() => [])).map((l) => l.name).filter(Boolean);
    }
  } catch (e) {
    show(document.getElementById('attmodal-body'), <div className="empty">Failed to load: {e.message}</div>);
    return;
  }
  const locs = ATT_OUTAGE_LOCS.length ? ATT_OUTAGE_LOCS : ['Karachi'];
  show(
    document.getElementById('attmodal-body'),
    <div>
      <div className="hint" style={{ marginBottom: '10px' }}>
        For an office whose attendance machine was out of order, or for chosen employees, a working day with no punch shows as{' '}
        <b>Work From Home</b> in the attendance report and counts as <b>Present</b> in payroll. Leave, field jobs, holidays,
        weekly offs and real punches are not changed, and nobody is counted before joining or after leaving. Deleting a period
        undoes it.
      </div>
      <div className="tblwrap">
        <table>
          <thead>
            <tr>
              <th>From</th>
              <th>To</th>
              <th>Applies to</th>
              <th>Reason</th>
              <th>Added by</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.length ? (
              list.map((o) => (
                <tr key={o.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{o.dateFrom}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{o.dateTo}</td>
                  <td>
                    {o.employeeCodes
                      ? 'Employees: ' + o.employeeCodes.split(',').join(', ')
                      : o.location === '*'
                        ? 'All offices'
                        : o.location}
                  </td>
                  <td>{o.reason}</td>
                  <td>{o.createdBy || ''}</td>
                  <td>
                    <button className="btn ghost small" onClick={() => attOutageDel(o.id, o.dateFrom, o.dateTo)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="empty">
                  No outage periods.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="fgrid" style={{ marginTop: '14px' }}>
        <div className="field">
          <label>From</label>
          <input type="date" id="ao-from" />
        </div>
        <div className="field">
          <label>To</label>
          <input type="date" id="ao-to" />
        </div>
        <div className="field">
          <label>Applies to</label>
          <select
            id="ao-loc"
            defaultValue={locs.includes('Karachi') ? 'Karachi' : locs[0]}
            onChange={(e) => {
              document.getElementById('ao-emps-f').style.display = e.target.value === '@' ? '' : 'none';
            }}
          >
            {locs.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
            <option value="*">All offices</option>
            <option value="@">Chosen employees (IDs)…</option>
          </select>
        </div>
        <div className="field" id="ao-emps-f" style={{ display: 'none', flex: '1 1 100%' }}>
          <label>Employee IDs (comma, space or one per line)</label>
          <textarea id="ao-emps" rows={3} placeholder="003, 43, 663, 664" style={{ width: '100%' }} />
        </div>
        <div className="field" style={{ flex: '1', minWidth: '200px' }}>
          <label>Reason</label>
          <input id="ao-reason" defaultValue="Attendance machine out of order" />
        </div>
        <div className="field" style={{ alignSelf: 'end' }}>
          <button className="btn" onClick={() => attOutageAdd()}>
            + Add period
          </button>
        </div>
      </div>
    </div>,
  );
}
function attOutageRefresh() {
  attOutages();
  renderLiveAttendance();
}
export async function attOutageAdd() {
  const v = (id) => (document.getElementById(id) || {}).value || '';
  const from = v('ao-from'),
    to = v('ao-to'),
    pick = v('ao-loc'),
    employees = pick === '@' ? v('ao-emps').trim() : '',
    location = pick === '@' ? '' : pick,
    reason = v('ao-reason').trim();
  if (!from || !to) return toast('Choose the From and To dates.', 'err');
  if (to < from) return toast('"To" must not be before "From".', 'err');
  if (pick === '@' && !employees) return toast('Enter the employee IDs.', 'err');
  try {
    const r = await api('/api/attendance/outages', {
      method: 'POST',
      body: JSON.stringify({ from, to, location, employees, reason }),
    });
    toast(
      (r.employees ? r.employees + ' employee(s) added. ' : 'Period added. ') +
        'No-punch working days in it now count as Work From Home.' +
        (r.unknown && r.unknown.length ? ' Not in the ERP, skipped: ' + r.unknown.join(', ') : ''),
      r.unknown && r.unknown.length ? 'info' : 'ok',
    );
    attOutageRefresh();
  } catch (e) {
    toast(e.message, 'err');
  }
}
export async function attOutageDel(id, from, to) {
  if (!window.confirm(`Delete the outage period ${from} to ${to}? Those no-punch days will count as Absent again.`)) return;
  try {
    await api('/api/attendance/outages/' + id, { method: 'DELETE' });
    toast('Outage period deleted.', 'ok');
    attOutageRefresh();
  } catch (e) {
    toast(e.message, 'err');
  }
}
/* Daily Summary row click -> every punch that employee made that one day, each in its own row. */
export function attToggleDay(date) {
  window.__attOpenDates = window.__attOpenDates || {};
  window.__attOpenDates[date] = !window.__attOpenDates[date];
  const body = document.getElementById('att-day-' + date),
    chev = body && body.parentNode.querySelector('.att-chev');
  if (body) body.style.display = window.__attOpenDates[date] ? 'block' : 'none';
  if (chev) chev.classList.toggle('open', window.__attOpenDates[date]);
}
export async function attShowDay(employeeCode, name, date) {
  document.getElementById('attmodal-title').textContent = name + ' — ' + date;
  show(document.getElementById('attmodal-body'), <div className="empty">Loading…</div>);
  openModal('attmodal');
  try {
    // A work day can start the evening before and end the morning after (night shifts, late
    // sittings): read a day either side and keep the punches the server puts on this work day.
    const shift = (n) => {
      const d = new Date(date + 'T00:00:00');
      d.setDate(d.getDate() + n);
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    };
    const rows = (
      await api('/api/attendance/logs?from=' + shift(-1) + '&to=' + shift(1) + '&q=' + encodeURIComponent(employeeCode))
    )
      .filter((r) => (r.workDate || '') === date)
      .sort((a, b) => new Date(a.time) - new Date(b.time));
    show(
      document.getElementById('attmodal-body'),
      rows.length ? (
        <table>
          <thead>
            <tr>
              <th>Time</th>
              <th>Type</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>
                  {new Date(r.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  {attDayTag(r.time, date)}
                </td>
                <td>
                  <span className={`pill ${r.type === 'Check-in' ? 'g' : r.type === 'Check-out' ? 'v' : 'a'}`}>{r.type}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="empty">No punches found.</div>
      ),
    );
  } catch (e) {
    show(
      document.getElementById('attmodal-body'),
      <div className="empty">
        {'Failed to load: '}
        {e.message}
      </div>,
    );
  }
}
export function attApply() {
  window.__attFrom = document.getElementById('att-from').value || today();
  window.__attTo = document.getElementById('att-to').value || today();
  window.__attQ = document.getElementById('att-q').value.trim();
  renderLiveAttendance();
}
export function attExportCsv() {
  if (!ATT_ROWS.length) return alert('No data to export — search first.');
  const cell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  let lines;
  if (window.__attView === 'raw') {
    lines = [['Time', 'Employee ID', 'Name', 'Type', 'Unmapped?'].join(',')];
    ATT_ROWS.forEach((r) =>
      lines.push(
        [new Date(r.time).toLocaleString(), r.employeeCode || '', r.employeeName || '', r.type, r.unmapped ? 'Yes' : '']
          .map(cell)
          .join(','),
      ),
    );
  } else {
    lines = [
      ['Date', 'Employee ID', 'Name', 'Department', 'Location', 'Check-in', 'Check-out', 'Hours', 'Status', 'Unmapped?'].join(
        ',',
      ),
    ];
    ATT_ROWS.forEach((r) => {
      const ci = r.checkIn ? new Date(r.checkIn) : null,
        co = r.checkOut ? new Date(r.checkOut) : null;
      const hrs = ci && co ? ((co - ci) / 3600000).toFixed(1) : '';
      lines.push(
        [
          r.date,
          r.employeeCode,
          r.name || '',
          r.department || '',
          r.location || '',
          ci ? ci.toLocaleTimeString() + (r.checkInMode ? ' (' + r.checkInMode + ')' : '') : '',
          co ? co.toLocaleTimeString() + attDayTag(r.checkOut, r.date) + (r.checkOutMode ? ' (' + r.checkOutMode + ')' : '') : '',
          hrs,
          r.unmapped ? '' : rptDayTypeLabel(r) || (r.late ? 'Late' : 'On time'),
          r.unmapped ? 'Yes' : '',
        ]
          .map(cell)
          .join(','),
      );
    });
  }
  const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download =
    'attendance-' +
    (window.__attView || 'summary') +
    '-' +
    (window.__attFrom || today()) +
    '_to_' +
    (window.__attTo || today()) +
    '.csv';
  a.click();
}
