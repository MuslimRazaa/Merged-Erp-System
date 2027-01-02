/* ============================================================
   Attendance — ingest from the ZKTeco K70 polling agent
   (attendance-agent/, running on the office VM) and serve it to the ERP
   front end. ERP-only data: brand-new tables (erp_attendance_logs,
   erp_employee_shifts), no ISO table is touched.

   Two different auth models on purpose:
   - POST /ingest is called by the unattended agent, not a human, so it
     authenticates with a long-lived static key (ATTENDANCE_AGENT_KEY),
     not an employee JWT.
   - Everything else is called by signed-in ERP users and goes through the
     normal requireAuth + Human Resources group check, same as
     routes/shared.js.
   ============================================================ */
'use strict';
const express = require('express');
const pool = require('../db');
const { requireAuth, audit } = require('./auth');
const { canAccess } = require('../roles');
const { loadFieldPresence, financialYearRange, toYmd, daysBetween, localYmd } = require('../fieldJobs');

const router = express.Router();

// The K70 reports this itself (byte 31 of each attendance record — see
// attendance-agent/agent.js's getAttendancesRaw) — a real device status,
// not a guess.
const VERIFY_STATE_LABELS = { 0: 'Check-in', 1: 'Check-out', 2: 'Break-out', 3: 'Break-in', 4: 'OT-in', 5: 'OT-out' };
// Minutes sitting past shift_end needed for the day to count as a "late
// sitting" — a qualifying threshold: staying 59 minutes late earns nothing,
// staying 60 or more earns ONE late sitting for that day, no matter how much
// further past 60 it goes (75 min and 3 hours both count as exactly 1 late
// sitting — this is no longer a minutes/overtime figure, see payroll.js for
// how a late sitting is then used to offset a late arrival, day for day).
const LATE_SITTING_MIN_MINUTES = 60;
// Saturday shift start for Permanent employees is later than their normal
// weekday start (11:00 instead of the usual 9:00) — Probation/Contract etc.
// employees work Saturday on their normal shift_start (they get none of the
// month's 2 free Saturdays either — see the quota loop below). Same grace
// period (emp.grace_minutes) applies on top of whichever start is in effect.
const SATURDAY_SHIFT_START_PERMANENT = '11:00';

function requireAgentKey(req, res, next) {
  const key = req.headers['x-agent-key'] || '';
  const expected = process.env.ATTENDANCE_AGENT_KEY || '';
  if (!expected) return res.status(500).json({ error: 'ATTENDANCE_AGENT_KEY is not configured on the server.' });
  if (key !== expected) return res.status(401).json({ error: 'Invalid agent key.' });
  next();
}

// POST /api/attendance/ingest  { punches: [{ deviceUserId, deviceUserName, timestamp, verifyMode, inOutMode }, ...] }
router.post('/ingest', requireAgentKey, async (req, res) => {
  const punches = Array.isArray(req.body.punches) ? req.body.punches : [];
  if (!punches.length) return res.json({ ok: true, saved: 0, skipped: 0 });

  let saved = 0;
  let skipped = 0;
  for (const p of punches) {
    const deviceUserId = String(p.deviceUserId ?? '').trim();
    const punchTime = p.timestamp ? new Date(p.timestamp) : null;
    if (!deviceUserId || !punchTime || Number.isNaN(punchTime.getTime())) { skipped++; continue; }

    // Match the device's numeric code to employees.employee_id tolerant of
    // leading zeros either side (device "09" == HR record "9") but never
    // across genuinely different numbers (9 must never match 90/19/999) —
    // exact string match always wins first for non-numeric IDs.
    const [emp] = await pool.query(
      `SELECT id FROM employees
       WHERE employee_id = ?
          OR (employee_id REGEXP '^[0-9]+$' AND ? REGEXP '^[0-9]+$' AND CAST(employee_id AS UNSIGNED) = CAST(? AS UNSIGNED))
       LIMIT 1`,
      [deviceUserId, deviceUserId, deviceUserId]
    );
    const employeeId = emp.length ? emp[0].id : null;

    const [result] = await pool.query(
      `INSERT IGNORE INTO erp_attendance_logs (device_user_id, device_user_name, employee_id, punch_time, verify_mode, in_out_mode, source, device_location)
       VALUES (?,?,?,?,?,?,?,?)`,
      [deviceUserId, p.deviceUserName || null, employeeId, punchTime, p.verifyMode ?? null, p.inOutMode ?? null, 'zkteco-k70', p.location || null]
    );
    if (result.affectedRows) saved++; else skipped++; // skipped here = duplicate punch, already ingested
  }

  res.json({ ok: true, saved, skipped, at: new Date().toISOString() });
});

/* ---------------- everything below is for signed-in ERP users ---------------- */
router.use(requireAuth);
function requireHr(req, res, next) {
  if (!canAccess(req.erpUser.role, 'Human Resources')) return res.status(403).json({ error: `Your role (${req.erpUser.role}) has no access to Human Resources.` });
  next();
}
function rangeParams(req) {
  const today = new Date().toISOString().slice(0, 10);
  const from = req.query.from || req.query.date || today;
  const to = req.query.to || req.query.date || from;
  return { from, to };
}
// Local-midnight arithmetic throughout this file — NOT toISOString()/bare
// `new Date(string)`, both UTC-based and known to silently shift dates back
// a day in timezones ahead of UTC (Pakistan Standard Time). mysql2 returns
// DATE columns as real JS Date objects, not strings, so parseYMD branches.
const parseYMD = (s) => (s instanceof Date ? new Date(s.getFullYear(), s.getMonth(), s.getDate()) : (() => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); })());
// '003' and '3' are the same employee ID (the machine drops leading zeros)
const bareEmpCode = (c) => String(c == null ? '' : c).trim().replace(/^0+(?=.)/, '').toLowerCase();
const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
/* ---------------- work day: which shift a punch belongs to ----------------
   A punch counts on the day its SHIFT started, not on the calendar date it happened on. Each employee's
   work day runs from a little before their shift start to the same time the next day:
     lead = min(4 h, half the off-duty gap)        work day starts at  shift_start - lead
     09:00-17:30 -> 05:00   (a late sitting until 01:00 still belongs to that day)
     14:00-22:00 -> 10:00   (out at 01:00 after a late sitting -> same day, not tomorrow's check-out)
     20:00-03:00 -> 16:00   (night shift: in at 20:00, out at 03:00 -> one day)
   Forgetting to punch out just leaves that day with no check-out; the next day starts clean at the next
   shift. A shift starting just after midnight (e.g. 02:00) gets a negative offset: its day starts the
   evening before, and it is still labelled with the date the shift starts. */
