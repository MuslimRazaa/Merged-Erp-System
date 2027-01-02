/* ============================================================
   Attendance sheet (Attendance Report > "Apply Attendance Sheet").

   HR's monthly sheet: one row per employee (ID, Name), one column per day
   ("26,27,…,25") holding P / F / A or a leave code. It is compared with the
   ERP's own day-by-day attendance (computeAttendanceRows), and ONLY days the
   ERP has as Absent are filled in:
     AL CL ML FB -> an Approved leave (paid)
     L           -> half day: an Approved Half Day Casual Leave
     LWP         -> Leave Without Pay (deducted)
     WFH         -> Present (Work From Home): the shift's own start and end,
                    saved as source 'manual-wfh'
   A day that is Work From Home only because the office's attendance machine
   was out of order (Live Attendance > Machine outages, no punch) counts as
   Absent here, so a leave in the sheet still becomes a leave on that day.
   A day the ERP already has as present, on leave or off is never changed, and
   neither is a Saturday: it keeps whatever status it has (payroll does not
   deduct an absent Saturday, see routes/payroll.js).
   Days the sheet has as present (P / F) but the ERP has as Absent / unpaid are
   only listed, never filled.

   Everything an import adds carries the period's tag, so the whole import can
   be taken back (DELETE). Field Breaks are entered even when the balance does
   not cover them: the sheet is HR's record of what was actually given.
   ============================================================ */
'use strict';
const express = require('express');
const pool = require('../db');
const { requireAuth, audit } = require('./auth');
const { canAccess } = require('../roles');
const { computeAttendanceRows } = require('./attendance');
const { withLock } = require('../docNumbers');
const { localYmd, addDays, normName } = require('../fieldJobs');

const router = express.Router();
router.use(requireAuth, (req, res, next) => {
  if (!canAccess(req.erpUser.role, 'Human Resources')) return res.status(403).json({ error: `Your role (${req.erpUser.role}) has no access to Human Resources.` });
  if (req.erpUser.role === 'Viewer') return res.status(403).json({ error: 'Viewer accounts are read-only.' });
  next();
});

const LEAVES = { AL: 'Annual Leave', CL: 'Casual Leave', ML: 'Medical Leave', FB: 'Field Break', LWP: 'Leave Without Pay', L: 'Casual Leave' };
const PRESENT = { P: 'Present', F: 'Field' };
const isSaturday = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d).getDay() === 6; };
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const tagOf = (from, to) => `Attendance sheet ${from} to ${to}`;
const bad = (message) => Object.assign(new Error(message), { status: 400 });

function parseCsv(text) {
  return String(text || '').replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).map((line) =>
    (line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((c) => c.replace(/,$/, '').trim().replace(/^"(.*)"$/, '$1').replace(/""/g, '"').trim()));
}

// The sheet's day columns and employee rows.
function readSheet(text) {
  const rows = parseCsv(text);
  const isDay = (c) => /^\d{1,2}$/.test(c || '') && +c >= 1 && +c <= 31;
  const h = rows.findIndex((r) => r.some((c) => /^(id|emp ?(id|code)|code)$/i.test(c)) && r.filter(isDay).length >= 1);
  if (h < 0) throw bad('This does not look like the attendance sheet: no header row with "ID" and the day numbers (26, 27, …) was found. Save the sheet as CSV and try again.');
  const head = rows[h];
  const idCol = head.findIndex((c) => /^(id|emp ?(id|code)|code)$/i.test(c));
  const nameCol = head.findIndex((c) => /name/i.test(c));
  const first = head.findIndex(isDay);
  let n = 0;
  while (isDay(head[first + n])) n++;
  const people = rows.slice(h + 1)
    .filter((r) => /^\w+$/.test(r[idCol] || ''))
    .map((r) => ({ code: r[idCol], name: (nameCol >= 0 && r[nameCol]) || '', days: Array.from({ length: n }, (_, i) => (r[first + i] || '').toUpperCase()) }))
    .filter((p) => p.days.some(Boolean));
  return { days: head.slice(first, first + n).map(Number), people };
}

