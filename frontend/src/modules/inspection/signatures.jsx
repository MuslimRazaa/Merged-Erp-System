import { str } from '../../ui/dom.js';
import { lsDel, lsGet, lsSet } from '../core/storage.jsx';
import { route } from '../core/navigation.js';
import { pbImg } from '../core/auth.js';
import { evFetchBlob } from '../hr/employeeView.jsx';
import { coll } from '../crm/services.jsx';
import { IR } from './reportSchemas.jsx';
import { irNextReportNo } from './report.jsx';
import { dropsPart } from './dropsPack.js';
import { IRT_FORM_LIST } from './entryCard.jsx';
import { irSave } from './criteria.jsx';
import { IR_IMG_DPI, mtePickOpen } from './equipmentPicker.jsx';
import { render } from '../core/router.jsx';

/* Left-aligned where the sheet's table puts it, shrunk until it fits the
   cell, and only cut if it will not go even at the smallest size these
   sheets are still readable at. */
/* ================================================================
   SIGNATURE STAMPS

   One picture filed against one name, printed wherever that name is
   signed on a report.
   ================================================================ */

/* How tall a stamp prints, and how far its foot sits above the line
   the name is printed on. Thirteen points is about four millimetres,
   which is a signature on a form rather than a signature on a cheque.
   Both are here, in one place, because settling them means looking at
   a printed sheet and nudging a number. */
export const SIGN_H = 13,
  SIGN_RISE = 11;
/* Who this name is, in the employee list both the report and the
   employees screen read from. Matched without capitals or surrounding
   spaces, because one of the two has been typed over before now. */
export function signEmp(name) {
  const n = String(name == null ? '' : name)
    .trim()
    .toLowerCase();
  if (!n) return null;
  return (
    coll('employees').find(
      (x) =>
        String(x.name || '')
          .trim()
          .toLowerCase() === n,
    ) || null
  );
}
/* The id the files are filed under. The employees screen uploads them
   against the ISO/LMS row's own id, not the employee number, and that
   is the id the route takes. */
export function signEmpId(name) {
  const e = signEmp(name);
  return e && e.isoId ? String(e.isoId) : '';
}
/* Where a fetched mark waits. Kept per person and per kind, in this
   browser as well as in memory, because the rig has no connection and
   the printing cannot wait for one. */
export const SIGN_MARKS = {};
export function signKey(id, kind) {
  return 'empmark_' + kind + '_' + id;
}
/* How long a mark in hand is taken on trust. A signature replaced on
   the employees screen has to reach the reports, and nothing tells this
   browser that it changed; so it is looked at again once a day, while
   the one in hand goes on printing in the meantime - which is what a
   machine with no connection needs. */
export const SIGN_FRESH_MS = 864e5;
/* A 'nothing on file' answer is held for minutes, not a day. Somebody
   adds a signature on the employees screen and prints a report straight
   afterwards - that is the whole of the workflow - and a day-old no
   would mean it did not appear until tomorrow. The cost of being wrong
   the other way is one 404 every few minutes. */
export const SIGN_MISS_MS = 3e5;
export function signStamped(id, kind) {
  return +lsGet(signKey(id, kind) + '_at', 0) || 0;
}
export function signStale(id, kind) {
  const age = Date.now() - signStamped(id, kind);
  return age > (signCached(id, kind) ? SIGN_FRESH_MS : SIGN_MISS_MS);
}
/* Forget what is in hand for one person, so the next print asks again.
   Used where this browser is the one that changed it - the employees
   screen - because there the answer is known to be out of date now and
   not in five minutes. */
export function signForget(isoId) {
  ['sign', 'stamp'].forEach((kind) => {
    const k = signKey(isoId, kind);
    delete SIGN_MARKS[k];
    lsDel(k);
    lsDel(k + '_at');
  });
}
export function signCached(id, kind) {
  const k = signKey(id, kind);
  if (SIGN_MARKS[k] !== undefined) return SIGN_MARKS[k];
  const v = lsGet(k, null);
  SIGN_MARKS[k] = typeof v === 'string' && /^data:image\//.test(v) ? v : '';
  return SIGN_MARKS[k];
}
/* What prints. Reads what is in hand and nothing else - no fetching,
   no waiting - because every caller is in the middle of drawing a page.
   signWarm is what puts it in hand. */
export function signOf(name, kind) {
  const id = signEmpId(name);
  return id ? signCached(id, kind || 'sign') : '';
}
/* Fetch one and keep it. The file is a background-removed PNG and the
   PDF writer embeds JPEG only, so it is laid on white here, once, and
   kept that way - white being what a signature on paper sits on.

   A person with none on file is remembered as having none, so twenty
   reports do not each ask the server again. */
