import { Fragment } from 'react';
import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { closeModal, openModal, toast, today } from '../core/storage.jsx';
import { MODULES } from '../core/modules.jsx';
import { go, nav, route } from '../core/navigation.js';
import { SESSION, api, editId } from '../core/auth.js';
import { canSee } from '../core/masterData.jsx';
import { evFetchBlob } from '../hr/employeeView.jsx';
import { crmLoadLogoJpeg } from '../crm/quotationPdf.js';
import { coll, collRead, recRemoveLocal, recUpsertLocal } from '../crm/services.jsx';
import { recEnsure } from '../core/records.jsx';
import { fieldInput, selx, selxMultiAdd } from '../core/searchSelect.jsx';
import { reqFieldMissingLabel } from '../core/moduleScreen.jsx';
import { pillCls, renderListOnly } from '../core/recordModals.jsx';
import { ATT_SRV, attPanelSrv, attSize } from '../core/attachments.jsx';
import { PdfDoc } from '../pdf/engine.js';
import { render } from '../core/router.jsx';

/* ---------------- Compliance > NCR / CAPA: the Corrective Action Request ----------------
   The form is the company's FM-002-01, section by section. Whoever raises it
   (the owner) fills Section A; saving sends it to the concerned person named
   there (the approver; the owner, when that person is outside the ERP), who
   is alerted and fills the root cause, the correction, the corrective
   action and the target date; the owner then records up to three follow-ups.
   What each person may do comes with the record (r._can) and is decided by
   the server (backend/routes/ncr.js) - this only shows it. */
export const NCR_ORD = ['First', 'Second', 'Third'];
export let NCR_CUR = null,
  NCR_MODE = 'view',
  NCR_FU = 0,
  NCR_BOX = { items: [], notices: [], count: 0 };
export let NCR_STAGE = []; // documents chosen on a new form, sent up once it has been saved
export function ncrDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  return m
    ? m[3] + '-' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + '-' + m[1]
    : '';
}
export function ncrDeptOf(name) {
  const e = collRead('employees').find((x) => x.name === name);
  return e ? e.dept || '' : '';
}
export function ncrPersonLabel(n) {
  const e = collRead('employees').find((x) => x.name === n);
  return n + (e && e.jobtitle ? ' — ' + e.jobtitle : '');
}
/* Each reporting person picked brings their department along: it is ticked
   under Department of Reporting Personnel, beside any already there. */
export function ncrReporterPicked(p) {
  const n = document.getElementById(p + 'rpname'),
    d = document.getElementById(p + 'rpdept');
  if (!n || !d || !document.getElementById('selx-' + p + 'rpdept')) return;
  const depts = new Set(
      (d.value || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),
    was = depts.size;
  (n.value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((nm) => {
      const x = ncrDeptOf(nm);
      if (x && ![...depts].some((y) => y.toLowerCase() === x.toLowerCase())) depts.add(x);
    });
  if (depts.size !== was) [...depts].forEach((x) => selxMultiAdd(p + 'rpdept', x));
}
/* The form came back to whoever raised it: the concerned person cannot fill it in the ERP. */
export function ncrSelf(r) {
  return !!r.approverId && r.approverId === r.ownerId;
}
export function ncrTo(r) {
  return r.cperson || r.approverName;
}
/* Under the names: why the form is not with them, or which of them has it. */
export function ncrToNote(r) {
  if (r.status === 'Closed') return '';
  if (!ncrSelf(r)) return /,/.test(r.cperson || '') ? 'Sent to ' + r.approverName : '';
  return { outside: 'Not an employee', nologin: 'No ERP login', inactive: 'No longer active' }[r.viaOwner] || '';
}
/* Section B in print: whoever wrote it signs it. Filled by the owner for somebody else, it says both names (`over` goes on a line above). */
export function ncrSignerB(r) {
  if (!r.respondedAt) return { name: '', id: null };
  const by = r.respondedByName || r.approverName,
    forOther = r.respondedById === r.ownerId && r.viaOwner !== 'self' && r.cperson;
  return forOther ? { over: r.cperson, name: 'Filled by ' + by, id: null } : { name: by, id: r.respondedById || r.approverId };
}
export function ncrSelfWhy(r) {
  const many = /,/.test(r.cperson || '');
  return r.viaOwner === 'outside'
    ? (many ? 'None of ' + r.cperson + ' is' : r.cperson + ' is not') + ' an employee in the ERP'
    : r.viaOwner === 'nologin'
      ? (many ? 'None of ' + r.cperson + ' has' : r.cperson + ' does not have') + ' an ERP login that could fill it'
      : r.viaOwner === 'inactive'
        ? (many ? 'None of ' + r.cperson + ' is' : r.cperson + ' is not') + ' an active employee'
        : r.viaOwner === 'filled'
          ? (r._role === 'owner' ? 'You' : r.ownerName) + ' filled this for ' + r.cperson
          : (r._role === 'owner' ? 'You are' : r.ownerName + ' is') + ' the concerned person';
}
export function ncrSavedText(r, before) {
  if ((before && before === r.approverId) || (ncrSelf(r) && r.respondedAt)) return 'Saved.';
  return ncrSelf(r)
    ? 'Saved. ' +
        ncrSelfWhy(r) +
        (r._role === 'owner' ? ', so please fill Section B yourself.' : ', so ' + r.ownerName + ' fills Section B.')
    : 'Saved and sent to ' + r.approverName + '.';
}
/* One line on where a form stands, for the list, the Home page and the modal. */
export function ncrStage(r) {
  const w = r._wait,
    fu = r.fu || [],
    last = fu[fu.length - 1];
  if (r.status === 'Closed')
    return { t: last && last.newCar ? 'Continued in ' + last.newCar : 'Closed' + (r.closed ? ' on ' + ncrDate(r.closed) : '') };
  if (r.approverId && !r.respondedAt)
    return !ncrSelf(r)
      ? { t: 'Waiting for response' }
      : r._role === 'owner'
        ? { t: 'Please fill Section B', warn: 1 }
        : { t: 'Section B to be filled by ' + r.ownerName };
  if (!r.approverId) return { t: 'Not sent to anyone yet', warn: 1 };
  if (w && w.due) return { t: NCR_ORD[w.n - 1] + ' follow-up is due', warn: 1 };
  if (w) return { t: (w.n === 1 ? 'Target date ' : 'Next follow-up ') + ncrDate(w.date) };
  return { t: '' };
}
export function ncrStatusCell(r) {
  const s = ncrStage(r);
  return (
    <>
      <span className={`pill ${pillCls(r.status)}`}>{r.status || 'Open'}</span>
      {s.t ? <div className={`nc-sub${s.warn ? ' warn' : ''}`}>{s.t}</div> : null}
    </>
  );
}
export function ncrDueCell(r) {
  return r.due ? (
    <>
      <span style={{ whiteSpace: 'nowrap' }}>{ncrDate(r.due)}</span>
      {r._wait && r._wait.due && r._wait.n === 1 ? (
        <>
          {' '}
          <span className="rk-due over">Passed</span>
        </>
      ) : null}
    </>
  ) : (
    <span className="hint">—</span>
  );
}
export function ncrActs(r) {
  const c = r._can || {},
    id = r.id,
    b = (t, i, fnc) => (
      <>
        <button
          className="btn ghost small"
          title={t}
          onClick={(event) => {
            event.stopPropagation();
            fnc();
          }}
        >
          {i}
        </button>{' '}
      </>
    );
  return (
    <>
      {c.edit && c.respond
        ? b(
            'Fill Section B',
            <>
              ✍<span className="tx">{' Section B'}</span>
            </>,
            () => ncrOpen(id, 'respond'),
          )
        : null}
      {c.follow
        ? b(
            'Follow-ups: add or edit',
            <>
              📅<span className="tx">{' Follow-up'}</span>
            </>,
            () => ncrOpen(id, 'follow'),
          )
        : null}
      {b('View', '👁', () => ncrOpen(id, 'view'))}
      {c.edit
        ? b('Edit', '✎', () => ncrOpen(id, 'edit'))
        : c.respond
          ? b('Fill your part', '✎', () => ncrOpen(id, 'respond'))
          : null}
      {b('Download PDF', '⬇', () => ncrPdf(id))}
      {c.del ? (
        <button
          className="del"
          title="Delete"
          onClick={(event) => {
            event.stopPropagation();
            ncrDelete(id);
          }}
        >
          🗑
        </button>
      ) : null}
    </>
  );
}
/* The record changed on the server: the list, the Home page and the dot follow. */
export function ncrTake(r) {
  if (canSee('Compliance')) recUpsertLocal('ncrs', r);
  if (route === 'm_ncrs' && !editId) renderListOnly();
  return ncrPoll();
}
export async function ncrDelete(id) {
  if (!confirm('Delete this form? It will also leave the list of the person it was sent to.')) return;
  try {
    await api('/api/records/ncrs/' + encodeURIComponent(id), { method: 'DELETE' });
  } catch (e) {
    return toast('NOT deleted — ' + e.message, 'err');
  }
  recRemoveLocal('ncrs', id);
  ncrClose();
  toast('Deleted.', 'ok');
  if (route === 'm_ncrs') render();
  ncrPoll();
}

/* ---- the modal: view / edit (owner) / respond (approver) / follow (owner) ---- */
export function ncrEl(id) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.className = 'modal';
    el.id = id;
    show(el, <div className="box" />);
    document.body.appendChild(el);
  }
  return el;
}
export function ncrClose() {
  closeModal('ncrmodal');
  NCR_CUR = null;
}
export async function ncrOpen(id, mode) {
  const box = ncrEl('ncrmodal').firstElementChild;
  show(
    box,
    <div className="rk-body">
      <div className="empty">Opening…</div>
    </div>,
  );
  openModal('ncrmodal');
  let r;
  try {
    r = await api('/api/ncr/' + encodeURIComponent(id));
  } catch (e) {
    r = e.offline && (coll('ncrs').find((x) => x.id === id) || NCR_BOX.items.find((x) => x.id === id));
    if (!r) {
      show(
        box,
        <>
          <div className="rk-body">
            <div className="empty">{e.message}</div>
          </div>
          <div className="rk-foot">
            <span className="sp" />
            <button className="btn ghost" onClick={() => ncrClose()}>
              Close
            </button>
          </div>
        </>,
      );
      return;
    }
    mode = 'view';
  }
  NCR_CUR = r;
  const c = r._can || {};
  if (canSee('Compliance')) recEnsure('employees');
  ncrMode((mode === 'edit' && c.edit) || (mode === 'respond' && c.respond) || (mode === 'follow' && c.follow) ? mode : 'view');
  if (NCR_BOX.notices.some((n) => n.recordId === id))
    api('/api/ncr/' + encodeURIComponent(id) + '/seen', { method: 'POST' })
      .then(ncrPoll)
      .catch(() => {});
}
export function ncrMode(m, n) {
  NCR_MODE = m;
  NCR_FU = n || (NCR_CUR.fu || []).length + 1;
  ncrDraw();
}
export function ncrSteps(r) {
  const fu = r.fu || [],
    w = r._wait,
    closed = r.status === 'Closed',
    st = [];
  const add = (l, s, c) =>
    st.push(
      <div className={`nc-step ${c}`}>
        <i>{c === 'done' ? '✓' : c === 'late' ? '!' : st.length + 1}</i>
        {l}
        <small>{s || ''}</small>
      </div>,
    );
  add('Raised', r.ownerName, 'done');
  add('Sent', ncrTo(r) || 'Not yet', r.approverId ? 'done' : closed ? '' : 'now');
  add('Response', r.respondedAt ? 'Target ' + ncrDate(r.due) : '', r.respondedAt ? 'done' : r.approverId && !closed ? 'now' : '');
  for (let i = 0; i < 3; i++) {
    const f = fu[i],
      mine = !f && w && w.n === i + 1;
    if (!f && closed) break;
    add(NCR_ORD[i] + ' follow-up', f ? f.result : mine ? ncrDate(w.date) : '', f ? 'done' : mine ? (w.due ? 'late' : 'now') : '');
  }
  add('Closed', closed ? ncrDate(r.closed) : '', closed ? 'done' : '');
  return <div className="nc-steps">{st}</div>;
}
export function ncrBanner(r) {
  const c = r._can || {},
    w = r._wait,
    bar = (k, i, t, b) => (
      <div className={`nc-warn ${k}`}>
        <span>{i}</span>
        <div>{t}</div>
        {b}
      </div>
    );
  if (NCR_MODE === 'respond' && ncrSelf(r))
    return bar(
      'info',
      '✍',
      <>
        {ncrSelfWhy(r)}
        {r.viaOwner === 'filled' ? '. You can still correct ' : ', so please fill the four fields in '}
        <b>Section B</b>.
      </>,
    );
  if (NCR_MODE === 'respond')
    return bar(
      'info',
      '✍',
      <>
        <b>{r.ownerName}</b>
        {' sent you this form. Please fill the four fields in '}
        <b>Section B</b>. Everything else is for reading only.
      </>,
    );
  if (NCR_MODE !== 'view') return '';
  if (r.status === 'Closed') {
    const l = (r.fu || [])[(r.fu || []).length - 1];
    return bar(
      'ok',
      '✓',
      l && l.newCar ? (
        <>
          {'All three follow-ups are used. This continues in '}
          <b>{l.newCar}</b>.
        </>
      ) : (
        'This form is closed.'
      ),
    );
  }
  if (c.edit && !r.approverId)
    return bar(
      '',
      '➤',
      <>
        {'This form has not been sent to anyone yet. Fill '}
        <b>Name of Concerned Dept. Personnel</b>
        {' and save, and it goes to them.'}
      </>,
      <button className="btn small" onClick={() => ncrMode('edit')}>
        Edit
      </button>,
    );
  if (w && w.due && r.approverId) {
    const nth = NCR_ORD[w.n - 1].toLowerCase();
    return bar(
      '',
      '⚠',
      <>
        <b>
          {w.n === 1 ? 'The target date' : 'The next follow-up date'}
          {' ('}
          {ncrDate(w.date)}
          {') '}
          {w.late === 0 ? 'is today' : 'passed ' + w.late + ' day' + (w.late === 1 ? '' : 's') + ' ago'}.
        </b>{' '}
        {c.follow ? (
          'Record the ' + nth + ' follow-up' + (w.n < 3 ? ', with the next follow-up date if it is still pending.' : '.')
        ) : (
          <>
            {r.ownerName}
            {' has to record the '}
            {nth}
            {' follow-up.'}
          </>
        )}
      </>,
      c.follow ? (
        <button className="btn small" onClick={() => ncrMode('follow')}>
          Record follow-up
        </button>
      ) : (
        ''
      ),
    );
  }
  if (c.respond && !r.respondedAt && ncrSelf(r))
    return bar(
      'info',
      '✍',
      str(ncrSelfWhy(r)) + ', so please fill Section B yourself.',
      <button className="btn small" onClick={() => ncrMode('respond')}>
        Fill Section B
      </button>,
    );
  if (c.respond && !r.respondedAt)
    return bar(
      'info',
      '✍',
      <>
        <b>{r.ownerName}</b>
        {' sent you this form.'}
      </>,
      <button className="btn small" onClick={() => ncrMode('respond')}>
        Fill your part
      </button>,
    );
  return '';
}
export const NCR_OWN = [
    'no',
    'rpname',
    'rpdept',
    'date',
    'cdept',
    'cperson',
    'std',
    'nctype',
    'desc',
    'category',
    'qmsres',
    'qmsby',
    'qmsdate',
  ],
  NCR_APP = ['rootcause', 'correction', 'ca', 'due'];
