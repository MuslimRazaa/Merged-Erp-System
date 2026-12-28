import { show } from '../../ui/show.jsx';
import { on, str } from '../../ui/dom.js';
import { imView } from '../core/recordEditor.jsx';
import { esc } from '../core/storage.jsx';
import { APPROVALS, APPR_INPROC, apprLabel, apprOf, apprPill } from '../core/approval.jsx';
import { route } from '../core/navigation.js';
import { pbRun } from '../core/auth.js';
import { coll } from '../crm/services.jsx';
import { recPull } from '../core/records.jsx';
import { selx } from '../core/searchSelect.jsx';
import { imActs, imIc } from '../core/recordEditor.jsx';
import { woPdfNow } from './workOrderPdf.js';
import { ExportButtons } from '../../ui/parts.jsx';
import { render } from '../core/router.jsx';

/* ================================================================
   ROUTER
   ================================================================ */
/* ============ view work orders =================================
   Read-only screen over the Work Orders module: search by work
   order no. / record no. / customer, narrow by work-order date
   range and status, open a record for editing, or print any of
   them (or every match) as the company work-order form.
   ============================================================== */
export let WOV = { q: '', from: '', to: '', status: '' };
export function woViewRows() {
  const q = (WOV.q || '').trim().toLowerCase();
  return coll('workorders')
    .filter((r) => {
      if (WOV.status && apprLabel(apprOf(r)) !== WOV.status) return false;
      if (WOV.from && (!r.date || r.date < WOV.from)) return false;
      if (WOV.to && (!r.date || r.date > WOV.to)) return false;
      if (!q) return true;
      return [r.recno, r.no, r.client, r.loc, r.subloc, r.contract, r.attntype, apprLabel(apprOf(r))].some((v) =>
        String(v == null ? '' : v)
          .toLowerCase()
          .includes(q),
      );
    })
    .sort((a, b) => (+b.recno || 0) - (+a.recno || 0));
}
export function woViewTable() {
  const rows = woViewRows();
  if (!rows.length) return <div className="empty">No work order matches this search.</div>;
  return (
    <table>
      <thead>
        <tr>
          <th>Record No.</th>
          <th>Work Order #</th>
          <th>Work Order Date</th>
          <th>Bill To Customer</th>
          <th>Location</th>
          <th>From</th>
          <th>To</th>
          <th className="num">Lines</th>
          <th>Approval</th>
          <th className="no-print im-acts">Actions</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="rowlink" onClick={() => imView('workorders', str(r.id))}>
            <td>{r.recno || ''}</td>
            <td>
              <b>{r.no || ''}</b>
            </td>
            <td className="im-nw">{r.date || ''}</td>
            <td>{r.client || ''}</td>
            <td>{[r.loc, r.subloc].filter(Boolean).join(' / ')}</td>
            <td className="im-nw">{r.from || ''}</td>
            <td className="im-nw">{r.to || ''}</td>
            <td className="num">{(r.wlines || []).length}</td>
            <td>{apprPill(apprOf(r))}</td>
            {imActs(
              'workorders',
              r.id,
              imIc('pdf', 'Download PDF', () => woPdf(r.id)),
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
export function woViewSet(k, v) {
  WOV[k] = v;
  const z = document.getElementById('wov-table');
  if (z) show(z, woViewTable());
  const c = document.getElementById('wov-count');
  if (c) c.textContent = woViewRows().length;
}
export function woViewClear() {
  WOV = { q: '', from: '', to: '', status: '' };
  render();
}
export function woViewPdfAll() {
  const rows = woViewRows();
  if (!rows.length) {
    alert('Nothing to download — no work order matches this search.');
    return;
  }
  if (
    rows.length > 15 &&
    !confirm(rows.length + ' work orders will download as ' + rows.length + ' separate PDF files. Continue?')
  )
    return;
  pbRun('Preparing ' + rows.length + ' PDF' + (rows.length > 1 ? 's' : '') + '…', async () => {
    for (const r of rows) {
      woPdfNow(r.id);
      await new Promise((n) => setTimeout(n, 350));
    }
  }); // staggered — browsers drop simultaneous downloads
}
export function renderWoView() {
  // recEnsure only re-renders the module screen, and this page has a route of
  // its own, so ask for the refresh here and redraw when something arrives
  recPull('workorders').then((c) => {
    if (c && route === 'insp_wo_view') render();
  });
  const all = coll('workorders'),
    rows = woViewRows();
  const statuses = APPROVALS.map(apprLabel);
  show(
    document.getElementById('content'),
    <>
      <div className="kpis">
        {[
          { l: 'Work orders', n: all.length },
          { l: 'In process', n: all.filter((r) => apprOf(r) === APPR_INPROC).length },
          { l: 'Showing', n: rows.length },
          { l: 'Lines (shown)', n: rows.reduce((s, r) => s + (r.wlines || []).length, 0) },
        ].map((x, i) => (
          <div key={i} className="kpi">
            <span>{x.l}</span>
            <b>{x.n}</b>
          </div>
        ))}
      </div>
      <div className="card no-print">
        <div className="card-h">Search work orders</div>
        <div className="card-b">
          <div className="fgrid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))' }}>
            <div className="field">
              <label>Work order # / record no. / customer</label>
              <input
                type="search"
                defaultValue={str(WOV.q)}
                placeholder="8921"
                onInput={(event) => woViewSet('q', event.currentTarget.value)}
              />
            </div>
            <div className="field">
              <label>Work order date from</label>
              <input
                type="date"
                defaultValue={str(WOV.from)}
                ref={on('change', (event) => woViewSet('from', event.currentTarget.value))}
              />
            </div>
            <div className="field">
              <label>Work order date to</label>
              <input
                type="date"
                defaultValue={str(WOV.to)}
                ref={on('change', (event) => woViewSet('to', event.currentTarget.value))}
              />
            </div>
            <div className="field">
              <label>Approval</label>
              {selx(
                'wov-status',
                WOV.status,
                statuses,
                (v) => {
                  woViewSet('status', v);
                },
                'All',
              )}
            </div>
          </div>
          <div className="actions">
            <button className="btn ghost" onClick={() => woViewClear()}>
              Clear filters
            </button>
            <span className="sp" />
            <button className="btn ghost" onClick={() => woViewPdfAll()}>
              ↓ PDF of every match
            </button>
          </div>
        </div>
      </div>
      <div className="card">
        <div className="card-h">
          {'Work orders '}
          <span className="pill b" id="wov-count">
            {rows.length}
          </span>
          <span className="sp" />
          <ExportButtons id="wov-table" name="work-orders" />
        </div>
        <div className="card-b tblwrap" id="wov-table">
          {woViewTable()}
        </div>
      </div>
    </>,
  );
}
