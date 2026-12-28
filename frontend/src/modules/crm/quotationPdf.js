import { toast } from '../core/storage.jsx';
import { api } from '../core/auth.js';
import { CRM_CFG, crmMoney } from './quotations.jsx';
import { crmQtFileName } from './quotationRevisions.jsx';
import { CRM_CURRENCIES } from './services.jsx';
import { amountWords } from '../procurement/vendorBill.jsx';
import { PdfDoc } from '../pdf/engine.js';
import { buildXlsxBlob, dlXlsx } from '../core/export.js';

/* ================= Quotation PDF ================= */
// PdfDoc only embeds JPEG (DCTDecode), so the logo PNG is flattened onto
// white via a canvas once and cached as a JPEG data URL.
export let CRM_LOGO_JPEG = null;
export function crmLoadLogoJpeg() {
  return new Promise((resolve) => {
    if (CRM_LOGO_JPEG !== null) return resolve(CRM_LOGO_JPEG);
    const img = new Image();
    img.onload = () => {
      try {
        const cv = document.createElement('canvas');
        cv.width = img.naturalWidth;
        cv.height = img.naturalHeight;
        const g = cv.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, cv.width, cv.height);
        g.drawImage(img, 0, 0);
        CRM_LOGO_JPEG = cv.toDataURL('image/jpeg', 0.92);
      } catch (e) {
        CRM_LOGO_JPEG = '';
      }
      resolve(CRM_LOGO_JPEG);
    };
    img.onerror = () => {
      CRM_LOGO_JPEG = '';
      resolve('');
    };
    img.src = '/ptis-logo.png';
  });
}
// The one sentence the Payment Terms dropdown controls, inside General
// Terms and Conditions. "Term N Days" plugs N into the default wording;
// the other options read as their own short clause.
export function crmPaymentTermsLine(term) {
  const m = /^Term\s+(\d+)\s+Days$/i.exec(String(term || '').trim());
  if (m)
    return (
      'All payments to PTIS shall be made by direct transfer within ' +
      m[1] +
      ' days from the day of the submission of all invoices.'
    );
  const map = {
    'BALANCE AFTER DELIVERY AND INSPECTION':
      'All payments to PTIS shall be made by direct transfer, with the balance due after delivery and inspection.',
    'BALANCE PAYMENT AFTER DELIVERY':
      'All payments to PTIS shall be made by direct transfer, with the balance payment due after delivery.',
    'DELIVERY AGAINST PAYMENT': 'Delivery shall be made against payment to PTIS by direct transfer.',
    'Advance Payment': 'All payments to PTIS shall be made by direct transfer in advance, prior to commencement of service.',
    'SERVICE AGAINST PAYMENT': 'Service shall be rendered against payment to PTIS by direct transfer.',
  };
  return map[String(term || '').trim()] || '';
}
// Swaps the old "All payments to PTIS shall be made by direct transfer
// within N days from the day of the submission of all invoices." sentence
// inside the terms HTML for the chosen term's line — used only when
// building this one quotation's PDF, never saved back into the template.
export function crmApplyPaymentTermsToHtml(html, term) {
  const line = crmPaymentTermsLine(term);
  if (!line) return html || '';
  const re = /All payments to PTIS shall be made by direct transfer[^.<]*\./i;
  return re.test(html || '') ? html.replace(re, line) : html || '';
}
/* ---- Quotation PDF: "Commercial Proposal" layout ----
   Page 1 cover (dark side panel), page 2 Table of Contents, then
   Section 1 Cover Letter, Section 2 Price Schedule, Section 3 General
   Terms and Conditions (one sub-section per bold heading in the Terms
   Template: 3.1, 3.2 ...). Every page after the cover carries the logo /
   quotation no. header and the Ref / Page x of y / Confidential footer,
   drawn last once the page count is known; the TOC is filled in last too,
   so its page numbers follow wherever the table or terms actually broke.
   Coordinates are PDF points, y measured up from the bottom (doc.h-top
   converts a "distance from the top" figure). */
