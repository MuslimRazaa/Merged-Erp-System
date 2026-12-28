import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { openModal, toast } from './storage.jsx';
import { MODULES } from './modules.jsx';
import { EXTRA_NAV, GROUPS, GROUP_NAV_ORDER, go, grpLabel, modAdminOnly, roleText, route } from './navigation.js';
import { SESSION, logout, modKey } from './auth.js';
import { backup } from './backup.js';
import { offlineWhoRender, syncNow } from './sync.jsx';
import { canManageRoles, canSee, isSuperAdmin } from './masterData.jsx';

/* ================================================================
   App shell: line icons (sidebar, top bar, page banner), global page
   search (Ctrl+K), page banner, help card.
   ================================================================ */
export const NAV_SVG = {
  home: (
    <>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
      <path d="M9.5 21v-6h5v6" />
    </>
  ),
  calcheck: (
    <>
      <rect x="3" y="4.5" width="18" height="16.5" rx="2" />
      <path d="M16 2.5v4M8 2.5v4M3 10h18" />
      <path d="m9 15 2 2 4-4" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4.5" width="18" height="16.5" rx="2" />
      <path d="M16 2.5v4M8 2.5v4M3 10h18" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M21.5 20a6.5 6.5 0 0 0-4-6" />
    </>
  ),
  usercog: (
    <>
      <circle cx="10" cy="8" r="4" />
      <path d="M3 21a7 7 0 0 1 10.5-6" />
      <circle cx="18" cy="17" r="2.5" />
      <path d="M18 13v1.5M18 19.5V21M14 17h1.5M20.5 17H22" />
    </>
  ),
  cog: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" />
      <circle cx="12" cy="12" r="7" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  activity: <path d="M3 12h4l3-8 4 16 3-8h4" />,
  filetext: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h6M9 9h1" />
    </>
  ),
  filesign: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="m8 16 2-2 2 2 3-3" />
    </>
  ),
  cart: (
    <>
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
      <path d="M2.5 3h3l2.6 12.4a1.5 1.5 0 0 0 1.5 1.1h8.6a1.5 1.5 0 0 0 1.5-1.1L21.5 7H6.2" />
    </>
  ),
  receipt: (
    <>
      <path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21z" />
      <path d="M9 8h6M9 12h6M9 16h4" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12M7 10l5 5 5-5" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15V3M7 8l5-5 5 5" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </>
  ),
  package: (
    <>
      <path d="M21 8 12 3 3 8v8l9 5 9-5z" />
      <path d="M3 8l9 5 9-5M12 13v8" />
    </>
  ),
  swap: (
    <>
      <path d="M7 4 3 8l4 4M3 8h14" />
      <path d="m17 12 4 4-4 4M21 16H7" />
    </>
  ),
  chart: <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />,
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </>
  ),
  clipboard: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 2.5h6v3H9zM9 11h6M9 15h4" />
    </>
  ),
  clipcheck: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 2.5h6v3H9zM9 13l2 2 4-4" />
    </>
  ),
  truck: (
    <>
      <path d="M2 6h11v10H2zM13 9h4l4 4v3h-8" />
      <circle cx="6" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  wallet: (
    <>
      <path d="M3 7a2 2 0 0 1 2-2h13v4" />
      <path d="M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z" />
      <circle cx="16" cy="14.5" r="1" />
    </>
  ),
  building: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="1" />
      <path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3" />
    </>
  ),
  tag: (
    <>
      <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
      <circle cx="7.5" cy="7.5" r="1.5" />
    </>
  ),
  wrench: <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" />,
  radio: (
    <>
      <circle cx="12" cy="12" r="2" />
      <path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19A10 10 0 0 1 5 5" />
    </>
  ),
  table: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M3 15h18M9 4v16" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </>
  ),
  banknote: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6 12h.01M18 12h.01" />
    </>
  ),
  flag: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  cap: (
    <>
      <path d="m2 9 10-5 10 5-10 5z" />
      <path d="M6 11v5c3 2 9 2 12 0v-5M22 9v6" />
    </>
  ),
  check: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="m8 12 3 3 5-6" />
    </>
  ),
  alert: (
    <>
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4M12 17h.01" />
    </>
  ),
  shield: <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />,
  heart: (
    <>
      <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z" />
      <path d="M3.5 12h5l1.5-3 2.5 6 1.5-3h6.5" />
    </>
  ),
  present: (
    <>
      <path d="M3 4h18M4 4v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V4M12 16v4M8 21h8" />
      <path d="m8 11 3-3 2 2 3-3" />
    </>
  ),
  gauge: (
    <>
      <path d="M12 14l4-4" />
      <path d="M3.3 17a9 9 0 1 1 17.4 0" />
      <circle cx="12" cy="14" r="1" />
    </>
  ),
  award: (
    <>
      <circle cx="12" cy="9" r="6" />
      <path d="m8.5 14-1.5 7 5-3 5 3-1.5-7" />
    </>
  ),
  refresh: (
    <>
      <path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8" />
      <path d="M21 3v5h-5M3 21v-5h5" />
    </>
  ),
  coins: (
    <>
      <circle cx="9" cy="9" r="6" />
      <path d="M15.5 9.2a6 6 0 1 1-6.3 6.3" />
    </>
  ),
  list: <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />,
  pen: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
    </>
  ),
  book: (
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z" />
      <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
    </>
  ),
  scale: (
    <>
      <path d="M12 3v18M7 21h10M5 7h14" />
      <path d="m5 7-3 7a3 3 0 0 0 6 0zM19 7l-3 7a3 3 0 0 0 6 0z" />
    </>
  ),
  trend: (
    <>
      <path d="m3 17 6-6 4 4 8-8" />
      <path d="M14 7h7v7" />
    </>
  ),
  layers: (
    <>
      <path d="m12 2 10 5-10 5L2 7z" />
      <path d="m2 12 10 5 10-5M2 17l10 5 10-5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </>
  ),
  percent: (
    <>
      <path d="M19 5 5 19" />
      <circle cx="6.5" cy="6.5" r="2.5" />
      <circle cx="17.5" cy="17.5" r="2.5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  folder: <path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z" />
      <circle cx="12" cy="9" r="2.5" />
    </>
  ),
  edit: (
    <>
      <path d="M11 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6" />
      <path d="M18.5 2.5a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  map: (
    <>
      <path d="m9 4-6 3v13l6-3 6 3 6-3V4l-6 3z" />
      <path d="M9 4v13M15 7v13" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  bell: (
    <>
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
      <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
    </>
  ),
  chevdown: <path d="m6 9 6 6 6-6" />,
  chevright: <path d="m9 6 6 6-6 6" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  external: (
    <>
      <path d="M14 3h7v7M21 3l-9 9" />
      <path d="M19 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
    </>
  ),
  headset: (
    <>
      <path d="M3 14v-2a9 9 0 0 1 18 0v2" />
      <path d="M21 15a2 2 0 0 1-2 2h-1v-6h1a2 2 0 0 1 2 2zM3 15a2 2 0 0 0 2 2h1v-6H5a2 2 0 0 0-2 2z" />
      <path d="M19 17v1a3 3 0 0 1-3 3h-3" />
    </>
  ),
  logout: <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
  server: (
    <>
      <rect x="3" y="3" width="18" height="7" rx="2" />
      <rect x="3" y="14" width="18" height="7" rx="2" />
      <path d="M7 6.5h.01M7 17.5h.01" />
    </>
  ),
};
export function navSvg(name) {
  const d = NAV_SVG[name];
  if (!d) return '';
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {d}
    </svg>
  );
}
// sidebar route / module key -> icon (anything unmapped keeps its old glyph)
export const NAV_ICON = {
  dashboard: 'home',
  leave_requests: 'calcheck',
  overtime: 'clock',
  my_card: 'mail',
  ncr_home: 'alert',
  crm_customers: 'users',
  crm_services: 'cog',
  leads: 'target',
  activities: 'activity',
  crm_quotations: 'filetext',
  crm_qt_report: 'chart',
  salesorders: 'cart',
  invoices: 'receipt',
  receipts: 'download',
  items: 'package',
  stockmoves: 'swap',
  inv_stock_report: 'chart',
  inv_stock_txn_report: 'list',
  crm_rfqs: 'mail',
  purchaseorders: 'clipboard',
  grns: 'truck',
  vendorbills: 'filetext',
  payments: 'wallet',
  assets: 'tag',
  maintenance: 'wrench',
  hr_employees: 'users',
  hr_attendance: 'radio',
  hr_report: 'table',
  hr_holidays: 'sun',
  hr_payroll: 'banknote',
  hr_payroll_slips: 'receipt',
  hr_leave_records: 'flag',
  trainings: 'cap',
  docs: 'filetext',
  dcr_list: 'refresh',
  audits: 'check',
  ncrs: 'alert',
  risks: 'shield',
  hse: 'heart',
  mgtreviews: 'present',
  calibrations: 'gauge',
  apiq2: 'award',
  gl_companies: 'building',
  gl_fx: 'coins',
  gl_coa: 'list',
  gl_je: 'pen',
  gl_ledger: 'book',
  gl_tb: 'scale',
  gl_pl: 'trend',
  gl_bs: 'layers',
  gl_cons: 'globe',
  gl_taxes: 'percent',
  gl_refs: 'info',
  insp_report: 'clipcheck',
  insp_list: 'folder',
  woalloc: 'grid',
  insplocs: 'pin',
  contracts: 'filesign',
  workorders: 'edit',
  insp_wo_view: 'eye',
  insp_map: 'map',
  users: 'usercog',
  iso_admin: 'shield',
};
export const GROUP_ICON = {
  Home: 'home',
  CRM: 'users',
  'Sales & AR': 'receipt',
  Inventory: 'package',
  Procurement: 'cart',
  'Fixed Assets': 'wrench',
  'Human Resources': 'users',
  Compliance: 'shield',
  Accounting: 'book',
  Inspection: 'clipcheck',
  Administration: 'usercog',
};
// Page banner: the page's own icon, section kicker, title, breadcrumb.
export function pageHeroSet(group, title) {
  const key = route.startsWith('m_') ? modKey() : route;
  const h1 = document.getElementById('title');
  const words = String(title || '')
    .trim()
    .split(/\s+/);
  if (h1 && words.length > 1)
    show(
      h1,
      <>
        {words.slice(0, -1).join(' ')} <span className="hl">{words[words.length - 1]}</span>
      </>,
    );
  const ic = document.getElementById('ph-ic');
  if (ic) show(ic, navSvg(NAV_ICON[key] || GROUP_ICON[group] || 'filetext'));
  const bc = document.getElementById('ph-bc');
  if (bc)
    show(
      bc,
      <>
        <a onClick={() => go('dashboard')}>Home</a>
        {group && group !== 'Home' ? (
          <>
            <span className="sep">›</span>
            <span>{grpLabel(group)}</span>
          </>
        ) : null}
        <span className="sep">›</span>
        <span>{title}</span>
      </>,
    );
}
/* ---- global page search (top bar, Ctrl+K) ----
   Lists exactly what the sidebar offers this user (same group order, same
   GROUP_NAV_ORDER filtering, admin-only screens left out), filtered by
   page or section name; Enter / click opens it. */
