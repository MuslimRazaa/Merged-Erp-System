import { set_ttObjects } from './engine.js';
import { Fragment } from 'react';
import { str } from '../../ui/dom.js';
import { CAL_FONTS, CAL_IMAGES } from '../inspection/printData.js';
import { PdfDoc } from './engine.js';
import { IR, irStampEmp } from '../inspection/reportSchemas.jsx';
import { irInspName, irNextReportNo, irRevStaff, irStampDocId } from '../inspection/report.jsx';
import { signStamp, signWidth } from '../inspection/signatures.jsx';
import { irSave } from '../inspection/criteria.jsx';
import { render } from '../core/router.jsx';

/* ====================================================================
   Calibration certificates (FM-010-xx)

   Six certificates the calibration lab issues: pressure gauge, digital
   multimeter, UT wall thickness gauge, AC yoke, black light and drift
   mandrel. They were designed as web pages and printed from Chrome, in
   Inter, so they are drawn here the way the page drew them rather than
   through the certified-sheet engine: the same colours, the same Inter
   at the same sizes and letter-spacing, the same boxes, measured off
   the PDFs the lab issued (ir-build/cal). What varies with the data -
   how many result lines, the plot, a second page - flows the way the
   page flowed: everything from the top down, the badges and the bar
   along the foot fixed to the bottom of every page.

   Everything here works in points from the TOP of the page, as the page
   was laid out; CalPen turns that into PDF space.
   ==================================================================== */
export const CAL_C = {
  navy: '#1f3a5f',
  red: '#c8202f',
  gold: '#c8a226',
  grey: '#6b7685',
  ink: '#1b2430',
  line: '#dfe4ec',
  zebra: '#f4f6fa',
  passBg: '#e5f4ea',
  passFg: '#1d7a3e',
  failBg: '#fbe7e9',
  failFg: '#c8202f',
  okBg: '#eef7f1',
  okLine: '#cfe8d7',
  okText: '#2c4a37',
  badBg: '#fdf1f2',
  badLine: '#f2cdd1',
  badText: '#7a2a33',
  dueBg: '#fff7f7',
  sigLine: '#9aa4b2',
  grid: '#e3e7ee',
  foot: '#cfd8e6',
  wm: '#f7f8fb',
  white: '#ffffff',
};
export const CAL_L = 31.5,
  CAL_R = 564,
  CAL_W = 532.5,
  CAL_PAGE_H = 842;

/* ---- Inter, embedded ------------------------------------------------- */
export function calRgb(hex) {
  const n = parseInt(String(hex).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => +(v / 255).toFixed(4)).join(' ');
}
export const calN = (v) => +(+v).toFixed(2);
/* How wide a string comes out, letter-spacing and all. Chrome adds the
   spacing after every letter, the last one too, and centres the whole
   box - so that is how it is measured here. */
/* A face is named by one letter - R, S, B, X for regular, semibold, bold
   and extrabold - and '#' after it asks for tabular figures, which is how
   the lab's page set the numbers in its tables: every digit the same
   width, so a column of them lines up. */
export function calGlyph(f, u) {
  const F = CAL_FONTS[f[0]];
  return (f[1] === '#' && F.tnum[u]) || F.map[u] || F.map[63];
}

/* The font objects for one face: the whole subset as FontFile2, the
   widths of the glyphs used, and a ToUnicode map so the finished PDF can
   be searched and copied from. Called from PdfDoc.bytes. */
export function calTtObjects(add, k, used) {
  const F = CAL_FONTS[k],
    bin = atob(F.ttf),
    sc = 1000 / F.upm;
  const ff = add({ stream: bin, dict: '<< /Length ' + bin.length + ' /Length1 ' + bin.length + ' >>' });
  const bb = F.bbox.map((v) => Math.round(v * sc));
  const fd = add(
    '<< /Type /FontDescriptor /FontName /' +
      F.name +
      ' /Flags 32 /FontBBox [' +
      bb.join(' ') +
      '] /ItalicAngle 0 /Ascent ' +
      Math.round(F.asc * sc) +
      ' /Descent ' +
      Math.round(F.desc * sc) +
      ' /CapHeight ' +
      Math.round(F.cap * sc) +
      ' /StemV ' +
      (F.w >= 700 ? 140 : 80) +
      ' /FontFile2 ' +
      ff +
      ' 0 R >>',
  );
  const gids = Object.keys(used)
    .map(Number)
    .sort((a, b) => a - b);
  const W = '[' + gids.map((g) => g + ' [' + Math.round(used[g][0] * sc) + ']').join(' ') + ']';
  const cid = add(
    '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /' +
      F.name +
      ' /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ' +
      fd +
      ' 0 R /W ' +
      W +
      ' /CIDToGIDMap /Identity >>',
  );
  const h4 = (n) => n.toString(16).padStart(4, '0');
  let bf = '';
  for (let i = 0; i < gids.length; i += 100) {
    const part = gids.slice(i, i + 100);
    bf +=
      part.length + ' beginbfchar\n' + part.map((g) => '<' + h4(g) + '> <' + h4(used[g][1]) + '>').join('\n') + '\nendbfchar\n';
  }
  const cm =
    '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n' +
    '/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n' +
    bf +
    'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend';
  const tu = add({ stream: cm, dict: '<< /Length ' + cm.length + ' >>' });
  return add(
    '<< /Type /Font /Subtype /Type0 /BaseFont /' +
      F.name +
      ' /Encoding /Identity-H /DescendantFonts [' +
      cid +
      ' 0 R] /ToUnicode ' +
      tu +
      ' 0 R >>',
  );
}

/* ---- drawing, from the top of the page ------------------------------ */
export function CalPen(doc) {
  this.d = doc;
}
CalPen.prototype = {
  Y(t) {
    return this.d.h - t;
  },
  op(s) {
    this.d.cur.ops.push(s);
  },
  rect(x, t, w, h, fill) {
    if (w <= 0 || h <= 0) return;
    this.op(calRgb(fill) + ' rg ' + calN(x) + ' ' + calN(this.Y(t + h)) + ' ' + calN(w) + ' ' + calN(h) + ' re f');
  },
  /* A rounded box. Stroked the way a CSS border is: on the inside of the
     box, half the line in from its edge. */
  rr(x, t, w, h, r, fill, stroke, lw) {
    lw = lw || 0.75;
    const i = stroke ? lw / 2 : 0;
    const x0 = x + i,
      y0 = this.Y(t + h) + i,
      x1 = x + w - i,
      y1 = this.Y(t) - i;
    r = Math.max(0, Math.min(r - i, (x1 - x0) / 2, (y1 - y0) / 2));
    const k = 0.5523 * r;
    const p = [
      calN(x0 + r) + ' ' + calN(y0) + ' m',
      calN(x1 - r) + ' ' + calN(y0) + ' l',
      calN(x1 - r + k) + ' ' + calN(y0) + ' ' + calN(x1) + ' ' + calN(y0 + r - k) + ' ' + calN(x1) + ' ' + calN(y0 + r) + ' c',
      calN(x1) + ' ' + calN(y1 - r) + ' l',
      calN(x1) + ' ' + calN(y1 - r + k) + ' ' + calN(x1 - r + k) + ' ' + calN(y1) + ' ' + calN(x1 - r) + ' ' + calN(y1) + ' c',
      calN(x0 + r) + ' ' + calN(y1) + ' l',
      calN(x0 + r - k) + ' ' + calN(y1) + ' ' + calN(x0) + ' ' + calN(y1 - r + k) + ' ' + calN(x0) + ' ' + calN(y1 - r) + ' c',
      calN(x0) + ' ' + calN(y0 + r) + ' l',
      calN(x0) + ' ' + calN(y0 + r - k) + ' ' + calN(x0 + r - k) + ' ' + calN(y0) + ' ' + calN(x0 + r) + ' ' + calN(y0) + ' c',
      'h',
    ].join(' ');
    const fs = fill && stroke ? 'B' : fill ? 'f' : 'S';
    this.op(
      'q ' + (fill ? calRgb(fill) + ' rg ' : '') + (stroke ? calRgb(stroke) + ' RG ' + lw + ' w ' : '') + p + ' ' + fs + ' Q',
    );
  },
  circle(cx, cy, r, fill, stroke, lw) {
    this.rr(cx - r, cy - r, 2 * r, 2 * r, r, fill, stroke, lw);
  },
  line(x1, t1, x2, t2, color, lw, dash) {
    this.op(
      'q ' +
        calRgb(color) +
        ' RG ' +
        (lw || 0.75) +
        ' w ' +
        (dash ? '[' + dash.join(' ') + '] 0 d ' : '') +
        calN(x1) +
        ' ' +
        calN(this.Y(t1)) +
        ' m ' +
        calN(x2) +
        ' ' +
        calN(this.Y(t2)) +
        ' l S Q',
    );
  },
  poly(pts, color, lw) {
    if (pts.length < 2) return;
    this.op(
      'q ' +
        calRgb(color) +
        ' RG ' +
        (lw || 0.9) +
        ' w 1 j 1 J ' +
        pts.map((p, i) => calN(p[0]) + ' ' + calN(this.Y(p[1])) + (i ? ' l' : ' m')).join(' ') +
        ' S Q',
    );
  },
  /* Text at a baseline. a: 'l' starts at x, 'c' centres on it, 'r' ends at it. */
  text(x, base, s, f, size, color, ls, a) {
    s = String(s == null ? '' : s);
    if (!s) return 0;
    const w = this.d.ttWidth(s, f, size, ls);
    this.d.ttText(a === 'c' ? x - w / 2 : a === 'r' ? x - w : x, base, s, f, size, color, ls);
    return w;
  },
  w(s, f, size, ls) {
    return this.d.ttWidth(s, f, size, ls);
  },
  /* Lines no wider than w, broken between words. */
  wrap(s, f, size, ls, w) {
    const out = [];
    String(s == null ? '' : s)
      .split(/\n/)
      .forEach((par) => {
        let cur = '';
        par
          .split(/\s+/)
          .filter(Boolean)
          .forEach((word) => {
            const t = cur ? cur + ' ' + word : word;
            if (!cur || this.w(t, f, size, ls) <= w) cur = t;
            else {
              out.push(cur);
              cur = word;
            }
          });
        out.push(cur);
      });
    return out;
  },
  /* Text squeezed to fit a width: smaller first, then cut. A value on a
     certificate is never allowed to run over the next box. */
  fit(x, base, s, f, size, color, ls, a, maxW, minSize) {
    s = String(s == null ? '' : s);
    let sz = size;
    while (sz > (minSize || size * 0.72) && this.w(s, f, sz, ls) > maxW) sz -= 0.25;
    if (this.w(s, f, sz, ls) > maxW) {
      while (s.length > 1 && this.w(s + '…', f, sz, ls) > maxW) s = s.slice(0, -1);
      s += '…';
    }
    return this.text(x, base, s, f, sz, color, ls, a);
  },
  img(src, x, t, w, h) {
    if (src) this.d.imageAt(src, x, this.Y(t + h), w, h);
  },
};

/* ---- the letter-spacing the page set, per kind of text --------------- */
export const CAL_LS = {
  kicker: 1.875,
  title: -0.3,
  label: 0.44,
  head: 0.744,
  sect: 0.887,
  date: 0.566,
  role: 0.495,
  end: 1.5,
  company: 0.13,
  pass: 0.23,
};

/* ---- the lab's own furniture ----------------------------------------- */
export function calStatic() {
  return typeof CAL_IMAGES !== 'undefined' ? CAL_IMAGES : { logo: '', badges: [] };
}

/* The strip along the top, the letterhead, the title and the box of
   numbers. Returns where the body starts. */
export function calHead(P, T, v, page, pages) {
  const c = T.compact;
  P.rect(0, 0, 430, 11.5, CAL_C.navy);
  P.rect(430, 0, 84, 11.5, CAL_C.red);
  P.rect(514, 0, 81, 11.5, CAL_C.gold);
  const S = calStatic();
  if (S.logo) c ? P.img(S.logo, 31.5, 21.75, 66.75, 31.5) : P.img(S.logo, 31.5, 22.5, 75.75, 35.25);
  P.text(CAL_R, c ? 32.25 : 34.5, 'Premier Tubular Inspection Services (Pvt) Ltd.', 'B', 13, CAL_C.navy, CAL_LS.company, 'r');
  P.text(
    CAL_R,
    c ? 43.5 : 46.5,
    'Calibration Laboratory  ·  E-69, Block 6, P.E.C.H.S., Karachi 75400, Pakistan',
    'R',
    7,
    CAL_C.grey,
    0,
    'r',
  );
  P.text(CAL_R, c ? 54 : 56.25, T.form, 'R', 7, CAL_C.grey, 0, 'r');
  P.rect(CAL_L, c ? 62.25 : 66, CAL_W, 0.75, CAL_C.line);
  const top = c ? 68.25 : 74.25;
  P.text(CAL_L - 0.33, top + (c ? 16.5 : 13.5), 'CERTIFICATE OF CALIBRATION', 'B', 7, CAL_C.red, CAL_LS.kicker);
  P.text(CAL_L - 0.33, top + (c ? 32.25 : 31.5), T.title, 'X', c ? 15 : 17, CAL_C.navy, c ? -0.22 : CAL_LS.title);
  /* The box of numbers grows to the left, cell by cell, to fit what is
     in it: the certificate number on navy, then the id, then the page. */
  const cells = [
    ['CERTIFICATE NO.', v.certNo || '—', true],
    [T.idLabel, v.idValue || '—'],
    ['PAGE', page + ' of ' + pages],
  ];
  const ws = cells.map(([l, val]) => Math.max(P.w(l, 'R', 6.2, CAL_LS.head), P.w(val, 'B', 10.5, 0)) + 19.2);
  const h = 35.25,
    total = ws.reduce((a, b) => a + b, 0) + 0.75 * (cells.length + 1);
  let x = CAL_R - total + 0.75;
  P.rr(CAL_R - total, top, total, h, 3, null, CAL_C.line, 0.75);
  cells.forEach(([l, val, dark], i) => {
    if (dark) P.rect(x, top + 0.75, ws[i], h - 1.5, CAL_C.navy);
    if (i) P.rect(x - 0.75, top + 0.75, 0.75, h - 1.5, CAL_C.line);
    P.text(x + 9.6, top + 12, l, 'R', 6.2, dark ? CAL_C.white : CAL_C.grey, CAL_LS.head);
    P.text(x + 9.6, top + 24.75, val, 'B', 10.5, dark ? CAL_C.white : CAL_C.ink, 0);
    x += ws[i] + 0.75;
  });
  return top + h + (c ? 6.75 : 7.5);
}
/* The watermark: PTIS across the middle of the page, very faint. */
export function calWatermark(P) {
  P.d.ttText(187.09, 554.36, 'PTIS', 'X', 120, CAL_C.wm, -2.26, 28);
}
/* The badges, the rule above them and the navy bar - the same place on
   every page. */