const WORKDAY_LEAD_MAX_MIN = 240;
const hhmmToMin = (t) => { const [h, m] = String(t || '').slice(0, 5).split(':').map(Number); return (h || 0) * 60 + (m || 0); };
function workdayOffsetMin(shiftStart, shiftEnd) {
  const s = hhmmToMin(shiftStart || '09:00');
  let dur = shiftEnd ? (hhmmToMin(shiftEnd) - s + 1440) % 1440 : 540; // no end set: assume 9 hours
  if (!dur) dur = 540;
  return s - Math.min(WORKDAY_LEAD_MAX_MIN, Math.floor((1440 - dur) / 2));
}
// A CHECK-IN punch (device mode 0) is an arrival, so it belongs to whichever shift it is nearer:
// its day starts half the off-duty gap before shift start, without the 4-hour cap above. Someone
// on 14:00-22:30 who arrives at 09:01 is early for today's shift - with the capped 10:00 start that
// arrival fell into YESTERDAY's day, after yesterday's check-out, and yesterday showed in 09:01 /
// out 18:04 = -14.9 h and "Late". Check-outs keep the capped start, so a late sitting past
// midnight still closes the right day.
function workdayInOffsetMin(shiftStart, shiftEnd) {
  const s = hhmmToMin(shiftStart || '09:00');
  let dur = shiftEnd ? (hhmmToMin(shiftEnd) - s + 1440) % 1440 : 540;
  if (!dur) dur = 540;
  return s - Math.floor((1440 - dur) / 2);
}
function workdayOf(punchTime, offsetMin) {
  const d = new Date(punchTime);
  d.setMinutes(d.getMinutes() - offsetMin);
  return ymd(d);
}
// The work day of one punch: check-ins by the arrival rule, everything else by the normal one.
function punchWorkday(punchTime, mode, shiftStart, shiftEnd) {
  return workdayOf(punchTime, Number(mode) === 0 && mode !== null ? workdayInOffsetMin(shiftStart, shiftEnd) : workdayOffsetMin(shiftStart, shiftEnd));
}

function saturdaysInMonth(year, month /* 1-12 */) {
  const days = [];
  const d = new Date(year, month - 1, 1);
  while (d.getMonth() === month - 1) { if (d.getDay() === 6) days.push(ymd(d)); d.setDate(d.getDate() + 1); }
  return days;
}

// GET /api/attendance/logs?from=&to=&q=&employeeId= — every individual
// punch as its own row, newest first. Unmapped device IDs (no matching
// employee) are still included, flagged unmapped:true, showing the name
// registered on the device itself, so nothing a person actually punched
// is ever hidden. "type" (Check-in/Check-out/...) is the real status the
// K70 reported (in_out_mode) whenever available; for older rows ingested
// before the agent decoded that byte, it falls back to alternating
// Check-in/Check-out in time order (1st = in, 2nd = out, ...).
router.get('/logs', requireHr, async (req, res) => {
  const { from, to } = rangeParams(req);
  const params = [from, to];
  let sql = `
    SELECT l.id, l.device_user_id, l.device_user_name, l.employee_id, l.punch_time, l.verify_mode, l.in_out_mode, l.device_location,
           e.employee_id AS emp_code, e.full_name, sft.shift_start, sft.shift_end, ls.work_date
    FROM erp_attendance_logs l
    LEFT JOIN employees e ON e.id = l.employee_id
    LEFT JOIN erp_employee_shifts sft ON sft.employee_id = l.employee_id
    LEFT JOIN erp_late_sittings ls ON ls.attendance_log_id = l.id
    WHERE l.punch_time >= DATE(?) AND l.punch_time < DATE(?) + INTERVAL 1 DAY`;
  if (req.query.employeeId) { sql += ' AND l.employee_id = ?'; params.push(req.query.employeeId); }
  if (req.query.location) { sql += ' AND l.device_location = ?'; params.push(req.query.location); }
  if (req.query.q) { sql += ' AND (e.employee_id LIKE ? OR e.full_name LIKE ? OR l.device_user_id LIKE ? OR l.device_user_name LIKE ?)'; const like = `%${req.query.q}%`; params.push(like, like, like, like); }
  sql += ' ORDER BY l.device_user_id ASC, l.punch_time ASC'; // grouped per person, ascending, so the fallback alternating-type math below is correct

  const [rows] = await pool.query(sql, params);
  const seq = {}; // device_user_id|work day -> count so far, only used for rows with no real in_out_mode
  const out = rows.map((r) => {
    // workDate: the day this punch counts on (its shift's day — see workdayOf); unlinked device IDs
    // have no shift, so they keep their local calendar date.
    const day = r.work_date ? ymd(parseYMD(r.work_date))
      : r.employee_id ? punchWorkday(r.punch_time, r.in_out_mode, r.shift_start || '09:00', r.shift_end)
      : ymd(new Date(r.punch_time));
    const key = r.device_user_id + '|' + day;
    seq[key] = (seq[key] || 0) + 1;
    const type = VERIFY_STATE_LABELS[r.in_out_mode] || (seq[key] % 2 === 1 ? 'Check-in' : 'Check-out');
    return {
      id: r.id, deviceUserId: r.device_user_id, employeeId: r.employee_id,
      employeeCode: r.emp_code || r.device_user_id, employeeName: r.full_name || r.device_user_name || null,
      unmapped: !r.employee_id, location: r.device_location || null,
      time: r.punch_time, type, workDate: day,
      verifyMode: r.verify_mode, inOutMode: r.in_out_mode,
    };
  });
  out.sort((a, b) => new Date(b.time) - new Date(a.time)); // newest first
  res.json(out);
});

// GET /api/attendance/locations — distinct machine/office labels seen in
// the punch log so far (agent.js's DEVICE_NAME / DEVICE_2_NAME / ...), for
// the Location filter dropdown. Detected automatically from real punches —
// nothing to configure by hand, and a location only appears here once that
// office's machine has actually pushed at least one punch.
router.get('/locations', requireHr, async (req, res) => {
  const [rows] = await pool.query(
    `SELECT DISTINCT device_location FROM erp_attendance_logs WHERE device_location IS NOT NULL AND device_location <> '' ORDER BY device_location ASC`
  );
  res.json(rows.map((r) => r.device_location));
});