export const QP = {
  L: 57,
  R: 538,
  TOP: 105,
  BOT: 80,
  dark: '0.29 0.30 0.32',
  red: '0.84 0.10 0.12',
  ink: '0.17 0.18 0.21',
  grey: '0.40 0.42 0.45',
  faint: '0.55 0.57 0.60',
  rule: '0.86 0.87 0.89',
  band: '0.955 0.96 0.965',
  white: '1 1 1',
  panelLine: '0.42 0.43 0.45',
};
export const QP_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
// Same word-wrap as crmPdfWrap, but measured with the real Helvetica glyph
// widths (doc.twx), so a bold capitalised header can't overflow its column.
export function crmPdfWrapX(doc, str, maxW, size, bold) {
  const out = [],
    fits = (s) => doc.twx(s, size, bold) <= maxW;
  // a single word wider than the column (e.g. "Handling/Hoisting") is broken
  // after a / or -, or failing that between letters, so it never spills over
  const breakWord = (w) => {
    const res = [];
    let cur = '';
    (w.match(/[^\/\-]+[\/\-]?|[\/\-]/g) || [w]).forEach((p) => {
      if (fits(cur + p)) {
        cur += p;
        return;
      }
      if (cur) res.push(cur);
      cur = '';
      if (fits(p)) {
        cur = p;
        return;
      }
      for (const ch of p) {
        if (cur && !fits(cur + ch)) {
          res.push(cur);
          cur = ch;
        } else cur += ch;
      }
    });
    if (cur) res.push(cur);
    return res;
  };
  String(str == null ? '' : str)
    .split('\n')
    .forEach((raw) => {
      if (raw === '') {
        out.push('');
        return;
      }
      const words = raw.split(/\s+/);
      let line = '';
      words.forEach((w) => {
        if (w && !fits(w)) {
          if (line) out.push(line);
          const ch = breakWord(w);
          line = ch.pop() || '';
          out.push(...ch);
          return;
        }
        const test = line ? line + ' ' + w : w;
        if (doc.twx(test, size, bold) > maxW && line) {
          out.push(line);
          line = w;
        } else line = test;
      });
      if (line !== '') out.push(line);
    });
  return out;
}
export function qpFy(d) {
  const m = /^(\d{4})-(\d{2})/.exec(d || ''),
    now = new Date();
  const y = m ? +m[1] : now.getFullYear(),
    mo = m ? +m[2] : now.getMonth() + 1,
    s = mo >= 7 ? y : y - 1;
  return s + '-' + String(s + 1).slice(-2);
}
export function qpLongDate(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || '');
  return m ? +m[3] + ' ' + QP_MONTHS[+m[2] - 1] + ' ' + m[1] : d || '';
}
export function qpCurName(code) {
  const c = CRM_CURRENCIES.find((x) => x[0] === code);
  if (!c) return code || '';
  return /s$/i.test(c[1]) ? c[1] : c[1] + 's';
}
export function qpWords(n, cur) {
  const w = amountWords(n)
    .replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase())
    .replace(/ And (\d)/, ' and $1');
  return (cur ? qpCurName(cur) + ' ' : '') + w + '.';
}
export function qpPage(doc) {
  doc.newPage();
  doc.y = doc.h - QP.TOP;
}
export function qpEnsure(doc, h) {
  if (doc.y - h < QP.BOT) {
    qpPage(doc);
    return true;
  }
  return false;
}
// "SECTION 2" kicker + "2  Price Schedule" title at the top of a fresh page
export function qpSection(doc, kicker, title) {
  doc.text(QP.L, doc.h - 111, kicker, 7.5, true, QP.red);
  doc.text(QP.L, doc.h - 138, title, 22, true, QP.ink);
  doc.y = doc.h - 163;
}
// the pieces of text more than one page needs
export function qpTexts(q) {
  const svc = (q.serviceType || '').trim();
  const title =
    (q.subject || '').replace(/^\s*quotation\s+for\s+/i, '').trim() ||
    (svc ? svc + (/service/i.test(svc) ? '' : ' Service') : '');
  const place = [q.customerCity, q.customerCountry].filter(Boolean).join(', ');
  const a = String(q.customerAddress || '')
    .replace(/\s*\n\s*/g, ', ')
    .trim();
  const extra = [q.customerCity, q.customerCountry].filter((x) => x && !a.toLowerCase().includes(String(x).toLowerCase()));
  return {
    cust: q.customerName || '',
    svcLine: svc ? (/service/i.test(svc) ? svc : svc + ' Service') : '',
    title,
    place,
    addr: [a, ...extra].filter(Boolean).join(', '),
    no: q.quotationNo || '',
    noRev: (q.quotationNo || '') + (q.quotationNo ? '  ·  Rev ' + (+q.revision || 0) : ''),
    date: qpLongDate(q.quotationDate),
  };
}

