import { show } from '../../ui/show.jsx';
import { closeModal, openModal } from './storage.jsx';
import { APPR_APPROVED, APPR_INPROC, apprLabel, apprLocked, apprOf, apprPill } from './approval.jsx';
import { isAdmin } from './masterData.jsx';

/* Said once, at the top, in the words an inspector would use. */
export function apprBarHtml(rec) {
  const a = apprOf(rec);
  if (a === APPR_INPROC) return '';
  return (
    <div className="appr-bar">
      {apprPill(a)}
      <span>
        {a === APPR_APPROVED
          ? 'Approved on the live system. This report is closed to editing.'
          : 'Released for approval, so it is closed to editing. To correct it, ' + 'set Approval back to In Process.'}
      </span>
    </div>
  );
}
/* Clicking Open on a closed document used to land you in a form that
   swallowed every keystroke without a word. The reason is given first,
   and then it opens anyway: reading and printing a released report is
   the ordinary thing to want, and setting one back to In Process is
   done on the form itself. */
export let APPR_LOCK_BACK = null;
// a dead end is only a dead end if nobody says who holds the key
export function apprLockAsk(rec, what, go, back) {
  if (!apprLocked(rec)) {
    go();
    return;
  }
  const a = apprOf(rec);
  /* Undoing a release is an administrator's act, whatever the state. An
     inspector who could take their own report back out of approval
     could edit one the office has already been told is finished, which
     is the thing this whole gate exists to stop. */
  APPR_LOCK_BACK = back && isAdmin() ? back : null;
  document.getElementById('apprlock-title').textContent = apprLabel(a);
  show(
    document.getElementById('apprlock-body'),
    <>
      <div className="appr-bar">
        {apprPill(a)}
        <span>
          {'This '}
          {what}
          {' is '}
          {apprLabel(a).toLowerCase()}, so it is closed to editing.
        </span>
      </div>
      <p style={{ margin: '12px 0 0', fontSize: '13px', lineHeight: '1.6' }}>
        {a === APPR_APPROVED
          ? 'It has been accepted on the live system and cannot be changed as it stands. '
          : 'It cannot be changed while it is waiting. '}
        {APPR_LOCK_BACK
          ? 'Set it back to In Process to correct it, and release it again ' + 'when it is right.'
          : 'Only an Administrator can set it back to In Process.'}
      </p>
      <p className="hint" style={{ margin: '10px 0 0' }}>
        The ↓ PDF and Print buttons on its line still work.
      </p>
    </>,
  );
  const b = document.getElementById('apprlock-back');
  if (b) b.style.display = APPR_LOCK_BACK ? '' : 'none';
  openModal('apprlockmodal');
}
export function apprLockBack() {
  closeModal('apprlockmodal');
  const back = APPR_LOCK_BACK;
  APPR_LOCK_BACK = null;
  if (back) back();
}
