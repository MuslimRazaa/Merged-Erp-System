import { show } from '../../ui/show.jsx';
import { esc, fmt, toast } from '../core/storage.jsx';
import { nextVendorBillNo } from '../core/fields.jsx';
import { SESSION, editId, modKey, set_editId } from '../core/auth.js';
import { coll, grnReceivedQty } from '../crm/services.jsx';
import { SELX_CB, selxPick } from '../core/searchSelect.jsx';
import { renderModule } from '../core/moduleScreen.jsx';
import { smRefresh } from '../inventory/stockTransactionReport.jsx';
import { set_VBL, vbRefresh } from './vendorBill.jsx';
import { PTIS_LOGO_JPEG, WO_CO, woDmy } from '../inspection/workOrderPdf.js';
import { PdfDoc } from '../pdf/engine.js';
import { render } from '../core/router.jsx';

/* ============ GRN (Goods Receipt) line grid ============================
   Picking a PO (above, in the main form) pulls its line items straight
   in here — same item list the PO itself has, read-only Item + PO Qty,
   plus Receive Qty / Rejected Qty for what's actually happening at THIS
   receipt (a PO can be received over several GRNs, so these two are per-
   GRN amounts, not running totals). Total Received = Receive − Rejected.
   Vendor is auto-filled from the PO too — see grnPickPo(). Cumulative
   totals across every GRN against the PO, and the PO's own status
   (Partially received / Received), are worked out at save time — see
   grnSyncPoStatus(). */