// The columns only say "26, 27, … 25": they must be the real days from `from` on.
const fits = (from, days) => days.every((d, i) => +addDays(from, i).slice(8) === d);
function periodStart(days, asked, today) {
  if (asked) {
    if (!YMD.test(asked) || !fits(asked, days)) throw bad(`The sheet's columns (${days[0]} … ${days[days.length - 1]}) do not match the days from ${asked}.`);
    return asked;
  }
  for (let i = 0, from = addDays(today, 1 - days.length); i < 400; i++, from = addDays(from, -1)) if (fits(from, days)) return from;
  throw bad(`The sheet's day columns (${days.join(', ')}) do not match any recent dates.`);
}

const bareCode = (c) => String(c == null ? '' : c).trim().replace(/^0+(?=.)/, '').toLowerCase();
// First letters only: the same person is often spelled two ways (Sweaper / Sweeper, Awais / Awaiz).
const nameWords = (s) => new Set(normName(s).split(' ').filter((w) => w.length > 2 && !/^(mrs|miss)$/.test(w)).map((w) => w.slice(0, 3)));

async function buildPlan(body) {
  const { days, people } = readSheet(body.csv);
  const today = localYmd(new Date());
  const from = periodStart(days, body.from, today), to = addDays(from, days.length - 1);
  const plan = { from, to, employees: 0, apply: [], missing: [], unknownCodes: [], unknownEmployees: [] };

  const [emps] = await pool.query(
    `SELECT e.id, e.employee_id AS code, e.full_name AS name, s.shift_end FROM employees e LEFT JOIN erp_employee_shifts s ON s.employee_id = e.id`);
  const matched = new Map(); // employee id -> { emp, person }
  for (const p of people) {
    const exact = emps.filter((e) => String(e.code).trim() === p.code);
    const found = exact.length ? exact : emps.filter((e) => bareCode(e.code) === bareCode(p.code));
    const emp = found.length === 1 ? found[0] : null;
    let why = !found.length ? 'This ID is not in the ERP' : !emp ? 'More than one employee has this ID' : '';
    if (emp && p.name && ![...nameWords(p.name)].some((w) => nameWords(emp.name).has(w))) why = `In the ERP this ID belongs to ${emp.name}`;
    if (emp && !why && matched.has(emp.id)) why = 'This ID is in the sheet twice';
    if (why) plan.unknownEmployees.push({ code: p.code, name: p.name, why });
    else matched.set(emp.id, { emp, person: p });
  }
  plan.employees = matched.size;
  if (!matched.size) return plan;

  const erp = new Map((await computeAttendanceRows(from, to, { employeeIds: [...matched.keys()] })).map((r) => [r.employeeId + '|' + r.date, r]));
  for (const { emp, person } of matched.values()) {
    person.days.forEach((code, i) => {
      const date = addDays(from, i);
      const r = erp.get(emp.id + '|' + date);
      if (!code || code === 'A' || date > today || !r || isSaturday(date)) return;
      // Work From Home only because of a machine outage: open to a leave from the sheet
      const outageDay = !!r.outageReason && !r.punches;
      const row = { employeeId: emp.id, code: emp.code, name: emp.name, date, sheet: code,
        erp: outageDay ? 'Work From Home (machine outage)' : r.dayType === 'LeaveWithoutPay' ? 'Leave Without Pay' : r.dayType };
      if (PRESENT[code]) {
        if (r.dayType === 'Absent' || r.dayType === 'LeaveWithoutPay') plan.missing.push(row);
      } else if (!LEAVES[code] && code !== 'WFH') plan.unknownCodes.push(row);
      else if (r.dayType === 'Absent' || (outageDay && code !== 'WFH')) plan.apply.push({ ...row, shiftStart: r.shiftStart, shiftEnd: emp.shift_end });
    });
  }
  return plan;
}

async function withStatus(plan) {
  const tag = tagOf(plan.from, plan.to);
  const [[l]] = await pool.query('SELECT COUNT(*) AS n FROM erp_leave_requests WHERE remarks = ?', [tag]);
  const [[w]] = await pool.query("SELECT COUNT(*) AS n FROM erp_attendance_logs WHERE source = 'manual-wfh' AND device_user_name = ?", [tag]);
  const [locked] = await pool.query('SELECT month_label FROM erp_payroll_runs WHERE from_date <= ? AND to_date >= ?', [plan.to, plan.from]);
  return { ...plan, imported: { leaves: l.n, wfhDays: w.n / 2 }, lockedPayroll: locked.map((r) => r.month_label) };
}

const route = (fn) => async (req, res) => {
  try { res.json(await fn(req)); }
  catch (e) { if (!e.status) console.error('[attendance-sheet]', e); res.status(e.status || 500).json({ error: e.message }); }
};

