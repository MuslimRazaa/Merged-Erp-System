import { engine, engineReady, loadEngine } from '../inspection/engine.js';
import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { docPdf } from '../procurement/vendorBill.jsx';
import { delRec } from './recordModals.jsx';
import { append } from '../../ui/show.jsx';
import { closeModal, fmt, lsGet, openModal, toast } from './storage.jsx';
import { APPR_APPROVED, apprLabel, apprOf, apprPill } from './approval.jsx';
import { MODULES } from './modules.jsx';
import { route } from './navigation.js';
import { IM_KEY, api, set_IM_KEY, set_editId } from './auth.js';
import { set_FORM_GUARD } from '../hr/employeeForm.jsx';
import { crmMoney } from '../crm/quotations.jsx';
import { CRM_EQUIPMENT, CRM_STANDARDS, coll, collRead, crmLoadCatalogRef } from '../crm/services.jsx';
import { recPull } from './records.jsx';
import { renderModule } from './moduleScreen.jsx';
import { pillCls } from './recordModals.jsx';
import { ATT_SRV, attRowsSrv } from './attachments.jsx';
import { ACCT_COMPANIES, PL, plLineTotal, set_ACCT_COMPANIES } from '../inspection/contracts.jsx';
import { WL, wlCc } from '../inspection/workOrderLines.jsx';
import { woAllocRange } from '../inspection/allocation.jsx';
import { render } from './router.jsx';

/* ---------------- Inspection: View / Edit / Delete ----------------
   Every list in Inspection has the same three icons. View (imView) is a
   full page modal, drawn by IM_VIEW per module; Edit (imEdit) is the
   module's own form inside a modal of the same look (MODAL_EDIT_ID);
   Delete asks first (imAsk) and says what it is about to remove. */
export let IM_V = null,
  IM_SNAP = '',
  IM_ASK = null;
