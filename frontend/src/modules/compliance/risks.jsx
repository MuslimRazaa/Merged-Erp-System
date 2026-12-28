import { Fragment } from 'react';
import { show } from '../../ui/show.jsx';
import { closeModal, esc, openModal, toast, today } from '../core/storage.jsx';
import { MODULES } from '../core/modules.jsx';
import { api, modKey } from '../core/auth.js';
import { coll, collSet } from '../crm/services.jsx';
import { REC_AT, isSrv } from '../core/records.jsx';
import { fieldInput } from '../core/searchSelect.jsx';
import { reqFieldMissingLabel } from '../core/moduleScreen.jsx';
import { delRec, pillCls, renderListOnly } from '../core/recordModals.jsx';

/* ---------------- Compliance > Risk & Opportunity: View / Edit modal ----------------
   One modal, two modes: View (the record laid out, with its Likelihood x
   Severity rating on a 5 x 5 matrix) and Edit (the same fields as the form
   above, saved straight to the server). Opened from the list's 👁 / ✎. */
export let RK_ID = null,
  RK_MODE = 'view';
// 'Both' is the old name of 'Risk & Opportunity' (renamed on the server; read here too).
export function riskTypeName(t) {
  return t === 'Both' ? 'Risk & Opportunity' : t;
}
export function riskTypeCls(t) {
  t = riskTypeName(t);
  return t === 'Risk' ? 'risk' : t === 'Opportunity' ? 'opp' : t === 'Risk & Opportunity' ? 'both' : 'none';
}
export function riskTypePill(t) {
  return (
    <span className={`rk-type ${riskTypeCls(t)}`}>
      <i />
      {riskTypeName(t) || 'Not set'}
    </span>
  );
}
export function riskNum(v) {
  const n = parseInt(String(v || ''), 10);
  return n >= 1 && n <= 5 ? n : 0;
}
/* The company's 5+5 risk matrix: score = Likelihood + Severity (2-10), banded
   and coloured exactly as on the QHSE sheet - white 2, grey 3-4, blue 5-6,
   yellow 7-8, red 9-10. Opportunities are rated on the same matrix. */
