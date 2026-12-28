import { Fragment } from 'react';
import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { obDiscard, obRetryAll } from './outbox.js';
import { esc, lsDel, lsGet, lsSet, toast } from './storage.jsx';
import { api } from './auth.js';
import { isAdmin } from './masterData.jsx';
import { IR_LIB } from '../inspection/equipmentPicker.jsx';
import { IR_LIB_AT, IR_LIB_BUSY, irImgPrune, irImgQueue, set_IR_LIB_AT, set_IR_LIB_BUSY } from './photos.js';
import { OB_HALT, obAll, obDrain, obJobLabel, obPendingFor } from './outbox.js';

/* ================================================================
   THE INSTALLED APP

   The service worker is what makes this open on a site with no internet:
   it keeps the page, the drawings and pdf-lib on the machine. Once it is
   registered the machine runs the build it installed, so an update stops
   being automatic and becomes a decision - which is how it was asked for.

   A new build installs and waits. This asks the server whether that build
   has been released to the field, and only then offers it. Applying it is
   a click, never a background reload: nobody loses a half-typed report to
   one.
   ================================================================ */
export let SW_REG = null,
  SW_WAITING = null,
  SW_VER = null,
  SW_RELOADING = false;
export function swAble() {
  /* Both a service worker and the cryptography offline sign-in needs are
     withheld on plain http, which is why these two turn on together. */
  return 'serviceWorker' in navigator && window.isSecureContext;
}
export async function swVersion() {
  try {
    SW_VER = await api('/api/app-version');
  } catch (e) {
    SW_VER = null;
  }
  return SW_VER;
}
/* Is there a build sitting on this machine, installed and waiting? */
export function swHasWaiting() {
  return !!(SW_REG && SW_REG.waiting);
}
/* Should it be offered? If one is waiting, yes - and that is the whole
   test, because the server hands out only the released build. A worker
   that installed itself here is therefore a build somebody deliberately
   released; there is nothing left for this side to second-guess. */
export function swMayOffer() {
  return swHasWaiting();
}
export function swBannerHtml() {
  if (!swMayOffer()) return '';
  return (
    <div
      id="swbar"
      className="no-print"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '8px 14px',
        background: '#0b3b6f',
        color: '#fff',
        fontSize: '12.5px',
      }}
    >
      <span>A new version of the app is ready on this machine.</span>
      <span style={{ flex: '1' }} />
      <button className="btn small" onClick={() => swApply()}>
        Apply and reload
      </button>
      <button className="btn ghost small" style={{ color: '#fff', borderColor: '#ffffff66' }} onClick={() => swDismiss()}>
        Later
      </button>
    </div>
  );
}
export function swBannerRender() {
  const slot = document.getElementById('swbar-slot');
  if (!slot) return;
  show(slot, lsGet('sw_dismissed', '') === ((SW_VER && SW_VER.build) || '?') ? null : swBannerHtml());
}
export function swDismiss() {
  lsSet('sw_dismissed', (SW_VER && SW_VER.build) || '?');
  swBannerRender();
  toast('Left as it is. Apply it from Server settings whenever you like.', 'info');
}
/* The one place skipWaiting is asked for, and only ever from a click. */
export function swApply() {
  if (!swHasWaiting()) return toast('Nothing is waiting to be applied.', 'info');
  /* The editor draft is written to the store as it is typed and offered
     back after a reload, so this cannot lose a report - but say so, since
     a reload mid-report is alarming. */
  SW_RELOADING = true;
  lsDel('sw_dismissed');
  SW_REG.waiting.postMessage({ type: 'activate' });
  /* If the worker does not take over - it may already have - reload
     anyway rather than leaving the person looking at a dead button. */
  setTimeout(() => {
    if (SW_RELOADING) location.reload();
  }, 2500);
}
export async function swRegister() {
  if (!swAble()) return;
  try {
    SW_REG = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch (e) {
    console.warn('the app could not be installed for offline use:', e.message);
    return;
  }
  await swVersion();
  /* A worker already waiting from a previous visit. */
  if (SW_REG.waiting) swBannerRender();
  SW_REG.addEventListener('updatefound', () => {
    const w = SW_REG.installing;
    if (!w) return;
    w.addEventListener('statechange', async () => {
      // 'installed' with a controller already present means: waiting
      if (w.state === 'installed' && navigator.serviceWorker.controller) {
        await swVersion();
        swBannerRender();
      }
    });
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!SW_RELOADING) return; // somebody else's activation; leave it
    SW_RELOADING = false;
    location.reload();
  });
}
/* Asked for from Server settings. A check costs one request and is the
   thing to try when a machine seems to be running something old. */
