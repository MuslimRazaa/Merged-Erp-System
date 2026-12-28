import { show } from '../../ui/show.jsx';
import { esc, fmt } from '../core/storage.jsx';
import { MODULES } from '../core/modules.jsx';
import { coll } from '../crm/services.jsx';
import { renderModule } from '../core/moduleScreen.jsx';
import { PdfDoc } from '../pdf/engine.js';

/* ============ Vendor Bill line grid ============================
   Read-only — just shows what's being billed, pulled straight off the
   selected PO's own line items (see vbPickPo()) so the bill's grid always
   matches the PO's grid instead of being retyped. Nothing here is edited
   by hand; it's there so the person approving the bill can see the same
   item breakdown the PO/GRN already showed. */
export let VBL = [];
export function vbGrid(rec) {
  if (!VBL.length)
    return (
      <div className="hint" style={{ margin: '10px 0 4px' }}>
        Select a PO above to load its items.
      </div>
    );
  return (
    <>
      <div style={{ margin: '14px 0 4px', fontWeight: '700', fontSize: '13px' }}>Items billed</div>
      <div className="tblwrap">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th style={{ width: '90px' }} className="num">
                Qty
              </th>
              <th style={{ width: '110px' }} className="num">
                Unit price
              </th>
              <th style={{ width: '120px' }} className="num">
                Line total
              </th>
            </tr>
          </thead>
          <tbody>
            {VBL.map((l, i) => (
              <tr key={i}>
                <td>{l.item || ''}</td>
                <td className="num">{fmt(l.qty || 0)}</td>
                <td className="num">{fmt(l.price || 0)}</td>
                <td className="num">{fmt((+l.qty || 0) * (+l.price || 0))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
export function vbRefresh() {
  renderModule._lk = true;
  const z = document.getElementById('vb-zone');
  if (z) show(z, vbGrid(null));
}
export function quoteDoc(id) {
  const q = coll('quotes').find((r) => r.id === id);
  if (!q) {
    alert('Save the quotation first.');
    return null;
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
  const rows = lines
    .map((l, i) => {
      const lt = (+l.qty || 0) * (+l.price || 0) * (1 - (+l.disc || 0) / 100);
      return (
        '<tr><td style="text-align:center">' +
        (i + 1) +
        '</td><td>' +
        esc(l.desc || '') +
        '</td><td style="text-align:right">' +
        esc(l.qty || '') +
        '</td><td>' +
        esc(l.unit || '') +
        '</td><td style="text-align:right">' +
        fmt(+l.price || 0) +
        '</td><td style="text-align:right">' +
        (l.disc ? esc(l.disc) + '%' : '') +
        '</td><td style="text-align:right">' +
        fmt(lt) +
        '</td></tr>'
      );
    })
    .join('');
  return (
    '<html><head><meta charset="utf-8"><title>Quotation ' +
    esc(q.no || '') +
    '</title><style>body{font-family:Arial,Helvetica,sans-serif;font-size:12.5px;color:#111;max-width:820px;margin:28px auto;padding:0 20px}h1{font-size:21px;letter-spacing:.5px;margin:0}table{border-collapse:collapse;width:100%;margin-top:14px}th,td{border:1px solid #999;padding:6px 8px;text-align:left;vertical-align:top}th{background:#EEF1F5}.meta{display:flex;justify-content:space-between;margin-top:18px;gap:20px}.meta div{font-size:12px;line-height:1.55}.tot td{font-weight:700;background:#F7F8FA}.foot{margin-top:26px;font-size:11px;color:#555;border-top:1px solid #CCC;padding-top:10px}.sig{display:flex;gap:60px;margin-top:44px}.sig div{border-top:1px solid #333;padding-top:5px;width:220px;font-size:11.5px}</style></head><body>' +
    '<div style="display:flex;justify-content:space-between;align-items:flex-start"><div><h1>QUOTATION</h1><div style="color:#666;margin-top:4px">Premier Tubular Services</div></div><div style="text-align:right;font-size:12px"><b>' +
    esc(q.no || '') +
    '</b><br>Date: ' +
    esc(q.date || '') +
    '<br>Valid until: ' +
    esc(q.validity || '') +
    '<br>Status: ' +
    esc(q.status || '') +
    '</div></div>' +
    '<div class="meta"><div><b>To:</b><br>' +
    esc(q.customer || '') +
    (cust.contact ? '<br>Attn: ' + esc(cust.contact) : '') +
    (cust.addr ? '<br>' + esc(cust.addr).replace(/\n/g, '<br>') : '') +
    (cust.email ? '<br>' + esc(cust.email) : '') +
    (cust.phone ? '<br>' + esc(cust.phone) : '') +
    '</div>' +
    '<div><b>Subject:</b> ' +
    esc(q.subject || '') +
    '<br><b>Currency:</b> ' +
    esc(q.cur || '') +
    '<br><b>Payment terms:</b> ' +
    esc(q.terms || '') +
    '<br><b>Delivery:</b> ' +
    esc(q.delivery || '') +
    '</div></div>' +
    '<table><thead><tr><th style="width:28px">#</th><th>Description</th><th style="width:55px">Qty</th><th style="width:50px">Unit</th><th style="width:90px">Unit price</th><th style="width:55px">Disc</th><th style="width:100px">Total</th></tr></thead><tbody>' +
    (rows || '<tr><td colspan="7" style="text-align:center;color:#888">No line items</td></tr>') +
    '<tr class="tot"><td colspan="6" style="text-align:right">Subtotal</td><td style="text-align:right">' +
    fmt(sub) +
    '</td></tr>' +
    (vat
      ? '<tr class="tot"><td colspan="6" style="text-align:right">VAT ' +
        vat +
        '%</td><td style="text-align:right">' +
        fmt(vamt) +
        '</td></tr>'
      : '') +
    '<tr class="tot"><td colspan="6" style="text-align:right">GRAND TOTAL (' +
    esc(q.cur || '') +
    ')</td><td style="text-align:right">' +
    fmt(grand) +
    '</td></tr></tbody></table>' +
    (q.scope ? '<div style="margin-top:14px"><b>Scope / notes:</b><br>' + esc(q.scope).replace(/\n/g, '<br>') + '</div>' : '') +
    '<div class="sig"><div>Prepared by</div><div>Accepted by (client)</div></div>' +
    '<div class="foot">This quotation is valid until ' +
    esc(q.validity || 'the date stated above') +
    '. Prices exclude any duties or charges not stated. Generated by Premier ERP on ' +
    new Date().toLocaleString() +
    '.</div></body></html>'
  );
}
export const DOCPDF = {
  purchaseorders: { title: 'PURCHASE ORDER', custom: 'poPdf' },
  invoices: {
    title: 'TAX INVOICE',
    party: ['customer', 'Bill to'],
    amount: (r) => (+r.amount || 0) + (+r.tax || 0),
    extra: (r) => [
      ['Amount (excl. tax)', fmt(+r.amount || 0)],
      ['Tax', fmt(+r.tax || 0)],
    ],
    sig: ['Prepared by', 'Received by'],
  },
  receipts: {
    title: 'RECEIPT VOUCHER',
    party: ['customer', 'Received from'],
    amount: (r) => +r.amount || 0,
    sig: ['Received by', 'Approved by'],
  },
  payments: {
    title: 'PAYMENT VOUCHER',
    party: ['vendor', 'Paid to'],
    amount: (r) => +r.amount || 0,
    sig: ['Prepared by', 'Approved by'],
  },
  vendorbills: {
    title: 'VENDOR BILL',
    party: ['vendor', 'Vendor'],
    amount: (r) => (+r.amount || 0) + (+r.tax || 0),
    extra: (r) => [
      ['Amount (excl. tax)', fmt(+r.amount || 0)],
      ['Tax', fmt(+r.tax || 0)],
    ],
    sig: ['Checked by', 'Approved by'],
  },
  grns: { title: 'GOODS RECEIPT NOTE', party: ['vendor', 'Vendor'], amount: null, sig: ['Received by', 'Inspected by'] },
  workorders: { title: 'WORK ORDER', custom: 'woPdf' },
  contracts: {
    title: 'CONTRACT RATE SHEET',
    party: ['client', 'Client'],
    amount: null,
    sig: ['For Premier Tubular Services', 'For the Client'],
    table: (r) =>
      r.pricelist && r.pricelist.length
        ? {
            head: ['#', 'Code', 'Description', 'Unit', 'Rate ' + (r.cur || ''), 'Discount / terms'],
            rows: r.pricelist.map((l, i) => [
              String(i + 1),
              l.code || '',
              l.desc || '',
              l.unit || '',
              l.rate ? fmt(+l.rate) : '',
              l.disc || '',
            ]),
          }
        : null,
  },
};
export function amountWords(n) {
  n = Math.round((+n || 0) * 100) / 100;
  const ones = [
    '',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
    'eleven',
    'twelve',
    'thirteen',
    'fourteen',
    'fifteen',
    'sixteen',
    'seventeen',
    'eighteen',
    'nineteen',
  ];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  function grp(x) {
    let s = '';
    if (x >= 100) {
      s += ones[Math.floor(x / 100)] + ' hundred ';
      x %= 100;
    }
    if (x >= 20) {
      s += tens[Math.floor(x / 10)] + (x % 10 ? '-' + ones[x % 10] : '') + ' ';
    } else if (x > 0) s += ones[x] + ' ';
    return s;
  }
  let i = Math.floor(n),
    f = Math.round((n - i) * 100),
    out = '',
    u = [
      ['billion', 1e9],
      ['million', 1e6],
      ['thousand', 1e3],
    ];
  if (i === 0) out = 'zero ';
  u.forEach(([nm, v]) => {
    if (i >= v) {
      out += grp(Math.floor(i / v)) + nm + ' ';
      i %= v;
    }
  });
  out += grp(i);
  out = out.trim();
  out = out.charAt(0).toUpperCase() + out.slice(1);
  return out + (f ? ' and ' + f + '/100' : '') + ' only';
}
export function docPdf(k, id) {
  const cfg = DOCPDF[k];
  if (!cfg) {
    alert('No PDF layout for this module.');
    return;
  }
  // Modules whose printed sheet is a fixed company form (not the generic
  // key/value layout below) name their own builder — see woPdf().
  if (cfg.custom && typeof window[cfg.custom] === 'function') {
    window[cfg.custom](id);
    return;
  }
  const m = MODULES[k],
    r = coll(k).find((x) => x.id === id);
  if (!r) {
    alert('Save the record first.');
    return;
  }
  const party = coll('customers').find((c) => c.name === r[cfg.party[0]]) || {};
  const doc = new PdfDoc();
  doc.header(cfg.title + ' ' + (r.no || ''), m.name);
  const kv = [
    [cfg.party[1], r[cfg.party[0]] || ''],
    ['Date', r.date || ''],
  ];
  if (party.contact) kv.push(['Contact', party.contact]);
  if (party.trn) kv.push(['Tax reg. no.', party.trn]);
  if (party.addr) kv.push(['Address', String(party.addr).replace(/\n/g, ', ').slice(0, 70)]);
  m.fields.forEach((f) => {
    if ([cfg.party[0], 'no', 'date', 'amount', 'tax'].includes(f.k)) return;
    const v = r[f.k];
    if (v == null || v === '') return;
    kv.push([f.l, f.t === 'number' ? fmt(+v) : String(v).replace(/\n/g, ' ').slice(0, 70)]);
  });
  doc.kv(kv);
  if (cfg.table) {
    const t = cfg.table(r);
    if (t) {
      doc.y -= 6;
      doc.table(t.head, t.rows);
      doc.y -= 6;
    }
  }
  if (cfg.extra)
    cfg.extra(r).forEach((x) => {
      doc.need(13);
      doc.text(doc.w - doc.mR - 220, doc.y, x[0] + ': ' + x[1] + ' ' + (r.cur || ''), 9);
      doc.y -= 13;
    });
  if (cfg.amount) {
    const amt = cfg.amount(r);
    doc.need(40);
    doc.rect(doc.mL, doc.y - 22, doc.w - doc.mL - doc.mR, 30, '0.95 0.96 0.98');
    doc.text(doc.mL + 8, doc.y - 4, 'TOTAL: ' + fmt(amt) + ' ' + (r.cur || ''), 12, true);
    doc.y -= 18;
    doc.text(
      doc.mL + 8,
      doc.y - 2,
      'In words: ' + amountWords(amt) + (r.cur ? ' (' + r.cur + ')' : ''),
      8,
      false,
      '0.35 0.38 0.45',
    );
    doc.y -= 26;
  }
  doc.need(50);
  doc.y -= 22;
  doc.line(doc.mL, doc.y, doc.mL + 170, doc.y);
  doc.line(doc.w - doc.mR - 170, doc.y, doc.w - doc.mR, doc.y);
  doc.y -= 11;
  doc.text(doc.mL, doc.y, cfg.sig[0], 8);
  doc.text(doc.w - doc.mR - 170, doc.y, cfg.sig[1], 8);
  doc.out(cfg.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + String(r.no || id).replace(/[^A-Za-z0-9_-]+/g, '-'));
}

/* Other files change these through here: an import is read-only. */
export function set_VBL(v) {
  return (VBL = v);
}
