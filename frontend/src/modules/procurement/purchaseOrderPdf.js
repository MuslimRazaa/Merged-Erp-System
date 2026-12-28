import { fmt } from '../core/storage.jsx';
import { SESSION } from '../core/auth.js';
import { coll, collSet } from '../crm/services.jsx';
import { quoteDoc } from './vendorBill.jsx';
import { PTIS_LOGO_JPEG, WO_CO, woDmy } from '../inspection/workOrderPdf.js';
import { PdfDoc } from '../pdf/engine.js';
import { pdfPreview } from '../core/export.js';
import { render } from '../core/router.jsx';

/* ================================================================
   PURCHASE ORDER — matches the reference "PO Document.pdf" layout:
   letterhead + logo, a ruled PO-details box, Supplier/Ship To/Bill To,
   a payment-terms strip, the line-items grid, totals, a fixed Terms &
   Conditions block and a signature/footer strip. Fields the PO form
   doesn't capture (Your Ref.#, Quoted Date, Req #, Ship Via, Shipping
   Terms, Closed On, Advance %, Payment Mode) print blank rather than
   guess a value — same "nothing prints that isn't entered" rule woPdf()
   follows just above.
   ================================================================ */
export function poPdf(id, mode) {
  const r = coll('purchaseorders').find((x) => x.id === id);
  if (!r) {
    alert('Save the purchase order first.');
    return;
  }
  const vend = coll('vendors').find((v) => v.name === r.vendor) || {};
  const lines = r.polines && r.polines.length ? r.polines : [];
  const doc = new PdfDoc();
  doc.noFooter = true;
  const L = doc.mL,
    R = doc.w - doc.mR,
    W = R - L;
  const TY = (t) => doc.h - t;
  const rty = (t, h) => TY(t + h); // bottom-up y for a rect whose TOP sits `t` from the page top

  const cell = (x, ty, w, h, s, size, bold, center) => {
    s = String(s == null ? '' : s);
    if (!s) return;
    let sz = size,
      ls = doc.wrap(s, w, sz, bold),
      lead = sz * 1.3;
    while (sz > 5.5 && ls.length * lead > h) {
      sz -= 0.5;
      ls = doc.wrap(s, w, sz, bold);
      lead = sz * 1.3;
    }
    const maxL = Math.max(1, Math.floor(h / lead));
    if (ls.length > maxL) {
      ls = ls.slice(0, maxL);
      ls[maxL - 1] = doc.fit(ls[maxL - 1] + '…', w, sz);
    }
    ls.forEach((t2, i) => {
      const yy = TY(ty + i * lead);
      if (center) doc.textC(x + w / 2, yy, t2, sz, bold);
      else doc.text(x, yy, t2, sz, bold);
    });
  };
  // A very light diagonal "PTIS" watermark behind everything else on the
  // current page — drawn first (painted under subsequent ops) and repeated
  // on every page this PO spans, via the Tm text matrix for a 45° rotation
  // (PdfDoc has no general-angle text helper, so it's built inline here).
  const drawWatermark = () => {
    const wmSize = 120,
      ang = Math.PI / 4,
      cosA = Math.cos(ang),
      sinA = Math.sin(ang);
    const wmW = doc.twx('PTIS', wmSize, true);
    const cx = doc.w / 2,
      cy = doc.h / 2;
    const x0 = cx - (wmW / 2) * cosA,
      y0 = cy - (wmW / 2) * sinA;
    doc.cur.ops.push(
      'BT /F2 ' +
        wmSize +
        ' Tf 0.955 0.955 0.96 rg ' +
        cosA.toFixed(4) +
        ' ' +
        sinA.toFixed(4) +
        ' ' +
        (-sinA).toFixed(4) +
        ' ' +
        cosA.toFixed(4) +
        ' ' +
        x0.toFixed(1) +
        ' ' +
        y0.toFixed(1) +
        ' Tm (' +
        doc.esc('PTIS') +
        ') Tj ET',
    );
  };
  drawWatermark();

  /* ---------- letterhead — logo and company block centered, full width ---------- */
  doc.rect(0, doc.h - 3, doc.w, 3, '0.10 0.16 0.30'); // brand accent bar across the very top
  const logoW = 70,
    logoH = 46.7,
    logoX = L + (W - logoW) / 2;
  doc.imageAt(PTIS_LOGO_JPEG, logoX, rty(12, logoH), logoW, logoH);
  doc.textC(L + W / 2, TY(72), WO_CO.name, 14, true);
  doc.textC(L + W / 2, TY(87), WO_CO.addr, 8);
  doc.textC(
    L + W / 2,
    TY(99),
    'City: ' + WO_CO.city + ', Zip Code: ' + WO_CO.zip + '    Phone: ' + WO_CO.phone + '   Fax: ' + WO_CO.fax,
    7.8,
  );
  doc.textC(L + W / 2, TY(111), 'NTN#: ' + WO_CO.ntn + '   GST#: ' + WO_CO.gst, 7.8);
  doc.rect(L, rty(121, 2.2), W, 2.2, '0.10 0.16 0.30');
  doc.textC(L + W / 2, TY(140), 'PURCHASE ORDER', 16, true);

  /* ---------- PO details — horizontal, full width (3 cols x 3 rows) ---------- */
  const poGridRows = [
    [
      ['DATE', woDmy(r.date)],
      ['PO TYPE', r.potype || ''],
      ['P.O. #', r.no || ''],
    ],
    [
      ['STATUS', r.status || ''],
      ['CURRENCY', r.cur || ''],
      ['PREPARED BY', typeof SESSION !== 'undefined' && SESSION ? SESSION.name : ''],
    ],
    [
      ['YOUR REF. #', ''],
      ['QUOTED DATE', ''],
      ['REQ #', r.prno || ''],
    ],
  ];
  const pgColW = W / 3,
    pgRowH = 17,
    pgTop = 156,
    pgH = pgRowH * poGridRows.length;
  doc.box(L, rty(pgTop, pgH), W, pgH);
  for (let ci = 1; ci < 3; ci++) doc.rule(L + ci * pgColW, rty(pgTop, pgH), L + ci * pgColW, TY(pgTop), 0.8);
  poGridRows.forEach((row, ri) => {
    const rt = pgTop + ri * pgRowH;
    if (ri > 0) doc.rule(L, TY(rt), L + W, TY(rt), 0.7);
    row.forEach((pr, ci) => {
      const cx = L + ci * pgColW;
      doc.text(cx + 6, TY(rt + 11.5), doc.fit(pr[0], 58, 7), 7, true, '0.35 0.38 0.45');
      doc.text(cx + 68, TY(rt + 11.5), doc.fit(String(pr[1]), pgColW - 74, 8.5), 8.5);
    });
  });

  /* ---------- Supplier / Ship To / Bill To ---------- */
  let t = pgTop + pgH + 14;
  const c1 = L,
    c2 = L + 230,
    c3 = L + 230 + 140,
    cEnd = R;
  const hdrH = 16,
    bodyH = 64,
    secH = hdrH + bodyH;
  doc.box(c1, rty(t, secH), cEnd - c1, secH);
  doc.rule(c2, rty(t, secH), c2, TY(t), 0.9);
  doc.rule(c3, rty(t, secH), c3, TY(t), 0.9);
  doc.rule(c1, TY(t + hdrH), cEnd, TY(t + hdrH), 0.9);
  doc.rect(c1, rty(t, hdrH), cEnd - c1, hdrH, '0.85 0.86 0.88');
  doc.textC((c1 + c2) / 2, TY(t + 11), 'SUPPLIER', 8.5, true);
  doc.textC((c2 + c3) / 2, TY(t + 11), 'SHIP TO', 8.5, true);
  doc.textC((c3 + cEnd) / 2, TY(t + 11), 'BILL TO', 8.5, true);
  doc.text(c1 + 6, TY(t + hdrH + 14), r.vendor || '', 9, true);
  cell(c1 + 6, t + hdrH + 28, c2 - c1 - 12, bodyH - 30, [vend.addr, vend.phone].filter(Boolean).join('\n'), 7.8);
  doc.textC((c2 + c3) / 2, TY(t + hdrH + 22), r.shipto || '', 9);
  doc.textC((c3 + cEnd) / 2, TY(t + hdrH + 22), WO_CO.city, 9);
  t += secH;

  /* ---------- Payment Terms / Ship Via / F.O.B. / Shipping Terms / Closed On ---------- */
  const ptCols = [
    ['PAYMENT TERMS', r.payterms],
    ['SHIP VIA', ''],
    ['F.O.B.', r.freight],
    ['SHIPPING TERMS', ''],
    ['CLOSED ON', ''],
  ];
  const colW = (cEnd - c1) / ptCols.length,
    ptHdrH = 15,
    ptValH = 18,
    ptH = ptHdrH + ptValH;
  doc.box(c1, rty(t, ptH), cEnd - c1, ptH);
  doc.rule(c1, TY(t + ptHdrH), cEnd, TY(t + ptHdrH), 0.9);
  doc.rect(c1, rty(t, ptHdrH), cEnd - c1, ptHdrH, '0.85 0.86 0.88');
  ptCols.forEach((pc, i) => {
    const x = c1 + i * colW;
    if (i > 0) doc.rule(x, rty(t, ptH), x, TY(t), 0.9);
    doc.textC(x + colW / 2, TY(t + 10.5), pc[0], 7, true);
    doc.textC(x + colW / 2, TY(t + ptHdrH + 13), doc.fit(String(pc[1] || ''), colW - 6, 8), 8);
  });
  t += ptH + 10;

  /* ---------- line items ---------- */
  // Column widths sum to exactly W so the table always spans the full page
  // width — Note to Vendor gets its own column (used to spill as small grey
  // text under the row, indented under no particular column; that read as
  // broken alignment and effectively hid the note).
  const cw = { sn: 20, cat: 60, desc: 95, uom: 32, qty: 32, price: 56, amt: 60 };
  cw.note = W - (cw.sn + cw.cat + cw.desc + cw.uom + cw.qty + cw.price + cw.amt);
  const cols = [
    ['S.NO', cw.sn],
    ['CATEGORY', cw.cat],
    ['ITEM DESCRIPTION', cw.desc],
    ['UNIT', cw.uom],
    ['QTY', cw.qty],
    ['UNIT PRICE', cw.price],
    ['AMOUNT', cw.amt],
    ['NOTE TO VENDOR', cw.note],
  ];
  const tblX = c1;
  const colX = [];
  {
    let x = tblX;
    cols.forEach((c) => {
      colX.push(x);
      x += c[1];
    });
  }
  const tblW = colX[colX.length - 1] + cols[cols.length - 1][1] - tblX;
  const thH = 22;
  const drawHead = () => {
    doc.rect(tblX, rty(t, thH), tblW, thH, '0.85 0.86 0.88');
    cols.forEach((c, i) => {
      doc.textC(colX[i] + c[1] / 2, TY(t + 13), c[0], 6.8, true);
    });
    t += thH;
  };
  drawHead();
  let sumSub = 0;
  if (!lines.length) {
    doc.text(tblX + 6, TY(t + 12), 'No line items entered.', 8.5, false, '0.35 0.38 0.45');
    t += 18;
  }
  lines.forEach((l, i) => {
    const qty = +l.qty || 0,
      price = +l.price || 0;
    const sub = qty * price;
    sumSub += sub;
    const descLines = doc.wrap(l.item || '', cw.desc - 6, 7.5, true);
    const noteLines = l.note ? doc.wrap(l.note, cw.note - 6, 7, false) : [];
    const lineCount = Math.max(1, descLines.length, noteLines.length);
    const rowH = Math.max(15, lineCount * 9 + 6);
    if (t + rowH > doc.h - doc.mB - 60) {
      doc.rule(tblX, TY(t), tblX + tblW, TY(t), 0.9);
      doc.newPage();
      t = doc.mT;
      drawWatermark();
      drawHead();
    }
    const vals = [
      String(i + 1),
      l.cat || '',
      null,
      l.uom || '',
      qty ? fmt(qty) : '',
      price ? fmt(price) : '',
      sub ? fmt(sub) : '',
      null,
    ];
    cols.forEach((c, ci) => {
      if (ci === 2) descLines.forEach((dl, li) => doc.text(colX[ci] + 3, TY(t + 11 + li * 9), dl, 7.5, true));
      else if (ci === 7)
        noteLines.forEach((nl, li) => doc.text(colX[ci] + 3, TY(t + 11 + li * 9), nl, 7, false, '0.4 0.42 0.48'));
      else doc.text(colX[ci] + 3, TY(t + 11), doc.fit(vals[ci], c[1] - 6, 7.5), 7.5, false);
    });
    doc.rule(tblX, TY(t + rowH - 2), tblX + tblW, TY(t + rowH - 2), 0.6, '0.75 0.76 0.8');
    t += rowH;
  });
  doc.rule(tblX, TY(t), tblX + tblW, TY(t), 0.9);
  t += 14;

  /* ---------- totals box (right) + delivery notes (left) ---------- */
  const taxpct = +r.taxpct || 0,
    sumTax = (sumSub * taxpct) / 100;
  const totW = 160,
    totX = R - totW,
    totRowH = 15,
    totH = totRowH * 3;
  if (t + Math.max(totH, 40) > doc.h - doc.mB - 130) {
    doc.newPage();
    t = doc.mT;
    drawWatermark();
  }
  doc.text(L, TY(t + 11), 'Required Delivery:', 8, true);
  doc.text(L + 90, TY(t + 11), woDmy(r.deldate) || '—', 8);
  doc.text(L, TY(t + 26), 'Capital Expense:', 8, true);
  doc.text(L + 90, TY(t + 26), r.potype === 'PO_FA' ? 'Yes' : 'No', 8);
  doc.box(totX, rty(t, totH), totW, totH);
  doc.rule(totX, TY(t + totRowH), totX + totW, TY(t + totRowH), 0.7);
  doc.rule(totX, TY(t + totRowH * 2), totX + totW, TY(t + totRowH * 2), 0.9);
  doc.text(totX + 6, TY(t + 11), 'Sub Total', 8);
  doc.textR(totX + totW - 6, TY(t + 11), fmt(sumSub), 8.5);
  doc.text(totX + 6, TY(t + totRowH + 11), 'Tax (' + taxpct + '%)', 8);
  doc.textR(totX + totW - 6, TY(t + totRowH + 11), fmt(sumTax), 8.5);
  doc.text(totX + 6, TY(t + totRowH * 2 + 12), 'TOTAL', 9.5, true);
  doc.textR(totX + totW - 6, TY(t + totRowH * 2 + 12), (r.cur || '') + ' ' + fmt(sumSub + sumTax), 10, true);
  t += totH + 16;

  /* ---------- other comments / special instructions ---------- */
  const cmt = doc.wrap(r.terms || '', W - 14, 8.5);
  const cmtH = Math.max(36, 18 + cmt.length * 11);
  if (t + cmtH > doc.h - doc.mB - 170) {
    doc.newPage();
    t = doc.mT;
    drawWatermark();
  }
  doc.box(L, rty(t, cmtH), W, cmtH);
  doc.text(L + 6, TY(t + 13), 'Other Comments or Special Instructions', 8, true);
  let cy = t + 28;
  cmt.forEach((ln) => {
    doc.text(L + 6, TY(cy), ln, 8.5);
    cy += 11;
  });
  t += cmtH + 14;

  /* ---------- fixed Terms & Conditions ---------- */
  const terms = [
    'Purchaser reserves the right to cancel the order/s in case of late delivery of goods in any manner from the vendor.',
    'If the products do not in every respect correspond with the description set forth on the Purchase order, the purchaser at any return all or part of such products at the vendor expense.',
    "Purchaser's acceptance of products shall be in accordance with the acceptance criteria set in terms of quality between purchaser and vendor.",
    'The purchaser reserves the right to file a suit in case of any claim on the vendor.',
    'Please Note: Goods must be delivered between 09:00 A.M to 04:00 P.M.',
    "Invoices shall be passed and paid based on vendor's original invoice supported by evidencing award of Purchase/Work Order copy.",
  ];
  if (t + 30 > doc.h - doc.mB - 110) {
    doc.newPage();
    t = doc.mT;
    drawWatermark();
  }
  doc.text(L, TY(t + 10), 'Terms & Conditions:', 8.5, true);
  t += 22;
  terms.forEach((tx, i) => {
    const wrapped = doc.wrap(i + 1 + '. ' + tx, W - 6, 7.5);
    if (t + wrapped.length * 9.5 > doc.h - doc.mB - 90) {
      doc.newPage();
      t = doc.mT;
      drawWatermark();
    }
    wrapped.forEach((ln) => {
      doc.text(L, TY(t), ln, 7.5);
      t += 9.5;
    });
  });
  t += 16;

  /* ---------- signature ---------- */
  if (t + 60 > doc.h - doc.mB - 30) {
    doc.newPage();
    t = doc.mT;
    drawWatermark();
  }
  const sigX = R - 200;
  doc.text(sigX, TY(t), 'Approved by', 9, true);
  doc.textR(R, TY(t), 'Date            Signature', 9, true);
  t += 28;
  doc.rule(sigX, TY(t), sigX + 150, TY(t), 0.8);
  t += 12;
  doc.text(sigX, TY(t), 'Inventory Controller', 8, false, '0.35 0.38 0.45');

  /* ---------- footer: printed by / date / time / page ---------- */
  const now = new Date();
  const rd = now.getMonth() + 1 + '/' + now.getDate() + '/' + now.getFullYear();
  const rt2 = now.toLocaleTimeString('en-US', { hour12: true }).replace(/\s+/g, '');
  const printedBy = typeof SESSION !== 'undefined' && SESSION ? SESSION.name : '';
  const total = doc.pages.length;
  doc.pages.forEach((p, i) => {
    doc.cur = p;
    doc.rule(L, doc.mB - 14, R, doc.mB - 14, 0.9);
    doc.text(L, doc.mB - 26, 'Printed By: ' + printedBy + '   ' + rd + ' ' + rt2, 8);
    doc.textR(R, doc.mB - 26, 'Page ' + (i + 1) + ' of ' + total, 8);
  });
  const fname = 'purchase-order-' + String(r.no || id).replace(/[^A-Za-z0-9_-]+/g, '-');
  if (mode === 'view') pdfPreview(doc.bytes(), fname, 'Purchase Order ' + (r.no || '') + (r.vendor ? ' — ' + r.vendor : ''));
  else doc.out(fname);
}
export function quotePdf(id) {
  const q = coll('quotes').find((r) => r.id === id);
  if (!q) {
    alert('Save the quotation first.');
    return;
  }
  const cust = coll('customers').find((c) => c.name === q.customer) || {};
  const lines = q.lines && q.lines.length ? q.lines : [];
  let sub = 0;
  lines.forEach((l) => {
    sub += (+l.qty || 0) * (+l.price || 0) * (1 - (+l.disc || 0) / 100);
  });
  const vat = +q.vat || 0,
    vamt = (sub * vat) / 100,
    grand = sub + vamt;
  const doc = new PdfDoc();
  doc.header('QUOTATION ' + (q.no || ''), q.subject || '');
  doc.kv([
    ['Customer', q.customer || ''],
    ['Date', q.date || ''],
    ['Contact', cust.contact || ''],
    ['Valid until', q.validity || ''],
    ['Email', cust.email || ''],
    ['Currency', q.cur || ''],
    ['Phone', cust.phone || ''],
    ['Payment terms', q.terms || ''],
    ['Status', q.status || ''],
    ['Delivery', q.delivery || ''],
  ]);
  doc.table(
    ['#', 'Description', 'Qty', 'Unit', 'Unit price', 'Disc', 'Line total'],
    lines.map((l, i) => {
      const lt = (+l.qty || 0) * (+l.price || 0) * (1 - (+l.disc || 0) / 100);
      return [i + 1, l.desc || '', l.qty || '', l.unit || '', fmt(+l.price || 0), l.disc ? l.disc + '%' : '', fmt(lt)];
    }),
    [22, 200, 40, 40, 70, 40, 68],
  );
  doc.need(50);
  doc.text(doc.w - doc.mR - 200, doc.y, 'Subtotal: ' + fmt(sub) + ' ' + (q.cur || ''), 9, true);
  doc.y -= 13;
  if (vat) {
    doc.text(doc.w - doc.mR - 200, doc.y, 'VAT ' + vat + '%: ' + fmt(vamt), 9);
    doc.y -= 13;
  }
  doc.text(doc.w - doc.mR - 200, doc.y, 'GRAND TOTAL: ' + fmt(grand) + ' ' + (q.cur || ''), 11, true);
  doc.y -= 22;
  if (q.scope) {
    doc.text(doc.mL, doc.y, 'Scope / notes:', 9, true);
    doc.y -= 12;
    String(q.scope)
      .split(/\n/)
      .forEach((ln) => {
        doc.need(12);
        doc.text(doc.mL, doc.y, doc.fit(ln, doc.w - doc.mL - doc.mR, 9), 9);
        doc.y -= 11;
      });
    doc.y -= 8;
  }
  doc.need(46);
  doc.y -= 18;
  doc.line(doc.mL, doc.y, doc.mL + 170, doc.y);
  doc.line(doc.w - doc.mR - 170, doc.y, doc.w - doc.mR, doc.y);
  doc.y -= 11;
  doc.text(doc.mL, doc.y, 'Prepared by', 8);
  doc.text(doc.w - doc.mR - 170, doc.y, 'Accepted by (client)', 8);
  doc.out('quotation-' + (q.no || 'draft').replace(/[^A-Za-z0-9_-]+/g, '-'));
}
export function quotePreview(id) {
  const html = quoteDoc(id);
  if (!html) return;
  const w = window.open('', '_blank');
  if (!w) {
    alert('Allow pop-ups to preview the quote.');
    return;
  }
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
}
export function quoteEmail(id) {
  const q = coll('quotes').find((r) => r.id === id);
  if (!q) {
    alert('Save the quotation first.');
    return;
  }
  const cust = coll('customers').find((c) => c.name === q.customer) || {};
  const lines = q.lines && q.lines.length ? q.lines : [];
  let sub = 0;
  lines.forEach((l) => {
    sub += (+l.qty || 0) * (+l.price || 0) * (1 - (+l.disc || 0) / 100);
  });
  const grand = sub * (1 + (+q.vat || 0) / 100);
  const body =
    'Dear ' +
    (cust.contact || q.customer || 'Sir/Madam') +
    ',%0D%0A%0D%0APlease find below our quotation ' +
    encodeURIComponent(q.no || '') +
    ' — ' +
    encodeURIComponent(q.subject || '') +
    '.%0D%0A%0D%0A' +
    lines
      .map((l, i) =>
        encodeURIComponent(
          i +
            1 +
            '. ' +
            (l.desc || '') +
            ' — ' +
            (l.qty || '') +
            ' ' +
            (l.unit || '') +
            ' x ' +
            (l.price || '') +
            (l.disc ? ' (-' + l.disc + '%)' : ''),
        ),
      )
      .join('%0D%0A') +
    '%0D%0A%0D%0AGrand total: ' +
    encodeURIComponent(fmt(grand) + ' ' + (q.cur || '')) +
    '%0D%0AValidity: ' +
    encodeURIComponent(q.validity || '') +
    '%0D%0APayment terms: ' +
    encodeURIComponent(q.terms || '') +
    '%0D%0ADelivery: ' +
    encodeURIComponent(q.delivery || '') +
    '%0D%0A%0D%0AA formal PDF copy is attached. Kindly confirm acceptance by return.%0D%0A%0D%0ABest regards,%0D%0APremier Tubular Services';
  const st = coll('quotes');
  const rec2 = st.find((r) => r.id === id);
  if (rec2 && rec2.status === 'Draft') {
    rec2.status = 'Sent';
    collSet('quotes', st);
  }
  quotePreview(id);
  location.href =
    'mailto:' +
    (cust.email || '') +
    '?subject=' +
    encodeURIComponent('Quotation ' + (q.no || '') + ' — ' + (q.subject || '')) +
    '&body=' +
    body;
  setTimeout(() => render(), 600);
}