export const SIGN_PATHS = { sign: 'signature', stamp: 'stamp' };
export async function signFetch(id, kind, force) {
  const k = signKey(id, kind);
  if (!force) {
    if (SIGN_MARKS[k] !== undefined && SIGN_MARKS[k] !== '') return SIGN_MARKS[k];
    if (lsGet(k, null) !== null) return signCached(id, kind);
  }
  let blob = null;
  try {
    blob = await evFetchBlob('/api/employee-files/' + encodeURIComponent(id) + '/' + SIGN_PATHS[kind]);
  } catch (e) {
    /* Not there is an answer and worth keeping; no connection is not,
       and must not be written down as 'this person has no signature'. */
    if (/no (signature|stamp)/i.test(e.message || '')) {
      SIGN_MARKS[k] = '';
      lsSet(k, '');
      lsSet(k + '_at', Date.now());
    }
    return '';
  }
  const out = await signFlatten(blob);
  SIGN_MARKS[k] = out;
  try {
    lsSet(k, out);
    lsSet(k + '_at', Date.now());
  } catch (e) {
    /* over quota: it still prints this session */
  }
  return out;
}
export function signFlatten(blob) {
  return new Promise((ok) => {
    const url = URL.createObjectURL(blob),
      img = new Image();
    img.onload = () => {
      const w = Math.max(1, Math.min(img.width, SIGN_MAX_W));
      const h = Math.max(1, Math.round((img.height * w) / img.width));
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const cx = cv.getContext('2d');
      cx.imageSmoothingEnabled = true;
      cx.imageSmoothingQuality = 'high';
      cx.fillStyle = '#fff';
      cx.fillRect(0, 0, w, h);
      cx.drawImage(img, 0, 0, w, h);
      let out = '';
      try {
        out = cv.toDataURL('image/jpeg', 0.92);
      } catch (e) {}
      URL.revokeObjectURL(url);
      ok(out);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      ok('');
    };
    img.src = url;
  });
}
/* Put the marks of these people in hand, so that whatever is printed
   next has them. Called before a report is drawn and when the form
   shows a name; it costs nothing once they are cached. */
export async function signWarm(names) {
  const ids = [...new Set((names || []).map(signEmpId).filter(Boolean))];
  let got = 0;
  for (const id of ids)
    for (const kind of ['sign', 'stamp']) {
      /* Asked again when the answer in hand is a day old - and that
         includes an answer of 'none'. A signature added this morning to
         somebody this browser once found nothing for has to reach the
         reports; before this, 'none' was remembered for good. */
      if (!signStale(id, kind)) continue;
      const had = signCached(id, kind);
      if ((await signFetch(id, kind, true)) !== had) got++;
    }
  return got;
}
/* The two names a report prints. */
export function signNames(rec) {
  const f = (rec || IR || {}).fields || {};
  /* a calibration certificate has a third signatory, picked on its card */
  const ap = (((rec || IR || {}).cal || {}).f || {}).appr;
  return [f.insp, f.rev_by, ap].filter(Boolean);
}
/* Asked for by the form and by every print path. Never awaited by the
   drawing itself - it cannot be - so a mark fetched for the first time
   lands on the next press, and on every one after that. */
/* The form says under the name whether a signature will print, and that
   reads the cache - so the first fetch has to put the answer on screen.
   Only when something actually arrived, or this becomes a render that
   renders itself. */
export function signWarmOpen() {
  signWarm(signNames(IR))
    .then((got) => {
      if (got && route === 'insp_report') render();
    })
    .catch(() => {});
}
export const SIGN_MAX_W = 600;
/* Draws it standing on a line: x is the left edge, baseY the line it
   stands on, h how tall it may be. The width follows from the picture's
   own shape, so a signature is not stretched into a smear, and is
   capped so it cannot run into what is printed beside it.

   Returns whether anything was drawn, so a caller can tell a stamp
   that printed from no stamp on file. */
/* Both marks a person has, where their name is signed: the signature
   standing on the line, and the stamp immediately beside it on the same
   line. Either may be missing and the other still prints.

   Side by side rather than one over the other, because a stamp laid over
   a signature hides the signature - and because what is above a name on
   these sheets is blank, while what is beside it is the next box along,
   so the room they share is the room the sheet rules for the name. */
/* How tall the pair can stand and both still go in the width given. A box
   too narrow for a signature and a stamp side by side at full height had
   the signature fill it and the stamp left out - FM-IR-68's Signature/Stamp
   box printed a signature and nothing else. Both a little smaller is what
   the box asks for; half height is the floor. */
