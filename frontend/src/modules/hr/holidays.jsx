import { show } from '../../ui/show.jsx';
import { esc, today } from '../core/storage.jsx';
import { api } from '../core/auth.js';
import { canSee } from '../core/masterData.jsx';
import { set_RPT_SUMMARY_KEY } from './attendanceReport.jsx';

/* Manual attendance entry & bulk CSV import have been retired — see
   renderHolidays() below and GET /api/attendance/summary's dayType logic,
   which now handle Sundays/holidays/company-off days automatically instead
   of HR hand-filling attendance rows to cover them. */
/* ================================================================
   HOLIDAYS & WEEKLY OFF — HR declares non-working dates once; the
   attendance report (dayType from GET /api/attendance/summary) applies
   them to every employee automatically, alongside the built-in Sunday and
   Saturday-rotation rules below. See backend/routes/holidays.js.
   ================================================================ */
export const HOL_TYPES = [
  { v: 'Gazetted', l: 'Gazetted Holiday' },
  { v: 'Islamic', l: 'Islamic Holiday (moon-sighting)' },
  { v: 'CompanyOff', l: 'Company Off (ad-hoc)' },
];
export let HOL_LIST = [];
export async function renderHolidays() {
  const hasHr = canSee('Human Resources');
  const c = document.getElementById('content');
  show(
    c,
    <>
      {hasHr ? (
        <div className="card">
          <div className="card-h">Add a Holiday / Company Off Day</div>
          <div className="card-b">
            <div className="fgrid">
              <div className="field">
                <label>Date</label>
                <input type="date" id="hol-date" defaultValue={today()} />
              </div>
              <div className="field">
                <label>Type</label>
                <select id="hol-type">
                  {HOL_TYPES.map((t, i) => (
                    <option key={i} value={t.v}>
                      {t.l}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label>Name / Reason</label>
                <input type="text" id="hol-name" placeholder="e.g. Eid-ul-Fitr, Independence Day, Fumigation, Heavy rain" />
              </div>
              <div className="field" style={{ alignSelf: 'end' }}>
                <button className="btn" onClick={() => holAdd()}>
                  + Add
                </button>
              </div>
            </div>
            <div className="lerr" id="hol-err" style={{ display: 'none' }} />
            <div className="hint" style={{ marginTop: '6px' }}>
              <b>Gazetted</b>
              {' = known-in-advance public holiday. '}
              <b>Islamic</b>
              {
                ' = moon-sighting dependent (Eid, Muharram) — add it whenever the date is confirmed, even last-minute; treated exactly like a Gazetted holiday. '
              }
              <b>Company Off</b>
              {
                ' = one-off closure for any reason (weather, fumigation, emergency). Every one of these: no deduction, no attendance punch needed, applies to all employees automatically.'
              }
            </div>
          </div>
        </div>
      ) : null}
      <div className="card">
        <div className="card-h">
          Holidays
          <span className="hint" style={{ fontWeight: '400' }} id="hol-count" />
        </div>
        <div className="card-b">
          <div className="tblwrap" id="hol-list">
            <div className="empty">Loading…</div>
          </div>
        </div>
      </div>
      <div className="card">
        <div className="card-h">
          Weekly Off Policy
          <span className="hint" style={{ fontWeight: '400' }}>
            {' — how Sundays & Saturdays are handled automatically'}
          </span>
        </div>
        <div className="card-b">
          <ul style={{ margin: '0', paddingLeft: '18px', fontSize: '12.5px', lineHeight: '1.9' }}>
            <li>
              <b>Sundays</b>
              {' are always Weekly Off — no deduction, no need to punch.'}
            </li>
            <li>
              <b>Saturdays are rotational</b>
              {', calculated automatically at month end: '}
              <b>Permanent</b>
              {
                " employees must attend 2 Saturdays a month — whichever 2 they actually attend; the rest of that month's Saturdays are Weekly Off, no deduction. "
              }
              <b>Probation / Contractual / Part-time</b>
              {' employees have no free Saturday — every Saturday is a normal working day for them.'}
            </li>
            <li>
              {'On any working day (including a mandatory Saturday), an '}
              <b>Approved leave</b>
              {' is fully paid — no deduction. A '}
              <b>Leave Without Pay</b>
              {' decision is deducted.'}
            </li>
            <li>
              Employment Type (Permanent/Probation/Contractual/Part-time) is set on each employee's Employment tab and drives the
              Saturday rule above.
            </li>
          </ul>
        </div>
      </div>
    </>,
  );
  await holRefresh();
}
export async function holRefresh() {
  try {
    HOL_LIST = await api('/api/holidays');
    HOL_LIST.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const typeLabel = (v) => (HOL_TYPES.find((t) => t.v === v) || {}).l || v;
    document.getElementById('hol-count').textContent = ' — ' + HOL_LIST.length + ' on file';
    const hasHr = canSee('Human Resources');
    show(
      document.getElementById('hol-list'),
      HOL_LIST.length ? (
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Name / Reason</th>
              {hasHr ? <th className="no-print" /> : null}
            </tr>
          </thead>
          <tbody>
            {HOL_LIST.map((h, i) => (
              <tr key={i}>
                <td>{String(h.date).slice(0, 10)}</td>
                <td>{typeLabel(h.type)}</td>
                <td>{h.name}</td>
                {hasHr ? (
                  <td className="no-print">
                    <button className="btn ghost small" onClick={() => holDelete(h.id)}>
                      Delete
                    </button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="empty">No holidays added yet.</div>
      ),
    );
  } catch (e) {
    show(
      document.getElementById('hol-list'),
      <div className="empty">
        {'Failed to load: '}
        {e.message}
      </div>,
    );
  }
}
export async function holAdd() {
  const err = document.getElementById('hol-err');
  err.style.display = 'none';
  const date = document.getElementById('hol-date').value,
    type = document.getElementById('hol-type').value,
    name = document.getElementById('hol-name').value.trim();
  if (!date || !name) {
    err.textContent = 'Date and Name/Reason are required.';
    err.style.display = 'block';
    return;
  }
  try {
    await api('/api/holidays', { method: 'POST', body: JSON.stringify({ date, type, name }) });
    document.getElementById('hol-name').value = '';
    set_RPT_SUMMARY_KEY(null); // force the attendance report to pick this up next time it's generated
    await holRefresh();
  } catch (e) {
    err.textContent = e.message;
    err.style.display = 'block';
  }
}
export async function holDelete(id) {
  if (!confirm('Remove this holiday?')) return;
  try {
    await api('/api/holidays/' + id, { method: 'DELETE' });
    set_RPT_SUMMARY_KEY(null);
    await holRefresh();
  } catch (e) {
    alert(e.message);
  }
}