/* ---- page 1: cover ---- */
export function qpCover(doc, q, t) {
  const H = doc.h;
  doc.rect(380, 0, doc.w - 380, H, QP.dark);
  [420.5, 440.4, 460.4, 519.6, 539.6].forEach((x) => doc.rule(x, 0, x, H - 320, 0.6, QP.panelLine));
  doc.rect(474.6, 0, 9, H - 320, QP.red);
  doc.rect(495.2, 0, 9, H - 320, QP.red);
  if (CRM_LOGO_JPEG) doc.imageAt(CRM_LOGO_JPEG, QP.L - 4, H - 66 - 107, 161, 107);
  doc.rect(QP.L, H - 282, 40, 4.5, QP.red);
  doc.text(QP.L, H - 311, 'COMMERCIAL PROPOSAL  |  FY ' + qpFy(q.quotationDate), 8.5, true, QP.grey);
  doc.text(QP.L, H - 370, 'Quotation', 38, true, QP.ink);
  let top = 401;
  if (t.svcLine) {
    doc.text(QP.L, H - top, t.svcLine, 15, false, QP.grey);
    top += 41;
  } else top += 9;
  crmPdfWrapX(doc, t.title, 300, 11.5, true)
    .slice(0, 3)
    .forEach((l) => {
      doc.text(QP.L, H - top, l, 11.5, true, QP.ink);
      top += 15;
    });
  doc.rule(QP.L, H - 547, 346, H - 547, 0.6, QP.rule);
  top = 569;
  const block = (label, main, sub) => {
    doc.text(QP.L, H - top, label, 6.5, true, QP.faint);
    top += 15;
    crmPdfWrapX(doc, main, 300, 10.5, true).forEach((l) => {
      doc.text(QP.L, H - top, l, 10.5, true, QP.ink);
      top += 13.5;
    });
    if (sub)
      crmPdfWrapX(doc, sub, 300, 8.5).forEach((l) => {
        doc.text(QP.L, H - top, l, 8.5, false, QP.grey);
        top += 11;
      });
    top += 17;
  };
  block('PREPARED FOR', t.cust, [t.place, q.attentionName ? 'Attn: ' + q.attentionName : ''].filter(Boolean).join('  |  '));
  block('PREPARED BY', 'Premier Tubular Inspection Service (Pvt.) Ltd.');
  block('REFERENCE', t.noRev, q.clientReferenceNo ? 'Client Ref: ' + q.clientReferenceNo : '');
}

/* ---- page 2: table of contents (drawn last, onto the reserved page) ---- */
export function qpToc(doc, entries) {
  doc.cur = doc.pages[1];
  doc.text(QP.L, doc.h - 111, 'CONTENTS', 7.5, true, QP.red);
  doc.text(QP.L, doc.h - 138, 'Table of Contents', 22, true, QP.ink);
  let top = 175,
    prev = null;
  entries.forEach((e) => {
    if (prev) top += e.lvl === 1 ? 34 : 28;
    const y = doc.h - top,
      x = e.lvl === 1 ? QP.L : QP.L + 22,
      size = e.lvl === 1 ? 10.5 : 9.5,
      bold = e.lvl === 1,
      col = e.lvl === 1 ? '0.25 0.26 0.29' : QP.grey;
    const num = String(e.page),
      nw = doc.twx(num, size, bold);
    const label = doc.fit(e.label, QP.R - x - nw - 30, size, bold);
    doc.text(x, y, label, size, bold, col);
    doc.textR(QP.R, y, num, size, bold, col);
    const lx1 = x + doc.twx(label, size, bold) + 8,
      lx2 = QP.R - nw - 8;
    if (lx2 > lx1) doc.rule(lx1, y + 3.2, lx2, y + 3.2, 0.5, QP.rule);
    prev = e;
  });
}