export let GS_SEL = 0;
export function gsItems() {
  const out = [];
  const addX = (x, g) => {
    out.push({ r: x.id, n: x.name, g, k: x.id });
    (x.children || []).forEach((c) => out.push({ r: c.id, n: c.name, g, k: c.id }));
  };
  const addM = (k, m, g) => {
    if (!modAdminOnly(k) && !m.hidden) out.push({ r: 'm_' + k, n: m.name, g, k });
  };
  GROUPS.filter((g) => canSee(g)).forEach((g) => {
    const order = GROUP_NAV_ORDER[g];
    if (order) {
      order.forEach((id) => {
        const x = (EXTRA_NAV[g] || []).find((e) => e.id === id);
        if (x) return addX(x, g);
        const m = MODULES[id];
        if (m && m.g === g) addM(id, m, g);
      });
    } else {
      (EXTRA_NAV[g] || []).forEach((x) => {
        if (!x.when || x.when()) addX(x, g);
      });
      Object.entries(MODULES)
        .filter(([k, m]) => m.g === g)
        .forEach(([k, m]) => addM(k, m, g));
    }
  });
  if (canManageRoles()) out.push({ r: 'users', n: 'Users & Roles', g: 'Administration', k: 'users' });
  if (isSuperAdmin()) out.push({ r: 'iso_admin', n: 'ISO Admin Password', g: 'Administration', k: 'iso_admin' });
  return out;
}
export function gsMatches() {
  const el = document.getElementById('gsearch');
  const q = (el ? el.value : '').trim().toLowerCase();
  const all = gsItems();
  if (!q) return all.slice(0, 12);
  return all
    .filter((i) => i.n.toLowerCase().includes(q) || i.g.toLowerCase().includes(q))
    .sort((a, b) => (b.n.toLowerCase().startsWith(q) ? 1 : 0) - (a.n.toLowerCase().startsWith(q) ? 1 : 0))
    .slice(0, 12);
}
export function gsFilter() {
  const list = document.getElementById('gs-list');
  if (!list || !SESSION) return;
  const items = gsMatches();
  if (GS_SEL >= items.length) GS_SEL = Math.max(0, items.length - 1);
  show(
    list,
    items.length ? (
      items.map((i, ix) => (
        <div
          key={ix}
          className={`gs-item${ix === GS_SEL ? ' on' : ''}`}
          onMouseDown={(event) => {
            event.preventDefault();
            gsGo(str(i.r));
          }}
        >
          {navSvg(NAV_ICON[i.k] || GROUP_ICON[i.g] || 'filetext')}
          <span>{i.n}</span>
          <small>{grpLabel(i.g)}</small>
        </div>
      ))
    ) : (
      <div className="gs-empty">No page matches.</div>
    ),
  );
  list.classList.add('open');
}
export function gsHide() {
  const l = document.getElementById('gs-list');
  if (l) l.classList.remove('open');
}
export function gsGo(r) {
  const el = document.getElementById('gsearch');
  if (el) {
    el.value = '';
    el.blur();
  }
  gsHide();
  GS_SEL = 0;
  document.getElementById('sidebar').classList.remove('open');
  go(r);
}
export function gsKey(e) {
  const items = gsMatches();
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    GS_SEL = Math.min(GS_SEL + 1, items.length - 1);
    gsFilter();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    GS_SEL = Math.max(GS_SEL - 1, 0);
    gsFilter();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (items[GS_SEL]) gsGo(items[GS_SEL].r);
  } else if (e.key === 'Escape') {
    e.target.blur();
    gsHide();
  }
}
// "Need Help? Contact Support" (sidebar). Set SUPPORT_EMAIL to send people
// straight to an inbox; until then it says who to ask.
export const SUPPORT_EMAIL = '';
export function supportOpen() {
  if (SUPPORT_EMAIL) {
    location.href = 'mailto:' + SUPPORT_EMAIL + '?subject=' + encodeURIComponent('Premier ERP support');
    return;
  }
  toast('For help, please contact your ERP administrator.', 'info');
}
export function drawUserChip() {
  const el = document.getElementById('userchip-slot');
  if (el) show(el, userChip());
}
export function userChip() {
  if (!SESSION) return <span id="userchip" />;
  const ini = SESSION.name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const item = (ic, label, fnc, cls) => (
    <button
      className={`uc-item${cls ? ` ${cls}` : ''}`}
      onClick={() => {
        ucClose();
        fnc();
      }}
    >
      {navSvg(ic)}
      <span>{label}</span>
    </button>
  );
  return (
    <span className="userchip" id="userchip">
      <button className="uc-btn" onClick={(event) => ucToggle(event)} title="Account">
        <span className="uav">{ini}</span>
        <span className="uc-txt">
          <b>{SESSION.name}</b>
          <small>{roleText(SESSION.role)}</small>
        </span>
        {navSvg('chevdown')}
      </button>
      <div className="uc-menu" onClick={(event) => event.stopPropagation()}>
        <div className="uc-head">
          <b>{SESSION.name}</b>
          <small>
            {SESSION.desig ? SESSION.desig + ' · ' : ''}
            {roleText(SESSION.role)}
            {SESSION.user ? (
              <>
                {' · Emp '}
                {SESSION.user}
              </>
            ) : null}
          </small>
        </div>
        {item('refresh', 'Sync now', () => syncNow())}
        {item('server', 'Server settings', () => {
          offlineWhoRender();
          openModal('syncmodal');
        })}
        {item('download', 'Backup', () => backup())}
        {item('upload', 'Restore', () => document.getElementById('restore-file').click())}
        <div className="uc-div" />
        {item('logout', 'Sign out', () => logout(), 'danger')}
      </div>
    </span>
  );
}
export function ucToggle(ev) {
  if (ev) ev.stopPropagation();
  const u = document.getElementById('userchip');
  if (u) u.classList.toggle('open');
}
export function ucClose() {
  const u = document.getElementById('userchip');
  if (u) u.classList.remove('open');
}

/* Other files change these through here: an import is read-only. */
export function set_GS_SEL(v) {
  return (GS_SEL = v);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K') && !document.body.classList.contains('locked')) {
      const el = document.getElementById('gsearch');
      if (el) {
        e.preventDefault();
        el.focus();
        el.select();
      }
    }
  });
  // static shell icons (the markup is plain HTML, drawn before any script)
  (function () {
    const put = (id, n) => {
      const e = document.getElementById(id);
      if (e) show(e, navSvg(n));
    };
    put('menu-toggle', 'menu');
    put('gs-ic', 'search');
    put('help-ic', 'headset');
    put('help-arrow', 'chevright');
  })();
}
