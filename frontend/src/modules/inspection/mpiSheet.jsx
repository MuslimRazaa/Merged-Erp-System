import { Fragment } from 'react';
import { startDisabled, str } from '../../ui/dom.js';
import { DP_BADGES_IMG, MPI_LINES_H, MPI_LINES_V, MPI_STATIC } from './printData.js';
import { esc } from '../core/storage.jsx';
import { pbImg } from '../core/auth.js';
import { woDmy } from './workOrderPdf.js';
import { PdfDoc } from '../pdf/engine.js';
import { IR, irStampEmp } from './reportSchemas.jsx';
import { irNextReportNo, irStampDocId } from './report.jsx';
import { DP_LOGO_IMG } from './reportScreen.jsx';
import { cellW } from './entryCard.jsx';
import { cellText, signMarks } from './signatures.jsx';
import { footBox, irtFitImage } from './printSheet.js';
import { irSave } from './criteria.jsx';
import { IR_IMG_DPI } from './equipmentPicker.jsx';
import { WOF_KEYS } from './workOrderFill.js';
import { wofOwns, wofPickHtml, wofWoBox } from './allocation.jsx';
import { render } from '../core/router.jsx';

/* ================================================================
   FM-IR-12 — Magnetic Particle Inspection Report.

   The ruling, the printed labels and the photo cells below were read
   straight out of the company's own blank sheet (a vector PDF), so no
   coordinate was measured by hand. MPI_FIELDS / MPI_CHECKS drive the
   entry card AND the printed sheet from one table — add a row there
   and it appears in both.
   ================================================================ */
export const MPI_TYPE = 'NDT \u2014 MPI';
export const MPI_PAGE = [792, 1188];
export const MPI_PHOTOS = [
  [39.0, 484.8, 173.2, 92.2],
  [221.8, 484.0, 173.2, 92.2],
  [403.0, 484.8, 173.2, 92.2],
  [585.3, 484.0, 173.2, 92.2],
  [39.2, 383.5, 173.2, 92.2],
  [219.7, 382.8, 173.3, 92.2],
  [403.0, 383.5, 173.2, 92.2],
  [585.1, 385.2, 173.2, 92.2],
];
// key, label, x (left edge of the value), y from the page bottom, size, bold
export const MPI_FIELDS = [
  ['client', 'Customer', 180.1, 1032.4, 9.9, 1, 'customer'],
  ['dateOfWork', 'Date of work', 659.0, 1032.3, 9.9, 0, 'date'],
  ['rigWell', 'Rig & well no.', 299.1, 1008.4, 9.9, 0],
  ['wo', 'W.O. no.', 671.3, 1007.0, 9.9, 0],
  ['location', 'Location', 275.5, 983.0, 9.9, 0],
  ['itemDesc', 'Material / item type and description', 424.8, 958.0, 9.9, 0],
  ['itemSerial', 'Material / item serial no.', 252.3, 933.4, 9.9, 1],
  ['partNo', 'Part no.', 652.9, 933.8, 9.9, 0],
  ['typeOfInsp', 'Type of inspection', 206.1, 907.2, 9.9, 0],
  ['standard', 'Standard / specification', 632.0, 908.3, 9.9, 0],
  ['dateOfInsp', 'Date of inspection', 251.8, 886.8, 9.9, 0, 'date'],
  ['validity', 'Validity of inspection', 632.6, 888.0, 9.9, 0, 'date'],
  ['magUnit', 'Magnetization unit', 262.1, 811.0, 9.9, 0],
  ['liftCap', 'Lifting capacity', 339.5, 788.4, 9.0, 0],

  ['poleSpacing', 'Pole spacing', 339.1, 770.2, 9.0, 0],

  ['method', 'Method', 319.1, 749.7, 9.0, 0],

  ['particleType', 'Particle type', 179.0, 703.7, 9.0, 0],
  ['particleColour', 'Particle colour', 427.9, 703.7, 9.0, 0],
  ['application', 'Application', 688.8, 703.7, 9.0, 0],
  ['contrastMedium', 'Contrast medium', 178.0, 679.5, 9.0, 0],
  ['contrastColour', 'Contrast colour', 427.3, 679.8, 9.0, 0],
  ['dryingTime', 'Drying time', 680.6, 679.8, 9.0, 0],
  ['area', 'Area of inspection', 213.3, 350.6, 9.9, 0],
  ['results', 'Results', 213.3, 331.1, 9.9, 0],
  ['comments', 'Recommendation / comments', 213.3, 307.6, 9.9, 0],
];
// Consumable traceability: two rows, four centred columns (22.9|198.6|359.1|554.0|775.8)
export const MPI_CONS_CX = [110.8, 278.9, 456.6, 665.0];
export const MPI_CONS_Y = [614.3, 592.3];
export const MPI_CONS_COLS = [
  ['name', 'Inspection consumable'],
  ['mfr', 'Manufacturer'],
  ['batch', 'Batch no.'],
  ['expiry', 'Expiry date'],
];
// key, label, group, centre x, top edge measured from the top of the page
export const MPI_CHECKS = [
  ['buffing', 'Buffing', 'Surface preparation', 137.9, 321.3],
  ['grinding', 'Grinding', 'Surface preparation', 266.9, 321.3],
  ['wireBrush', 'Wire brush', 'Surface preparation', 396.6, 321.3],
  ['machining', 'Machining', 'Surface preparation', 521.9, 321.3],
  ['wipeClean', 'Wipe clean', 'Surface preparation', 666.6, 321.3],
  ['asBlasted', 'As blasted', 'Surface preparation', 137.9, 340.8],
  ['removedPaint', 'Removed paint', 'Surface preparation', 266.9, 340.8],
  ['partDismantled', 'Part dismantled', 'Surface preparation', 396.6, 340.8],
  ['partNotDismantled', 'Part not dismantled', 'Surface preparation', 521.9, 340.8],
  ['techYoke', 'Yoke', 'Technique', 104.9, 407.8],
  ['medDry', 'Dry (iron powder)', 'Testing medium', 125.1, 449.8],
  ['medWet', 'Wet', 'Testing medium', 273.6, 449.8],
  ['medFluorescent', 'Fluorescent', 'Testing medium', 461.9, 449.8],
];
/* Which MPI_FIELDS come from the row being printed rather than the shared
   card — one row is one inspected item, and one certificate page. */
