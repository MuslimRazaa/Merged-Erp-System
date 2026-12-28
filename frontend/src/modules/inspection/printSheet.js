import { DP_BADGES_IMG, IRT_SIGN_NAMES, IRT_SIGN_SLOTS } from './printData.js';
import { toast } from '../core/storage.jsx';
import { api, pbHold } from '../core/auth.js';
import { woDmy } from './workOrderPdf.js';
import { PdfDoc } from '../pdf/engine.js';
import { calOf, calPdf } from '../pdf/calibration.jsx';
import { dlBlob } from '../core/export.js';
import { ID_COLS, IR, irSchema, irStampEmp } from './reportSchemas.jsx';
import { irInspName, irNextReportNo, irStampDocId } from './report.jsx';
import { DP_TALLY_TYPE } from './tallySheet.jsx';
import { DP_LOGO_IMG, irPdfDrillPipeTally } from './reportScreen.jsx';
import { MPI_TYPE, irPdfMpi } from './mpiSheet.jsx';
import { UT_TYPE, irPdfUt } from './formTemplates.jsx';
import { DROPS_TYPE, dropsPdf } from './dropsPack.js';
import { cellEdge } from './entryCard.jsx';
import {
  IRT_NAME_BIG,
  IRT_SIGN_BELOW,
  SIGN_H,
  SIGN_RISE,
  cellText,
  irtCertNo,
  irtCols,
  irtDrawFixedTicks,
  irtDrawMarks,
  irtDrawTicks,
  irtEqCols,
  irtEqShared,
  irtF,
  irtFor,
  irtPages,
  irtReflow,
  irtRowPics,
  signMarks,
  signMarksMid,
  signStamp,
  signStampMid,
} from './signatures.jsx';
import { irtPendingFiles } from './filedDocuments.jsx';
import { irSave, irSummary } from './criteria.jsx';
import { IR_LIB } from './equipmentPicker.jsx';

/* One printed sheet: the template, then this report's values on top of it. */
/* ================================================================
   THE BADGE STRIP AT THE FOOT OF A SHEET

   The strip of accreditation badges was placed sheet by sheet as each
   blank was matched, and over sixty-odd sheets it drifted badly. Measured
   across the forms it ran from a sixth of the page wide to more than
   half - and on the three hand-drawn sheets it was not fitted at all but
   stretched into whatever box it was given: 45% wider than its own
   proportions on the MPI and UT sheets, 36% on the tally. Side by side on
   a desk that reads as carelessness, which is what it was.

   One rule now, and it is arithmetic rather than taste:

     Sized against the SHORT edge of the page. A sheet turned on its side
     is the same piece of paper and gets the same badge, so portrait and
     landscape of one size come out alike instead of the landscape one
     being a third larger for no reason.

     Its own proportions, always.

     Centred on the page, rising only as far as the blank allows: the
     ceiling is whatever the sheet itself prints above it, and only what
     stands IN FRONT of the strip counts. A page number in the far corner
     is not in its way, and treating it as one is what kept these footers
     small.

     And never smaller than it already was. A sheet somebody measured by
     hand against a certified blank is left alone rather than trimmed by a
     point to satisfy a formula.
   ================================================================ */
export const FOOT_SHARE = 0.6; // of the page's short edge
export const FOOT_GAP = 2; // clear of whatever the sheet prints above it
export const FOOT_FLOOR = 4; // nearest the strip may sit to the page edge
/* A cramped sheet is drawn under a transform (see irtDrawPage) while the
   strip is drawn outside it, so the sheet's own coordinates have to be
   put through that transform before they can be compared with the
   strip's. */
export function footAt(fit) {
  return fit ? { x: (v) => fit[0] * v + fit[1], y: (v) => fit[0] * v + fit[2], k: fit[0] } : { x: (v) => v, y: (v) => v, k: 1 };
}
/* The lowest thing the sheet prints that stands in front of a strip
   spanning x1..x2 and starting at y0. */
export function footCeiling(doc, y0, x1, x2, lh, lv, st, fit) {
  const t = footAt(fit);
  let c = Infinity;
  (lh || []).forEach((r) => {
    const y = t.y(r[2]),
      a = t.x(Math.min(r[0], r[1])),
      b = t.x(Math.max(r[0], r[1]));
    if (y > y0 && b > x1 && a < x2) c = Math.min(c, y);
  });
  (lv || []).forEach((r) => {
    const y = t.y(Math.min(r[1], r[2])),
      x = t.x(r[0]);
    if (y > y0 && x > x1 && x < x2) c = Math.min(c, y);
  });
  (st || []).forEach((e) => {
    const str = String(e[2] == null ? '' : e[2]),
      sz = e[3] || 9;
    let w;
    try {
      w = doc.twx(str, sz, !!e[4]) * t.k;
    } catch (err) {
      w = str.length * sz * 0.5 * t.k;
    }
    const y = t.y(e[1]),
      x = t.x(e[0]);
    if (y > y0 && x + w > x1 && x < x2) c = Math.min(c, y);
  });
  return c;
}
/* How wide the strip can be if its foot sits at y0. */
export function footWidest(doc, page, y0, ar, want, lh, lv, st, fit) {
  let w = want;
  /* Narrowing the strip can clear an obstacle and let it grow again,
     so this settles rather than solving in one step. A handful of
     passes is well past where it stops changing. */
  for (let i = 0; i < 6; i++) {
    const c = footCeiling(doc, y0, (page[0] - w) / 2, (page[0] + w) / 2, lh, lv, st, fit);
    const room = isFinite(c) ? c - FOOT_GAP - y0 : Infinity;
    const nw = Math.min(want, Math.max(0, room) * ar);
    if (!(Math.abs(nw - w) > 0.05)) return nw;
    w = nw;
  }
  return w;
}
/* The rectangle the strip actually gets.

   `box` is what the sheet was measured with. Its foot is kept where
   the strip still fits above it - on the MPI sheet that foot is
   deliberate, inside the frame - but where the measured foot leaves
   too little room the strip slides down towards the edge of the page
   instead of being made small. The UT sheet needed that: its foot was
   set at 20 while the sheet's own frame closes at 65, so a strip of
   any proper height ran straight through the frame - which is what it
   had been doing, unnoticed, because nothing was checking.

   Its size today is a floor. Where this reasoning would make a strip
   smaller than the one somebody measured by hand, the measurement
   wins. */
