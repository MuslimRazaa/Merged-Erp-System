import { warmEngine } from '../inspection/engine.js';
import { show } from '../../ui/show.jsx';
import { lsDel, lsGet, lsSet, toast } from './storage.jsx';
import { set_APPR_IS_HOD } from './approval.jsx';
import { bootGoTake, nav, route, set_route } from './navigation.js';
import { canSee, pullSharedMaster, roleRank, routeGroup } from './masterData.jsx';
import { drawUserChip } from './shell.jsx';
import { pwCheck } from '../admin/users.jsx';
import { set_APPR_PENDING, set_APPR_PENDING_COUNT, set_LEAVE_PENDING_COUNT, set_PO_PENDING_COUNT } from '../hr/leave.jsx';
import { lvPollPending } from '../hr/leaveRecords.jsx';
import { recBootstrap, recClearCache } from './records.jsx';
import { OB_BUSY, obDrain, obOnlineNow, set_OB_HALT } from './outbox.js';
import { obPanelRender } from './installedApp.jsx';
import { SYNC_CFG_KEY, offlineWhoRender, scheduleAutoSync, syncCfg, syncLog, syncNow, updateSyncBar } from './sync.jsx';
import { render } from './router.jsx';

/* ============ generic module screens ============ */
export let editId = null,
  filterQ = '';
// The module whose form is open in the Inspection edit modal over another screen (imEdit).
export let IM_KEY = null;
// Modules with `per` show that many records a page (listPaged); the page each list is on.
export let LIST_PG = {};
// Modules flagged m.newScreen (e.g. Asset Register) show "+ New Record" on
// the list instead of an inline add-form, and that button opens the form
// as its own full screen, in place of the list, rather than squeezed above
// it. True while that screen is open; reset whenever the module/route is
// left or a save/cancel returns to the list.
export let ADD_SCREEN = false;
// Asset Register's list groups entries by Item (from Item Master); these
// track which item-groups are currently expanded (by item name) and the
// order the groups were last rendered in (so a group header's onclick can
// toggle by plain numeric index instead of embedding the item name itself
// in an HTML attribute, which free-text names make unsafe to do).
export let ASSET_GROUP_OPEN = new Set();
export let ASSET_LIST_ITEMS = [];
export function modKey() {
  return IM_KEY || route.slice(2);
}
/* ================================================================
   AUTH & ROLE-BASED ACCESS
   Users stored hashed (SHA-256 + salt) in this browser / synced DB.
   ================================================================ */
export const ROLES = {
  'Super Admin': { desc: "Full access + can change anyone's role, including other Super Admins", groups: '*' },
  Administrator: { desc: 'Full access + manages roles, but cannot change a Super Admin or grant Super Admin', groups: '*' },
  'Sub Admin': {
    desc: 'Full access + manages roles, but cannot change an Administrator / Super Admin or grant either',
    groups: '*',
  },
  Management: {
    desc: 'All modules, read/write, no user admin',
    groups: [
      'Home',
      'CRM',
      'Sales & AR',
      'Inventory',
      'Procurement',
      'Fixed Assets',
      'Human Resources',
      'Compliance',
      'Accounting',
      'Inspection',
    ],
  },
  Accounts: {
    desc: 'Finance: sales, procurement, accounting',
    groups: ['Home', 'CRM', 'Sales & AR', 'Procurement', 'Accounting'],
  },
  'HR Officer': { desc: 'Human resources only', groups: ['Home', 'Human Resources'] },
  Inspector: { desc: 'Inspection reporting + compliance view', groups: ['Home', 'Inspection', 'Compliance'] },
  'QHSE / Quality': { desc: 'Compliance hub + inspection', groups: ['Home', 'Compliance', 'Inspection'] },
  'Sales / CRM': { desc: 'CRM, quotations, sales & AR', groups: ['Home', 'CRM', 'Sales & AR'] },
  'Store / Logistics': { desc: 'Inventory + procurement', groups: ['Home', 'Inventory', 'Procurement'] },
  Viewer: { desc: 'Dashboard only (read)', groups: ['Home'] },
  User: { desc: 'Can log in; Home + own Leave Requests only', groups: ['Home'] },
};
export let SESSION = null;
/* ---------------- backend API (shares the ISO/LMS MySQL database) ---------------- */
/* ---------------- Inspection: the "in progress" screen ----------------
   Every action on an Inspection screen covers the page until it is
   finished: it is up the moment Save is pressed, says what is going on,
   and takes the clicks and keys meanwhile, so nothing is pressed twice.

   api() puts it up for anything that changes data, so a new button in
   Inspection has it without being told to. Work that is not a save - a PDF,
   a report opened with its photographs - asks for it with pbRun().
   Background work (the outbox, a first-time upload of old local records)
   passes quiet:true and never shows it.

   Steps that follow each other closely read as one: it stays up for a
   moment after each. After 15 s it offers a way out, so a dead connection
   does not lock the page. */
