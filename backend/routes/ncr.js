/* ============================================================
   NCR / CAPA — the life of a Corrective Action Request (FM-002-01).

   The record itself is an ordinary erp_records row (module 'ncrs',
   routes/records.js). This file is everything that happens to it after
   it is written, and who may do which part:

     owner     the employee who raised it. Fills Section A, and later
               records the follow-ups.
     approver  the Concerned Dept. Personnel named in Section A; saving the
               form sends it to them. When the name is of somebody outside
               the ERP, the form comes back to the owner, who is then both. Sees the whole form, and may
               write four things on it: root cause, correction to be
               taken, corrective action and the target date.

     raised -> sent to the approver -> approver responds -> target date
     passes -> 1st follow-up -> its next date comes -> 2nd -> 3rd.
     A follow-up marked Closed closes the request; a third one still
     Pending is carried on in a new CAR, as the paper form has it.

   The approver often has no Compliance access at all, so these routes ask
   "is this one yours?" rather than which modules a role carries.

   Warnings come from the dates, not from a timer: each person's own page
   asks /inbox every minute, and a date that has come writes that person's
   notice then. Nothing has to be running overnight for it to be there.
   ============================================================ */
'use strict';
const express = require('express');
const pool = require('../db');
const { requireAuth, audit } = require('./auth');
const { canAccess, isAdminTier } = require('../roles');
const docNumbers = require('../docNumbers');

const MOD = 'ncrs';
const MAX_FOLLOWUPS = 3;
const APPROVER_FIELDS = ['rootcause', 'correction', 'ca', 'due'];
// Written only by the routes below - an ordinary save of the form can neither set nor lose them.
// (`pa`, preventive action, is no longer asked for; what was written in it stays.)
const FLOW_FIELDS = [...APPROVER_FIELDS, 'pa', 'approverId', 'approverName', 'viaOwner', 'sentAt', 'respondedAt', 'respondedById', 'respondedByName', 'fu', 'status', 'closed'];

const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(s));
const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const todayYmd = () => ymd(new Date());
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const text = (v) => String(v == null ? '' : v).trim().slice(0, 8000);
const followups = (rec) => (Array.isArray(rec.fu) ? rec.fu : []);
const ORDINAL = ['First', 'Second', 'Third'];

/* A refusal, carried out of a locked section to the response. */
class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }

/* The date now being waited for, and whether it has come. The target date
   is the approver's to use up, so it counts from the day after; a
   follow-up is due on its own day. */
function waitingFor(rec) {
  const done = followups(rec);
  if (rec.status === 'Closed' || done.length >= MAX_FOLLOWUPS) return null;
  const date = done.length ? done[done.length - 1].next : rec.due;
  if (!isYmd(date)) return null;
  const late = daysBetween(date, todayYmd());
  return { n: done.length + 1, date, late, due: done.length ? late >= 0 : late > 0 };
}
function statusOf(rec) {
  const done = followups(rec);
  const last = done[done.length - 1];
  if (last && (last.result === 'Closed' || (done.length >= MAX_FOLLOWUPS && last.newCar))) return 'Closed';
  if (done.length) return 'Verification';
  if (rec.respondedAt) return 'CA in progress';
  return rec.approverId ? 'Open' : (rec.status || 'Open');
}

const ROW_SQL = `SELECT r.id, r.data, r.created_by, r.created_at, e.id AS owner_id, e.full_name AS owner_name
  FROM erp_records r LEFT JOIN employees e ON e.employee_id = r.created_by`;
async function loadRow(db, id) {
  const [rows] = await db.query(`${ROW_SQL} WHERE r.module = '${MOD}' AND r.id = ? AND r.deleted_at IS NULL LIMIT 1`, [id]);
  return rows[0] || null;
}
function dataOf(row) { try { return JSON.parse(row.data) || {}; } catch (e) { return {}; } }

/* The record as the browser gets it: who raised it, what it is waiting
   for, and what THIS person may do with it. `_` keys are never stored. */