export let GRL = [];
export function grnLineTotal(l) {
  return (+l.recvQty || 0) - (+l.rejQty || 0);
}
// What's actually owed to the vendor against this PO so far — priced off
// net ACCEPTED quantity (Receive Qty minus Rejected Qty, cumulative across
// every GRN raised against this PO, including whatever's still being typed
// into THIS one right now), so a rejected unit's price drops straight back
// out of what's payable instead of the full PO amount being owed regardless
// of what actually passed inspection. e.g. 10 ordered, 7 received-and-
// accepted, 3 rejected -> payable on 7, not 10.
export function grnPayable(rec) {
  // grnPoFor()'s record-first, DOM-as-fallback resolution matters here
  // specifically because renderModule() calls grnGrid(rec) once while
  // it's still assembling the page's innerHTML string — #f-po at that
  // moment is still whatever the PREVIOUS screen left behind (not yet
  // overwritten), so when a real `rec` is on hand — reopening an existing
  // GRN for edit — it, not that stale element, is the one telling the
  // truth.
  const po = grnPoFor(rec);
  if (!po || !po.polines || !po.polines.length) return null;
  const priorElsewhere = grnReceivedQty(po, editId);
  const received = po.polines.map((l, i) => {
    const draft = GRL[i] ? (+GRL[i].recvQty || 0) - (+GRL[i].rejQty || 0) : 0;
    return Math.max(0, priorElsewhere[i] + draft);
  });
  const sub = po.polines.reduce((s, l, i) => s + received[i] * (+l.price || 0), 0);
  const taxpct = +po.taxpct || 0,
    tax = (sub * taxpct) / 100;
  // Read live off what's actually in the grid right now (including
  // whatever's still being typed into THIS GRN), not off the PO's own
  // `status` field — that only updates once this GRN is saved and
  // grnSyncPoStatus's PUT lands, so before then it would still read
  // whatever the PO's status was BEFORE this GRN, which is misleading
  // while the numbers on screen already say otherwise.
  const allDone = po.polines.every((l, i) => received[i] >= (+l.qty || 0));
  const anyProgress = received.some((n) => n > 0);
  const payStatus = allDone ? 'Received' : anyProgress ? 'Partially received' : 'Not received';
  return { sub, tax, grand: sub + tax, poGrand: +po.amount || 0, payStatus };
}
export function grnPayableHtml(rec) {
  const pay = grnPayable(rec);
  if (!pay) return '';
  // Picked directly off payStatus, not via pillCls()'s generic substring
  // heuristic — "Not yet received" contains the word "received" and would
  // otherwise come out green (done) when it means the opposite (nothing
  // received yet).
  const cls = pay.payStatus === 'Received' ? 'g' : pay.payStatus === 'Partially received' ? 'a' : 'b';
  const label =
    pay.payStatus === 'Received'
      ? 'Fully payable'
      : pay.payStatus === 'Partially received'
        ? 'Partially payable'
        : 'Not yet received';
  // Same Sub Total/Tax/Total shape as the grid's own footer just above, so
  // the two numbers read as one calculation instead of two different ones —
  // this one is just scoped to the WHOLE PO (every GRN raised against it,
  // including this one's own draft lines), where the grid's footer is only
  // this GRN's own lines.
  return (
    <>
      <div style={{ margin: '14px 0 4px', fontWeight: '700', fontSize: '13px' }}>
        Payment payable
        <span style={{ fontWeight: '400', color: 'var(--faint,#98A2B3)', fontSize: '12px', marginLeft: '10px' }}>
          Across every GRN raised against this PO so far — rejected quantity excluded
        </span>
      </div>
      <div className="tblwrap">
        <table>
          <tbody>
            <tr>
              <td style={{ fontWeight: '700', width: '220px' }}>Payable status</td>
              <td>
                <span className={`pill ${cls}`}>{label}</span>
              </td>
            </tr>
            <tr>
              <td>Sub Total</td>
              <td className="num">{fmt(pay.sub)}</td>
            </tr>
            {pay.tax ? (
              <tr>
                <td style={{ color: 'var(--faint,#98A2B3)', fontSize: '11px' }}>Tax</td>
                <td className="num" style={{ color: 'var(--faint,#98A2B3)', fontSize: '11px' }}>
                  {fmt(pay.tax)}
                </td>
              </tr>
            ) : null}
            <tr>
              <td style={{ fontWeight: '700' }}>Payable amount</td>
              <td className="num" style={{ fontWeight: '700' }}>
                {fmt(pay.grand)}
                {' of '}
                {fmt(pay.poGrand)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </>
  );
}
export function grnRefreshPayable() {
  const z = document.getElementById('grn-payable-zone');
  if (z) show(z, grnPayableHtml());
}
export function grnPickPo() {
  const el = document.getElementById('f-po');
  const po = coll('purchaseorders').find((p) => p.no === (el ? el.value : ''));
  if (!po) return;
  if (po.vendor && document.getElementById('f-vendor')) selxPick('f-vendor', po.vendor);
  GRL = (po.polines || []).map((l, i) => ({ item: l.item, poQty: +l.qty || 0, recvQty: '', rejQty: '', poIdx: i }));
  if (modKey() === 'stockmoves') {
    const ref = document.getElementById('f-ref');
    if (ref && !ref.value) ref.value = 'PO ' + po.no;
  }
  grnRefresh();
}
/* Vendor Bills' "PO ref" picks from the same list of Received / Partially
   received POs — selecting one pulls in its Vendor, Currency and Amount/Tax
   (split back out of the PO's tax-inclusive grand total — POs only ever
   store that grand total + the tax %, see poGrid's saveRec hook), and loads
   its line items into the read-only grid below (see vbGrid()) purely for
   reference — nothing there is edited by hand. It also refreshes the Bill
   No. preview, since that number's series depends on which PO category
   (potype) was just picked — see nextVendorBillNo(). Whether the bill is
   "Partially billed" or "Closed" isn't tracked here at all — it just reads
   the PO's own GRN-driven receiving status live, see vbStatus(). */
export function vbPickPo() {
  const el = document.getElementById('f-po');
  const po = coll('purchaseorders').find((p) => p.no === (el ? el.value : ''));
  if (!po) return;
  if (po.vendor && document.getElementById('f-vendor')) selxPick('f-vendor', po.vendor);
  const taxpct = +po.taxpct || 0,
    grand = +po.amount || 0;
  const sub = grand / (1 + taxpct / 100);
  const amtEl = document.getElementById('f-amount');
  if (amtEl) amtEl.value = sub.toFixed(2);
  const taxEl = document.getElementById('f-tax');
  if (taxEl) taxEl.value = (grand - sub).toFixed(2);
  const curEl = document.getElementById('f-cur');
  if (curEl) curEl.value = po.cur || '';
  set_VBL((po.polines || []).map((l) => ({ item: l.item, qty: +l.qty || 0, price: +l.price || 0 })));
  vbRefresh();
  if (!editId) {
    const noEl = document.getElementById('f-no');
    if (noEl) noEl.value = nextVendorBillNo(po.potype);
  }
}
// Resolves which PO this grid's lines are priced against — record-first,
// DOM-as-fallback, same reasoning as grnPayable() (reopening an existing
// GRN for edit calls this before the DOM has actually been replaced).
export function grnPoFor(rec) {
  const el = document.getElementById('f-po');
  const poNo = rec && rec.po ? rec.po : el ? el.value : '';
  return coll('purchaseorders').find((p) => p.no === poNo);
}
export function grnLineAmount(l, i, po) {
  return grnLineTotal(l) * (po && po.polines && po.polines[i] ? +po.polines[i].price || 0 : 0);
}
export function grnGrid(rec) {
  if (!GRL.length)
    return (
      <div className="hint" style={{ margin: '10px 0 4px' }}>
        Select a PO above to load its items.
      </div>
    );
  const po = grnPoFor(rec);
  const subTotal = GRL.reduce((s, l, i) => s + grnLineAmount(l, i, po), 0);
  const taxpct = po ? +po.taxpct || 0 : 0;
  return (
    <>
      <div style={{ margin: '14px 0 4px', fontWeight: '700', fontSize: '13px' }}>Items received</div>
      <div className="tblwrap">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th style={{ width: '90px' }} className="num">
                PO Qty
              </th>
              <th style={{ width: '110px' }} className="num">
                Receive Qty
              </th>
              <th style={{ width: '110px' }} className="num">
                Rejected Qty
              </th>
              <th style={{ width: '120px' }} className="num">
                Total Received
              </th>
              <th style={{ width: '120px' }} className="num">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {GRL.map((l, i) => (
              <tr key={i}>
                <td>{l.item || ''}</td>
                <td className="num">{fmt(l.poQty || 0)}</td>
                <td>
                  <input
                    type="number"
                    step="0.01"
                    max={l.poQty || 0}
                    style={{ textAlign: 'right' }}
                    defaultValue={l.recvQty || ''}
                    onInput={(event) => grnQtyInput(i, 'recvQty', event.currentTarget)}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    step="0.01"
                    max={l.poQty || 0}
                    style={{ textAlign: 'right' }}
                    defaultValue={l.rejQty || ''}
                    onInput={(event) => grnQtyInput(i, 'rejQty', event.currentTarget)}
                  />
                </td>
                <td className="num" id={`grn-tot-${i}`}>
                  {fmt(grnLineTotal(l))}
                </td>
                <td className="num" id={`grn-lineamt-${i}`}>
                  {fmt(grnLineAmount(l, i, po))}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan="5" style={{ textAlign: 'right', fontWeight: '700' }}>
                This GRN — Sub Total
              </td>
              <td className="num" style={{ fontWeight: '700' }} id="grn-subtotal">
                {fmt(subTotal)}
              </td>
            </tr>
            {taxpct ? (
              <tr>
                <td colSpan="5" style={{ textAlign: 'right', color: 'var(--faint,#98A2B3)', fontSize: '11px' }}>
                  Tax ({taxpct}%)
                </td>
                <td className="num" style={{ color: 'var(--faint,#98A2B3)', fontSize: '11px' }} id="grn-taxamt">
                  {fmt((subTotal * taxpct) / 100)}
                </td>
              </tr>
            ) : null}
            {taxpct ? (
              <tr>
                <td colSpan="5" style={{ textAlign: 'right', fontWeight: '700' }}>
                  This GRN — Total
                </td>
                <td className="num" style={{ fontWeight: '700' }} id="grn-grandtotal">
                  {fmt(subTotal + (subTotal * taxpct) / 100)}
                </td>
              </tr>
            ) : null}
          </tfoot>
        </table>
      </div>
      <div id="grn-payable-zone">{grnPayableHtml(rec)}</div>
    </>
  );
}
// Receive Qty / Rejected Qty can never exceed that line's own PO Qty — e.g.
// 20 ordered, someone types 25 received, it just gets clamped straight back
// to 20 with a toast instead of silently accepting an impossible quantity.
export function grnQtyInput(i, field, el) {
  const cap = +GRL[i].poQty || 0;
  let v = +el.value || 0;
  if (v < 0) {
    v = 0;
    el.value = '0';
  } else if (v > cap) {
    v = cap;
    el.value = String(cap);
    toast('Cannot exceed PO quantity (' + fmt(cap) + ').', 'err');
  }
  GRL[i][field] = el.value;
  grnRefreshRow(i);
}
export function grnRefresh() {
  if (modKey() === 'stockmoves') return smRefresh();
  renderModule._lk = true;
  const z = document.getElementById('grn-zone');
  if (z) show(z, grnGrid(null));
}
export function grnRefreshRow(i) {
  const el = document.getElementById('grn-tot-' + i);
  if (el) el.textContent = fmt(grnLineTotal(GRL[i]));
  const po = grnPoFor();
  const ae = document.getElementById('grn-lineamt-' + i);
  if (ae) ae.textContent = fmt(grnLineAmount(GRL[i], i, po));
  const subTotal = GRL.reduce((s, l, j) => s + grnLineAmount(l, j, po), 0);
  const se = document.getElementById('grn-subtotal');
  if (se) se.textContent = fmt(subTotal);
  const taxpct = po ? +po.taxpct || 0 : 0,
    taxAmt = (subTotal * taxpct) / 100;
  const tae = document.getElementById('grn-taxamt');
  if (tae) tae.textContent = fmt(taxAmt);
  const ge = document.getElementById('grn-grandtotal');
  if (ge) ge.textContent = fmt(subTotal + taxAmt);
  grnRefreshPayable();
}
/* A GRN's own printed sheet — the generic key/value docPdf() layout (used
   by Vendor Bills, Payment Vouchers, …) has no idea this module even has
   line items, so it would print a GRN with no items table at all. This
   mirrors exactly what's on screen: the items grid (Amount column
   included), Sub Total/Tax, and the same Payable Amount/Status this PO
   shows everywhere else — computed off EVERY GRN against the PO (via
   grnReceivedQty()), not just this one, same as the live grid does. */
/* A GRN's own printed sheet — built on the SAME letterhead (watermark,
   logo, company header, bordered details grid, boxed totals) as
   poPdf()'s Purchase Order, instead of the bare key/value-and-table
   layout the generic docPdf() would produce (it has no concept of a
   module's line items at all). Payable Amount/Status is computed off
   EVERY GRN against the PO (grnReceivedQty(), no excludeId — a finished,
   saved document, not a live edit), same math as the on-screen panel. */
export function grnPdf(id) {
  // A Goods Receipt is a Stock Transaction now; shaped the way this sheet reads one.
  const sm = coll('stockmoves').find((x) => x.id === id);
  const r = sm
    ? {
        ...sm,
        grnlines: (sm.smlines || []).map((l) => ({
          item: l.item,
          poQty: +l.poQty || 0,
          recvQty: +l.recvQty || 0,
          rejQty: +l.rejQty || 0,
        })),
      }
    : coll('grns').find((x) => x.id === id);
  if (!r) {
    alert('Save the record first.');
    return;
  }
  const po = coll('purchaseorders').find((p) => p.no === r.po) || {};
  const vend = coll('vendors').find((v) => v.name === r.vendor) || {};
  const lines = r.grnlines && r.grnlines.length ? r.grnlines : [];
  const doc = new PdfDoc();
  doc.noFooter = true;
  const L = doc.mL,
    R = doc.w - doc.mR,
    W = R - L;
  const TY = (t2) => doc.h - t2;
  const rty = (t2, h) => TY(t2 + h);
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

  /* ---------- letterhead ---------- */
  doc.rect(0, doc.h - 3, doc.w, 3, '0.10 0.16 0.30');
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
  doc.textC(L + W / 2, TY(140), 'GOODS RECEIPT NOTE', 16, true);

  /* ---------- GRN details — 3 cols x 2 rows ---------- */
  const grnRows = [
    [
      ['DATE', woDmy(r.date)],
      ['GRN NO.', r.no || ''],
      ['STATUS', po.status || 'Draft'],
    ],
    [
      ['PO REF.', r.po || ''],
      ['VENDOR', r.vendor || ''],
      ['RECEIVED BY', r.who || ''],
    ],
  ];
  const pgColW = W / 3,
    pgRowH = 17,
    pgTop = 156,
    pgH = pgRowH * grnRows.length;
  doc.box(L, rty(pgTop, pgH), W, pgH);
  for (let ci = 1; ci < 3; ci++) doc.rule(L + ci * pgColW, rty(pgTop, pgH), L + ci * pgColW, TY(pgTop), 0.8);
  grnRows.forEach((row, ri) => {
    const rt = pgTop + ri * pgRowH;
    if (ri > 0) doc.rule(L, TY(rt), L + W, TY(rt), 0.7);
    row.forEach((pr, ci) => {
      const cx = L + ci * pgColW;
      doc.text(cx + 6, TY(rt + 11.5), doc.fit(pr[0], 58, 7), 7, true, '0.35 0.38 0.45');
      doc.text(cx + 68, TY(rt + 11.5), doc.fit(String(pr[1]), pgColW - 74, 8.5), 8.5);
    });
  });
  let t = pgTop + pgH + 14;
  if (vend.contact || vend.addr) {
    const vH = 26;
    doc.box(L, rty(t, vH), W, vH);
    doc.text(
      L + 6,
      TY(t + 15),
      doc.fit('Vendor contact: ' + [vend.contact, vend.addr].filter(Boolean).join(' — '), W - 12, 8),
      8,
    );
    t += vH + 10;
  }

  /* ---------- items table ---------- */
  const cw = { sn: 22, item: 150, poqty: 56, recv: 62, rej: 62, net: 68, price: 62, amt: 70 };
  const cols = [
    ['#', cw.sn],
    ['ITEM', cw.item],
    ['PO QTY', cw.poqty],
    ['RECEIVE QTY', cw.recv],
    ['REJECTED QTY', cw.rej],
    ['TOTAL RECEIVED', cw.net],
    ['PRICE', cw.price],
    ['AMOUNT', cw.amt],
  ];
  const tblX = L;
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
  const taxpct = +po.taxpct || 0;
  let sub = 0;
  if (!lines.length) {
    doc.text(tblX + 6, TY(t + 12), 'No items on this GRN.', 8.5, false, '0.35 0.38 0.45');
    t += 18;
  }
  lines.forEach((l, i) => {
    const price = po.polines && po.polines[i] ? +po.polines[i].price || 0 : 0;
    const net = (+l.recvQty || 0) - (+l.rejQty || 0);
    const amt = net * price;
    sub += amt;
    const rowH = 15;
    if (t + rowH > doc.h - doc.mB - 130) {
      doc.rule(tblX, TY(t), tblX + tblW, TY(t), 0.9);
      doc.newPage();
      t = doc.mT;
      drawWatermark();
      drawHead();
    }
    const vals = [
      String(i + 1),
      l.item || '',
      fmt(l.poQty || 0),
      fmt(+l.recvQty || 0),
      fmt(+l.rejQty || 0),
      fmt(net),
      price ? fmt(price) : '',
      fmt(amt),
    ];
    cols.forEach((c, ci) => {
      doc.text(colX[ci] + 3, TY(t + 11), doc.fit(vals[ci], c[1] - 6, 7.5), 7.5, ci === 1);
    });
    doc.rule(tblX, TY(t + rowH - 2), tblX + tblW, TY(t + rowH - 2), 0.6, '0.75 0.76 0.8');
    t += rowH;
  });
  doc.rule(tblX, TY(t), tblX + tblW, TY(t), 0.9);
  t += 14;

  /* ---------- totals box (right) + Payable Amount/Status (left) ---------- */
  const tax = (sub * taxpct) / 100,
    grand = sub + tax;
  const totW = 170,
    totX = R - totW,
    totRowH = 15,
    totH = totRowH * (taxpct ? 3 : 2);
  if (t + Math.max(totH, 56) > doc.h - doc.mB - 110) {
    doc.newPage();
    t = doc.mT;
    drawWatermark();
  }
  if (po.polines && po.polines.length) {
    const received = grnReceivedQty(po);
    const payGrand = po.polines.reduce((s, l, i) => s + received[i] * (+l.price || 0), 0) * (1 + taxpct / 100);
    const allDone = po.polines.every((l, i) => received[i] >= (+l.qty || 0));
    const anyProgress = received.some((n) => n > 0);
    const payStatus = allDone ? 'Fully payable' : anyProgress ? 'Partially payable' : 'Not yet received';
    doc.text(L, TY(t + 11), 'Payable status', 8, true, '0.35 0.38 0.45');
    doc.text(L, TY(t + 24), payStatus, 9, true);
    doc.text(L, TY(t + 40), 'Payable amount (whole PO, net of rejections):', 7.8, false, '0.35 0.38 0.45');
    doc.text(L, TY(t + 53), fmt(payGrand) + ' of ' + fmt(+po.amount || 0) + ' ' + (po.cur || ''), 9, true);
  }
  doc.box(totX, rty(t, totH), totW, totH);
  doc.rule(totX, TY(t + totRowH), totX + totW, TY(t + totRowH), 0.7);
  doc.text(totX + 6, TY(t + 11), 'Sub Total', 8);
  doc.textR(totX + totW - 6, TY(t + 11), fmt(sub), 8.5);
  if (taxpct) {
    doc.rule(totX, TY(t + totRowH * 2), totX + totW, TY(t + totRowH * 2), 0.9);
    doc.text(totX + 6, TY(t + totRowH + 11), 'Tax (' + taxpct + '%)', 8);
    doc.textR(totX + totW - 6, TY(t + totRowH + 11), fmt(tax), 8.5);
    doc.text(totX + 6, TY(t + totRowH * 2 + 12), 'TOTAL', 9.5, true);
    doc.textR(totX + totW - 6, TY(t + totRowH * 2 + 12), (po.cur || '') + ' ' + fmt(grand), 10, true);
  } else {
    doc.text(totX + 6, TY(t + totRowH + 12), 'TOTAL', 9.5, true);
    doc.textR(totX + totW - 6, TY(t + totRowH + 12), (po.cur || '') + ' ' + fmt(sub), 10, true);
  }
  t += totH + 24;

  /* ---------- signatures ---------- */
  if (t + 60 > doc.h - doc.mB - 30) {
    doc.newPage();
    t = doc.mT;
    drawWatermark();
  }
  const sigX2 = R - 170;
  doc.rule(L, TY(t), L + 150, TY(t), 0.8);
  doc.rule(sigX2, TY(t), sigX2 + 150, TY(t), 0.8);
  t += 12;
  doc.text(L, TY(t), 'Received by', 8, false, '0.35 0.38 0.45');
  doc.text(sigX2, TY(t), 'Inspected by', 8, false, '0.35 0.38 0.45');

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
  doc.out('grn-' + String(r.no || id).replace(/[^A-Za-z0-9_-]+/g, '-'));
}
// The GRN list's Edit✎ button — same as editRec(id), just without the
// scroll-to-top (pointless once this opens as a modal instead of an
// inline section at the top of the page — see renderModule()'s
// grnModalEdit branch, which is what actually puts the form in the modal).
export function grnEditOpen(id) {
  set_editId(id);
  renderModule._lk = false;
  render();
}

/* Other files change these through here: an import is read-only. */
export function set_GRL(v) {
  return (GRL = v);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  // Goods Receipts and Vendor Bills both have a field named "po", so they share
  // the DOM id "f-po" — one dispatcher routes the pick to whichever module is
  // actually open instead of the two modules fighting over SELX_CB['f-po'].
  SELX_CB['f-po'] = function () {
    if (modKey() === 'grns' || modKey() === 'stockmoves') grnPickPo();
    else if (modKey() === 'vendorbills') vbPickPo();
  };
}
