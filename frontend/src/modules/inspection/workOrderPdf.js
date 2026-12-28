import { DP_BADGES_IMG } from './printData.js';
import { APPR_APPROVED, apprOf } from '../core/approval.jsx';
import { pbRun } from '../core/auth.js';
import { coll } from '../crm/services.jsx';
import { wlCc } from './workOrderLines.jsx';
import { PdfDoc } from '../pdf/engine.js';
import { pdfPreview } from '../core/export.js';
import { DP_LOGO_IMG } from './reportScreen.jsx';
import { irtFitImage } from './printSheet.js';

/* ================================================================
   WORK ORDER — the printed Premier Tubular form, field for field.
   Everything entered on the Work Orders screen prints here and
   nothing else: letterhead, the Date/WO#/Entered/Start/End block,
   Customer / Address / Attention / Location, the numbered
   "Description of Goods and Services" lines (bold service line,
   bracketed note, standard/criteria line, Unit + Quantity), then
   Customer Remarks, Customer Acceptance and the Prepared/Approved
   By signatures, over the company footer.
   ================================================================ */
export const PTIS_LOGO_JPEG =
  'data:image/jpeg;base64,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';
export const WO_CO = {
  name: 'Premier Tubular Inspection Services (Pvt.) Ltd',
  addr: '69/E Block # 6, P.E.C.H.S., KARACHI PAKISTAN.',
  city: 'Karachi',
  zip: '75550',
  phone: '+92-21-34533739-34559070',
  fax: '+92-21-34312712',
  email: ['islamabad@premiertubular.com', 'karachi@premiertubular.com'],
  ntn: '0711563-6',
  gst: '0711563-6',
};
// The form prints dates as dd-mm-yyyy; <input type=date> hands us yyyy-mm-dd.
export function woDmy(v) {
  if (!v) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v).trim());
  return m ? m[3] + '-' + m[2] + '-' + m[1] : String(v);
}
export function woQty(v) {
  if (v == null || v === '') return '';
  const n = +v;
  return isNaN(n) ? String(v) : n.toFixed(2);
}
export function woPdf(id, mode) {
  return pbRun('Preparing the PDF…', () => woPdfNow(id, mode));
}
export function woPdfNow(id, mode) {
  // mode 'view' shows it on screen, otherwise it downloads
  const r = coll('workorders').find((x) => x.id === id);
  if (!r) {
    alert('Save the work order first.');
    return;
  }
  const cust = coll('customers').find((c) => c.name === r.client) || {};
  const lines = r.wlines && r.wlines.length ? r.wlines : [];
  /* The layout follows "Work Order.pdf": logo and title, two rows of
     cards, Customer Details, the lines, Remarks, Acceptance & Approval and
     the badge strip. Every value is the one the Work Orders screen holds. */
  const doc = new PdfDoc();
  doc.noFooter = true; // this form draws its own footer
  doc.mL = 48;
  doc.mR = 48;
  const L = 48,
    R = doc.w - 48,
    W = R - L;
  const TY = (t) => doc.h - t; // measured from the top
  const RED = '0.83 0.18 0.18',
    ORANGE = '0.93 0.62 0.13',
    DARK = '0.24 0.24 0.25',
    GREY = '0.45 0.47 0.5',
    PANEL = '0.95 0.95 0.96',
    LINE = '0.86 0.87 0.89',
    INK = '0.12 0.12 0.14';
  const FOOT = 739; // content stops here; the strip and footer sit below
  let t = 0; // running position from the top

  /* ---------- heading ---------- */
  irtFitImage(doc, DP_LOGO_IMG, [L, TY(66), 74, 44]);
  doc.textR(R, TY(40), 'WORK ORDER', 18, true, INK);
  doc.textR(R, TY(54), WO_CO.name, 9, false, GREY);
  doc.rect(R - 156, TY(70), 86, 2.2, RED);
  doc.rect(R - 70, TY(70), 70, 2.2, ORANGE);
  doc.text(
    L,
    TY(84),
    ['69/E Block # 6, P.E.C.H.S., Karachi, Pakistan', WO_CO.phone].concat(WO_CO.email, ['NTN ' + WO_CO.ntn]).join('  ·  '),
    6.6,
    false,
    GREY,
  );

  /* ---------- two rows of cards ---------- */
  const gap = 10,
    cw = (W - 2 * gap) / 3;
  const card = (i, top, h, label, val, opt) => {
    const x = L + i * (cw + gap);
    if (opt.fill) doc.rect(x, TY(top + h), cw, h, PANEL);
    else doc.box(x, TY(top + h), cw, h, 0.6, LINE);
    if (opt.left) doc.rect(x, TY(top + h), 2.6, h, opt.left);
    if (opt.top) doc.rect(x, TY(top + 2.6), cw, 2.6, opt.top);
    doc.text(x + 12, TY(top + 14), label, 6.4, false, GREY);
    doc.text(x + 12, TY(top + h - 10), doc.fit(String(val || ''), cw - 20, opt.size, true), opt.size, true, INK);
  };
  const nLines = lines.length;
  card(0, 92, 38, 'WORK ORDER #', r.no, { fill: 1, left: RED, size: 10 });
  card(1, 92, 38, 'DATE', woDmy(r.date), { fill: 1, size: 10 });
  card(2, 92, 38, 'ENTERED ON', woDmy(r.createdon || r.date), { fill: 1, size: 10 });
  card(0, 139, 42, 'START DATE', woDmy(r.from), { top: RED, size: 12.5 });
  card(1, 139, 42, 'END DATE', woDmy(r.to), { top: DARK, size: 12.5 });
  card(2, 139, 42, 'LINE ITEMS', nLines + ' Item' + (nLines === 1 ? '' : 's'), { top: ORANGE, size: 12.5 });
  t = 192;

  const section = (title) => {
    doc.rect(L, TY(t + 16), 3, 16, RED);
    doc.text(L + 12, TY(t + 12.5), title, 11.5, true, INK);
    t += 22;
  };

  /* ---------- customer details ---------- */
  section('Customer Details');
  const well = [r.loc, r.subloc].filter(Boolean).join(' / ');
  const custRows = [
    ['Customer', r.client, true],
    ['Address', cust.addr || r.addr],
    ['Location / Well', well],
    ['Attention', r.attntype],
  ];
  const vx = L + 85,
    vw = R - vx - 12;
  const custL = custRows.map((c) => doc.wrap(String(c[1] || ''), vw, 8.5, !!c[2]).slice(0, 3));
  const custH = 10 + custL.reduce((n, ls) => n + Math.max(1, ls.length) * 11 + 6.5, 0);
  doc.rect(L, TY(t + custH), W, custH, PANEL);
  let cy = t + 16;
  custRows.forEach((c, i) => {
    doc.text(L + 12, TY(cy), c[0], 8, false, GREY);
    const ls = custL[i];
    (ls.length ? ls : ['']).forEach((ln, k) => doc.text(vx, TY(cy + k * 11), ln, 8.5, !!c[2], INK));
    cy += Math.max(1, ls.length) * 11 + 6.5;
  });
  t += custH + 14;

  /* ---------- description of goods & services ---------- */
  section('Description of Goods & Services');
  const xS = L + 8,
    xD = L + 40,
    xU = L + W * 0.735,
    dW = xU - xD - 14;
  const thead = () => {
    doc.rect(L, TY(t + 19.5), W, 19.5, DARK);
    doc.text(xS, TY(t + 13), 'Sr.', 8.5, true, '1 1 1');
    doc.text(xD, TY(t + 13), 'Description', 8.5, true, '1 1 1');
    doc.text(xU, TY(t + 13), 'Unit', 8.5, true, '1 1 1');
    doc.textR(R - 8, TY(t + 13), 'Quantity', 8.5, true, '1 1 1');
    t += 19.5;
  };
  const pageBreak = () => {
    doc.newPage();
    t = 48;
  };
  thead();
  if (!lines.length) {
    doc.text(xD, TY(t + 14), 'No lines entered on this work order.', 8.5, false, GREY);
    t += 22;
    doc.rule(L, TY(t), R, TY(t), 0.5, LINE);
  }
  lines.forEach((l, i) => {
    /* the line's name in bold, then its description, its service and its
       category underneath, each only where something was entered */
    const cc = wlCc(l),
      title = cc || l.cat || '';
    const sub = [l.eqdesc, l.svc, cc ? l.cat : ''].filter(Boolean);
    const tl = doc.wrap(String(title), dW, 8.5, true);
    const sl = [];
    sub.forEach((x) =>
      String(x)
        .split(/\r?\n/)
        .forEach((y) => doc.wrap(y, dW, 7.4).forEach((z) => sl.push(z))),
    );
    const h = 2 + tl.length * 10.5 + sl.length * 9.2 + 6;
    if (t + h > FOOT) {
      pageBreak();
      thead();
    }
    if (i % 2 === 1) doc.rect(L, TY(t + h), W, h, '0.97 0.97 0.98');
    let yy = t + 11.5;
    doc.text(xS, TY(yy), String(i + 1), 8.5, false, INK);
    doc.text(xU, TY(yy), l.uom || '', 8.5, false, INK);
    doc.textR(R - 8, TY(yy), woQty(l.qty), 8.5, true, INK);
    tl.forEach((x) => {
      doc.text(xD, TY(yy), x, 8.5, true, INK);
      yy += 10.5;
    });
    sl.forEach((x) => {
      doc.text(xD, TY(yy - 1.5), x, 7.4, false, '0.3 0.31 0.34');
      yy += 9.2;
    });
    t += h;
    doc.rule(L, TY(t), R, TY(t), 0.5, LINE);
  });
  t += 13;

  /* ---------- customer remarks ---------- */
  const rem = doc.wrap(r.remarks || '', W - 30, 8.5);
  const remH = Math.max(26, 12 + rem.length * 11);
  if (t + 24 + remH > FOOT) pageBreak();
  section('Customer Remarks');
  doc.rect(L, TY(t + remH), W, remH, PANEL);
  doc.rect(L, TY(t + remH), 2.6, remH, RED);
  rem.forEach((x, k) => doc.text(L + 14, TY(t + 16.5 + k * 11), x, 8.5, false, INK));
  t += remH + 13;

  /* ---------- acceptance & approval ---------- */
  const accH = 82;
  if (t + 24 + accH > FOOT) pageBreak();
  section('Acceptance & Approval');
  const bw = (W - gap) / 2,
    bx2 = L + bw + gap;
  doc.box(L, TY(t + accH), bw, accH, 0.6, LINE);
  doc.rect(L, TY(t + 2.6), bw, 2.6, DARK);
  doc.box(bx2, TY(t + accH), bw, accH, 0.6, LINE);
  doc.rect(bx2, TY(t + 2.6), bw, 2.6, RED);
  doc.text(L + 12, TY(t + 16), 'CUSTOMER ACCEPTANCE', 6.4, false, GREY);
  ['By', 'Name', 'Title'].forEach((lab, k) => {
    const yy = t + 31 + k * 15.5;
    doc.text(L + 12, TY(yy), lab, 8, false, GREY);
    doc.rule(L + 51, TY(yy + 2), L + bw - 14, TY(yy + 2), 0.6, '0.55 0.56 0.6');
  });
  doc.text(bx2 + 12, TY(t + 16), 'FOR PREMIER TUBULAR INSPECTION SERVICES', 6.4, false, GREY);
  /* Prepared By is whoever first created the work order, Approved By
     whoever approved it (both kept by the server), never the person who
     happens to be printing it. Not approved yet: a blank line. */
  const prep = r.preparedBy || '',
    prepT = r.preparedDesig || '';
  const appr = apprOf(r) === APPR_APPROVED ? r.approvedBy || '' : '',
    apprT = appr ? r.approvedDesig || '' : '';
  doc.text(bx2 + 12, TY(t + 31), 'Prepared By', 8, false, GREY);
  if (prep) doc.text(bx2 + 74, TY(t + 31), doc.fit(prep, bw - 86, 8.5, true), 8.5, true, INK);
  if (prepT) doc.text(bx2 + 74, TY(t + 43), doc.fit(prepT, bw - 86, 8), 8, false, GREY);
  doc.text(bx2 + 12, TY(t + 60), 'Approved By', 8, false, GREY);
  if (appr) {
    doc.text(bx2 + 74, TY(t + 60), doc.fit(appr, bw - 86, 8.5, true), 8.5, true, INK);
    if (apprT) doc.text(bx2 + 74, TY(t + 72), doc.fit(apprT, bw - 86, 8), 8, false, GREY);
  } else doc.rule(bx2 + 74, TY(t + 62), bx2 + bw - 14, TY(t + 62), 0.6, '0.55 0.56 0.6');

  /* ---------- page furniture: the badge strip and the footer line ---------- */
  const now = new Date();
  const rd = now.getMonth() + 1 + '/' + now.getDate() + '/' + now.getFullYear();
  const rt = now.toLocaleTimeString('en-US', { hour12: true });
  const total = doc.pages.length;
  doc.pages.forEach((p, i) => {
    doc.cur = p;
    doc.rule(L, TY(744), R, TY(744), 0.5, LINE);
    irtFitImage(doc, DP_BADGES_IMG, [L + 60, TY(796), W - 120, 46]);
    doc.text(
      L,
      TY(813),
      'Premier Tubular Inspection Services  |  Report Date: ' + rd + '  |  Report Time: ' + rt,
      6.8,
      false,
      GREY,
    );
    doc.textR(R, TY(813), 'Page ' + (i + 1) + ' of ' + total, 6.8, false, GREY);
  });
  const fname = 'work-order-' + String(r.no || id).replace(/[^A-Za-z0-9_-]+/g, '-');
  if (mode === 'view') pdfPreview(doc.bytes(), fname, 'Work Order ' + (r.no || '') + (r.client ? ' — ' + r.client : ''));
  else doc.out(fname);
}