function decorate(req, row) {
  const me = req.erpUser;
  const rec = { ...dataOf(row), id: row.id };
  rec.ownerId = row.owner_id || null;
  rec.ownerName = row.owner_name || row.created_by || '';
  rec.fu = followups(rec);
  // Who wrote Section B. Forms answered before this was kept: whoever they were with.
  if (rec.respondedAt && !rec.respondedById) { rec.respondedById = rec.approverId; rec.respondedByName = rec.approverName; }
  // With the owner only because the named person could not get it: the name to show is still theirs.
  if (rec.viaOwner && rec.cperson) rec.approverName = rec.cperson;
  const writes = me.role !== 'Viewer';
  const admin = isAdminTier(me.role);
  const owner = !!row.created_by && row.created_by === me.employeeId;
  const approver = !!rec.approverId && rec.approverId === me.id;
  const closed = rec.status === 'Closed';
  // an administrator stands in for the owner - except on a request that is addressed to them
  const keeper = owner || (admin && !approver);
  const compliance = canAccess(me.role, 'Compliance');
  rec._role = owner ? 'owner' : approver ? 'approver' : 'reader';
  rec._wait = waitingFor(rec);
  rec._can = {
    edit: writes && compliance && keeper && (!closed || admin),
    del: writes && compliance && keeper,
    attach: writes && (owner || approver || admin) && (!closed || admin),
    respond: writes && approver && !closed && !rec.fu.length,
    follow: writes && keeper && !closed && isYmd(rec.due) && rec.fu.length < MAX_FOLLOWUPS,
    refollow: writes && keeper && !closed && rec.fu.length > 0,
  };
  return rec;
}
/* May this person open this one at all? */
function mayRead(req, row) {
  return canAccess(req.erpUser.role, 'Compliance') || row.created_by === req.erpUser.employeeId
    || dataOf(row).approverId === req.erpUser.id;
}
async function mayReadId(req, id) {
  const row = await loadRow(pool, id);
  return !!row && mayRead(req, row);
}

/* Whose desk the form goes to: the person named in Section A. More than one
   may be named ("A, B"); the form goes to the first of them, in the order
   written, who is an employee able to open and fill it - the others are
   named on the form only. Nobody like that brings it back to the owner, and
   viaOwner says why: 'self' (the owner is named), 'nologin' (an employee who
   cannot fill it), 'inactive' (has left), 'outside' (nobody we employ). */
const canFill = (p) => !!p.role && p.active !== 0 && p.role !== 'Viewer';
const listOf = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
/* Names are often typed: "Muhammad Talha" is the employee "Mr Muhammad Talha",
   whatever the capitals, spaces, title or spelling of Muhammad. */
