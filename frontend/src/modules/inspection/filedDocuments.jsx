import { Fragment } from 'react';
import { startDisabled, str } from '../../ui/dom.js';
import {
  irtImportMte,
  irtRowAdd,
  irtRowDel,
  irtRowImg,
  irtRowImgDel,
  irtRowPicDel,
  irtSet,
  irtSetCons,
  irtSetEq,
  irtSetLimit,
  irtSetMark,
  irtSetOpt,
  irtSetRow,
  irtSetSum,
} from './signatures.jsx';
import { IRT_SIGN_NAMES } from './printData.js';
import { esc, lsSet, toast, uid } from '../core/storage.jsx';
import { attPanelSrv, attSize } from '../core/attachments.jsx';
import { IR } from './reportSchemas.jsx';
import { irInspName } from './report.jsx';
import {
  IRT_MARKS,
  irtCertNo,
  irtCols,
  irtConsMax,
  irtEqCols,
  irtEqMax,
  irtF,
  irtFor,
  irtOff,
  irtPages,
  irtPerPage,
  irtPhotoHtml,
  irtRowMaxPics,
  irtRowPics,
  irtTickOn,
} from './signatures.jsx';
import { IR_LIB } from './equipmentPicker.jsx';
import { obEnqueue, obFileKey } from '../core/outbox.js';
import { WOF_KEYS } from './workOrderFill.js';
import { wofOwns, wofPickHtml, wofWoBox } from './allocation.jsx';
import { render } from '../core/router.jsx';

/* ---- a document filed with the report ------------------------------------
   Some reports are filed with a document of their own - a mill certificate,
   a third party's report. It is not merged into the printed sheet: this
   engine writes its own pages and cannot embed another PDF. It is kept with
   the record on the server, beside the report, so whoever opens the report
   can open it too.

   A report that has not been filed yet has no record to hang a file on, so
   what is picked is held here and sent up the moment filing gives it an id.
   A File cannot survive a reload, so nothing is held longer than that. */
export let IRT_PENDING = { type: '', files: [] };
export const IRT_FILE_MAX = 15 * 1048576;
/* What is waiting for THIS report. A document picked on one sheet and left
   unfiled used to go out with whatever was printed next, with no card on
   screen to show it was there; it is owned by the report it was picked for
   and invisible to every other. */
export function irtPendingFiles() {
  const t = irtFor();
  return t && t.attach && IRT_PENDING.type === IR.type ? IRT_PENDING.files : [];
}
export function irtPendingClear() {
  IRT_PENDING = { type: '', files: [] };
}
export function irtFilePick(list) {
  const t = irtFor();
  if (!t || !t.attach) return; // this sheet asks for none
  if (IRT_PENDING.type !== IR.type) IRT_PENDING = { type: IR.type, files: [] };
  Array.from(list || []).forEach((f) => {
    if (f.size > IRT_FILE_MAX) {
      toast('"' + f.name + '" is larger than 15 MB — attach a smaller copy.', 'err');
      return;
    }
    IRT_PENDING.files.push(f);
  });
  render();
}
export function irtFileDrop(i) {
  irtPendingFiles().splice(i, 1);
  render();
}
/* Filing has given the report an id, so whatever was waiting can go up. The
   queue is emptied either way: the form is cleared straight after, and a file
   left in it would end up on whatever report is typed next. */
/* Sends the documents that were waiting. The caller takes them off the
   queue before filing starts, so a report that fails to reach the server
   cannot leave its document behind for the next one. */
/* A File from a form input cannot be stored and cannot wait: it is a
   handle on something the page is holding, and it is gone on reload. So the
   bytes are read out and kept in the store beside the job that will send
   them. */
export function irtQueueFile(recId, file) {
  const jobId = uid();
  const r = new FileReader();
  return new Promise((done) => {
    r.onload = () => {
      lsSet(obFileKey(jobId), { name: file.name, type: file.type, data: r.result });
      obEnqueue({ id: jobId, kind: 'file', module: IR_LIB, recId, fileName: file.name });
      done();
    };
    r.onerror = () => {
      toast('Could not read "' + file.name + '" \u2014 attach it again from Saved Reports.', 'err');
      done();
    };
    r.readAsDataURL(file);
  });
}
/* irtFlushFiles used to upload a report's documents here, in the .then() of
   the report's own push - which is why, offline, they were cleared off the
   card and never sent. The queue carries them now (irtQueueFile), and this
   is gone rather than left lying about for someone to call again. */