export function calFoot(P) {
  const S = calStatic();
  P.rect(CAL_L, 768.75, CAL_W, 0.75, CAL_C.line);
  (S.badges || []).forEach((b) => P.img(b.src, b.x, b.y, b.w, b.h));
  P.rect(0, 818.25, 595.5, 24, CAL_C.navy);
  const w1 = P.text(CAL_L - 0.33, 832.5, 'PTIS Calibration Lab', 'B', 6.6, CAL_C.white, 0);
  P.text(CAL_L - 0.33 + w1, 832.5, '  ·  E-69, Block 6, P.E.C.H.S., Karachi, Sindh 75400', 'R', 6.6, CAL_C.foot, 0);
  P.text(
    CAL_R,
    832.5,
    'calibration@premiertubular.com  ·  www.premiertubular.com  ·  +92-21-34533739 / 3459070',
    'R',
    6.6,
    CAL_C.foot,
    0,
    'r',
  );
}
/* How far a heading stands above its box: 18pt, 17.25 on the compact
   multimeter page. Set per certificate by calDraw. */
export let CAL_HB = 18;
/* A numbered heading with its rule running out to the edge of its column. */
export function calSect(P, x, t, w, n, title) {
  P.circle(x + 6.375, t + 6.75, 6.375, CAL_C.navy);
  P.text(x + 6.375, t + 9, String(n), 'B', 6.6, CAL_C.white, 0, 'c');
  const tw = P.text(x + 18.36, t + 9, title, 'B', 7.39, CAL_C.navy, CAL_LS.sect);
  const rx = x + 18.36 + tw + 6.5;
  if (rx < x + w) P.rect(rx, t + 6, x + w - rx, 0.75, CAL_C.line);
  return t + CAL_HB;
}
/* A box of labelled values: rows of cells, each a fraction of the width. */
export function calGrid(P, x, t, w, rows, v) {
  const rh = 26.25,
    h = rows.length * rh;
  P.rr(x, t, w, h + 0.75, 3, '#ffffff', CAL_C.line, 0.75);
  rows.forEach((row, ri) => {
    const ry = t + ri * rh;
    if (ri) P.rect(x + 0.75, ry, w - 1.5, 0.75, CAL_C.line);
    let cx = x + 0.75;
    const inner = w - 1.5;
    row.forEach((cell, ci) => {
      const cw = inner * cell[2];
      if (ci) P.rect(cx - 0.75, ry + 0.75, 0.75, rh - 0.75, CAL_C.line);
      P.text(cx + 6.47, ry + 9, cell[1], 'R', 6.29, CAL_C.grey, CAL_LS.label);
      /* a standard's "Calibrated / Due" is entered as two dates */
      const k = cell[0],
        raw = /calDue$/.test(k) && !v[k] ? calSpan(v[k.replace('calDue', 'cal')], v[k.replace('calDue', 'due')]) : v[k];
      P.fit(cx + 6.47, ry + 20.25, calVal(raw), 'S', 8.4, CAL_C.ink, 0, 'l', cw - 12);
      cx += cw;
    });
  });
  return t + h + 0.75;
}
export function calVal(s) {
  s = s == null ? '' : String(s).trim();
  return s === '' ? '—' : s;
}

/* ---- dates ------------------------------------------------------------ */
export const CAL_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/* "2026-10-08" as the certificate writes it, "08 Oct 2026"; anything that
   is not a date - "New" - as it was typed. */
export function calDate(s) {
  s = String(s == null ? '' : s).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? m[3] + ' ' + CAL_MON[+m[2] - 1] + ' ' + m[1] : s;
}
export function calSpan(a, b) {
  a = calDate(a);
  b = calDate(b);
  return a && b ? a + ' → ' + b : a || b || '';
}

/* ---- numbers ------------------------------------------------------------ */
export function calNum(s) {
  if (s == null) return NaN;
  const t = String(s)
    .replace(/[,\s]/g, '')
    .replace(/−/g, '-')
    .replace(/^[±≥≤<>~=≈]+/, '');
  const m = /^[-+]?\d*\.?\d+(e[-+]?\d+)?/i.exec(t);
  return m ? parseFloat(m[0]) : NaN;
}
export function calDp(s) {
  const m = /\.(\d+)/.exec(String(s || ''));
  return m ? m[1].length : 0;
}
export function calSigned(n, dp) {
  if (!isFinite(n)) return '';
  const s = Math.abs(n).toFixed(dp);
  return (+s === 0 ? '' : n < 0 ? '−' : '+') + s;
}
/* ---- the six certificates -----------------------------------------------
   What each one asks for and how its page is laid out. Section numbers are
   counted, not written: a pair of boxes side by side takes two.

   A results column: [key, heading, sub-heading, width (pt), kind]
     kind: 'n' the line number, 'l' left, 'c' centred, 'b' centred bold,
           'res' the PASS / FAIL pill, and a function of the row for a value
           worked out rather than typed.
   ------------------------------------------------------------------------ */
export const CAL_UUT = (o) => {
  o = o || {};
  return [
    [
      ['customer', 'CUSTOMER', 0.5],
      ['location', 'INSTRUMENT LOCATION / TAG', 0.5],
    ],
    [
      ['instrument', 'INSTRUMENT', 0.25],
      ['manufacturer', 'MANUFACTURER', 0.25],
      ['model', 'MODEL', 0.25],
      ['serial', 'SERIAL NO.', 0.25],
    ],
    [
      ['range', 'RANGE', 0.25],
      ['accuracy', o.acc || 'ACCURACY CLASS', 0.25],
      [o.resKey || 'resolution', o.res || 'RESOLUTION (LEAST COUNT)', 0.25],
      ['condition', 'CONDITION ON RECEIPT', 0.25],
    ],
  ];
};
export const CAL_REF = (p) => {
  p = p || 'ref_';
  return [
    [
      [p + 'eq', 'EQUIPMENT', 2 / 3],
      [p + 'make', 'MAKE', 1 / 3],
    ],
    [
      [p + 'serial', 'SERIAL NO.', 1 / 3],
      [p + 'cert', 'CERTIFICATE NO. / TRACEABILITY', 2 / 3],
    ],
    [
      [p + 'calDue', 'CALIBRATED / DUE', 2 / 3],
      [p + 'model', 'MODEL', 1 / 3],
    ],
  ];
};
export const CAL_METHOD = [
  [['procedure', 'PROCEDURE', 1]],
  [
    ['method', 'METHOD', 2 / 3],
    ['place', 'PLACE', 1 / 3],
  ],
  [
    ['temp', 'TEMPERATURE', 2 / 3],
    ['rh', 'REL. HUMIDITY', 1 / 3],
  ],
];
export const CAL_STATEMENT = {
  spec: [
    [
      'We certify that the above-mentioned equipment has been calibrated to meet the manufacturer’s specification and accuracy. ',
      0,
    ],
    ['The results reported relate only to the item calibrated', 1],
    [
      ' at the time and under the conditions stated. This certificate shall not be reproduced except in full without the written approval of Premier Tubular Inspection Services (Pvt) Ltd.',
      0,
    ],
  ],
  req: [
    ['We certify that the above-mentioned equipment has been calibrated to meet the specified requirements. ', 0],
    ['The results reported relate only to the item calibrated', 1],
    [
      ' at the time and under the conditions stated. This certificate shall not be reproduced except in full without the written approval of Premier Tubular Inspection Services (Pvt) Ltd.',
      0,
    ],
  ],
};
/* Worked out from the row, for the column that is a difference: typed
   if the inspector typed it, otherwise UUT minus reference. */
export const calDiff = (a, b, style) => (r) => {
  const A = calNum(r[a]),
    B = calNum(r[b]);
  if (!isFinite(A) || !isFinite(B)) return '';
  const dp = Math.max(calDp(r[a]), calDp(r[b]));
  const d = A - B;
  if (style === 'plain') return (+d.toFixed(dp) === 0 ? '0' : '') + (d < 0 ? '-' : '') + Math.abs(d).toFixed(dp);
  return +Math.abs(d).toFixed(dp) === 0 ? (0).toFixed(dp) : calSigned(d, dp);
};
export const CAL_MM_COLS = [
  ['range', 'Range', '', 90, 'l'],
  ['applied', 'Applied', '', 94.5, 'c'],
  ['measured', 'Measured', '', 94.5, 'c'],
  ['dev', 'Deviation', '', 93.75, 'c'],
  ['unc', 'Expanded Uncertainty', 'U, k = 2', 94.5, 'c'],
  ['res', 'Result', '', 63.75, 'res'],
];