export let PB_N = 0,
  PB_AT = 0,
  PB_OFF = null,
  PB_LONG = null,
  PB_HID = false;
export function pbOn() {
  try {
    return !!SESSION && routeGroup(route) === 'Inspection';
  } catch (e) {
    return false;
  }
}
export function pbBlocking() {
  const el = document.getElementById('pagebusy');
  return !!el && el.classList.contains('on') && !el.classList.contains('done');
}
export function pbShow(text) {
  PB_N++;
  clearTimeout(PB_OFF);
  const el = document.getElementById('pagebusy');
  if (!el || PB_HID) return;
  if (!pbBlocking()) {
    PB_AT = Date.now();
    document.getElementById('pb-text').textContent = text || 'Please wait…';
    clearTimeout(PB_LONG);
    PB_LONG = setTimeout(() => el.classList.add('long'), 15000);
  }
  el.classList.remove('done');
  el.classList.add('on');
}
export function pbHide() {
  PB_N = Math.max(0, PB_N - 1);
  if (PB_N) return;
  clearTimeout(PB_OFF);
  PB_OFF = setTimeout(() => {
    // nothing followed: the page is free again
    const el = document.getElementById('pagebusy');
    PB_HID = false;
    clearTimeout(PB_LONG);
    if (!el) return;
    el.classList.add('done');
    PB_OFF = setTimeout(() => el.classList.remove('on', 'done', 'long'), Math.max(0, 400 - (Date.now() - PB_AT))); // never just a flash
  }, 120);
}
export function pbDismiss() {
  PB_HID = true;
  const el = document.getElementById('pagebusy');
  if (el) el.classList.remove('on', 'done', 'long');
}
/* The screen stays up until p settles; p is handed back as it is. */
export function pbHold(text, p) {
  if (!pbOn()) return p;
  pbShow(text);
  Promise.resolve(p).then(pbHide, pbHide);
  return p;
}
/* Runs fn under the screen. It is painted first, so it shows even when fn
   keeps the browser busy (drawing a PDF). Outside Inspection: just fn(). */
export function pbRun(text, fn) {
  if (!pbOn()) return fn();
  return pbHold(
    text,
    new Promise((r) => {
      let d = 0;
      const go = () => {
        if (!d) {
          d = 1;
          r();
        }
      };
      requestAnimationFrame(() => setTimeout(go, 0));
      setTimeout(go, 120);
    }).then(fn),
  );
}
/* A picture being read and resized (before its onload is set). */
export function pbImg(img) {
  if (pbOn()) {
    pbShow('Adding the picture…');
    img.addEventListener('load', pbHide);
    img.addEventListener('error', pbHide);
  }
  return img;
}
/* Reports go through the outbox. Wait for it, but not for long: the report is
   already safe on this machine, and photographs over a phone signal can take
   minutes - then it carries on in the background as it always has. */