export function footBox(doc, src, page, box, lh, lv, st, fit) {
  let d = null;
  try {
    d = doc.parseJpegDims(atob(src.split(',')[1]));
  } catch (e) {}
  if (!d || !d[0] || !d[1]) return box; // unreadable: leave it exactly as it was
  const ar = d[0] / d[1],
    pw = page[0],
    ph = page[1];
  const now = Math.min(box[2] / d[0], box[3] / d[1]) * d[0]; // its size today, fitted
  const want = FOOT_SHARE * Math.min(pw, ph);
  /* The measured foot, and the lowest the page allows. Whichever gives
     the larger strip is the one taken - sliding down is only worth it
     where the room below is really free. */
  const tries = [box[1], FOOT_FLOOR];
  let w = 0,
    y0 = box[1];
  tries.forEach((ty) => {
    const tw = footWidest(doc, page, ty, ar, want, lh, lv, st, fit);
    if (tw > w + 0.05) {
      w = tw;
      y0 = ty;
    }
  });
  /* The floor holds a measurement in place; it does not defend a
     mistake. The UT strip was 454 wide at a foot of 20 on a sheet
     whose frame closes at 65, so it had been printing straight
     through the frame. Keeping that size would have kept the fault,
     so the floor only applies where today's strip actually fits. */
  if (!(w > 0) || w < now) {
    /* Measured against the ceiling itself, not against the ceiling
       less the gap: the gap is breathing room for a strip this is
       growing, and holding an existing one to it would trim three
       A4 sheets by a point for no reason anybody could see. */
    const c = footCeiling(doc, box[1], (pw - now) / 2, (pw + now) / 2, lh, lv, st, fit);
    const room = isFinite(c) ? c - box[1] : Infinity;
    if (now / ar <= room || !(w > 0)) {
      w = now;
      y0 = box[1];
    }
  }
  return [(pw - w) / 2, y0, w, w / ar];
}
export function irtFitImage(doc, src, box) {
  let iw = 0,
    ih = 0;
  try {
    [iw, ih] = doc.parseJpegDims(atob(src.split(',')[1]));
  } catch (e) {}
  if (!iw || !ih) {
    doc.imageAt(src, box[0], box[1], box[2], box[3]);
    return;
  }
  const k = Math.min(box[2] / iw, box[3] / ih),
    w = iw * k,
    h = ih * k;
  doc.imageAt(src, box[0] + (box[2] - w) / 2, box[1] + (box[3] - h) / 2, w, h);
}
export function irtDrawPage(doc, t, pageRows, rowOffset, pageNo, pages) {
  const b = irtF(t),
    H = t.page[1],
    RF = irtReflow(t);
  /* A blank may leave no room for our letterhead. FM-IR-14 rules its frame
     thirty points from the top of the page and fills it edge to edge, so
     there is nowhere to put the company's name or its mark. Such a sheet
     asks to be set down a little smaller: everything the sheet itself draws
     goes through this transform, and the band it frees at the top and foot
     takes the letterhead, the logo and the badge strip at their own size. */
  const fit = t.fit;
  const fitOn = () => {
    if (fit) doc.cur.ops.push('q ' + fit[0] + ' 0 0 ' + fit[0] + ' ' + fit[1] + ' ' + fit[2] + ' cm');
  };
  const fitOff = () => {
    if (fit) doc.cur.ops.push('Q');
  };
  fitOn();
  // x on the page, after any block the job left off has given its width back.
  // Only the grid re-lays: the report header above it and the totals and
  // signatures below it stay where the sheet puts them.
  let inGrid = () => false;
  const mx = (x, y) => (RF && (y == null || inGrid(y)) ? RF.x(x) : x);
  const gone = (x, y) => !!(RF && (y == null || inGrid(y)) && RF.gone(x));
  /* A sheet that rules a single item row can still carry a page of them: the
     extra rows repeat the one the sheet draws, and everything below the grid
     moves down by the same amount. `sy` is that move, applied to anything the
     grid sits above. */
  /* A sheet rules some item rows of its own (FM-IR-60 rules two, the rest
     one); only the lines beyond those need room making for them. Two ways a
     sheet makes it: it moves what is under the grid down (below set), or it
     already has the blank space and the grid grows into it (below null). */
  const S = t.stretch;
  const ruled = S ? Math.max(1, t.rowB.length - 1) : 0,
    need = S ? Math.max(0, pageRows.length - ruled) : 0,
    extra = need * (S ? S.pitch : 0);
  const shift = S && S.below != null ? extra : 0,
    grow = S && S.below == null ? extra : 0;
  // a sheet that already has the blank space needs nothing moved (below:null)
  const sy = (y) => (S && S.below != null && y <= S.below ? y - shift : y);
  const top = t.rowB[0],
    bot = t.rowB[t.rowB.length - 1],
    cut = t.rowB[Math.min(t.rowB.length - 1, Math.max(1, pageRows.length))];
  /* Most sheets rule their grid only as far as the lines in use: a tally of
     two items prints two boxes, not two and five empty ones. A printed form
     is the other way about - the DROPS sheets and the hardness record rule
     every line they have whether it is filled in or not, the way the blank
     does, so a sheet may ask for its grid to be left alone. */
  const inRows = (y) => !S && !t.fullGrid && y < top + 0.5 && y > bot - 0.5;
  if (RF) inGrid = (y) => y <= RF.yTop + 1 && y >= cut - 1;
  /* A grey header panel is painted a fraction off the rule it belongs to, as
     the sheet drew it. Widening the column would magnify that into a visible
     sliver, so each panel edge is snapped to its rule first. */
  const rulesX = RF ? [...new Set(t.lv.map((v) => v[0]))].sort((a, b) => a - b) : null;
  const snap = (x) => {
    if (!rulesX) return x;
    let best = x,
      d = 1.6;
    rulesX.forEach((v) => {
      const e = Math.abs(v - x);
      if (e < d) {
        d = e;
        best = v;
      }
    });
    return best;
  };
  /* Where the moved columns meet the ones that stayed put, a rule that has
     been mapped can land a fraction off a rule that was never moved. Snap it
     onto that rule so the join is one line, as it is everywhere else. */
  const fixedX = RF
    ? [
        ...new Set(
          t.lv
            .map((v) => v[0])
            .filter(
              (x) => !RF.gone(x) && x >= ((t.optional || []).find((o) => o.reflow) || { reflow: { dropTo: 0 } }).reflow.dropTo,
            ),
        ),
      ]
    : null;
  const joinSnap = (x) => {
    if (!fixedX) return x;
    let best = x,
      d = 1.2;
    fixedX.forEach((v) => {
      const e = Math.abs(v - x);
      if (e < d) {
        d = e;
        best = v;
      }
    });
    return best;
  };
  // a band keeps the sheet's own colour where it has one; most are the same
  // light grey and carry none
  t.fills.forEach(([x, y, w, h, col]) => {
    if (gone(x + w / 2, y)) return; // the panel behind a heading that went
    const a = mx(snap(x), y),
      b2 = mx(snap(x + w), y);
    if (b2 - a > 0.5) doc.rect(a, sy(y), b2 - a, h, col || '0.78 0.78 0.78');
  });
  // a printed line number belonging to a row that was trimmed away goes with
  // it — but only inside the grid: FM-IR-19 sets its abbreviations beside the
  // grid at the same height, and those belong to the sheet, not to a row
  // ...and so does a word the sheet sets in anything but black
  t.st.forEach(([x, y, s, sz, bo, rot, col]) => {
    if (inRows(y) && y < cut - 0.5 && x > t.grid[0] - 2 && x < t.grid[1] + 2) return;
    let ty = sy(y);
    // the form code and the page number keep their order and stay on the page
    if (S)
      (S.pin || []).forEach(([py, floor]) => {
        if (Math.abs(y - py) < 0.6) ty = Math.max(py - shift, floor);
      });
    let tx = x;
    if (RF) {
      // a heading stays centred over its column, so its middle is what moves
      const w = rot ? 0 : doc.twx(s, sz, !!bo);
      if (gone(x + w / 2, y)) return;
      tx = mx(x + w / 2, y) - w / 2;
    }
    if (rot) doc.textRot(tx, ty, s, sz, !!bo, col);
    else doc.text(tx, ty, s, sz, !!bo, col);
  });
  /* The sheet's own drawing of the tool, with the callout numbers the grid
     columns refer to - part of the certified form, not decoration.

     A panel picture is a rectangle of the sheet rendered as an image. It
     goes down after the sheet's own wording and before its rules, and both
     for the same reason - what it carries, and what it does not.

     It carries the callouts, so the template's copy of them must go under
     it: printed on top they would show through twice, a hair apart, because
     the core fonts set them a little differently from the form's own.

     It does not carry the rules that bound the cell it sits in - its edges
     land on them - so those are drawn over it. Painted last it covered them,
     and the line between the drawing and the dimensions came out broken. */
  if (t.diag)
    t.diag.forEach(function (d) {
      doc.imageAt(d[0], d[1], d[2], d[3], d[4]);
    });
  /* The grid is ruled only for the lines this page actually carries: two
     items print two boxes, not two boxes and five empty ones. Everything
     below the last used line simply is not drawn. */

  // how thick the sheet rules its own tables. Sheets with tight rows rule
  // them finely; drawing those at the usual weight closes up the boxes and
  // clips the wording inside them.
  const LW = t.lw || 0.9;
  t.lh.forEach(([x1, x2, y]) => {
    if (inRows(y) && y < cut - 0.5) return;
    const a = mx(x1, y),
      b2 = mx(x2, y);
    if (b2 - a <= 0.5) return; // a rule wholly inside the block that went
    const drawn = sy(y);
    doc.rule(a, drawn, b2, drawn, LW, '0 0 0');
    // the rule under the item row is repeated once per extra item, wherever
    // the one the sheet draws has ended up
    if (S && Math.abs(y - S.rowRule) < 0.6)
      for (let i = 0; i <= need; i++) {
        const ry = y - i * S.pitch;
        if (Math.abs(ry - drawn) > 0.3) doc.rule(a, ry, b2, ry, LW, '0 0 0');
      }
  });
  t.lv.forEach(([x, y1, y2]) => {
    const vlo = Math.min(y1, y2),
      vhi = Math.max(y1, y2);
    const inBand = !!RF && Math.min(vhi, RF.yTop) > Math.max(vlo, cut) - 1;
    const vx = inBand ? joinSnap(RF.x(x)) : x;
    if (inBand && RF.gone(x)) return; // a column rule that went with the block
    let lo = sy(vlo),
      hi = sy(vhi);
    // a column rule has to reach the foot of the grown grid
    if (grow && Math.abs(vlo - S.rowRule) < 0.6) lo -= grow;
    /* A column rule of the item grid stops at the last used line. A rule that
       carries on well below the grid belongs to another table on the sheet and
       is left alone. */
    if (!S && hi > bot && lo >= bot - 0.5 && lo < top) lo = Math.max(lo, cut);
    if (hi - lo > 0.5) doc.rule(vx, lo, vx, hi, LW, '0 0 0');
  });
  // the logo and the badge strip keep their own proportions: stretching them
  // to whatever box a sheet has room for leaves the badges squashed flat and
  // the logo pulled wide. They sit centred in the space given instead.
  fitOff(); // ours, so at its own size on the full page
  if (t.logo) irtFitImage(doc, DP_LOGO_IMG, t.logo);
  if (t.footer) irtFitImage(doc, DP_BADGES_IMG, footBox(doc, DP_BADGES_IMG, t.page, t.footer, t.lh, t.lv, t.st, t.fit));
  // the letterhead a sheet has no room for inside its own frame
  (t.head || []).forEach(([x, y, s2, sz, bo, centre]) => {
    doc.text(centre ? x - doc.twx(s2, sz, !!bo) / 2 : x, y, s2, sz, !!bo);
  });
  fitOn();
  // the certificate number only carries a page number once there is more than one page
  /* A per-certificate sheet is told apart by its number; the others say
     which page of how many this is. */
  if (t.certAt)
    doc.text(
      t.certAt[0],
      t.certAt[1],
      t.perCert ? irtCertNo(t, rowOffset) : irtCertNo(t) + (pages > 1 ? ' (' + pageNo + ')' : ''),
      t.certAt[2],
      true,
    );
  /* On a sheet that takes one item a page, the line fills the sheet's own
     boxes; what was typed once for the whole report stays as the default for
     any box the line leaves empty. */
  const pageRow = pageRows[0] || {};
  const fromRow = {};
  (t.rowFields || []).forEach(([ck, fk]) => {
    if (fk && pageRow[ck]) fromRow[fk] = 1;
  });
  const signer = IRT_SIGN_NAMES[t.key] || {};
  t.fields.forEach((f) => {
    if (fromRow[f[0]]) return;
    // a field the certified sheet rules no box for is still collected on the
    // entry card and kept with the record; it simply has nowhere to print
    if (!f[2]) return;
    /* The signature's own box takes the signature, not whatever was typed
       in it; a name box takes the name of whoever signs. */
    const as = signer[f[0]];
    if (as === 'off') return;
    let v = b.f[f[0]];
    if (as) {
      const p = as === 'rev' ? IR.fields.rev_by : IR.fields.insp;
      if (p) v = p;
    }
    if (v == null || v === '') return;
    irtWriteField(doc, t, f, v, (yy) => yy);
  });
  t.centred.forEach(([k, , cx, y, w, sz]) => {
    const v = b.f[k];
    if (v) doc.atFit(cx, H - y, w, String(v), sz, sz - 1.6, true);
  });
  // measuring & test equipment
  // FM-IR-70's block is the paper's own list of names; the M&TE card fills it
  const eqRows = t.eq.shared ? irtEqShared(t) : b.eq || [];
  eqRows.forEach((r, i) => {
    if (!r) return;
    /* Most sheets rule their equipment slots as a block: the same heights
       down each side. The stabilizer sheets break their right-hand side with
       a heading part way down, so a sheet may give the heights side by side
       instead, and a slot with no height is one the sheet does not rule. */
    const per = t.eq.rows.length,
      si = Math.floor(i / per),
      side = t.eq.sides[si],
      ry = t.eq.sideRows ? t.eq.sideRows[si][i % per] : t.eq.rows[i % per];
    if (!side || ry == null) return;
    irtEqCols(t).forEach((c, ci) => {
      // which of the sheet's boxes this column prints in. A column that
      // names one says so; one that does not goes where it sits, which is
      // how the sheets with columns of their own are still read.
      const bi = c.length > 3 ? c[3] : ci;
      if (bi == null || side[bi] == null) return; // the sheet rules no box for it
      // the sheet's own name for that column is not always "equipment" -
      // the fishing-tool sheets call it "name" - so the box it prints in is
      // what says it is the instrument's name: the first one
      let v = t.eq.fixed && bi === 0 ? t.eq.fixed[i] : r[c[0]];
      if (!v) return;
      if (c[2] === 'date') {
        v = woDmy(v);
        /* Two of these sheets rule a Cal. Due cell 23 points wide - their
           own heading is set at about four and a half points - and a full
           dd-mm-yyyy will not go in it at any size worth reading. There the
           year goes to two figures, which the cell does hold. A short date
           is read; a cut one ends in an ellipsis where the year should be. */
        const box = irtBox(t, side[bi], ry, t.eq.size, t.eq.w[bi]);
        const room = box - Math.min(4, box * 0.25);
        if (doc.twx(String(v), 4.0, true) > room) v = String(v).replace(/-(\d\d)(\d\d)$/, '-$2');
      }
      /* These columns are the paper's, and some of them are narrow: the
         name column is 33 points wide on the tightest of these sheets - the
         blank put "AC Yoke" in it - and the Cal. Due column 25, which a
         full date does not fit at the block's own size. So a value in this
         block may go down to four points before anything is cut. Set small
         it is still the instrument that was used and the date it is due;
         cut short on a certificate it is neither. */
      const minSz = t.eq.shared ? 4.0 : t.eq.size - 1.8;
      doc.atFit(side[bi], H - ry, irtBox(t, side[bi], ry, t.eq.size, t.eq.w[bi]), String(v), t.eq.size, minSz, true);
    });
  });
  // consumable traceability
  (b.cons || []).forEach((r, i) => {
    const ry = t.cons.rows[i];
    if (!r || ry == null) return;
    t.cons.cols.forEach((c) => {
      let v = c[0] === 'consumable' && t.cons.names ? t.cons.names[i] : r[c[0]];
      if (!v) return;
      if (/expiry/i.test(c[0])) v = woDmy(v);
      doc.atFit(c[2], H - ry, irtBox(t, c[2], ry, t.cons.size, c[3]), String(v), t.cons.size, t.cons.size - 1.4, false);
    });
  });
  irtDrawTicks(doc, t.ticks, b, H, t.tickSz);
  irtDrawMarks(doc, t.marks, b, H);
  irtDrawFixedTicks(doc, t.fixedTicks, H);
  const liveCols = irtCols(t);
  (t.rowFields || []).forEach(([ck, , x, y, sz, type, maxw, align]) => {
    let v = pageRow[ck];
    if (v == null || v === '') return;
    if (type === 'date') v = woDmy(v);
    if (align === 'c') doc.atFit(x, H - y, maxw, String(v), sz, sz - 1.8, true);
    else doc.text(x, y, doc.fit(String(v), maxw, sz), sz, true);
  });
  // the grid rows that belong on this page
  if (t.cols.length)
    pageRows.forEach((r, ri) => {
      const ry = t.rowY[ri];
      if (ry == null) return;
      const ty = H - ry;
      /* The box this line is ruled in, where the sheet rules one deep enough
       to be a box rather than a line - room for eight lines of its own
       text. Only the three drop-object survey sheets do, and only because
       they rule a photograph into every item line; the next deepest sheet
       leaves room for five and is written on its line as before. */
      const rTop = t.rowB ? t.rowB[ri] : null,
        rBot = t.rowB ? t.rowB[ri + 1] : null;
      const box = rTop != null && rBot != null && rTop - rBot > t.rowSize * 8 ? [H - rTop, H - rBot] : null;
      if (t.cols.length && t.cols[0][0] === 'sno')
        doc.atFit(mx(t.cols[0][2], ry), ty, t.cols[0][3], String(rowOffset + ri + 1), t.rowSize, t.rowSize - 2, !!t.cols[0][4]);
      liveCols.slice(t.cols.length && t.cols[0][0] === 'sno' ? 1 : 0).forEach((c) => {
        const v = r[c[0]];
        if (v == null || v === '' || !c[2]) return; // a column the sheet does not rule
        // a widened column gets the room it gained
        const half = c[3] / 2,
          lo = mx(c[2] - half, ry),
          hi = mx(c[2] + half, ry);
        /* Where a sheet rules its item lines tall - the drop-object surveys
         leave room for a photograph - it puts most of the line's values at
         the top of the row and centres the item number and its reference in
         the middle of it. A column may say how far off the row's own line it
         sits. */
        /* In a tall box the words are centred in the box, which is what the
         column offsets below were reaching for one column at a time. */
        if (box) irtCellTall(doc, (lo + hi) / 2, box[0], box[1], hi - lo, String(v), t.rowSize, !!c[4]);
        else irtCell(doc, (lo + hi) / 2, ty + (c[5] || 0), hi - lo, String(v), t.rowSize, !!c[4]);
      });
    });
  // FM-IR-19 rules a line of acceptable limits above the item and a line of
  // results below it, each carrying one value per column
  (t.limits || []).forEach((L) => {
    const bag = b[L.key] || {};
    (t.limitCols || []).forEach((k) => {
      const v = bag[k];
      if (v == null || v === '') return;
      const c = t.cols.find((c) => c[0] === k);
      if (c) irtCell(doc, c[2], H - sy(L.y), c[3], String(v), L.size, false);
    });
  });
  // the pictures the sheet has cells for, unless it rules them on pages of
  // their own - the substructure form gives its last two pages to them
  const cells = t.photoSplit ? [] : t.photoCells || [];
  /* The sheet rules eight boxes for pictures, so a picture goes in a box.
     A single one used to be stretched over the whole block of them, which
     painted out the seven boxes the form prints and left one picture the
     size of eight - the form no longer looked like the form. */
  const mine = cells.map((c, i) => (b.photos || [])[i] || null);
  if (cells.length) {
    /* A per-certificate sheet's boxes are the line's own, so its pictures
       fill them from the first; on the other sheets the line has one
       picture and it goes in the next box nobody has taken. */
    const pics = irtRowPics(pageRow);
    // the line owns the boxes on a per-certificate sheet
    if (t.perCert)
      cells.forEach((c, k) => {
        mine[k] = pics[k] || null;
      });
    else if (pics.length) {
      const free = mine.indexOf(null);
      if (free >= 0) mine[free] = pics[0];
    }
  }
  cells.forEach((c, i) => {
    if (mine[i]) doc.imageAt(mine[i], c[0] + 1, c[1] + 1, c[2] - 2, c[3] - 2);
  });
  // totals and the two signatures go on every page, as the sheet prints them
  t.sum.forEach(([k, , cx, y]) => {
    const v = b.sum[k];
    if (v !== '' && v != null) doc.atFit(cx, H - sy(y), 46, String(v), t.sumSize, t.sumSize - 1.6, false);
  });
  const nm = t.names,
    nw = t.namesW;
  /* A sheet that names the two people and ALSO rules them somewhere to
     sign - "SIGNATURE WITH DATE", "Sign :", or room under the name - is
     signed there (IRT_SIGN_SLOTS), and not over the name as well. */
  /* Only what that line takes: FM-IR-19 rules a box for the stamp and no
     line for the signature, so the signature still goes over the name. */
  const covered = {};
  (IRT_SIGN_SLOTS[t.key] || []).forEach((s) => {
    const c = (covered[s[0]] = covered[s[0]] || {});
    if (s[1] !== 'stamp') c.sign = 1;
    if (s[1] !== 'sign') c.stamp = 1;
  });
  if (nm)
    [IR.fields.insp, IR.fields.rev_by].forEach((v, i) => {
      if (!v || !nm[i]) return;
      /* Whoever is named here signs here - the inspector on their line,
       the reviewer on theirs - with their own signature and their own
       stamp, both off their employee record. */
      const c = covered[i ? 'rev' : 'insp'] || {},
        mw = nw && nw[i] ? nw[i] : 110,
        by = sy(nm[i][1]) + SIGN_RISE;
      const below = (IRT_SIGN_BELOW[t.key] || [])[i];
      if (below) {
        // under the name's rule, centred on it, rather than over the name
        // an optional wider band for the marks than the rule itself
        const [x0, x1, ry, h, mx0 = x0, mx1 = x1] = below;
        signMarksMid(doc, v, (mx0 + mx1) / 2, sy(ry - 4 - h), h, mx1 - mx0);
      } else if (!c.sign && !c.stamp) signMarks(doc, v, nm[i][0], by, SIGN_H, mw);
      else if (!c.sign) signStamp(doc, v, nm[i][0], by, SIGN_H, mw, 'sign');
      else if (!c.stamp) signStamp(doc, v, nm[i][0], by, SIGN_H, mw, 'stamp');
      // FM-IR-70 boxes the two names; the other sheets rule a line and sign above it
      // the sheets signed under the rule print the name larger, centred on it
      if (below)
        cellText(
          doc,
          (below[0] + below[1]) / 2 - Math.min(doc.twx(String(v), IRT_NAME_BIG, true), below[1] - below[0] - 8) / 2,
          sy(nm[i][1]),
          String(v),
          IRT_NAME_BIG,
          below[1] - below[0] - 8,
        );
      else if (nw && nw[i])
        doc.atFit(
          nm[i][0],
          H - sy(nm[i][1]),
          irtBox(t, nm[i][0], nm[i][1], nm[i][2], nw[i]),
          String(v),
          nm[i][2],
          nm[i][2] - 1.4,
          true,
        );
      // a name is as long as a name: given the cell the sheet rules rather
      // than a flat hundred and fifty points, which ran it through the rule
      else cellText(doc, nm[i][0], sy(nm[i][1]), String(v), nm[i][2], irtRoom(t, nm[i][0], nm[i][1], nm[i][2], 0, ''));
    });
  /* And the sheets that place no name but rule a line for a mark. Which
     line, how wide and how tall are the sheet's own measurements - see
     IRT_SIGN_SLOTS - so nothing here decides anything about the layout;
     it only puts the picture where the blank asks for it. */
  (IRT_SIGN_SLOTS[t.key] || []).forEach(([who, kind, x0, x1, y, h, align]) => {
    if (IRT_SIGN_BELOW[t.key]) return; // signed by the table above instead
    const v = who === 'rev' ? IR.fields.rev_by : IR.fields.insp;
    if (!v) return;
    const w = x1 - x0;
    /* A box of its own is filled from the middle; a line is signed from
       its start, the way a pen signs one. */
    if (align === 'c') {
      if (kind === 'both') signMarksMid(doc, v, (x0 + x1) / 2, sy(y), h, w);
      else signStampMid(doc, v, (x0 + x1) / 2, sy(y), h, w, kind);
    } else if (kind === 'both') signMarks(doc, v, x0, sy(y), h, w);
    else signStamp(doc, v, x0, sy(y), h, w, kind);
  });
  fitOff();
}
/* A dimension like "6 5/8 REG" is printed on two lines by the original sheet
   when it will not fit on one — match that rather than shrinking it away. */