export function signFitBoth(doc, name, h, maxW, gap) {
  if (!(maxW > 0)) return h;
  const sw = signWidth(doc, name, h, 0, 'sign'),
    st = signWidth(doc, name, h, 0, 'stamp');
  if (!sw || !st || sw + gap + st <= maxW) return h;
  return Math.max(h * 0.5, (h * (maxW - gap)) / (sw + st));
}
export function signMarks(doc, name, x, baseY, h, maxW) {
  const gap = 4;
  h = signFitBoth(doc, name, h, maxW, gap);
  const w = signWidth(doc, name, h, maxW, 'sign');
  let drew = false;
  if (w) drew = signStamp(doc, name, x, baseY, h, maxW, 'sign');
  const used = w ? w + gap : 0,
    room = (maxW > 0 ? maxW : 200) - used;
  if (room > 8 && signStamp(doc, name, x + used, baseY, h, room, 'stamp')) drew = true;
  return drew;
}
/* The pair, centred on x rather than starting at it, for a sheet that
   centres the name in its cell. */
export function signMarksMid(doc, name, cx, baseY, h, maxW) {
  /* Made smaller to fit, it stays in the middle of the room it was given. */
  const h0 = h;
  h = signFitBoth(doc, name, h, maxW, 4);
  baseY += (h0 - h) / 2;
  const sw = signWidth(doc, name, h, maxW, 'sign');
  const rest = (maxW > 0 ? maxW : 200) - (sw ? sw + 4 : 0);
  const st = rest > 8 ? signWidth(doc, name, h, rest, 'stamp') : 0;
  const all = sw + (sw && st ? 4 : 0) + st;
  if (!all) return false;
  return signMarks(doc, name, cx - all / 2, baseY, h, maxW);
}
/* The same thing centred on x rather than starting at it, for a sheet
   that centres the name in a cell. */
export function signStampMid(doc, name, cx, baseY, h, maxW, kind) {
  const w = signWidth(doc, name, h, maxW, kind);
  if (!w) return false;
  return signStamp(doc, name, cx - w / 2, baseY, h, maxW, kind);
}
/* How wide the stamp will come out at this height: its own shape,
   capped. Worked out on its own so a caller that has to place it can
   ask before it is drawn. */
export function signWidth(doc, name, h, maxW, kind) {
  const src = signOf(name, kind);
  if (!src) return 0;
  let iw = 0,
    ih = 0;
  try {
    [iw, ih] = doc.parseJpegDims(atob(src.split(',')[1]));
  } catch (e) {}
  const ar = iw > 0 && ih > 0 ? iw / ih : 3;
  return Math.min(h * ar, maxW > 0 ? maxW : h * ar);
}
export function signStamp(doc, name, x, baseY, h, maxW, kind) {
  const src = signOf(name, kind);
  if (!src) return false;
  let iw = 0,
    ih = 0;
  try {
    [iw, ih] = doc.parseJpegDims(atob(src.split(',')[1]));
  } catch (e) {}
  const ar = iw > 0 && ih > 0 ? iw / ih : 3;
  let hh = h,
    ww = hh * ar;
  if (maxW > 0 && ww > maxW) {
    ww = maxW;
    hh = ww / ar;
  }
  doc.imageAt(src, x, baseY, ww, hh);
  return true;
}
export function cellText(doc, x, y, v, size, w) {
  let sz = size;
  while (sz > size * 0.6 && doc.twx(v, sz, true) > w) sz -= 0.2;
  /* Only if it still will not go, and then cut by measuring rather than by
     counting letters - doc.fit allows half an em a character, which is far
     too mean for lower case and threw away words that would have fitted. */
  if (doc.twx(v, sz, true) > w) {
    while (v.length > 1 && doc.twx(v + '…', sz, true) > w) v = v.slice(0, -1);
    v += '…';
  }
  doc.text(x, y, v, sz, true);
}
/* Sheets whose signature and stamp go UNDER the name's rule instead of
   over the name: [x0, x1, rule y, height, (marks x0, x1)] for the inspector, then the
   reviewer. FM-IR-06, -11, -16, -17, -20, -60, -64 and -65 have the free room below each line, and over the name
   the pair ran into the line above. Typed, not generated: gensign.js does
   not know about it. */