export function pbQueue(text, queued) {
  if (!pbOn() || !obOnlineNow()) return queued;
  return pbHold(
    text,
    (async () => {
      try {
        await queued;
        const sent = (async () => {
          if (OB_BUSY) await OB_BUSY;
          return obDrain();
        })();
        const n = await Promise.race([sent, new Promise((r) => setTimeout(r, 8000, 'late'))]);
        if (n === 'late') toast('Saved on this machine \u2014 still going up to the server in the background.', 'info');
        else if (n) {
          render();
          obPanelRender();
          updateSyncBar();
        }
      } catch (e) {
        console.warn('[outbox]', e);
      }
    })(),
  );
}
/* What the screen says for a request, or '' when it stays away. */
export function pbTextFor(path, opts) {
  const m = String(opts.method || 'GET').toUpperCase();
  if (m === 'GET' || opts.quiet || /^\/api\/(auth|notifications|ncr)\//.test(path) || !pbOn()) return '';
  if (opts.busy) return opts.busy;
  if (m === 'DELETE') return 'Deleting…';
  return typeof FormData !== 'undefined' && opts.body instanceof FormData ? 'Uploading…' : 'Saving…';
}
export function api(path, opts = {}) {
  const t = pbTextFor(path, opts);
  return t ? pbHold(t, apiSend(path, opts)) : apiSend(path, opts);
}
export async function apiSend(path, opts = {}) {
  const token = localStorage.getItem('erp_jwt');
  // FormData bodies (file uploads) must NOT get a manual Content-Type —
  // the browser sets multipart/form-data with the correct boundary itself;
  // overriding it here would corrupt the upload.
  const isFormData = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  /* A request that never reached the server is marked `offline`, so a
     caller can tell "the server said no" from "there is no server".
     Everything that comes back with a status - 401, 403, 500 - is the
     server's answer and stands on its own. */
  let res;
  try {
    res = await fetch(path, {
      ...opts,
      headers: {
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(opts.headers || {}),
      },
    });
  } catch (e) {
    throw Object.assign(new Error('No connection to the server.'), { offline: true, cause: e });
  }
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    const own = /^\/api\/auth\//.test(path);
    /* The token ran out (12h) while the shared ERP/ISO sign-in is still live:
       a fresh token is fetched once and the request tried again, so nobody
       is asked for a password mid-way through their work. */
    if (!own && token && !opts._ssoRetry && (await ssoRenew())) return apiSend(path, { ...opts, _ssoRetry: true });
    localStorage.removeItem('erp_jwt');
    if (!own && SESSION && !SESSION.offline) setTimeout(ssoWatch, 0);
    throw Object.assign(new Error(body.error || 'Session expired \u2014 please log in again.'), { authFailed: true });
  }
  // Extra fields an endpoint's error body carries beyond .message (e.g.
  // payroll's {locked:true, monthLabel:'September 2026'}) ride along on the
  // thrown Error itself, so a caller that needs them doesn't have to
  // re-parse res.json() — existing callers that only ever read e.message
  // are unaffected.
  if (!res.ok) throw Object.assign(new Error(body.error || res.statusText), body);
  return body;
}
/* ================================================================
   ONE SIGN-IN FOR ERP AND THE ISO PORTAL

   Signing in here or on iso.ptis.co leaves a shared session cookie on
   .ptis.co (HttpOnly - no script here ever sees it; see backend/sso.js).
   - Opening the ERP with no session of its own asks /api/auth/sso, which
     signs in from that cookie without a password.
   - Signing out here revokes it for both; signing out in the ISO portal
     revokes the session this ERP token belongs to, and ssoWatch notices
     (on focus, and every minute) and signs this tab out too.
   - Somebody else signing in on this browser (in either app) replaces the
     shared session, and this tab follows them.
   Offline sessions are left alone: there is no server to ask.
   ================================================================ */
export let SSO_RENEWING = null,
  SSO_WATCHING = false;