export const CAL_TYPES = {
  'Certificate Of Calibration Pressure Gauge': {
    key: 'PG',
    code: 'CALPG',
    title: 'Pressure Gauge',
    form: 'Form FM-010-12  |  Issue 01  |  Dated 27 Feb 2020',
    idLabel: 'WORK ORDER',
    idKey: 'wo',
    uut: CAL_UUT(),
    method: CAL_METHOD,
    table: {
      head: 23.25,
      row: 17.25,
      body: 8.2,
      hs: 6.9,
      pad: 6.4,
      pill: [31.5, 10.5, 6.6],
      cols: [
        ['n', '#', '', 17.25, 'n'],
        ['set', 'Set Value', '', 56.25, 'c'],
        ['ref', 'Reference Reading', '', 102.75, 'c'],
        ['uut', 'UUT Reading', '', 74.25, 'c'],
        ['err', 'Error (UUT − Ref)', '', 94.5, 'c', calDiff('uut', 'ref', 'plain')],
        ['unc', 'Expanded Uncertainty U', 'k = 2', 129.75, 'c'],
        ['res', 'Result', '', 56.25, 'res'],
      ],
    },
    note: 'Expanded uncertainty = standard uncertainty × coverage factor k = 2 (≈ 95 % coverage probability).',
    plot: { kind: 'error', title: 'ERROR PLOT', h: 91.5 },
    assess: {
      kind: 'checks',
      items: [
        ['phys', 'Physical condition', 'Good — Accepted'],
        ['perf', 'Performance', 'Accepted'],
        ['sticker', 'Calibration sticker / tag', 'Affixed'],
        ['where', 'Location of calibration', 'At Site'],
      ],
    },
    verdicts: ['SATISFACTORY', 'NOT SATISFACTORY'],
    verdictText: 'All errors are within the manufacturer’s specified accuracy (decision rule: simple acceptance, ILAC-G8).',
    dates: [
      ['received', 'RECEIVED'],
      ['calibrated', 'CALIBRATED'],
      ['issued', 'ISSUED'],
      ['due', 'CALIBRATION DUE'],
    ],
    roles: ['CALIBRATED BY', 'CHECKED BY', 'LAB IN-CHARGE / APPROVED SIGNATORY'],
    statement: 'spec',
    /* Pass when the error is inside the MPE, the decision rule the
      certificate quotes. */
    pass: (r, f) => {
      const e = calNum(r.err || calDiff('uut', 'ref', 'plain')(r)),
        m = calNum(f.mpe);
      return isFinite(e) && isFinite(m) ? Math.abs(e) <= m : null;
    },
  },

  'Certificate Of Calibration Digital Multimeter': {
    key: 'MM',
    code: 'CALDMM',
    title: 'Digital Multimeter',
    compact: true,
    form: 'Form FM-010-15  |  Issue 01  |  Dated 01 Jan 2018',
    idLabel: 'WORK ORDER / PO',
    idKey: 'wo',
    uut: CAL_UUT({ acc: 'ACCURACY' }),
    method: [
      [
        ['method', 'METHOD', 2 / 3],
        ['place', 'PLACE', 1 / 3],
      ],
      [
        ['temp', 'TEMPERATURE', 2 / 3],
        ['rh', 'REL. HUMIDITY', 1 / 3],
      ],
      [['functions', 'FUNCTIONS CALIBRATED', 1]],
    ],
    table: { head: 18.75, row: 13.5, body: 7.8, hs: 6.6, pad: 3.07, pill: [29.25, 8.25, 6.2], cols: CAL_MM_COLS },
    groups: [
      ['acv', 'AC Voltage', '± (0.7 % + 2)'],
      ['dcv', 'DC Voltage', '± (0.5 % + 2)'],
      ['ohm', 'Resistance', '± (0.6 % + 1)'],
      ['aca', 'AC Current', '± (1.0 % + 2)'],
      ['dca', 'DC Current', '± (1 % rdg + 2 digits)'],
      ['cap', 'Capacitance', '± (1 % rdg + 2 digits)'],
    ],
    note: 'Expanded uncertainty = standard uncertainty × coverage factor k = 2 (≈ 95 % coverage probability).',
    assess: {
      kind: 'grid',
      items: [
        ['phys', 'PHYSICAL CONDITION', 'Good — Accepted'],
        ['perf', 'PERFORMANCE', 'Accepted'],
        ['sticker', 'STICKER / TAG', 'Affixed'],
        ['where', 'CALIBRATED AT', 'PTIS Lab'],
      ],
    },
    verdicts: ['SATISFACTORY', 'NOT SATISFACTORY'],
    verdictText: 'The results of measurement in all ranges were found within the manufacturer’s specified accuracy.',
    dates: [
      ['received', 'RECEIVED'],
      ['calibrated', 'CALIBRATED'],
      ['issued', 'ISSUED'],
      ['due', 'CALIBRATION DUE'],
    ],
    roles: ['CALIBRATED BY', 'CHECKED BY', 'LAB IN-CHARGE / APPROVED SIGNATORY'],
    statement: 'spec',
  },

  'Certificate Of Calibration UT Wall Thickness Gauge': {
    key: 'UT',
    code: 'CALUT',
    title: 'UT Wall Thickness Gauge',
    form: 'Form FM-010-05  |  Issue 01  |  Dated 27 Feb 2020',
    idLabel: 'EQUIPMENT ID',
    idKey: 'equipId',
    uut: CAL_UUT(),
    method: CAL_METHOD,
    table: {
      head: 20.25,
      row: 18,
      body: 8.3,
      hs: 6.9,
      pad: 7.03,
      pill: [29.25, 8.25, 6.2],
      cols: [
        ['n', 'Step', '', 47.25, 'n'],
        ['ref', 'Reference Thickness', 'mm', 105, 'c'],
        ['meas', 'Measured Value', 'mm', 105, 'b'],
        ['dev', 'Deviation', 'mm', 102.75, 'c', calDiff('meas', 'ref')],
        [
          'tol',
          'Tolerance',
          'mm (± 0.5 % of H)',
          107.25,
          'c',
          (r) => {
            const h = calNum(r.ref);
            return isFinite(h) ? '± ' + (h * 0.005).toFixed(2) : '';
          },
        ],
        ['res', 'Result', '', 63.75, 'res'],
      ],
    },
    note: 'Tolerance = ± 0.5 % of H, where H is the thickness of the tested step.',
    plot: { kind: 'tol', title: 'ERROR PLOT', h: 102 },
    assess: {
      kind: 'values',
      items: [
        [
          'steps',
          'Steps checked',
          (r) =>
            r.rows.filter((x) => isFinite(calNum(x.ref))).length +
            (() => {
              const h = r.rows.map((x) => calNum(x.ref)).filter(isFinite);
              return h.length ? ' (' + Math.min(...h) + ' – ' + Math.max(...h) + ' mm)' : '';
            })(),
        ],
        [
          'maxdev',
          'Maximum deviation',
          (r) => {
            const d = r.rows.map((x) => calNum(x.dev || calDiff('meas', 'ref')(x))).filter(isFinite);
            if (!d.length) return '';
            const m = d.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
            return calSigned(m, 2) + ' mm';
          },
        ],
      ],
    },
    verdicts: ['WITHIN TOLERANCE', 'OUT OF TOLERANCE'],
    verdictText: 'All parameters were found to be within the specified tolerance limits.',
    dates: [
      ['previous', 'PREVIOUS CALIBRATION'],
      ['calibrated', 'CALIBRATED ON'],
      ['due', 'CALIBRATION DUE'],
    ],
    roles: ['CALIBRATED BY', 'CHECKED BY', 'IN-CHARGE, PTIS QC LAB'],
    statement: 'spec',
    pass: (r) => {
      const d = calNum(r.dev || calDiff('meas', 'ref')(r)),
        h = calNum(r.ref);
      return isFinite(d) && isFinite(h) ? Math.abs(d) <= h * 0.005 + 1e-9 : null;
    },
  },

  'Certificate Of Calibration AC Yoke': {
    key: 'ACY',
    code: 'CALACY',
    title: 'AC Yoke',
    form: 'Form FM-010-06  |  Issue 02  |  Dated 05 Sep 2019',
    idLabel: 'EQUIPMENT ID',
    idKey: 'equipId',
    uut: CAL_UUT(),
    twoStandards: true,
    method: [
      [['procedure', 'PROCEDURE', 1]],
      [
        ['method', 'METHOD', 0.4],
        ['place', 'PLACE', 0.2],
        ['temp', 'TEMPERATURE', 0.2],
        ['rh', 'REL. HUMIDITY', 0.2],
      ],
    ],
    table: {
      head: 12.75,
      row: 16.5,
      body: 8.3,
      hs: 6.9,
      pad: 7.03,
      pill: [29.25, 8.25, 6.2],
      cols: [
        ['param', 'Parameter', '', 191.25, 'l'],
        ['meas', 'Measured', '', 135, 'b'],
        ['limit', 'Acceptance Limit', '', 135.75, 'c'],
        ['res', 'Result', '', 69, 'res'],
      ],
    },
    fixedRows: [
      ['Input Power', '± 5 % of input power'],
      ['Leg Spacing', '2 to 4 in from center'],
      ['Magnetising Current — Open Circuit', 'Maximum 3 A'],
      ['Magnetising Current — Closed Circuit', 'Maximum 2.5 A'],
      ['Lifting Capacity', 'Able to lift 10 lb test plate'],
    ],
    assess: {
      kind: 'grid',
      items: [
        ['phys', 'PHYSICAL CONDITION', 'Accepted'],
        ['legs', 'LEG ARTICULATION', 'Accepted'],
        ['perf', 'PERFORMANCE', 'Accepted'],
        ['sticker', 'STICKER / TAG', 'Affixed'],
      ],
    },
    verdicts: ['FIT FOR USE', 'NOT FIT FOR USE'],
    verdictText: 'Lifted the 10 lb test plate satisfactorily. All parameters within acceptance limits.',
    dates: [
      ['previous', 'PREVIOUS CALIBRATION'],
      ['calibrated', 'CALIBRATED ON'],
      ['due', 'CALIBRATION DUE'],
    ],
    roles: ['CALIBRATED BY', 'CHECKED BY', 'LAB IN-CHARGE / APPROVED SIGNATORY'],
    statement: 'spec',
  },

  'Certificate Of Calibration Black Light (UV-A Lamp)': {
    key: 'BL',
    code: 'CALBL',
    title: 'Black Light (UV-A Lamp)',
    form: 'Form FM-010-18  |  Issue 02  |  Dated 27 Feb 2020',
    idLabel: 'EQUIPMENT ID',
    idKey: 'equipId',
    uut: CAL_UUT(),
    method: CAL_METHOD,
    table: {
      head: 20.25,
      row: 20.5,
      body: 8.3,
      hs: 6.9,
      pad: 7.03,
      pill: [29.25, 8.25, 6.2],
      cols: [
        ['n', '#', '', 36.75, 'n'],
        ['time', 'Time After Start', 'min', 108, 'c'],
        ['uva', 'UV-A Intensity at 15 in', 'µW/cm²', 107.25, 'b'],
        ['power', 'Power Consumption', 'W', 108, 'c'],
        ['limit', 'Acceptance Limit', 'µW/cm²', 107.25, 'c'],
        ['res', 'Result', '', 63.75, 'res'],
      ],
    },
    plot: { kind: 'min', title: 'INTENSITY PLOT', h: 103.5 },
    assess: {
      kind: 'checks',
      items: [
        ['phys', 'Physical condition', 'Good — Accepted'],
        ['perf', 'Performance', 'Accepted'],
        ['sticker', 'Calibration sticker / tag', 'Affixed'],
      ],
    },
    verdicts: ['FIT FOR USE', 'NOT FIT FOR USE'],
    verdictText: 'UV-A intensity remained above 1,000 µW/cm² at 15 in throughout the 60-minute test.',
    dates: [
      ['previous', 'PREVIOUS CALIBRATION'],
      ['calibrated', 'CALIBRATED ON'],
      ['due', 'CALIBRATION DUE'],
    ],
    roles: ['PERFORMED BY', 'CHECKED BY', 'IN-CHARGE, PTIS QC LAB'],
    statement: 'spec',
    pass: (r) => {
      const v = calNum(r.uva),
        l = calNum(r.limit);
      return isFinite(v) && isFinite(l) ? v >= l : null;
    },
  },

  'Certificate Of Calibration Drift Mandrel': {
    key: 'DM',
    code: 'CALDM',
    title: 'Drift Mandrel',
    form: 'Form FM-010-16  |  Issue 02  |  Dated 27 Feb 2020',
    idLabel: 'EQUIPMENT ID',
    idKey: 'equipId',
    uut: CAL_UUT({ res: 'FABRICATION / IN-SERVICE DATE', resKey: 'fabDate' }),
    method: CAL_METHOD,
    table: {
      head: 21,
      row: 20.25,
      body: 8.3,
      hs: 6.9,
      pad: 7.03,
      pill: [29.25, 8.25, 6.2],
      cols: [
        ['pos', 'Position', '', 84.75, 'l'],
        ['od0', 'OD at 000°', 'mm', 127.5, 'b'],
        ['od90', 'OD at 090°', 'mm', 127.5, 'b'],
        ['lim', 'Acceptance Limits', 'mm', 127.5, 'c', (r, f) => (f.limLo && f.limHi ? f.limLo + ' – ' + f.limHi : '')],
        ['res', 'Result', '', 63.75, 'res'],
      ],
    },
    fixedRows: [['Start'], ['Middle'], ['End']],
    driftBar: true,
    plot: { kind: 'band', title: 'MEASUREMENT PLOT', h: 103.5 },
    assess: {
      kind: 'values',
      items: [
        [
          'readings',
          'Readings taken',
          (r) => {
            const n = r.rows.reduce((a, x) => a + (x.od0 ? 1 : 0) + (x.od90 ? 1 : 0), 0);
            return n ? n + ' (' + r.rows.filter((x) => x.od0 || x.od90).length + ' positions × 2 axes)' : '';
          },
        ],
        [
          'minmax',
          'Minimum / maximum OD measured',
          (r) => {
            const v = [].concat(...r.rows.map((x) => [calNum(x.od0), calNum(x.od90)])).filter(isFinite);
            return v.length ? Math.min(...v).toFixed(2) + ' / ' + Math.max(...v).toFixed(2) + ' mm' : '';
          },
        ],
      ],
    },
    verdicts: ['WITHIN LIMITS', 'OUT OF LIMITS'],
    verdictText: 'All measured OD values lie within the API 5CT acceptance limits.',
    dates: [
      ['previous', 'PREVIOUS CALIBRATION'],
      ['calibrated', 'CALIBRATED ON'],
      ['due', 'CALIBRATION DUE'],
    ],
    roles: ['PERFORMED BY', 'CHECKED BY', 'IN-CHARGE, PTIS QC LAB'],
    statement: 'req',
    pass: (r, f) => {
      const lo = calNum(f.limLo),
        hi = calNum(f.limHi),
        v = [calNum(r.od0), calNum(r.od90)].filter(isFinite);
      return v.length && isFinite(lo) && isFinite(hi) ? v.every((x) => x >= lo - 1e-9 && x <= hi + 1e-9) : null;
    },
  },
};
export const CAL_TYPE_LIST = Object.keys(CAL_TYPES);
export function calOf(type) {
  return CAL_TYPES[type] || null;
}

/* ---- one report's data ------------------------------------------------- */
/* The record keeps its certificate in rec.cal: the boxes in f, the
   result lines in rows (or, on the multimeter, one list per function in
   groups), and the conformity boxes in ok. */
export function calBag(rec, T) {
  rec.cal = rec.cal || {};
  const c = rec.cal;
  c.f = c.f || {};
  c.ok = c.ok || {};
  if (T.groups) {
    c.groups = c.groups || {};
    T.groups.forEach((g) => {
      c.groups[g[0]] = c.groups[g[0]] || [{}];
    });
  } else {
    c.rows = c.rows || [];
    if (T.fixedRows && !c.rows.length)
      c.rows = T.fixedRows.map((fr) => (T.key === 'ACY' ? { param: fr[0], limit: fr[1] } : { pos: fr[0] }));
    if (!c.rows.length) c.rows = [{}];
  }
  return c;
}
/* A column's value for a line: what was typed, else what it works out to. */
export function calCell(col, r, f) {
  const v = r[col[0]];
  if (v != null && String(v).trim() !== '') return String(v);
  return typeof col[5] === 'function' ? col[5](r, f) || '' : '';
}
/* PASS or FAIL: chosen, else decided by the certificate's own rule. */
export function calResult(T, r, f) {
  if (r.res === 'PASS' || r.res === 'FAIL') return r.res;
  if (r.res === '—') return '';
  const ok = T.pass ? T.pass(r, f) : null;
  return ok === true ? 'PASS' : ok === false ? 'FAIL' : '';
}
export function calFilled(r, T) {
  return T.table.cols.some((c) => c[4] !== 'n' && c[4] !== 'res' && String(r[c[0]] || '').trim() !== '');
}
/* ---- drawing the parts ------------------------------------------------- */
/* A results table, header and lines. rows are drawn as given; n0 is the
   number the first of them carries. Returns where the table ends. */