export const RISK_LIKE = [
  ['Rare', 'Never heard of in Industry'],
  ['Unlikely', 'Has occurred in Industry but not in UEG'],
  ['Possible', 'Similar event has occurred or is likely to occur in UEG'],
  ['Likely', 'Similar event has occurred or is likely to occur several times in ten years, in the organization'],
  ['Almost Certain', 'Similar event occurred or is likely to occur several times in a year in the organization'],
];
export const RISK_SEV = ['Minor', 'Moderate', 'Serious', 'Major', 'Critical'];
export const RISK_SEV_BG = ['#FFFFFF', '#A6A6A6', '#00B0F0', '#FFFF66', '#FF0000'];
export const RISK_BANDS = [
  { max: 2, bg: '#FFFFFF', fg: '#1F2937', ink: '#667085', name: 'Very low' },
  { max: 4, bg: '#BFBFBF', fg: '#1F2937', ink: '#4B5563', name: 'Low' },
  { max: 6, bg: '#00B0F0', fg: '#0B2540', ink: '#0284C7', name: 'Medium' },
  { max: 8, bg: '#FFFF66', fg: '#3F3A00', ink: '#A16207', name: 'High' },
  { max: 10, bg: '#FF3300', fg: '#111111', ink: '#D92D20', name: 'Very high' },
];
export function riskBand(n) {
  return RISK_BANDS.find((b) => n <= b.max) || RISK_BANDS[4];
}
// A stored Severity read by its number, in the company's names ("2 - Minor" saved
// before the 5+5 names reads "2 - Moderate").
export function riskSevLabel(v) {
  const n = riskNum(v);
  return n ? n + ' - ' + RISK_SEV[n - 1] : v || '';
}
export function riskRating(r) {
  const l = riskNum(r.like),
    s = riskNum(r.sev);
  if (!l || !s) return null;
  const n = l + s,
    b = riskBand(n);
  return { n, l, s, lvl: b.name, col: b.bg, fg: b.fg, ink: b.ink };
}
export function riskMatrix(rt) {
  const cell = (lk, sv) => {
    const n = lk + sv,
      b = riskBand(n),
      on = rt && rt.l === lk && rt.s === sv;
    return (
      <td
        className={on ? 'on' : rt ? 'dim' : ''}
        style={{ background: b.bg, color: b.fg }}
        title={`Likelihood ${lk} (${RISK_LIKE[lk - 1][0]}) + Severity ${sv} (${RISK_SEV[sv - 1]}) = ${n} · ${b.name}`}
      >
        {n}
      </td>
    );
  };
  return (
    <>
      <div className="rk-mx-wrap">
        <table className="rk-mx">
          <thead>
            <tr>
              <th className="rk-mx-corner">Likelihood</th>
              {RISK_LIKE.map((x, i) => (
                <th key={i} className={`rk-mx-lh${rt && rt.l === i + 1 ? ' sel' : ''}`}>
                  <b>{i + 1}</b>
                  <span>{x[0]}</span>
                </th>
              ))}
            </tr>
            <tr>
              <th className="rk-mx-sevh">Severity / Impact Level</th>
              {RISK_LIKE.map((x, i) => (
                <th key={i} className={`rk-mx-ld${rt && rt.l === i + 1 ? ' sel' : ''}`}>
                  {x[1]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[5, 4, 3, 2, 1].map((sv, i) => (
              <tr key={i}>
                <th className={`rk-mx-sv${rt && rt.s === sv ? ' sel' : ''}`} style={{ background: RISK_SEV_BG[sv - 1] }}>
                  <b>{sv}</b>
                  {RISK_SEV[sv - 1]}
                </th>
                {[1, 2, 3, 4, 5].map((lk, i) => (
                  <Fragment key={i}>{cell(lk, sv)}</Fragment>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="rk-mx-legend">
        {RISK_BANDS.map((b, i) => (
          <span key={i}>
            <i style={{ background: b.bg }} />
            {i ? RISK_BANDS[i - 1].max + 1 + '–' : null}
            {b.max} {b.name}
          </span>
        ))}
      </div>
    </>
  );
}
export function riskScoreHtml(r, style) {
  const rt = riskRating(r);
  if (!rt)
    return (
      <div className="rk-score" style={style}>
        <div className="rk-num" style={{ background: '#CBD0DC', color: '#fff' }}>
          —<small>SCORE</small>
        </div>
        <div>
          <div className="rk-lvl" style={{ color: 'var(--faint,#98A2B3)' }}>
            Not rated
          </div>
          <div className="rk-sub">Pick a Likelihood and a Severity</div>
        </div>
      </div>
    );
  return (
    <div className="rk-score" style={style}>
      <div className="rk-num" style={{ background: rt.col, color: rt.ink, border: '1px solid rgba(16,24,40,.12)' }}>
        <span style={{ color: rt.fg }}>{rt.n}</span>
        <small style={{ color: rt.fg }}>/ 10</small>
      </div>
      <div>
        <div className="rk-lvl" style={{ color: rt.ink }}>
          {rt.lvl}
        </div>
        <div className="rk-sub">
          {'Likelihood '}
          {rt.l}
          {' ('}
          {RISK_LIKE[rt.l - 1][0]}
          {') + Severity '}
          {rt.s}
          {' ('}
          {RISK_SEV[rt.s - 1]})
        </div>
      </div>
    </div>
  );
}
export function riskDue(ymd) {
  if (!ymd) return '';
  const t = today();
  if (ymd < t) return <span className="rk-due over">Overdue</span>;
  const d = Math.round((new Date(ymd + 'T00:00:00') - new Date(t + 'T00:00:00')) / 86400000);
  return d <= 14 ? (
    <span className="rk-due soon">
      {'in '}
      {d}d
    </span>
  ) : (
    ''
  );
}
export function riskModalEl() {
  let el = document.getElementById('riskmodal');
  if (!el) {
    el = document.createElement('div');
    el.className = 'modal';
    el.id = 'riskmodal';
    show(el, <div className="box rk-box" />);
    el.addEventListener('mousedown', (e) => {
      if (e.target === el) riskClose();
    });
    document.body.appendChild(el);
  }
  return el;
}
export function riskClose() {
  closeModal('riskmodal');
  RK_ID = null;
}
export function riskViewOpen(id) {
  RK_ID = id;
  RK_MODE = 'view';
  riskDraw();
  openModal('riskmodal');
}
export function riskEditOpen(id) {
  RK_ID = id;
  RK_MODE = 'edit';
  riskDraw();
  openModal('riskmodal');
}
export function riskHead(r, edit) {
  return (
    <div className="rk-head">
      <button className="rk-x" title="Close" onClick={() => riskClose()}>
        ✕
      </button>
      <div className="rk-eyebrow">
        {'Compliance · Risk & Opportunity'}
        {edit ? ' · Editing' : null}
      </div>
      <div className="rk-title">{r.no || 'Untitled'}</div>
      <div className="rk-chips">
        <span className="rk-chip">
          {'Type '}
          <b>{riskTypeName(r.type) || 'Not set'}</b>
        </span>
        {r.status ? (
          <span className="rk-chip">
            {'Status '}
            <b>{r.status}</b>
          </span>
        ) : null}
        {r.cat ? <span className="rk-chip">{r.cat}</span> : null}
      </div>
    </div>
  );
}
export function riskDraw() {
  const box = riskModalEl().querySelector('.rk-box');
  const m = MODULES.risks,
    r = coll('risks').find((x) => x.id === RK_ID);
  if (!r) {
    show(
      box,
      <>
        <div className="rk-body">
          <div className="empty">This record is no longer there.</div>
        </div>
        <div className="rk-foot">
          <span className="sp" />
          <button className="btn ghost" onClick={() => riskClose()}>
            Close
          </button>
        </div>
      </>,
    );
    return;
  }
  if (RK_MODE === 'edit') {
    const fld = (f) => (
      <div className={`field${f.t === 'area' ? ' full' : ''}`} id={`fw-rk-${f.k}`}>
        <label>
          {f.l}
          {f.req ? (
            <>
              {' '}
              <span style={{ color: '#DC2626' }}>*</span>
            </>
          ) : null}
        </label>
        {fieldInput(
          f,
          f.k === 'type' ? riskTypeName(r.type) : f.k === 'sev' ? riskSevLabel(r.sev) : r[f.k],
          'rk-',
          f.k === 'like' || f.k === 'sev' || f.k === 'type' ? riskLive : null,
        )}
      </div>
    );
    show(
      box,
      <>
        {riskHead(r, true)}
        <div className="rk-body rk-form">
          <div className="rk-live" id="rk-live" />
          <div className="fgrid">
            {m.fields.map((x, i) => (
              <Fragment key={i}>{fld(x, i)}</Fragment>
            ))}
          </div>
          <div className="rk-err" id="rk-err" />
        </div>
        <div className="rk-foot">
          <button
            className="btn ghost"
            onClick={() => {
              RK_MODE = 'view';
              riskDraw();
            }}
          >
            ← Back to view
          </button>
          <span className="sp" />
          <button className="btn ghost" onClick={() => riskClose()}>
            Cancel
          </button>
          <button className="btn" id="rk-save" onClick={() => riskSave()}>
            Save changes
          </button>
        </div>
      </>,
    );
    riskLive();
    return;
  }
  const std = String(r.std || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const rt = riskRating(r);
  const txt = (v, empty) => <div className={`rk-text${v ? '' : ' empty'}`}>{v || empty}</div>;
  const initials = String(r.owner || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
  show(
    box,
    <>
      {riskHead(r, false)}
      <div className="rk-body">
        <div className="rk-grid">
          <div>
            <div className="rk-card">
              <h4>Description</h4>
              {txt(r.desc, 'No description yet.')}
            </div>
            <div className="rk-card">
              <h4>Existing controls</h4>
              {txt(r.controls, 'None recorded.')}
            </div>
            <div className="rk-card">
              <h4>Planned actions</h4>
              {txt(r.actions, 'None recorded.')}
            </div>
          </div>
          <div>
            <div className="rk-card">
              <h4>{r.type === 'Opportunity' ? 'Opportunity priority' : 'Risk rating'}</h4>
              {riskScoreHtml(r)}
            </div>
            <div className="rk-card">
              <h4>Details</h4>
              <div className="rk-kv">
                <span>Type</span>
                <span>{riskTypePill(r.type)}</span>
              </div>
              <div className="rk-kv">
                <span>Category</span>
                <span>{r.cat || '—'}</span>
              </div>
              <div className="rk-kv">
                <span>Standard(s)</span>
                <span>
                  {std.length
                    ? std.map((s, i) => (
                        <span key={i} className="rk-std">
                          {s}
                        </span>
                      ))
                    : '—'}
                </span>
              </div>
              <div className="rk-kv">
                <span>Likelihood</span>
                <span>{r.like || '—'}</span>
              </div>
              <div className="rk-kv">
                <span>Severity</span>
                <span>{riskSevLabel(r.sev) || '—'}</span>
              </div>
              <div className="rk-kv">
                <span>Owner</span>
                <span>
                  {r.owner ? (
                    <>
                      <span className="rk-av">{initials}</span>
                      {r.owner}
                    </>
                  ) : (
                    '—'
                  )}
                </span>
              </div>
              <div className="rk-kv">
                <span>Review date</span>
                <span>
                  {r.review || '—'}
                  {r.status !== 'Closed' ? riskDue(r.review) : null}
                </span>
              </div>
              <div className="rk-kv">
                <span>Status</span>
                <span>{r.status ? <span className={`pill ${pillCls(r.status)}`}>{r.status}</span> : '—'}</span>
              </div>
            </div>
          </div>
        </div>
        <div className="rk-card rk-mx-card">
          <h4>
            Risk Matrix (5+5)
            {rt ? (
              <span className="rk-mx-hint">
                {'Likelihood '}
                {rt.l}
                {' + Severity '}
                {rt.s}
                {' = '}
                {rt.n}
              </span>
            ) : (
              <span className="rk-mx-hint">Not rated yet</span>
            )}
          </h4>
          {riskMatrix(rt)}
        </div>
      </div>
      <div className="rk-foot">
        <button className="rk-del" onClick={() => riskDelete()}>
          🗑 Delete
        </button>
        <span className="sp" />
        <button className="btn ghost" onClick={() => riskClose()}>
          Close
        </button>
        <button
          className="btn"
          onClick={() => {
            RK_MODE = 'edit';
            riskDraw();
          }}
        >
          ✎ Edit
        </button>
      </div>
    </>,
  );
}
// Edit mode: the rating as it will be, updated while Likelihood / Severity / Type change.
export function riskLive() {
  const el = document.getElementById('rk-live');
  if (!el) return;
  const v = (id) => {
    const e = document.getElementById(id);
    return e ? e.value : '';
  };
  const r = { like: v('rk-like'), sev: v('rk-sev'), type: v('rk-type') };
  show(
    el,
    <>
      <span
        style={{
          color: 'var(--faint,#98A2B3)',
          fontWeight: '600',
          fontSize: '11px',
          letterSpacing: '.08em',
          textTransform: 'uppercase',
        }}
      >
        Rating
      </span>
      {riskScoreHtml(r, { gap: '10px', transform: 'scale(.8)', transformOrigin: 'left center' })}
      <span style={{ flex: '1' }} />
      {riskTypePill(r.type)}
    </>,
  );
}
export async function riskSave() {
  const m = MODULES.risks,
    data = coll('risks'),
    rec = data.find((x) => x.id === RK_ID);
  if (!rec) return;
  const err = document.getElementById('rk-err');
  const show = (t) => {
    err.textContent = t;
    err.style.display = 'block';
  };
  const missing = reqFieldMissingLabel(m, 'rk-');
  if (missing) return show(missing + ' is required.');
  const upd = JSON.parse(JSON.stringify(rec));
  m.fields.forEach((f) => {
    if (f.t === 'computed' || f.t === 'file') return;
    const el = document.getElementById('rk-' + f.k);
    if (el) upd[f.k] = el.value;
  });
  const btn = document.getElementById('rk-save');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving…';
  }
  try {
    let saved = upd;
    if (isSrv('risks'))
      saved = await api('/api/records/risks/' + encodeURIComponent(upd.id), { method: 'PUT', body: JSON.stringify(upd) });
    const all = coll('risks');
    const i = all.findIndex((x) => x.id === saved.id);
    if (i >= 0) all[i] = saved;
    collSet('risks', all);
    REC_AT.risks = 0;
    if (modKey() === 'risks') renderListOnly();
    toast('Saved.', 'ok');
    RK_MODE = 'view';
    riskDraw();
  } catch (e) {
    show(e.message || 'Could not save.');
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Save changes';
    }
  }
}
export async function riskDelete() {
  const id = RK_ID;
  if (!id) return;
  closeModal('riskmodal');
  RK_ID = null;
  await delRec(id);
}

/* Other files change these through here: an import is read-only. */
export function set_RK_MODE(v) {
  return (RK_MODE = v);
}