/* A new token for the SAME person, from the still-live shared session. */
export function ssoRenew() {
  if (!SSO_RENEWING)
    SSO_RENEWING = (async () => {
      try {
        if (!SESSION || SESSION.offline) return false;
        const res = await fetch('/api/auth/sso', { method: 'POST', cache: 'no-store' });
        if (!res.ok) return false;
        const r = await res.json();
        if (!r.token || !r.user || r.user.id !== SESSION.uid) return false;
        localStorage.setItem('erp_jwt', r.token);
        const cfg = syncCfg();
        cfg.token = r.token;
        localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(cfg));
        return true;
      } catch (e) {
        return false;
      } finally {
        setTimeout(() => {
          SSO_RENEWING = null;
        }, 0);
      }
    })();
  return SSO_RENEWING;
}
/* Is this tab still signed in as far as the shared session is concerned? */
export async function ssoWatch() {
  if (SSO_WATCHING || !SESSION || SESSION.offline || document.hidden || navigator.onLine === false) return;
  SSO_WATCHING = true;
  try {
    if (localStorage.getItem('erp_jwt')) {
      try {
        await api('/api/auth/me');
        return;
      } catch (e) {
        if (!e.authFailed) return;
      }
    }
    let r = null,
      err = null;
    try {
      r = await api('/api/auth/sso', { method: 'POST' });
    } catch (e) {
      if (e.offline) return;
      err = e;
    }
    if (r && r.token) {
      const other = r.user.id !== SESSION.uid;
      applySession(r);
      if (other) toast('Signed in as ' + r.user.name + ' \u2014 they signed in on this browser.', 'info');
      return;
    }
    /* Local only: the shared session is already gone (or belongs to someone
       who has no ERP access - theirs must not be ended from here). */
    await logout(true);
    lerr(
      err && err.noErpAccess ? err.message : 'You were signed out \u2014 you signed out in the ISO portal or another ERP tab.',
    );
  } finally {
    SSO_WATCHING = false;
  }
}
/* ================================================================
   SIGNING IN WITH NO INTERNET

   An inspector on a remote site has to be able to open this app, and
   /api/auth/login needs a network. So a machine is taught to check the
   password itself.

   At a successful online sign-in - the one moment the password is in hand
   - PBKDF2-SHA256 is run over it against a fresh 16-byte salt, and the
   salt and the derived bytes are stored. The password itself is never
   stored and never derivable from what is: that is the whole point of a
   slow KDF with a high iteration count. Signing in offline derives the
   same bytes from what was typed and compares them.

   The role and profile the server returned are kept beside the verifier,
   so an offline session carries exactly the permissions the server last
   granted - not more.

   None of this involves the server and the server is unchanged.
   ================================================================ */