export function ncrField(k) {
  return MODULES.ncrs.fields.find((f) => f.k === k);
}
export function ncrDraw() {
  const box = ncrEl('ncrmodal').firstElementChild,
    r = NCR_CUR,
    md = NCR_MODE,
    c = r._can || {},
    id = r.id;
  const editing = (k) => (md === 'edit' && NCR_OWN.includes(k)) || (md === 'respond' && NCR_APP.includes(k));
  const kv = (l, v, full) => (
    <div className={full ? 'full' : ''}>
      <div className="nc-l">{l}</div>
      <div className={`nc-v${v ? '' : ' no'}`}>{v || 'Not filled'}</div>
    </div>
  );
  const ro = (k) => {
    const f = ncrField(k);
    return kv(f.l, f.t === 'date' ? ncrDate(r[k]) : r[k], f.t === 'area' || f.full);
  };
  const inp = (k) => {
    const f = ncrField(k),
      req = f.req || md === 'respond';
    return (
      <div className={`field${f.t === 'area' || f.full ? ' full' : ''}`}>
        <label>
          {f.l}
          {req ? (
            <>
              {' '}
              <span style={{ color: '#DC2626' }}>*</span>
            </>
          ) : null}
        </label>
        {fieldInput(f, r[k], 'nc-', k === 'rpname' ? () => ncrReporterPicked('nc-') : null)}
      </div>
    );
  };
  const block = (keys, hot) =>
    editing(keys[0]) ? (
      <div className={hot ? 'nc-fill' : ''}>
        <div className="fgrid">
          {keys.map((x, i) => (
            <Fragment key={i}>{inp(x, i)}</Fragment>
          ))}
        </div>
      </div>
    ) : (
      <div className="nc-kv">
        {keys.map((x, i) => (
          <Fragment key={i}>{ro(x, i)}</Fragment>
        ))}
      </div>
    );
  const sec = (a, t, s, b) => (
    <section className="nc-card">
      <header>
        <b>
          {'SECTION '}
          {a}
        </b>
        {t}
        <small>{s}</small>
      </header>
      <div className="nc-in">{b}</div>
    </section>
  );
  // older records carry two boxes the form no longer asks for; what they say is still shown
  const old = [
    ['source', 'Source'],
    ['owner', 'Owner'],
  ]
    .filter((x) => r[x[0]])
    .map((x, i) => <Fragment key={i}>{kv(x[1], r[x[0]])}</Fragment>);
  // Section B is the other person's. Whoever raised the form is not asked for it, and reads it once it has been answered.
  const showB = md === 'respond' || (md !== 'edit' && (c.respond || r.respondedAt || NCR_APP.concat('pa').some((k) => r[k])));
  const btn = (t, fnc, ghost) => (
    <button className={`btn${ghost ? ' ghost' : ''}`} onClick={() => fnc()}>
      {t}
    </button>
  );
  const save = {
    edit: [ncrSaveOwner, 'Save changes'],
    respond: [ncrSaveResponse, ncrSelf(r) ? 'Save' : 'Save & notify ' + (r.ownerName || 'owner')],
    follow: [ncrSaveFollow, 'Save follow-up'],
  }[md];
  const saveFn = save && save[0];
  show(
    box,
    <>
      <div className="rk-head">
        <button className="rk-x" title="Close" onClick={() => ncrClose()}>
          ✕
        </button>
        <div className="rk-eyebrow">
          Corrective Action Request · FM-002-01
          {
            {
              edit: ' · Editing',
              respond: ncrSelf(r) ? ' · Section B' : ' · Your response',
              follow: ' · ' + NCR_ORD[NCR_FU - 1] + ' follow-up',
            }[md]
          }
        </div>
        <div className="rk-title">{r.no || 'No number'}</div>
        <div className="rk-chips">
          <span className="rk-chip">
            {'Status '}
            <b>{r.status || 'Open'}</b>
          </span>
          <span className="rk-chip">
            {'Raised by '}
            <b>{r.ownerName || '—'}</b>
          </span>
          <span className="rk-chip">
            {'Belongs to '}
            <b>{ncrTo(r) || 'Not sent'}</b>
          </span>
          {r.due ? (
            <span className="rk-chip">
              {'Target date '}
              <b>{ncrDate(r.due)}</b>
            </span>
          ) : null}
        </div>
      </div>
      {ncrSteps(r)}
      <div className="rk-body">
        {ncrBanner(r)}
        {md === 'follow' ? ncrFollowForm(r) : null}
        {sec(
          'A',
          'Reporting Personnel',
          'To be filled in by the initiator',
          <>
            {block(NCR_OWN.slice(0, 7))}
            {block(['nctype', 'desc'])}
            {block(['category', 'qmsres', 'qmsby', 'qmsdate'])}
            {old.length ? <div className="nc-kv">{old}</div> : null}
          </>,
        )}
        {showB
          ? sec(
              'B',
              'Concerned HOD or Personnel',
              'To be filled in by the concerned functional head',
              <>
                {block(NCR_APP, 1)}
                {r.pa ? <div className="nc-kv">{ro('pa')}</div> : null}
              </>,
            )
          : null}
        {md === 'follow' || md === 'edit'
          ? null
          : sec('C', 'Follow-up', 'For use of QHSE Executive / Internal Auditor', ncrFollowCards(r))}
        <div className={c.attach ? '' : 'nc-ro'}>{attPanelSrv('ncrs', r.id)}</div>
        {md === 'view' ? null : <div className="nc-err" id="nc-err" />}
      </div>
      <div className="rk-foot">
        {md === 'view' ? (
          <>
            {c.del ? (
              <button className="rk-del" onClick={() => ncrDelete(id)}>
                🗑 Delete
              </button>
            ) : null}
            <span className="sp" />
            {btn('⬇ Download PDF', () => ncrPdf(id), 1)}
            {c.follow ? btn('📅 ' + NCR_ORD[(r.fu || []).length] + ' follow-up', () => ncrMode('follow'), 1) : null}
            {c.edit ? btn('✎ Edit', () => ncrMode('edit')) : null}
            {c.respond
              ? btn('✎ ' + (ncrSelf(r) ? 'Section B' : r.respondedAt ? 'Edit your response' : 'Fill your part'), () =>
                  ncrMode('respond'),
                )
              : null}
          </>
        ) : (
          <>
            {btn('← Back to view', () => ncrMode('view'), 1)}
            <span className="sp" />
            <button className="btn" id="nc-save" onClick={() => saveFn()}>
              {save[1]}
            </button>
          </>
        )}
      </div>
    </>,
  );
  if (md === 'respond') box.querySelector('.nc-fill').scrollIntoView({ block: 'center' });
  if (md === 'follow') ncrFollowLive();
}
export function ncrFollowCards(r) {
  const fu = r.fu || [],
    w = r._wait,
    c = r._can || {},
    row = (a, b) => (
      <>
        <dt>{a}</dt>
        <dd>{b || '—'}</dd>
      </>
    );
  return (
    <div className="nc-fus">
      {[0, 1, 2].map((i, ix) => {
        const f = fu[i] || {},
          now = !fu[i] && w && w.n === i + 1,
          can = fu[i] ? c.refollow : i === fu.length && c.follow;
        return (
          <div key={ix} className={`nc-fu${fu[i] ? '' : now ? ' now' : ' off'}`}>
            <h5>
              {NCR_ORD[i]}
              {' Follow-up'}
              {fu[i] ? (
                <span className={`pill ${f.result === 'Closed' ? 'g' : 'a'}`}>{f.result}</span>
              ) : now ? (
                <span className={`pill ${w.due ? 'r' : 'b'}`}>
                  {w.due ? 'Due ' : null}
                  {ncrDate(w.date)}
                </span>
              ) : null}
            </h5>
            <dl>
              {row('Remarks', f.remarks)}
              {row('Verified by', f.verified)}
              {row('Date', ncrDate(f.date))}
              {i < 2 ? row('Next follow-up', ncrDate(f.next)) : row('New CAR No.', f.newCar)}
            </dl>
            {can ? (
              <div className="nc-fub">
                <button className="btn ghost small" onClick={() => ncrMode('follow', i + 1)}>
                  {fu[i] ? '✎ Edit' : '+ Add follow-up'}
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
export function ncrFollowForm(r) {
  const n = NCR_FU,
    f = (r.fu || [])[n - 1] || {},
    st = (
      <>
        {' '}
        <span style={{ color: '#DC2626' }}>*</span>
      </>
    ),
    me = SESSION ? SESSION.name : '';
  const fld = (l, h, full, id) => (
    <div className={`field${full ? ' full' : ''}`} id={id ? id : undefined}>
      <label>{l}</label>
      {h}
    </div>
  );
  const people = [
    ...new Set(
      collRead('employees')
        .map((e) => e.name)
        .concat(me)
        .filter(Boolean),
    ),
  ];
  return (
    <section className="nc-card">
      <header>
        <b>SECTION C</b>
        {NCR_ORD[n - 1]}
        {' Follow-up'}
        <small>For use of QHSE Executive / Internal Auditor</small>
      </header>
      <div className="nc-in">
        <div className="nc-fill">
          <div className="fgrid">
            {fld(<>Result{st}</>, selx('nc-fures', f.result || '', ['Closed', 'Pending'], ncrFollowLive, '— choose —', true))}
            {fld(<>Date{st}</>, <input type="date" id="nc-fudate" defaultValue={str(f.date || today())} max={today()} />)}
            {fld('Remarks', <textarea defaultValue={f.remarks || ''} id="nc-furem" rows="2" />, 1)}
            {fld(<>Verified by{st}</>, selx('nc-fuver', f.verified || me, people, null, '— choose —', true, ncrPersonLabel))}
            {n < 3
              ? fld(
                  <>Next Follow-up Date{st}</>,
                  <input type="date" id="nc-funext" defaultValue={f.next || ''} />,
                  0,
                  'nc-funextw',
                )
              : fld(
                  <>New CAR No.{st}</>,
                  <input id="nc-funew" defaultValue={f.newCar || ''} placeholder="Raise a new form, then enter its number" />,
                  0,
                  'nc-funextw',
                )}
          </div>
        </div>
      </div>
    </section>
  );
}
// The next date (or the new CAR) is asked for only while it is still Pending.
export function ncrFollowLive() {
  const v = document.getElementById('nc-fures'),
    w = document.getElementById('nc-funextw');
  if (w) w.style.display = v && v.value === 'Pending' ? '' : 'none';
}
export function ncrErr(t) {
  const e = document.getElementById('nc-err');
  if (!e) return;
  e.textContent = t || '';
  e.style.display = t ? 'block' : 'none';
  if (t) e.scrollIntoView({ block: 'nearest' });
}
export async function ncrSubmit(path, method, body, done) {
  const btn = document.getElementById('nc-save'),
    txt = btn.textContent;
  ncrErr('');
  btn.disabled = true;
  btn.textContent = 'Saving…';
  try {
    const r = await api(path, { method, body: JSON.stringify(body) });
    if (NCR_CUR && NCR_CUR.id === r.id) {
      NCR_CUR = r;
      ncrMode('view');
    }
    toast(typeof done === 'function' ? done(r) : done, 'ok');
    ncrTake(r);
  } catch (e) {
    ncrErr(e.offline ? 'There is no connection. Nothing was saved; please try again when you are online.' : e.message);
    btn.disabled = false;
    btn.textContent = txt;
  }
}
export function ncrVal(id) {
  const e = document.getElementById('nc-' + id);
  return e ? String(e.value || '').trim() : '';
}
export function ncrPath(tail) {
  return '/api/ncr/' + encodeURIComponent(NCR_CUR.id) + tail;
}
export function ncrSaveOwner() {
  const m = reqFieldMissingLabel(MODULES.ncrs, 'nc-');
  if (m) return ncrErr(m + ' is required.');
  const rec = JSON.parse(JSON.stringify(NCR_CUR));
  NCR_OWN.forEach((k) => {
    const el = document.getElementById('nc-' + k);
    if (el) rec[k] = el.value;
  });
  ncrSubmit('/api/records/ncrs/' + encodeURIComponent(rec.id), 'PUT', rec, (r) => ncrSavedText(r, rec.approverId));
}
export function ncrSaveResponse() {
  ncrSubmit(
    ncrPath('/respond'),
    'PUT',
    { rootcause: ncrVal('rootcause'), correction: ncrVal('correction'), ca: ncrVal('ca'), due: ncrVal('due') },
    ncrSelf(NCR_CUR) ? 'Saved.' : 'Saved — ' + (NCR_CUR.ownerName || 'the owner') + ' has been notified.',
  );
}
export function ncrSaveFollow() {
  ncrSubmit(
    ncrPath('/followup/' + NCR_FU),
    'PUT',
    {
      result: ncrVal('fures'),
      date: ncrVal('fudate'),
      remarks: ncrVal('furem'),
      verified: ncrVal('fuver'),
      next: ncrVal('funext'),
      newCar: ncrVal('funew'),
    },
    'Follow-up saved.',
  );
}

/* ---- documents on a form that has not been saved yet ---- */
export function ncrStagePanel() {
  return (
    <div className="card no-print">
      <div className="card-h">
        {'Attached documents '}
        <span className="pill b" id="nc-stc">
          {NCR_STAGE.length}
        </span>
      </div>
      <div className="card-b">
        <div className="dropzone" onClick={() => document.getElementById('nc-stf').click()}>
          <b>Click to attach documents</b>
          {' — photos, reports, evidence (max 15 MB each). They go up when you save the form.'}
        </div>
        <input
          type="file"
          id="nc-stf"
          multiple
          style={{ display: 'none' }}
          onChange={(event) => ncrStageAdd(event.currentTarget)}
        />
        <div className="tblwrap" id="nc-stz">
          {ncrStageRows()}
        </div>
      </div>
    </div>
  );
}
export function ncrStageRows() {
  return NCR_STAGE.length ? (
    <table>
      <tbody>
        {NCR_STAGE.map((f, i) => (
          <tr key={i}>
            <td>
              <b>{f.name}</b>
            </td>
            <td className="num">{attSize(f.size)}</td>
            <td style={{ textAlign: 'right' }}>
              <button
                className="del"
                title="Remove"
                onClick={() => {
                  NCR_STAGE.splice(i, 1);
                  ncrStageDraw();
                }}
              >
                ✕
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <div className="empty">No documents chosen yet.</div>
  );
}
export function ncrStageDraw() {
  const z = document.getElementById('nc-stz'),
    c = document.getElementById('nc-stc');
  if (z) show(z, ncrStageRows());
  if (c) c.textContent = NCR_STAGE.length;
}
export function ncrStageAdd(inp) {
  const files = [...inp.files],
    big = files.filter((f) => f.size > 15 * 1048576);
  if (big.length) toast(big.map((f) => f.name).join(', ') + ' is larger than 15 MB — attach a compressed copy instead.', 'err');
  NCR_STAGE.push(...files.filter((f) => f.size <= 15 * 1048576));
  inp.value = '';
  ncrStageDraw();
}
/* A new form is on the server: its documents follow, and the person is told where it went. */
export async function ncrAfterSave(r) {
  toast(ncrSavedText(r), 'ok');
  const files = NCR_STAGE;
  NCR_STAGE = [];
  ncrStageDraw();
  for (let i = 0; i < files.length; i += 10) {
    // the server takes ten at a time
    const fd = new FormData();
    files.slice(i, i + 10).forEach((f) => fd.append('files', f, f.name));
    try {
      ATT_SRV[r.id] = await api('/api/records/ncrs/' + encodeURIComponent(r.id) + '/files', { method: 'POST', body: fd });
    } catch (e) {
      toast(
        'The form is saved, but ' +
          files
            .slice(i)
            .map((f) => f.name)
            .join(', ') +
          ' could not be attached — ' +
          e.message +
          ' Open the form and attach again.',
        'err',
      );
      break;
    }
  }
  ncrPoll();
}

/* ---- what is waiting for this person: the red dot, the alert, the Home page ----
   Somebody with Compliance has the register itself, so the dot goes there;
   the page under Home is only for those who do not. */
export function ncrHot(id) {
  const x = NCR_BOX.items.find((r) => r.id === id);
  return !!(x && x._attention);
}
export async function ncrPoll() {
  if (!SESSION) {
    NCR_BOX = { items: [], notices: [], count: 0 };
    return;
  }
  const who = SESSION;
  let b;
  try {
    b = await api('/api/ncr/inbox');
  } catch (e) {
    return;
  } // a background check: silent
  if (SESSION !== who) return;
  const was = NCR_BOX;
  NCR_BOX = b;
  if (was.count !== b.count || !was.items.length !== !b.items.length) nav();
  if (route === 'ncr_home') renderNcrHome();
  if (route === 'm_ncrs' && !editId && was.count !== b.count) renderListOnly();
  ncrAlert();
}
// Each notice is put in front of the person once per visit; opening the form settles it.
export function ncrAlert() {
  let seen = [];
  try {
    seen = JSON.parse(sessionStorage.getItem('ncr_alerted') || '[]');
  } catch (e) {}
  const key = (n) => n.id + '@' + n.at,
    fresh = NCR_BOX.notices.filter((n) => !seen.includes(key(n)));
  if (!fresh.length || document.querySelector('.modal.open')) return;
  try {
    sessionStorage.setItem('ncr_alerted', JSON.stringify(NCR_BOX.notices.map(key)));
  } catch (e) {}
  show(
    ncrEl('ncralert').firstElementChild,
    <>
      <div className="rk-head">
        <button className="rk-x" title="Close" onClick={() => closeModal('ncralert')}>
          ✕
        </button>
        <div className="rk-eyebrow">NCR / CAPA</div>
        <div className="rk-title">
          {'🔔 '}
          {fresh.length === 1 ? 'You have a notification' : 'You have ' + fresh.length + ' notifications'}
        </div>
      </div>
      <div className="rk-body">
        {fresh.map((n, i) => (
          <button
            key={i}
            className="nc-al"
            onClick={() => {
              closeModal('ncralert');
              ncrOpen(str(n.recordId), str(n.kind === 'ncr-assigned' ? 'respond' : 'view'));
            }}
          >
            <b>{n.title}</b>
            <span>{n.body || ''}</span>
          </button>
        ))}
      </div>
      <div className="rk-foot">
        <span className="sp" />
        <button className="btn ghost" onClick={() => closeModal('ncralert')}>
          Later
        </button>
        <button
          className="btn"
          onClick={() => {
            closeModal('ncralert');
            go(canSee('Compliance') ? 'm_ncrs' : 'ncr_home');
          }}
        >
          Open NCR / CAPA
        </button>
      </div>
    </>,
  );
  openModal('ncralert');
}
export function renderNcrHome() {
  if (canSee('Compliance')) {
    setTimeout(() => {
      if (route === 'ncr_home') go('m_ncrs');
    }, 0);
    return;
  }
  const rank = (r) => (r._attention ? 0 : r.status === 'Closed' ? 2 : 1);
  const item = (r) => {
    const s = ncrStage(r);
    return (
      <div className={`nc-item${r._attention ? ' hot' : ''}`}>
        <div className="mid">
          <div className="ttl">
            {r._attention ? <span className="nc-dot sm" /> : null}
            {r.no || 'No number'} <span className={`pill ${pillCls(r.status)}`}>{r.status}</span>
          </div>
          <div className="ds">{r.desc || 'No details'}</div>
          <div className={`nc-sub${s.warn ? ' warn' : ''}`}>
            {[r._role === 'approver' ? 'Raised by ' + r.ownerName : '', s.t].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div className="acts">{ncrActs(r)}</div>
      </div>
    );
  };
  const part = (t, h, role) => {
    const l = NCR_BOX.items.filter((r) => r._role === role).sort((a, b) => rank(a) - rank(b));
    return l.length ? (
      <div className="card">
        <div className="card-h">
          {t} <span className="pill b">{l.length}</span>{' '}
          <span className="hint" style={{ fontWeight: '400' }}>
            {h}
          </span>
        </div>
        <div className="card-b">
          <div className="nc-list">
            {l.map((x, i) => (
              <Fragment key={i}>{item(x, i)}</Fragment>
            ))}
          </div>
        </div>
      </div>
    ) : (
      ''
    );
  };
  const sent = part('Sent to you', 'Fill the root cause, correction, corrective action and target date.', 'approver');
  const raised = part('Raised by you', 'Record the follow-ups once the target date has passed.', 'owner');
  show(
    document.getElementById('content'),
    sent || raised ? (
      <>
        {sent}
        {raised}
      </>
    ) : (
      <div className="card">
        <div className="card-b">
          <div className="empty">There is nothing here for you.</div>
        </div>
      </div>
    ),
  );
}

/* ---- the printed form, FM-002-01 ---- */
export const NCR_PDF_NEW = false; // true prints the redrawn layout (ncrBuildPdfNew) in place of the issued one
export async function ncrSign(empId) {
  const c = (ncrSign.c = ncrSign.c || {});
  if (c[empId] !== undefined) return c[empId];
  let out = '';
  try {
    const url = URL.createObjectURL(await evFetchBlob('/api/employee-files/' + empId + '/signature'));
    out = await new Promise((done) => {
      const im = new Image();
      im.onload = () => {
        const cv = document.createElement('canvas');
        cv.width = im.naturalWidth;
        cv.height = im.naturalHeight;
        const g = cv.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, cv.width, cv.height);
        g.drawImage(im, 0, 0);
        done({ u: cv.toDataURL('image/jpeg', 0.92), r: cv.width / cv.height });
      };
      im.onerror = () => done('');
      im.src = url;
    });
    URL.revokeObjectURL(url);
  } catch (e) {
    /* no signature on file: the name and date stand alone */
  }
  return (c[empId] = out);
}
export async function ncrPdf(id) {
  let r;
  try {
    r = await api('/api/ncr/' + encodeURIComponent(id));
  } catch (e) {
    r = e.offline && (coll('ncrs').find((x) => x.id === id) || NCR_BOX.items.find((x) => x.id === id));
    if (!r) return toast('Could not download — ' + e.message, 'err');
  }
  const signs = {};
  for (const p of [r.ownerId, ncrSignerB(r).id, ...(r.fu || []).map((f) => f.byId)])
    if (p && signs[p] === undefined) signs[p] = await ncrSign(p);
  (NCR_PDF_NEW ? ncrBuildPdfNew : ncrBuildPdf)(r, await crmLoadLogoJpeg(), signs).out(
    'CAR_' + String(r.no || r.id).replace(/[^A-Za-z0-9-]+/g, '_'),
  );
}
/* What both layouts below need to set text. */
export const ncrPdfText = (doc) => ({
  // the largest size at which it fits its line, down to `min`; below that it is cut
  snug(x, y, s, w, z, bold, col, min) {
    s = String(s || '');
    while (z > (min || 5.5) && doc.twx(s, z, bold) > w) z -= 0.25;
    doc.text(x, y, doc.fit(s, w, z, bold), z, bold, col || '.133 .133 .133');
  },
  /* The lines of an answer: room(y) is the width free at that height, floor the lowest baseline. */
  lay(s, y, floor, room, size) {
    const out = [];
    String(s || '')
      .split(/\r?\n/)
      .forEach((p) => {
        let rest = p.replace(/\s+/g, ' ').trim();
        do {
          const t = doc.wrap(rest.slice(0, 400), room(y), size)[0] || rest;
          out.push({ y, t });
          rest = rest.slice(t.length).trim();
          y -= size * 1.2;
        } while (rest);
      });
    while (out.length && !out[out.length - 1].t) out.pop();
    const over = out.length ? floor - out[out.length - 1].y : 0; // how far the last line runs below the floor
    return { out, over, fits: over <= 0 };
  },
});
/* The issued sheet, FM-002-01 Issue 01, ruled line for ruled line. Long
   answers first use the free foot of the page, then Section C moves to a
   second page, then what is left is printed in full after it. */
export function ncrBuildPdf(r, logo, signs) {
  const doc = new PdfDoc({ w: 595.32, h: 841.92 }),
    K = '0 0 0',
    PEN = '.05 .16 .42',
    BAND = '.906 .902 .902',
    L = 34.44,
    R = 561,
    X = 39.84,
    LW = 0.72;
  doc.noFooter = true;
  const { snug, lay } = ncrPdfText(doc);
  const hr = (y, a, b) => doc.rule(a || L, y, b || R, y, LW, K),
    vr = (x, y1, y2) => doc.rule(x, y1, x, y2, LW, K),
    sides = (t, b) => {
      vr(L, t + 0.36, b - 0.36);
      vr(R, t + 0.36, b - 0.36);
    };
  const lab = (x, y, s, z, w, bold) => {
    while (w && doc.twx(s, z, bold) > w) z -= 0.1;
    doc.text(x, y, s, z, bold, K);
    return x + doc.twx(s, z, bold);
  };
  const line = (a, b, y) => doc.rule(a, y, b, y, 0.6, K);
  const val = (x, y, s, w, z, min) => snug(x, y, s, w, z || 9.5, false, PEN, min);
  const under = (x, y, s, w) => {
    const e = lab(x, y, s, 13, w, true);
    doc.rule(x, y - 2, e, y - 2, 0.8, K);
  };
  const mark = (x, y) => {
    doc.rule(x - 3, y, x - 0.8, y - 2.8, 1.6, PEN);
    doc.rule(x - 0.8, y - 2.8, x + 3.6, y + 3.4, 1.6, PEN);
  };
  const ring = (x, y, on) => {
    const a = 6.36,
      b = 5.64,
      k = 0.5523,
      n = (v) => v.toFixed(2); // a circle from four curves
    doc.cur.ops.push(
      K +
        ' RG 2.2 w ' +
        n(x - a) +
        ' ' +
        n(y) +
        ' m ' +
        [
          [x - a, y + b * k, x - a * k, y + b, x, y + b],
          [x + a * k, y + b, x + a, y + b * k, x + a, y],
          [x + a, y - b * k, x + a * k, y - b, x, y - b],
          [x - a * k, y - b, x - a, y - b * k, x - a, y],
        ]
          .map((c) => c.map(n).join(' ') + ' c')
          .join(' ') +
        ' S',
    );
    if (on) mark(x, y);
  };
  const tick = (x, y, w, h, on) => {
    doc.box(x, y, w, h, 2.2, K);
    if (on) mark(x + w / 2, y + h / 2);
  };
  const small = (x, y, on) => {
    doc.box(x, y, 6, 6, 0.5, '.35 .35 .35');
    if (on) mark(x + 3, y + 3);
  };
  /* who signed: their signature from the employee file when there is one, then name and date */
  const signed = (x1, x2, y, name, date, empId, h) => {
    if (!name) return;
    const im = signs && signs[empId];
    let x = x1 + 1;
    if (im) {
      const ih = Math.min(h || 20, 50 / im.r);
      doc.imageAt(im.u, x, y + 1, ih * im.r, ih);
      x += ih * im.r + 4;
    }
    val(x, y + 2.5, name + (date ? '  ' + date : ''), x2 - x, 8);
  };
  const ca = [r.ca, r.pa ? 'Preventive Action: ' + r.pa : ''].filter(Boolean).join('\n'); // pa: only forms answered before it was dropped
  const B = {
    desc: { h: 68.16, t: 'Details of Non-Conformity', top: 25, floor: 5, beside: 332, w: 515, step: 44, v: r.desc },
    root: {
      h: 61.92,
      t: 'Root Cause',
      top: 26,
      floor: 5,
      beside: 350,
      w: 515,
      step: ncrSignerB(r).over ? 25 : 19,
      v: r.rootcause,
    },
    corr: { h: 84.12, t: 'Correction to be Taken', top: 26, floor: 28, w: 515, v: r.correction },
    act: { h: 45.96, t: 'Corrective Action', top: 25.5, floor: 4.5, w: 515, v: ca },
  };
  const keys = Object.keys(B),
    H = {},
    FREE = 44; // FREE: what the sheet leaves empty at its foot
  const fit = (k, h, z) => {
    const b = B[k];
    return lay(b.v, h - b.top, b.floor, (y) => (b.beside && y < b.step ? b.beside : b.w), z);
  };
  let size = 9.5;
  const measure = () =>
    keys.reduce((g, k) => {
      H[k] = B[k].h;
      for (let f = fit(k, H[k], size); !f.fits && H[k] < 900; f = fit(k, H[k], size)) H[k] += Math.max(1, f.over / 2);
      return g + H[k] - B[k].h;
    }, 0);
  let grown = measure();
  for (const z of [9, 8.5, 8])
    if (grown > FREE) {
      size = z;
      grown = measure();
    }
  const two = grown > FREE;
  if (two) {
    size = 9;
    measure();
    let room = 190; // Section C's place, shared out: the one that wants least first
    keys
      .map((k) => ({ k, x: H[k] - B[k].h }))
      .sort((a, b) => a.x - b.x)
      .forEach((q, i) => {
        const give = Math.min(q.x, room / (4 - i));
        room -= give;
        H[q.k] = B[q.k].h + give;
      });
  }
  const more = [];
  const answer = (k, y) => {
    const b = B[k],
      f = fit(k, H[k], size);
    let out = f.out;
    if (!f.fits) {
      out = out.filter((l) => l.y >= b.floor + 9);
      more.push([b.t, b.v]);
      doc.text(X, y + b.floor, 'Printed in full on the next page.', 7, 'i', PEN);
    }
    out.forEach((l) => {
      if (l.t) doc.text(X, y + l.y, l.t, size, false, PEN);
    });
  };

  /* heading */
  doc.text(116, 797.64, 'Premier Tubular Inspection Services (Pvt) Ltd.', 18, 'tb', K);
  [792.48, 740.52].forEach((y) => doc.rule(43.44, y, 552.6, y, 0.48, K));
  doc.rule(43.44, 765.36, 458.4, 765.36, 0.48, K);
  [43.68, 119.52, 287.88, 358.2, 458.4, 552.36].forEach((x) => doc.rule(x, 740.52, x, 792.48, 0.48, K));
  [
    [49.08, 775.32, 'Title', 1],
    [124.92, 782.16, 'Corrective Action Request'],
    [124.92, 768.84, 'Form'],
    [293.28, 775.32, 'Code', 1],
    [363.6, 775.44, 'FM-002-01'],
    [49.08, 749.4, 'Issue', 1],
    [124.92, 749.52, '01'],
    [293.28, 749.4, 'Issue Date', 1],
    [363.6, 749.52, '01-Jan-2018'],
  ].forEach((a) => doc.text(a[0], a[1], a[2], 12, a[3] ? 'tb' : 't', K));
  if (logo) doc.imageAt(logo, 475, 744, 59, 44);

  /* Section A */
  doc.rect(34.8, 708.24, 422.28, 18.72, BAND);
  hr(727.32);
  sides(727.32, 707.88);
  vr(457.44, 727.32, 707.88);
  lab(139.2, 711.96, 'SECTION: A  (Reporting Personnel)', 14.04, 214, true);
  lab(462.84, 713.28, 'CAR No.', 10, 38, true);
  if (doc.twx(r.no || '', 5) > 54) more.push(['CAR No.', r.no]);
  val(503, 713.28, r.no, 55, 9.5, 5);
  const row = (t, b, y, l, v, w) => {
    hr(t);
    sides(t, b);
    vr(241.44, t, b);
    lab(X, y, l, 11.04, 198);
    val(247, y, v, w || 308);
  };
  row(707.88, 691.2, 695.88, 'Name of Reporting Personnel:', r.rpname || r.ownerName);
  row(691.2, 674.52, 679.2, 'Department of Reporting Personnel:', r.rpdept, 153);
  vr(405.72, 691.2, 674.52);
  val(lab(411.12, 679.2, 'Reporting Date:', 11.04, 77) + 5, 679.2, ncrDate(r.date), 66);
  row(674.52, 657.84, 662.52, 'Concerned Department:', r.cdept);
  row(657.84, 639.84, 645.72, 'Name of Concerned Dept. Personnel:', r.cperson);
  hr(639.84);
  sides(639.84, 572.28);
  under(X, 624.36, 'Type of non- conformance:', 164);
  const ty = String(r.nctype || '')
    .trim()
    .charAt(0)
    .toLowerCase();
  [
    [X, 608.76, 'a) Service/Product non-conformance', 206.58, 612.18],
    [224, 608.76, 'b) Internal Audit', 301.38, 612.42],
    [321, 608.76, 'c) Customer Complaint', 427.14, 611.76],
    [445, 608.76, 'd) Regulatory Finding', 542.94, 611.7],
    [X, 582.12, 'e) System/Process non-conformance', 206.22, 585.48],
    [223, 582.12, 'f) Vendor / Sub contracting', 347.94, 586.14],
  ].forEach((q) => {
    lab(q[0], q[1], q[2], 9.96, q[3] - 8.5 - q[0]);
    ring(q[3], q[4], ty === q[2][0]);
  });
  const gx = lab(362.5, 582.12, 'g) Others :', 9.96, 47, ty === 'g') + 3;
  line(gx, 556, 580.6);
  if (ty === 'g') {
    const o = String(r.nctype).replace(/^g\)\s*Others\s*:?\s*/i, '');
    if (doc.twx(o, 5.5) > 554 - gx) more.push(['Type of non-conformance: Others', o]);
    if (o) val(gx + 1, 582.6, o, 554 - gx, 9);
    else mark(gx + 8, 585);
  }
  hr(572.28);
  let t = 572.28,
    y = t - H.desc;
  const part = (k) => {
    sides(t, y);
    answer(k, y);
  };
  const ask = (s, h, z) => doc.text(doc.twx(s, z) + X + 4, t - 12.4, h, 9.6, false, K) || doc.text(X, t - 12.4, s, z, false, K);
  ask('Details of Non-Conformity:', '(to be filled in by the Initiator)', 11.04);
  part('desc');
  lab(379.2, y + 30, 'Signature by initiator / Auditor', 10.5, 151, true);
  line(385, 531, y + 3);
  signed(385, 531, y + 3, r.ownerName || r.rpname, ncrDate(r.date), r.ownerId, 23);
  hr(y);
  t = y;
  y -= 58.8;
  sides(t, y);
  vr(309, t, y);
  under(72, t - 15.4, 'Approval from QMS TEAM HEAD', 199);
  under(342.12, t - 15.4, 'Category of Non Conformance', 186);
  lab(X, t - 30.6, 'Accepted', 11.04, 45.5);
  tick(87.8, t - 33.3, 23.4, 11.4, r.qmsres === 'Accepted');
  lab(136.68, t - 30.6, 'Rejected', 11.04, 42.5);
  tick(181.2, t - 33.3, 23.4, 11.4, r.qmsres === 'Rejected');
  line(207, 303.5, t - 44.3);
  doc.text(238, t - 55.5, 'Signature/ date', 9.5, false, K);
  signed(207, 304, t - 44.3, r.qmsby, ncrDate(r.qmsdate));
  [
    [314.4, 'Minor', 344.82, 'Minor'],
    [371.88, 'Major', 401.58, 'Major'],
    [425.76, 'Need to Improvement', 535.4, 'Needs Improvement'],
  ].forEach((c) => {
    lab(c[0], t - 46.6, c[1], 11.04, c[2] - 3 - c[0]);
    tick(c[2], t - 48.6, 15, 13.5, r.category === c[3]);
  });

  /* Section B */
  hr(y);
  t = y;
  y -= 19.32;
  doc.rect(34.8, y + 0.36, 525.84, 18.6, BAND);
  sides(t, y);
  lab(161.16, y + 3.96, 'SECTION: B  (Concerned HOD or Personnel )', 14.04, 274, true);
  hr(y);
  const { name: by, id: byId, over } = ncrSignerB(r),
    on = r.respondedAt ? ncrDate(today(new Date(r.respondedAt))) : '';
  const sign = (x) => {
    const e = lab(x, y + 3.5, 'Signature:', 11.5, 58) + 3;
    line(e, 555, y + 2.6);
    // filled for somebody else: whose it is, who filled it and when, on three small lines
    if (over) [on, by, over].forEach((v, i) => val(e + 1, y + 4.8 + i * 6.6, v, 554 - e, 6.8, 5));
    else signed(e, 555, y + 2.6, by, on, byId);
  };
  const HEAD = '(to be filled in by the concerned functional head)';
  t = y;
  y -= H.root;
  ask('Root Cause:', HEAD, 11.5);
  part('root');
  sign(398.16);
  hr(y);
  t = y;
  y -= H.corr;
  ask('Correction to be taken:', HEAD, 11.5);
  part('corr');
  sign(403.08);
  lab(210.72, y + 3.5, 'Target Date', 11.5, 62);
  doc.box(276, y + 1.6, 106, 21.5, 2.2, K);
  doc.textC(329, y + 9, ncrDate(r.due), 10.5, true, PEN);
  hr(y);
  t = y;
  y -= H.act;
  ask('Corrective Action:', HEAD, 11.5);
  part('act');
  hr(y);

  /* Section C */
  if (two) {
    doc.newPage();
    doc.textR(R, 806, 'CAR No. ' + (r.no || ''), 9, true, K);
    y = 798;
    hr(y);
  }
  t = y;
  y -= 19.44;
  doc.rect(34.8, y + 0.36, 525.84, 18.72, BAND);
  sides(t, y);
  lab(87.96, y + 4.1, 'SECTION: C Follow up: For use of (QHSE Executive/ Internal Auditor)', 14.04, 419, true);
  hr(y);
  t = y;
  y -= 132.36;
  sides(t, y);
  hr(y);
  vr(210, t, y);
  vr(385.44, t, y);
  for (let i = 0; i < 3; i++) {
    const x = [39.84, 215.4, 390.84][i],
      e = x + 164,
      f = (r.fu || [])[i] || {};
    lab(x, t - 12, NCR_ORD[i] + ' Follow-up:', 11.04);
    small(x + 1.4, t - 27.2, f.result === 'Closed');
    lab(x + 11.6, t - 26.6, 'closed', 11.04);
    small(x + 70.4, t - 27.2, f.result === 'Pending');
    lab(x + 80.5, t - 26.6, 'pending', 11.04);
    const q = (dy, l, fn) => {
      const a = lab(x, t - dy, l, 11.04) + 2;
      line(a, e, t - dy - 1.5);
      fn(a + 1, t - dy + 0.6, e - a - 1);
    };
    q(55.9, 'Remarks:', (a, b, w) => {
      const s = String(f.remarks || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!s) return;
      for (const z of [9, 8, 7, 6.3]) {
        const ls = doc.wrap(s, w, z);
        if (ls.length <= (z > 7 ? 1 : 3)) {
          ls.forEach((l, j) => doc.text(a, b + (ls.length - 1 - j) * z * 1.12, l, z, false, PEN));
          return;
        }
      }
      more.push([NCR_ORD[i] + ' Follow-up: Remarks', f.remarks]);
      doc.text(a, b, 'See next page', 7.5, 'i', PEN);
    });
    q(77.8, 'Verified by:', (a, b, w) => val(a, b, f.verified, w, 9));
    q(99.7, 'Signature/Date:', (a, b, w) => {
      const im = f.date && signs && signs[f.byId];
      if (im) {
        const h = Math.min(15, 36 / im.r);
        doc.imageAt(im.u, a, b - 0.5, h * im.r, h);
      }
      if (f.date) im ? doc.textR(e, b, ncrDate(f.date), 7.5, false, PEN) : val(a, b, ncrDate(f.date), w, 9);
    });
    q(121.7, i < 2 ? 'Next follow-up date:' : 'New CAR No:', (a, b, w) => val(a, b, i < 2 ? ncrDate(f.next) : f.newCar, w, 9));
  }

  /* whatever had no room, in full */
  if (more.length) {
    if (two) y -= 26;
    else {
      doc.newPage();
      y = 800;
    }
    const turn = (h) => {
      if (y - h < 40) {
        doc.newPage();
        y = 800;
      }
    };
    more.forEach((m) => {
      turn(40);
      doc.text(X, y, m[0] + ' (continued in full)', 10, true, K);
      y -= 14;
      String(m[1])
        .split(/\r?\n/)
        .forEach((p) =>
          (p.trim() ? doc.wrap(p, 515, 9) : ['']).forEach((l) => {
            turn(12);
            doc.text(X, y, l, 9, false, PEN);
            y -= 11.5;
          }),
        );
      y -= 10;
    });
  }
  if (doc.pages.length > 1)
    doc.pages.forEach((p, i) => {
      doc.cur = p;
      doc.textR(R, 24, 'Page ' + (i + 1) + ' of ' + doc.pages.length, 8, false, K);
    });
  return doc;
}
/* The redrawn sheet in the house colours. Not approved yet, so nothing
   prints it: once it is, turn NCR_PDF_NEW on above. */
export function ncrBuildPdfNew(r, logo, signs) {
  const doc = new PdfDoc({ w: 595.28, h: 841.89 }),
    L = 42.52,
    W = 510.24,
    R = 552.76,
    HALF = 255.12,
    MID = 297.64;
  const INK = '.133 .133 .133',
    GREY = '.369 .369 .369',
    FAINT = '.604 .604 .604',
    LINE = '.788 .788 .788',
    RULE = '.710 .710 .710',
    BAND = '.949 .949 .949',
    RED = '.827 .184 .184',
    WHITE = '1 1 1',
    PEN = '.05 .16 .42';
  doc.noFooter = true; // the form has its own
  const box = (x, y, w, h, f) => {
    doc.rect(x, y, w, h, f || WHITE);
    doc.box(x, y, w, h, 0.6, LINE);
  };
  const rule = (x1, x2, y) => doc.rule(x1, y, x2, y, 0.5, RULE);
  const bar = (y, a, t, s) => {
    doc.rect(L, y, W, 21.26, '.239 .239 .239');
    doc.rect(L, y, 3.97, 21.26, RED);
    doc.text(55.28, y + 7.09, a, 9.5, true, WHITE);
    doc.text(Math.max(114.09, 64 + doc.twx(a, 9.5, true)), y + 7.09, t, 9.5, false, '.902 .902 .902');
    if (s) doc.textR(541.42, y + 7.09, s, 7.3, false, '.741 .741 .741');
  };
  const tick = (x, y, l, on) => {
    doc.rect(x, y, 9.07, 9.07, WHITE);
    doc.box(x, y, 9.07, 9.07, 0.7, GREY);
    if (on) {
      doc.rule(x + 1.8, y + 4.6, x + 3.8, y + 2.2, 1.5, RED);
      doc.rule(x + 3.8, y + 2.2, x + 7.6, y + 7.4, 1.5, RED);
    }
    doc.text(x + 13.6, y + 1.7, l, 7.8, !!on, INK);
  };
  const title = (x, y, t, h) => {
    doc.text(x, y, t, 8.3, true, INK);
    if (h) doc.text(x + doc.twx(t, 8.3, true) + 4.2, y, h, 7.2, false, FAINT);
  };
  const { snug, lay } = ncrPdfText(doc);
  /* who signed: their signature from the employee file when there is one, then name and date */
  const signed = (x1, x2, y, name, date, empId) => {
    if (!name) return;
    const im = signs && signs[empId];
    let x = x1 + 2;
    if (im) {
      const h = Math.min(18, 54 / im.r);
      doc.imageAt(im.u, x, y + 1, h * im.r, h);
      x += h * im.r + 5;
    }
    snug(x, y + 3, name + (date ? '  ' + date : ''), x2 - x, 7.8, false, PEN);
  };
  const day = (s) => (s ? ncrDate(today(new Date(s))) : '');
  // The answer boxes: height on the sheet, first baseline below the top, lowest baseline, width beside a signature line.
  const B = {
    desc: { h: 79.37, t: 'Details of Non-Conformity', top: 25.4, floor: 5, beside: 300, v: r.desc },
    root: { h: 62.36, t: 'Root Cause', top: 25.2, floor: 5, beside: 322, v: r.rootcause },
    corr: { h: 70.87, t: 'Correction to be Taken', top: 25.2, floor: 36, beside: 322, v: r.correction },
    act: { h: 62.36, t: 'Corrective Action', top: 25.2, floor: 5, w: 238, v: r.ca },
    prev: { h: 62.36, t: 'Preventive Action', top: 25.2, floor: 5, w: 238, v: r.pa },
  };
  const fit = (k, h, size) => {
    const b = B[k];
    return lay(b.v, h - b.top, b.floor, (y) => b.w || (y > 42 ? 492 : b.beside), size);
  };
  let size = 8;
  const H = {};
  const measure = () => {
    Object.keys(B).forEach((k) => {
      H[k] = B[k].h;
      for (let f = fit(k, H[k], size); !f.fits && H[k] < 900; f = fit(k, H[k], size)) H[k] += Math.max(1, f.over / 2);
    });
    H.act = H.prev = Math.max(H.act, H.prev);
    return H.desc - B.desc.h + H.root - B.root.h + H.corr - B.corr.h + H.act - B.act.h;
  };
  let grown = measure();
  if (grown > 0) {
    size = 7;
    grown = measure();
  }
  const two = grown > 0;
  if (two) {
    size = 8;
    measure();
    // Section C leaves this page: its room is shared out, the one that wants least first
    let room = 125;
    [['desc'], ['root'], ['corr'], ['act', 'prev']]
      .map((g) => ({ g, x: H[g[0]] - B[g[0]].h }))
      .sort((a, b) => a.x - b.x)
      .forEach((q, i) => {
        const give = Math.min(q.x, room / (4 - i));
        room -= give;
        q.g.forEach((k) => {
          H[k] = B[k].h + give;
        });
      });
  }
  const more = [];
  const answer = (k, x, bottom) => {
    const b = B[k],
      f = fit(k, H[k], size);
    let out = f.out;
    if (!f.fits) {
      out = out.filter((l) => l.y >= b.floor + 9);
      more.push([b.t, b.v]);
      doc.text(x, bottom + b.floor, 'Printed in full on the next page.', 7, 'i', RED);
    }
    out.forEach((l) => {
      if (l.t) doc.text(x, bottom + l.y, l.t, size, false, INK);
    });
  };

  /* heading */
  if (logo) doc.imageAt(logo, L, 776.69, 68.03, 45.35);
  doc.textR(R, 803.62, 'CORRECTIVE ACTION REQUEST', 16, true, INK);
  doc.textR(R, 788.03, 'Premier Tubular Inspection Services (Pvt.) Ltd  |  QHSE Department', 9, false, GREY);
  doc.rule(L, 772.44, R, 772.44, 0.8, GREY);
  doc.rect(396.85, 771.84, 85.04, 2.4, RED);
  doc.rect(481.89, 771.84, 70.87, 2.4, '.949 .635 .106');
  [
    [L, 'FORM CODE', 'FM-002-01'],
    [133.23, 'ISSUE', '01'],
    [223.94, 'ISSUE DATE', '01-Jan-2018'],
  ].forEach((a) => {
    doc.rect(a[0], 728.5, 85.04, 31.18, BAND);
    doc.text(a[0] + 9.92, 747.5, a[1], 6.3, false, FAINT);
    doc.text(a[0] + 9.92, 734.74, a[2], 9.5, true, INK);
  });
  box(314.65, 728.5, 238.11, 31.18);
  doc.rect(314.65, 728.5, 3.97, 31.18, RED);
  doc.text(327.4, 747.5, 'CAR NO.', 6.3, false, FAINT);
  rule(327.4, 541.42, 734.17);
  snug(327.4, 736.6, r.no, 212, 9.5, true);

  /* Section A */
  bar(694.49, 'SECTION A', 'Reporting Personnel');
  const row = (y, l, v, w) => {
    box(L, y, 164.41, 21.26, BAND);
    doc.text(51.02, y + 7.37, l, 8, false, GREY);
    box(206.93, y, w || 345.83, 21.26);
    snug(215.43, y + 7.37, v, (w || 345.83) - 14, 8.3, false);
  };
  row(673.23, 'Name of Reporting Personnel', r.rpname || r.ownerName);
  row(651.97, 'Department of Reporting Personnel', r.rpdept, 190.2);
  box(397.13, 651.97, 85.04, 21.26, BAND);
  doc.text(405.64, 659.34, 'Reporting Date', 8, false, GREY);
  box(482.17, 651.97, 70.58, 21.26);
  doc.text(488, 659.34, ncrDate(r.date), 8.3, false, INK);
  row(630.71, 'Concerned Department', r.cdept);
  row(609.45, 'Name of Concerned Dept. Personnel', r.cperson);
  box(L, 555.59, W, 53.86);
  title(51.02, 595.28, 'Type of Non-Conformance', '(tick one)');
  const ty = String(r.nctype || '')
    .trim()
    .charAt(0)
    .toLowerCase();
  [
    [51.02, 577.98, 'a) Service / Product Non-Conformance'],
    [218.27, 577.98, 'b) Internal Audit'],
    [340.16, 577.98, 'c) Customer Complaint'],
    [450.71, 577.98, 'd) Regulatory Finding'],
    [51.02, 562.39, 'e) System / Process Non-Conformance'],
    [218.27, 562.39, 'f) Vendor / Sub-contracting'],
    [340.16, 562.39, 'g) Others:'],
  ].forEach((t) => tick(t[0], t[1], t[2], ty === t[2][0]));
  rule(392.69, 544.25, 562.68);
  if (ty === 'g') {
    const o = String(r.nctype).replace(/^g\)\s*Others\s*:?\s*/i, '');
    if (doc.twx(o, 5.5) > 148) more.push(['Type of Non-Conformance: Others', o]);
    snug(394.5, 564.6, o, 148, 7.8, false, PEN);
  }
  let y = 555.59 - H.desc;
  box(L, y, W, H.desc);
  title(51.02, y + H.desc - 14.17, B.desc.t, '(to be filled in by the Initiator)');
  answer('desc', 51.02, y);
  rule(360, 541.42, y + 21.26);
  doc.text(360, y + 9.92, 'Signature by Initiator / Auditor', 7.2, false, FAINT);
  signed(360, 541.42, y + 21.26, r.ownerName || r.rpname, ncrDate(r.date), r.ownerId);
  y -= 53.86;
  box(L, y, HALF, 53.86);
  box(MID, y, HALF, 53.86);
  title(51.02, y + 39.68, 'Approval from QMS Team Head');
  tick(51.02, y + 20.98, 'Accepted', r.qmsres === 'Accepted');
  tick(116.99, y + 20.98, 'Rejected', r.qmsres === 'Rejected');
  rule(170.08, 286.3, y + 19.84);
  doc.text(170.08, y + 9.07, 'Signature / Date', 7.2, false, FAINT);
  signed(170.08, 286.3, y + 19.84, r.qmsby, ncrDate(r.qmsdate));
  title(306.14, y + 39.68, 'Category of Non-Conformance');
  [
    [306.14, 'Minor'],
    [359.09, 'Major'],
    [412.04, 'Needs Improvement'],
  ].forEach((c) => tick(c[0], y + 20.98, c[1], r.category === c[1]));

  /* Section B */
  y -= 32.6;
  bar(y, 'SECTION B', 'Concerned HOD or Personnel', 'To be filled in by the concerned functional head');
  const sign = () => {
    rule(382.68, 541.42, y + 21.26);
    doc.text(382.68, y + 9.92, 'Signature', 7.2, false, FAINT);
    if (r.respondedAt)
      signed(
        382.68,
        541.42,
        y + 21.26,
        [ncrSignerB(r).over, ncrSignerB(r).name].filter(Boolean).join(', '),
        day(r.respondedAt),
        ncrSignerB(r).id,
      );
  };
  y -= H.root;
  box(L, y, W, H.root);
  title(51.02, y + H.root - 14.17, B.root.t);
  answer('root', 51.02, y);
  sign();
  y -= H.corr;
  box(L, y, W, H.corr);
  title(51.02, y + H.corr - 14.17, B.corr.t);
  answer('corr', 51.02, y);
  sign();
  rule(51.02, 178.58, y + 21.26);
  doc.text(51.02, y + 9.92, 'Target Date', 7.2, false, FAINT);
  doc.text(53, y + 24.3, ncrDate(r.due), 8.3, true, INK);
  y -= H.act;
  box(L, y, HALF, H.act);
  box(MID, y, HALF, H.act);
  title(51.02, y + H.act - 14.17, B.act.t);
  answer('act', 51.02, y);
  title(306.14, y + H.act - 14.17, B.prev.t);
  answer('prev', 306.14, y);

  /* Section C */
  if (two) {
    doc.newPage();
    y = 808;
    doc.textR(R, 812, 'CAR No. ' + (r.no || ''), 8, true, GREY);
  }
  y -= 32.6;
  bar(y, 'SECTION C', 'Follow-up', 'For use of QHSE Executive / Internal Auditor');
  y -= 107.71;
  for (let i = 0; i < 3; i++) {
    const x = L + i * 170.08,
      f = (r.fu || [])[i] || {},
      x1 = x + 85.04,
      x2 = x + 161.57,
      w = x2 - x1 - 2;
    box(x, y, 170.08, 107.72);
    doc.rect(x + 0.3, y + 87.87, 169.48, 19.54, BAND);
    doc.text(x + 8.5, y + 94.39, NCR_ORD[i] + ' Follow-up', 8.3, true, INK);
    tick(x + 8.5, y + 71.15, 'Closed', f.result === 'Closed');
    tick(x + 66.23, y + 71.15, 'Pending', f.result === 'Pending');
    [
      ['Remarks', 52.44],
      ['Verified by', 36],
      ['Signature / Date', 19.56],
      [i < 2 ? 'Next Follow-up Date' : 'New CAR No.', 3.12],
    ].forEach((q) => {
      doc.text(x + 8.5, y + q[1], q[0], 7.5, false, GREY);
      rule(x1, x2, y + q[1] - 1.7);
    });
    const rem = String(f.remarks || '')
        .replace(/\s+/g, ' ')
        .trim(),
      ls = rem ? doc.wrap(rem, w, 6.3) : [];
    if (ls.length > 2) {
      more.push([NCR_ORD[i] + ' Follow-up: Remarks', f.remarks]);
      doc.text(x1 + 1, y + 52.6, 'See next page', 6.8, 'i', RED);
    } else ls.forEach((l, j) => doc.text(x1 + 1, y + 52.4 + (ls.length - 1 - j) * 7.2, l, 6.3, false, INK));
    snug(x1 + 1, y + 36.4, f.verified, w, 7.5, false);
    const im = f.date && signs && signs[f.byId];
    if (im) {
      const h = Math.min(13, 30 / im.r);
      doc.imageAt(im.u, x1 + 1, y + 18.4, h * im.r, h);
      doc.textR(x2, y + 20, ncrDate(f.date), 6.8, false, INK);
    } else snug(x1 + 1, y + 20, ncrDate(f.date), w, 7.5, false);
    snug(x1 + 1, y + 3.6, i < 2 ? ncrDate(f.next) : f.newCar, w, 7.5, true);
  }

  /* whatever had no room, in full */
  if (more.length) {
    if (!two) {
      doc.newPage();
      y = 824;
    }
    const turn = (h) => {
      if (y - h < 56) {
        doc.newPage();
        y = 800;
      }
    };
    y -= 32.6;
    bar(y, 'CONTINUED', 'CAR No. ' + (r.no || ''));
    y -= 18;
    more.forEach((m) => {
      turn(40);
      doc.text(51.02, y, m[0], 8.3, true, INK);
      y -= 13;
      String(m[1])
        .split(/\r?\n/)
        .forEach((p) =>
          (p.trim() ? doc.wrap(p, 492, 8) : ['']).forEach((l) => {
            turn(12);
            doc.text(51.02, y, l, 8, false, INK);
            y -= 10.5;
          }),
        );
      y -= 10;
    });
  }
  doc.pages.forEach((p, i) => {
    doc.cur = p;
    doc.rule(L, 36.85, R, 36.85, 0.6, LINE);
    doc.text(
      L,
      25.51,
      'Premier Tubular Inspection Services  |  QHSE Department  |  Controlled Document  FM-002-01  |  Issue 01',
      7,
      false,
      FAINT,
    );
    doc.textR(R, 25.51, 'Page ' + (i + 1) + ' of ' + doc.pages.length, 7, false, FAINT);
  });
  return doc;
}

/* Other files change these through here: an import is read-only. */
export function set_NCR_STAGE(v) {
  return (NCR_STAGE = v);
}
