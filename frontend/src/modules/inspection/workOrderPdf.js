import { WO_CO, woDmy } from '../pdf/company.js';
import { DP_BADGES_IMG } from './printData.js';
import { APPR_APPROVED, apprOf } from '../core/approval.jsx';
import { pbRun } from '../core/auth.js';
import { coll } from '../crm/services.jsx';
import { wlCc } from './workOrderLines.jsx';
import { PdfDoc } from '../pdf/engine.js';
import { pdfPreview } from '../core/export.js';
import { DP_LOGO_IMG } from './reportScreen.jsx';
import { irtFitImage } from './printSheet.js';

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