// POST /api/attendance/relink — re-match punches already sitting in
// erp_attendance_logs with employee_id IS NULL (the device punched someone
// whose employee record didn't exist in the ERP yet) against the CURRENT
// employee roster, using the exact same tolerant-of-leading-zeros rule
// POST /ingest uses. Needed because a new employee added today doesn't
// retroactively claim the punches their thumb already made on the machine
// months ago — those rows were written as "unmapped" at ingest time and stay
// that way forever unless something goes back and re-checks them, which is
// what this does. Safe to run any time, for any number of employees, as
// often as needed — it only ever touches rows that are still unmapped, so
// a punch already linked to someone is never re-assigned to someone else.
router.post('/relink', requireHr, async (req, res) => {
  const [result] = await pool.query(
    `UPDATE erp_attendance_logs l
     JOIN employees e
       ON e.employee_id = l.device_user_id
       OR (e.employee_id REGEXP '^[0-9]+$' AND l.device_user_id REGEXP '^[0-9]+$'
           AND CAST(e.employee_id AS UNSIGNED) = CAST(l.device_user_id AS UNSIGNED))
     SET l.employee_id = e.id
     WHERE l.employee_id IS NULL`
  );
  await audit(req.erpUser.employeeId, 'attendance-relink', `${result.affectedRows} punch(es) matched to an employee.`);
  res.json({ ok: true, relinked: result.affectedRows });
});

// Attendance-machine outages / Work From Home periods — see erp_attendance_outages in migrate.js.
// GET  /api/attendance/outages
// POST /api/attendance/outages { from, to, location ('*' = all offices) | employees ('003, 43, …'), reason }
// DELETE /api/attendance/outages/:id
router.get('/outages', requireHr, async (req, res) => {
  const [rows] = await pool.query(
    `SELECT id, location, employee_codes AS employeeCodes, DATE_FORMAT(date_from, '%Y-%m-%d') AS dateFrom, DATE_FORMAT(date_to, '%Y-%m-%d') AS dateTo,
            reason, created_by AS createdBy, created_at AS createdAt
     FROM erp_attendance_outages ORDER BY date_from DESC, id DESC`
  );
  res.json(rows);
});
router.post('/outages', requireHr, async (req, res) => {
  const b = req.body || {};
  const from = toYmd(b.from), to = toYmd(b.to);
  const location = String(b.location || '').trim().slice(0, 100);
  const reason = String(b.reason || '').trim().slice(0, 255) || 'Attendance machine out of order';
  if (!from || !to) return res.status(400).json({ error: 'From and To must be dates (YYYY-MM-DD).' });
  if (to < from) return res.status(400).json({ error: '"To" must not be before "From".' });
  if (daysBetween(from, to) > 92) return res.status(400).json({ error: 'One period can cover at most 93 days.' });
  // chosen employees instead of an office: their IDs, matched like the machine does (leading zeros ignored)
  const asked = [...new Set((Array.isArray(b.employees) ? b.employees : String(b.employees || '').split(/[\s,;]+/))
    .map((c) => String(c).trim()).filter(Boolean))];
  let codes = null, unknown = [];
  if (asked.length) {
    const [emps] = await pool.query('SELECT employee_id FROM employees');
    const byBare = new Map(emps.map((e) => [bareEmpCode(e.employee_id), e.employee_id]));
    codes = asked.map((c) => byBare.get(bareEmpCode(c))).filter(Boolean);
    unknown = asked.filter((c) => !byBare.has(bareEmpCode(c)));
    if (!codes.length) return res.status(400).json({ error: `None of these IDs is an employee in the ERP: ${unknown.join(', ')}.` });
  } else if (!location) return res.status(400).json({ error: 'Choose a location or enter employee IDs.' });
  const [r] = await pool.query(
    'INSERT INTO erp_attendance_outages (location, employee_codes, date_from, date_to, reason, created_by) VALUES (?,?,?,?,?,?)',
    [codes ? '' : location, codes ? codes.join(',') : null, from, to, reason, req.erpUser.employeeId]
  );
  await audit(req.erpUser.employeeId, 'attendance-outage-added', `#${r.insertId} ${codes ? 'employees ' + codes.join(',') : location} ${from}..${to}: ${reason}`);
  res.status(201).json({ ok: true, id: r.insertId, employees: codes ? codes.length : 0, unknown });
});
router.delete('/outages/:id', requireHr, async (req, res) => {
  const [rows] = await pool.query('SELECT location, date_from, date_to FROM erp_attendance_outages WHERE id = ?', [+req.params.id]);
  if (!rows.length) return res.status(404).json({ error: 'Not found.' });
  await pool.query('DELETE FROM erp_attendance_outages WHERE id = ?', [+req.params.id]);
  await audit(req.erpUser.employeeId, 'attendance-outage-deleted', `#${req.params.id} ${rows[0].location || 'employees'} ${ymd(parseYMD(rows[0].date_from))}..${ymd(parseYMD(rows[0].date_to))}`);
  res.json({ ok: true });
});