export async function swCheck() {
  await swVersion();
  swReleaseRender();
  if (!swAble()) return toast('This app is not being served over https, so it cannot be installed for offline use.', 'err');
  if (!SW_REG) return toast('The app is not installed on this machine yet \u2014 reload once with a connection.', 'err');
  try {
    await SW_REG.update();
    await swVersion();
    swBannerRender();
    swPanelRender();
    toast(
      swHasWaiting() ? 'A new version is ready \u2014 see the bar at the top.' : 'This machine is running the current version.',
      'ok',
    );
  } catch (e) {
    toast('Could not check: ' + e.message, 'err');
  }
}
export function swPanelHtml() {
  if (!swAble())
    return (
      <>
        <span className="pill r">Not installed</span>
        {' Offline use needs the app served over https (or from localhost).'}
      </>
    );
  const v = SW_VER;
  const lines = [];
  lines.push(
    navigator.serviceWorker.controller ? (
      <>
        <span className="pill g">Installed</span>
        {' This machine can open the app with no internet.'}
      </>
    ) : (
      <>
        <span className="pill b">Installing</span>
        {' Finishing the offline copy — keep this page open a moment.'}
      </>
    ),
  );
  if (v)
    lines.push(
      <div>
        {'Serving: '}
        <code>{v.build}</code>
        {v.released ? null : (
          <>
            {' '}
            <span className="hint">(nothing released yet — whatever is on the server)</span>
          </>
        )}
      </div>,
    );
  if (swHasWaiting())
    lines.push(
      <div>
        <span className="pill b">Update ready</span>{' '}
        <button className="btn small" onClick={() => swApply()}>
          Apply and reload
        </button>
      </div>,
    );
  lines.push(
    <div style={{ marginTop: '8px' }}>
      <button className="btn ghost small" onClick={() => swCheck()}>
        Check for updates
      </button>{' '}
      <button className="btn ghost small" style={{ color: '#b42318' }} onClick={() => swForget()}>
        Remove offline copy
      </button>
    </div>,
  );
  return lines;
}
/* What to reach for when a machine behaves as though it is running
   something old. Here rather than in the browser's developer tools,
   because somebody will have to do this over a phone one day. */
export async function swForget() {
  if (
    !confirm(
      'Remove the offline copy from this machine?\n\n' +
        'Saved reports and anything waiting to be sent are NOT touched \u2014 they are stored separately.\n\n' +
        'The app will need a connection to open until it has installed itself again.',
    )
  )
    return;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('premier-erp-')).map((n) => caches.delete(n)));
    toast('Offline copy removed. Reload with a connection to install it again.', 'ok');
    SW_REG = null;
    swPanelRender();
    swBannerRender();
  } catch (e) {
    toast('Could not remove it: ' + e.message, 'err');
  }
}
/* ---- releasing a build to the field ---------------------------------
   One decision for every machine, so it is Administrator-only here as
   well as on the server, and it asks before it acts. */