const TITLES = /^((mr|mrs|ms|miss|mst|dr|engr|eng|prof) +)+(?=.)/;
const plainName = (v) => String(v || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
  .replace(TITLES, '').replace(/\b(mohammad|mohammed|muhammed|mohamed|mohamad|mohd)\b/g, 'muhammad');
async function staffList(db) {
  const [rows] = await db.query(
    `SELECT e.id, e.full_name AS name, e.department AS dept, e.status, r.role, r.active
       FROM employees e LEFT JOIN erp_employee_roles r ON r.employee_id = e.id ORDER BY e.id`);
  return rows.map((p) => ({ ...p, exact: String(p.name || '').trim().toLowerCase(), plain: plainName(p.name) }));
}
function receiverFor(staff, rec, owner) {
  const depts = new Set(listOf(rec.cdept).map((d) => d.toLowerCase()));
  const why = new Set();
  for (const name of listOf(rec.cperson)) {
    const exact = name.toLowerCase(); const plain = plainName(name);
    let known = staff.filter((p) => p.exact === exact);
    if (!known.length) known = staff.filter((p) => plain && p.plain === plain);
    const all = known.filter((p) => p.status !== 'Inactive');
    if (!all.length) { why.add(known.length ? 'inactive' : 'outside'); continue; }
    if (all.some((p) => p.id === owner.id)) { why.add('self'); continue; }
    let hit = all;
    if (all.length > 1) {   // namesakes: the concerned department tells them apart
      hit = all.filter((p) => depts.has(String(p.dept || '').trim().toLowerCase()));
      if (!hit.length) throw new Refused(409, `There are ${all.length} employees called ${name}. Choose the right one's department as Concerned Department.`);
    }
    const p = hit.find(canFill);
    if (p) return { id: p.id, name: p.name, viaOwner: '' };
    why.add('nologin');
  }
  return { id: owner.id, name: owner.name, viaOwner: ['self', 'nologin', 'inactive'].find((w) => why.has(w)) || 'outside' };
}
const sendTo = (rec, to) => Object.assign(rec, { approverId: to.id, approverName: to.name, viaOwner: to.viaOwner, sentAt: new Date().toISOString() });
const tellReceiver = (db, id, rec, to, from) => notify(db, to.id, from.id, 'ncr-assigned', id, `${carName(rec)} has been sent to you`,
  `${from.name} sent it. ` + (rec.respondedAt ? `${rec.respondedByName} has already filled Section B; check it, and correct it if needed.`
    : 'Fill the root cause, correction to be taken, corrective action and target date.'));

/* A form that came back to its owner is looked at again: the person named may
   have become an employee, or been given a login, since. Then it goes to them
   by itself. One already answered by the owner stays answered ('filled'). */
let settledAt = 0;
async function resettle() {
  if (Date.now() - settledAt < 60000) return;
  settledAt = Date.now();
  const open = `FROM erp_records r WHERE r.module = '${MOD}' AND r.deleted_at IS NULL
    AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(r.data, '$.viaOwner')), '') NOT IN ('', 'null')
    AND JSON_UNQUOTE(JSON_EXTRACT(r.data, '$.status')) <> 'Closed'`;
  const [some] = await pool.query(`SELECT r.id ${open}`);
  if (!some.length) return;
  const staff = await staffList(pool);
  const next = (row) => {
    const rec = dataOf(row);
    const owner = { id: row.owner_id, name: row.owner_name };
    if (!owner.id || !rec.viaOwner || rec.status === 'Closed') return null;
    let to;
    try { to = receiverFor(staff, rec, owner); } catch (e) { if (e instanceof Refused) return null; throw e; }
    const via = rec.respondedAt && !to.viaOwner ? 'filled' : to.viaOwner;
    return via === rec.viaOwner ? null : { rec, owner, to, via };
  };
  const [rows] = await pool.query(`${ROW_SQL} WHERE r.module = '${MOD}' AND r.deleted_at IS NULL AND r.id IN (?)`, [some.map((r) => r.id)]);
  for (const { id } of rows.filter(next)) {
    await docNumbers.withLock(MOD, async (db) => {
      const row = await loadRow(db, id);
      const n = row && next(row);
      if (!n) return;
      if (n.via) n.rec.viaOwner = n.via;
      else { sendTo(n.rec, n.to); await tellReceiver(db, id, n.rec, n.to, n.owner); }
      await db.query(`UPDATE erp_records SET data = ? WHERE module = '${MOD}' AND id = ?`, [JSON.stringify(n.rec), id]);
    });
  }
}

/* ---------------- what records.js asks before it writes ----------------
   Called inside the numbering lock with the record about to be stored;
   puts back whatever an ordinary save may not change. */
async function guardSave(db, req, id, rec) {
  const [rows] = await db.query(`SELECT data, created_by FROM erp_records WHERE module = '${MOD}' AND id = ? LIMIT 1`, [id]);
  const was = rows[0] ? dataOf(rows[0]) : null;
  Object.keys(rec).forEach((k) => { if (k[0] === '_') delete rec[k]; });
  delete rec.ownerId; delete rec.ownerName;
  if (rows[0]) {
    const owner = rows[0].created_by === req.erpUser.employeeId;
    if (!owner && !isAdminTier(req.erpUser.role)) throw new Refused(403, 'Only the person who raised this form, or an administrator, can edit it.');
    if (!owner && was.approverId === req.erpUser.id) throw new Refused(403, 'This form was sent to you: you fill the root cause, correction, corrective action and target date only.');
    if (was.status === 'Closed' && !isAdminTier(req.erpUser.role)) throw new Refused(409, 'This form is closed and can no longer be edited.');
  }
  rec.no = text(rec.no).slice(0, 60);
  if (rec.no && rec.no !== (was && was.no)) {
    const [same] = await db.query(`SELECT id FROM erp_records WHERE module = '${MOD}' AND id <> ? AND deleted_at IS NULL AND JSON_UNQUOTE(JSON_EXTRACT(data, '$.no')) = ? LIMIT 1`, [id, rec.no]);
    if (same.length) throw new Refused(409, `CAR No. ${rec.no} is already used on another form.`);
  }
  FLOW_FIELDS.forEach((k) => {
    if (was && was[k] !== undefined) rec[k] = was[k]; else delete rec[k];
  });
  if (!rec.status) rec.status = 'Open';
  rec.cdept = text(rec.cdept); rec.cperson = text(rec.cperson).slice(0, 255);
  if (rec.status === 'Closed') return;
  if (!rec.cperson) throw new Refused(400, 'Name of Concerned Dept. Personnel is required.');
  if (was && was.approverId && !was.viaOwner && text(was.cperson) === rec.cperson) return;
  const [[mine]] = await db.query('SELECT id, full_name AS name FROM employees WHERE employee_id = ? LIMIT 1', [rows[0] ? rows[0].created_by : req.erpUser.employeeId]);
  const owner = mine || { id: req.erpUser.id, name: req.erpUser.name };
  const to = receiverFor(await staffList(db), rec, owner);
  if (rec.approverId === to.id) { rec.viaOwner = to.viaOwner; return; }
  if (was && was.respondedAt) {
    // Answered by the owner for somebody else: the right person can still be named, and the answers stay.
    const by = was.respondedById || was.approverId;
    if (by !== owner.id) throw new Refused(409, `${was.respondedByName || was.approverName} has already filled Section B, so the form cannot go to somebody else.`);
    // Nobody new was named, the employee has only been found since: the finished form stays where it is.
    if (text(was.cperson) === rec.cperson) { rec.viaOwner = 'filled'; return; }
    rec.respondedById = owner.id; rec.respondedByName = owner.name;
  }
  if (was && was.approverId) await clearNotices(db, id, 'ncr-%', was.approverId);
  sendTo(rec, to);
  await tellReceiver(db, id, rec, to, req.erpUser);
}
/* Attached documents: the owner and the approver each add their own, and take off only their own. */
async function guardFile(req, id, fid) {
  const row = await loadRow(pool, id);
  if (!row) throw new Refused(404, 'That form is no longer there.');
  if (!decorate(req, row)._can.attach) throw new Refused(403, 'Only the person who raised this form and the person it was sent to can change its documents, while it is open.');
  if (fid === undefined || isAdminTier(req.erpUser.role)) return;
  const [[f]] = await pool.query(`SELECT uploaded_by FROM erp_record_files WHERE module = '${MOD}' AND record_id = ? AND id = ?`, [id, fid]);
  if (f && f.uploaded_by !== req.erpUser.employeeId) throw new Refused(403, 'This document was attached by somebody else.');
}
async function guardDelete(req, id) {
  const row = await loadRow(pool, id);
  if (!row) return;
  if (!decorate(req, row)._can.del) throw new Refused(403, 'Only the person who raised this form, or an administrator, can delete it.');
}
async function afterDelete(id) {
  await pool.query(`DELETE FROM erp_notifications WHERE module = '${MOD}' AND record_id = ?`, [id]);
}

/* ---------------- notices ---------------- */
async function notify(db, to, from, kind, id, title, body) {
  if (!to || to === from) return;
  await db.query(
    `INSERT INTO erp_notifications (recipient_id, actor_id, kind, module, record_id, title, body) VALUES (?,?,?,'${MOD}',?,?,?)
     ON DUPLICATE KEY UPDATE actor_id = VALUES(actor_id), title = VALUES(title), body = VALUES(body), created_at = NOW(), read_at = NULL`,
    [to, from || null, kind, id, title.slice(0, 255), body || null]
  );
}
const clearNotices = (db, id, kindLike, to) => db.query(
  `DELETE FROM erp_notifications WHERE module = '${MOD}' AND record_id = ? AND kind LIKE ?${to ? ' AND recipient_id = ?' : ''}`,
  to ? [id, kindLike, to] : [id, kindLike]
);
const carName = (rec) => rec.no || 'A CAR with no number';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const sayDate = (ymd) => `${ymd.slice(8, 10)}-${MONTHS[+ymd.slice(5, 7) - 1]}-${ymd.slice(0, 4)}`;

/* ---------------- routes ---------------- */
const router = express.Router();
router.use(requireAuth);
// Express 4 does not catch what an async handler throws.
const handle = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (e) {
    if (e instanceof Refused) return res.status(e.status).json({ error: e.message });
    console.error('[ncr]', e);
    if (!res.headersSent) res.status(500).json({ error: 'Could not complete that. Please try again.' });
  }
};