export function calTable(P, t, T, rows, f, n0) {
  const tb = T.table,
    cols = tb.cols,
    inner = CAL_W - 1.5;
  const h = 0.75 + tb.head + rows.length * tb.row + 0.75;
  P.rr(CAL_L, t, CAL_W, h, 3, null, CAL_C.line, 0.75);
  const hy = t + 0.75;
  P.rect(CAL_L + 0.75, hy, inner, tb.head, CAL_C.navy);
  let x = CAL_L + 0.75;
  const xs = cols.map((c) => {
    const a = x;
    x += c[3];
    return a;
  });
  cols.forEach((c, i) => {
    const left = c[4] === 'n' || c[4] === 'l',
      cx = left ? xs[i] + tb.pad : xs[i] + c[3] / 2,
      a = left ? 'l' : 'c';
    if (c[2]) {
      const b = hy + tb.head / 2 - 1.15;
      P.fit(cx, b, c[1], 'S', tb.hs, CAL_C.white, 0, a, c[3] - 4);
      P.fit(cx, b + 7.5, c[2], 'R', 6, CAL_C.white, 0, a, c[3] - 4);
    } else P.fit(cx, hy + tb.head / 2 + 2.4, c[1], 'S', tb.hs, CAL_C.white, 0, a, c[3] - 4);
  });
  rows.forEach((r, ri) => {
    const ry = hy + tb.head + ri * tb.row; // the divider at the top of the line
    const top = ry + 0.75,
      ch = tb.row - 0.75;
    if (ri % 2 === 1) P.rect(CAL_L + 0.75, ry, inner, tb.row, CAL_C.zebra);
    P.rect(CAL_L + 0.75, ry, inner, 0.75, CAL_C.line);
    const base = top + ch / 2 + 2.6;
    cols.forEach((c, i) => {
      const k = c[4];
      if (k === 'res') {
        const res = calResult(T, r, f);
        if (!res) return;
        /* the word sits on the line's own baseline, the pill around it */
        const [pw, ph, ps] = tb.pill,
          cx = xs[i] + c[3] / 2,
          py = base - ps * 0.36 - ph / 2;
        const pass = res === 'PASS';
        P.rr(cx - pw / 2, py, pw, ph, ph / 2, pass ? CAL_C.passBg : CAL_C.failBg);
        P.text(cx, base, res, 'B', ps, pass ? CAL_C.passFg : CAL_C.failFg, CAL_LS.pass, 'c');
        return;
      }
      const val = k === 'n' ? String(n0 + ri) : calCell(c, r, f);
      if (!val) return;
      const left = k === 'n' || k === 'l';
      P.fit(
        left ? xs[i] + tb.pad : xs[i] + c[3] / 2,
        base,
        val,
        k === 'b' ? 'B#' : 'R#',
        tb.body,
        CAL_C.ink,
        0,
        left ? 'l' : 'c',
        c[3] - 6,
      );
    });
  });
  return t + h;
}
/* The note under a table. */
export function calNote(P, t, s) {
  P.text(CAL_L - 0.33, t + 10.5, s, 'R', 6.8, CAL_C.grey, 0);
  return t + 19.5;
}

/* ---- the plots ------------------------------------------------------------ */
/* How far the x axis runs: a tenth past the largest value, up to a round
   number - 100 runs to 110, 10 to 11, 60 to 70. */
export function calXMax(mx) {
  const p = Math.pow(10, Math.floor(Math.log10(mx))),
    unit = mx / p >= 5 ? p : p / 10;
  return Math.ceil((mx * 1.1) / unit - 1e-9) * unit;
}
/* Rounded up to one significant figure. */
export function calSig1(v) {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / p - 1e-9) * p;
}
/* A tidy step for an axis: 1, 2, 2.5 or 5 times a power of ten. */
export function calStep(span, n) {
  const raw = span / (n || 4),
    p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= raw) return m * p;
  return 10 * p;
}
export function calTick(v, step, sign) {
  let dp = Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) + (step % 1 && String(step).includes('.5') ? 1 : 0);
  if (sign) dp = Math.max(dp, 1);
  const s = Math.abs(v).toFixed(Math.min(dp, 4));
  const body = Math.abs(v) >= 1000 ? Number(s).toLocaleString('en-US', { minimumFractionDigits: Math.min(dp, 4) }) : s;
  if (+s === 0) return sign ? (0).toFixed(Math.min(dp, 4)) : body;
  return (v < 0 ? '-' : sign ? '+' : '') + body;
}
export function calPlot(P, x, t, w, T, c) {
  const pl = T.plot,
    f = c.f,
    h = pl.h;
  P.rr(x, t, w, h, 3, '#ffffff', CAL_C.line, 0.75);
  const rows = (c.rows || []).filter((r) => calFilled(r, T));
  /* what is plotted, per kind */
  let pts = [],
    pts2 = [],
    xs = [],
    xLabels = null,
    yLines = [],
    xTitle = '',
    yTitle = '',
    legend = null,
    ySign = false,
    band = null,
    ptLabels = false;
  if (pl.kind === 'error') {
    pts = rows
      .map((r) => [calNum(r.set), calNum(calCell(T.table.cols[4], r, f)), calNum(r.unc)])
      .filter((p) => isFinite(p[0]) && isFinite(p[1]));
    const m = calNum(f.mpe);
    if (isFinite(m))
      yLines = [
        [m, '+MPE', 'above'],
        [-m, '−MPE', 'below'],
      ];
    xTitle = 'Nominal ' + (f.quantity || 'pressure') + ' (' + (f.unit || 'psi') + ')';
    yTitle = 'Error (' + (f.unit || 'psi') + ')';
    legend = ['Error ± U', 'MPE limits (±' + (isFinite(m) ? m : '—') + ' ' + (f.unit || 'psi') + ')'];
    ySign = true;
  } else if (pl.kind === 'tol') {
    pts = rows
      .map((r) => [calNum(r.ref), calNum(calCell(T.table.cols[3], r, f))])
      .filter((p) => isFinite(p[0]) && isFinite(p[1]));
    xTitle = 'Reference thickness (mm)';
    yTitle = 'Deviation (mm)';
    ySign = true;
  } else if (pl.kind === 'min') {
    pts = rows.map((r) => [calNum(r.time), calNum(r.uva)]).filter((p) => isFinite(p[0]) && isFinite(p[1]));
    const m = calNum((rows[0] || {}).limit);
    if (isFinite(m)) yLines = [[m, 'Min. ' + m.toLocaleString('en-US'), 'below']];
    xTitle = 'Time after switch-on (min)';
    yTitle = 'µW/cm²';
    ptLabels = true;
  } else if (pl.kind === 'band') {
    const all = c.rows || [];
    pts = all.map((r, i) => [i, calNum(r.od0)]).filter((p) => isFinite(p[1]));
    pts2 = all.map((r, i) => [i, calNum(r.od90)]).filter((p) => isFinite(p[1]));
    xLabels = all.map((r) => r.pos || '');
    const lo = calNum(f.limLo),
      hi = calNum(f.limHi);
    if (isFinite(lo) && isFinite(hi)) {
      band = [lo, hi];
      yLines = [
        [hi, 'Max ' + f.limHi, 'above'],
        [lo, 'Min ' + f.limLo, 'below'],
      ];
    }
    xTitle = 'Position along drift';
    yTitle = 'OD (mm)';
  }
  /* the y range: the data and the lines drawn across it, with room */
  let yv = [].concat(
    pts.map((p) => p[1] + (p[2] || 0)),
    pts.map((p) => p[1] - (p[2] || 0)),
    pts2.map((p) => p[1]),
    yLines.map((l) => l[0]),
  );
  if (pl.kind === 'tol') {
    const mx = Math.max(1, ...pts.map((p) => p[0]));
    yv.push(mx * 1.1 * 0.005, -mx * 1.1 * 0.005);
  }
  yv = yv.filter(isFinite);
  if (!yv.length) yv = [0, 1];
  let lo = Math.min(...yv),
    hi = Math.max(...yv),
    step;
  if (ySign) {
    /* symmetric: the largest value rounded up to one figure - 1.6 to 2,
       0.055 to 0.06 - and a tick at each half */
    const m = calSig1(Math.max(Math.abs(lo), Math.abs(hi)) || 1);
    lo = -m;
    hi = m;
    step = m / 2;
  } else if (pl.kind === 'band') {
    const b = band || [lo, hi];
    step = (b[1] - b[0]) / 3 || calStep(hi - lo, 3);
    lo = Math.min(lo, b[0]) - step;
    hi = Math.max(hi, b[1]) + step;
    lo = b[0] - Math.ceil((b[0] - lo) / step - 1e-9) * step;
    hi = b[1] + Math.ceil((hi - b[1]) / step - 1e-9) * step;
  } else {
    if (hi === lo) {
      hi += 1;
      lo -= 1;
    }
    step = calStep(hi - lo, 2);
    lo = Math.floor(lo / step + 1e-9) * step - step;
    hi = Math.ceil(hi / step - 1e-9) * step;
  }
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
  const yLab = ticks.map((v) => calTick(v, step, ySign));
  const labW = Math.max(...yLab.map((s) => P.w(s, 'R#', 5.26, 0)));
  const ax0 = x + 17.9 + labW,
    ax1 = x + w - (pl.kind === 'tol' || pl.kind === 'band' ? 15.3 : 13.8);
  const PAD = { error: [23.26, 21.66], tol: [12.01, 22.37], min: [12.76, 23.1], band: [12.76, 23.1] }[pl.kind];
  const ay0 = t + PAD[0],
    ay1 = t + h - PAD[1];
  const Y = (v) => ay1 - ((v - lo) / (hi - lo)) * (ay1 - ay0);
  /* x range: from nought to a tenth past the largest, or the positions */
  let X;
  if (xLabels) {
    const n = Math.max(1, xLabels.length);
    X = (i) => ax0 + ((i + 0.5) / n) * (ax1 - ax0);
  } else {
    const mx = Math.max(1e-9, ...pts.map((p) => p[0]));
    const xm = calXMax(mx);
    X = (v) => ax0 + (v / xm) * (ax1 - ax0);
    xs.push(0);
    pts.forEach((p) => {
      if (xs.indexOf(p[0]) < 0) xs.push(p[0]);
    });
  }
  if (band) P.rect(ax0, Y(band[1]), ax1 - ax0, Y(band[0]) - Y(band[1]), '#f1f8f3');
  ticks.forEach((v, i) => {
    P.line(ax0, Y(v), ax1, Y(v), CAL_C.grid, Math.abs(v) < 1e-12 && ySign ? 0.9 : 0.45);
    P.text(ax0 - 4.36, Y(v) + 1.9, yLab[i], 'R', 5.26, CAL_C.grey, 0, 'r');
  });
  const lbBase = ay1 + 9.1;
  if (xLabels) xLabels.forEach((s, i) => P.text(X(i), lbBase, s, 'R', 5.26, CAL_C.grey, 0, 'c'));
  else xs.forEach((v) => P.text(X(v), lbBase, String(+v.toFixed(4)), 'R', 5.26, CAL_C.grey, 0, 'c'));
  P.text((ax0 + ax1) / 2, lbBase + 5.25, xTitle, 'S', 5.41, CAL_C.ink, 0, 'c');
  P.d.ttText(x + 12.1, (ay0 + ay1) / 2 + P.w(yTitle, 'S', 5.41, 0) / 2, yTitle, 'S', 5.41, CAL_C.ink, 0, 90);
  /* the limits, dashed red */
  if (pl.kind === 'tol') {
    const xm = calXMax(Math.max(1e-9, ...pts.map((p) => p[0])));
    P.line(ax0, Y(0), ax1 - 2, Y(xm * 0.005), CAL_C.red, 0.75, [3, 2.25]);
    P.line(ax0, Y(0), ax1 - 2, Y(-xm * 0.005), CAL_C.red, 0.75, [3, 2.25]);
    P.text(ax1 - 1.74, Y(xm * 0.005) - 1.6, '+0.5 %', 'R', 5.26, CAL_C.grey, 0, 'r');
    P.text(ax1 - 1.74, Y(-xm * 0.005) + 6, '−0.5 %', 'R', 5.26, CAL_C.grey, 0, 'r');
  }
  yLines.forEach(([v, lab, where]) => {
    P.line(ax0, Y(v), ax1, Y(v), CAL_C.red, 0.75, [3, 2.25]);
    P.text(ax1 - 0.5, where === 'above' ? Y(v) - 1.9 : Y(v) + 6.3, lab, 'R', 5.26, CAL_C.grey, 0, 'r');
  });
  /* the legend */
  if (legend) {
    const lb = t + 12;
    P.rect(x + 9, lb - 2.25, 14.25, 0.75, CAL_C.navy);
    const w1 = P.text(x + 25.9, lb, legend[0], 'R', 6.4, CAL_C.grey, 0);
    const lx = x + 25.9 + w1 + 9.8;
    P.line(lx, lb - 1.875, lx + 14.25, lb - 1.875, CAL_C.red, 0.75, [2.25, 1.5]);
    P.text(lx + 17.1, lb, legend[1], 'R', 6.4, CAL_C.grey, 0);
  }
  if (pl.kind === 'band') {
    const lb = ay0 + 4.9,
      l0 = ax0 + 3.9;
    P.circle(l0, lb - 1.9, 2.1, CAL_C.navy);
    const lw1 = P.text(l0 + 4.36, lb, '000°', 'R', 5.26, CAL_C.grey, 0);
    const l1 = l0 + 4.36 + lw1 + 7.0;
    P.circle(l1, lb - 1.9, 2.1, '#ffffff', CAL_C.navy, 0.98);
    P.text(l1 + 4.36, lb, '090°', 'R', 5.26, CAL_C.grey, 0);
  }
  /* the data */
  if (pl.kind === 'band') {
    pts.forEach((p) => P.circle(X(p[0]) - 4.5, Y(p[1]), 2.1, CAL_C.navy));
    pts2.forEach((p) => P.circle(X(p[0]) + 4.5, Y(p[1]), 2.1, '#ffffff', CAL_C.navy, 0.98));
  } else {
    P.poly(
      pts.map((p) => [X(p[0]), Y(p[1])]),
      CAL_C.navy,
      0.9,
    );
    pts.forEach((p) => {
      if (p[2] > 0) {
        const u = Math.abs(p[2]);
        P.line(X(p[0]), Y(p[1] + u), X(p[0]), Y(p[1] - u), CAL_C.navy, 0.75);
        P.line(X(p[0]) - 2.25, Y(p[1] + u), X(p[0]) + 2.25, Y(p[1] + u), CAL_C.navy, 0.75);
        P.line(X(p[0]) - 2.25, Y(p[1] - u), X(p[0]) + 2.25, Y(p[1] - u), CAL_C.navy, 0.75);
      }
      P.circle(X(p[0]), Y(p[1]), 1.95, '#ffffff', CAL_C.navy, 0.98);
      if (ptLabels) P.text(X(p[0]), Y(p[1]) - 3.9, p[1].toLocaleString('en-US'), 'S', 5.26, CAL_C.ink, 0, 'c');
    });
  }
  return t + h;
}