export function swReleaseHtml() {
  if (!isAdmin()) return '';
  const v = SW_VER;
  if (!v) return <span className="hint">The server could not be reached, so there is nothing to release.</span>;
  const out = [];
  out.push(
    <div>
      {'On the server now: '}
      <code>{v.staged || '?'}</code>
      {v.stagedPending ? (
        <>
          {' '}
          <span className="pill b">not released</span>
        </>
      ) : (
        <>
          {' '}
          <span className="pill g">released</span>
        </>
      )}
    </div>,
  );
  out.push(
    <div>
      {'The field is running: '}
      <code>{v.released || v.build}</code>
      {v.releasedAt ? (
        <>
          {' '}
          <span className="hint">
            {'since '}
            {String(v.releasedAt).slice(0, 10)}
            {v.releasedBy ? (
              <>
                {', by '}
                {v.releasedBy}
              </>
            ) : null}
          </span>
        </>
      ) : null}
    </div>,
  );
  if (v.stagedPending)
    out.push(
      <div style={{ marginTop: '6px' }}>
        <button className="btn small" onClick={() => swRelease(str(v.staged))}>
          Release this build to the field
        </button>
      </div>,
    );
  const others = (v.builds || []).filter((b) => b.build !== (v.released || v.build));
  if (others.length) {
    out.push(
      <div style={{ marginTop: '8px' }}>
        <b>Kept on the server</b>
        <div className="hint">Releasing an earlier one puts the field back on it — that is the rollback.</div>
        {others.map((b, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '2px 0' }}>
            <code>{b.build}</code>
            <span className="hint">{String(b.at).slice(0, 10)}</span>
            <button className="btn ghost small" style={{ marginLeft: 'auto' }} onClick={() => swRelease(str(b.build))}>
              Release this
            </button>
          </div>
        ))}
      </div>,
    );
  }
  return out;
}
export function swReleaseRender() {
  const el = document.getElementById('sw-release');
  if (el) show(el, swReleaseHtml());
}
export async function swRelease(build) {
  const v = SW_VER || {};
  const back = (v.builds || []).some((b) => b.build === build) && build !== v.staged;
  if (
    !confirm(
      (back ? 'Put the field back on build ' : 'Release build ') +
        build +
        '?\n\n' +
        'Every machine will be offered it the next time it has a connection, and ' +
        'each inspector chooses when to apply it. Nothing is applied for them.',
    )
  )
    return;
  try {
    await api('/api/app-version/release', { method: 'POST', body: JSON.stringify({ build }) });
    await swVersion();
    swReleaseRender();
    swPanelRender();
    toast('Build ' + build + ' released. Machines will be offered it as they connect.', 'ok');
  } catch (e) {
    toast('Not released \u2014 ' + e.message, 'err');
  }
}
export function swPanelRender() {
  const el = document.getElementById('sw-panel');
  if (el) show(el, swPanelHtml());
}
/* ---- what the inspector sees ---------------------------------------- */
export function obPanelHtml() {
  const q = obAll();
  if (!q.length)
    return (
      <>
        <span className="pill g">Nothing waiting</span>
        {' Everything saved here has reached the server.'}
      </>
    );
  /* Two situations reach this: a token that expired while they were out of
     range, and a session signed in offline that never had one. Both are
     answered the same way, so the wording claims neither. */
  const halt =
    OB_HALT === 'auth' ? (
      <div style={{ marginBottom: '6px' }}>
        <span className="pill r">Sign in needed</span>
        {
          ' This machine has no current sign-in with the server, so none of this can be sent yet. Sign in again with a connection and it all goes by itself — nothing here has been given up on.'
        }
      </div>
    ) : (
      ''
    );
  const row = (j) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '3px 0', fontSize: '12.5px' }}>
      {j.blocked ? <span className="pill r">Set aside</span> : <span className="pill b">Waiting</span>}
      <span>{obJobLabel(j)}</span>
      {j.lastErr ? (
        <span className="hint" title={j.lastErr}>
          {'— '}
          {j.lastErr.slice(0, 60)}
        </span>
      ) : null}
      {j.blocked ? (
        <button className="btn ghost small" style={{ marginLeft: 'auto', color: '#b42318' }} onClick={() => obDiscard(str(j.id))}>
          Discard
        </button>
      ) : null}
    </div>
  );
  return (
    <>
      {halt}
      <div>
        {q.map((x, i) => (
          <Fragment key={i}>{row(x, i)}</Fragment>
        ))}
      </div>
      <button className="btn ghost small" style={{ marginTop: '8px' }} onClick={() => obRetryAll()}>
        Try all again now
      </button>
    </>
  );
}
export function obPanelRender() {
  const el = document.getElementById('outbox-list');
  if (el) show(el, obPanelHtml());
}