export function irtAttachHtml(t) {
  if (!t.attach) return '';
  /* A report already in the library has somewhere to keep a file, so it is
     given the register's own panel - the server-backed one by name, not
     attPanel(): that picks between the server and this browser by looking the
     module up in SERVER_MODS, and the report library is not in it. Its
     records sync by their own path, but its files are on the server like
     everyone else's, and the browser-storage panel would show none of them. */
  if (IR.id) return attPanelSrv(IR_LIB, IR.id);
  const waiting = irtPendingFiles();
  const staged = waiting.map((f, i) => (
    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0' }}>
      {'📎 '}
      {f.name} <span className="hint">({attSize(f.size)})</span>
      <button className="btn ghost small" style={{ color: '#b42318' }} onClick={() => irtFileDrop(i)}>
        Remove
      </button>
    </div>
  ));
  return (
    <div className="card no-print">
      <div className="card-h">
        Attached document
        <span className="sp" />
        <span className="hint" style={{ fontWeight: '400' }}>
          {waiting.length ? waiting.length + ' waiting to be filed' : 'none yet'}
        </span>
      </div>
      <div className="card-b">
        <div className="dropzone" onClick={() => document.getElementById('irt-att').click()}>
          <b>Click to attach a PDF</b>
          {' — filed with the report, not printed into it (max 15 MB)'}
        </div>
        <input
          type="file"
          id="irt-att"
          multiple
          accept="application/pdf,.pdf"
          style={{ display: 'none' }}
          onChange={(event) => {
            irtFilePick(event.currentTarget.files);
            event.currentTarget.value = '';
          }}
        />
        {staged.length ? (
          staged
        ) : (
          <div className="hint" style={{ marginTop: '8px' }}>
            Nothing attached yet.
          </div>
        )}
        <div className="hint" style={{ marginTop: '8px' }}>
          It goes up when the report is filed. To add or remove one afterwards, open the report from Saved Reports.
        </div>
      </div>
    </div>
  );
}
/* Which location and sub location this sheet currently names, whichever
   of its keys it happens to use for them. */
// a sheet that rules neither of these is not asked for them
// a sheet filled from the M&TE card is not asked for it twice
/* What this group of boxes is about. Most of these sheets are magnetic
      particle inspection; the two penetrant sheets are not, and said so on
      the card only for one of them. A sheet that names its own title still
      wins. */
