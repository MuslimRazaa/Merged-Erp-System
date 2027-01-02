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

   Two sheet layouts are read:
   - the plain one: a header row "ID, Name, 26, 27, …" and one row per
     employee holding the codes above;
   - the office schedule (e.g. Islamabad): headers "26th Nov 2026 …", the ID
     inside the staff cell ("NAME   CIS ID# 134"), and two rows per employee.
     The top row says P / F / Leave / Work from home / … and the row under it
     says which leave: Annual -> AL, Casual -> CL, Medical -> ML, Field Leave
     -> FB, Leave Without pay -> LWP, Half day -> L. OFF days and holidays are
     skipped; anything else (e.g. "Emergency Leave") is only listed.
   - a leave list: "EMP ID, NAME, DATE, LEAVE TYPE", one row per day
     ("27-Nov-26", AL / CL / ML / FB / LWP / WFH / L or the leave's name).
     Its period runs from its first date to its last, and its import is kept
     apart from a sheet's for the same days (its own tag, its own Undo).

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
const tagOf = (from, to, kind) => `${kind === 'list' ? 'Leave list' : 'Attendance sheet'} ${from} to ${to}`;
const bad = (message) => Object.assign(new Error(message), { status: 400 });

// CSV rows. A quoted cell may hold commas and line breaks ("ASSISTANT
// DOJ= …" in the office schedule), so this reads character by character.
function parseCsv(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell.trim()); cell = ''; }
    else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  row.push(cell.trim()); rows.push(row);
  return rows;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
// "26th Nov 2026" / "1st Dec 2026" / "22nd Dec  2026" -> '2026-11-26'
function headerDate(c) {
  const m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*\.?[\s-]+(\d{4})$/i.exec(String(c || '').trim().replace(/\s+/g, ' '));
  if (!m || !MONTHS[m[2].toLowerCase()]) return null;
  return `${m[3]}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

// One day of the office schedule: the top row's entry and the detail row under it -> a code.
function scheduleCode(top, detail) {
  const t = String(top || '').replace(/\s+/g, ' ').trim().toUpperCase();
  const d = String(detail || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!t) return '';
  if (/OFF\b|HOLIDAY/.test(t)) return '';
  if (t === 'P' || t === 'F' || t === 'A') return t;
  if (t === 'ABSENT') return 'A';
  if (LEAVES[t] || t === 'WFH') return t;
  if (/WORK ?FROM ?HOME/.test(t)) return 'WFH';
  const kind = (x) => (/without ?pay|\blwp\b/.test(x) ? 'LWP' : /half/.test(x) ? 'L' : /annual|earn/.test(x) ? 'AL'
    : /casual/.test(x) ? 'CL' : /medical|sick/.test(x) ? 'ML' : /field ?(leave|break)/.test(x) ? 'FB' : '');
  if (/LEAVE/.test(t)) return kind(t.toLowerCase()) || kind(d) || ('Leave' + (d && d !== 'leave' ? ' (' + String(detail).replace(/\s+/g, ' ').trim() + ')' : ''));
  return String(top).replace(/\s+/g, ' ').trim(); // not understood: listed, never applied
}

// The office schedule layout (see the top of this file), or null when the rows are not one.
function readSchedule(rows) {
  const h = rows.findIndex((r) => r.filter(headerDate).length >= 5);
  if (h < 0) return null;
  const head = rows[h];
  const first = head.findIndex(headerDate);
  const dates = [];
  while (headerDate(head[first + dates.length])) dates.push(headerDate(head[first + dates.length]));
  for (let i = 1; i < dates.length; i++) {
    if (dates[i] !== addDays(dates[0], i)) throw bad(`The sheet's date columns are not one day after another (${head[first + i - 1]} → ${head[first + i]}).`);
  }
  const staffCol = Math.max(head.findIndex((c) => /staff|name/i.test(c)), first - 1);
  const people = [];
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i], cellTxt = String(r[staffCol] || '');
    const m = /^(.*?)\s*CIS\s*ID\s*#?\s*:?\s*(\w*)\s*$/i.exec(cellTxt.replace(/\s+/g, ' ').trim());
    if (!m) continue;
    const detail = rows[i + 1] && !/CIS\s*ID/i.test(rows[i + 1][staffCol] || '') ? rows[i + 1] : [];
    people.push({
      code: m[2] || '', name: m[1].trim(),
      days: dates.map((_, k) => scheduleCode(r[first + k], detail[first + k])),
    });
  }
  return { days: dates.map((d) => +d.slice(8)), from: dates[0], people: people.filter((p) => p.days.some(Boolean)) };
}