/* ---- conformity -------------------------------------------------------------- */
export function calCheck(P, x, t, f) {
  P.rr(x, t, 9.75, 9.75, 1.5, CAL_C.navy);
  P.text(x + 4.875, t + 6.75, '✓', f || 'B', 6, CAL_C.white, 0, 'c');
}
/* Rows of a label and its answer, down the right-hand column. */
export function calAssessList(P, x, t, w, T, c) {
  const items = T.assess.items,
    rh = 18,
    h = items.length * rh + 0.75;
  P.rr(x, t, w, h, 3, '#ffffff', CAL_C.line, 0.75);
  items.forEach((it, i) => {
    const ry = t + 0.75 + i * rh;
    if (i) P.rect(x + 0.75, ry - 0.75, w - 1.5, 0.75, CAL_C.line);
    P.text(x + 8.4, ry + 11.25, it[1], 'R', 8.3, CAL_C.grey, 0);
    if (T.assess.kind === 'checks') {
      const ans = c.ok[it[0]] != null ? c.ok[it[0]] : it[2];
      if (!ans) return;
      const tw = P.w(ans, 'B', 7.39, 0),
        right = x + w - 8.25;
      P.text(right, ry + 11.25, ans, 'B', 7.39, CAL_C.ink, 0, 'r');
      calCheck(P, right - tw - 3.48 - 9.75, ry + 3.75);
    } else {
      const ans = c.ok[it[0]] || it[2]({ rows: c.rows || [], f: c.f });
      P.fit(x + w - 8.25, ry + 11.25, ans || '—', 'B', 8.3, CAL_C.ink, 0, 'r', w - 110);
    }
  });
  return t + h;
}
/* Four boxes in a row, each a label and a ticked answer. */
export function calAssessGrid(P, t, T, c) {
  const items = T.assess.items,
    h = 27,
    inner = CAL_W - 1.5,
    cw = inner / items.length;
  P.rr(CAL_L, t, CAL_W, h, 3, '#ffffff', CAL_C.line, 0.75);
  items.forEach((it, i) => {
    const cx = CAL_L + 0.75 + i * cw;
    if (i) P.rect(cx - 0.75, t + 0.75, 0.75, h - 1.5, CAL_C.line);
    P.text(cx + 6.47, t + 9, it[1], 'R', 6.29, CAL_C.grey, CAL_LS.label);
    const ans = c.ok[it[0]] != null ? c.ok[it[0]] : it[2];
    if (!ans) return;
    calCheck(P, cx + 6.75, t + 12.75, 'S');
    P.fit(cx + 19.8, t + 20.25, ans, 'S', 8.4, CAL_C.ink, 0, 'l', cw - 26);
  });
  return t + h;
}
/* The verdict, green when it passes and red when it does not. */
export function calVerdict(P, x, t, w, T, c, full) {
  const f = c.f,
    v = f.verdict || T.verdicts[0],
    bad = v === T.verdicts[1];
  const bg = bad ? CAL_C.badBg : CAL_C.okBg,
    ln = bad ? CAL_C.badLine : CAL_C.okLine,
    fg = bad ? CAL_C.failFg : CAL_C.passFg,
    tx = bad ? CAL_C.badText : CAL_C.okText;
  const text = f.verdictText != null && f.verdictText !== '' ? f.verdictText : bad ? '' : T.verdictText;
  /* The label and its words share the box as the page's flex row did:
     a long explanation squeezes the label's letter-spacing. */
  let vls = 0.35,
    lw = P.w(v, 'B', 10, vls),
    tx0 = x + 9.04 + lw + 7.35,
    tw = x + w - 9 - tx0;
  let lines = full ? [text] : P.wrap(text, 'R', 7, 0, tw);
  if (!full && lines.length >= 3) {
    vls = 0.1;
    lw = P.w(v, 'B', 10, vls);
    tx0 = x + 9.04 + lw + 7.35;
    tw = x + w - 9 - tx0;
    lines = P.wrap(text, 'R', 7, 0, tw);
  }
  const h = full ? 23.25 : Math.max(28.5, 10 + 9.4 * lines.length + (lines.length >= 3 ? 3 : 0));
  P.rr(x, t, w, h, 3, bg, ln, 0.75);
  P.text(x + (full ? 8.92 : 9.04), t + h / 2 + (full ? 3.5 : 2.8), v, 'B', 10, fg, vls);
  if (full) P.fit(tx0, t + h / 2 + 2.45, text, 'R', 7, tx, 0, 'l', x + w - 9 - tx0);
  else {
    const b0 = t + h / 2 - ((lines.length - 1) * 9.4) / 2 + 0.8;
    lines.forEach((ln2, i) => P.text(tx0, b0 + i * 9.4, ln2, 'R', 7, tx, 0));
  }
  return t + h;
}

/* ---- dates, signatures, the closing words ------------------------------------ */
export function calDateBoxes(P, t, T, f) {
  const n = T.dates.length,
    gap = 7.5,
    bw = (CAL_W - gap * (n - 1)) / n,
    h = 30.75;
  T.dates.forEach(([k, lab], i) => {
    const x = CAL_L + i * (bw + gap),
      due = k === 'due';
    if (due) P.rect(x, t, bw, h, CAL_C.dueBg);
    P.rect(x, t, 0.75, h, CAL_C.line);
    P.rect(x + bw - 0.75, t, 0.75, h, CAL_C.line);
    P.rect(x, t + h - 0.75, bw, 0.75, CAL_C.line);
    P.rect(x, t, bw, 1.5, due ? CAL_C.red : CAL_C.navy);
    P.text(x + 7.78, t + 10.5, lab, 'R', 6.29, CAL_C.grey, CAL_LS.date);
    P.fit(x + 7.78, t + 23.75, calDate(f[k]) || '—', 'B', 10, due ? CAL_C.red : CAL_C.navy, 0, 'l', bw - 14);
  });
  return t + h;
}
/* The three who sign: calibrated by (the report's inspector), checked by
   (its reviewer) and the lab's approving signatory - each with the
   signature off their employee record, and the approver's stamp in the
   corner, where the lab stamps its certificates. */
export function calSigns(P, t, T, rec) {
  const fl = rec.fields || {},
    c = rec.cal || {},
    f = c.f || {};
  const who = [fl.insp || '', fl.rev_by || '', f.appr || ''];
  const cols = [
    [CAL_L, 156.75],
    [199.5, 156.75],
    [367.5, 196.5],
  ];
  const line = t + 26;
  cols.forEach(([x, w], i) => {
    const nm = who[i];
    if (nm && typeof signStamp === 'function') {
      const sw = typeof signWidth === 'function' ? signWidth(P.d, nm, 27, 70, 'sign') : 0;
      if (sw) signStamp(P.d, nm, x + 5.25, P.Y(line + 0.75), 27, 70, 'sign');
    }
    P.rect(x, line, w, 0.75, CAL_C.sigLine);
    if (i < 2 && nm) P.fit(x - 0.33, line + 12, nm, 'B', 8.3, CAL_C.ink, 0, 'l', w);
    P.text(x - 0.33, line + 21.75, T.roles[i], 'R', 6.6, CAL_C.grey, CAL_LS.role);
  });
  /* the lab stamp: the approver's, or failing that the checker's */
  const st = who[2] || who[1];
  if (st && typeof signStamp === 'function') signStamp(P.d, st, 515.25, P.Y(t + 52.5), 48, 48.75, 'stamp');
  return line + 27;
}
export function calStatementRuns(P, t, T) {
  const runs = CAL_STATEMENT[T.statement || 'spec'],
    size = 6.49,
    maxW = CAL_W;
  /* word by word, keeping each word's weight */
  const words = [];
  runs.forEach(([s, b]) =>
    s.split(/(\s+)/).forEach((w) => {
      if (w) words.push([w, b]);
    }),
  );
  const lines = [[]];
  let lw = 0;
  words.forEach(([w, b]) => {
    const ww = P.w(w, b ? 'B' : 'R', size, 0);
    if (/^\s+$/.test(w)) {
      if (lines[lines.length - 1].length) {
        lines[lines.length - 1].push([w, b]);
        lw += ww;
      }
      return;
    }
    if (lw + ww > maxW && lines[lines.length - 1].length) {
      const l = lines[lines.length - 1];
      while (l.length && /^\s+$/.test(l[l.length - 1][0])) l.pop();
      lines.push([]);
      lw = 0;
    }
    lines[lines.length - 1].push([w, b]);
    lw += ww;
  });
  let base = t + 11.25;
  lines.forEach((l, i) => {
    let x = CAL_L - 0.33;
    l.forEach(([w, b]) => {
      x += P.text(x, base, w, b ? 'B' : 'R', size, b ? CAL_C.ink : CAL_C.grey, 0);
    });
    if (i < lines.length - 1) base += 9;
  });
  return base;
}