export function irLibLocal() {
  return lsGet('ir_library', []);
}
export function irLibSetLocal(v) {
  lsSet('ir_library', v);
}
/* What belongs to this machine and not to the record: the flag saying it
   still has to go up, and the word this screen shows for that. Left on,
   they are stored on the server and come back to every other machine as
   a state that was never theirs. */
/* _dirty and _sync are this machine's bookkeeping and are not the
   server's business. approval is: it is what the live system shows, and
   what the queue gated on, so it goes up with the record. */
export function irLibClean(r) {
  const c = JSON.parse(JSON.stringify(r));
  delete c._dirty;
  delete c._sync;
  return c;
}
/* One-time rescue: reports that only ever existed in this browser are sent up
   one at a time (a report carries photographs, so a single bulk body would be
   far too large). INSERT IGNORE on the server, so nothing is overwritten. */
export async function irLibMigrate() {
  if (lsGet('irlibmig', false)) return;
  for (const r of irLibLocal()) {
    if (!r || !r.id || r._local) continue; // kept here on purpose
    try {
      await api('/api/records/' + IR_LIB + '/import', {
        method: 'POST',
        body: JSON.stringify({ records: [irLibClean(r)] }),
        quiet: true,
      });
    } catch (e) {
      return;
    } // offline — try again next time
  }
  lsSet('irlibmig', true);
}
/* Reports flagged as unsent that the queue does not know about - filed by
   a build before the queue existed, or left behind by a failed import -
   are put on it. The sending itself is the queue's work now: this used to
   walk the library and return at the first failure, which meant one report
   the server refused kept every report filed after it from ever going. */
export async function irLibPush() {
  irLibLocal().forEach((r) => {
    // _local: a record kept on this machine on purpose - the sample reports
    // are specimens to look at, not anybody's work, and the server is not
    // the place for them
    if (!r || !r._dirty || r._local) return;
    if (obPendingFor(IR_LIB, r.id)) return;
    irImgQueue(r, null); // thinned, like every other save
  });
  await obDrain();
  return true;
}
export async function irLibPull(force) {
  if (IR_LIB_BUSY) return IR_LIB_BUSY;
  if (!force && IR_LIB_AT && Date.now() - IR_LIB_AT < 15000) return false;
  set_IR_LIB_BUSY(
    (async () => {
      try {
        await irLibMigrate();
        await irLibPush();
        const server = await api('/api/records/' + IR_LIB);
        set_IR_LIB_AT(Date.now());
        // anything saved here that hasn't reached the server yet must
        // survive, and so must anything kept here on purpose
        const mine = irLibLocal().filter(
          (r) => r && (r._local || r._dirty || obPendingFor(IR_LIB, r.id)) && !server.some((s) => s.id === r.id),
        );
        const merged = server.concat(mine);
        if (JSON.stringify(irLibLocal()) === JSON.stringify(merged)) return false;
        irLibSetLocal(merged);
        irImgPrune(); // a report can stop referring to a picture here
        return true;
      } catch (e) {
        console.warn('report library pull failed:', e.message);
        return false;
      } finally {
        set_IR_LIB_BUSY(null);
      }
    })(),
  );
  return IR_LIB_BUSY;
}