// POST /api/attendance-sheet/preview { csv, from? } — nothing is saved.
router.post('/preview', route(async (req) => withStatus(await buildPlan(req.body || {}))));

// POST /api/attendance-sheet/apply { csv, from } — fills the Absent days of the preview.
router.post('/apply', route(async (req) => {
  if (!YMD.test((req.body || {}).from || '')) throw bad('from is required.');
  return withLock('attendance_sheet', async (conn) => {
    const plan = await buildPlan(req.body); // worked out again under the lock, so a double click adds nothing twice
    const tag = tagOf(plan.from, plan.to);
    await conn.beginTransaction();
    try {
      // Consecutive days of the same leave are one leave request.
      const runs = [];
      for (const d of plan.apply.filter((x) => x.sheet !== 'WFH')) {
        const last = runs[runs.length - 1];
        if (last && last.employeeId === d.employeeId && last.sheet === d.sheet && d.sheet !== 'L' && addDays(last.to, 1) === d.date) last.to = d.date;
        else runs.push({ employeeId: d.employeeId, sheet: d.sheet, from: d.date, to: d.date });
      }
      for (const r of runs) {
        const [ins] = await conn.query(
          `INSERT INTO erp_leave_requests
             (employee_id, created_by, leave_request_type, leave_type, from_date, to_date, request_date, remarks, status, decided_by, decided_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,NOW())`,
          [r.employeeId, req.erpUser.id, r.sheet === 'L' ? 'Half Day' : 'Full Day', LEAVES[r.sheet], r.from, r.to, localYmd(new Date()), tag, r.sheet === 'LWP' ? 'Leave Without Pay' : 'Approved', req.erpUser.id]);
        await conn.query('UPDATE erp_leave_requests SET doc_no = ? WHERE id = ?', ['LV-' + String(ins.insertId).padStart(6, '0'), ins.insertId]);
      }
      const punches = [];
      for (const d of plan.apply.filter((x) => x.sheet === 'WFH')) {
        const inAt = `${d.date} ${d.shiftStart}:00`;
        const [h, m] = d.shiftStart.split(':').map(Number);
        const end = d.shiftEnd ? String(d.shiftEnd).slice(0, 5) : null;
        const mins = end ? ((+end.slice(0, 2) * 60 + +end.slice(3) - h * 60 - m + 1440) % 1440 || 510) : 510; // no shift end on file: 8h30
        const t = h * 60 + m + mins;
        const pad = (x) => String(x).padStart(2, '0');
        const outAt = `${addDays(d.date, Math.floor(t / 1440))} ${pad(Math.floor((t % 1440) / 60))}:${pad(t % 60)}:00`;
        punches.push(['wfh-' + d.employeeId, tag, d.employeeId, inAt, 0, 'manual-wfh'], ['wfh-' + d.employeeId, tag, d.employeeId, outAt, 1, 'manual-wfh']);
      }
      if (punches.length) await conn.query('INSERT INTO erp_attendance_logs (device_user_id, device_user_name, employee_id, punch_time, in_out_mode, source) VALUES ?', [punches]);
      await conn.commit();
    } catch (e) { await conn.rollback(); throw e; }
    await audit(req.erpUser.employeeId, 'attendance-sheet-applied', `${tag}: ${plan.apply.length} day(s)`);
    return { applied: plan.apply.length, ...(await withStatus(await buildPlan(req.body))) };
  });
}));

// DELETE /api/attendance-sheet?from=&to= — takes back everything this period's import added.
router.delete('/', route(async (req) => {
  const { from, to } = req.query;
  if (!YMD.test(from || '') || !YMD.test(to || '')) throw bad('from and to are required.');
  return withLock('attendance_sheet', async (conn) => {
    const tag = tagOf(from, to);
    await conn.beginTransaction();
    try {
      const [l] = await conn.query('DELETE FROM erp_leave_requests WHERE remarks = ?', [tag]);
      const [w] = await conn.query("DELETE FROM erp_attendance_logs WHERE source = 'manual-wfh' AND device_user_name = ?", [tag]);
      await conn.commit();
      await audit(req.erpUser.employeeId, 'attendance-sheet-undone', tag);
      return { leaves: l.affectedRows, wfhDays: w.affectedRows / 2 };
    } catch (e) { await conn.rollback(); throw e; }
  });
}));

module.exports = router;
