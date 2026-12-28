import { Fragment } from 'react';
import { str } from '../../ui/dom.js';
import { dropsSet } from './dropsPack.js';
import { esc } from '../core/storage.jsx';
import { PDF_W_B, PDF_W_N } from '../pdf/engine.js';
import {
  IRT_B30,
  IRT_B44,
  IRT_B58,
  IRT_C16,
  IRT_C17,
  IRT_C22,
  IRT_C54,
  IRT_C60,
  IRT_CT,
  IRT_DC,
  IRT_DCL,
  IRT_DPT,
  IRT_DSB,
  IRT_DSM,
  IRT_E47,
  IRT_EC,
  IRT_F43,
  IRT_F52,
  IRT_F59,
  IRT_FID,
  IRT_FIO,
  IRT_G27,
  IRT_G28,
  IRT_G33,
  IRT_G34,
  IRT_G45,
  IRT_H10,
  IRT_H48,
  IRT_HW,
  IRT_J24,
  IRT_J62,
  IRT_J68,
  IRT_K53,
  IRT_L42,
  IRT_L56,
  IRT_LG,
  IRT_LP,
  IRT_M26,
  IRT_M32,
  IRT_M37,
  IRT_MA1,
  IRT_N18,
  IRT_NM,
  IRT_O21,
  IRT_O23,
  IRT_O31,
  IRT_P46,
  IRT_P61,
  IRT_PW,
  IRT_Q40,
  IRT_Q41,
  IRT_R25,
  IRT_R39,
  IRT_R50,
  IRT_S13,
  IRT_S29,
  IRT_S38,
  IRT_S51,
  IRT_SB1,
  IRT_T36,
  IRT_TB,
  IRT_U14,
  IRT_W35,
  IRT_W49,
  IRT_W55,
  IRT_W57,
  IRT_X63,
} from './formTemplates.jsx';
import { DROPS_HEAD, IRT_DV, dropsF, dropsFailed, dropsOn, dropsPart, dropsSync } from './dropsPack.js';
import { irtCols, irtF, irtRowFilled } from './signatures.jsx';
import { irtRowsHtml } from './filedDocuments.jsx';
import { irSave } from './criteria.jsx';
import { wofPickHtml, wofWoBox } from './allocation.jsx';
import { render } from '../core/router.jsx';

