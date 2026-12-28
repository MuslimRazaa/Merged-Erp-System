import { str } from '../../ui/dom.js';
import { esc, toast } from '../core/storage.jsx';
import { SESSION } from '../core/auth.js';
import { coll } from '../crm/services.jsx';
import { selx } from '../core/searchSelect.jsx';
import { IR } from './reportSchemas.jsx';
import { IRT_FORM_LIST } from './entryCard.jsx';
import { irtDateKeys } from './specimens.js';
import { WOF_KEYS, wofApply, wofNumbers, wofValues } from './workOrderFill.js';
import { render } from '../core/router.jsx';

/* ================================================================
   ALLOCATION OF WORK ORDER

   An administrator allocates a run of work order numbers to an
   inspector; the inspector's Work Orders form then offers those
   numbers instead of an empty box to type one into.
   ================================================================ */
/* A range wide enough to be a mistake is not expanded into a list.
   Somebody who means 9000 to 9005 and types 9000 to 90050 should get
   told, not handed ninety thousand options. */
export const WO_ALLOC_MAX = 2000;

/* The numbers one row covers. A row that cannot be read as a range gives
   none: a To below its From is a typo, and guessing which of the two was
   meant would hand somebody numbers nobody allocated.

   MODULES.woalloc.rule refuses such a row at the save, so this should not
   meet one written here. It still guards, because a row can arrive from
   another machine, or from before that rule existed. */
export function woAllocRange(r) {
  const from = parseInt(r && r.from, 10),
    to = parseInt(r && r.to, 10);
  if (!(from > 0)) return [];
  if (to > 0 && to < from) return [];
  const last = to > 0 ? to : from;
  if (last - from + 1 > WO_ALLOC_MAX) return [];
  const out = [];
  for (let n = from; n <= last; n++) out.push(String(n));
  return out;
}
/* The rows addressed to whoever is signed in. An allocation names its
   inspector by name, the way every other form on here names a person,
   so that is what is matched - against the name this session signed in
   with. */
export function woAllocMine() {
  const me = String((typeof SESSION !== 'undefined' && SESSION && SESSION.name) || '')
    .trim()
    .toLowerCase();
  if (!me) return [];
  return coll('woalloc').filter(
    (r) =>
      String(r.insp || '')
        .trim()
        .toLowerCase() === me,
  );
}
/* Every number allocated to this person, in order and without repeats -
   two overlapping allocations are one number, not two. */
export function woAllocNumbers() {
  const seen = new Set();
  woAllocMine().forEach((r) => woAllocRange(r).forEach((n) => seen.add(n)));
  return [...seen].sort((a, b) => +a - +b);
}
/* Why the number cannot just be typed, in words that say whose job it is
   to fix it. An inspector cannot allocate to themselves, so telling them
   to would be no help at all. */
export function woAllocWhy() {
  return woAllocNumbers().length
    ? 'Pick one of the numbers allocated to you.'
    : 'No work order numbers are allocated to you \u2014 an administrator sets ' +
        'these under Inspection \u203a Allocation Of Work Order.';
}
/* What is left to use, plus whatever this record is already filed under.

   A number already on a work order is not offered again, or the list
   would quietly invite two work orders with the same number. The record
   being edited is the exception: without it, opening an old work order
   to correct a date would show its number as blank and save it away. */
export function woAllocFree(cur) {
  const used = new Set(
    coll('workorders')
      .map((w) => String(w.no || '').trim())
      .filter(Boolean),
  );
  const mine = String(cur == null ? '' : cur).trim();
  const opts = woAllocNumbers().filter((n) => n === mine || !used.has(n));
  if (mine && opts.indexOf(mine) < 0) opts.unshift(mine);
  return opts;
}