/* Change one record under the same lock an ordinary save takes, so the
   owner saving and the approver responding at one moment lose neither. */
async function change(req, id, fn) {
  return docNumbers.withLock(MOD, async (db) => {
    const row = await loadRow(db, id);
    if (!row || !mayRead(req, row)) throw new Refused(404, 'That form is no longer there.');
    const rec = dataOf(row);
    rec.fu = followups(rec);
    await fn(rec, decorate(req, row), db, row);
    rec.status = statusOf(rec);
    if (rec.status === 'Closed') { if (!rec.closed) rec.closed = todayYmd(); } else rec.closed = '';
    const data = JSON.stringify({ ...rec, id });
    await db.query(`UPDATE erp_records SET data = ?, updated_by = ? WHERE module = '${MOD}' AND id = ?`, [data, req.erpUser.employeeId, id]);
    return decorate(req, { ...row, data });
  });
}

/* Everything that is this person's: sent to them, or raised by them. */
router.get('/inbox', handle(async (req, res) => {
  const me = req.erpUser;
  await resettle().catch((e) => console.error('[ncr] resettle:', e.message));
  const [rows] = await pool.query(
    `${ROW_SQL} WHERE r.module = '${MOD}' AND r.deleted_at IS NULL
       AND (r.created_by = ? OR JSON_EXTRACT(r.data, '$.approverId') = ?)
     ORDER BY r.created_at DESC LIMIT 300`, [me.employeeId, me.id]);
  const items = rows.map((r) => decorate(req, r));
  for (const r of items) {
    if (!r.approverId || !r._wait || !r._wait.due) continue;
    const w = r._wait;
    const what = w.n === 1 ? 'The target date' : `The ${ORDINAL[w.n - 2].toLowerCase()} follow-up's next date`;
    await pool.query(
      `INSERT IGNORE INTO erp_notifications (recipient_id, kind, module, record_id, title, body) VALUES (?,?,'${MOD}',?,?,?)`,
      [me.id, 'ncr-due-' + w.n, r.id, `${carName(r)}: ${w.n === 1 ? 'target date has passed' : 'follow-up is due'}`,
        `${what} was ${sayDate(w.date)}. ` + (r._role === 'owner' ? `Record the ${ORDINAL[w.n - 1].toLowerCase()} follow-up.` : `${r.ownerName} has to record the ${ORDINAL[w.n - 1].toLowerCase()} follow-up.`)]);
  }
  const [notes] = await pool.query(
    `SELECT n.id, n.kind, n.record_id, n.title, n.body, n.created_at FROM erp_notifications n
       JOIN erp_records r ON r.module = n.module AND r.id = n.record_id AND r.deleted_at IS NULL
      WHERE n.recipient_id = ? AND n.module = '${MOD}' AND n.read_at IS NULL ORDER BY n.created_at DESC, n.id DESC LIMIT 50`, [me.id]);
  const unread = new Set(notes.map((n) => n.record_id));
  items.forEach((r) => {
    r._unread = unread.has(r.id);
    r._attention = r._unread || (r._can.respond && !r.respondedAt) || !!(r.approverId && r._wait && r._wait.due);
  });
  res.json({
    items, count: items.filter((r) => r._attention).length,
    notices: notes.map((n) => ({ id: n.id, kind: n.kind, recordId: n.record_id, title: n.title, body: n.body, at: n.created_at })),
  });
}));