/* ---- the entry card ------------------------------------------------- */
export function dropsHeadHtml() {
  const f = dropsF().f;
  return (
    <div className="card">
      <div className="card-h">
        Drop object survey
        <span className="hint" style={{ fontWeight: '400' }}>
          {' — asked once; it prints on every sheet of the pack that rules a box for it'}
        </span>
      </div>
      <div className="card-b">
        <div className="fgrid">
          {DROPS_HEAD.map((h, i) => {
            const k = h[0],
              v = f[k] == null ? '' : f[k];
            if (h[2] === 'wo')
              return (
                <div key={i} className="field">
                  <label>{h[1]}</label>
                  {wofPickHtml(v, 'drops-' + k)}
                </div>
              );
            if (h[2] === 'ro') return <Fragment key={i}>{wofWoBox(h[1], v, 'drops-' + k)}</Fragment>;
            return (
              <div key={i} className="field">
                <label>{h[1]}</label>
                <input
                  type={h[2] === 'date' ? 'date' : undefined}
                  id={`drops-${k}`}
                  defaultValue={str(v)}
                  onInput={(event) => dropsSet(str(k), event.currentTarget.value)}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
/* The tick that sends a line to Appendix B. It is the survey's own
   column, not a second table, so there is one place a fault is written
   down and one place it can be corrected. */
export function dropsFailSet(key, i, on) {
  const b = irtF(dropsPart(key));
  if (!b.rows[i]) b.rows[i] = {};
  if (on) b.rows[i]._failed = true;
  else delete b.rows[i]._failed;
  irSave();
  render();
}
export function dropsFailHtml(key) {
  const t = dropsPart(key);
  if (!t) return '';
  const rows = irtF(t).rows || [];
  return (
    <div className="card-b" style={{ paddingTop: '0' }}>
      <div className="hint" style={{ marginBottom: '6px' }}>
        Tick a line that failed — it goes on Appendix B with its photograph.
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
        {rows.map((r, i) =>
          irtRowFilled(r) ? (
            <label
              key={i}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}
            >
              <input
                type="checkbox"
                defaultChecked={!!r._failed}
                onChange={(event) => dropsFailSet(str(key), i, event.currentTarget.checked)}
              />
              {'Line '}
              {i + 1}
              {r.descr ? (
                <>
                  {' — '}
                  {String(r.descr).slice(0, 40)}
                </>
              ) : null}
            </label>
          ) : null,
        )}
        {rows.some(irtRowFilled) ? null : <span className="hint">Nothing written on this sheet yet.</span>}
      </div>
    </div>
  );
}
/* Appendix B, shown rather than offered. */
export function dropsAppBHtml() {
  const t = dropsPart('FIO');
  if (!t) return '';
  const rows = dropsFailed(),
    cols = irtCols(t).filter((c) => c[0] !== 'sno');
  return (
    <div className="card">
      <div className="card-h">
        Appendix B — Failed Items Observation
        <span className="sp" />
        <span className="hint" style={{ fontWeight: '400' }}>
          {rows.length}
          {' failed line'}
          {rows.length === 1 ? null : 's'}
        </span>
      </div>
      <div className="card-b">
        <div className="hint" style={{ marginBottom: '8px' }}>
          Not typed: these are the lines ticked as failed above. Correct them where they were written.
        </div>
        {rows.length ? (
          <div className="tblwrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: '34px' }}>#</th>
                  {cols.map((c, i) => (
                    <th key={i}>{c[1]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td className="num">{i + 1}</td>
                    {cols.map((c, i) => (
                      <td key={i}>{r[c[0]] || ''}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">No line has been ticked as failed, so Appendix B does not print.</div>
        )}
      </div>
    </div>
  );
}
export function dropsCardHtml() {
  if (!dropsOn()) return '';
  dropsSync();
  const sheet = (key, title) => {
    const t = dropsPart(key);
    if (!t) return '';
    return (
      <>
        <div className="hint" style={{ margin: '14px 0 4px', fontWeight: '600' }}>
          {title}
        </div>
        {irtRowsHtml(t)}
        {key === 'DSM' || key === 'DSB' ? dropsFailHtml(key) : null}
      </>
    );
  };
  return (
    <>
      {dropsHeadHtml()}
      {sheet('DSM', 'Mast')}
      {sheet('DSB', 'Monkey Board')}
      {dropsAppBHtml()}
      {sheet('FID', 'Appendix D — Failed Items List')}
      <div className="hint" style={{ margin: '10px 0 0' }}>
        The PDF carries only the sheets that have lines on them, in one file.
      </div>
    </>
  );
}
export let IRT_FORM_LIST;
/* ---- certified template sheets, one engine, one descriptor per form ------
   FM-IR-06, FM-IR-11 and FM-IR-70 print from the same code. Each sheet's
   rules, printed labels and grey bands above were read off the certified PDF
   by pairing a blank (every field typed with the word "input") against a
   filled copy; the descriptor says where this form's own values, ticks, grid
   rows and totals belong. Another certified form is a descriptor, not a new
   builder — which is how the rest of the 90-odd formats get added.

   House style, same as FM-IR-07 and FM-IR-12: no separate photographs card.
   Each inspected item carries its own picture, and a picture gets a page of
   its own, stretched across the full width of the grid so it stays readable
   when the client zooms in. */
/* ---- a value set into the cell the sheet rules for it ------------------
   Where that cell ends is not written down anywhere: it is the distance to
   the next vertical rule that crosses this line, or to the next piece of the
   sheet's own wording on it, whichever comes first. Both are in the tables
   the sheets are drawn from, so neither is measured by hand.

   Used by every sheet in the system: the two NDT reports, which are drawn by
   hand, and the certified sheets, which are drawn from a descriptor. */
export function twxOf(s, size, bold) {
  s = String(s == null ? '' : s);
  const w = bold ? PDF_W_B : PDF_W_N;
  let t = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    t += c >= 32 && c <= 126 ? w[c - 32] : 500;
  }
  return (t * size) / 1000;
}
export function cellEdge(x, y, size, linesV, statics, dir, dflt) {
  let edge = dflt;
  const top = y + size * 0.78;
  const nearer = (a, b) => (dir > 0 ? a < b : a > b);
  /* A value often begins all but on the left-hand rule of its own cell -
     the blank's own starting point is a measured glyph edge and can land a
     hair either side of it - and that rule is exactly the bound being
     looked for. So on the left a rule a point past the value still counts.
     On the right a rule at the value's own x would leave no cell at all, so
     a couple of points of clearance are wanted there. */
  const past = (vx) => (dir > 0 ? vx > x + 2 : vx < x + 1);
  linesV.forEach(([vx, y1, y2]) => {
    if (nearer(vx, edge) && past(vx) && y1 < top && y2 > y) edge = vx;
  });
  statics.forEach(([sx, sy, txt, ssz, sb]) => {
    if (Math.abs(sy - y) >= size * 0.9) return;
    // a label to the left ends where its last letter does
    const at = dir > 0 ? sx : sx + twxOf(txt, ssz, sb);
    if (nearer(at, edge) && past(at)) edge = at;
  });
  return edge;
}
export function cellW(x, y, size, linesV, statics, pageW) {
  return Math.max(12, cellEdge(x, y, size, linesV, statics, 1, pageW - 26) - x - 3);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  IRT_FORM_LIST = [
    IRT_DC,
    IRT_HW,
    IRT_NM,
    IRT_TB,
    IRT_CT,
    IRT_C16,
    IRT_C17,
    IRT_C60,
    IRT_EC,
    IRT_PW,
    IRT_DPT,
    IRT_LP,
    IRT_LG,
    IRT_S13,
    IRT_O21,
    IRT_C22,
    IRT_O23,
    IRT_J24,
    IRT_R25,
    IRT_M26,
    IRT_G27,
    IRT_G28,
    IRT_S29,
    IRT_B30,
    IRT_O31,
    IRT_M32,
    IRT_G33,
    IRT_G34,
    IRT_G45,
    IRT_P46,
    IRT_E47,
    IRT_H48,
    IRT_W49,
    IRT_R50,
    IRT_S51,
    IRT_F52,
    IRT_K53,
    IRT_C54,
    IRT_W55,
    IRT_L56,
    IRT_W57,
    IRT_B58,
    IRT_F59,
    IRT_P61,
    IRT_J62,
    IRT_X63,
    IRT_W35,
    IRT_T36,
    IRT_M37,
    IRT_S38,
    IRT_R39,
    IRT_Q40,
    IRT_Q41,
    IRT_L42,
    IRT_F43,
    IRT_B44,
    IRT_N18,
    IRT_H10,
    IRT_DSM,
    IRT_DSB,
    IRT_FIO,
    IRT_FID,
    IRT_U14,
    IRT_J68,
    IRT_DCL,
    IRT_SB1,
    IRT_MA1,
    IRT_DV,
  ];
}