/* How much room a value really has: as far as the next rule the sheet draws
   across this line, or the next thing it prints on that line. The width in
   the descriptor was measured from whatever the blank happened to be typed
   with, which is a floor and never a ceiling, so the wider of the two wins.
   cellEdge and cellText are shared with the two sheets drawn by hand. */
export function irtRoom(t, x, y, size, maxw, align) {
  const w = maxw || 0;
  if (align === 'c') {
    const l = cellEdge(x, y, size, t.lv, t.st, -1, 0);
    const r = cellEdge(x, y, size, t.lv, t.st, 1, t.page[0]);
    return Math.max(w, Math.min(x - l, r - x) * 2 - 5);
  }
  return Math.max(w, cellEdge(x, y, size, t.lv, t.st, 1, t.page[0] - 10) - x - 3);
}
/* The column the sheet really rules round a centred value, where that is
   narrower than the width the blank was measured at. */
export function irtBox(t, cx, y, size, w) {
  const l = cellEdge(cx, y, size, t.lv, t.st, -1, -1e9);
  const r = cellEdge(cx, y, size, t.lv, t.st, 1, 1e9);
  if (l < -1e8 || r > 1e8) return w;
  /* A rule inside the cell - the edge of a box ruled below it, say - would
     collapse this to nothing. A cell worth believing in is most of the
     width the blank was measured at; anything less is not this value's
     cell and the measured width stands. */
  const w2 = Math.min(cx - l, r - cx) * 2 - 4;
  /* This is here to stop a value running through the rule beside it, not to
     shave a point or two off a column that was measured properly. A cell
     narrower than the measured width by less than a few points is the same
     cell, read a little differently; and one that collapses to nothing is
     an inner rule - the edge of a box ruled below - and not this value's
     cell at all. */
  if (w - w2 <= 6 || w2 < w * 0.6) return w;
  return Math.max(12, w2);
}
export function irtCell(doc, cx, ty, w, s, size, bold) {
  if (doc.twx(s, size, bold) <= w - 3) {
    doc.atFit(cx, ty, w, s, size, size - 2.4, bold);
    return;
  }
  const parts = s.split(/\s+/);
  if (parts.length < 2) {
    doc.atFit(cx, ty, w, s, size, size - 3, bold);
    return;
  }
  /* A row has height for one line. Two of them put the second through the
     rule at the foot of the grid and into whatever the sheet prints below
     it, so a value is only broken when it will not go even at the smallest
     size the grid is set in. */
  if (doc.twx(s, size - 2.4, bold) <= w - 3) {
    doc.atFit(cx, ty, w, s, size, size - 2.4, bold);
    return;
  }
  const half = Math.ceil(parts.length / 2);
  doc.atFit(cx, ty - 3.4, w, parts.slice(0, half).join(' '), size - 0.6, size - 3, bold);
  doc.atFit(cx, ty + 3.4, w, parts.slice(half).join(' '), size - 0.6, size - 3, bold);
}
/* The same value, in a box the sheet rules tall rather than on a line.

   The drop-object surveys leave room for a photograph beside the words,
   so one of their item lines is a box four fifths of an inch deep. Written
   on the row's own line, a description hung off the top rule with the rest
   of the box empty under it, and anything too long for the column was
   broken over two lines six points apart - which at nine and a half point
   is one line printed through another, the overlap on the mast and monkey
   board sheets.

   So here the words are wrapped to the column, as many lines as the box
   will take, and the block of them is centred between the two rules. The
   box is given in the page's own top-down y, top first. */