/* ---- section 1: cover letter ---- */
export function qpCoverLetter(doc, q, t) {
  qpPage(doc);
  qpSection(doc, 'SECTION 1', '1  Cover Letter');
  const H = doc.h,
    VX = 136,
    VW = QP.R - VX;
  let y = H - 152;
  doc.rule(QP.L, y, QP.R, y, 0.6, QP.rule);
  const row = (label, parts) => {
    let by = y - 16;
    doc.text(QP.L, by, label, 6.5, true, QP.faint);
    parts
      .filter((p) => p.s)
      .forEach((p) =>
        crmPdfWrapX(doc, p.s, VW, p.size, p.bold).forEach((w) => {
          doc.text(VX, by, w, p.size, p.bold, QP.ink);
          by -= 13;
        }),
      );
    y = by + 1;
    doc.rule(QP.L, y, QP.R, y, 0.6, QP.rule);
  };
  // The Quotation's own serial (e.g. "2026-27/005"), not the RFQ's — the
  // two run on separate counters and can land on different numbers.
  const suffix = t.no.replace(/^QTN-/, '');
  row('TO', [
    { s: t.cust.toUpperCase(), size: 8.5, bold: true },
    { s: t.addr, size: 8.5, bold: false },
  ]);
  row('ATTENTION', [{ s: q.attentionName || '—', size: 9, bold: true }]);
  row('SUBJECT', [{ s: ((q.subject || '') + (suffix ? ' (' + suffix + ')' : '')).trim(), size: 9, bold: true }]);
  if (q.clientReferenceNo) row('CLIENT REF', [{ s: q.clientReferenceNo, size: 9, bold: true }]);
  doc.y = y - 26;
  [
    'We wish to thank you for the kind courtesy extended to us by inviting us to quote for your esteemed organization.',
    'We are pleased to submit our prices for the subject stated above.',
    'We hope you will find our prices very competitive. If you require any further information or clarification, please do not hesitate to contact us.',
    'In the meantime, we look to be of service to you and remain.',
  ].forEach((p) => {
    crmPdfWrapX(doc, p, QP.R - QP.L, 10).forEach((l) => {
      doc.text(QP.L, doc.y, l, 10, false, QP.ink);
      doc.y -= 15.5;
    });
    doc.y -= 7.5;
  });
  doc.y -= 8;
  doc.text(QP.L, doc.y, 'With best regards,', 10, false, QP.ink);
  doc.y -= 59;
  doc.text(QP.L, doc.y, 'Zamir Ahmed Khan', 12, true, QP.ink);
  doc.y -= 13;
  doc.text(QP.L, doc.y, 'Chief Operating Officer', 9, false, QP.ink);
  doc.y -= 12.5;
  doc.text(QP.L, doc.y, 'Premier Tubular Inspection Service (Pvt.) Ltd.', 9, false, QP.ink);
}