export const IRT_NAME_BIG = 10.5;
export const IRT_SIGN_BELOW = {
  DC: [
    [752.4, 931.65, 194.2, 24],
    [749.3, 928.55, 121.15, 24],
  ],
  C17: [
    [752.4, 931.65, 196.2, 24],
    [760.3, 939.55, 118.95, 24],
  ],
  C60: [
    [752.4, 931.65, 193.2, 24],
    [754.45, 933.7, 119.95, 24],
  ],
  C16: [
    [832.75, 988.65, 194.05, 24],
    [834.65, 990.55, 124.15, 24],
  ],
  HW: [
    [719.4, 898.65, 194.2, 24],
    [722.3, 901.55, 126.7, 24],
  ],
  CT: [
    [457.1, 577.1, 261.35, 30, 395, 595],
    [671.8, 787.7, 259.1, 30, 600, 805],
  ],
  // FM-IR-65 prints its labels under the rules, so the marks go under the
  // labels: the 'rule y' here is the line they hang from, 169
  LG: [
    [443.5, 585.5, 169, 27, 425, 588],
    [31, 177, 169, 27, 24, 205],
  ],
  // FM-IR-64's signer box, split into two equal rows (the divider moved
  // from 246.25 to 224.58): name at the foot of each, marks above it
  LP: [
    [409.5, 591, 264.5, 21],
    [409.5, 591, 224.58, 21],
  ],
};
export let IRT_FORMS;
export function irtFor(type) {
  for (let i = 0; i < IRT_FORMS.length; i++) if (IRT_FORMS[i].type === (type || IR.type)) return IRT_FORMS[i];
  return null;
}
export function irtF(form) {
  const t = form || irtFor();
  if (!t) return { eq: [], cons: [], ticks: {}, marks: {}, rows: [{}], sum: {}, f: {} };
  if (!IR.irt) IR.irt = {};
  if (!IR.irt[t.key]) IR.irt[t.key] = {};
  const b = IR.irt[t.key];
  if (!b.f) b.f = {};
  if (!b.ticks) b.ticks = {};
  if (!b.marks) b.marks = {};
  if (!b.sum) b.sum = {};
  if (!b.opt) b.opt = {};
  (t.limits || []).forEach((L) => {
    if (!b[L.key]) b[L.key] = {};
  });
  if (!b.eq) b.eq = [];
  if (!b.cons) b.cons = [];
  if (!b.rows || !b.rows.length) b.rows = [{}];
  return b;
}
/* How many M&TE slots and consumable rows the sheet itself has room for —
   the entry form never offers more than will print. */
/* Most sheets rule the same three equipment columns, so a descriptor only
   lists them when its sheet rules something else. */
export const IRT_EQ_COLS = [
  ['equipment', 'Equipment', '', 0],
  ['sn', 'SN', '', 1],
  // the sheets rule three boxes: the name, the serial, the due date.
  // The calibration date has no box on any of them, so it is held
  // against the report and not printed (box:null).
  ['cal', 'Cal. date', 'date', null],
  ['due', 'Calib due', 'date', 2],
];
/* The sheet's pre-printed instruments, filled in from the M&TE card.

   Only for a sheet whose equipment block is the paper's own list of names
   (FM-IR-70): the card holds the register, and each of the sheet's names
   takes the serial and due date of the register row that is that
   instrument.

   Matched on the words that carry the meaning, so "Vernier caliper" on the
   register answers "Vernier Calliper" on the paper, and a tape measure
   entered as "Measuring tape, 30 m" still answers "Measuring Tape". A name
   with nothing to match stays empty: a blank box is a sheet that does not
   say, and a guessed one is a sheet that lies. */
export function irtEqWords(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/calliper/g, 'caliper') // both spellings are in use
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((w) => w.length > 2 && ['the', 'and', 'for', 'with', 'meter', 'metre'].indexOf(w) < 0);
}
export function irtEqMatch(label, rows) {
  const want = irtEqWords(label);
  if (!want.length) return null;
  let best = null,
    score = 0;
  rows.forEach((r) => {
    if (!r) return;
    const have = irtEqWords((r.desc || '') + ' ' + (r.id || ''));
    const n = want.filter((w) => have.indexOf(w) >= 0).length;
    // every word of the sheet's name has to be there, or the longer part of
    // it - "steel ruler" must not be answered by "steel tape"
    if (n > score && n >= Math.max(1, want.length - (want.length > 2 ? 1 : 0))) {
      score = n;
      best = r;
    }
  });
  return best;
}
/* The rows the sheet prints, filled from the M&TE card.

   Two sorts of sheet ask for this. FM-IR-70's blank prints its six
   instruments itself and rules only a serial and a due date against each, so
   its rows are those six names, each taking the register row that is that
   instrument. The fishing-tool sheets have had their standing list removed
   and own the whole row, so theirs are simply what was picked, in order. */