export function irtCellTall(doc, cx, tyTop, tyBot, w, s, size, bold) {
  const room = tyBot - tyTop,
    avail = w - 4;
  if (room <= 0 || avail <= 0) return;
  const lead = (sz) => sz * 1.22;
  const words = String(s).split(/\s+/).filter(Boolean);
  if (!words.length) return;
  /* Lines, but never a word cut in half. PdfDoc.wrap breaks a word that
     will not go in the column at all, which in a Cond column 30pt wide
     turned "Satisfactory" into "Satisf" over "actory". Here a word that
     will not go keeps its own line and is made smaller instead. */
  const fold = (sz) => {
    const out = [];
    let cur = '';
    words.forEach((wd) => {
      const test = cur ? cur + ' ' + wd : wd;
      if (!cur || doc.twx(test, sz, bold) <= avail) cur = test;
      else {
        out.push(cur);
        cur = wd;
      }
    });
    if (cur) out.push(cur);
    return out;
  };
  const widest = (sz) => words.reduce((m, wd) => Math.max(m, doc.twx(wd, sz, bold)), 0);
  /* Small enough for the longest word to go in the column, and then small
     enough for the lines to go in the box. Four and a half point is the
     floor: a column that narrow with a word that long has nothing better
     on offer, and a word squeezed is at least a word. */
  let sz = size;
  while (sz > 4.5 && widest(sz) > avail) sz -= 0.3;
  let ls = fold(sz);
  while (sz > 4.5 && ls.length * lead(sz) > room - 3) {
    sz -= 0.3;
    ls = fold(sz);
  }
  let y = tyTop + (room - ls.length * lead(sz)) / 2 + sz * 0.82;
  ls.forEach((ln) => {
    doc.atFit(cx, y, w, ln, sz, Math.max(3.6, sz - 1), bold);
    y += lead(sz);
  });
}
/* One sheet's pages, laid into a document that is already open.

   This is the body irtPdf always had, lifted out so a report made of
   several sheets can put them all in one file (dropsPdf). `rows` lets
   the caller hand in lines that are not the bag's own - Appendix B's
   are worked out from the survey, not typed - and `first` says whether
   this sheet starts the document or follows another one.

   One PdfDoc is one page size - newPage() reads this.h and takes no
   argument - so every sheet laid into one document has to share it.
   The four DROPS sheets are all 792x612; dropsPdf checks rather than
   trusts that, because a sheet added to the pack later would print at
   the wrong size in silence. */