export const MPI_ROW_COLS = [
  ['certNo', 'Certificate.No', 'text'],
  ['itemDesc', 'Material/Item Type and Description', 'text'],
  ['itemSerial', 'Material/Item Serial No', 'text'],
  ['typeOfInsp', 'Type of Inspection', 'text'],
  ['partNo', 'Part No', 'text'],
  ['validity', 'Validity of Inspection(Date)', 'date'],
  ['area', 'Area Of Inspection', 'text'],
  ['comments', 'Comments', 'text'],
  ['results', 'Results', 'text'],
];
export const MPI_ROW_KEYS = MPI_ROW_COLS.map((c) => c[0]);
/* How tall a signature and a stamp print under the name on this sheet.
   The band below the rules is 45 points deep now, so thirty leaves room
   above and below rather than filling it edge to edge. */
export const MPI_MARK_H = 30;
/* Centre of the frame (22.9 to 775.8); the description's rule, from past
   its label to the right-hand column's end; and Type of Inspection's own rule. */
export const MPI_MID = (22.9 + 775.8) / 2;
export const MPI_DESC_X1 = 205,
  MPI_DESC_X2 = 767.05,
  MPI_DESC_Y = 951.25;
export const MPI_TOI_X1 = 145.05,
  MPI_TOI_X2 = 404.55;
export const MPI_MAX_PHOTOS = 8; // the sheet's photo grid holds eight
/* The sheet rules a serial number and three calibration entries against
   the magnetization unit, and the M&TE used card is where that equipment
   is already recorded - so it is read from there rather than typed twice.
   The first row of the card is the unit this report was shot with.

   Reports filed before this kept the serial on the sheet's own card, under
   magSerial, so that is still read where the M&TE card has nothing to say:
   removing the field must not blank a certificate already issued. */
export function mpiEq() {
  const e = (IR.eq || [])[0] || {};
  const own = mpiF();
  const pick = (a, b) => (a != null && a !== '' ? a : b != null && b !== '' ? b : '');
  return { serial: pick(e.sn, own.magSerial), certNo: e.cert || '', calDate: e.cal || '', calDue: e.due || '' };
}
/* x, y, and whether it is a date: one column, against the four labels. */
export const MPI_CAL_SLOTS = [
  ['serial', 643.0, 812.8, 0],
  ['certNo', 643.0, 791.6, 0],
  ['calDate', 643.0, 771.1, 1],
  ['calDue', 643.0, 749.1, 1],
];
export function mpiF() {
  if (!IR.mpi) IR.mpi = {};
  if (!IR.mpi.cons) IR.mpi.cons = [{}, {}];
  return IR.mpi;
}
export function mpiRows() {
  if (!IR.items || !IR.items.length) IR.items = [{}];
  return IR.items;
}
/* One row is one certificate, so the number is generated the same way the row
   number is: MPI-<work order>-<report no.>-<row>. Nobody types it. */