export function irtEqShared(t) {
  const rows = (IR.eq || []).filter(Boolean);
  if (!t.eq.fixed) {
    /* Keyed by the sheet's own column names, which are not the same on every
       sheet - the fishing-tool blanks call the instrument "name" where the
       others call it "equipment" - so each value is put where that sheet's
       column for it says, by the box it prints in.

       The column is as narrow as the names the blank used to print in it,
       "AC Yoke" or "UV Light Meter", so what goes in is the instrument
       alone. The card writes its description as "<instrument> — <make>";
       the make belongs on the register, not in a 42-point box. */
    const cols = irtEqCols(t);
    const keyFor = (box) => {
      const c = cols.find((c, ci) => (c.length > 3 ? c[3] : ci) === box);
      return c && c[0];
    };
    const kName = keyFor(0),
      kSn = keyFor(1),
      kDue = keyFor(2);
    return rows.map((r) => {
      const o = { cal: r.cal || '' };
      if (kName) o[kName] = String(r.desc || r.id || '').split(' — ')[0];
      if (kSn) o[kSn] = r.sn || '';
      if (kDue) o[kDue] = r.due || '';
      return o;
    });
  }
  return t.eq.fixed.map((label) => {
    const r = irtEqMatch(label, rows);
    return r ? { equipment: label, sn: r.sn || '', cal: r.cal || '', due: r.due || '' } : { equipment: label };
  });
}
/* What the card could not find a place for, so the page can say so. */
export function irtEqUnplaced(t) {
  // a sheet that owns the whole row prints as many as it rules slots, so
  // what it cannot take is whatever is past the end
  if (!t.eq.fixed) return (IR.eq || []).filter(Boolean).slice(irtEqMax(t));
  const used = {};
  (t.eq.fixed || []).forEach((label) => {
    const r = irtEqMatch(label, IR.eq || []);
    if (r) used[r.sn || r.desc] = 1;
  });
  return (IR.eq || []).filter((r) => r && !used[r.sn || r.desc]);
}
export function irtEqCols(t) {
  return t.eq.cols || IRT_EQ_COLS;
}
export function irtEqMax(t) {
  return t.eq.fixed ? t.eq.fixed.length : t.eq.rows.length * t.eq.sides.length;
}
export function irtConsMax(t) {
  return t.cons.rows.length;
}
// how many lines the report may carry; the sheet's own rows are how many
// of them fit on one page
/* How many lines the sheet rules on one page. That is all the number
   in the descriptor ever was: not a limit on the job, a limit on the
   paper. A sheet that rules none - one certificate to a line - takes
   one line a page. */
export function irtPerPage(t) {
  return Math.max(1, (t.rowY || []).length);
}
/* Which lines land on which page. One function, so what the card says
   about the break and what the PDF does are the same decision.

   A line carrying a picture ends its page: the picture is printed in
   the space the rest of the lines would have used. */
export function irtPages(t, rows) {
  const all = t.cols.length ? (rows || irtF(t).rows || []).filter((r) => r && irtRowFilled(r)) : [];
  const per = irtPerPage(t);
  const pages = [];
  let cur = [];
  all.forEach((r) => {
    cur.push(r);
    if (t.perCert || r.img || cur.length >= per) {
      pages.push(cur);
      cur = [];
    }
  });
  if (cur.length || !pages.length) pages.push(cur);
  return pages;
}
/* Has anything been written on this line?

   A picture counts. A key beginning with an underscore does not: those
   are the app's own marks on the line - _failed, set by the DROPS card -
   and a tick is not something to print a page for. */
export function irtRowFilled(r) {
  if (!r) return false;
  if (r.img) return true;
  return Object.keys(r).some((k) => k !== 'img' && k.charAt(0) !== '_' && r[k]);
}
export function irtSet(k, v) {
  irtF().f[k] = v;
  irSave();
}
export function irtSetSum(k, v) {
  irtF().sum[k] = v;
  irSave();
}
export function irtSetLimit(row, k, v) {
  const b = irtF();
  if (!b[row]) b[row] = {};
  b[row][k] = v;
  irSave();
}
/* Leaving a block off takes its columns off the entry grid and off the
   sheet; whatever was already typed into them is kept, so ticking the box
   by mistake loses nothing. */
/* The sheet a row handler is editing. A report that is one sheet has
   only one answer and irtFor gives it; a report made of several (the
   DROPS pack) has to say which, and irtRowsHtml does - it is drawing
   one sheet at a time and knows perfectly well which one. */
export function irtOf(key) {
  return (key ? dropsPart(key) : null) || irtFor();
}
export function irtSetOpt(k, on, key) {
  irtF(irtOf(key)).opt[k] = !!on;
  irSave();
  render();
}
export function irtOff(t, k) {
  return !!(irtF(t).opt || {})[k];
}
/* When a block is left off the sheet, the columns beside it take the width
   it gave back. This maps any x on the sheet - a rule, a grey panel, a heading
   or a value - into the re-laid grid. Anything inside the block that went is
   collapsed to the join, so it draws as nothing. */
export function irtReflow(t) {
  const b = irtF(t);
  const o = (t.optional || []).find((o) => (b.opt || {})[o.key] && o.reflow);
  if (!o) return null;
  const R = o.reflow,
    k = (R.growTo - R.growFrom + R.shift) / (R.growTo - R.growFrom);
  return {
    yTop: R.yTop,
    x(v) {
      if (v <= R.growFrom) return v;
      if (v <= R.growTo) return R.growFrom + (v - R.growFrom) * k;
      if (v < R.dropFrom) return v + R.shift;
      if (v <= R.dropTo) return R.dropFrom + R.shift;
      return v;
    },
    gone(v) {
      return v > R.dropFrom && v < R.dropTo;
    },
  };
}
export function irtCols(t) {
  const b = irtF(t);
  const gone = {};
  (t.optional || []).forEach((o) => {
    if ((b.opt || {})[o.key])
      o.cols.forEach((c) => {
        gone[c] = 1;
      });
  });
  return t.cols.filter((c) => !gone[c[0]]);
}
/* What a tick line holds: one option's name, or - where the line takes
   more than one - the names of all of them. Both kinds are read through
   here, so nothing else has to know which it is dealing with. */