/* ---- the whole certificate ---------------------------------------------------- */
export const CAL_BODY_END = 762.75; // the rule above the badges is at 768.75
export const CAL_LAST_END = 767; // the closing words may run to just above it
export function calDraw(doc, rec, pages) {
  const T = calOf(rec.type),
    c = calBag(rec, T),
    f = c.f;
  const P = new CalPen(doc);
  CAL_HB = T.compact ? 17.25 : 18;
  const v = { certNo: f.certNo, idValue: f[T.idKey] };
  let page = 1,
    t = 0,
    n = 1;
  const start = () => {
    calWatermark(P);
    calFoot(P);
    t = calHead(P, T, v, page, pages);
  };
  /* The parts that close a page the certificate goes on from: its dates,
     and where it goes on to. */
  const closeH = 30.75 + 20;
  const breakPage = () => {
    const ty = 720;
    calDateBoxes(P, ty, T, f);
    P.text(297.75, ty + 42, '— CONTINUED ON PAGE ' + (page + 1) + ' —', 'R', 6.6, CAL_C.grey, CAL_LS.end, 'c');
    doc.newPage();
    page++;
    start();
    t = calSect(P, CAL_L, t, CAL_W, 1, 'CUSTOMER & UNIT UNDER TEST');
    t = calGrid(P, CAL_L, t, CAL_W, T.uut, f) + 6;
  };
  const room = (h, last) => t + h <= (last ? CAL_BODY_END : CAL_BODY_END - closeH);
  start();
  /* 1 - customer and unit under test */
  t = calSect(P, CAL_L, t, CAL_W, n++, 'CUSTOMER & UNIT UNDER TEST');
  t = calGrid(P, CAL_L, t, CAL_W, T.uut, f) + 6;
  /* 2, 3 - the reference standard(s) and the method */
  if (T.twoStandards) {
    t = calSect(P, CAL_L, t, CAL_W, n++, 'REFERENCE STANDARD & TRACEABILITY');
    const hw = (CAL_W - 11.25) / 2;
    P.text(CAL_L - 0.33, t + 7.15, 'Standard 1', 'B', 7.8, CAL_C.navy, 0);
    P.text(CAL_L + hw + 11.25 - 0.21, t + 7.15, 'Standard 2', 'B', 7.8, CAL_C.navy, 0);
    const b1 = calGrid(P, CAL_L, t + 12, hw, CAL_REF('ref_'), f);
    const b2 = calGrid(P, CAL_L + hw + 11.25, t + 12, hw, CAL_REF('ref2_'), f);
    t = Math.max(b1, b2) + 6.75;
    t = calSect(P, CAL_L, t, CAL_W, n++, 'METHOD & CONDITIONS');
    t = calGrid(P, CAL_L, t, CAL_W, T.method, f) + 6;
  } else {
    const hw = (CAL_W - 11.25) / 2,
      x2 = CAL_L + hw + 11.25;
    const a = calSect(P, CAL_L, t, hw, n++, 'REFERENCE STANDARD & TRACEABILITY');
    calSect(P, x2, t, hw, n++, 'METHOD & CONDITIONS');
    const b1 = calGrid(P, CAL_L, a, hw, CAL_REF('ref_'), f);
    const b2 = calGrid(P, x2, a, hw, T.method, f);
    t = Math.max(b1, b2) + 6;
  }
  /* 4 - the results */
  const resN = n++;
  let cont = false;
  /* the compact page sets this one heading a little lower, and not what follows it */
  const resHead = () => {
    const d = T.compact && !cont ? 2.25 : 0;
    t = calSect(P, CAL_L, t + d, CAL_W, resN, 'CALIBRATION RESULTS' + (cont ? ' (CONTINUED)' : '')) - d;
  };
  resHead();
  const tb = T.table;
  const tableRun = (rows, first, pre, preH) => {
    /* as many lines as the page holds, then the rest on the next */
    let i = 0;
    while (i < rows.length) {
      const fit = Math.max(
        1,
        Math.floor((CAL_BODY_END - closeH - t - (preH || 0) - 1.5 - tb.head - (T.note ? 19.5 : 6)) / tb.row),
      );
      const take = rows.slice(i, i + fit);
      if (pre) t = pre(t);
      t = calTable(P, t, T, take, f, first + i);
      i += take.length;
      if (i < rows.length) {
        breakPage();
        cont = true;
        resHead();
      }
    }
  };
  if (T.groups) {
    T.groups.forEach(([gk, gl, acc], gi) => {
      const rows = (c.groups[gk] || []).filter((r) => calFilled(r, T));
      if (!rows.length) return;
      if (!room(12 + 1.5 + tb.head + tb.row * Math.min(rows.length, 2) + 6)) {
        breakPage();
        cont = true;
        resHead();
      }
      const pre = (tt) => {
        P.text(CAL_L - 0.33, tt + 11.25, gl, 'B', 8.6, CAL_C.navy, -0.06);
        const aw = P.w(f['acc_' + gk] || acc, 'S', 7, 0);
        P.text(CAL_R - aw, tt + 11.25, 'Accuracy ', 'R', 7, CAL_C.grey, 0, 'r');
        P.text(CAL_R, tt + 11.25, f['acc_' + gk] || acc, 'S', 7, CAL_C.ink, 0, 'r');
        return tt + 16.75;
      };
      tableRun(rows, 1, pre, 16.75);
      t += 0.5;
    });
    t -= 0.5;
  } else {
    let rows = (c.rows || []).filter((r) => calFilled(r, T) || T.fixedRows);
    if (!rows.length) rows = [{}];
    if (T.driftBar) {
      const bh = 21; /* text 12 below its top, the table 3 below its foot */
      P.rr(CAL_L, t, CAL_W, bh, 3, CAL_C.zebra, CAL_C.line, 0.75);
      const w1 = P.text(CAL_L + 7.78, t + 12, 'Specified drift OD ', 'R', 7.6, CAL_C.ink, 0);
      P.text(CAL_L + 7.78 + w1, t + 12, f.driftOd || '—', 'B', 7.6, CAL_C.navy, 0);
      const lim = f.limLo && f.limHi ? f.limLo + ' – ' + f.limHi + ' mm' : '—';
      const lw2 = P.w(lim, 'B', 7.6, 0);
      P.text(CAL_R - 7.78 - lw2, t + 12, 'Acceptance limits ', 'R', 7.6, CAL_C.ink, 0, 'r');
      P.text(CAL_R - 7.78, t + 12, lim, 'B', 7.6, CAL_C.navy, 0, 'r');
      t += bh + 3;
    }
    if (T.key === 'ACY') t += 1.5; /* the yoke's page set its short table a little lower */
    tableRun(rows, 1);
  }
  if (T.note) t = calNote(P, t, T.note);
  else t += T.key === 'ACY' ? 4.5 : 6;
  /* 5, 6 - the plot beside the conformity, or the conformity on its own */
  if (T.plot) {
    const hw = (CAL_W - 11.25) / 2,
      x2 = CAL_L + hw + 11.25;
    const assessH = T.assess.items.length * 18 + 0.75 + 4.5 + 40;
    if (!room(17.6 + Math.max(T.plot.h, assessH))) breakPage();
    const a = calSect(P, CAL_L, t, hw, n++, T.plot.title);
    calSect(P, x2, t, hw, n++, 'ASSESSMENT & CONFORMITY');
    const b1 = calPlot(P, CAL_L, a, hw, T, c);
    const b2 = calVerdict(P, x2, calAssessList(P, x2, a, hw, T, c) + 4.5, hw, T, c, false);
    t = Math.max(b1, b2) + 6;
  } else {
    if (!room(17.6 + 27 + 3.75 + 23.25)) breakPage();
    t = calSect(P, CAL_L, t, CAL_W, n++, 'ASSESSMENT & CONFORMITY');
    t = calAssessGrid(P, t, T, c) + 3.75;
    t = calVerdict(P, CAL_L, t, CAL_W, T, c, true) + 6;
  }
  /* 7 - dates and who signs; and the closing words. All on one page. */
  const tailH = 18 + 30.75 + 53 + 11.25 + 18 + 11.25 + 2;
  if (t + tailH > CAL_LAST_END) breakPage();
  t = calSect(P, CAL_L, t, CAL_W, n++, 'DATES & AUTHORISATION');
  t = calDateBoxes(P, t, T, f);
  t = calSigns(P, t, T, rec);
  P.rect(CAL_L, t - 27.75 + 27.75, 0, 0, CAL_C.line);
  P.rect(CAL_L, t, CAL_W, 0.75, CAL_C.line);
  const last = calStatementRuns(P, t, T);
  P.text(297.75, last + 11.25, '— END OF CERTIFICATE —', 'R', 6, CAL_C.grey, CAL_LS.end, 'c');
  return page;
}
/* The certificate as a PdfDoc. Drawn twice: once to learn how many pages
   it takes, so every page can say "1 of 2". */
export function calDoc(rec) {
  let pages = 1;
  for (let pass = 0; pass < 2; pass++) {
    const doc = new PdfDoc({ w: 595, h: CAL_PAGE_H });
    doc.noFooter = true;
    const n = calDraw(doc, JSON.parse(JSON.stringify(rec)), pages);
    if (pass === 1 || n === pages) return doc;
    pages = n;
  }
}
/* ---- the entry card: the certificate itself, to be filled in ------------
   Laid out as the printed certificate is - the same Inter, colours, boxes
   and order - with a box to type in wherever the certificate prints a
   value. So what is typed is seen where it will be printed. */
export function calOn() {
  return !!calOf(IR && IR.type);
}
export function calF() {
  const T = calOf(IR.type);
  return calBag(IR, T);
}
export function calSet(k, v) {
  calF().f[k] = v;
  irSave();
}
export function calOk(k, v) {
  calF().ok[k] = v;
  irSave();
}
export function calRowSet(i, k, v) {
  const c = calF();
  (c.rows[i] = c.rows[i] || {})[k] = v;
  irSave();
}
export function calGRowSet(g, i, k, v) {
  const c = calF();
  (c.groups[g][i] = c.groups[g][i] || {})[k] = v;
  irSave();
}
export function calRowAdd(g) {
  const c = calF();
  if (g) c.groups[g].push({});
  else c.rows.push({});
  irSave();
  render();
}
export function calRowDel(g, i) {
  const c = calF();
  const L = g ? c.groups[g] : c.rows;
  L.splice(i, 1);
  if (!L.length) L.push({});
  irSave();
  render();
}
/* Re-drawn when a choice changes what else the card shows - a result, a
   verdict - but not on every key, which would take the cursor away. */
export function calSetR(k, v) {
  calSet(k, v);
  render();
}
export function calRowSetR(i, k, v) {
  calRowSet(i, k, v);
  render();
}
export function calGRowSetR(g, i, k, v) {
  calGRowSet(g, i, k, v);
  render();
}

/* Inter, once, from the same files the PDF embeds. */
export function calFontCss() {
  if (document.getElementById('cal-fonts')) return;
  const st = document.createElement('style');
  st.id = 'cal-fonts';
  st.textContent =
    [
      ['R', 400],
      ['S', 600],
      ['B', 700],
      ['X', 800],
    ]
      .map(
        ([k, w]) =>
          "@font-face{font-family:'CalInter';font-weight:" +
          w +
          ';font-style:normal;src:url(data:font/ttf;base64,' +
          CAL_FONTS[k].ttf +
          ") format('truetype');}",
      )
      .join('') +
    /* the page: 1 pt on the certificate is 4/3 px here, as it was in Chrome */
    '.calsheet{font-family:CalInter,Inter,system-ui,sans-serif;color:' +
    CAL_C.ink +
    ';background:#fff;max-width:794px;margin:0 auto;' +
    'box-shadow:0 1px 4px rgba(0,0,0,.12);position:relative;overflow:hidden;font-feature-settings:"kern" 0}' +
    '.calsheet *{box-sizing:border-box}' +
    '.calsheet .strip{display:flex;height:15px}.calsheet .strip i{display:block}' +
    '.calsheet .pad{padding:0 42px 18px}' +
    '.calsheet .lh{display:flex;justify-content:space-between;align-items:flex-start;padding-top:15px}' +
    '.calsheet .co{text-align:right}.calsheet .co b{display:block;font-size:17.3px;font-weight:700;color:' +
    CAL_C.navy +
    ';letter-spacing:.17px}' +
    '.calsheet .co span{display:block;font-size:9.3px;color:' +
    CAL_C.grey +
    ';margin-top:3px}' +
    '.calsheet .rule{height:1px;background:' +
    CAL_C.line +
    ';margin:10px 0 8px}' +
    '.calsheet .tb{display:flex;justify-content:space-between;align-items:center;gap:16px}' +
    '.calsheet .kick{font-size:9.3px;font-weight:700;color:' +
    CAL_C.red +
    ';letter-spacing:2.5px}' +
    '.calsheet h2{font-size:22.7px;font-weight:800;color:' +
    CAL_C.navy +
    ';letter-spacing:-.4px;margin:2px 0 0}' +
    '.calsheet .nos{display:flex;border:1px solid ' +
    CAL_C.line +
    ';border-radius:4px;overflow:hidden}' +
    '.calsheet .nos>div{padding:7px 12.8px;border-left:1px solid ' +
    CAL_C.line +
    '}.calsheet .nos>div:first-child{background:' +
    CAL_C.navy +
    ';border:0}' +
    '.calsheet .nos small{display:block;font-size:8.3px;letter-spacing:1px;color:' +
    CAL_C.grey +
    '}.calsheet .nos>div:first-child small{color:#fff}' +
    '.calsheet .nos input,.calsheet .nos span{display:block;font:700 14px CalInter;color:' +
    CAL_C.ink +
    ';border:0;background:transparent;padding:2px 0;width:12ch;outline:none}' +
    '.calsheet .nos>div:first-child input{color:#fff;width:15ch}.calsheet .nos>div:first-child input::placeholder{color:#9fb0c8}' +
    '.calsheet .sec{display:flex;align-items:center;gap:7px;margin:10px 0 7px}' +
    '.calsheet .sec .n{width:17px;height:17px;border-radius:50%;background:' +
    CAL_C.navy +
    ';color:#fff;font-size:8.8px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none}' +
    '.calsheet .sec b{font-size:9.85px;font-weight:700;color:' +
    CAL_C.navy +
    ';letter-spacing:1.18px;white-space:nowrap}' +
    '.calsheet .sec i{flex:1;height:1px;background:' +
    CAL_C.line +
    ';margin-left:2px}' +
    '.calsheet .grid{border:1px solid ' +
    CAL_C.line +
    ';border-radius:4px;overflow:hidden;background:#fff}' +
    '.calsheet .gr{display:flex;border-top:1px solid ' +
    CAL_C.line +
    '}.calsheet .gr:first-child{border-top:0}' +
    '.calsheet .gc{padding:5px 8.6px 4px;border-left:1px solid ' +
    CAL_C.line +
    ';min-width:0}.calsheet .gc:first-child{border-left:0}' +
    '.calsheet .gc small{display:block;font-size:8.4px;letter-spacing:.59px;color:' +
    CAL_C.grey +
    ';white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.calsheet input.v,.calsheet select.v{display:block;width:100%;font:600 11.2px CalInter;color:' +
    CAL_C.ink +
    ';border:0;border-bottom:1px dashed #cdd5e0;' +
    'background:#fbfcfe;padding:2px 3px;margin-top:2px;outline:none;border-radius:2px}' +
    '.calsheet input.v:focus,.calsheet select.v:focus{background:#eef3fb;border-bottom-color:' +
    CAL_C.navy +
    '}' +
    '.calsheet input.v::placeholder{color:#b3bcc9;font-weight:400}' +
    '.calsheet .two{display:flex;gap:15px}.calsheet .two>div{flex:1;min-width:0}' +
    '.calsheet .std{font-size:10.4px;font-weight:700;color:' +
    CAL_C.navy +
    ';margin:0 0 5px}' +
    '.calsheet table.res{width:100%;border-collapse:separate;border-spacing:0;border:1px solid ' +
    CAL_C.line +
    ';border-radius:4px;overflow:hidden;font-variant-numeric:tabular-nums}' +
    '.calsheet table.res th{background:' +
    CAL_C.navy +
    ';color:#fff;font-size:9.2px;font-weight:600;padding:5px 4px;text-align:center;line-height:1.25}' +
    '.calsheet table.res th small{display:block;font-weight:400;font-size:8px}' +
    '.calsheet table.res th.l{text-align:left;padding-left:9px}' +
    '.calsheet table.res td{border-top:1px solid ' +
    CAL_C.line +
    ';padding:2px 3px;text-align:center;font-size:11px}' +
    '.calsheet table.res tr:nth-child(even) td{background:' +
    CAL_C.zebra +
    '}' +
    '.calsheet table.res td input{width:100%;font:400 11px CalInter;font-variant-numeric:tabular-nums;color:' +
    CAL_C.ink +
    ';text-align:center;border:0;background:transparent;padding:3px 2px;outline:none;border-bottom:1px dashed transparent}' +
    '.calsheet table.res td input:focus{border-bottom-color:' +
    CAL_C.navy +
    ';background:#eef3fb}' +
    '.calsheet table.res td input.l{text-align:left}.calsheet table.res td input.b{font-weight:700}' +
    '.calsheet table.res td input::placeholder{color:#8b97a8}' +
    '.calsheet .pill{display:inline-block;font-size:8.3px;font-weight:700;letter-spacing:.3px;border-radius:7px;padding:1px 9px;border:0;font-family:CalInter;cursor:pointer}' +
    '.calsheet .pill.PASS{background:' +
    CAL_C.passBg +
    ';color:' +
    CAL_C.passFg +
    '}.calsheet .pill.FAIL{background:' +
    CAL_C.failBg +
    ';color:' +
    CAL_C.failFg +
    '}' +
    '.calsheet .pill.none{background:#eef1f5;color:' +
    CAL_C.grey +
    '}' +
    '.calsheet .note{font-size:9px;color:' +
    CAL_C.grey +
    ';margin:4px 0 0}' +
    '.calsheet .grp{display:flex;justify-content:space-between;align-items:baseline;margin:8px 0 4px}' +
    '.calsheet .grp b{font-size:11.5px;color:' +
    CAL_C.navy +
    '}.calsheet .grp span{font-size:9.3px;color:' +
    CAL_C.grey +
    ';display:flex;gap:4px;align-items:baseline}' +
    '.calsheet .grp span input{font:600 9.3px CalInter;color:' +
    CAL_C.ink +
    ';border:0;border-bottom:1px dashed #cdd5e0;width:150px;text-align:right;outline:none;background:#fbfcfe}' +
    '.calsheet .del{border:0;background:none;color:#b3bcc9;cursor:pointer;font-size:12px}.calsheet .del:hover{color:' +
    CAL_C.red +
    '}' +
    '.calsheet .add{font:600 9.5px CalInter;color:' +
    CAL_C.navy +
    ';background:#eef3fb;border:1px dashed #b9c6da;border-radius:4px;padding:4px 10px;cursor:pointer;margin-top:5px}' +
    '.calsheet .plot{border:1px solid ' +
    CAL_C.line +
    ';border-radius:4px;background:#fff;padding:8px;height:100%}' +
    '.calsheet .plot svg{width:100%;height:auto;display:block}' +
    '.calsheet .alist{border:1px solid ' +
    CAL_C.line +
    ';border-radius:4px;overflow:hidden}' +
    '.calsheet .alist>div{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:3px 11px;border-top:1px solid ' +
    CAL_C.line +
    ';min-height:24px}' +
    '.calsheet .alist>div:first-child{border-top:0}.calsheet .alist label{font-size:11px;color:' +
    CAL_C.grey +
    ';white-space:nowrap}' +
    '.calsheet .ck{display:flex;align-items:center;gap:5px}.calsheet .ck i{width:13px;height:13px;border-radius:2px;background:' +
    CAL_C.navy +
    ';color:#fff;font-size:8px;font-style:normal;display:flex;align-items:center;justify-content:center;font-weight:700;flex:none}' +
    '.calsheet .ck input{font:700 9.85px CalInter;color:' +
    CAL_C.ink +
    ';border:0;border-bottom:1px dashed #cdd5e0;width:120px;text-align:right;outline:none;background:#fbfcfe}' +
    '.calsheet .ck input.l{text-align:left;font-weight:600;font-size:11.2px}' +
    '.calsheet .verd{display:flex;gap:10px;align-items:center;background:' +
    CAL_C.okBg +
    ';border:1px solid ' +
    CAL_C.okLine +
    ';border-radius:4px;padding:8px 12px;margin-top:6px}' +
    '.calsheet .verd.bad{background:' +
    CAL_C.badBg +
    ';border-color:' +
    CAL_C.badLine +
    '}' +
    '.calsheet .verd select{font:700 13.3px CalInter;color:' +
    CAL_C.passFg +
    ';border:0;background:transparent;letter-spacing:.45px;outline:none;cursor:pointer}' +
    '.calsheet .verd.bad select{color:' +
    CAL_C.failFg +
    '}' +
    '.calsheet .verd textarea{flex:1;font:400 9.3px/1.35 CalInter;color:' +
    CAL_C.okText +
    ';border:0;background:transparent;resize:vertical;outline:none;min-height:28px}' +
    '.calsheet .dates{display:flex;gap:10px}.calsheet .dates>div{flex:1;border:1px solid ' +
    CAL_C.line +
    ';border-top:2px solid ' +
    CAL_C.navy +
    ';padding:5px 10px 6px}' +
    '.calsheet .dates>div.due{border-top-color:' +
    CAL_C.red +
    ';background:' +
    CAL_C.dueBg +
    '}' +
    '.calsheet .dates small{display:block;font-size:8.4px;letter-spacing:.75px;color:' +
    CAL_C.grey +
    '}' +
    '.calsheet .dates input{font:700 13.3px CalInter;color:' +
    CAL_C.navy +
    ';border:0;background:transparent;width:100%;outline:none;padding:2px 0}' +
    '.calsheet .dates .due input{color:' +
    CAL_C.red +
    '}' +
    '.calsheet .signs{display:flex;gap:15px;margin-top:12px}.calsheet .signs>div{flex:1;border-top:1px solid ' +
    CAL_C.sigLine +
    ';padding-top:4px}' +
    '.calsheet .signs>div:last-child{flex:1.25}' +
    '.calsheet .signs b{display:block;font-size:11px;min-height:15px}.calsheet .signs small{display:block;font-size:8.8px;letter-spacing:.66px;color:' +
    CAL_C.grey +
    '}' +
    '.calsheet .signs select{font:700 11px CalInter;border:0;border-bottom:1px dashed #cdd5e0;background:#fbfcfe;width:100%;outline:none}' +
    '.calsheet .stmt{font-size:8.65px;color:' +
    CAL_C.grey +
    ';line-height:1.38;border-top:1px solid ' +
    CAL_C.line +
    ';margin-top:10px;padding-top:6px}.calsheet .stmt b{color:' +
    CAL_C.ink +
    '}' +
    '.calsheet .end{text-align:center;font-size:8px;letter-spacing:2px;color:' +
    CAL_C.grey +
    ';margin:6px 0 2px}' +
    '.calsheet .foot{background:' +
    CAL_C.navy +
    ';color:' +
    CAL_C.foot +
    ';font-size:8.8px;padding:9px 42px;display:flex;justify-content:space-between}.calsheet .foot b{color:#fff}' +
    '@media (max-width:700px){.calsheet .pad{padding:0 12px 12px}.calsheet .two,.calsheet .dates,.calsheet .signs{flex-direction:column}.calsheet .gr{flex-wrap:wrap}.calsheet .gc{flex:1 1 45%!important}}';
  document.head.appendChild(st);
}