// The actual computation behind GET /summary below — pulled out so
// routes/payroll.js can reuse the exact same day-by-day classification
// (Sunday/Saturday-quota/Holiday/Leave/Present/Absent, late-vs-shift) for
// payroll instead of re-deriving it and risking the two silently drifting
// apart. `filter.q` free-texts on ID/name; `filter.employeeIds` restricts to
// specific internal ids (payroll's "employee-wise" mode); passing neither
// returns the whole roster (payroll's "department-wise" mode filters by
// department in JS afterward, since it's a small in-memory list either way).
// Precedence for each day's dayType (highest wins):
//   1. Company holiday (erp_holidays — Gazetted/Islamic/CompanyOff)
//   2. Sunday -> WeeklyOff
//   3. Approved leave -> Leave (paid, no deduction)
//   4. Leave Without Pay -> LeaveWithoutPay (deducted)
//   5. Actual attendance exists -> Present (showing up always counts,
//      even on an otherwise-off day)
//   6. Saturday, and within this employee's month's free-Saturday quota
//      (Permanent = 2 mandatory/month, everyone else = 0 free) -> WeeklyOff
//   7. otherwise -> Absent, or Present (Work From Home) inside the employee's
//      "Absent days count as Work From Home" dates
// check-in/check-out use the REAL status the K70 reports (in_out_mode)
// whenever any punch that day has one; "late" is computed against the
// employee's own shift start (see PUT /shift/:employeeId), and
// lateSitting (beyond shift_end, when set) rides along too — payroll needs
// the day-by-day flag, not just a monthly total, for its "3 lates = 1
// absent, offset by a late sitting" rule.
async function computeAttendanceRows(from, to, filter = {}) {
  const rangeFrom = parseYMD(from), rangeTo = parseYMD(to);
  // The whole calendar months the range touches. The company's payroll cycle
  // (25th to 25th) always straddles two months, and leave, the Saturday quota
  // and field jobs are all decided month by month — so the data behind them is
  // read for the full months, while rows are still produced only for [from,to].
  const monthStart = new Date(rangeFrom.getFullYear(), rangeFrom.getMonth(), 1);
  const monthEnd = new Date(rangeTo.getFullYear(), rangeTo.getMonth() + 1, 0);

  let empSql = `
    SELECT e.id, e.employee_id AS emp_code, e.full_name, e.department, e.location,
           p.employment_type, p.absent_wfh_from, p.absent_wfh_to, p.join_date, p.job_end_date, p.rejoin_date,
           COALESCE(sft.shift_start, '09:00:00') AS shift_start, sft.shift_end, COALESCE(sft.grace_minutes, 15) AS grace_minutes
    FROM employees e
    LEFT JOIN erp_employee_profile p ON p.employee_id = e.id
    LEFT JOIN erp_employee_shifts sft ON sft.employee_id = e.id
    WHERE 1=1`;
  const empParams = [];
  if (filter.q) {
    empSql += ' AND (e.employee_id LIKE ? OR e.full_name LIKE ?)';
    const like = `%${filter.q}%`;
    empParams.push(like, like);
  }
  if (filter.employeeIds && filter.employeeIds.length) {
    empSql += ` AND e.id IN (${filter.employeeIds.map(() => '?').join(',')})`;
    empParams.push(...filter.employeeIds);
  } else {
    // "every employee" (the whole-roster case — Live Attendance's Daily
    // Summary, the full Attendance Report, Payroll's department-wise run)
    // means every ACTIVE employee; someone marked Inactive shouldn't keep
    // showing up here forever. An explicit employeeIds pick above (Payroll's
    // employee-wise mode, an employee's own Attendance tab) is a deliberate
    // choice of exactly who to look at, so it's left alone regardless of
    // status — HR can still pull history for someone who went inactive
    // mid-period.
    empSql += " AND e.status = 'Active'";
  }
  const [employees] = await pool.query(empSql, empParams);

  const [punchRows] = await pool.query(
    // Remote Work Attendance entries (source 'late-sitting') carry their
    // Offsite / WFH label in erp_late_sittings — joined in so the report can
    // show it next to the time.
    // One calendar day either side: a work day can start the evening before (shift just after
    // midnight) or end the morning after (late sitting / night shift) — see workdayOf().
    `SELECT l.employee_id, l.punch_time, l.in_out_mode, l.source, l.device_location, ls.work_mode, ls.work_date
     FROM erp_attendance_logs l LEFT JOIN erp_late_sittings ls ON ls.attendance_log_id = l.id
     WHERE l.employee_id IS NOT NULL AND l.punch_time >= DATE(?) AND l.punch_time < DATE(?) + INTERVAL 1 DAY${filter.employeeIds && filter.employeeIds.length ? ` AND l.employee_id IN (${filter.employeeIds.map(() => '?').join(',')})` : ''}`,
    [ymd(new Date(monthStart.getFullYear(), monthStart.getMonth(), monthStart.getDate() - 1)),
     ymd(new Date(monthEnd.getFullYear(), monthEnd.getMonth(), monthEnd.getDate() + 1)),
     ...(filter.employeeIds && filter.employeeIds.length ? filter.employeeIds : [])]
  );
  const shiftByEmp = new Map(employees.map((e) => [e.id, e]));
  const punchesByEmpDay = new Map(); // "empId|work day" -> [{time, mode, source, location}]
  for (const r of punchRows) {
    const emp = shiftByEmp.get(r.employee_id);
    if (!emp) continue; // not one of the employees asked for
    // A Remote Work Attendance entry names its own day (erp_late_sittings.work_date) — that wins;
    // a device punch goes to the work day of the shift it fell in.
    const day = r.work_date ? ymd(parseYMD(r.work_date)) : punchWorkday(r.punch_time, r.in_out_mode, emp.shift_start, emp.shift_end);
    const key = r.employee_id + '|' + day;
    if (!punchesByEmpDay.has(key)) punchesByEmpDay.set(key, []);
    punchesByEmpDay.get(key).push({ time: r.punch_time, mode: r.in_out_mode, source: r.source, location: r.device_location, workMode: r.work_mode || null });
  }
  // Earliest first, always. The query has no ORDER BY, so rows otherwise come
  // back in insertion order — and a punch added later (a backfill, a device
  // that synced late, a record entered by hand) would then be taken as the
  // day's "first" punch, wrongly deciding Late / check-in / check-out.
  for (const list of punchesByEmpDay.values()) list.sort((a, b) => new Date(a.time) - new Date(b.time));
  // Real device punches still win over any older manual/imported rows for
  // the same day (manual entry/bulk import are retired going forward, but
  // historical rows tagged that way may still exist).
  for (const [key, list] of punchesByEmpDay) {
    const real = list.filter((p) => p.source !== 'import' && p.source !== 'manual');
    if (real.length) punchesByEmpDay.set(key, real);
  }

  const [holidayRows] = await pool.query(
    'SELECT holiday_date, type, name FROM erp_holidays WHERE holiday_date BETWEEN ? AND ?',
    [from, to]
  );
  const holidayByDate = new Map(); // 'YYYY-MM-DD' -> {type, name}
  for (const h of holidayRows) holidayByDate.set(ymd(parseYMD(h.holiday_date)), { type: h.type, name: h.name });

  // Leave overlay (Approved + Leave Without Pay) — fetched for every whole
  // calendar month the range touches, not just [from,to], because the
  // Saturday quota below needs full-month leave data to know which
  // Saturdays are already excused before it hands out the free ones.
  const [leaveRows] = await pool.query(
    `SELECT employee_id, from_date, to_date, leave_type, leave_request_type, doc_no, status FROM erp_leave_requests
     WHERE status IN ('Approved','Leave Without Pay') AND from_date <= ? AND to_date >= ?`,
    [ymd(monthEnd), ymd(monthStart)]
  );
  const leaveByEmpDate = new Map(); // "empId|YYYY-MM-DD" -> {leaveType, leaveRequestType, docNo, status}
  for (const lr of leaveRows) {
    const leaveFrom = parseYMD(lr.from_date), leaveTo = parseYMD(lr.to_date);
    const start = leaveFrom > monthStart ? leaveFrom : monthStart;
    const end = leaveTo < monthEnd ? leaveTo : monthEnd;
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      leaveByEmpDate.set(lr.employee_id + '|' + ymd(d), { leaveType: lr.leave_type, leaveRequestType: lr.leave_request_type, leaveDocNo: lr.doc_no, status: lr.status });
    }
  }

  // Field jobs — who was out on a JLR job on which day (start..end, open-ended
  // jobs through today, Add / Replace / Remove changes and Pauses applied). All the
  // rules live in ../fieldJobs.js. Names are matched against the FULL employee
  // roster (not just this call's filtered list) so a name shared by two
  // employees is recognised as ambiguous even when only one of them is asked for.
  const [allEmployeeNames] = await pool.query('SELECT id, full_name FROM employees');
  const { byEmpDate: fieldJobByEmpDate, pausedByEmpDate: fieldPausedByEmpDate } = await loadFieldPresence(pool, { from: ymd(monthStart), to: ymd(monthEnd), employees: allEmployeeNames });

  // Attendance-machine outage periods touching the range (see migrate.js).
  const [outages] = await pool.query(
    `SELECT location, employee_codes, DATE_FORMAT(date_from, '%Y-%m-%d') AS f, DATE_FORMAT(date_to, '%Y-%m-%d') AS t, reason
     FROM erp_attendance_outages WHERE date_from <= ? AND date_to >= ?`,
    [ymd(rangeTo), ymd(rangeFrom)]
  );
  for (const o of outages) o.codes = o.employee_codes ? new Set(o.employee_codes.split(',').map(bareEmpCode)) : null;

  // Saturday weekly-off quota, per employee per month: a Saturday the
  // employee actually attended, that a leave already covers, or that a
  // field job already covers, is settled on its own and never consumes/needs
  // the quota. Of the remaining "bare" Saturdays, up to the free count
  // become WeeklyOff; any beyond it are Absent.
  // Done for EACH calendar month the range touches: a 26-Aug..25-Sep payroll
  // cycle has August Saturdays AND September Saturdays, and each month gets
  // its own quota — earlier this only looked at the first month, so every
  // Saturday of the second month came out Absent for a Permanent employee.
  const satOffByEmpDate = new Set(); // "empId|YYYY-MM-DD"
  for (let m = new Date(monthStart); m <= monthEnd; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) {
    const monthSaturdays = saturdaysInMonth(m.getFullYear(), m.getMonth() + 1);
    for (const emp of employees) {
      const freeCount = emp.employment_type === 'Permanent' ? Math.max(monthSaturdays.length - 2, 0) : 0;
      if (!freeCount) continue;
      const bare = monthSaturdays.filter((sat) => {
        const key = emp.id + '|' + sat;
        return !punchesByEmpDay.has(key) && !leaveByEmpDate.has(key) && !fieldJobByEmpDate.has(key);
      });
      bare.slice(0, freeCount).forEach((sat) => satOffByEmpDate.add(emp.id + '|' + sat));
    }
  }

  // "Absent days count as Work From Home" (employee form, Basic tab): only inside
  // its From / To dates, up to today, on days the person was actually employed.
  const todayStr = ymd(new Date());
  const dateStr = (v) => (v ? ymd(parseYMD(v)) : null);
  // Was the person employed on `day` (join / job-end / rejoin dates)?
  const employedOn = (emp, day) => {
    const joined = dateStr(emp.join_date), left = dateStr(emp.job_end_date), back = dateStr(emp.rejoin_date);
    if (joined && day < joined) return false;
    return !(left && day > left && !(back && day >= back));
  };
  const absentIsWfh = (emp, day) => {
    const wfhFrom = dateStr(emp.absent_wfh_from), wfhTo = dateStr(emp.absent_wfh_to);
    if (!wfhFrom || !wfhTo || day < wfhFrom || day > wfhTo || day > todayStr) return false;
    return employedOn(emp, day);
  };
  // The office's attendance machine was out of order that day (and the day
  // is not in the future, and the person was employed then) -> the outage.
  const outageOn = (emp, day) => {
    if (!outages.length || day > todayStr || !employedOn(emp, day)) return null;
    const loc = String(emp.location || '').trim().toLowerCase();
    return outages.find((o) => day >= o.f && day <= o.t && (o.codes ? o.codes.has(bareEmpCode(emp.emp_code))
      : o.location === '*' || o.location.trim().toLowerCase() === loc)) || null;
  };

  const out = [];
  for (const emp of employees) {
    const weekdayShiftStart = String(emp.shift_start).slice(0, 5); // 'HH:MM:SS' -> 'HH:MM'
    for (let d = new Date(rangeFrom); d <= rangeTo; d.setDate(d.getDate() + 1)) {
      const day = ymd(d);
      const dow = d.getDay();
      const key = emp.id + '|' + day;
      const punches = punchesByEmpDay.get(key) || [];
      const holiday = holidayByDate.get(day);
      const leave = leaveByEmpDate.get(key);
      // Permanent employees' Saturday shift starts later than their weekday
      // shift; every other employment type works Saturday on their normal start.
      // (The later of the two: the 11:00 Saturday start is for morning shifts; someone whose own shift
      // already starts later — 14:00, a 20:00 night shift — keeps their own start instead of being
      // judged against 11:00.)
      const shiftStart = (dow === 6 && emp.employment_type === 'Permanent' && hhmmToMin(weekdayShiftStart) < hhmmToMin(SATURDAY_SHIFT_START_PERMANENT))
        ? SATURDAY_SHIFT_START_PERMANENT : weekdayShiftStart;

      let checkInMode = null, checkOutMode = null;
      let checkIn = null, checkOut = null, late = false, lateMinutes = 0, lateSitting = false, lateSittingMinutes = 0;
      if (punches.length) {
        const hasKnownStatus = punches.some((p) => p.mode !== null && p.mode !== undefined);
        if (hasKnownStatus) {
          // A Remote Work Attendance "In" (routes/lateSitting.js) is written
          // as OT-in (4) with source 'late-sitting' — it's the day's check-in.
          // A real device OT-in stays a mid-day event and isn't counted.
          const ins = punches.filter((p) => p.mode === 0 || (p.mode === 4 && p.source === 'late-sitting'));
          // Check-out (1) and OT-out (5) are the same event as far as the
          // day's recorded "out" time is concerned — whichever one the K70
          // reports, and whichever of them is latest, is THE check-out time
          // used everywhere (Employees, Live Attendance, Attendance Report,
          // Payroll all read it off this one field).
          const outs = punches.filter((p) => p.mode === 1 || p.mode === 5);
          checkIn = ins.length ? ins[0].time : null;
          checkOut = outs.length ? outs[outs.length - 1].time : null;
          checkInMode = ins.length ? ins[0].workMode : null;
          checkOutMode = outs.length ? outs[outs.length - 1].workMode : null;
        } else {
          checkIn = punches[0].time;
          checkOut = punches.length > 1 ? punches[punches.length - 1].time : null;
        }
        if (checkIn) {
          // Measured from the shift start ON THIS WORK DAY — not on the check-in's calendar date,
          // which for a night shift checked into after midnight would be the next day.
          const [sh, sm] = shiftStart.split(':').map(Number);
          const cutoff = parseYMD(day);
          cutoff.setHours(sh, sm + emp.grace_minutes, 0, 0);
          late = checkIn > cutoff;
          if (late) lateMinutes = Math.round((checkIn - cutoff) / 60000);
        } else if (checkOut) {
          // Check-out recorded but no check-in at all that day — arrival
          // time can't be verified, so it always counts as late (payroll's
          // "3 lates = 1 absent" rule). A late sitting cancels it like any other.
          late = true;
        }
        // Saturday now uses the exact same lateness rule as any other day —
        // Permanent employees against their later (11:00) Saturday start,
        // everyone else against their normal shift_start (9:00 unless set
        // otherwise), both with the usual grace period. This used to be
        // force-cleared to "never late" for every Saturday; a Saturday with
        // zero punches was never affected either way (late only gets
        // computed above when punches.length is truthy).
        // Late sitting: a QUALIFYING THRESHOLD (only computable when a
        // shift_end is actually configured — see PUT /shift/:employeeId).
        // Staying less than LATE_SITTING_MIN_MINUTES past shift_end earns
        // nothing; staying that long or more earns exactly ONE late sitting
        // for the day — not minutes, a flat count. Payroll uses the day's
        // total late-sitting COUNT to cancel out late ARRIVALS one-for-one
        // (an employee who leaves late having also arrived late isn't
        // double-penalized if a late sitting covers it) — no longer a
        // minutes-for-minutes offset.
        if (checkOut && emp.shift_end) {
          // The shift's end on THIS work day: the next calendar day when the shift crosses midnight
          // (20:00-03:00 ends at 03:00 tomorrow), so a 03:10 check-out is 10 minutes, not -17 hours.
          const [eh, em2] = String(emp.shift_end).slice(0, 5).split(':').map(Number);
          const shiftEndAt = parseYMD(day);
          shiftEndAt.setHours(eh, em2, 0, 0);
          if (hhmmToMin(emp.shift_end) <= hhmmToMin(weekdayShiftStart)) shiftEndAt.setDate(shiftEndAt.getDate() + 1);
          const mins = Math.round((checkOut - shiftEndAt) / 60000);
          if (mins >= LATE_SITTING_MIN_MINUTES) { lateSitting = true; lateSittingMinutes = mins; }
        }
      }

      // A day whose punches were all backfilled with source 'manual-wfh'
      // (see the one-off CIS-migration backfill) still counts as a normal
      // Present day everywhere (payroll, quotas, etc.) — this only adds a
      // label so the Attendance Report can say so, same idea as Field's own
      // "Present (Field)" label just below.
      let workMode = (punches.length && punches.every((p) => p.source === 'manual-wfh')) ? 'Work From Home' : null;

      const fieldJob = fieldJobByEmpDate.get(key);
      // On a field job that day and no approved leave / leave-without-pay
      // covering it -> it counts as attendance, and Field ALWAYS takes
      // priority over a normal machine punch that same day — an employee out
      // on a job who also happens to punch in/out (or gets punched by
      // mistake) is still "Field", not "Present"; that punch's time (and any
      // lateness on it) plays no part in the day's classification. This also
      // covers a Sunday/Saturday/holiday in the middle of the job (those are
      // worked days out in the field, not days off). A leave on the day wins
      // over the field job, and a Sunday/holiday with a leave keeps its usual
      // day-off treatment so the leave isn't consumed by it.
      const fieldWins = !!fieldJob && !leave;
      let dayType, outage = null;
      if (fieldWins) dayType = 'Field';
      else if (holiday) dayType = holiday.type === 'CompanyOff' ? 'CompanyOff' : 'Holiday';
      else if (dow === 0) dayType = 'WeeklyOff';
      else if (leave && leave.status === 'Approved') dayType = 'Leave';
      else if (leave && leave.status === 'Leave Without Pay') dayType = 'LeaveWithoutPay';
      else if (punches.length) dayType = 'Present';
      else if (dow === 6 && satOffByEmpDate.has(key)) dayType = 'WeeklyOff';
      else if (absentIsWfh(emp, day)) { dayType = 'Present'; workMode = 'Work From Home'; }
      else if ((outage = outageOn(emp, day))) { dayType = 'Present'; workMode = 'Work From Home'; }
      else dayType = 'Absent';

      // Location is detected from the machine the day's punches actually came
      // from (agent.js's DEVICE_NAME) — falls back to the employee's own HR
      // record only on days with no punch at all (e.g. absent/leave), so
      // those days still land under the employee's usual office.
      const punchLoc = (punches.find((p) => p.location) || {}).location;

      out.push({
        date: day, employeeId: emp.id, employeeCode: emp.emp_code, name: emp.full_name,
        fieldJobRef: dayType === 'Field' ? [fieldJob.client, fieldJob.workOrder ? ('WO ' + fieldJob.workOrder) : ''].filter(Boolean).join(' — ') : null,
        fieldJobId: dayType === 'Field' ? fieldJob.jobId : null,
        fieldJobOpen: dayType === 'Field' ? fieldJob.open : false,
        // The JLR job this person was on had been paused that day (Pause /
        // Resume in the JLR), so it is not Field; the report says so.
        fieldPausedRef: dayType !== 'Field' && fieldPausedByEmpDate.has(key)
          ? (() => { const j = fieldPausedByEmpDate.get(key); return [j.client, j.workOrder ? ('WO ' + j.workOrder) : ''].filter(Boolean).join(' — ') || ('JLR #' + j.jobId); })()
          : null,
        // A day worked in the field that would otherwise have been a day off
        // (a Sunday, or any holiday) earns one Field Break — see computeFieldBreaks.
        fieldBreakEarned: dayType === 'Field' && (dow === 0 || !!holiday),
        unmapped: false, department: emp.department, location: punchLoc || emp.location,
        checkIn, checkOut, punches: punches.length,
        shiftStart, graceMinutes: emp.grace_minutes, late, lateMinutes, lateSitting, lateSittingMinutes,
        dayType, workMode, checkInMode, checkOutMode, holidayName: holiday ? holiday.name : null,
        // why a no-punch day counts as Work From Home: the machine-outage reason
        outageReason: outage ? outage.reason : null,
        onLeave: dayType === 'Leave' || dayType === 'LeaveWithoutPay',
        // dayOfWeek (0=Sunday..6=Saturday) so a WeeklyOff day can be shown/
        // counted as "Gazetted Holiday (Sunday)" vs a rotational Saturday
        // off — both are the same dayType internally (paid, no deduction),
        // this is only about which label/column a Sunday gets.
        dayOfWeek: dow,
        leaveType: leave ? leave.leaveType : null, leaveRequestType: leave ? leave.leaveRequestType : null, leaveDocNo: leave ? leave.leaveDocNo : null,
      });
    }
  }

  // Unmapped device punches (no matching employee account) still surface as
  // their own rows, same as before — a device ID nobody's linked to yet
  // must never just silently vanish from the report. Skipped when payroll
  // is asking for a specific employee list — an unmapped punch belongs to
  // no employee, so it's just noise for a payroll run.
  const unmappedRows = filter.employeeIds ? [] : (await pool.query(
    `SELECT DATE_FORMAT(punch_time, '%Y-%m-%d') AS day, device_user_id, device_user_name, punch_time, in_out_mode, device_location
     FROM erp_attendance_logs WHERE employee_id IS NULL AND punch_time >= DATE(?) AND punch_time < DATE(?) + INTERVAL 1 DAY
     ORDER BY device_user_id ASC, punch_time ASC`,
    [from, to]
  ))[0];
  const unmappedGroups = new Map();
  for (const r of unmappedRows) {
    const key = r.day + '|' + r.device_user_id;
    if (!unmappedGroups.has(key)) unmappedGroups.set(key, { meta: r, punches: [] });
    unmappedGroups.get(key).punches.push({ time: r.punch_time, mode: r.in_out_mode, location: r.device_location });
  }
  for (const { meta: r, punches } of unmappedGroups.values()) {
    const hasKnownStatus = punches.some((p) => p.mode !== null && p.mode !== undefined);
    let checkIn, checkOut;
    if (hasKnownStatus) {
      const ins = punches.filter((p) => p.mode === 0), outs = punches.filter((p) => p.mode === 1 || p.mode === 5);
      checkIn = ins.length ? ins[0].time : null; checkOut = outs.length ? outs[outs.length - 1].time : null;
    } else {
      checkIn = punches[0].time; checkOut = punches.length > 1 ? punches[punches.length - 1].time : null;
    }
    out.push({
      date: r.day, employeeId: null, employeeCode: r.device_user_id, name: r.device_user_name || null,
      unmapped: true, department: null, location: (punches.find((p) => p.location) || {}).location || null,
      checkIn, checkOut, punches: punches.length,
      shiftStart: null, graceMinutes: null, late: false, lateMinutes: 0, lateSitting: false, lateSittingMinutes: 0,
      dayType: 'Present', holidayName: null, onLeave: false, dayOfWeek: parseYMD(r.day).getDay(), leaveType: null, leaveRequestType: null, leaveDocNo: null,
    });
  }

  out.sort((a, b) => (b.date + (b.checkIn || '')).localeCompare(a.date + (a.checkIn || '')));
  return out;
}

