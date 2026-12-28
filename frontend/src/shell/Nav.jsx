import {
  EXTRA_NAV,
  GROUPS,
  GROUP_NAV_ORDER,
  NAV_EXPANDED,
  go,
  grpLabel,
  modAdminOnly,
  navToggleExpand,
  route,
} from '../modules/core/navigation.js';
import { MODULES } from '../modules/core/modules.jsx';
import { canManageRoles, canSee, isSuperAdmin } from '../modules/core/masterData.jsx';
import { LEAVE_PENDING_COUNT } from '../modules/hr/leave.jsx';
import { NCR_BOX } from '../modules/compliance/ncr.jsx';
import { NavIcon } from '../ui/parts.jsx';

const NcrDot = () => (NCR_BOX.count > 0 ? <span className="nc-dot">{NCR_BOX.count}</span> : null);

function Item({ id, icon, glyph, name, sub, children }) {
  return (
    <button className={'nitem' + (sub ? ' sub' : '') + (route === id ? ' on' : '')} onClick={() => go(id)}>
      <NavIcon id={icon} glyph={glyph} />
      <span>{name}</span>
      {children}
    </button>
  );
}

function ScreenItem({ x }) {
  if (x.when && !x.when()) return null; // a page only for those it has something for
  const badge =
    x.id === 'ncr_home' ? (
      <NcrDot />
    ) : x.id === 'leave_requests' && LEAVE_PENDING_COUNT > 0 ? (
      <>
        {' '}
        <span className="pill r">{LEAVE_PENDING_COUNT}</span>
      </>
    ) : null;
  if (!x.children || !x.children.length)
    return (
      <Item id={x.id} icon={x.id} glyph={x.ic} name={x.name}>
        {badge}
      </Item>
    );
  // A dropdown opens by itself while one of its screens is showing.
  const open = x.children.some((c) => route === c.id) || NAV_EXPANDED.has(x.id);
  return (
    <>
      <Item id={x.id} icon={x.id} glyph={x.ic} name={x.name}>
        {badge}
        <span
          className="nchev"
          style={{ cursor: 'pointer', transform: open ? 'rotate(90deg)' : undefined }}
          onClick={(e) => {
            e.stopPropagation();
            navToggleExpand(x.id);
          }}
        >
          ▸
        </span>
      </Item>
      {open && x.children.map((c) => <Item key={c.id} sub id={c.id} icon={c.id} glyph={c.ic} name={c.name} />)}
    </>
  );
}

function groupItems(g) {
  const screens = EXTRA_NAV[g] || [];
  const screen = (x) => (x.when && !x.when() ? null : <ScreenItem key={x.id} x={x} />);
  const register = (k, m) =>
    modAdminOnly(k) || m.hidden ? null : (
      <Item key={'m_' + k} id={'m_' + k} icon={k} glyph={m.ic} name={m.name}>
        {k === 'ncrs' && <NcrDot />}
      </Item>
    );
  const order = GROUP_NAV_ORDER[g];
  const items = order
    ? order.map((id) => {
        const x = screens.find((e) => e.id === id);
        if (x) return screen(x);
        const m = MODULES[id];
        return m && m.g === g ? register(id, m) : null;
      })
    : [
        ...screens.map(screen),
        ...Object.entries(MODULES)
          .filter(([, m]) => m.g === g)
          .map(([k, m]) => register(k, m)),
      ];
  return items.filter(Boolean);
}

/* The sidebar menu: only the sections this person's role may open. */
export default function Nav() {
  return (
    <>
      {GROUPS.filter((g) => canSee(g)).map((g) => {
        const items = groupItems(g);
        return items.length ? (
          <div className="ngrp" key={g}>
            <h5>{grpLabel(g)}</h5>
            {items}
          </div>
        ) : null;
      })}
      {canManageRoles() && (
        <div className="ngrp">
          <h5>Administration</h5>
          <Item id="users" icon="users" glyph={'\u26bf'} name="Users & Roles" />
          {isSuperAdmin() && <Item id="iso_admin" icon="iso_admin" glyph={'\u26bf'} name="ISO Admin Password" />}
        </div>
      )}
    </>
  );
}