/* one labelled box, as on the certificate */
export function calCellHtml(key, label, frac, f, opt) {
  opt = opt || {};
  const v = f[key] == null ? '' : f[key];
  const inp = opt.date ? (
    <input className="v" type="date" defaultValue={str(v)} onInput={(event) => calSet(str(key), event.currentTarget.value)} />
  ) : (
    <input
      className="v"
      defaultValue={str(v)}
      placeholder={opt.ph || '—'}
      list={opt.list ? opt.list : undefined}
      onInput={(event) => calSet(str(key), event.currentTarget.value)}
    />
  );
  return (
    <div className="gc" style={{ flex: frac }}>
      <small>{label}</small>
      {inp}
    </div>
  );
}
/* The reference standard's "Calibrated / Due" is two dates printed as one. */
export function calGridHtml(rows, f) {
  return (
    <div className="grid">
      {rows.map((row, i) => (
        <div key={i} className="gr">
          {row.map(([k, l, fr], i) => {
            if (/calDue$/.test(k)) {
              const p = k.replace('calDue', '');
              return (
                <div key={i} className="gc" style={{ flex: fr }}>
                  <small>{l}</small>
                  <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                    <input
                      className="v"
                      type="date"
                      defaultValue={f[p + 'cal'] || ''}
                      onInput={(event) => calSet(`${str(p)}cal`, event.currentTarget.value)}
                    />
                    <span style={{ color: CAL_C.grey }}>→</span>
                    <input
                      className="v"
                      type="date"
                      defaultValue={f[p + 'due'] || ''}
                      onInput={(event) => calSet(`${str(p)}due`, event.currentTarget.value)}
                    />
                  </div>
                </div>
              );
            }
            return <Fragment key={i}>{calCellHtml(k, l, fr, f, { list: k === 'customer' ? 'dl-cust' : '' })}</Fragment>;
          })}
        </div>
      ))}
    </div>
  );
}
export function calSecHtml(n, title) {
  return (
    <div className="sec">
      <span className="n">{n}</span>
      <b>{title}</b>
      <i />
    </div>
  );
}

/* the results table, typed into */
export function calTableHtml(T, rows, f, g) {
  const cols = T.table.cols;
  const put = (i, k, v) => (g ? calGRowSet(g, i, k, v) : calRowSet(i, k, v)),
    putR = (i, k, v) => (g ? calGRowSetR(g, i, k, v) : calRowSetR(i, k, v));
  return (
    <>
      <table className="res">
        <thead>
          <tr>
            {cols.map((c, i) => (
              <th
                key={i}
                className={c[4] === 'n' || c[4] === 'l' ? 'l' : ''}
                style={{ width: `${((c[3] / CAL_W) * 100).toFixed(2)}%` }}
              >
                {c[1]}
                {c[2] ? <small>{c[2]}</small> : null}
              </th>
            ))}
            <th style={{ width: '22px' }} />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map((c, n) => {
                const k = c[4];
                if (k === 'n')
                  return (
                    <td key={n} style={{ textAlign: 'left', paddingLeft: '9px' }}>
                      {i + 1}
                    </td>
                  );
                if (k === 'res') {
                  const auto = T.pass ? (T.pass(r, f) === true ? 'PASS' : T.pass(r, f) === false ? 'FAIL' : '') : '';
                  const cur = r.res || '';
                  const shown = cur === 'PASS' || cur === 'FAIL' ? cur : cur === '—' ? '' : auto;
                  /* click to cycle: as worked out → PASS → FAIL → none */
                  const next = { '': 'PASS', PASS: 'FAIL', FAIL: '—', '—': '' }[cur] || '';
                  return (
                    <td key={n}>
                      <button
                        type="button"
                        className={`pill ${shown || 'none'}`}
                        title={
                          cur
                            ? 'Set by hand — click to change'
                            : `Worked out${auto ? '' : ' (not enough to decide)'} — click to set by hand`
                        }
                        onClick={() => putR(i, 'res', str(next))}
                      >
                        {shown || (cur === '—' ? 'none' : '—')}
                        {cur ? null : '*'}
                      </button>
                    </td>
                  );
                }
                const auto = typeof c[5] === 'function' ? c[5](r, f) || '' : '';
                return (
                  <td key={n}>
                    <input
                      className={k === 'l' ? 'l' : k === 'b' ? 'b' : ''}
                      defaultValue={str(r[c[0]] == null ? '' : r[c[0]])}
                      placeholder={auto}
                      onInput={(event) => put(i, str(c[0]), event.currentTarget.value)}
                    />
                  </td>
                );
              })}
              <td>
                <button className="del" title="Remove this line" onClick={() => calRowDel(g || null, i)}>
                  ✕
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {T.fixedRows && !g ? null : (
        <button className="add" onClick={() => calRowAdd(g || undefined)}>
          + Add line
        </button>
      )}
    </>
  );
}

/* the plot, drawn here the way the PDF draws it - an SVG of the same
   thing at the same proportions, from the same function */
export function calPlotSvg(T, c) {
  const w = 260.25,
    h = T.plot.h;
  try {
    const doc = new PdfDoc({ w: w + 2, h: h + 2 });
    const P = new CalPen(doc);
    calPlot(P, 1, 1, w, T, JSON.parse(JSON.stringify(c)));
    return calOpsSvg(doc.pages[0].ops, w + 2, h + 2);
  } catch (e) {
    return '';
  }
}
/* PDF drawing operators, of the few kinds CalPen writes, as SVG. */
export function calOpsSvg(ops, W, H) {
  const out = [];
  const col = (s) => {
    const p = s.split(' ').map(Number);
    return 'rgb(' + p.map((v) => Math.round(v * 255)).join(',') + ')';
  };
  ops.forEach((o) => {
    let m;
    if ((m = /^([\d. ]+) rg ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) re f$/.exec(o)))
      out.push(<rect x={m[2]} y={H - m[3] - m[5]} width={m[4]} height={m[5]} fill={col(m[1])} />);
    else if (
      (m = /^q (?:([\d. ]+) rg )?(?:([\d. ]+) RG ([\d.]+) w )?(?:\[([\d. ]+)\] 0 d )?(?:1 j 1 J )?(.*) (S|f|B) Q$/.exec(o))
    ) {
      const d = m[5]
        .replace(/([-\d.]+) ([-\d.]+) (m|l)/g, (a, x, y, c2) => (c2 === 'm' ? 'M' : 'L') + x + ' ' + (H - y) + ' ')
        .replace(
          /([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+) c/g,
          (a, a1, b1, a2, b2, a3, b3) => 'C' + a1 + ' ' + (H - b1) + ' ' + a2 + ' ' + (H - b2) + ' ' + a3 + ' ' + (H - b3) + ' ',
        )
        .replace(/ h$/, 'Z');
      out.push(
        <path
          d={d}
          fill={m[6] !== 'S' && m[1] ? col(m[1]) : 'none'}
          stroke={m[2] && m[6] !== 'f' ? col(m[2]) : 'none'}
          strokeWidth={m[3] ? m[3] : undefined}
          strokeDasharray={m[4] ? m[4] : undefined}
          strokeLinejoin="round"
        />,
      );
    } else if ((m = /^BT \/T(\w) ([\d.]+) Tf ([-\d.]+) Tc ([\d. ]+) rg ([-\d. ]+) Tm <([0-9a-f]+)> Tj ET$/.exec(o))) {
      const F = CAL_FONTS[m[1]],
        tm = m[5].split(' ').map(Number);
      const back = {};
      Object.keys(F.map).forEach((u) => {
        back[F.map[u][0]] = u;
      });
      Object.keys(F.tnum || {}).forEach((u) => {
        back[F.tnum[u][0]] = u;
      });
      let s = '';
      for (let i = 0; i < m[6].length; i += 4) s += String.fromCodePoint(+back[parseInt(m[6].substr(i, 4), 16)] || 63);
      const x = tm[4],
        y = H - tm[5],
        rot = tm[1] ? Math.round((Math.atan2(tm[1], tm[0]) * 180) / Math.PI) : 0;
      out.push(
        <text
          x={x}
          y={y}
          transform={rot ? `rotate(${-rot} ${x} ${y})` : undefined}
          fontFamily="CalInter"
          fontWeight={F.w}
          fontSize={m[2]}
          letterSpacing={m[3]}
          fill={col(m[4])}
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {s}
        </text>,
      );
    }
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} xmlns="http://www.w3.org/2000/svg">
      {out}
    </svg>
  );
}