export function irtTickOn(b, key, name) {
  const v = b.ticks[key];
  return Array.isArray(v) ? v.indexOf(name) >= 0 : v === name;
}
export function irtToggleTick(k, v) {
  const t = irtFor(),
    b = irtF(t);
  const was = b.ticks[k];
  const list = Array.isArray(was) ? was.slice() : was ? [was] : [];
  const i = list.indexOf(v);
  if (i >= 0) list.splice(i, 1);
  else list.push(v);
  b.ticks[k] = list;
  irSave();
  render();
}
export function irtSetTick(k, v) {
  const b = irtF();
  b.ticks[k] = b.ticks[k] === v ? '' : v;
  irSave();
  render();
}
/* One ruled box against each inspected item, and what the inspector puts in
   it: a tick where the item is sound, "NA" where it does not apply, or one of
   the codes the sheet's own legend lists. The codes are the legend's, in the
   order it prints them. */
export const IRT_MARK_OK = 'OK';
export const IRT_MARKS = [
  ['', '— not inspected —'],
  ['OK', 'OK — a tick in the box'],
  ['NA', 'NA — not applicable'],
  ['U', 'U — unable to access'],
  ['M', 'M — missing'],
  ['X1', 'X1 — requires immediate attention'],
  ['X2', 'X2 — requires attention next move'],
  ['X3', 'X3 — requires attention next maintenance'],
  ['X4', 'X4 — requires attention when convenient'],
];
export function irtSetMark(k, v) {
  const b = irtF();
  b.marks[k] = v;
  irSave();
  render();
}
/* The tick on its own. atCheck strokes a box round it, which is right where
   the engine draws the box as well; on a sheet that rules its own boxes it
   would box the tick a second time. */
export function irtTick(doc, cx, ty, sz) {
  const y = doc.h - ty - sz,
    l = cx - sz / 2;
  doc.rule(l + 1.5, y + sz * 0.55, l + sz * 0.42, y + 1.8, 1, '0 0 0');
  doc.rule(l + sz * 0.42, y + 1.8, l + sz - 1.3, y + sz - 1.3, 1, '0 0 0');
}
export function irtDrawFixedTicks(doc, ticks, H) {
  (ticks || []).forEach(([cx, yfoot, sz]) => {
    irtTick(doc, cx, H - yfoot - sz, sz);
  });
}
/* [key, label, centre x, box foot, box height, box width] - the box is the
   sheet's own, so only what goes in it is drawn. */
export function irtDrawMarks(doc, marks, b, H) {
  (marks || []).forEach((m) => {
    const v = b.marks[m[0]];
    if (!v) return;
    const h = m[4],
      w = m[5],
      sz = Math.min(h - 2.6, w - 2.6, 7.4);
    if (v === IRT_MARK_OK) irtTick(doc, m[2], H - m[3] - h + (h - sz) / 2, sz);
    else doc.atFit(m[2], H - (m[3] + 0.8), w - 2.0, v, Math.min(7, h - 2), 4.4, true);
  });
}
/* One tick against the chosen option on each line */
/* The certified sheet prints an empty box against every option and a tick
   in the one that applies, so both are drawn - unless the sheet rules the
   boxes itself, when the tick is all that is left to draw. */
export function irtDrawTicks(doc, ticks, b, H, dflt) {
  (ticks || []).forEach((tk) => {
    const on = (name) => irtTickOn(b, tk[0], name);
    // a line may rule its boxes smaller than the rest of the sheet does
    const sz = tk[4] || dflt;
    const ruled = tk[5] === 'ruled';
    tk[3].forEach((o) => {
      /* Both boxes on a line normally sit at the same height, so the line
         carries it. The stabilizer sheets do not quite manage that - one row
         has its second box four points below its first - so an option may
         give a height of its own. */
      const oy = o.length > 2 && o[2] != null ? o[2] : tk[2];
      if (ruled) {
        if (on(o[0])) irtTick(doc, o[1], H - oy - sz, sz);
      } else if (on(o[0])) doc.atCheck(o[1], H - oy - 1, sz);
      else doc.atBox(o[1], H - oy - 1, sz);
    });
  });
}
/* The same register the M&TE card picks from, for the forms that keep their
   equipment on their own bag. The picker is shared; only the adding differs,
   because a certified block has as many slots as the sheet prints and no
   more. */
