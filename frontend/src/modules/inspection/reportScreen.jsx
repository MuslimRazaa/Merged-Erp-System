import { Fragment } from 'react';
import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { irImportMte, irRowImage, irStore } from './equipmentPicker.jsx';
import { irFormCancel, irPaint } from './criteria.jsx';
import { DP_BADGES_IMG, DP_FILLS, DP_LINES_H, DP_LINES_V, DP_PIPE_IMG, DP_STATIC_TEXT } from './printData.js';
import { esc } from '../core/storage.jsx';
import { apprOf, apprSelectHtml } from '../core/approval.jsx';
import { coll } from '../crm/services.jsx';
import { selxGroups } from '../core/searchSelect.jsx';
import { PdfDoc } from '../pdf/engine.js';
import { calCardHtml, calOn } from '../pdf/calibration.jsx';
import { ID_COLS, IR, SCHEMAS, SCHEMA_CATS, irSchema, irStampEmp } from './reportSchemas.jsx';
import { IR_FIELDS, irDocId, irNextReportNo, irStaffField, irStampDocId } from './report.jsx';
import { DP_TALLY_TYPE, dpCardHtml, dpCertNo, dpF, dpNorm } from './tallySheet.jsx';
import { MPI_TYPE, mpiCardHtml, mpiRowsHtml } from './mpiSheet.jsx';
import { UT_TYPE, utCardHtml } from './formTemplates.jsx';
import { dropsOn } from './dropsPack.js';
import { dropsCardHtml } from './entryCard.jsx';
import { irtFor, signMarksMid, signWarmOpen } from './signatures.jsx';
import { irtCardHtml } from './filedDocuments.jsx';
import { footBox, irtFitImage } from './printSheet.js';
import { acCard, acCheck, irFillSerials, irSave, irSummary, irtShared } from './criteria.jsx';
import { apprHint, irSetApproval } from './equipmentPicker.jsx';
import { render } from '../core/router.jsx';

/* No lock here, and no bar saying there is one. A report on the screen
     is a report being written, whatever its Approval says: the status is
     a field like any other and takes effect when the report is filed.
     What is closed is the copy in the library, and Open is where that
     is said - see apprLockAsk. */
// picking nothing would leave the report without a type, so a blank pick is ignored
// Report no. runs like the work orders' record number: the next number is
// shown greyed out, stamped on when the report is filed, and never
// re-numbered afterwards — so it can't be typed over by hand.
/* Last on the header, after Reviewed by: the report is written
     first and released once it is done. */
/* A certified sheet rules its own equipment block and prints from it; this
     card keeps its rows on IR.eq, which that print path never reads. Showing
     both asked for the gauges twice and printed the wrong one - nothing.

     FM-IR-70 is the exception, and says so in its descriptor: the blank
     prints the six instruments itself and rules only a serial and a due date
     against each, so there was nothing on its own card worth choosing. It
     takes this card instead, and the sheet fills its printed names from it
     by name (irtEqShared). */
/* Which results table a report gets, if any:
       - the MPI sheet's is its own shape (one row is one certificate page),
         and so is the UT sheet's, so those two bring their own;
       - a certified sheet draws its grid from its descriptor, above, and
         prints from that - this one's rows live on IR.items, which the
         certified print path never reads;
       - everything else gets the generic grid below. */
// Per-row image: it prints directly under this row on the PDF, and the
// rows after it move to the next page.
/* Photographic evidence card removed — images are attached per inspection
     row now (the ▣ button at the end of each row), which is what the report
     prints. */
// Download / print / export / new all live on Saved Reports now — this
// screen is for filling the report in and filing it.
/* The way back. Worded for what is in front of the person: a report
      opened out of the library is being left, or a new one is being
      cleared. Nothing is said beside it - the line that used to point at
      Saved Reports for printing was asked to go. */