export function irtPdfInto(doc, t, rows, first) {
  const pages = irtPages(t, rows);
  let offset = 0;
  pages.forEach((pr, pi) => {
    if (pi || !first) doc.newPage();
    irtDrawPage(doc, t, pr, offset, pi + 1, pages.length);
    const last = pr[pr.length - 1];
    const hasBoxes = !t.photoSplit && (t.photoCells || []).length > 0;
    if (last && last.img && !hasBoxes && !irtDrawImage(doc, t, pr.length, last.img)) {
      doc.newPage();
      irtPhotoPage(doc, t, offset + pr.length, last);
    }
    offset += pr.length;
  });
  (t.more || []).forEach((m) => {
    doc.newPage();
    irtDrawMore(doc, t, m);
  });
  return pages.length;
}
export function irtPdf() {
  const t = irtFor();
  if (!t) return false;
  if (!IR.fields.no) {
    IR.fields.no = irNextReportNo();
    irStampEmp();
    irStampDocId();
    irSave();
  }
  const doc = new PdfDoc({ w: t.page[0], h: t.page[1] });
  doc.noFooter = true;
  irtPdfInto(doc, t, null, true);
  doc.out(t.code + '-' + String(IR.fields.no || 'draft').replace(/[^A-Za-z0-9_-]+/g, '-'));
  return true;
}
/* A page of a fixed multi-page form. It has no grid and no tables of its
   own - only the sheet's bands, its wording, its rules, whatever picture it
   is headed with, and the boxes that belong on that page. */
