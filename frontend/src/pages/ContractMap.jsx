import { Fragment } from 'react';
import { collRead } from '../modules/crm/services.jsx';
import { fmt, lsGet } from '../modules/core/storage.jsx';
import { APPR_APPROVED, apprOf, woApprCls } from '../modules/core/approval.jsx';
import { imView } from '../modules/core/recordEditor.jsx';
import { pillCls } from '../modules/core/recordModals.jsx';
import { ExportButtons, Kpis } from '../ui/parts.jsx';
import { showPage } from '../ui/show.jsx';

const isOpen = (w) => apprOf(w) !== APPR_APPROVED;
const spaced = (list) =>
  list.map((node, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      {node}
    </Fragment>
  ));
const WorkOrder = ({ w, tip }) => (
  <span className={'pill ' + woApprCls(w)} title={tip ? w.service || '' : undefined}>
    {w.no || ''}
  </span>
);

function Contract({ c, orders }) {
  return (
    <tr className="rowlink" title="View this contract" onClick={() => imView('contracts', c.id)}>
      <td>
        <b>{c.no || ''}</b>
        {c.pricelist && c.pricelist.length > 0 && (
          <>
            {' '}
            <span className="pill v">{c.pricelist.length} rates</span>
          </>
        )}
      </td>
      <td>{c.ctype || ''}</td>
      <td>
        {c.start || ''} → {c.end || ''}
      </td>
      <td className="num">{c.value ? fmt(+c.value) + ' ' + (c.cur || '') : ''}</td>
      <td>
        <span className={'pill ' + pillCls(c.status)}>{c.status || ''}</span>
      </td>
      <td className="num">{orders.length} WO</td>
      <td>
        {spaced(orders.slice(0, 6).map((w) => <WorkOrder w={w} tip />))}
        {orders.length > 6 ? ' …' : ''}
      </td>
    </tr>
  );
}

function Client({ name, contracts, orders, reports }) {
  const open = orders.filter(isOpen).length;
  const orphan = orders.filter((w) => !w.contract || !contracts.some((c) => c.no === w.contract));
  return (
    <>
      <tr className="grp-row">
        <td colSpan="7" style={{ background: 'var(--bg2)', fontWeight: 700 }}>
          {name} <span className="pill b">{contracts.length} contract(s)</span>{' '}
          <span className={'pill ' + (open ? 'a' : 'g')}>{open} open WO</span> <span className="pill v">{reports} report(s)</span>
        </td>
      </tr>
      {!contracts.length && (
        <tr>
          <td colSpan="7" className="empty">
            No contract on file — work orders issued without contract mapping.
          </td>
        </tr>
      )}
      {contracts.map((c) => (
        <Contract key={c.id} c={c} orders={orders.filter((w) => w.contract === c.no)} />
      ))}
      {orphan.length > 0 && (
        <tr>
          <td colSpan="6" style={{ color: 'var(--mut)' }}>
            Work orders without a contract link
          </td>
          <td>{spaced(orphan.map((w) => <WorkOrder w={w} />))}</td>
        </tr>
      )}
    </>
  );
}

function ContractMap() {
  const custs = collRead('customers'),
    ctrs = collRead('contracts'),
    wos = collRead('workorders'),
    lib = lsGet('ir_library', []);
  const names = [
    ...new Set(
      custs
        .map((c) => c.name)
        .concat(
          ctrs.map((c) => c.client),
          wos.map((w) => w.client),
        )
        .filter(Boolean),
    ),
  ];
  const clients = names
    .map((name) => ({
      name,
      contracts: ctrs.filter((c) => c.client === name),
      orders: wos.filter((w) => w.client === name),
      reports: lib.filter((r) => (r.fields && r.fields.client) === name).length,
    }))
    .filter((x) => x.contracts.length || x.orders.length || x.reports);
  const expiring = ctrs.filter((c) => c.status === 'Active' && c.end && new Date(c.end) - Date.now() < 45 * 864e5).length;
  return (
    <>
      <Kpis
        items={[
          {
            l: 'Clients mapped',
            n: names.filter((nm) => ctrs.some((c) => c.client === nm) || wos.some((w) => w.client === nm)).length,
          },
          { l: 'Active contracts', n: ctrs.filter((c) => c.status === 'Active').length },
          { l: 'Open work orders', n: wos.filter(isOpen).length },
          { l: 'Contracts expiring 45d', n: expiring, warn: expiring > 0 },
        ]}
      />
      <div className="card">
        <div className="card-h">
          Client → contract → work order map
          <span className="sp" />
          <ExportButtons id="xt-map" name="contract-map" />
        </div>
        <div className="card-b tblwrap" id="xt-map">
          {clients.length ? (
            <table>
              <thead>
                <tr>
                  <th>Contract</th>
                  <th>Type</th>
                  <th>Period</th>
                  <th className="num">Value</th>
                  <th>Status</th>
                  <th className="num">WOs</th>
                  <th>Work orders</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((x) => (
                  <Client key={x.name} {...x} />
                ))}
              </tbody>
            </table>
          ) : (
            <div className="empty">
              No contracts or work orders yet. Add clients under CRM, then create contracts and work orders in the Inspection
              section.
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export function renderInspMap() {
  showPage(<ContractMap />);
}