/* Which boxes the work order answers. Customer, Location, Sub Location
   and Rig / Well No. are one case, not four: the work order says who the
   job was for and where it was, so the report shows that rather than
   asking again. A report naming one site and a work order naming another
   is worth nobody's time to reconcile, and a site spelled two ways is a
   site Saved Reports cannot find.

   Asked by key rather than by a role on each field, because there are
   sixty-eight descriptors and tagging them one at a time is how one
   gets missed. */
export function wofOwns(k) {
  return (
    WOF_KEYS.client.indexOf(k) >= 0 ||
    WOF_KEYS.loc.indexOf(k) >= 0 ||
    WOF_KEYS.subloc.indexOf(k) >= 0 ||
    WOF_KEYS.rigwell.indexOf(k) >= 0
  );
}
/* One of those boxes, shown rather than offered. The work order above is
   the only place it can be changed, so a blank one has to say which of
   the two things is missing: the work order, or this box on it. */
export function wofWoBox(label, val, id) {
  const v = String(val == null ? '' : val).trim();
  /* Nothing is said about a box the work order left blank. There was a line
     here naming the work order and where to go and fill it in; it was asked
     for and then asked to go, so it is gone. The box is still read-only and
     still says where its value comes from, on hover.

     The other line stays. With no work order chosen yet every one of these
     boxes is blank at once, and saying nothing there would leave a form of
     empty boxes with no way into it. */
  const none = v ? false : !irRecHeader(IR).wo;
  return (
    <div className={`field${v ? ' autofill' : ''}`}>
      <label>{label}</label>
      <input id={id ? id : undefined} defaultValue={str(v)} readOnly title="Comes from the work order" />
      {none ? (
        <div className="hint" style={{ marginTop: '4px' }}>
          Pick the work order above.
        </div>
      ) : null}
    </div>
  );
}
/* The control every format uses for its Work Order box. Picking one is
   what fills the rest in, so this is the only place that has to be got
   right. */
export function wofPickHtml(cur, id) {
  return selx(
    id,
    String(cur == null ? '' : cur),
    wofNumbers(),
    (v) => {
      wofPick(v);
    },
    '— choose —',
    true,
  );
}
export function wofPick(no) {
  const moved = wofApply(no);
  const v = wofValues(no);
  if (!v) {
    render();
    return;
  }
  toast(
    'Work order ' +
      v.wo +
      (v.client ? ' — ' + v.client : '') +
      (v.loc ? ', ' + v.loc : '') +
      '. ' +
      moved +
      ' field' +
      (moved === 1 ? '' : 's') +
      ' filled in.',
    'ok',
  );
  render();
}
export function irRecHeader(r) {
  r = r || {};
  const f = r.fields || {};
  const first = (...v) => {
    for (const x of v) if (x != null && String(x).trim() !== '') return String(x).trim();
    return '';
  };
  const m = r.mpi || {},
    u = r.ut || {},
    dp = r.dp || {};
  // a certified sheet's own bag, found by the form it was written on
  const t = (typeof IRT_FORM_LIST !== 'undefined' ? IRT_FORM_LIST : []).find((x) => x.type === r.type);
  const bag = (t && r.irt && r.irt[t.key] && r.irt[t.key].f) || {};
  const cf = (r.cal && r.cal.f) || {};
  return {
    client: first(f.client, m.client, u.client, dp.customer, bag.client, bag.jobCustomer, cf.customer),
    // FM-IR-19 asks where the tubing was used rather than where it was
    // inspected, and that is its location
    loc: first(f.loc, m.location, u.location, dp.location, bag.location, bag.usedAt, cf.location),
    wo: first(f.wo, m.wo, u.wo, dp.workOrderNum, bag.wo, cf.wo),
    date: first(
      f.date,
      m.dateOfInsp,
      m.dateOfWork,
      u.inspDate,
      dp.dateOfWork,
      ...irtDateKeys(t).map((k) => bag[k]),
      cf.calibrated,
    ),
    // the day it was filed, which is what a report with no date on it is
    // still findable by
    filed: String(r.savedAt || '').slice(0, 10),
  };
}
