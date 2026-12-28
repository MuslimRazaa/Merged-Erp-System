import { str } from '../../ui/dom.js';
import { toast } from '../core/storage.jsx';
import { selx } from '../core/searchSelect.jsx';
import { IR } from './reportSchemas.jsx';
import { IRT_FORM_LIST } from './entryCard.jsx';
import { irtDateKeys } from './specimens.js';
import { WOF_KEYS, wofApply, wofNumbers, wofValues } from './workOrderFill.js';
import { render } from '../core/router.jsx';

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