// GET /api/attendance/summary?from=&to=&q= — thin wrapper around
// computeAttendanceRows() above; see it for the full day-by-day logic.
router.get('/summary', requireHr, async (req, res) => {
  const { from, to } = rangeParams(req);
  res.json(await computeAttendanceRows(from, to, { q: req.query.q }));
});

// PUT /api/attendance/shift/:employeeId  { shiftStart:'09:00', graceMinutes:15 }
// Sets when this employee's shift starts, for the Late calculation above.
// Editable from the Employees (HR) form — see public/index.html.
router.put('/shift/:employeeId', requireHr, async (req, res) => {
  const id = +req.params.employeeId;
  if (!/^\d{1,2}:\d{2}$/.test(req.body.shiftStart || '')) return res.status(400).json({ error: 'shiftStart must be HH:MM.' });
  if (req.body.shiftEnd !== undefined && req.body.shiftEnd !== '' && !/^\d{1,2}:\d{2}$/.test(req.body.shiftEnd)) return res.status(400).json({ error: 'shiftEnd must be HH:MM.' });
  const shiftStart = req.body.shiftStart + ':00';
  const shiftEnd = req.body.shiftEnd ? req.body.shiftEnd + ':00' : null;
  const grace = Number.isFinite(+req.body.graceMinutes) ? Math.max(0, +req.body.graceMinutes) : 15;
  await pool.query(
    `INSERT INTO erp_employee_shifts (employee_id, shift_start, shift_end, grace_minutes) VALUES (?,?,?,?)
     ON DUPLICATE KEY UPDATE shift_start = VALUES(shift_start), shift_end = VALUES(shift_end), grace_minutes = VALUES(grace_minutes)`,
    [id, shiftStart, shiftEnd, grace]
  );
  await audit(req.erpUser.employeeId, 'attendance-shift-set', `${id} -> ${req.body.shiftStart}-${req.body.shiftEnd || '?'} (+${grace}m grace)`);
  res.json({ ok: true });
});