// A date cell: "27-Nov-26", "27 Nov 2026", "2026-11-27" or "27/11/2026" -> '2026-11-27'
function cellDate(c) {
  const v = String(c || '').trim().replace(/\s+/g, ' ');
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v); // day first, as HR writes it
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = /^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*\.?[\s-]+(\d{2}|\d{4})$/i.exec(v);
  if (!m || !MONTHS[m[2].toLowerCase()]) return null;
  const y = m[3].length === 2 ? '20' + m[3] : m[3];
  return `${y}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

// The leave-list layout (see the top of this file), or null when the rows are not one.
function readLeaveList(rows) {
  const h = rows.findIndex((r) => r.some((c) => /^(emp(loyee)? ?)?(id|code|no\.?)$/i.test(c)) && r.some((c) => /^date$/i.test(c)));
  if (h < 0) return null;
  const head = rows[h];
  const idCol = head.findIndex((c) => /^(emp(loyee)? ?)?(id|code|no\.?)$/i.test(c));
  const nameCol = head.findIndex((c) => /name/i.test(c));
  const dateCol = head.findIndex((c) => /^date$/i.test(c));
  const typeCol = head.findIndex((c, i) => i !== idCol && /type|leave|code|status/i.test(c));
  if (typeCol < 0) throw bad('The leave list has no "LEAVE TYPE" column.');
  const entries = [];
  for (const r of rows.slice(h + 1)) {
    const code = String(r[idCol] || '').trim();
    if (!code && !r[dateCol]) continue; // blank separator row
    const date = cellDate(r[dateCol]);
    if (!date) throw bad(`Row "${r.filter(Boolean).join(', ')}": "${r[dateCol] || ''}" is not a date.`);
    entries.push({ code, name: nameCol >= 0 ? String(r[nameCol] || '').trim() : '', date, value: scheduleCode(r[typeCol], '') });
  }
  if (!entries.length) throw bad('The leave list has no rows.');
  // Excel fill-down turns "1750" into 1751, 1752 … on the rows under it. One
  // name whose IDs count up by one from its first ID is that: use the first.
  const notes = [];
  const byName = new Map();
  for (const e of entries) {
    const k = normName(e.name);
    if (!k) continue;
    if (!byName.has(k)) byName.set(k, []);
    if (!byName.get(k).includes(e.code)) byName.get(k).push(e.code);
  }
  for (const [k, codes] of byName) {
    if (codes.length < 2 || !codes.every((c) => /^\d+$/.test(c))) continue;
    if (!codes.every((c, i) => +c === +codes[0] + i)) continue;
    for (const e of entries) if (normName(e.name) === k) e.code = codes[0];
    notes.push(`${entries.find((e) => normName(e.name) === k).name}: IDs ${codes[1]}${codes.length > 2 ? '–' + codes[codes.length - 1] : ''} look filled down from ${codes[0]} by Excel, so ${codes[0]} is used for every row.`);
  }
  const from = entries.reduce((a, e) => (e.date < a ? e.date : a), entries[0].date);
  const to = entries.reduce((a, e) => (e.date > a ? e.date : a), entries[0].date);
  const n = daysFrom(from, to) + 1;
  if (n > 62) throw bad(`The leave list runs from ${from} to ${to}: one upload can cover at most 62 days.`);
  const byCode = new Map();
  for (const e of entries) {
    const key = e.code.toLowerCase();
    if (!byCode.has(key)) byCode.set(key, { code: e.code, name: e.name, days: Array(n).fill('') });
    byCode.get(key).days[daysFrom(from, e.date)] = e.value || '?';
  }
  return { days: Array.from({ length: n }, (_, i) => +addDays(from, i).slice(8)), from, kind: 'list', notes, people: [...byCode.values()] };
}
const daysFrom = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) - Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);

// The sheet's day columns and employee rows.
function readSheet(text) {
  const rows = parseCsv(text);
  const isDay = (c) => /^\d{1,2}$/.test(c || '') && +c >= 1 && +c <= 31;
  const h = rows.findIndex((r) => r.some((c) => /^(id|emp ?(id|code)|code)$/i.test(c)) && r.filter(isDay).length >= 1);
  if (h < 0) {
    const list = readLeaveList(rows);
    if (list) return list;
    const schedule = readSchedule(rows);
    if (schedule) return schedule;
    throw bad('This does not look like the attendance sheet: no header row with "ID" and the day numbers (26, 27, …), no leave list ("EMP ID, NAME, DATE, LEAVE TYPE") and no dated schedule ("26th Nov 2026 …" with "CIS ID#" names) was found. Save the sheet as CSV and try again.');
  }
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
  const { days, people, from: sheetFrom, kind, notes } = readSheet(body.csv);
  const today = localYmd(new Date());
  // a dated schedule says its own first day; a typed one must agree with it
  if (sheetFrom && body.from && body.from !== sheetFrom) throw bad(`This sheet starts on ${sheetFrom}, not ${body.from}.`);
  const from = sheetFrom || periodStart(days, body.from, today), to = addDays(from, days.length - 1);
  const plan = { from, to, kind: kind || 'sheet', notes: notes || [], employees: 0, apply: [], missing: [], unknownCodes: [], unknownEmployees: [] };

  const [emps] = await pool.query(
    `SELECT e.id, e.employee_id AS code, e.full_name AS name, s.shift_end FROM employees e LEFT JOIN erp_employee_shifts s ON s.employee_id = e.id`);
  const matched = new Map(); // employee id -> { emp, person }
  for (const p of people) {
    const exact = emps.filter((e) => String(e.code).trim() === p.code);
    const found = exact.length ? exact : emps.filter((e) => bareCode(e.code) === bareCode(p.code));
    const emp = found.length === 1 ? found[0] : null;
    let why = !p.code ? 'No ID in the sheet' : !found.length ? 'This ID is not in the ERP' : !emp ? 'More than one employee has this ID' : '';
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
  const tag = tagOf(plan.from, plan.to, plan.kind);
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
// Switched off (the Attendance Report's "Apply Attendance Sheet" button was removed):
// nothing can be previewed, applied or undone through this route any more. What an
// earlier import already added stays as it is.
router.use((req, res) => res.status(403).json({ error: 'Apply Attendance Sheet has been switched off.' }));

router.post('/preview', route(async (req) => withStatus(await buildPlan(req.body || {}))));

// POST /api/attendance-sheet/apply { csv, from } — fills the Absent days of the preview.
router.post('/apply', route(async (req) => {
  if (!YMD.test((req.body || {}).from || '')) throw bad('from is required.');
  return withLock('attendance_sheet', async (conn) => {
    const plan = await buildPlan(req.body); // worked out again under the lock, so a double click adds nothing twice
    const tag = tagOf(plan.from, plan.to, plan.kind);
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

// DELETE /api/attendance-sheet?from=&to=&kind= — takes back everything this period's import added
// (kind 'list' = a leave list's import, otherwise a sheet's).
router.delete('/', route(async (req) => {
  const { from, to } = req.query;
  if (!YMD.test(from || '') || !YMD.test(to || '')) throw bad('from and to are required.');
  return withLock('attendance_sheet', async (conn) => {
    const tag = tagOf(from, to, req.query.kind);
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
module.exports.readSheet = readSheet; // for tests