/* ---- section 2: price schedule ---- */
// cols: [{label,w,align:'right'|undefined,bold,fit}]; rows: arrays of strings.
// Dark header band with a red rule under it, light-banded rows; a header is
// redrawn at the top of every page the table runs onto. `fit` cells (money)
// shrink their font rather than wrap, since a number can't break.
export function qpTable(doc, cols, rows) {
  const CW = cols.reduce((a, c) => a + c.w, 0),
    HS = 8,
    BS = 8.5,
    LH = 11,
    PAD = 5;
  const head = cols.map((c) => crmPdfWrapX(doc, c.label, c.w - 2 * PAD, HS, true));
  const hLines = Math.max(1, ...head.map((h) => h.length)),
    headH = Math.max(30, hLines * 10 + 18);
  const drawHead = () => {
    const top = doc.y;
    doc.rect(QP.L, top - headH, CW, headH, QP.dark);
    let cx = QP.L;
    cols.forEach((c, i) => {
      const off = (headH - head[i].length * 10) / 2;
      head[i].forEach((ln, li) => {
        const by = top - off - 7.5 - li * 10;
        if (c.align === 'right') doc.textR(cx + c.w - PAD, by, ln, HS, true, QP.white);
        else doc.text(cx + PAD, by, ln, HS, true, QP.white);
      });
      cx += c.w;
    });
    doc.rect(QP.L, top - headH - 2, CW, 2, QP.red);
    doc.y = top - headH - 2;
  };
  qpEnsure(doc, headH + 44);
  drawHead();
  rows.forEach((r, ri) => {
    const cells = cols.map((c, i) => {
      const s = r[i] == null ? '' : String(r[i]);
      if (c.fit) {
        let sz = BS;
        while (sz > 6.5 && doc.twx(s, sz, c.bold) > c.w - 2 * PAD) sz -= 0.25;
        return { lines: [s], size: sz };
      }
      return { lines: crmPdfWrapX(doc, s, c.w - 2 * PAD, BS, c.bold), size: BS };
    });
    const n = Math.max(1, ...cells.map((x) => x.lines.length)),
      rowH = n * LH + 18;
    if (doc.y - rowH < QP.BOT) {
      qpPage(doc);
      drawHead();
    }
    const top = doc.y;
    if (ri % 2 === 0) doc.rect(QP.L, top - rowH, CW, rowH, QP.band);
    let cx = QP.L;
    cols.forEach((c, i) => {
      const cell = cells[i],
        off = (rowH - cell.lines.length * LH) / 2;
      cell.lines.forEach((ln, li) => {
        const by = top - off - 8.2 - li * LH;
        if (c.align === 'right') doc.textR(cx + c.w - PAD, by, ln, cell.size, c.bold, QP.ink);
        else doc.text(cx + PAD, by, ln, cell.size, c.bold, QP.ink);
      });
      cx += c.w;
    });
    doc.rule(QP.L, top - rowH, QP.L + CW, top - rowH, 0.5, QP.rule);
    doc.y = top - rowH;
  });
}
export function qpPriceSchedule(doc, q) {
  qpPage(doc);
  qpSection(doc, 'SECTION 2', '2  Price Schedule');
  const H = doc.h,
    money = (n) => (n == null ? '' : crmMoney(n)),
    cur = q.currency || '';
  doc.text(
    QP.L,
    H - 155,
    'Quotation ' + (q.quotationNo || '') + '  |  All amounts in ' + qpCurName(cur) + (cur ? ' (' + cur + ')' : ''),
    9,
    false,
    QP.grey,
  );
  doc.y = H - 171;
  const cols = [
    { label: '#', w: 26 },
    { label: 'Description', w: 82, bold: true },
    { label: 'Equipment Type', w: 64 },
    { label: 'Category', w: 56 },
    { label: 'Size', w: 40 },
    { label: 'Unit', w: 30 },
    { label: 'Scope', w: 36 },
    { label: 'Qty', w: 24, align: 'right' },
    { label: 'Rate', w: 58, align: 'right', fit: true },
  ];
  cols.push({ label: 'Total', w: QP.R - QP.L - cols.reduce((a, c) => a + c.w, 0), align: 'right', fit: true, bold: true });
  const items = q.items || [];
  const rows = items.length
    ? items.map((it, i) => [
        String(i + 1),
        it.itemDescription || '',
        it.equipmentName || '',
        it.standardName || '',
        it.size || '',
        it.unit || '',
        it.scope || 'Scope',
        it.qty != null ? String(it.qty) : '',
        money(it.rate),
        money(it.total),
      ])
    : [['', 'No line items.', '', '', '', '', '', '', '', '']];
  qpTable(doc, cols, rows);

  // amount in words + note (left), totals (right)
  if (doc.y - 26 - 100 < QP.BOT) qpPage(doc);
  else doc.y -= 26;
  const top = doc.y,
    LW = 230;
  let ly = top;
  doc.text(QP.L, ly, 'Amount in words', 8.5, true, QP.ink);
  ly -= 13;
  crmPdfWrapX(doc, qpWords(q.grandTotal, cur), LW, 8.5).forEach((l) => {
    doc.text(QP.L, ly, l, 8.5, false, QP.grey);
    ly -= 13;
  });
  ly -= 14;
  doc.text(QP.L, ly, 'Please note', 8.5, true, QP.ink);
  ly -= 13;
  crmPdfWrapX(
    doc,
    'Prices are exclusive of General Sales Tax (GST), which is added on top of the invoice amount. See Section 3 for the full terms.',
    LW,
    8.5,
  ).forEach((l) => {
    doc.text(QP.L, ly, l, 8.5, false, QP.grey);
    ly -= 13;
  });
  const X0 = 306,
    TX = 316,
    VX = 530,
    b = top - 7;
  doc.text(TX, b, 'Total Cost', 8.5, false, QP.ink);
  doc.textR(VX, b, money(q.totalCost), 8.5, false, QP.ink);
  doc.rule(X0, b - 13, QP.R, b - 13, 0.5, QP.rule);
  doc.text(TX, b - 26, (q.taxKey || 'SRB') + ' ' + q.srbPercent + '%', 8.5, false, QP.ink);
  doc.textR(VX, b - 26, money(q.srbAmount), 8.5, false, QP.ink);
  doc.rect(X0, b - 66, QP.R - X0, 26, QP.red);
  doc.text(TX, b - 56, 'GRAND TOTAL' + (cur ? ' (' + cur + ')' : ''), 8.5, true, QP.white);
  let gs = 12;
  const gv = money(q.grandTotal);
  while (gs > 8 && doc.twx(gv, gs, true) > VX - TX - 110) gs -= 0.5;
  doc.textR(VX, b - 57, gv, gs, true, QP.white);
  doc.y = Math.min(ly, b - 66) - 20;
}