export function irtImportMte() {
  if (irtFor()) mtePickOpen('irt');
}
/* Fill the empty slots, in order, and leave anything typed by hand alone.
   What did not fit is counted and reported - a row quietly dropped off a
   certificate is worse than being told the sheet is full. */
export function irtMteFill(rows) {
  const t = irtFor();
  if (!t) return { added: 0, left: rows.length };
  const b = irtF(t),
    max = irtEqMax(t);
  let added = 0,
    left = 0;
  rows.forEach((r) => {
    let i = 0;
    while (i < max && b.eq[i] && (b.eq[i].equipment || b.eq[i].sn)) i++;
    if (i >= max) {
      left++;
      return;
    }
    b.eq[i] = {
      equipment: (r.name || '') + (r.make ? ' \u2014 ' + r.make : ''),
      sn: r.sn || '',
      cal: r.caldate || '',
      due: r.due || '',
    };
    added++;
  });
  return { added: added, left: left };
}
export function irtSetEq(i, k, v) {
  const b = irtF();
  if (!b.eq[i]) b.eq[i] = {};
  b.eq[i][k] = v;
  irSave();
}
export function irtSetCons(i, k, v) {
  const b = irtF();
  if (!b.cons[i]) b.cons[i] = {};
  b.cons[i][k] = v;
  irSave();
}
export function irtSetRow(i, k, v, key) {
  const b = irtF(irtOf(key));
  if (!b.rows[i]) b.rows[i] = {};
  b.rows[i][k] = v;
  irSave();
}
/* Never refused. It used to stop at the number of lines the sheet rules
   on one page, which is a fact about the paper and not about the job -
   and the PDF has always carried the rest onto a second page. */
export function irtRowAdd(key) {
  const t = irtOf(key),
    b = irtF(t);
  b.rows.push({});
  irSave();
  render();
}
export function irtRowDel(i, key) {
  const b = irtF(irtOf(key));
  b.rows.splice(i, 1);
  if (!b.rows.length) b.rows.push({});
  irSave();
  render();
}
export function irtRowImgDel(i, key) {
  delete irtF(irtOf(key)).rows[i].img;
  irSave();
  render();
}
/* On a sheet where one line is one certificate, the pictures are of the
   piece that line certifies, so a line carries as many as the sheet rules
   boxes for - the MPI sheet's arrangement. Elsewhere a line carries one. */
export function irtRowMaxPics(t) {
  return t && t.perCert && (t.photoCells || []).length ? t.photoCells.length : 1;
}
export function irtRowPics(r) {
  if (!r) return [];
  return r.imgs && r.imgs.length ? r.imgs : r.img ? [r.img] : [];
}
export function irtRowPicDel(i, k, key) {
  const r = irtF(irtOf(key)).rows[i];
  if (r && r.imgs) {
    r.imgs.splice(k, 1);
    if (!r.imgs.length) delete r.imgs;
  }
  irSave();
  render();
}
/* Certificate number: the form's own prefix, the work order, then the report
   number in that form's own series. The employee code stays off the sheet. */
/* The certificate number. On a sheet where one line is one certificate it
   ends with the line, so a four-item report is four numbered certificates
   and not the same number on four pages. */
export function irtCertNo(t, i) {
  t = t || irtFor();
  const b = irtF(t),
    f = IR.fields || {};
  const no = t.cert + '-' + (b.f.wo || f.wo || 'WO') + '-' + (f.no || irNextReportNo());
  return t.perCert && i != null ? no + '-' + ((i | 0) + 1) : no;
}
/* One picture per inspected item, sized for the page it will be stretched
   across so it stays sharp at 100% zoom without bloating the record. */
/* A sheet that rules picture cells of its own takes the report's pictures
   there, rather than giving each line a page. */