export const OFF_ITER = 310000; // deliberately slow to derive
export function offlineAble() {
  // PBKDF2 lives in crypto.subtle, which browsers only expose on https or
  // localhost - the same condition a service worker needs, so a correctly
  // served install always has it.
  return typeof crypto !== 'undefined' && crypto.subtle && crypto.getRandomValues;
}
export function offHex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function offBytes(hex) {
  const o = new Uint8Array(hex.length / 2);
  for (let i = 0; i < o.length; i++) o[i] = parseInt(hex.substr(i * 2, 2), 16);
  return o;
}
export async function offDerive(pw, saltHex, iter) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: offBytes(saltHex), iterations: iter, hash: 'SHA-256' },
    key,
    256,
  );
  return offHex(bits);
}
/* Compared without leaking, through the difference, how much of it matched. */
export function offSame(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export function offVault() {
  return lsGet('offline_auth', {});
}
export function offVaultSet(v) {
  lsSet('offline_auth', v);
}
/* Remember this sign-in, so the next one can happen with no network. */
export async function offlineRemember(employeeId, pw, user) {
  if (!offlineAble() || !employeeId || !pw) return false;
  try {
    const salt = offHex(crypto.getRandomValues(new Uint8Array(16)));
    const hash = await offDerive(pw, salt, OFF_ITER);
    const v = offVault();
    v[String(employeeId).toLowerCase()] = { salt, iter: OFF_ITER, hash, user, at: Date.now() };
    offVaultSet(v);
    return true;
  } catch (e) {
    console.warn('offline sign-in could not be prepared:', e.message);
    return false;
  }
}
/* Check a password against what this machine remembers. Returns the stored
   user on a match, null on a mismatch, and undefined when there is nothing
   remembered for that ID - three different things the caller has to say
   three different ways. */
export async function offlineVerify(employeeId, pw) {
  const rec = offVault()[String(employeeId || '').toLowerCase()];
  if (!rec || !rec.salt || !rec.hash) return undefined;
  if (!offlineAble()) return undefined;
  try {
    const hash = await offDerive(pw, rec.salt, rec.iter || OFF_ITER);
    return offSame(hash, rec.hash) ? rec.user : null;
  } catch (e) {
    return undefined;
  }
}
export function offlineKnown() {
  return Object.keys(offVault()).length > 0;
}
/* Deliberate, and separate from signing out: signing out in the field must
   leave the inspector able to sign back in. */
export function offlineForget() {
  if (
    !confirm(
      'Forget offline sign-in on this machine?\n\nAfter this, signing in here will need a connection to the server until the next successful online sign-in.',
    )
  )
    return;
  lsDel('offline_auth');
  offlineWhoRender();
  toast('This machine will no longer sign in offline.', 'ok');
}
/* An offline session has no server token, so nothing that needs one is
   attempted; everything else reads the local store and works. */
export function offlineApply(user) {
  SESSION = {
    uid: user.id,
    user: user.employeeId,
    name: user.name,
    role: user.role,
    desig: user.desig || '',
    at: new Date().toISOString(),
    offline: true,
  };
  lsSet('session', SESSION);
  document.getElementById('login').style.display = 'none';
  document.body.classList.remove('locked');
  if (!canSee(routeGroup(route))) set_route('dashboard');
  bootGoTake();
  drawUserChip();
  nav();
  render();
  bootDone();
  updateSyncBar();
}
export function lerr(msg) {
  const e = document.getElementById('l-err');
  e.textContent = msg;
  e.style.display = 'block';
}
/* ---------------- Admin / User login tabs ---------------- */
export let LOGIN_TYPE = 'user';
export function switchLoginType(t) {
  LOGIN_TYPE = t;
  document.getElementById('lt-user').classList.toggle('active', t === 'user');
  document.getElementById('lt-admin').classList.toggle('active', t === 'admin');
  document.getElementById('l-submit').textContent = t === 'admin' ? 'Admin Login' : 'User Login';
  document.getElementById('l-err').style.display = 'none';
}
export async function showLogin() {
  document.body.classList.add('locked');
  let setup = false;
  try {
    setup = !(await api('/api/auth/status')).setup;
  } catch (e) {
    /* backend/DB unreachable — fall back to the sign-in form */
  }
  document.getElementById('l-form').style.display = setup ? 'none' : 'block';
  document.getElementById('l-setup').style.display = setup ? 'block' : 'none';
  document.getElementById('l-sub').textContent = setup
    ? 'First run — sign in with your ISO/LMS employee ID to become ERP Administrator'
    : 'Sign in to Premier ERP';
  document.getElementById('l-err').style.display = 'none';
  document.getElementById('login').style.display = 'flex';
  bootDone();
}
export async function doSetup() {
  const employeeId = document.getElementById('s-user').value.trim(),
    pw = document.getElementById('s-pass').value,
    desig = document.getElementById('s-desig').value.trim();
  if (!employeeId || !pw) return lerr('Employee ID and password are required.');
  try {
    applySession(
      await api('/api/auth/claim-admin', { method: 'POST', body: JSON.stringify({ employeeId, password: pw, desig }) }),
    );
  } catch (e) {
    lerr(e.message);
  }
}
export async function doLogin() {
  const employeeId = document.getElementById('l-user').value.trim(),
    pw = document.getElementById('l-pass').value;
  if (!employeeId || !pw) return lerr('Employee ID and password are required.');
  try {
    const r = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ employeeId, password: pw }) });
    /* Admin and User are separate login tabs: same real credentials
       (same employees table ISO uses) either way, but each tab only
       accepts the matching role. */
    const admin = roleRank(r.user.role) >= 2;
    if (LOGIN_TYPE === 'admin' && !admin)
      return lerr('This account does not have Administrator access. Use the User login instead.');
    if (LOGIN_TYPE === 'user' && admin) return lerr('This is an Administrator account. Use the Admin login instead.');
    applySession(r);
    offlineRemember(employeeId, pw, r.user); // so the next one needs no network
  } catch (e) {
    /* The server said no - wrong password, no ERP role - and that answer
       stands whether or not this machine could also check it. */
    if (!e.offline) return lerr(e.message);
    // No answer at all: fall back to what this machine remembers.
    lerr('No connection to the server \u2014 checking this machine\u2019s records\u2026');
    const user = await offlineVerify(employeeId, pw);
    if (user === undefined) {
      return lerr(
        offlineKnown()
          ? 'No connection to the server, and this machine has no offline sign-in for ' +
              employeeId +
              '. Sign in once with a connection first.'
          : offlineAble()
            ? 'No connection to the server, and nobody has signed in on this machine yet. The first sign-in needs a connection.'
            : 'No connection to the server. Offline sign-in needs the app to be served over https (or from localhost) \u2014 tell your administrator.',
      );
    }
    if (user === null) return lerr('Wrong employee ID or password.');
    const admin = roleRank(user.role) >= 2;
    if (LOGIN_TYPE === 'admin' && !admin)
      return lerr('This account does not have Administrator access. Use the User login instead.');
    if (LOGIN_TYPE === 'user' && admin) return lerr('This is an Administrator account. Use the Admin login instead.');
    offlineApply(user);
    toast('Signed in offline \u2014 your work is saved on this machine and will sync when a connection returns.', 'info');
  }
}
export function applySession(r) {
  localStorage.setItem('erp_jwt', r.token);
  SESSION = {
    uid: r.user.id,
    user: r.user.employeeId,
    name: r.user.name,
    role: r.user.role,
    desig: r.user.desig || '',
    at: new Date().toISOString(),
  };
  lsSet('session', SESSION);
  const cfg = syncCfg();
  cfg.url = cfg.url || window.location.origin;
  cfg.token = r.token;
  cfg.interval = cfg.interval || 5;
  localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(cfg));
  document.getElementById('login').style.display = 'none';
  document.body.classList.remove('locked');
  if (!canSee(routeGroup(route))) set_route('dashboard');
  bootGoTake();
  drawUserChip();
  nav();
  render();
  bootDone();
  pullSharedMaster();
  recBootstrap();
  updateSyncBar();
  scheduleAutoSync();
  lvPollPending();
  pwCheck();
  if (canSee('Inspection')) warmEngine();
  /* There is a fresh token now. Anything the queue was holding because the
     last one had expired goes straight away, rather than waiting for a
     timer or for somebody to find the button. */
  set_OB_HALT('');
  obDrain().then((n) => {
    if (n) {
      syncLog('Sent ' + n + ' queued item(s).');
      render();
    }
    obPanelRender();
    updateSyncBar();
  });
  if (navigator.onLine) setTimeout(syncNow, 800);
}
export function logout(localOnly) {
  const tok = localStorage.getItem('erp_jwt');
  if (localOnly !== true)
    fetch('/api/auth/logout', { method: 'POST', keepalive: true, headers: tok ? { Authorization: 'Bearer ' + tok } : {} }).catch(
      () => {},
    );
  SESSION = null;
  lsSet('session', null);
  localStorage.removeItem('erp_jwt');
  recClearCache();
  const cfg = syncCfg();
  cfg.token = '';
  localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(cfg));
  const slot = document.getElementById('lv-inbox-slot');
  if (slot) show(slot, null);
  set_LEAVE_PENDING_COUNT(0);
  set_PO_PENDING_COUNT(0);
  /* Whether this person may approve went with their session. */
  set_APPR_PENDING_COUNT(0);
  set_APPR_PENDING([]);
  set_APPR_IS_HOD(false);
  document.getElementById('l-user').value = '';
  document.getElementById('l-pass').value = '';
  return showLogin();
}

/* Other files change these through here: an import is read-only. */
export function set_editId(v) {
  return (editId = v);
}
export function set_filterQ(v) {
  return (filterQ = v);
}
export function set_LIST_PG(v) {
  return (LIST_PG = v);
}
export function set_ADD_SCREEN(v) {
  return (ADD_SCREEN = v);
}
export function set_IM_KEY(v) {
  return (IM_KEY = v);
}
export function set_ASSET_LIST_ITEMS(v) {
  return (ASSET_LIST_ITEMS = v);
}
export function set_SESSION(v) {
  return (SESSION = v);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  document.addEventListener(
    'keydown',
    (e) => {
      if (pbBlocking() && !(e.target.closest && e.target.closest('#pagebusy'))) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
}