export function renderInspReport() {
  const sc = irSchema();
  const custOpts = coll('customers').map((c, i) => <option key={i} value={str(c.name)} />);
  show(
    document.getElementById('content'),
    <div className="irform">
      <div className="card">
        <div className="card-h">Report header</div>
        <div className="card-b">
          <div className="fgrid">
            <div className="field">
              <label>
                Report type ({Object.keys(SCHEMAS).length}
                {' formats)'}
              </label>
              {selxGroups(
                'ir-type',
                IR.type,
                Object.entries(SCHEMA_CATS),
                (v) => {
                  if (v) {
                    IR.type = v;
                    render();
                  }
                },
                '',
                true,
              )}
            </div>
            {IR_FIELDS.map((f, i) =>
              f[0] === 'no' ? (
                <Fragment key={i}>
                  <div className="field">
                    <label>
                      {f[1]}
                      {' (auto)'}
                    </label>
                    <input id="ir-no" defaultValue={str(IR.fields.no || irNextReportNo())} disabled />
                  </div>
                  <div className="field">
                    <label>Report ID (auto)</label>
                    <input
                      defaultValue={str(IR.fields.docId || irDocId())}
                      disabled
                      title="Work order — form — report no. — employee code"
                    />
                  </div>
                </Fragment>
              ) : f[0] === 'insp' || f[0] === 'rev_by' ? (
                <Fragment key={i}>{irStaffField(f)}</Fragment>
              ) : (
                <div key={i} className="field">
                  <label>{f[1]}</label>
                  <input
                    id={`ir-${f[0]}`}
                    defaultValue={str(IR.fields[f[0]] != null ? IR.fields[f[0]] : f[2])}
                    list={f[0] === 'client' ? 'dl-cust' : f[0] === 'wo' ? 'dl-wo' : f[0] === 'po' ? 'dl-ctr' : undefined}
                    onInput={(event) => {
                      IR.fields[f[0]] = event.currentTarget.value;
                      irSave();
                    }}
                  />
                </div>
              ),
            )}
            <div className="field appr-free">
              <label>Approval</label>
              {apprSelectHtml(IR.approval, irSetApproval, 'ir-approval')}
              {apprHint(apprOf(IR)) ? (
                <div className="hint" style={{ marginTop: '4px' }}>
                  {apprHint(apprOf(IR))}
                </div>
              ) : null}
            </div>
          </div>
          <datalist id="dl-cust">{custOpts}</datalist>
          <datalist id="dl-wo">
            {coll('workorders').map((w, i) => (
              <option key={i} value={w.no || ''} />
            ))}
          </datalist>
          <datalist id="dl-ctr">
            {coll('contracts').map((c, i) => (
              <option key={i} value={c.no || ''} />
            ))}
          </datalist>
        </div>
      </div>
      {dpCardHtml()}
      {mpiCardHtml()}
      {utCardHtml()}
      {irtCardHtml()}
      {dropsCardHtml()}
      {calCardHtml()}
      {irtFor() && !irtShared() ? null : (
        <div className="card">
          <div className="card-h">
            {'M&TE used'}
            <span className="sp" />
            <button className="btn ghost small" onClick={() => irImportMte()}>
              {'↓ Import from M&TE register'}
            </button>
          </div>
          <div className="card-b">
            <div className="tblwrap">
              <table>
                <thead>
                  <tr>
                    <th>Equipment ID</th>
                    <th>Description</th>
                    <th>Serial</th>
                    <th>Cert no.</th>
                    <th>Cal. date</th>
                    <th>Cal due</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {IR.eq.map((e, i) => (
                    <tr key={i}>
                      {['id', 'desc', 'sn', 'cert', 'cal', 'due'].map((k, n) => (
                        <td key={n}>
                          <input
                            type={k === 'cal' || k === 'due' ? 'date' : undefined}
                            style={{ border: '1px solid var(--line)', borderRadius: '6px', padding: '5px 7px', width: '100%' }}
                            defaultValue={e[k] || ''}
                            onInput={(event) => {
                              IR.eq[i][k] = event.currentTarget.value;
                              irSave();
                            }}
                          />
                        </td>
                      ))}
                      <td>
                        <button
                          className="del"
                          onClick={() => {
                            IR.eq.splice(i, 1);
                            irSave();
                            render();
                          }}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ marginTop: '8px' }}>
              <button
                className="btn small"
                onClick={() => {
                  IR.eq.push({});
                  irSave();
                  render();
                }}
              >
                + Add
              </button>
            </div>
          </div>
        </div>
      )}
      {acCard(sc)}
      {IR.type === MPI_TYPE ? (
        mpiRowsHtml()
      ) : IR.type === UT_TYPE ? null : irtFor() ? null : dropsOn() ? null : calOn() ? null : (
        <div className="card">
          <div className="card-h">Inspection results</div>
          <div className="card-b">
            <div className="hint" style={{ marginBottom: '8px' }}>
              {sc.hint}
              {' Changing the report type re-maps the table; shared columns keep their values.'}
            </div>
            <div className="tblwrap" id="xt-irit">
              <table className="dimtable">
                <thead>
                  <tr className="grp">
                    <th colSpan="4">ITEM IDENTIFICATION</th>
                    {sc.groups.map((g, i) => (
                      <th key={i} colSpan={g.cols.length}>
                        {g.g}
                      </th>
                    ))}
                    <th colSpan="2">DISPOSITION</th>
                    <th />
                  </tr>
                  <tr>
                    <th>#</th>
                    {ID_COLS.map((c, i) => (
                      <th key={i}>{c.l}</th>
                    ))}
                    {sc.groups.map((g, i) => g.cols.map((c, i) => <th key={i}>{c.l}</th>))}
                    <th>Result</th>
                    <th>Remarks</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {IR.items.map((r, i) => {
                    const cells = ID_COLS.concat(...sc.groups.map((g) => g.cols));
                    return (
                      <tr key={i}>
                        <td className="num">{i + 1}</td>
                        {cells.map((c, n) => {
                          const chk = acCheck(c.k, r[c.k]);
                          return (
                            <td key={n}>
                              <input
                                className={
                                  c.k.startsWith('dim_') || c.k.startsWith('ut_') || c.k.startsWith('emi_wl')
                                    ? `dim${chk ? ` ${chk}` : ''}`
                                    : chk
                                      ? chk
                                      : undefined
                                }
                                data-ack={c.k}
                                list={c.k === 'serial' ? 'dl-serial' : undefined}
                                defaultValue={r[c.k] || ''}
                                onInput={(event) => {
                                  IR.items[i][c.k] = event.currentTarget.value;
                                  irSave();
                                  irPaint();
                                }}
                              />
                            </td>
                          );
                        })}
                        <td>
                          <select
                            onChange={(event) => {
                              IR.items[i].result = event.currentTarget.value;
                              irSave();
                            }}
                          >
                            {(IR.type === DP_TALLY_TYPE
                              ? ['', 'UC', 'PC', 'C2']
                              : ['', 'ACCEPT', 'REJECT', 'REPAIRABLE', 'CLASS 2', 'N/A']
                            ).map((o, i) => (
                              <option key={i} selected={o === (r.result || '')}>
                                {o}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            defaultValue={r.rem || ''}
                            onInput={(event) => {
                              IR.items[i].rem = event.currentTarget.value;
                              irSave();
                            }}
                          />
                        </td>
                        <td className="no-print" style={{ whiteSpace: 'nowrap' }}>
                          {r.img ? (
                            <img
                              src={r.img}
                              alt="attached"
                              title="Attached image"
                              style={{ height: '22px', borderRadius: '3px', verticalAlign: 'middle', marginRight: '4px' }}
                            />
                          ) : null}
                          <button
                            className="btn ghost small"
                            title={r.img ? 'Replace image' : 'Attach image'}
                            onClick={() => document.getElementById(`ir-img-${str(i)}`).click()}
                          >
                            ▣
                          </button>
                          <input
                            type="file"
                            id={`ir-img-${i}`}
                            accept="image/*"
                            style={{ display: 'none' }}
                            onChange={(event) => irRowImage(i, event.currentTarget.files)}
                          />
                          {r.img ? (
                            <button
                              className="del"
                              title="Remove image"
                              onClick={() => {
                                delete IR.items[i].img;
                                irSave();
                                render();
                              }}
                            >
                              ⌫
                            </button>
                          ) : null}
                          <button
                            className="del"
                            onClick={() => {
                              IR.items.splice(i, 1);
                              irSave();
                              render();
                            }}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <datalist id="dl-serial" />
            <div style={{ marginTop: '8px' }}>
              <button
                className="btn small"
                onClick={() => {
                  IR.items.push({});
                  irSave();
                  render();
                }}
              >
                + Add item
              </button>
            </div>
            <div className="kpis" style={{ marginTop: '13px' }}>
              {irSummary().map((x, i) => (
                <div key={i} className="kpi">
                  <span>{x.l}</span>
                  <b className={x.warn ? 'warn' : undefined}>{x.n}</b>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      <div className="actions">
        <button className="btn" onClick={() => irStore()}>
          Save to report library
        </button>
        <button className="btn ghost" onClick={() => irFormCancel()}>
          {IR.id ? 'Cancel — back to Saved Reports' : 'Cancel — clear this form'}
        </button>
      </div>
    </div>,
  );
  irFillSerials();
  /* Fetch the marks of whoever is named on this report, so the PDF
     button has them in hand. Nothing waits on it: it is wanted at the
     press, not at the render. */
  signWarmOpen();
}
export const DP_LOGO_IMG =
  'data:image/jpeg;base64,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';
export const DP_ROWS_PER_PAGE = 7;
// An image attached to a row prints under it, so a row carrying one needs at
// least this many empty row slots left on the page.
export const DP_ROW_H = 18.5;
// The rows block's real horizontal rules (distance from the top of the page):
// eight lines, seven row bands. rowY below holds text baselines, which sit
// mid-band — using baseline+18.5 as a band edge left a sliver of empty row
// showing under an image.
export const DP_ROW_BOUNDS = [464.3, 482.7, 501.3, 519.7, 538.3, 556.7, 575.3, 593.7];
// Six rules in the extracted template run through the middle of the grey
// column-group header cells, striking their labels out. The certified sheet
// strokes none of them — there the grey band's own bottom edge is what
// separates a group label from its sub-columns — so they are all skipped.
export const DP_SKIP_H = [
  [970.7, 1070.0, 439.5],
  [1154.0, 1210.0, 440.2],
  [481.0, 695.7, 458.32],
  [699.3, 969.7, 458.9],
  [1072.0, 1151.7, 460.0],
  [76.0, 479.7, 468.3],
];
// The extract kept only the top and bottom slice of the PTI SCOPE | UC column
// rule, leaving the middle of the rows block open. Put the missing span back.
export const DP_LINES_V_FIX = [[1072.7, 289.3, 381.0]];
// An attached image fills the empty row slots under its row, stopping just
// above the abbreviations / summary / classification / signature boxes (their
// top edge is at 629.3) so those still print on an image page like any other.
export const DP_IMG_BOT = 626;
export function dpDrawTemplatePage(doc, dp, pageItems, rowOffset, pageNo, totalPages) {
  // Fills first, then the ruling on top: the original strokes every line at
  // 1pt in pure black — the soft grey line() the generic reports use made
  // this form look washed out.
  // 22% grey: the certified sheet's own 50% band comes out almost black on an
  // office laser printer and swallows the header text with it.
  DP_FILLS.forEach(([x, y, w2, h2]) => doc.rect(x, y, w2, h2, '0.78 0.78 0.78'));
  // The tally grid is only ruled for the rows this page actually carries —
  // two items print two boxes, not two boxes and five empty ones. Everything
  // below the last used row simply isn't drawn.
  const rowsTop = 864 - DP_ROW_BOUNDS[0],
    rowsBot = 864 - DP_ROW_BOUNDS[DP_ROWS_PER_PAGE],
    rowCut = 864 - DP_ROW_BOUNDS[Math.min(DP_ROWS_PER_PAGE, Math.max(1, pageItems.length))];
  const inRows = (y) => y < rowsTop + 0.5 && y > rowsBot - 0.5;
  DP_LINES_H.forEach(([x1, x2, y]) => {
    if (DP_SKIP_H.some((s) => Math.abs(s[0] - x1) < 1 && Math.abs(s[1] - x2) < 1 && Math.abs(s[2] - y) < 1)) return;
    if (inRows(y) && y < rowCut - 0.5) return;
    doc.rule(x1, y, x2, y, 1, '0 0 0');
  });
  // A grey band is one merged header cell, so no sub-column rule may cross it:
  // any vertical running inside a band is cut off at the band's lower edge,
  // exactly where the sub-columns start on the certified sheet.
  DP_LINES_V.concat(DP_LINES_V_FIX).forEach(([x, y1, y2]) => {
    let lo = Math.min(y1, y2),
      hi = Math.max(y1, y2);
    if (hi > rowsBot && lo < rowsTop) lo = Math.max(lo, rowCut); // column rules stop at the last used row
    DP_FILLS.forEach(([fx, fy, fw, fh]) => {
      if (x > fx + 0.6 && x < fx + fw - 0.6 && hi > fy && lo < fy + fh) hi = Math.min(hi, fy);
    });
    if (hi - lo > 0.5) doc.rule(x, lo, x, hi, 1, '0 0 0');
  });
  DP_STATIC_TEXT.forEach(([x, y, s, sz]) => doc.text(x, y, s, sz, true));
  doc.imageAt(DP_LOGO_IMG, 1079.5, 772, 126.1, 74.0); // sits clear of the full-width rule at 762.5
  doc.imageAt(DP_PIPE_IMG, 143, 478.75, 756.95, 27.25);
  irtFitImage(
    doc,
    DP_BADGES_IMG,
    footBox(
      doc,
      DP_BADGES_IMG,
      [1224, 864],
      [262, 8, 700, 70.0],
      DP_LINES_H,
      DP_LINES_V.concat(DP_LINES_V_FIX),
      DP_STATIC_TEXT,
      null,
    ),
  );
  // TC(cx, w, ty, s) = draw s centered on cx within a cell of width w, auto-shrinking
  // to fit — every dynamic value on this template goes through this so nothing ever
  // spills into a neighbouring box, and everything sits centered in its own cell.
  // 7.5pt max matches the certified sheet's own Arial 7.2 body text — the old
  // 9pt default printed noticeably larger than the real form.
  // Everything the user typed prints bold so it stands out from the form's own
  // printed labels, and shrinks to stay inside its cell. A value too long to
  // stay readable on one line (a full company name in the narrow Customer box)
  // breaks onto a second line centred on the same row, instead of being
  // squeezed to 5pt and cut off as "HILONG OIL SERVICE & ENGINEERING (PRIVA…".
  const TC = (cx, w, ty, s) => {
    s = String(s == null ? '' : s);
    if (!s) return;
    if (doc.twx(s, 6.5, true) <= w - 4) {
      doc.atFit(cx, ty, w, s, 8, 6.5, true);
      return;
    }
    const ls = doc.wrap(s, w - 4, 6.5, true);
    if (ls.length < 2) {
      doc.atFit(cx, ty, w, s, 8, 5, true);
      return;
    }
    doc.atFit(cx, ty - 3.6, w, ls[0], 6.5, 5, true);
    doc.atFit(cx, ty + 3.6, w, ls.slice(1).join(' '), 6.5, 5, true);
  };
  // Certificate no. belongs inside the "Certificate No:" box at top left
  // (x/baseline measured off the reference sheet), not floating above the title.
  // No bracket on the first sheet; the continuation sheets are numbered from
  // (1) — so a 3-page report reads bare, (1), (2).
  doc.atText(84.6, 92, dpCertNo() + (pageNo > 1 ? ' (' + (pageNo - 1) + ')' : ''), 8, true);
  // GRADE / WEIGHT print in the box directly under their own label (column
  // 434.7-580, centre 507.4) — they used to land at x=660, in the next block.
  // These five moved onto this form's own card; reports filed before that
  // still hold them on the shared header, so fall back to it.
  TC(149, 105, 136, dp.customer || IR.fields.client);
  TC(368, 130, 136, dp.location || IR.fields.loc);
  TC(507.4, 140, 155, dp.grade);
  TC(149, 105, 154, dp.orderedBy);
  TC(368, 130, 154, dp.rigWell || IR.fields.rig);
  TC(149, 105, 171, dp.jobCustomer);
  TC(368, 130, 171, dp.workOrderNum || IR.fields.wo);
  TC(149, 105, 188, dp.dateOfWork || IR.fields.date);
  TC(368, 130, 188, IR.fields.no);
  TC(507.4, 140, 197, dp.weight);
  TC(149, 105, 205, dp.nominalOd);
  TC(368, 130, 205, dp.standardUsed || IR.fields.std);
  TC(149, 105, 225, dp.typeOfInspection);
  TC(368, 130, 225, dp.typeOfConnection);
  TC(663, 160, 171, dp.consumableName);
  TC(818, 138, 171, dp.consumableManufacturer);
  TC(972, 156, 171, dp.consumableBatch);
  TC(1130, 148, 171, dp.consumableExpiry);
  // M&TE: six rows per block, and the column centres taken off this template's
  // own ruling (94.95|172.3|251.8|331.75|411|491) — the old 180/410 sat on top
  // of a column rule, which pushed the serial and calibration date out of their
  // boxes.
  // Three columns per block, from this template's own ruling
  // (14.7 | 94.95 | 172.3 | 251.8 | 331.75 | 411 | 491):
  //   description -> the first box under "MEASURING & TEST EQUIPMENT SN:"
  //   serial      -> the box beside it
  //   calib due   -> under "CALIB DUE:"
  // The description column used to be left blank.
  const rowYsMte = [261.5, 280.5, 299.5, 317, 334, 350.2];
  (IR.eq || []).forEach((e, i) => {
    if (i < 6) {
      TC(54.8, 78, rowYsMte[i], e.desc);
      TC(133.6, 75, rowYsMte[i], e.sn);
      TC(212, 77, rowYsMte[i], e.due);
    } else if (i < 12) {
      TC(291.8, 78, rowYsMte[i - 6], e.desc);
      TC(371.4, 77, rowYsMte[i - 6], e.sn);
      TC(451, 78, rowYsMte[i - 6], e.due);
    }
  });
  // Checkbox centres/tops measured off the certified sheet — they used to sit a
  // row too low, half outside their own cell.
  const mpiRows = [
    ['mpiProcess', 'CONTNUOUS', 'RESIDUAL', 233.8],
    ['mpiEquipment', 'DC COIL', 'AC YOKE', 252.4],
    ['mpiTechDry', 'DRY', 'WET', 270.9],
    ['mpiTechVis', 'VISIBLE', 'FLUORESCENT', 290.7],
    ['demag', 'YES', 'NO', 308.9],
  ];
  mpiRows.forEach(([key, a, b, ty]) => {
    const v = dpNorm(dp[key]);
    // every option keeps its empty box; only the chosen one is ticked
    if (v === a) doc.atCheck(882, ty);
    else doc.atBox(882, ty);
    if (v === b) doc.atCheck(1142.3, ty);
    else doc.atBox(1142.3, ty);
  });
  // Baselines 334 / 350.2 put these inside their row band (508.2-524.3 and
  // 524.3-541.3 on this template); at 339/357 they printed below the rule.
  TC(808, 225, 334, dp.fieldDirection);
  TC(1142.5, 127, 334, dp.liftingForce);
  TC(808, 225, 350.2, dp.fieldIndicatorType);
  TC(1142.5, 127, 350.2, dp.fieldStrength);
  const cols = [
    'serial',
    'dim_pin_od',
    'dim_pin_id',
    'dim_pin_necklth',
    'dim_pin_shoulwidth',
    'dim_pin_bevel',
    'dim_pin_tongspace',
    'dim_box_od',
    'dim_box_shoulwidth',
    'dim_box_bevel',
    'dim_box_cboredia',
    'dim_box_cborewidth',
    'dim_box_tongspace',
    'x_mpi_pin',
    'x_mpi_box',
    'x_ut_pin',
    'x_ut_box',
    'x_visual_pin',
    'x_visual_box',
    'x_bl_pin',
    'x_bl_box',
    'x_ipc',
    'x_pt_int_clean',
    'x_pt_ext_clean',
    'x_body_cond',
    'dim_od_gage',
    'dim_avg_wall',
    'x_ptiscope_emi',
  ];
  const colX = [
    56.75, 90.9, 123.25, 152.85, 184.25, 216.9, 249.65, 282.25, 315.85, 350.85, 386.5, 423.5, 461.1, 505.35, 554.5, 593.65, 622.5,
    651.75, 683.15, 715.65, 747.65, 787.25, 836.75, 887.5, 940.75, 984.65, 1020.0, 1056.1,
  ];
  const colW = [
    34.3, 34.0, 30.7, 28.5, 34.3, 31.0, 34.5, 30.7, 36.5, 33.5, 37.8, 36.2, 39.0, 49.5, 48.8, 29.5, 28.2, 30.3, 32.5, 32.5, 31.5,
    47.7, 51.3, 50.2, 56.3, 31.5, 39.2, 33.0,
  ];
  const rowY = [473.55, 492.05, 510.55, 529.05, 547.55, 566.05, 584.55];
  const ucX = 1086.6,
    pcX = 1113.85,
    c2X = 1140.1,
    remX = 1182.5,
    remW = 58.8,
    snoX = 26.5,
    snoW = 26.2;
  pageItems.forEach((r, ri) => {
    const ty = rowY[ri] + 4;
    TC(snoX, snoW, ty, String(rowOffset + ri + 1));
    cols.forEach((k, ci) => {
      TC(colX[ci], colW[ci], ty, r[k]);
    });
    // FINAL CLASS on the certified sheet is written, not ticked: OK under the
    // class that applies, a dash under the other two.
    if (r.result) {
      TC(ucX, 24, ty, r.result === 'UC' ? 'OK' : '-');
      TC(pcX, 24, ty, r.result === 'PC' ? 'OK' : '-');
      TC(c2X, 24, ty, r.result === 'C2' ? 'OK' : '-');
    }
    TC(remX, remW, ty, r.rem);
  });
  const sum = dp.summary || {};
  const sumRows = [
    ['total', 210.2],
    ['recut', 195.9],
    ['rechase', 180.9],
    ['straight', 165.5],
    ['junk', 151.5],
    ['useable', 136.7],
  ];
  sumRows.forEach(([k, y]) => TC(654, 71, 864 - y, sum[k]));
  const cls = dp.cls || {};
  const clsRows = [
    ['mpiHardbanding', 210.4],
    ['toolJointRebuild', 195.8],
    ['hardnessTest', 180.8],
    ['utConnection', 165.4],
    ['segregation', 151.4],
    ['ultraPremium', 136.6],
    ['premium', 120.1],
    ['class2', 104.2],
  ];
  clsRows.forEach(([k, y]) => TC(862, 91, 864 - y, cls[k]));
  // Inspector / Reviewed-by signature boxes (blank in the certified template — we only
  // print the name here; the physical copy still gets wet-signed/stamped by hand).
  doc.text(922, 864 - 638, 'Inspector:', 8, true);
  // the names larger than the grid's 8pt, shrinking only to fit the box
  if (IR.fields.insp) doc.atFit(984, 654, 124, String(IR.fields.insp), 11, 7, true);
  doc.text(1056, 864 - 638, 'Reviewed / Approved by:', 8, true);
  if (IR.fields.rev_by) doc.atFit(1118, 654, 124, String(IR.fields.rev_by), 11, 7, true);
  /* Signature and stamp go in the empty box under each name (918.7-1049.3
     and 1053-1183.7, from 101.8 up to 164), centred in it and larger than
     the 13pt they had squeezed in over the name. */
  const DPS_H = 40,
    DPS_Y = 101.8 + (164 - 101.8 - DPS_H) / 2;
  signMarksMid(doc, IR.fields.insp, (918.7 + 1049.3) / 2, DPS_Y, DPS_H, 122);
  signMarksMid(doc, IR.fields.rev_by, (1053 + 1183.7) / 2, DPS_Y, DPS_H, 122);

  // LAST of all: the row's attached image. A row carrying one is alone on its
  // page, so the image takes everything under it — the empty row slots and,
  // when another sheet still carries them, the summary / classification /
  // signature blocks as well. Drawn after those so it covers their values too,
  // not just their boxes.
  const lastRow = pageItems[pageItems.length - 1];
  if (lastRow && lastRow.img) {
    const topTy = DP_ROW_BOUNDS[pageItems.length]; // the rule right under this row
    const botTy = DP_IMG_BOT;
    const x0 = 13.62,
      x1 = 1211.7,
      h2 = botTy - topTy; // full table width, S.NO to REMARKS
    if (h2 > 24) {
      doc.rect(x0 + 0.6, doc.h - botTy + 0.6, x1 - x0 - 1.2, h2 - 1.2, '1 1 1'); // clear everything underneath
      doc.box(x0, doc.h - botTy, x1 - x0, h2, 1, '0 0 0'); // one merged cell
      // Stretched to fill the cell edge to edge, S.NO to REMARKS. A scan strip
      // is far wider than it is tall, so fitting it inside the cell left it
      // marooned in the middle at a third of the width; the trace is read for
      // where the indications sit, not for true proportions.
      doc.imageAt(lastRow.img, x0 + 1.5, doc.h - botTy + 1.5, x1 - x0 - 3, h2 - 3);
    }
  }
}
export function irPdfDrillPipeTally() {
  // Downloading before filing still needs a number on the certificate.
  if (!IR.fields.no) {
    IR.fields.no = irNextReportNo();
    irStampEmp();
    irStampDocId();
    irSave();
  }
  const dp = dpF();
  const doc = new PdfDoc({ w: 1224, h: 864 });
  doc.noFooter = true; // the certified sheet has its own footer
  const items = (IR.items || []).filter((r) => Object.keys(r).length);
  // Normally 7 rows to a page. A row carrying an image always gets a page of
  // its own — the row prints in the first slot and the image fills everything
  // below it. That rule is absolute, so the layout never depends on the order
  // the images happened to be attached in.
  const chunks = [];
  let cur = [];
  items.forEach((r) => {
    if (r.img) {
      // an image row always gets a sheet to itself
      if (cur.length) {
        chunks.push(cur);
        cur = [];
      }
      chunks.push([r]);
      return;
    }
    cur.push(r);
    if (cur.length >= DP_ROWS_PER_PAGE) {
      chunks.push(cur);
      cur = [];
    }
  });
  if (cur.length) chunks.push(cur);
  if (!chunks.length) chunks.push([]);
  let rowOffset = 0;
  chunks.forEach((chunk, pi) => {
    if (pi > 0) doc.newPage();
    dpDrawTemplatePage(doc, dp, chunk, rowOffset, pi + 1, chunks.length);
    rowOffset += chunk.length;
  });
  // "Page n of m" bottom left, clear of the accreditation badges — the page
  // count is only known once every sheet exists.
  const total = doc.pages.length;
  doc.pages.forEach((p, i) => {
    doc.cur = p;
    doc.atText(70, 850, 'Page ' + (i + 1) + ' of ' + total, 7.5, true);
  });
  // String(): the report number is a plain number now, not text.
  doc.out('FM-IR-07-' + String(IR.fields.no || 'draft').replace(/[^A-Za-z0-9_-]+/g, '-'));
}