// PUT /api/attendance/shift-bulk
//   { employeeIds:[12,15,…], shiftStart:'09:00', shiftEnd:'18:00' (optional), departments:['Operations'] (for the log) }
// The Employees screen's "Bulk Shift Time": one shift for every employee of the chosen department(s),
// in one go. The screen sends exactly the employees its preview listed. Each employee keeps their own
// grace minutes (a new row gets the default 15); an empty shiftEnd leaves each end time as it was.
const validHHMM = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '')); return !!m && +m[1] < 24 && +m[2] < 60; };
router.put('/shift-bulk', requireHr, async (req, res) => {
  const ids = [...new Set((Array.isArray(req.body.employeeIds) ? req.body.employeeIds : []).map(Number))]
    .filter((n) => Number.isInteger(n) && n > 0);
  if (!ids.length) return res.status(400).json({ error: 'Pick at least one employee.' });
  if (ids.length > 5000) return res.status(400).json({ error: 'Too many employees in one go.' });
  if (!validHHMM(req.body.shiftStart)) return res.status(400).json({ error: 'Shift Start must be a time (HH:MM).' });
  const hasEnd = req.body.shiftEnd !== undefined && req.body.shiftEnd !== null && req.body.shiftEnd !== '';
  if (hasEnd && !validHHMM(req.body.shiftEnd)) return res.status(400).json({ error: 'Shift End must be a time (HH:MM).' });
  const shiftStart = req.body.shiftStart + ':00';
  const shiftEnd = hasEnd ? req.body.shiftEnd + ':00' : null;

  const [found] = await pool.query('SELECT id FROM employees WHERE id IN (?)', [ids]);
  if (found.length !== ids.length) return res.status(400).json({ error: 'Some of these employees no longer exist — reload the Employees list and try again.' });

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    if (hasEnd) {
      await conn.query(
        `INSERT INTO erp_employee_shifts (employee_id, shift_start, shift_end) VALUES ?
         ON DUPLICATE KEY UPDATE shift_start = VALUES(shift_start), shift_end = VALUES(shift_end)`,
        [ids.map((id) => [id, shiftStart, shiftEnd])]
      );
    } else {
      await conn.query(
        `INSERT INTO erp_employee_shifts (employee_id, shift_start) VALUES ?
         ON DUPLICATE KEY UPDATE shift_start = VALUES(shift_start)`,
        [ids.map((id) => [id, shiftStart])]
      );
    }
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
  const depts = (Array.isArray(req.body.departments) ? req.body.departments : []).map(String).join(', ');
  await audit(req.erpUser.employeeId, 'attendance-shift-bulk',
    `${ids.length} employees -> ${req.body.shiftStart}-${hasEnd ? req.body.shiftEnd : '(end unchanged)'}${depts ? ' [' + depts + ']' : ''}`.slice(0, 250));
  res.json({ ok: true, updated: ids.length });
});