/* ---- section 3: general terms and conditions ---- */
// Template HTML -> blocks. A heading tag, or a block that is entirely bold,
// is a sub-heading; everything else is one bullet paragraph.
export function qpTermBlocks(html) {
  const root = document.createElement('div');
  root.innerHTML = (html || '').replace(/<br\s*\/?>/gi, '</p><p>');
  const leaves = [...root.querySelectorAll('p,div,li,h1,h2,h3,h4,h5,h6')].filter(
    (el) => !el.querySelector('p,div,li,h1,h2,h3,h4,h5,h6'),
  );
  if (!leaves.length)
    return (root.textContent || '').split(/\n+/).map((s) => ({ txt: s.replace(/\s+/g, ' ').trim(), heading: false }));
  return leaves.map((el) => {
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    const isH = /^h[1-6]$/i.test(el.tagName);
    const onlyBold =
      el.children.length === 1 &&
      /^(b|strong)$/i.test(el.children[0].tagName) &&
      (el.children[0].textContent || '').replace(/\s+/g, ' ').trim() === txt;
    return { txt, heading: isH || onlyBold };
  });
}
// returns the TOC entries for the 3.x sub-sections
export function qpTerms(doc, html) {
  qpPage(doc);
  qpSection(doc, 'SECTION 3', '3  General Terms and Conditions');
  const subs = [],
    BX = 74,
    BW = QP.R - BX;
  let n = 0,
    first = true;
  qpTermBlocks(html).forEach((b) => {
    if (!b.txt) return;
    if (b.heading) {
      // the old single-block template's own title repeats the section's
      if (/^general terms (and|&) conditions[:.]?$/i.test(b.txt)) return;
      const title = b.txt.replace(/^\s*\d+(\.\d+)*[.)]?\s+/, '');
      n++;
      if (!first) doc.y -= 15.5;
      qpEnsure(doc, 52);
      const label = '3.' + n + '  ' + title;
      crmPdfWrapX(doc, label, QP.R - QP.L, 13, true).forEach((l, i) => {
        if (i) doc.y -= 16;
        doc.text(QP.L, doc.y, l, 13, true, QP.ink);
      });
      subs.push({ lvl: 2, label, page: doc.pages.length });
      doc.y -= 20;
      first = false;
      return;
    }
    crmPdfWrapX(doc, b.txt, BW, 9.5).forEach((l, i) => {
      qpEnsure(doc, 14);
      if (i === 0) doc.rect(QP.L + 0.5, doc.y + 2.3, 3.4, 3.4, QP.red);
      doc.text(BX, doc.y, l, 9.5, false, QP.ink);
      doc.y -= 14.2;
    });
    doc.y -= 4.5;
    first = false;
  });
  return subs;
}

