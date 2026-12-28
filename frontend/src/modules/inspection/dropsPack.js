import { DV_FILLS, DV_LINES_H, DV_LINES_V, DV_STATIC } from './printData.js';
import { toast } from '../core/storage.jsx';
import { PdfDoc } from '../pdf/engine.js';
import { IR, irStampEmp } from './reportSchemas.jsx';
import { irNextReportNo, irStampDocId } from './report.jsx';
import { DV_PAGE } from './formTemplates.jsx';
import { IRT_FORM_LIST } from './entryCard.jsx';
import { irtF, irtRowFilled } from './signatures.jsx';
import { irtPdfInto } from './printSheet.js';
import { irSave } from './criteria.jsx';

export const IRT_DV = {
  key: 'DV',
  code: 'FM-IR-69',
  type: 'Deviation Report',
  cert: 'PTISDEV',
  page: DV_PAGE,
  get lh() {
    return DV_LINES_H;
  },
  get lv() {
    return DV_LINES_V;
  },
  get st() {
    return DV_STATIC;
  },
  get fills() {
    return DV_FILLS;
  },
  certAt: null,
  logo: [477.3, 752.6, 81.7, 57.0],
  footer: null,
  diag: null,
  lw: 0.8,
  attach: null,
  fullGrid: true,
  ownHead: true,
  perCert: null,
  more: null,
  fit: null,
  head: null,
  marks: null,
  photoSplit: null,
  tickTitle: null,
  fixedTicks: null,
  fields: [
    ['devNo', 'Deviation Report No', 243.84, 713.75, 10.0, '', 152.0],
    ['date', 'Date', 477.84, 713.75, 10.0, 'date', 78.0],
    ['wo', 'Work Order Number', 243.84, 695.27, 10.0, '', 152.0],
    ['orderDate', 'Order Date', 477.84, 695.27, 10.0, 'date', 78.0],
    ['custRef', 'Customer Reference', 243.84, 676.79, 10.0, '', 152.0],
    ['rig', 'Location / Rig', 477.84, 676.79, 10.0, '', 78.0],
    ['spec', 'Specification / PTIS SOP / Standard Reference', 45.84, 623.3, 10.0, 'wrap', 506.0, '', '', 3, 12.5],
    ['desc', 'Deviation Description', 45.84, 554.3, 10.0, 'wrap', 506.0, '', '', 13, 12.5],
    ['reqBy', 'Deviation suggested / requested by', 229.0, 362.74, 10.0, '', 323.0],
    ['reqCompany', 'Requested by — company name', 243.84, 344.63, 10.0, '', 308.0],
    ['reqName', 'Requested by — name / surname', 243.84, 326.15, 10.0, '', 308.0],
    ['reqPosition', 'Requested by — position', 243.84, 307.67, 10.0, '', 308.0],
    ['appBy', 'Deviation verified & approved by', 212.0, 254.74, 10.0, '', 340.0],
    ['appCompany', 'Approved by — company name', 243.84, 227.27, 10.0, '', 308.0],
    ['appName', 'Approved by — name / surname', 243.84, 208.79, 10.0, '', 308.0],
    ['appPosition', 'Approved by — position', 243.84, 190.31, 10.0, '', 308.0],
  ],
  centred: [],
  eq: { size: 8.0, rows: [], sides: [], sideRows: null, w: [], fixed: null, names: null, shared: null, cols: null },
  cons: { size: 8.0, rows: [], names: null, cols: [] },
  tickSz: 8,
  ticks: [],
  cols: [],
  rowY: [],
  rowB: [],
  rowSize: 10,
  grid: [40.9, 558.0],
  rowMax: null,
  rowFields: null,
  stretch: null,
  photoCells: null,
  optional: null,
  limits: null,
  limitCols: null,
  sum: [],
  sumSize: 8,
  names: null,
  namesW: null,
  photo: null,
};
/* ================================================================
   FM-IR-71 — THE DROPS PACK

   A drop-object survey is one report that prints as four sheets. They
   were four report types, each asking for the same client, date, area,
   report number and work order, and each downloading a file of its own
   that somebody then had to staple to the others.

   Nothing here draws a sheet. Each of the four keeps the descriptor and
   the bag it always had, so what prints is the certified geometry; this
   is a header written once, an Appendix B worked out instead of typed,
   and the order the four go in.
   ================================================================ */