// Manual single-entry attendance and bulk sheet import have been retired —
// they were papering over gaps (Sundays, holidays, machine mismatches) that
// the erp_holidays calendar + Saturday-quota logic in GET /summary above now
// handles automatically and consistently. Attendance now comes ONLY from the
// real device (POST /ingest). See routes/holidays.js for the replacement.

/* ---------------- Field Breaks ----------------
   A day worked on a field job that would otherwise have been a day off — a
   Sunday, or any holiday (Gazetted / Islamic / Company Off) — earns 1 Field
   Break. Breaks are counted per July–June financial year and start again
   from zero every July 1; a Field Break leave (an approved leave request of
   that type) uses one up. "Earned" is taken straight from
   computeAttendanceRows' own day classification (fieldBreakEarned), so the
   Leave page can never disagree with the Attendance Report about which days
   were field days. */
async function computeFieldBreaks(employeeId, anchorYmd) {
  const today = localYmd(new Date());
  const fy = financialYearRange(anchorYmd || today);
  const accrueTo = fy.end < today ? fy.end : today; // nothing is earned for days that haven't happened yet
  const rows = accrueTo >= fy.start
    ? await computeAttendanceRows(fy.start, accrueTo, { employeeIds: [employeeId] })
    : [];
  const earnedDays = rows
    .filter((r) => r.employeeId === employeeId && r.fieldBreakEarned)
    .map((r) => ({ date: r.date, reason: r.holidayName ? 'Holiday — ' + r.holidayName : 'Sunday', job: r.fieldJobRef || null }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const [leaves] = await pool.query(
    `SELECT from_date, to_date, leave_request_type FROM erp_leave_requests
     WHERE employee_id = ? AND leave_type = 'Field Break' AND status = 'Approved' AND from_date <= ? AND to_date >= ?`,
    [employeeId, fy.end, fy.start]
  );
  let availed = 0;
  for (const l of leaves) {
    const a = toYmd(l.from_date) > fy.start ? toYmd(l.from_date) : fy.start;
    const b = toYmd(l.to_date) < fy.end ? toYmd(l.to_date) : fy.end;
    if (b < a) continue;
    availed += (daysBetween(a, b) + 1) * (l.leave_request_type === 'Half Day' ? 0.5 : 1);
  }
  const earned = earnedDays.length;
  return {
    employeeId, fy: fy.label, from: fy.start, to: fy.end, accruedTo: accrueTo < fy.start ? null : accrueTo,
    earned, availed, remaining: Math.max(0, earned - availed),
    overdrawn: Math.max(0, availed - earned), // only if field days were later removed/corrected in the JLR after a break was already approved
    earnedDays,
  };
}

// GET /api/attendance/field-breaks/:employeeId[?date=YYYY-MM-DD] — the
// employee's Field Break balance for the July–June year containing `date`
// (default: today). Themselves, or HR.
router.get('/field-breaks/:employeeId', async (req, res) => {
  const employeeId = +req.params.employeeId;
  if (!Number.isFinite(employeeId)) return res.status(400).json({ error: 'Invalid employee id.' });
  if (employeeId !== req.erpUser.id && !canAccess(req.erpUser.role, 'Human Resources')) return res.status(403).json({ error: 'You cannot view this.' });
  const date = req.query.date ? toYmd(req.query.date) : null;
  if (req.query.date && !date) return res.status(400).json({ error: 'date must be YYYY-MM-DD.' });
  res.json(await computeFieldBreaks(employeeId, date));
});

// GET /api/attendance/field-days/:employeeId[?from=&to=] — how many days
// JLR had this employee out on a field job (same dayType==='Field' count
// Payroll's Field Allowance is calculated from). Defaults to the current
// calendar month so the Employees/Compensation tab's running total always
// shows something without the caller having to pick a range. Themselves,
// or HR.
router.get('/field-days/:employeeId', async (req, res) => {
  const employeeId = +req.params.employeeId;
  if (!Number.isFinite(employeeId)) return res.status(400).json({ error: 'Invalid employee id.' });
  if (employeeId !== req.erpUser.id && !canAccess(req.erpUser.role, 'Human Resources')) return res.status(403).json({ error: 'You cannot view this.' });
  const now = new Date();
  const defaultFrom = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const defaultTo = localYmd(now);
  const from = req.query.from ? toYmd(req.query.from) : defaultFrom;
  const to = req.query.to ? toYmd(req.query.to) : defaultTo;
  if ((req.query.from && !from) || (req.query.to && !to)) return res.status(400).json({ error: 'from/to must be YYYY-MM-DD.' });
  const rows = await computeAttendanceRows(from, to, { employeeIds: [employeeId] });
  const days = rows.filter((r) => r.dayType === 'Field').length;
  res.json({ days, from, to });
});

module.exports = router;
module.exports.computeAttendanceRows = computeAttendanceRows;
module.exports.computeFieldBreaks = computeFieldBreaks;
module.exports.workdayOffsetMin = workdayOffsetMin;
module.exports.workdayOf = workdayOf;
module.exports.punchWorkday = punchWorkday;