/* ---- header / footer on every page but the cover ---- */
export function qpChrome(doc, t) {
  const n = doc.pages.length,
    sub = [t.title, t.date].filter(Boolean).join('  |  ');
  const conf = 'Confidential. Prepared exclusively for ' + t.cust.toUpperCase() + (/\.$/.test(t.cust) ? '' : '.');
  doc.pages.forEach((p, i) => {
    if (i === 0) return;
    doc.cur = p;
    if (CRM_LOGO_JPEG) doc.imageAt(CRM_LOGO_JPEG, QP.L - 3, doc.h - 30 - 47, 70, 47);
    doc.textR(QP.R, doc.h - 41, 'Quotation No. ' + t.noRev, 9, true, QP.ink);
    if (sub) doc.textR(QP.R, doc.h - 52, doc.fit(sub, 300, 7.5), 7.5, false, QP.grey);
    doc.rule(QP.L, 52, QP.R, 52, 0.5, QP.rule);
    doc.text(QP.L, 42, 'Premier Tubular Inspection Service (Pvt.) Ltd.  |  Ref: ' + t.noRev, 7, false, QP.grey);
    doc.textR(QP.R, 42, 'Page ' + (i + 1) + ' of ' + n, 7, false, QP.grey);
    doc.text(QP.L, 32, doc.fit(conf, QP.R - QP.L, 6.5), 6.5, 'i', QP.grey);
  });
}

export function crmBuildQuotationPdf(q, termsHtml) {
  const doc = new PdfDoc();
  doc.noFooter = true;
  const t = qpTexts(q);
  qpCover(doc, q, t);
  doc.newPage(); // page 2: Table of Contents, filled in below
  const toc = [];
  qpCoverLetter(doc, q, t);
  toc.push({ lvl: 1, label: '1  Cover Letter', page: doc.pages.length });
  const psPage = doc.pages.length + 1;
  qpPriceSchedule(doc, q);
  toc.push({ lvl: 1, label: '2  Price Schedule', page: psPage });
  const tcPage = doc.pages.length + 1;
  const subs = qpTerms(doc, termsHtml);
  toc.push({ lvl: 1, label: '3  General Terms and Conditions', page: tcPage }, ...subs);
  qpToc(doc, toc);
  qpChrome(doc, t);
  return doc;
}
export async function crmDownloadQuotationPdf(id) {
  try {
    await crmLoadLogoJpeg();
    const q = await api('/api/crm/quotations/' + id);
    const termsHtml = crmApplyPaymentTermsToHtml(q.termsHtml || (CRM_CFG && CRM_CFG.quotationTermsHtml) || '', q.paymentTerms);
    const doc = crmBuildQuotationPdf(q, termsHtml);
    doc.out(crmQtFileName(q));
  } catch (e) {
    toast(e.message, 'err');
  }
}
/* ---- Quotation -> Excel (.xlsx) ---- */
export function crmQuotationXlsx(q) {
  const grid = [
    ['Quotation No.', q.quotationNo || ''],
    ['Revision', q.revision],
    ['Date', q.quotationDate || ''],
    ['Customer', q.customerName || ''],
    ['RFQ No.', q.rfqNo || ''],
    ['Service Type', q.serviceType || ''],
    ['Client Reference No.', q.clientReferenceNo || ''],
    ['Attention', q.attentionName || ''],
    ['Payment Terms', q.paymentTerms || ''],
    ['Subject', q.subject || ''],
    ['Currency', q.currency || ''],
    ['Status', q.status || ''],
    [],
    [
      'Sr#',
      'Equipment Type',
      'Category',
      'Inspection Description',
      'Size',
      'Unit',
      'Spec / Remarks',
      'Scope',
      'Qty',
      'Rate',
      'Total',
    ],
  ];
  q.items.forEach((it, i) =>
    grid.push([
      i + 1,
      it.equipmentName || '',
      it.standardName || '',
      it.itemDescription || '',
      it.size || '',
      it.unit || '',
      it.spec || '',
      it.scope || '',
      it.qty != null ? it.qty : '',
      it.rate != null ? it.rate : '',
      it.total != null ? it.total : '',
    ]),
  );
  grid.push([]);
  grid.push(['', '', '', '', '', '', '', '', '', 'Total Cost', q.totalCost]);
  grid.push(['', '', '', '', '', '', '', '', '', (q.taxKey || 'SRB') + ' ' + q.srbPercent + '%', q.srbAmount]);
  grid.push(['', '', '', '', '', '', '', '', '', 'GRAND TOTAL', q.grandTotal]);
  return grid.map((r) => r.map((c) => (c == null ? '' : String(c))));
}
export async function crmDownloadQuotationXlsx(id) {
  try {
    const q = await api('/api/crm/quotations/' + id);
    dlXlsx(buildXlsxBlob(crmQuotationXlsx(q)), crmQtFileName(q) + '.xlsx');
  } catch (e) {
    toast(e.message, 'err');
  }
}