export function irtPhotos(t) {
  const b = irtF(t);
  if (!b.photos) b.photos = [];
  return b.photos;
}
export function irtPhotoDel(i) {
  irtPhotos(irtFor()).splice(i, 1);
  irSave();
  render();
}
export function irtPhoto(i, files) {
  const file = files && files[0];
  if (!file || !file.type.startsWith('image/')) return;
  const t = irtFor(),
    cell = (t.photoCells || [])[i] || [0, 0, 160, 100];
  const img = pbImg(new Image());
  img.onload = () => {
    const boxW = cell[2] - 2,
      boxH = cell[3] - 2;
    // never invent detail: stop at the source's own width
    const w = Math.max(1, Math.min(img.width, Math.round((boxW / 72) * IR_IMG_DPI)));
    const h = Math.max(1, Math.round((w * boxH) / boxW));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const cx = cv.getContext('2d');
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, w, h);
    cx.drawImage(img, 0, 0, w, h);
    let out = cv.toDataURL('image/jpeg', 0.92);
    if (out.length > 700000) out = cv.toDataURL('image/jpeg', 0.84);
    irtPhotos(t)[i] = out;
    irSave();
    render();
  };
  img.src = URL.createObjectURL(file);
}
export function irtPhotoHtml(t) {
  /* On a sheet where one line is one certificate the boxes belong to the
     line - its pictures are of the piece it certifies - so they are
     attached there and this card would be a second way to fill the same
     boxes. The MPI sheet has never had one either. */
  if (!t.photoCells || t.perCert) return '';
  const ph = irtPhotos(t);
  return (
    <div className="card">
      <div className="card-h">
        Photographs
        <span className="sp" />
        <span className="hint" style={{ fontWeight: '400' }}>
          {ph.filter(Boolean).length}
          {' of '}
          {t.photoCells.length}
          {' — they print into the cells the sheet rules'}
        </span>
      </div>
      <div className="card-b">
        <div className="fgrid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))' }}>
          {t.photoCells.map((c, i) => (
            <div key={i} className="field">
              <label>
                {'Photo '}
                {i + 1}
              </label>
              {ph[i] ? (
                <img
                  src={ph[i]}
                  alt={`photo ${i + 1}`}
                  style={{ width: '100%', borderRadius: '4px', border: '1px solid var(--line)' }}
                />
              ) : null}
              <div style={{ marginTop: '4px', whiteSpace: 'nowrap' }}>
                <button className="btn ghost small" onClick={() => document.getElementById(`irt-ph-${str(i)}`).click()}>
                  {'▣ '}
                  {ph[i] ? 'Replace' : 'Add'}
                </button>
                <input
                  type="file"
                  id={`irt-ph-${i}`}
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={(event) => irtPhoto(i, event.currentTarget.files)}
                />
                {ph[i] ? (
                  <button className="del" title="Remove" onClick={() => irtPhotoDel(i)}>
                    ⌫
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
export function irtRowImg(i, files, key) {
  const t = irtOf(key);
  const many = irtRowMaxPics(t) > 1;
  if (many) {
    irtRowImgs(i, files, key);
    return;
  }
  const file = files && files[0];
  if (!file || !file.type.startsWith('image/')) return;
  const img = pbImg(new Image());
  img.onload = () => {
    const boxW = t.grid[1] - t.grid[0],
      boxH = t.rowY[0] - t.rowY[t.rowY.length - 1] + t.rowSize * 2;
    const w = Math.max(1, Math.min(img.width, Math.round((boxW / 72) * IR_IMG_DPI)));
    const h = Math.max(1, Math.round(w * Math.min(img.height / img.width, (boxH / boxW) * 2.4)));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const cx = cv.getContext('2d');
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.fillStyle = '#fff';
    cx.fillRect(0, 0, w, h);
    cx.drawImage(img, 0, 0, w, h);
    let out = cv.toDataURL('image/jpeg', 0.92);
    if (out.length > 900000) out = cv.toDataURL('image/jpeg', 0.84);
    irtSetRow(i, 'img', out);
    render();
  };
  img.src = URL.createObjectURL(file);
}
/* Several pictures on one line, each resampled to the box it will print
   in at 300 dpi - the same as the MPI sheet does with its row photographs. */
export function irtRowImgs(i, files, key) {
  const t = irtOf(key),
    b = irtF(t),
    row = b.rows[i];
  if (!row) return;
  if (!row.imgs) row.imgs = irtRowPics(row).slice();
  delete row.img;
  const max = irtRowMaxPics(t),
    cell = (t.photoCells || [])[0] || [0, 0, 160, 100];
  const boxW = cell[2] - 2,
    boxH = cell[3] - 2;
  [].slice.call(files || []).forEach((f) => {
    if (!f.type.startsWith('image/') || row.imgs.length >= max) return;
    const img = pbImg(new Image());
    img.onload = () => {
      if (row.imgs.length >= max) return;
      const w = Math.max(1, Math.min(img.width, Math.round((boxW / 72) * IR_IMG_DPI)));
      const h = Math.max(1, Math.round((w * boxH) / boxW));
      const cv = document.createElement('canvas');
      cv.width = w;
      cv.height = h;
      const cx = cv.getContext('2d');
      cx.imageSmoothingEnabled = true;
      cx.imageSmoothingQuality = 'high';
      cx.fillStyle = '#fff';
      cx.fillRect(0, 0, w, h);
      cx.drawImage(img, 0, 0, w, h);
      let out = cv.toDataURL('image/jpeg', 0.92);
      if (out.length > 700000) out = cv.toDataURL('image/jpeg', 0.84);
      row.imgs.push(out);
      irSave();
      render();
    };
    img.src = URL.createObjectURL(f);
  });
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  IRT_FORMS = IRT_FORM_LIST;
}