router.get('/:id', handle(async (req, res) => {
  const row = await loadRow(pool, req.params.id);
  if (!row || !mayRead(req, row)) return res.status(404).json({ error: 'That form is no longer there.' });
  res.json(decorate(req, row));
}));

/* Opened: this person has seen what they were told about it. */
router.post('/:id/seen', handle(async (req, res) => {
  await pool.query(
    `UPDATE erp_notifications SET read_at = NOW() WHERE recipient_id = ? AND module = '${MOD}' AND record_id = ? AND read_at IS NULL`,
    [req.erpUser.id, req.params.id]);
  res.json({ ok: true });
}));

/* The approver's four fields. */
router.put('/:id/respond', handle(async (req, res) => {
  const b = req.body || {};
  const rec = await change(req, req.params.id, async (r, d, db, row) => {
    if (r.approverId !== req.erpUser.id) throw new Refused(403, 'Only the employee this form was sent to can fill these fields.');
    if (!d._can.respond) throw new Refused(409, r.fu.length ? 'A follow-up has already been recorded, so the response can no longer be changed.' : 'This form can no longer be changed.');
    const v = { rootcause: text(b.rootcause), correction: text(b.correction), ca: text(b.ca), due: text(b.due) };
    if (!v.rootcause) throw new Refused(400, 'Root Cause is required.');
    if (!v.correction) throw new Refused(400, 'Correction to be Taken is required.');
    if (!v.ca) throw new Refused(400, 'Corrective Action is required.');
    if (!isYmd(v.due)) throw new Refused(400, 'Target Date is required.');
    if (v.due !== r.due && v.due < todayYmd()) throw new Refused(400, 'Target Date cannot be in the past.');
    const again = !!r.respondedAt;
    Object.assign(r, v);
    r.respondedAt = new Date().toISOString();
    r.respondedById = req.erpUser.id; r.respondedByName = req.erpUser.name;
    await clearNotices(db, req.params.id, 'ncr-due-%');
    await db.query(`UPDATE erp_notifications SET read_at = NOW() WHERE recipient_id = ? AND module = '${MOD}' AND record_id = ? AND read_at IS NULL`, [req.erpUser.id, req.params.id]);
    await notify(db, row.owner_id, req.erpUser.id, 'ncr-response', req.params.id, `${carName(r)}: ${req.erpUser.name} has ${again ? 'updated the' : 'sent a'} response`,
      `Target date ${sayDate(v.due)}. Open the form to read the root cause and actions.`);
  });
  await audit(req.erpUser.employeeId, 'ncr-responded', rec.no || rec.id);
  res.json(rec);
}));