export function mpiCertNo(i) {
  const f = IR.fields || {};
  return 'MPI-' + (mpiF().wo || f.wo || 'WO') + '-' + (f.no || irNextReportNo()) + '-' + ((i | 0) + 1);
}
export function mpiSet(k, v) {
  mpiF()[k] = v;
  irSave();
}
export function mpiSetCons(i, k, v) {
  mpiF().cons[i][k] = v;
  irSave();
}
export function mpiToggle(k, on) {
  mpiF()[k] = !!on;
  irSave();
}
export function mpiRowSet(i, k, v) {
  mpiRows()[i][k] = v;
  irSave();
}
export function mpiRowAdd() {
  mpiRows().push({});
  irSave();
  render();
}
export function mpiRowDel(i) {
  mpiRows().splice(i, 1);
  irSave();
  render();
}
export function mpiCardHtml() {
  if (IR.type !== MPI_TYPE) return '';
  const m = mpiF();
  const fld = (f) => {
    const t = f[6] || 'text',
      k = f[0];
    if (WOF_KEYS.wo.indexOf(k) >= 0)
      return (
        <div className="field">
          <label>{f[1]}</label>
          {wofPickHtml(m[k] || '', 'mpi-' + k)}
        </div>
      );
    if (wofOwns(k) || t === 'customer') return wofWoBox(f[1], m[k], 'mpi-' + k);
    return (
      <div className="field">
        <label>{f[1]}</label>
        <input
          type={t === 'date' ? 'date' : undefined}
          defaultValue={m[f[0]] || ''}
          onInput={(event) => mpiSet(str(f[0]), event.currentTarget.value)}
        />
      </div>
    );
  };
  const group = (g) =>
    MPI_CHECKS.filter((c) => c[2] === g).map((c, i) => (
      <label
        key={i}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          margin: '0 16px 6px 0',
          cursor: 'pointer',
          fontSize: '12.5px',
        }}
      >
        <input
          type="checkbox"
          defaultChecked={!!m[c[0]]}
          onChange={(event) => mpiToggle(str(c[0]), event.currentTarget.checked)}
        />
        {c[1]}
      </label>
    ));
  const sec = (t, body) => (
    <>
      <div className="hint" style={{ margin: '12px 0 6px' }}>
        {t}
      </div>
      {body}
    </>
  );
  const pick = (ks) => (
    <div className="fgrid">
      {MPI_FIELDS.filter((f) => ks.indexOf(f[0]) >= 0).map((x, i) => (
        <Fragment key={i}>{fld(x, i)}</Fragment>
      ))}
    </div>
  );
  return (
    <div className="card">
      <div className="card-h">
        {'FM-IR-12 template fields '}
        <span className="hint" style={{ fontWeight: '400' }}>
          — printed exactly onto the certified MPI sheet
        </span>
      </div>
      <div className="card-b">
        {sec('Report header', pick(['client', 'dateOfWork', 'rigWell', 'wo', 'location', 'standard', 'dateOfInsp']))}
        {sec('Surface preparation', <div style={{ padding: '4px 0' }}>{group('Surface preparation')}</div>)}
        {sec(
          'Magnetization',
          <>
            {pick(['magUnit', 'liftCap', 'poleSpacing', 'method'])}
            <div style={{ padding: '4px 0' }}>{group('Technique')}</div>
          </>,
        )}
        {sec(
          'Testing medium',
          <>
            <div style={{ padding: '4px 0' }}>{group('Testing medium')}</div>
            {pick(['particleType', 'particleColour', 'application', 'contrastMedium', 'contrastColour', 'dryingTime'])}
          </>,
        )}
        {sec(
          'Consumable traceability',
          <div className="tblwrap">
            <table>
              <thead>
                <tr>
                  {MPI_CONS_COLS.map((c, i) => (
                    <th key={i}>{c[1]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[0, 1].map((i, n) => (
                  <tr key={n}>
                    {MPI_CONS_COLS.map((c, n) => (
                      <td key={n}>
                        <input
                          defaultValue={(m.cons[i] || {})[c[0]] || ''}
                          onInput={(event) => mpiSetCons(i, str(c[0]), event.currentTarget.value)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        )}
      </div>
    </div>
  );
}
/* One row per inspected item. Each row prints as its own certificate page and
   carries its own photographs (up to the eight the grid holds). */
// No separate "#" column: Certificate.No is the row number — row 1 is
// certificate 1, row 2 is certificate 2.
export function mpiRowsHtml() {
  const rows = mpiRows();
  return (
    <div className="card">
      <div className="card-h">Inspection results</div>
      <div className="card-b">
        <div className="hint" style={{ marginBottom: '8px' }}>
          Every row becomes one FM-IR-12 certificate page, with its own photographs.
        </div>
        <div className="tblwrap" id="xt-irit">
          <table>
            <thead>
              <tr>
                {MPI_ROW_COLS.map((c, i) => (
                  <th key={i} style={c[0] === 'certNo' ? { width: '80px' } : undefined}>
                    {c[1]}
                  </th>
                ))}
                <th style={{ width: '150px' }}>Add Image</th>
                <th className="no-print" style={{ width: '30px' }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {MPI_ROW_COLS.map((c, n) =>
                    c[0] === 'certNo' ? (
                      <td key={n} className="num">
                        <input className="num" style={{ width: '100%' }} defaultValue={i + 1} disabled />
                      </td>
                    ) : (
                      <td key={n}>
                        <input
                          type={c[2] === 'date' ? 'date' : undefined}
                          style={{ width: '100%' }}
                          defaultValue={r[c[0]] || ''}
                          onInput={(event) => mpiRowSet(i, str(c[0]), event.currentTarget.value)}
                        />
                      </td>
                    ),
                  )}
                  <td className="no-print" style={{ whiteSpace: 'nowrap' }}>
                    {(r.imgs || []).length ? (
                      <>
                        <span className="pill b">
                          {(r.imgs || []).length}/{MPI_MAX_PHOTOS}
                        </span>{' '}
                      </>
                    ) : null}
                    {(r.imgs || []).map((src, k) => (
                      <Fragment key={k}>
                        <img
                          src={src}
                          alt=""
                          style={{ height: '24px', borderRadius: '3px', marginRight: '3px', verticalAlign: 'middle' }}
                        />
                        <button className="del" title="Remove" onClick={() => mpiImgDel(i, k)}>
                          ⌫
                        </button>
                      </Fragment>
                    ))}
                    <button
                      className="btn ghost small"
                      onClick={() => document.getElementById(`mpi-img-${str(i)}`).click()}
                      ref={(r.imgs || []).length >= MPI_MAX_PHOTOS ? startDisabled : undefined}
                    >
                      ▣ Add
                    </button>
                    <input
                      type="file"
                      id={`mpi-img-${i}`}
                      accept="image/*"
                      multiple
                      style={{ display: 'none' }}
                      onChange={(event) => mpiRowImages(i, event.currentTarget.files)}
                    />
                  </td>
                  <td className="no-print">
                    <button className="del" onClick={() => mpiRowDel(i)}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ marginTop: '8px' }}>
          <button className="btn small" onClick={() => mpiRowAdd()}>
            + Add item
          </button>
        </div>
      </div>
    </div>
  );
}
export function mpiImgDel(i, k) {
  const r = mpiRows()[i];
  if (r && r.imgs) {
    r.imgs.splice(k, 1);
    irSave();
    render();
  }
}
/* Photos are resampled to the exact cell they print in, at 300 dpi. */
export function mpiRowImages(i, files) {
  const row = mpiRows()[i];
  if (!row.imgs) row.imgs = [];
  const cell = MPI_PHOTOS[0] || [0, 0, 173.2, 92.2];
  const boxW = cell[2] - 2,
    boxH = cell[3] - 2;
  [].slice.call(files).forEach((f) => {
    if (!f.type.startsWith('image/') || row.imgs.length >= MPI_MAX_PHOTOS) return;
    const img = pbImg(new Image());
    img.onload = () => {
      if (row.imgs.length >= MPI_MAX_PHOTOS) return;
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
export function mpiDrawPage(doc, m, row, i) {
  MPI_LINES_H.forEach(([x1, x2, y]) => doc.rule(x1, y, x2, y, 0.9, '0 0 0'));
  MPI_LINES_V.forEach(([x, y1, y2]) => doc.rule(x, y1, x, y2, 0.9, '0 0 0'));
  /* The disclaimer is centred in the frame, as it is on the UT sheet; the
     blank set it flush left. Everything else prints where the blank has it. */
  MPI_STATIC.forEach(([x, y, s, sz, b]) => {
    if (!b && sz === 8.3 && y > 100 && y < 215) x = MPI_MID - doc.twx(s, sz, false) / 2;
    doc.text(x, y, s, sz, !!b);
  });
  // Material / Item Type and Description gets the same rule the rows under it have
  doc.rule(MPI_DESC_X1, MPI_DESC_Y, MPI_DESC_X2, MPI_DESC_Y, 0.9, '0 0 0');
  doc.imageAt(DP_LOGO_IMG, 607, 1115.2, 162.2, 59.8);
  irtFitImage(
    doc,
    DP_BADGES_IMG,
    footBox(doc, DP_BADGES_IMG, MPI_PAGE, [61.5, 15.8, 656.8, 61.8], MPI_LINES_H, MPI_LINES_V, MPI_STATIC, null),
  );
  const cert = mpiCertNo(i);
  doc.text(123.8, 1089, cert, 8.9, true);
  doc.text(652, 983.5, cert, 9.9, true);
  MPI_FIELDS.forEach(([k, , x, y, sz, , type]) => {
    let v = MPI_ROW_KEYS.indexOf(k) >= 0 ? row[k] : m[k];
    if (v == null || v === '') return;
    if (type === 'date') v = woDmy(v);
    v = String(v);
    if (k === 'itemDesc') {
      cellText(doc, MPI_DESC_X1 + 4, y, v, sz, MPI_DESC_X2 - MPI_DESC_X1 - 8);
      return;
    }
    if (k === 'typeOfInsp') {
      /* Centred on its rule while it fits; longer than that, it starts at
         the rule's left end, so it fills the empty left side first. */
      const w = MPI_TOI_X2 - MPI_TOI_X1 - 8;
      let s2 = sz;
      while (s2 > sz * 0.6 && doc.twx(v, s2, true) > w) s2 -= 0.2;
      const tw = doc.twx(v, s2, true);
      if (tw <= w) {
        doc.text((MPI_TOI_X1 + MPI_TOI_X2) / 2 - tw / 2, y, v, s2, true);
        return;
      }
      cellText(doc, MPI_TOI_X1 + 4, y, v, sz, w);
      return;
    }
    cellText(doc, x, y, v, sz, cellW(x, y, sz, MPI_LINES_V, MPI_STATIC, MPI_PAGE[0]));
  });
  const eq = mpiEq();
  MPI_CAL_SLOTS.forEach(([k, x, y, isDate]) => {
    const v = eq[k];
    if (v == null || v === '') return;
    cellText(doc, x, y, isDate ? woDmy(v) : String(v), 9.0, cellW(x, y, 9.0, MPI_LINES_V, MPI_STATIC, MPI_PAGE[0]));
  });
  MPI_CONS_COLS.forEach((c, ci) =>
    [0, 1].forEach((ri) => {
      const v = (m.cons[ri] || {})[c[0]];
      if (v) doc.atFit(MPI_CONS_CX[ci], MPI_PAGE[1] - MPI_CONS_Y[ri], 160, String(v), 9.9, 6, false);
    }),
  );
  MPI_CHECKS.forEach(([k, , , cx, ty]) => {
    if (m[k]) doc.atCheck(cx, ty, 9);
    else doc.atBox(cx, ty, 9);
  });
  (row.imgs || []).slice(0, MPI_MAX_PHOTOS).forEach((src, i) => {
    const c = MPI_PHOTOS[i];
    if (src && c) doc.imageAt(src, c[0] + 1, c[1] + 1, c[2] - 2, c[3] - 2);
  });
  doc.text(155.8, 277.7, IR.fields.insp || '', 9.9, true);
  doc.text(528.2, 278.8, IR.fields.rev_by || '', 9.9, true);
  /* The marks go UNDER the name, in the band the disclaimer was moved
     down to clear (MPI_STATIC, 45 points). Each sits on the sheet's own
     signature rule and is given that rule's width, so the pair cannot
     run past the box the sheet draws for the name. */
  signMarks(doc, IR.fields.insp, 113.9, 275.05 - 6 - MPI_MARK_H, MPI_MARK_H, 151);
  signMarks(doc, IR.fields.rev_by, 488.55, 276.25 - 6 - MPI_MARK_H, MPI_MARK_H, 151);
}
export function irPdfMpi() {
  if (!IR.fields.no) {
    IR.fields.no = irNextReportNo();
    irStampEmp();
    irStampDocId();
    irSave();
  }
  const m = mpiF();
  const rows = (IR.items || []).filter((r) => Object.keys(r).length);
  const pages = rows.length ? rows : [{}];
  const doc = new PdfDoc({ w: MPI_PAGE[0], h: MPI_PAGE[1] });
  doc.noFooter = true;
  pages.forEach((row, i) => {
    if (i > 0) doc.newPage();
    mpiDrawPage(doc, m, row, i);
  });
  doc.out('FM-IR-12-' + String(IR.fields.no || 'draft').replace(/[^A-Za-z0-9_-]+/g, '-'));
}