export function calCardHtml() {
  if (!calOn()) return '';
  calFontCss();
  const T = calOf(IR.type),
    c = calF(),
    f = c.f,
    S = calStatic();
  let n = 1;
  const staff = typeof irRevStaff === 'function' ? irRevStaff() : [];
  const nos = (
    <div className="nos">
      <div>
        <small>CERTIFICATE NO.</small>
        <input
          defaultValue={f.certNo || ''}
          placeholder="e.g. 10481-17"
          onInput={(event) => calSet('certNo', event.currentTarget.value)}
        />
      </div>
      <div>
        <small>{T.idLabel}</small>
        <input
          defaultValue={f[T.idKey] || ''}
          list={T.idKey === 'wo' ? 'dl-wo' : undefined}
          placeholder="—"
          onInput={(event) => calSet(str(T.idKey), event.currentTarget.value)}
        />
      </div>
      <div>
        <small>PAGE</small>
        <span>auto</span>
      </div>
    </div>
  );
  const half = (a, b) => (
    <div className="two">
      <div>{a}</div>
      <div>{b}</div>
    </div>
  );
  let html = '';
  const sheet = (body) => (
    <div className="card">
      <div className="card-h">
        {T.title}
        {' — calibration certificate'}
        <span className="hint" style={{ fontWeight: '400' }}>
          {' — type into the certificate as it will print'}
        </span>
      </div>
      <div className="card-b" style={{ background: '#eef1f5', padding: '14px' }}>
        <div className="calsheet">
          <div className="strip">
            <i style={{ flex: '430', background: CAL_C.navy }} />
            <i style={{ flex: '84', background: CAL_C.red }} />
            <i style={{ flex: '81', background: CAL_C.gold }} />
          </div>
          <div className="pad">
            <div className="lh">
              {S.logo ? <img src={S.logo} style={{ width: '101px', height: '47px' }} alt="PTIS" /> : <span />}
              <div className="co">
                <b>Premier Tubular Inspection Services (Pvt) Ltd.</b>
                <span>Calibration Laboratory · E-69, Block 6, P.E.C.H.S., Karachi 75400, Pakistan</span>
                <span>{T.form}</span>
              </div>
            </div>
            <div className="rule" />
            <div className="tb">
              <div>
                <div className="kick">CERTIFICATE OF CALIBRATION</div>
                <h2>{T.title}</h2>
              </div>
              {nos}
            </div>
            {body}
            <div className="end">— END OF CERTIFICATE —</div>
          </div>
          <div className="foot">
            <span>
              <b>PTIS Calibration Lab</b>
              {' · E-69, Block 6, P.E.C.H.S., Karachi, Sindh 75400'}
            </span>
            <span>calibration@premiertubular.com · www.premiertubular.com</span>
          </div>
        </div>
      </div>
    </div>
  );
  html = (
    <>
      {html}
      {calSecHtml(n++, 'CUSTOMER & UNIT UNDER TEST')}
      {calGridHtml(T.uut, f)}
    </>
  );
  if (T.twoStandards) {
    html = (
      <>
        {html}
        {calSecHtml(n++, 'REFERENCE STANDARD & TRACEABILITY')}
        {half(
          <>
            <div className="std">Standard 1</div>
            {calGridHtml(CAL_REF('ref_'), f)}
          </>,
          <>
            <div className="std">Standard 2</div>
            {calGridHtml(CAL_REF('ref2_'), f)}
          </>,
        )}
        {calSecHtml(n++, 'METHOD & CONDITIONS')}
        {calGridHtml(T.method, f)}
      </>
    );
  } else {
    const a = n++,
      b = n++;
    html = (
      <>
        {html}
        {half(
          <>
            {calSecHtml(a, 'REFERENCE STANDARD & TRACEABILITY')}
            {calGridHtml(CAL_REF('ref_'), f)}
          </>,
          <>
            {calSecHtml(b, 'METHOD & CONDITIONS')}
            {calGridHtml(T.method, f)}
          </>,
        )}
      </>
    );
  }
  html = (
    <>
      {html}
      {calSecHtml(n++, 'CALIBRATION RESULTS')}
    </>
  );
  /* what the plot and the pass/fail need, which the certificate prints elsewhere */
  if (T.key === 'PG')
    html = (
      <>
        {html}
        <div className="grid" style={{ marginBottom: '6px' }}>
          <div className="gr">
            {calCellHtml('mpe', 'MPE ± (FOR THE PLOT AND PASS / FAIL)', 1, f, { ph: 'e.g. 1.6' })}
            {calCellHtml('unit', 'UNIT', 1, f, { ph: 'psi' })}
            {calCellHtml('quantity', 'QUANTITY (PLOT AXIS)', 1, f, { ph: 'pressure' })}
          </div>
        </div>
      </>
    );
  if (T.driftBar)
    html = (
      <>
        {html}
        <div className="grid" style={{ marginBottom: '6px', background: CAL_C.zebra }}>
          <div className="gr">
            {calCellHtml('driftOd', 'SPECIFIED DRIFT OD', 2, f, { ph: '6.241 in (158.52 mm)' })}
            {calCellHtml('limLo', 'ACCEPTANCE — MIN (mm)', 1, f, { ph: '158.52' })}
            {calCellHtml('limHi', 'ACCEPTANCE — MAX (mm)', 1, f, { ph: '158.64' })}
          </div>
        </div>
      </>
    );
  if (T.groups) {
    T.groups.forEach(([gk, gl, acc]) => {
      html = (
        <>
          {html}
          <div className="grp">
            <b>{gl}</b>
            <span>
              {'Accuracy '}
              <input
                defaultValue={str(f['acc_' + gk] == null ? '' : f['acc_' + gk])}
                placeholder={acc}
                onInput={(event) => calSet(`acc_${str(gk)}`, event.currentTarget.value)}
              />
            </span>
          </div>
          {calTableHtml(T, c.groups[gk], f, gk)}
        </>
      );
    });
  } else
    html = (
      <>
        {html}
        {calTableHtml(T, c.rows, f, null)}
      </>
    );
  if (T.note)
    html = (
      <>
        {html}
        <div className="note">{T.note}</div>
      </>
    );
  html = (
    <>
      {html}
      <div className="hint" style={{ marginTop: '4px' }}>
        A greyed value is worked out from the line; type over it to print your own. A result marked * is worked out — click it to
        set it by hand.
      </div>
    </>
  );
  /* conformity, and the verdict */
  const bad = (f.verdict || T.verdicts[0]) === T.verdicts[1];
  const verd = (
    <div className={`verd${bad ? ' bad' : ''}`}>
      <select onChange={(event) => calSetR('verdict', event.currentTarget.value)}>
        {T.verdicts.map((v, i) => (
          <option key={i} selected={(f.verdict || T.verdicts[0]) === v}>
            {v}
          </option>
        ))}
      </select>
      <textarea
        defaultValue={f.verdictText || ''}
        placeholder={bad ? 'Why it does not conform' : T.verdictText}
        onInput={(event) => calSet('verdictText', event.currentTarget.value)}
      />
    </div>
  );
  const assessRows = T.assess.items.map((it, i) => {
    if (T.assess.kind === 'values') {
      const auto = it[2]({ rows: c.rows || [], f });
      return (
        <div key={i}>
          <label>{it[1]}</label>
          <span className="ck">
            <input
              defaultValue={c.ok[it[0]] || ''}
              placeholder={auto}
              onInput={(event) => calOk(str(it[0]), event.currentTarget.value)}
            />
          </span>
        </div>
      );
    }
    const v = c.ok[it[0]] != null ? c.ok[it[0]] : it[2];
    return (
      <div key={i}>
        <label>{it[1]}</label>
        <span className="ck">
          <i>✓</i>
          <input defaultValue={str(v)} onInput={(event) => calOk(str(it[0]), event.currentTarget.value)} />
        </span>
      </div>
    );
  });
  if (T.plot) {
    const a = n++,
      b = n++;
    html = (
      <>
        {html}
        {half(
          <>
            {calSecHtml(a, T.plot.title)}
            <div className="plot">{calPlotSvg(T, c)}</div>
          </>,
          <>
            {calSecHtml(b, 'ASSESSMENT & CONFORMITY')}
            <div className="alist">{assessRows}</div>
            {verd}
          </>,
        )}
      </>
    );
  } else {
    html = (
      <>
        {html}
        {calSecHtml(n++, 'ASSESSMENT & CONFORMITY')}
        <div className="grid">
          <div className="gr">
            {T.assess.items.map((it, i) => {
              const v = c.ok[it[0]] != null ? c.ok[it[0]] : it[2];
              return (
                <div key={i} className="gc" style={{ flex: '1' }}>
                  <small>{it[1]}</small>
                  <span className="ck">
                    <i>✓</i>
                    <input
                      className="l"
                      defaultValue={str(v)}
                      onInput={(event) => calOk(str(it[0]), event.currentTarget.value)}
                    />
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        {verd}
      </>
    );
  }
  /* dates and who signs */
  html = (
    <>
      {html}
      {calSecHtml(n++, 'DATES & AUTHORISATION')}
      <div className="dates">
        {T.dates.map(([k, l], i) => (
          <div key={i} className={k === 'due' ? 'due' : ''}>
            <small>{l}</small>
            {k === 'previous' ? (
              <input
                defaultValue={f[k] || ''}
                placeholder="New, or a date"
                list="cal-prev"
                onInput={(event) => calSet(str(k), event.currentTarget.value)}
              />
            ) : (
              <input type="date" defaultValue={f[k] || ''} onInput={(event) => calSet(str(k), event.currentTarget.value)} />
            )}
          </div>
        ))}
      </div>
      <datalist id="cal-prev">
        <option value="New" />
      </datalist>
    </>
  );
  const insp = IR.fields.insp || (typeof irInspName === 'function' ? irInspName() : '');
  html = (
    <>
      {html}
      <div className="signs">
        <div>
          <b>{insp || '—'}</b>
          <small>
            {T.roles[0]}
            {' — the Inspector'}
          </small>
        </div>
        <div>
          <b>{IR.fields.rev_by || '—'}</b>
          <small>
            {T.roles[1]}
            {' — Reviewed by, above'}
          </small>
        </div>
        <div>
          <select onChange={(event) => calSetR('appr', event.currentTarget.value)}>
            <option value="">— choose the signatory —</option>
            {staff.map((s, i) => (
              <option key={i} selected={s === f.appr}>
                {s}
              </option>
            ))}
          </select>
          <small>
            {T.roles[2]}
            {' — signs and stamps'}
          </small>
        </div>
      </div>
      <div className="stmt">
        {CAL_STATEMENT[T.statement].map(([s, b], i) => (b ? <b key={i}>{s}</b> : <Fragment key={i}>{s}</Fragment>))}
      </div>
    </>
  );
  return sheet(html);
}
/* Printed, from the shared Preview / Download. */
export function calPdf() {
  if (!IR.fields.no) {
    IR.fields.no = irNextReportNo();
    irStampEmp();
    irStampDocId();
    irSave();
  }
  const doc = calDoc(IR);
  const f = calF().f;
  doc.out('CAL-' + String(f.certNo || IR.fields.docId || IR.fields.no || 'draft').replace(/[^A-Za-z0-9_-]+/g, '-'));
  return true;
}

/* Added once every file is loaded: pdf/engine.js sets PdfDoc.prototype as a
   whole, and anything put on it before that would be lost. */
export function setup() {
  set_ttObjects(calTtObjects);
  PdfDoc.prototype.ttWidth = function (s, f, size, ls) {
    const F = CAL_FONTS[f[0]];
    let w = 0,
      n = 0;
    for (const ch of String(s == null ? '' : s)) {
      w += calGlyph(f, ch.codePointAt(0))[1];
      n++;
    }
    return (w * size) / F.upm + (ls || 0) * n;
  };
  PdfDoc.prototype.ttText = function (x, base, s, f, size, color, ls, rot) {
    s = String(s == null ? '' : s);
    if (!s) return;
    const F = CAL_FONTS[f[0]];
    this.ttUsed = this.ttUsed || {};
    const used = (this.ttUsed[f[0]] = this.ttUsed[f[0]] || {});
    let hex = '';
    for (const ch of s) {
      const u = ch.codePointAt(0),
        m = calGlyph(f, u);
      used[m[0]] = [m[1], F.map[u] ? u : 63];
      hex += m[0].toString(16).padStart(4, '0');
    }
    const y = this.h - base;
    let tm = '1 0 0 1 ' + calN(x) + ' ' + calN(y) + ' Tm';
    if (rot) {
      const a = (rot * Math.PI) / 180,
        c = Math.cos(a),
        sn = Math.sin(a);
      tm = [c, sn, -sn, c, x, y].map((v) => +v.toFixed(4)).join(' ') + ' Tm';
    }
    this.cur.ops.push(
      'BT /T' +
        f[0] +
        ' ' +
        size +
        ' Tf ' +
        +(ls || 0).toFixed(3) +
        ' Tc ' +
        calRgb(color) +
        ' rg ' +
        tm +
        ' <' +
        hex +
        '> Tj ET',
    );
  };
}
