import { esc } from './storage.jsx';
import { SESSION } from './auth.js';
import { isAdmin } from './masterData.jsx';
import { selx } from './searchSelect.jsx';

/* ============ generic collection modules ============ */
/* Each: key, name, group, icon, fields, list (cols in table), badge, kpi */
/* ================================================================
   APPROVAL: what is allowed to leave this machine

   A report written on a rig is not finished when it is saved. It is
   finished when the inspector says it is. Until then it stays here: the
   queue holds it, a returning connection does not send it, and the live
   system never sees a half-written certificate.

   Three states. They are the words the leave module already uses for the
   same idea, so this system has one vocabulary for approval and not two:

     InProcess            still being written. Never leaves this machine.
     ReleasedForApproval  the inspector is done with it. Goes up when
                          Sync now is pressed - not before, and not by
                          itself when the signal comes back.
     Approved             the HOD has accepted it. Set on the live system
                          only: somebody who can approve their own work
                          is not being approved by anyone.
   ================================================================ */
export const APPR_INPROC = 'InProcess',
  APPR_RELEASED = 'ReleasedForApproval',
  APPR_APPROVED = 'Approved';
export const APPROVALS = [APPR_INPROC, APPR_RELEASED, APPR_APPROVED];
export const APPR_LABEL = { InProcess: 'In Process', ReleasedForApproval: 'Released for Approval', Approved: 'Approved' };
/* Which modules this holds back. A contract or an M&TE entry is not
   somebody's certificate, and holding those would only break screens that
   work. */
export const APPR_MODS = new Set(['ir_library', 'workorders']);
/* Anything written before this existed, or with a value nobody recognises,
   is treated as still being written - the safe direction, since the cost
   of being wrong is an unfinished report on the live system. */
export function apprOf(rec) {
  const v = rec && rec.approval;
  return APPROVALS.indexOf(v) >= 0 ? v : APPR_INPROC;
}
export function apprLabel(s) {
  return APPR_LABEL[s] || s;
}
/* A work order's pill colour, now that its approval is its status. */
export function woApprCls(w) {
  const s = apprOf(w);
  return s === APPR_APPROVED ? 'g' : s === APPR_RELEASED ? 'a' : 'b';
}
export function apprPill(s) {
  const cls = s === APPR_APPROVED ? 'g' : s === APPR_RELEASED ? 'a' : 'b';
  return <span className={`pill ${cls}`}>{apprLabel(s)}</span>;
}
/* Set by the notification poll, which asks the server whether anyone
   reports to this person. Offline there is nobody to ask and nothing to
   check an answer against, so it stays false and Approved is not offered. */
export let APPR_IS_HOD = false;
export function apprCanApprove() {
  if (!SESSION || SESSION.offline) return false;
  return isAdmin() || SESSION.role === 'Sub Admin' || APPR_IS_HOD;
}
export function apprOptions() {
  return apprCanApprove() ? APPROVALS : [APPR_INPROC, APPR_RELEASED];
}
/* The one control, used by the report form and the work order form.
   It is the same picker every other field on these forms uses, so it
   looks like one of them and not like something bolted on. */
export function apprSelectHtml(cur, onpick, id) {
  const v = apprOf({ approval: cur });
  /* An approval already granted is not the inspector's to take back. They
     see what it is; changing it is the approver's business. */
  if (v === APPR_APPROVED && !apprCanApprove())
    return (
      <>
        {apprPill(v)}
        <div className="hint" style={{ marginTop: '4px' }}>
          Approved on the live system. Only your HOD can change this.
        </div>
      </>
    );
  const opts = apprOptions().slice();
  if (opts.indexOf(v) < 0) opts.push(v);
  /* The picker shows and returns the words. Handing it the key while
     its options were the words made it keep the key as a choice of
     its own, and In Process came up twice. */
  return selx(
    id || 'appr-pick',
    apprLabel(v),
    opts.map(apprLabel),
    (lbl) => {
      const k = APPROVALS.find((x) => apprLabel(x) === lbl);
      if (k) onpick(k);
    },
    '',
    true,
  );
}
/* A record that has been released is not edited by accident. One rule for
   a report and for a work order, because an inspector should not have to
   remember two. */
export function apprLocked(rec) {
  return apprOf(rec) !== APPR_INPROC;
}
/* Forms show the words; records keep the key. This takes either. */
export function apprFromLabel(v) {
  if (APPROVALS.indexOf(v) >= 0) return v;
  const k = APPROVALS.find((x) => APPR_LABEL[x] === v);
  return k || APPR_INPROC;
}
// Fixed company location list for Stock Transactions' From/To dropdowns —
// branch offices + rig/site countries stock actually moves between.
// Filled from the shared locations list (see jobLocApply below); these are only the fallback before it has loaded.
export const STOCK_LOCATIONS = ['Karachi', 'Islamabad', 'Dubai', 'Abu Dhabi', 'Kuwait', 'Oman'];

/* Other files change these through here: an import is read-only. */
export function set_APPR_IS_HOD(v) {
  return (APPR_IS_HOD = v);
}