/* Break a paragraph into the lines of the box it is written in.

   PdfDoc.wrap already does the breaking, measured in the font that will
   print it and keeping any line breaks that were typed; all this adds is
   the depth of the box, so the answer stops at the foot of it rather than
   running on over the wording underneath. (doc.fit, which the single-line
   fields use, counts characters and ends in an ellipsis - no use here.) */
export function irtWrap(doc, s, w, size, max) {
  return doc.wrap(s, w, size, false).slice(0, max);
}
/* One entry on the page. `wrap` is the only kind that takes more than a
   line, so it is the only one that needs to know how deep its box is. */
export function irtWriteField(doc, t, f, v, sy) {
  const [, , x, y, sz, type, maxw, align, pre, rows, lead] = f;
  const room = irtRoom(t, x, y, sz, maxw, align);
  if (type === 'date') v = woDmy(v);
  v = (pre || '') + v;
  if (type === 'wrap') {
    const step = lead || sz * 1.25;
    irtWrap(doc, v, room, sz, rows || 1).forEach((ln, i) => {
      doc.text(x, sy(y - i * step), ln, sz, false);
    });
    return;
  }
  // some sheets box their header values and centre them; others rule a line
  // and the value starts where the sheet's own blank put it
  if (align === 'c') {
    doc.atFit(x, doc.h - sy(y), room, String(v), sz, sz - 1.8, true);
    return;
  }
  /* Left-aligned. Two things can be wrong with where the blank's sample
     started: our wording is wider than the blank's, so the label is still
     there; and a real value is longer than the sample, so there is not room
     between that point and the end of the cell. The value is kept clear of
     the wording before it and given the rest of its cell - moving along, or
     back, inside that cell but never out of it. */
  // where nothing is ruled or printed to the left, there is no cell to move
  // about in and the blank's own starting point stands
  const le = cellEdge(x, y, sz, t.lv, t.st, -1, -1e9);
  const lo = le > -1e8 ? le + 2 : x;
  const hi = x + room;
  let at = Math.max(x, lo);
  const want = doc.twx(String(v), sz, true);
  if (want > hi - at && lo < at) at = Math.max(lo, hi - want);
  cellText(doc, at, sy(y), String(v), sz, Math.max(12, hi - at));
}
export function irtDrawMore(doc, t, m) {
  const H = m.page[1],
    b = irtF(t);
  /* The page as the blank sets it, a shade smaller, so there is a band at
     the head for the company's name and the logo. Everything the sheet
     itself draws goes through the transform; what we put in the band does
     not, so it prints at its own size. */
  const fit = m.fit;
  const fitOn = () => {
    if (fit) doc.cur.ops.push('q ' + fit[0] + ' 0 0 ' + fit[0] + ' ' + fit[1] + ' ' + fit[2] + ' cm');
  };
  const fitOff = () => {
    if (fit) doc.cur.ops.push('Q');
  };
  fitOn();
  m.fills.forEach(([x, y, w, h, col]) => {
    doc.rect(x, y, w, h, col || '0.78 0.78 0.78');
  });
  m.st.forEach(([x, y, s, sz, bo, rot, col]) => {
    if (rot) doc.textRot(x, y, s, sz, !!bo, col);
    else doc.text(x, y, s, sz, !!bo, col);
  });
  (m.diag || []).forEach((d) => {
    doc.imageAt(d[0], d[1], d[2], d[3], d[4]);
  });
  const LW = t.lw || 0.9;
  m.lh.forEach(([x1, x2, y]) => {
    doc.rule(x1, y, x2, y, LW, '0 0 0');
  });
  m.lv.forEach(([x, y1, y2]) => {
    doc.rule(x, y1, x, y2, LW, '0 0 0');
  });
  m.fields.forEach((f) => {
    if (!f[2]) return;
    const v = b.f[f[0]];
    if (v == null || v === '') return;
    irtWriteField(doc, { page: m.page, lv: m.lv, st: m.st }, f, v, (yy) => yy);
  });
  irtDrawTicks(doc, m.ticks, b, H, t.tickSz);
  irtDrawMarks(doc, m.marks, b, H);
  irtDrawFixedTicks(doc, m.fixedTicks, H);
  // the sheet's picture cells, where this page's share of them begins
  (m.pcells || []).forEach((c, i) => {
    const src = (b.photos || [])[(m.pbase || 0) + i];
    if (src) doc.imageAt(src, c[0] + 1, c[1] + 1, c[2] - 2, c[3] - 2);
  });
  fitOff();
  if (m.logo) irtFitImage(doc, DP_LOGO_IMG, m.logo);
  (m.head || []).forEach(([x, y, s2, sz, bo, centre]) => {
    doc.text(centre ? x - doc.twx(s2, sz, !!bo) / 2 : x, y, s2, sz, !!bo);
  });
}
/* The picture takes every grid line below the last filled one, blanked out
   first so no empty boxes show through, and is stretched the full width. */