/* Section C, one follow-up at a time, before or after its date. :n is the next one, or an earlier one again to correct it. */
router.put('/:id/followup/:n', handle(async (req, res) => {
  const n = +req.params.n; const b = req.body || {};
  const rec = await change(req, req.params.id, async (r, d, db) => {
    const isNew = n === r.fu.length + 1;
    if (!(isNew ? d._can.follow : (n >= 1 && n <= r.fu.length && d._can.refollow))) {
      if (d._role === 'approver') throw new Refused(403, 'The follow-ups are recorded by the person who raised this form.');
      throw new Refused(409, r.status === 'Closed' ? 'This form is already closed.' : 'This follow-up cannot be recorded now. Reload the form and try again.');
    }
    const f = { result: text(b.result), remarks: text(b.remarks), verified: text(b.verified), date: text(b.date) || todayYmd(), next: text(b.next), newCar: text(b.newCar).slice(0, 60) };
    if (!['Closed', 'Pending'].includes(f.result)) throw new Refused(400, 'Choose Closed or Pending.');
    if (n < r.fu.length && f.result !== 'Pending') throw new Refused(400, 'A later follow-up has been recorded, so this one stays Pending.');
    if (!f.verified) throw new Refused(400, 'Verified by is required.');
    if (!isYmd(f.date) || f.date > todayYmd()) throw new Refused(400, 'The follow-up date cannot be in the future.');
    if (f.result === 'Closed') { f.next = ''; f.newCar = ''; }
    else if (n < MAX_FOLLOWUPS) {
      f.newCar = '';
      if (!isYmd(f.next)) throw new Refused(400, 'Next Follow-up Date is required while it is Pending.');
      if (f.next <= f.date) throw new Refused(400, 'Next Follow-up Date has to be after this follow-up.');
    } else {
      f.next = '';
      if (!f.newCar) throw new Refused(400, 'This is the last follow-up. Raise a new CAR and enter its number here.');
    }
    f.byId = req.erpUser.id; f.byName = req.erpUser.name; f.at = new Date().toISOString();
    r.fu[n - 1] = f;
    await clearNotices(db, req.params.id, 'ncr-due-%');
    await notify(db, r.approverId, req.erpUser.id, 'ncr-followup', req.params.id,
      `${carName(r)}: ${ORDINAL[n - 1].toLowerCase()} follow-up is ${f.result.toLowerCase()}`,
      f.result === 'Closed' ? 'The form is closed.' : f.next ? `Next follow-up on ${sayDate(f.next)}.` : `It continues in ${f.newCar}.`);
  });
  await audit(req.erpUser.employeeId, 'ncr-followup', `${rec.no || rec.id} #${n}`);
  res.json(rec);
}));

module.exports = { router, guardSave, guardFile, guardDelete, afterDelete, decorate, mayReadId, loadRow, Refused, ROW_SQL, FLOW_FIELDS };