export const DROPS_TYPE = 'Drop Object Survey (FM-IR-71)';
/* In the order they print. `derived` marks the sheet that is not typed. */
export const DROPS_PARTS = [
  { key: 'DSM', name: 'Mast' },
  { key: 'DSB', name: 'Monkey Board' },
  { key: 'FIO', name: 'Appendix B — Failed Items Observation', derived: 1 },
  { key: 'FID', name: 'Appendix D — Failed Items List' },
];
export function dropsOn() {
  return IR && IR.type === DROPS_TYPE;
}
export function dropsPart(key) {
  const list = typeof IRT_FORM_LIST !== 'undefined' ? IRT_FORM_LIST : [];
  for (let i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
  return null;
}
/* The header, asked for once. The mast, monkey board and Appendix B
   sheets each rule boxes for these; Appendix D rules only a rig number.
   It is kept here and written into each sheet's own bag by dropsSync,
   because each sheet prints from its own bag. */
export const DROPS_HEAD = [
  ['client', 'Client', 'ro'],
  ['wo', 'Work Order #', 'wo'],
  ['inspDate', 'Inspection Date', 'date'],
  ['area', 'Inspection Area', ''],
  ['reportNo', 'Report #', ''],
  ['rigNo', 'Rig No.', 'ro'],
];
export function dropsF() {
  if (!IR.drops) IR.drops = {};
  if (!IR.drops.f) IR.drops.f = {};
  return IR.drops;
}
export function dropsSet(k, v) {
  dropsF().f[k] = v;
  dropsSync();
  irSave();
}
/* Copy the header into the sheets that rule boxes for it, and no further:
   writing a key into a bag whose blank has no box for it would be filling
   in a drawer nobody opens. */
export function dropsSync() {
  const f = dropsF().f;
  DROPS_PARTS.forEach((p) => {
    const t = dropsPart(p.key);
    if (!t) return;
    const b = irtF(t),
      only = new Set((t.fields || []).map((x) => x[0]));
    DROPS_HEAD.forEach((h) => {
      if (only.has(h[0]) && f[h[0]] != null) b.f[h[0]] = f[h[0]];
    });
  });
}
/* Appendix B is the survey's failed lines.

   The sheet rules the same eight columns the mast survey does, so a line
   ticked as failed IS an Appendix B line. It is worked out here and shown
   read-only on the card: a copy that can be edited is a copy that comes
   to disagree with the survey it was taken from, and then nobody knows
   which of the two the client was sent.

   The monkey board sheet rules an extra Item column that Appendix B has
   no box for, so that one value does not travel. Everything else does,
   the photograph included - the picture of the fault is the whole point
   of the observation sheet. */
export function dropsFailed() {
  const out = [];
  ['DSM', 'DSB'].forEach((key) => {
    const t = dropsPart(key);
    if (!t) return;
    (irtF(t).rows || []).forEach((r) => {
      if (r && r._failed && irtRowFilled(r)) out.push(r);
    });
  });
  return out;
}
/* What the pack actually carries, in print order. A sheet with nothing
   written on it is left out: a job that surveyed the mast and not the
   monkey board should not hand the client blank monkey board pages. */
export function dropsSheets() {
  const out = [];
  DROPS_PARTS.forEach((p) => {
    const t = dropsPart(p.key);
    if (!t) return;
    const rows = p.derived ? dropsFailed() : irtF(t).rows || [];
    if (rows.some(irtRowFilled)) out.push({ t: t, rows: rows, part: p });
  });
  return out;
}
export function dropsPdf() {
  if (!IR.fields.no) {
    IR.fields.no = irNextReportNo();
    irStampEmp();
    irStampDocId();
    irSave();
  }
  dropsSync();
  const parts = dropsSheets();
  /* Nothing filled in yet still prints the mast sheet, so there is a
     document to look at rather than a button that does nothing. */
  if (!parts.length) {
    const t = dropsPart('DSM');
    if (!t) return false;
    parts.push({ t: t, rows: [] });
  }
  /* One document is one page size — PdfDoc.newPage reads this.h and takes
     no argument — so every sheet in the pack has to share it. These four
     do. Checked rather than trusted: a sheet added to the pack later
     would otherwise print at the wrong size without a word. */
  const w = parts[0].t.page[0],
    h = parts[0].t.page[1];
  const odd = parts.find((p) => p.t.page[0] !== w || p.t.page[1] !== h);
  if (odd) {
    toast(
      odd.t.type + ' is not the same page size as the rest of the pack, ' + 'so it cannot go in one file. Tell whoever added it.',
      'err',
    );
    return false;
  }
  const doc = new PdfDoc({ w: w, h: h });
  doc.noFooter = true;
  parts.forEach((p, i) => {
    irtPdfInto(doc, p.t, p.rows, i === 0);
  });
  doc.out('FM-IR-71-' + String(IR.fields.no || 'draft').replace(/[^A-Za-z0-9_-]+/g, '-'));
  return true;
}