export function irtDrawImage(doc, t, used, src) {
  /* Not on a sheet that rules its whole grid whatever is filled in: there is
     no spare grid to take, and painting over the lines the form prints would
     leave its line numbers standing on top of the picture. Those sheets put
     a line's picture on a page of its own instead. */
  if (t.fullGrid) return false;
  const H = t.page[1],
    x0 = t.grid[0],
    x1 = t.grid[1];
  const topY = t.rowB[Math.min(t.rowB.length - 1, Math.max(1, used))]; // under the last line used
  const botY = t.rowB[t.rowB.length - 1]; // the foot of the grid
  if (topY - botY < 8) return false;
  doc.box(x0 + 1.4, botY + 1.4, x1 - x0 - 2.8, topY - botY - 2.8, 0.9, '0 0 0');
  doc.imageAt(src, x0 + 2.6, botY + 2.6, x1 - x0 - 5.2, topY - botY - 5.2);
  return true;
}
/* The picture on a page of its own, headed so it is clear which item it
   belongs to, and as wide as the sheet's own grid. */
export function irtPhotoPage(doc, t, lineNo, row) {
  const H = t.page[1],
    x0 = t.grid[0],
    x1 = t.grid[1],
    w = x1 - x0,
    b = irtF(t);
  const who = row.serial || row.tool || '';
  doc.text(
    x0,
    H - 46,
    t.code +
      '  \u2014  ' +
      (t.certAt ? irtCertNo(t) : 'Work order ' + (b.f.wo || '\u2014')) +
      '    Line ' +
      lineNo +
      (who ? '  (' + who + ')' : ''),
    9,
    true,
  );
  const top = H - 60,
    bot = 70,
    h = Math.min(top - bot, w * 0.62);
  doc.box(x0, top - h, w, h, 0.9, '0 0 0');
  doc.imageAt(row.img, x0 + 1.4, top - h + 1.4, w - 2.8, h - 2.8);
}
export function irPdf() {
  /* Whichever builder below writes this report, the documents filed with it
     follow it into the same file. The report is read now, before any of it
     runs: printing from Saved Reports swaps IR out again as soon as it
     returns, and the joining happens after that. */
  // only a sheet that asks for documents can have any: an MPI or UT report
  // has no card to attach one on, so nothing is looked up or sent with it
  const sheet = typeof irtFor === 'function' ? irtFor() : null;
  const wants = !!(sheet && sheet.attach);
  const attId = wants ? IR.id : null,
    attStaged = wants ? irtPendingFiles().slice() : [];
  IR_PDF_AFTER = (bytes, fname) => irPdfJoin(bytes, fname, attId, attStaged);
  try {
    irPdfBuild();
  } finally {
    IR_PDF_AFTER = null;
  }
}
/* ---- the report and the document filed with it, as one file -------------
   A report can be filed with a document of its own - a mill certificate, a
   third party's report. Printing the report prints that too: the certified
   sheet first, then the document's pages after it.

   This engine writes its own PDF and cannot read someone else's, so the two
   are joined with pdf-lib. It is a big file and most reports carry no
   document, so it is fetched only when there is actually something to join,
   and only once per session. Nothing about a report without a document
   changes - it does not even load. */
export let IR_PDF_AFTER = null;
export let PDFLIB_AT = null;
export function pdfLibLoad() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (PDFLIB_AT) return PDFLIB_AT;
  PDFLIB_AT = new Promise((ok, bad) => {
    const s = document.createElement('script');
    s.src = 'pdf-lib.min.js';
    s.onload = () => (window.PDFLib ? ok(window.PDFLib) : bad(new Error('pdf-lib did not load')));
    s.onerror = () => bad(new Error('pdf-lib.min.js could not be fetched'));
    document.head.appendChild(s);
  });
  PDFLIB_AT.catch(() => {
    PDFLIB_AT = null;
  }); // let a later print try again
  return PDFLIB_AT;
}
export function irIsPdf(f) {
  return /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || '');
}
/* Every document to go after this report, as raw bytes.

   A report already filed keeps its documents on the server, so they are
   fetched. One not filed yet has them only here, waiting on the entry card -
   and those are used only for that report: printing a saved report must not
   pick up what is staged for the draft someone is typing. */
/* Nothing in here throws. The documents live on the server and the report
   lives on this machine, so the server being out of reach is a fact about
   the documents and not about the report: it comes back as `away`, and the
   report prints without them.

   It was thrown before, which meant an inspector in the field asking to
   see their own report was told there was no connection to the server and
   handed nothing at all. */
export async function irAttachBytes(id, staged) {
  const out = [],
    missed = [];
  if (id) {
    let list = null;
    try {
      list = await api('/api/records/' + IR_LIB + '/' + encodeURIComponent(id) + '/files');
    } catch (e) {
      return { docs: out, missed: missed, away: true };
    }
    for (const f of (list || []).filter(irIsPdf)) {
      /* One that will not come down is named and left out, rather than
         taking the other documents and the report down with it. */
      try {
        const r = await fetch('/api/records/' + IR_LIB + '/' + encodeURIComponent(id) + '/files/' + f.id + '/download', {
          headers: { Authorization: 'Bearer ' + localStorage.getItem('erp_jwt') },
        });
        if (!r.ok) throw new Error(r.status);
        out.push({ name: f.name, bytes: new Uint8Array(await r.arrayBuffer()) });
      } catch (e) {
        missed.push(f.name);
      }
    }
  } else {
    for (const f of (staged || []).filter(irIsPdf)) {
      try {
        out.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      } catch (e) {
        missed.push(f.name);
      }
    }
  }
  return { docs: out, missed: missed, away: false };
}
/* The report's pages, with the pages of every document filed with it after
   them, as one file. Returns the joined bytes and the name of anything that
   would not open, so a download and a preview can say the same about it. */