export const IM_ICON = {
  view: (
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  edit: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
    </>
  ),
  del: (
    <>
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 15H6L5 6" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  pdf: (
    <>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 21h14" />
    </>
  ),
  print: (
    <>
      <path d="M6 9V2h12v7" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 14h12v8H6z" />
    </>
  ),
  warn: (
    <>
      <path d="M12 9v4M12 17h.01" />
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    </>
  ),
};
export function imSvg(n) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {IM_ICON[n]}
    </svg>
  );
}
/* One icon button of a list line. */
export function imIc(n, title, fnc) {
  return (
    <button
      type="button"
      className={`im-ic${n === 'del' ? ' del-ic' : ''}`}
      title={title}
      aria-label={title}
      onClick={(event) => {
        event.stopPropagation();
        fnc();
      }}
    >
      {imSvg(n)}
    </button>
  );
}
export function imActs(k, id, more) {
  return (
    <td className="no-print im-acts">
      {imIc('view', 'View', () => imView(k, id))}
      {imIc('edit', 'Edit', () => imEdit(k, id))}
      {more}
      {imIc('del', 'Delete', () => delRec(id, k))}
    </td>
  );
}
export function imDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
  return m
    ? +m[3] + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ' ' + m[1]
    : String(v || '');
}
export function imDaysTo(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
  if (!m) return null;
  const t = new Date();
  return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
}
export function imKv(l, v, html) {
  const has = html || (v != null && String(v).trim() !== '');
  return (
    <div className="im-kv">
      <span>{l}</span>
      <b className={has ? undefined : 'none'}>{html || (has ? v : '—')}</b>
    </div>
  );
}
export function imStat(l, v, sub, cls) {
  return (
    <div className="im-stat">
      <span>{l}</span>
      <b>{v === '' || v == null ? '—' : v}</b>
      {sub ? <small className={cls || ''}>{sub}</small> : null}
    </div>
  );
}
export function imCard(t, html, n) {
  return (
    <div className="rk-card">
      <h4>
        {t}
        {n != null ? (
          <>
            {' '}
            <span className="pill b">{n}</span>
          </>
        ) : null}
      </h4>
      {html}
    </div>
  );
}
export function imText(v, none) {
  const t = String(v || '').trim();
  return <div className={`rk-text${t ? '' : ' empty'}`}>{t || none}</div>;
}
export function imTable(heads, rows) {
  return (
    <div className="im-tbl">
      <table>
        <thead>
          <tr>
            {heads.map((h, i) => (
              <th key={i} className={h[1] ? 'num' : undefined}>
                {h[0]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
}
export function imWoUsing(no) {
  return no ? collRead('workorders').filter((w) => String(w.contract || '') === String(no)) : [];
}
/* Work orders inside another record's view: a line opens that work order, with a way back. */
export function imWoRows(list) {
  return imTable(
    [['Work order no.'], ['Date'], ['Location'], ['From'], ['To'], ['Lines', 1], ['Approval']],
    list.map((w, i) => (
      <tr key={i} className="rowlink" title="View this work order" onClick={() => imView('workorders', str(w.id), 1)}>
        <td className="code">
          <b>{w.no || '—'}</b>
        </td>
        <td>{imDate(w.date)}</td>
        <td>{[w.loc, w.subloc].filter(Boolean).join(' / ')}</td>
        <td>{imDate(w.from)}</td>
        <td>{imDate(w.to)}</td>
        <td className="num">{(w.wlines || []).length}</td>
        <td>{apprPill(apprOf(w))}</td>
      </tr>
    )),
  );
}
export function imUsedOf(r) {
  const nums = new Set(woAllocRange(r));
  return collRead('workorders')
    .filter((w) => nums.has(String(w.no || '').trim()))
    .sort((a, b) => +a.no - +b.no);
}
/* The numbers of an allocation: which are on a work order already. */
export function imAllocHtml(r) {
  const nums = woAllocRange(r),
    used = imUsedOf(r),
    on = new Set(used.map((w) => String(w.no).trim()));
  return imCard(
    'Numbers',
    <>
      <div className="im-nums">
        {nums.map((n, i) => (
          <i key={i} className={on.has(n) ? 'used' : undefined} title={on.has(n) ? 'On a work order already' : undefined}>
            {n}
          </i>
        ))}
      </div>
      {used.length ? (
        <div className="hint" style={{ marginTop: '9px' }}>
          Red numbers are on a work order already.
        </div>
      ) : null}
    </>,
    nums.length,
  );
}
export const IM_VIEW = {
  contracts: (r) => {
    const name = (list, id) => {
      const x = list.find((y) => String(y.id) === String(id));
      return x ? x.name : '';
    };
    const lines = (r.pricelist || []).filter((l) => l && (l.desc || l.rate || l.code || l.equipId || l.eqName));
    const wos = imWoUsing(r.no),
      cur = r.cur || '',
      d = imDaysTo(r.end);
    const cost = lines.reduce((s, l) => s + (plLineTotal(l) || 0), 0),
      pct = r.taxKey ? +r.taxPct || 0 : 0,
      tax = +((cost * pct) / 100).toFixed(2);
    const co = (ACCT_COMPANIES || []).find((c) => String(c.code) === String(r.company));
    const left =
      d == null
        ? ''
        : d < 0
          ? 'Ended ' + -d + ' day' + (d === -1 ? '' : 's') + ' ago'
          : d === 0
            ? 'Ends today'
            : d + ' day' + (d === 1 ? '' : 's') + ' left';
    return {
      eye: 'Client contract',
      title: r.no || 'No number',
      chips: [r.status, r.ctype, r.client],
      body: (
        <>
          <div className="im-stats">
            {imStat(
              'Value',
              r.value ? (cur + ' ' + fmt(+r.value)).trim() : '',
              cost ? 'Price list: ' + (cur + ' ' + crmMoney(cost + tax)).trim() : '',
            )}
            {imStat('End date', imDate(r.end), left, d == null ? '' : d < 0 ? 'bad' : d <= 45 ? 'warn' : '')}
            {imStat('Price list', lines.length + ' item' + (lines.length === 1 ? '' : 's'))}
            {imStat('Work orders', String(wos.length), wos.length ? 'issued under this contract' : 'none issued yet')}
          </div>
          {imCard(
            'Contract details',
            <div className="im-kvs">
              {imKv('Contract no.', r.no)}
              {imKv('Company', r.company ? r.company + (co && co.name ? ' — ' + co.name : '') : '')}
              {imKv('Client name', r.client)}
              {imKv('Contract type', r.ctype)}
              {imKv('Client Reference', r.rates)}
              {imKv('Quotation', r.quote)}
              {imKv('Start date', imDate(r.start))}
              {imKv('End date', imDate(r.end))}
              {imKv('Value', r.value ? fmt(+r.value) : '')}
              {imKv('Currency', r.cur)}
              {imKv('Account manager', r.kam)}
              {imKv('Status', '', r.status ? <span className={`pill ${pillCls(r.status)}`}>{r.status}</span> : '')}
            </div>,
          )}
          <div className="im-two">
            {imCard('Scope of services', imText(r.scope, 'No scope written.'))}
            {imCard('Notes', imText(r.notes, 'No notes.'))}
          </div>
          {imCard(
            'Price list',
            lines.length ? (
              <>
                {imTable(
                  [
                    ['#', 1],
                    ['Item code'],
                    ['Equipment'],
                    ['Standard'],
                    ['Item Description'],
                    ['Unit'],
                    ['Qty', 1],
                    ['Rate' + (cur ? ' (' + cur + ')' : ''), 1],
                    ['Total', 1],
                    ['Discount / terms'],
                    ['Remarks'],
                  ],
                  lines.map((l, i) => {
                    const t = plLineTotal(l);
                    return (
                      <tr key={i}>
                        <td className="num">{i + 1}</td>
                        <td className="code">{l.code || ''}</td>
                        <td>{name(CRM_EQUIPMENT, l.equipId) || l.eqName || ''}</td>
                        <td>{name(CRM_STANDARDS, l.stdId) || l.stdName || ''}</td>
                        <td className="wide">{l.desc || ''}</td>
                        <td>{l.unit || ''}</td>
                        <td className="num">{l.qty || ''}</td>
                        <td className="num">{l.rate === '' || l.rate == null ? null : crmMoney(+l.rate || 0)}</td>
                        <td className="num">{t == null ? '—' : crmMoney(t)}</td>
                        <td>{l.disc || ''}</td>
                        <td>{l.rem || ''}</td>
                      </tr>
                    );
                  }),
                )}
                {cost ? (
                  <div className="im-tot">
                    <div>
                      <p>
                        <span>Total Cost</span>
                        <span>
                          {crmMoney(cost)} {cur}
                        </span>
                      </p>
                      {r.taxKey ? (
                        <p>
                          <span>
                            {r.taxKey} {pct}%
                          </span>
                          <span>
                            {crmMoney(tax)} {cur}
                          </span>
                        </p>
                      ) : null}
                      <p>
                        <span>Grand Total</span>
                        <span>
                          {crmMoney(cost + tax)} {cur}
                        </span>
                      </p>
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="empty">No rates on this contract.</div>
            ),
            lines.length,
          )}
          {imCard(
            'Work orders',
            wos.length ? imWoRows(wos) : <div className="empty">No work order uses this contract yet.</div>,
            wos.length,
          )}
        </>
      ),
      foot: (
        <button className="btn ghost" onClick={() => docPdf('contracts', str(r.id))}>
          ↓ Rate sheet PDF
        </button>
      ),
    };
  },
  workorders: (r) => {
    const lines = r.wlines || [],
      a = apprOf(r),
      qty = lines.reduce((s, l) => s + (+l.qty || 0), 0);
    return {
      eye: 'Work order',
      title: r.no || 'No number',
      chips: ['Approval: ' + apprLabel(a), r.client],
      body: (
        <>
          <div className="im-stats">
            {imStat('Work order date', imDate(r.date))}
            {imStat('Job dates', [imDate(r.from), imDate(r.to)].filter(Boolean).join(' – '))}
            {imStat('Lines', String(lines.length), qty ? 'Total quantity ' + qty.toLocaleString('en-US') : '')}
            {imStat('Location', r.loc, r.subloc)}
          </div>
          {imCard(
            'Work order details',
            <div className="im-kvs">
              {imKv('User wise Work Order No.', r.no)}
              {imKv('Record No.', r.recno)}
              {imKv('Work Order Date', imDate(r.date))}
              {imKv('Bill To Customer', r.client)}
              {imKv('Contract No', r.contract)}
              {imKv('Location', r.loc)}
              {imKv('Sub Location', r.subloc)}
              {imKv('Attention Type', r.attntype)}
              {imKv('From Date', imDate(r.from))}
              {imKv('To Date', imDate(r.to))}
              {imKv('Approval', '', apprPill(a))}
              {imKv('Entered On', imDate(r.createdon))}
              {imKv('Prepared By', r.preparedBy)}
              {imKv('Approved By', a === APPR_APPROVED ? r.approvedBy : '')}
            </div>,
          )}
          {imCard(
            'Work order lines',
            lines.length ? (
              imTable(
                [
                  ['#', 1],
                  ['Line No'],
                  ['Equipment Description'],
                  ['Category'],
                  ['Cost Center'],
                  ['Services'],
                  ['UOM'],
                  ['Quantity', 1],
                ],
                lines.map((l, i) => (
                  <tr key={i}>
                    <td className="num">{i + 1}</td>
                    <td className="code">{l.lineno || ''}</td>
                    <td className="wide">{l.eqdesc || ''}</td>
                    <td className="wide">{l.cat || ''}</td>
                    <td>{wlCc(l)}</td>
                    <td className="wide">{l.svc || ''}</td>
                    <td>{l.uom || ''}</td>
                    <td className="num">{l.qty || ''}</td>
                  </tr>
                )),
              )
            ) : (
              <div className="empty">No lines on this work order.</div>
            ),
            lines.length,
          )}
          {imCard('Remarks', imText(r.remarks, 'No remarks.'))}
        </>
      ),
      foot: (
        <>
          <button className="btn ghost" onClick={() => engine().woPdf(str(r.id), 'view')}>
            Print preview
          </button>
          <button className="btn ghost" onClick={() => engine().woPdf(str(r.id))}>
            ↓ PDF
          </button>
        </>
      ),
    };
  },
  woalloc: (r) => {
    const nums = woAllocRange(r),
      used = imUsedOf(r);
    return {
      eye: 'Allocation of work order',
      title: r.insp || 'No inspector',
      chips: ['Work order ' + (r.from || '') + (r.to ? ' to ' + r.to : '')],
      body: (
        <>
          <div className="im-stats">
            {imStat('From Work Order No', r.from)}
            {imStat('To Work Order No', r.to || r.from)}
            {imStat('Numbers', String(nums.length))}
            {imStat(
              'Used',
              String(used.length),
              nums.length - new Set(used.map((w) => String(w.no).trim())).size + ' still free',
            )}
          </div>
          {imAllocHtml(r)}
          {imCard(
            'Work orders using these numbers',
            used.length ? imWoRows(used) : <div className="empty">None of these numbers is on a work order yet.</div>,
            used.length,
          )}
        </>
      ),
    };
  },
};
/* What a view also reads, fetched fresh while it is already on screen. */
export const IM_NEEDS = {
  contracts: ['contracts', 'workorders'],
  workorders: ['workorders'],
  woalloc: ['woalloc', 'workorders'],
};
export function imView(k, id, back) {
  if (k === 'workorders' && !engineReady()) return loadEngine().then(() => imView(k, id, back));
  if (!collRead(k).some((x) => x.id === id)) return toast('This record is no longer there.', 'err');
  IM_V = { k, id, back: back && IM_V ? { k: IM_V.k, id: IM_V.id } : null };
  imViewDraw();
  openModal('imview');
  document.getElementById('imview-body').scrollTop = 0;
  if (MODULES[k].att) imAttLoad(k, id);
  const again = (c) => {
    if (c && IM_V && IM_V.k === k && IM_V.id === id) imViewDraw();
  };
  IM_NEEDS[k].forEach((x) => recPull(x).then(again));
  if (k === 'contracts') {
    if (!CRM_EQUIPMENT.length)
      crmLoadCatalogRef()
        .then(() => again(1))
        .catch(() => {});
    if (!ACCT_COMPANIES)
      api('/api/accounting/companies')
        .then((r) => {
          set_ACCT_COMPANIES(r);
          again(1);
        })
        .catch(() => {});
  }
}
export function imViewDraw() {
  const { k, id, back } = IM_V,
    r = coll(k).find((x) => x.id === id);
  if (!r) return imViewClose();
  const v = IM_VIEW[k](r),
    b = document.getElementById('imview-body'),
    top = b.scrollTop,
    set = (x, h) => show(document.getElementById('imview-' + x), h);
  set('eye', str(v.eye));
  set('title', str(v.title));
  set(
    'chips',
    v.chips.filter(Boolean).map((c, i) => (
      <span key={i} className="rk-chip">
        {c}
      </span>
    )),
  );
  show(
    b,
    <>
      {v.body}
      {MODULES[k].att ? (
        <div className="rk-card">
          <h4>
            {'Attached documents '}
            <span className="pill b" id="im-att-n">
              {(ATT_SRV[id] || []).length}
            </span>
          </h4>
          <div className="im-tbl" id="im-att">
            {imAttRows(k, id)}
          </div>
        </div>
      ) : null}
    </>,
  );
  b.scrollTop = top;
  set(
    'foot',
    <>
      {back ? (
        <button className="btn ghost" onClick={() => imView(str(back.k), str(back.id))}>
          ← Back
        </button>
      ) : null}
      <button className="rk-del" onClick={() => delRec(str(id), str(k))}>
        Delete
      </button>
      <span className="sp" />
      {v.foot}
      <button className="btn ghost" onClick={() => imViewClose()}>
        Close
      </button>
      <button className="btn" onClick={() => imEdit(str(k), str(id))}>
        Edit
      </button>
    </>,
  );
}
export function imViewClose() {
  IM_V = null;
  closeModal('imview');
}
export function imAttRows(k, id) {
  return attRowsSrv(k, id, true, '14px');
}
export async function imAttLoad(k, id) {
  try {
    ATT_SRV[id] = await api('/api/records/' + k + '/' + encodeURIComponent(id) + '/files');
  } catch (e) {
    if (!ATT_SRV[id]) ATT_SRV[id] = [];
  }
  if (!IM_V || IM_V.id !== id) return;
  const z = document.getElementById('im-att'),
    n = document.getElementById('im-att-n');
  if (z) show(z, imAttRows(k, id));
  if (n) n.textContent = ATT_SRV[id].length;
}
/* Edit: the module's own form in the modal. Opened from a screen that is not
   the module's own (View Work Orders, the contract map), IM_KEY says whose
   form it is, and that screen stays behind it. */
export function imEdit(k, id) {
  if (!collRead(k).some((x) => x.id === id)) return toast('This record is no longer there.', 'err');
  imViewClose();
  set_editId(id);
  renderModule._lk = false;
  set_IM_KEY(route === 'm_' + k ? null : k);
  if (IM_KEY) renderModule();
  else render();
}
/* The generic form, dressed for the modal: its buttons go to the foot. */
export function imEditDress(k, r) {
  const b = document.getElementById('imedit-body'),
    f = document.getElementById('imedit-foot'),
    v = IM_VIEW[k](r),
    set = (x, h) => show(document.getElementById('imedit-' + x), h);
  set('eye', 'Edit — ' + str(v.eye));
  set('title', str(v.title));
  set(
    'chips',
    v.chips.filter(Boolean).map((c, i) => (
      <span key={i} className="rk-chip">
        {c}
      </span>
    )),
  );
  const a = b.querySelector('.card>.card-b>.actions');
  show(f, null);
  if (a) {
    const [save, cancel, ...rest] = [...a.children].filter((x) => x.tagName === 'BUTTON'),
      sp = document.createElement('span');
    sp.className = 'sp';
    // Stand-ins in the foot: the real buttons stay, hidden, where React hears their clicks.
    const stand = (x, go) => {
      const y = x.cloneNode(true);
      y.onclick = go || (() => x.click());
      return y;
    };
    f.append(
      ...rest.map((x) => stand(x)),
      sp,
      stand(cancel, () => imEditClose()),
      stand(save),
    );
    a.style.display = 'none';
  }
  if (k === 'woalloc') append(b, imAllocHtml(r));
  b.scrollTop = 0;
  IM_SNAP = imSnap();
  set_FORM_GUARD(true); // nothing in the background may redraw the form under what is being typed
}
/* What the form holds, to know whether closing it would lose anything. */
export function imSnap() {
  const pick = (l, ks) => l.map((x) => ks.map((y) => String(x[y] == null ? '' : x[y])));
  return JSON.stringify([
    [...document.querySelectorAll('#imedit-body [id^="f-"]')].map((e) => [e.id, e.value]),
    document.getElementById('pl-zone') ? pick(PL, ['code', 'desc', 'unit', 'qty', 'rate', 'disc', 'rem']) : 0,
    document.getElementById('wl-zone') ? pick(WL, ['lineno', 'equip', 'eqdesc', 'cat', 'cc', 'svc', 'uom', 'size', 'qty']) : 0,
  ]);
}
export async function imEditClose() {
  if (
    imSnap() !== IM_SNAP &&
    !(await imAsk({
      title: 'Close without saving?',
      sub: 'The changes you made here will be lost.',
      yes: 'Close without saving',
      no: 'Keep editing',
    }))
  )
    return;
  set_editId(null);
  closeModal('imedit');
  render();
}
/* The warning. Resolves true only when the red button is pressed. */
export function imAsk(o) {
  if (IM_ASK) imAnswer(false);
  const facts = (o.facts || []).filter((f) => f[1] != null && String(f[1]).trim() !== '');
  show(
    document.getElementById('imask-box'),
    <>
      <div className="ia-top">
        <div className="ia-ic">{imSvg(o.del ? 'del' : 'warn')}</div>
        <div style={{ minWidth: '0' }}>
          <h3 id="imask-title">{o.title}</h3>
          <p className="ia-sub">{o.sub || ''}</p>
        </div>
      </div>
      {facts.length ? (
        <div className="ia-facts">
          {facts.map((f, i) => (
            <div key={i} className="rk-kv">
              <span>{f[0]}</span>
              <span>{f[1]}</span>
            </div>
          ))}
        </div>
      ) : null}
      {o.note ? <div className="ia-note">{o.note}</div> : null}
      <div className="ia-btns">
        <button className="btn ghost" id="imask-no" onClick={() => imAnswer(false)}>
          {o.no || 'Cancel'}
        </button>
        <button className="btn ia-yes" id="imask-yes" onClick={() => imAnswer(true)}>
          {o.yes || 'Delete'}
        </button>
      </div>
    </>,
  );
  openModal('imask');
  document.getElementById('imask-no').focus();
  return new Promise((r) => {
    IM_ASK = r;
  });
}
export function imAnswer(v) {
  const r = IM_ASK;
  IM_ASK = null;
  closeModal('imask');
  if (r) r(v);
}
export function imAskDel(o) {
  return imAsk({ del: 1, sub: 'This cannot be undone.', ...o });
}
/* What the warning says for a record of each module. */
export function imDelAsk(k, r) {
  if (k === 'contracts') {
    const n = imWoUsing(r.no).length;
    return imAskDel({
      title: 'Delete contract ' + (r.no || '') + '?',
      facts: [
        ['Client name', r.client],
        ['Contract type', r.ctype],
        ['Value', r.value ? ((r.cur || '') + ' ' + fmt(+r.value)).trim() : ''],
        ['Status', r.status],
      ],
      note: n
        ? n +
          ' work order' +
          (n > 1 ? 's use' : ' uses') +
          ' this contract. ' +
          (n > 1 ? 'They keep' : 'It keeps') +
          ' the contract number, but its price list will no longer be there to pick from.'
        : '',
    });
  }
  if (k === 'workorders') {
    const n = r.no ? lsGet('ir_library', []).filter((x) => engine().irRecHeader(x).wo === String(r.no)).length : 0;
    return imAskDel({
      title: 'Delete work order ' + (r.no || '') + '?',
      facts: [
        ['Record No.', r.recno],
        ['Customer', r.client],
        ['Location', [r.loc, r.subloc].filter(Boolean).join(' / ')],
        ['Status', r.status],
      ],
      note: n
        ? n +
          ' saved report' +
          (n > 1 ? 's name' : ' names') +
          ' this work order. ' +
          (n > 1 ? 'They are' : 'It is') +
          ' not deleted.'
        : '',
    });
  }
  if (k === 'woalloc') {
    const n = imUsedOf(r).length;
    return imAskDel({
      title: 'Delete this allocation?',
      facts: [
        ['Inspector Name', r.insp],
        ['From Work Order No', r.from],
        ['To Work Order No', r.to],
      ],
      note: n
        ? n + ' of these numbers ' + (n > 1 ? 'are' : 'is') + ' on a work order already. Those work orders are not changed.'
        : '',
    });
  }
  return imAskDel({ title: 'Delete this record?' });
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (IM_ASK) {
      e.stopPropagation();
      imAnswer(false);
    } else if (IM_V && !document.querySelector('#pdfmodal.open,#apprlockmodal.open')) imViewClose();
  });
}