// a fixed multi-page form asks its later pages' questions in sections of
// their own, so the card reads in the order the sheet is printed
export function irtCardHtml() {
  const t = irtFor();
  if (!t) return '';
  const b = irtF(t);
  const fld = (f) => {
    const k = f[0];
    /* The sheet's signature box is not typed in - the signature prints
       there - and its name box is whoever signs: the Inspector, or the
       person picked as Reviewed by. Shown, so the card says what the
       sheet will. A name box with nobody picked yet is typed as before. */
    const as = (IRT_SIGN_NAMES[t.key] || {})[k];
    if (as === 'off') return '';
    if (as) {
      const p = as === 'rev' ? IR.fields.rev_by : IR.fields.insp || irInspName();
      if (p)
        return (
          <div className="field autofill">
            <label>{f[1]}</label>
            <input defaultValue={str(p)} readOnly title={as === 'rev' ? 'Reviewed by, above' : 'The Inspector, above'} />
          </div>
        );
    }
    /* The work order, and the four boxes it answers - see wofOwns. The
       work order is picked and the rest are shown, whichever of the
       sixty-eight descriptors rules them. irRecHeader reads the same
       keys. */
    if (WOF_KEYS.wo.indexOf(k) >= 0)
      return (
        <div className="field">
          <label>{f[1]}</label>
          {wofPickHtml(b.f[k] || '', 'irt-' + k)}
        </div>
      );
    if (wofOwns(k) || f[5] === 'customer') return wofWoBox(f[1], b.f[k], 'irt-' + k);
    /* A box the sheet rules a dozen lines deep is written in as a dozen
       lines, not squeezed into one. */
    if (f[5] === 'wrap')
      return (
        <div className="field" style={{ gridColumn: '1/-1' }}>
          <label>{f[1]}</label>
          <textarea
            defaultValue={b.f[k] || ''}
            rows={Math.min(8, Math.max(3, f[9] || 3))}
            style={{ width: '100%', resize: 'vertical' }}
            onInput={(event) => irtSet(str(k), event.currentTarget.value)}
          />
        </div>
      );
    return (
      <div className="field">
        <label>{f[1]}</label>
        <input
          type={f[5] === 'date' ? 'date' : undefined}
          defaultValue={b.f[k] || ''}
          onInput={(event) => irtSet(str(k), event.currentTarget.value)}
        />
      </div>
    );
  };
  /* One box per inspected item. The sheet's legend is the list of what may
     go in it, so the card offers exactly that and nothing else - typing an
     "X5" into a box the form does not know is how a report stops meaning
     anything. */
  const mfld = (m) => (
    <div className="field">
      <label>{m[1]}</label>
      <select onChange={(event) => irtSetMark(str(m[0]), event.currentTarget.value)}>
        {IRT_MARKS.map((o, i) => (
          <option key={i} value={str(o[0])} selected={(b.marks[m[0]] || '') === o[0]}>
            {o[1]}
          </option>
        ))}
      </select>
    </div>
  );
  const marksOf = (ms) => (
    <div className="fgrid">
      {(ms || []).map((x, i) => (
        <Fragment key={i}>{mfld(x, i)}</Fragment>
      ))}
    </div>
  );
  const cfld = (c) => (
    <div className="field">
      <label>{c[1]}</label>
      <input defaultValue={b.f[c[0]] || ''} onInput={(event) => irtSet(str(c[0]), event.currentTarget.value)} />
    </div>
  );
  const sec = (title, body) => (
    <>
      <div className="hint" style={{ margin: '12px 0 6px' }}>
        {title}
      </div>
      {body}
    </>
  );

  // Magnetising / penetrant options: the sheet ticks one box per line, so the
  // entry form offers exactly those boxes and nothing else.
  const tkfld = (tk) => {
    // a line that takes more than one says so, and says so on the card
    const many = tk[6] === 'many';
    return (
      <div className="field">
        <label>
          {tk[1]}
          {many ? (
            <>
              {' '}
              <span className="hint" style={{ fontWeight: '400' }}>
                — tick as many as apply
              </span>
            </>
          ) : null}
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {tk[3].map((o, i) => (
            <button
              key={i}
              className={`btn small${irtTickOn(b, tk[0], o[0]) ? '' : ' ghost'}`}
              onClick={() => window[many ? 'irtToggleTick' : 'irtSetTick'](str(tk[0]), str(o[0]))}
            >
              {irtTickOn(b, tk[0], o[0]) ? '✓ ' : null}
              {o[0]}
            </button>
          ))}
        </div>
      </div>
    );
  };
  const ticks = (
    <div className="fgrid">
      {t.ticks.map((x, i) => (
        <Fragment key={i}>{tkfld(x, i)}</Fragment>
      ))}
    </div>
  );

  // Measuring & test equipment — as many slots as the sheet prints
  const eqMax = irtEqMax(t),
    fixed = t.eq.fixed;
  const eqCols = irtEqCols(t);
  const eq = (
    <>
      <div className="tblwrap">
        <table>
          <thead>
            <tr>
              <th style={{ width: '34px' }}>#</th>
              {t.eq.names ? <th>Line</th> : null}
              {eqCols.map((c, i) => (
                <th key={i}>{c[1]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: eqMax }, (_, i) => {
              const r = b.eq[i] || {};
              return (
                <tr key={i}>
                  <td className="num">{i + 1}</td>
                  {t.eq.names ? (
                    <td>
                      <b>{t.eq.names[i]}</b>
                    </td>
                  ) : null}
                  {eqCols.map((c, ci) => (
                    <td key={ci}>
                      {fixed && ci === 0 ? (
                        <b>{fixed[i]}</b>
                      ) : (
                        <input
                          type={c[2] === 'date' ? 'date' : undefined}
                          style={{ width: '100%' }}
                          defaultValue={r[c[0]] || ''}
                          onInput={(event) => irtSetEq(i, str(c[0]), event.currentTarget.value)}
                        />
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {fixed ? null : (
        <div className="hint" style={{ marginTop: '6px' }}>
          The sheet prints slots 1–{eqMax / 2}
          {' down the left column and the rest down the right.'}
        </div>
      )}
    </>
  );

  // Consumable traceability
  const cn = t.cons.names,
    ccols = t.cons.cols.filter((c) => c[0] !== 'consumable');
  const cons = (
    <div className="tblwrap">
      <table>
        <thead>
          <tr>
            <th style={{ width: '34px' }}>#</th>
            <th>Consumable</th>
            {ccols.map((c, i) => (
              <th key={i}>{c[1]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: irtConsMax(t) }, (_, i) => {
            const r = b.cons[i] || {};
            return (
              <tr key={i}>
                <td className="num">{i + 1}</td>
                <td>
                  {cn ? (
                    <b>{cn[i]}</b>
                  ) : (
                    <input
                      style={{ width: '100%' }}
                      defaultValue={r.consumable || ''}
                      onInput={(event) => irtSetCons(i, 'consumable', event.currentTarget.value)}
                      placeholder="ink / contrast / fluorescent"
                    />
                  )}
                </td>
                {ccols.map((c, n) => (
                  <td key={n}>
                    <input
                      type={/expiry/i.test(c[0]) ? 'date' : undefined}
                      style={{ width: '100%' }}
                      defaultValue={r[c[0]] || ''}
                      onInput={(event) => irtSetCons(i, str(c[0]), event.currentTarget.value)}
                    />
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  // Summary of inspection
  const summary = (
    <div className="fgrid">
      {t.sum.map((s, i) => (
        <div key={i} className="field">
          <label>{s[1]}</label>
          <input
            className="num"
            defaultValue={b.sum[s[0]] || ''}
            onInput={(event) => irtSetSum(str(s[0]), event.currentTarget.value)}
          />
        </div>
      ))}
    </div>
  );

  const limits = !t.limits ? (
    ''
  ) : (
    <>
      {(t.limits || []).map((L, i) => (
        <Fragment key={i}>
          <div className="hint" style={{ margin: '12px 0 6px' }}>
            {L.label}
          </div>
          <div className="tblwrap">
            <table>
              <thead>
                <tr>
                  {(t.limitCols || []).map((k, i) => {
                    const c = t.cols.find((c) => c[0] === k);
                    return <th key={i}>{c ? c[1] : k}</th>;
                  })}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {(t.limitCols || []).map((k, i) => (
                    <td key={i}>
                      <input
                        style={{ width: '100%', minWidth: '62px' }}
                        defaultValue={(b[L.key] || {})[k] || ''}
                        onInput={(event) => irtSetLimit(str(L.key), str(k), event.currentTarget.value)}
                      />
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </Fragment>
      ))}
      <div className="hint" style={{ marginTop: '6px' }}>
        These lines print above and below the item, exactly as the certified sheet rules them.
      </div>
    </>
  );
  // fields above the item grid are the report header, those below it are its
  // notes; a sheet with no grid of its own has only a header
  const split = t.rowY.length ? t.rowY[0] : -1;
  const hdr = t.fields.filter((f) => f[3] > split);
  const foot = t.fields.filter((f) => f[3] <= split);
  return (
    <>
      <div className="card">
        <div className="card-h">
          {t.code}
          {' template fields '}
          <span className="hint" style={{ fontWeight: '400' }}>
            — printed onto the certified sheet
          </span>
        </div>
        <div className="card-b">
          <div className="fgrid">
            <div className="field">
              <label>Certificate No (auto)</label>
              <input defaultValue={str(irtCertNo(t))} disabled />
            </div>
          </div>
          {sec(
            'Report header',
            <div className="fgrid">
              {hdr.map((x, i) => (
                <Fragment key={i}>{fld(x, i)}</Fragment>
              ))}
            </div>,
          )}
          {eqMax && !t.eq.shared
            ? sec(
                'Measuring & test equipment',
                <>
                  <div style={{ margin: '0 0 6px' }}>
                    <button className="btn ghost small" onClick={() => irtImportMte()}>
                      {'↓ Import from M&TE register'}
                    </button>
                  </div>
                  {eq}
                </>,
              )
            : null}
          {irtConsMax(t) ? sec('Consumable traceability', cons) : null}
          {t.ticks.length
            ? sec(
                t.tickTitle || (t.key === 'NM' || t.key === 'DPT' ? 'Dye penetrant testing' : 'Magnetic particle inspection'),
                ticks,
              )
            : null}
          {(t.marks || []).length ? sec('Inspected items', marksOf(t.marks)) : null}
          {t.centred.length
            ? sec(
                'Process detail',
                <div className="fgrid">
                  {t.centred.map((x, i) => (
                    <Fragment key={i}>{cfld(x, i)}</Fragment>
                  ))}
                </div>,
              )
            : null}
          {foot.length
            ? sec(
                'Notes',
                <div className="fgrid">
                  {foot.map((x, i) => (
                    <Fragment key={i}>{fld(x, i)}</Fragment>
                  ))}
                </div>,
              )
            : null}
          {(t.more || []).map((m, i) => {
            const head = m.title || 'Page ' + (i + 2);
            return (
              <Fragment key={i}>
                {(m.marks || []).length ? sec(head + ' \u2014 inspected items', marksOf(m.marks)) : null}
                {(m.ticks || []).length
                  ? sec(
                      head + ' \u2014 boxes',
                      <div className="fgrid">
                        {m.ticks.map((x, i) => (
                          <Fragment key={i}>{tkfld(x, i)}</Fragment>
                        ))}
                      </div>,
                    )
                  : null}
                {m.fields.length
                  ? sec(
                      head,
                      <div className="fgrid">
                        {m.fields.map((x, i) => (
                          <Fragment key={i}>{fld(x, i)}</Fragment>
                        ))}
                      </div>,
                    )
                  : null}
              </Fragment>
            );
          })}
          {limits}
          {t.sum.length ? sec('Summary of inspection', summary) : null}
        </div>
      </div>
      {irtRowsHtml(t)}
      {irtPhotoHtml(t)}
      {irtAttachHtml(t)}
    </>
  );
}
/* The results grid, one line per inspected item, each with its own picture. */
// read, not filled in: one line is one certificate, and this is its number
export function irtRowsHtml(t) {
  if (!t.cols.length) return ''; // a sheet with no item grid of its own
  const b = irtF(t),
    rows = b.rows,
    cols = irtCols(t).filter((c) => c[0] !== 'sno');
  const maxPics = irtRowMaxPics(t);
  const numbered = t.cols.length && t.cols[0][0] === 'sno'; // some sheets rule no S.No column
  const optBoxes = (t.optional || []).map((o, i) => (
    <label key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginRight: '14px', fontWeight: '400' }}>
      <input
        type="checkbox"
        defaultChecked={!!irtOff(t, o.key)}
        onChange={(event) => irtSetOpt(str(o.key), event.currentTarget.checked, str(t.key))}
      />
      {o.label}
    </label>
  ));
  /* What it says instead of refusing: how many lines there are, and how
     many sheets of paper that comes to. Worked out by the same function
     the printing uses, so it cannot say one thing and print another. */
  const np = irtPages(t).length,
    per = irtPerPage(t);
  return (
    <div className="card">
      <div className="card-h">
        Inspection results
        <span className="sp" />
        <span className="hint" style={{ fontWeight: '400', marginRight: '8px' }}>
          {rows.length}
          {' line'}
          {rows.length === 1 ? null : 's'}
          {' — '}
          {np > 1 ? np + ' pages, ' + per + ' to a page' : 'one page, room for ' + per}
        </span>
      </div>
      <div className="card-b">
        {optBoxes.length ? <div style={{ marginBottom: '10px' }}>{optBoxes}</div> : null}
        <div className="tblwrap">
          <table>
            <thead>
              <tr>
                {t.perCert ? <th style={{ width: '150px' }}>Certificate No</th> : null}
                {numbered ? <th style={{ width: '34px' }}>S.No</th> : null}
                {cols.map((c, i) => (
                  <th key={i}>{c[1]}</th>
                ))}
                <th className="no-print" style={{ width: '118px' }}>
                  Image
                </th>
                <th className="no-print" style={{ width: '30px' }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {t.perCert ? (
                    <td>
                      <input style={{ width: '100%' }} defaultValue={str(irtCertNo(t, i))} disabled />
                    </td>
                  ) : null}
                  {numbered ? <td className="num">{i + 1}</td> : null}
                  {cols.map((c, n) =>
                    c[5] === 'check' ? (
                      <td key={n} style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          defaultChecked={!!r[c[0]]}
                          onChange={(event) => irtSetRow(i, str(c[0]), event.currentTarget.checked ? 'YES' : '', str(t.key))}
                        />
                      </td>
                    ) : (
                      <td key={n}>
                        <input
                          type={c[5] === 'date' ? 'date' : undefined}
                          style={{ width: '100%', minWidth: '62px' }}
                          defaultValue={r[c[0]] || ''}
                          onInput={(event) => irtSetRow(i, str(c[0]), event.currentTarget.value, str(t.key))}
                        />
                      </td>
                    ),
                  )}
                  <td className="no-print" style={{ whiteSpace: 'nowrap' }}>
                    {maxPics > 1 ? (
                      <>
                        {irtRowPics(r).length ? (
                          <>
                            <span className="pill b">
                              {irtRowPics(r).length}/{maxPics}
                            </span>{' '}
                          </>
                        ) : null}
                        {irtRowPics(r).map((src, k) => (
                          <Fragment key={k}>
                            <img
                              src={src}
                              alt=""
                              style={{ height: '24px', borderRadius: '3px', marginRight: '3px', verticalAlign: 'middle' }}
                            />
                            <button className="del" title="Remove" onClick={() => irtRowPicDel(i, k, str(t.key))}>
                              ⌫
                            </button>
                          </Fragment>
                        ))}
                        <button
                          className="btn ghost small"
                          onClick={() => document.getElementById(`irt-img-${str(i)}`).click()}
                          ref={irtRowPics(r).length >= maxPics ? startDisabled : undefined}
                        >
                          ▣ Add
                        </button>
                        <input
                          type="file"
                          id={`irt-img-${i}`}
                          accept="image/*"
                          multiple
                          style={{ display: 'none' }}
                          onChange={(event) => irtRowImg(i, event.currentTarget.files, str(t.key))}
                        />
                      </>
                    ) : (
                      <>
                        {r.img ? (
                          <img
                            src={r.img}
                            alt={`line ${i + 1}`}
                            style={{
                              height: '26px',
                              border: '1px solid var(--line)',
                              borderRadius: '3px',
                              verticalAlign: 'middle',
                            }}
                          />
                        ) : null}
                        <button className="btn ghost small" onClick={() => document.getElementById(`irt-img-${str(i)}`).click()}>
                          {'▣ '}
                          {r.img ? 'Replace' : 'Add'}
                        </button>
                        <input
                          type="file"
                          id={`irt-img-${i}`}
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(event) => irtRowImg(i, event.currentTarget.files, str(t.key))}
                        />
                        {r.img ? (
                          <button className="del" title="Remove image" onClick={() => irtRowImgDel(i, str(t.key))}>
                            ⌫
                          </button>
                        ) : null}
                      </>
                    )}
                  </td>
                  <td className="no-print">
                    <button className="del" onClick={() => irtRowDel(i, str(t.key))}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ marginTop: '8px' }}>
          <button className="btn small" onClick={() => irtRowAdd(str(t.key))}>
            + Add line
          </button>
        </div>
        <div className="hint" style={{ marginTop: '6px' }}>
          {t.photoCells
            ? 'A line’s picture goes into the next free box of the ' +
              t.photoCells.length +
              ' the sheet rules for pictures; the rest stay empty.'
            : 'A line with a picture gets a page of its own, with the picture ' + 'stretched across the full width of the grid.'}
        </div>
      </div>
    </div>
  );
}