export async function irJoinBytes(bytes, id, staged) {
  const got = await irAttachBytes(id, staged);
  const docs = got.docs;
  /* What could not be had travels with what could, so whoever is looking
     at the report is told what is not on it. */
  const note = { joined: 0, refused: [], missed: got.missed, away: got.away };
  if (!docs.length) return Object.assign({ bytes: bytes }, note);
  const PDFLib = await pdfLibLoad();
  const merged = await PDFLib.PDFDocument.create();
  const report = await PDFLib.PDFDocument.load(bytes);
  (await merged.copyPages(report, report.getPageIndices())).forEach((p) => merged.addPage(p));
  let joined = 0;
  const refused = [];
  for (const d of docs) {
    try {
      // a PDF locked against changes still copies; one locked against
      // being read at all does not, and is reported rather than skipped
      const src = await PDFLib.PDFDocument.load(d.bytes, { ignoreEncryption: true });
      (await merged.copyPages(src, src.getPageIndices())).forEach((p) => merged.addPage(p));
      joined++;
    } catch (e) {
      refused.push(d.name);
    }
  }
  return Object.assign({ bytes: await merged.save() }, note, { joined: joined, refused: refused });
}
/* Hands the browser the report with its documents after it. Returns true
   always: the download is this function's job from here on. */
export function irPdfJoin(bytes, fname, id, staged) {
  const hasStaged = !id && (staged || []).some(irIsPdf);
  if (!id && !hasStaged) {
    dlBlob(bytes, 'application/pdf', fname);
    return true;
  }
  pbHold('Preparing the PDF…', irJoinBytes(bytes, id, staged))
    .then((j) => {
      dlBlob(j.bytes, 'application/pdf', fname);
      if (j.joined) toast('The report was downloaded with ' + j.joined + ' attached document(s) after it.', 'ok');
      if (j.refused.length)
        toast(
          'Could not be joined on: ' + j.refused.join(', ') + ' \u2014 downloaded separately from Saved Reports instead.',
          'err',
        );
      /* Offline the documents simply are not reachable. The report went down
       all the same, so this says what is missing from it rather than
       sounding like the download failed. */
      if (j.away)
        toast(
          'The report was downloaded on its own \u2014 its attached ' +
            'documents are on the server and this machine has no connection.',
          'err',
        );
      if (j.missed.length)
        toast('Downloaded without ' + j.missed.join(', ') + ' \u2014 they could not be fetched from the server.', 'err');
    })
    .catch((e) => {
      dlBlob(bytes, 'application/pdf', fname);
      toast('The report was downloaded, but ' + e.message + '. Use the Documents button in Saved Reports to get it.', 'err');
    });
  return true;
}
export function irPdfBuild() {
  /* A report saved before its Inspector box was filled shows this
     session's name on the card (irStaffField) but printed with no
     inspector at all - and so with no name and no signature on any sheet.
     The same blank box, filled the same way irStampEmp fills it. */
  if (!IR.fields.insp && typeof irInspName === 'function' && irInspName()) IR.fields.insp = irInspName();
  if (IR.type === DP_TALLY_TYPE) {
    irPdfDrillPipeTally();
    return;
  }
  if (IR.type === MPI_TYPE) {
    irPdfMpi();
    return;
  }
  if (IR.type === UT_TYPE) {
    irPdfUt();
    return;
  }
  // the DROPS pack is four certified sheets in one file
  if (IR.type === DROPS_TYPE) {
    dropsPdf();
    return;
  }
  // the calibration lab's certificates draw themselves
  if (calOf(IR.type)) {
    calPdf();
    return;
  }
  // FM-IR-06 / 11 / 70 print from the shared template engine
  if (irtFor()) {
    irtPdf();
    return;
  }

  const sc = irSchema();
  const doc = new PdfDoc({ landscape: true });
  doc.header(
    (IR.type || 'INSPECTION REPORT').toUpperCase(),
    'Report no. ' + (IR.fields.no || '—') + '  ·  Rev ' + (IR.fields.rev || '0'),
  );
  // Only what the report actually carries: several of these left the shared
  // header, so an empty one would just print a label with nothing after it.
  doc.kv(
    [
      ['Client', IR.fields.client],
      ['Inspection date', IR.fields.date],
      ['PO / contract', IR.fields.po],
      ['Work order', IR.fields.wo],
      ['Location / yard', IR.fields.loc],
      ['Rig / well', IR.fields.rig],
      ['Standard', IR.fields.std],
      ['Procedure', IR.fields.proc],
      ['Acceptance criteria', IR.fields.acc],
      ['Inspector', IR.fields.insp],
      ['Reviewed by', IR.fields.rev_by],
    ].filter((p) => p[1]),
  );
  if (IR.eq.length) {
    doc.text(doc.mL, doc.y, 'M&TE USED', 10, true);
    doc.y -= 14;
    doc.table(
      ['Equipment ID', 'Description', 'Serial', 'Cert no.', 'Cal. date', 'Cal due'],
      IR.eq.map((e) => [e.id || '', e.desc || '', e.sn || '', e.cert || '', woDmy(e.cal || ''), woDmy(e.due || '')]),
    );
  }
  const cells = ID_COLS.concat(...sc.groups.map((g) => g.cols));
  doc.text(doc.mL, doc.y, 'INSPECTION RESULTS', 10, true);
  doc.y -= 14;
  doc.table(
    ['#'].concat(cells.map((c) => c.l)).concat(['Result', 'Remarks']),
    IR.items.map((r, i) => [i + 1].concat(cells.map((c) => r[c.k] || '')).concat([r.result || '', r.rem || ''])),
  );
  const s = irSummary();
  doc.text(doc.mL, doc.y, 'SUMMARY:  ' + s.map((x) => x.l + ': ' + x.n).join('    '), 9, true);
  doc.y -= 18;
  // Images now hang off the inspection rows themselves, captioned with the
  // item they belong to (the old free-standing photo gallery is gone).
  const imgRows = (IR.items || []).map((r, i) => ({ r, i })).filter((x) => x.r.img);
  if (imgRows.length) {
    doc.text(doc.mL, doc.y, 'ATTACHED IMAGES', 10, true);
    doc.y -= 14;
    imgRows.forEach(({ r, i }) => {
      doc.jpeg(r.img, 300, 220, 'Item ' + (i + 1) + (r.serial ? ' — ' + r.serial : ''));
    });
  }
  doc.need(46);
  doc.y -= 16;
  doc.line(doc.mL, doc.y, doc.mL + 180, doc.y);
  doc.line(doc.w - doc.mR - 180, doc.y, doc.w - doc.mR, doc.y);
  /* The name prints under the rule here, so the stamp goes in the
     blank above it - which is what the rule is drawn for. */
  signMarks(doc, IR.fields.insp, doc.mL, doc.y + 2, SIGN_H, 180);
  signMarks(doc, IR.fields.rev_by, doc.w - doc.mR - 180, doc.y + 2, SIGN_H, 180);
  doc.y -= 11;
  doc.text(doc.mL, doc.y, 'Inspector: ' + (IR.fields.insp || ''), 8);
  doc.text(doc.w - doc.mR - 180, doc.y, 'Reviewed / approved: ' + (IR.fields.rev_by || ''), 8);
  doc.out('inspection-report-' + String(IR.fields.no || 'draft').replace(/[^A-Za-z0-9_-]+/g, '-'));
}

/* Other files change these through here: an import is read-only. */
export function set_IR_PDF_AFTER(v) {
  return (IR_PDF_AFTER = v);
}
