import { show } from '../../ui/show.jsx';
import { offlineForget } from './auth.js';
import { P, closeModal, esc, kvGet, kvSet, openModal, toast, today } from './storage.jsx';
import { roleText } from './navigation.js';
import { offVault, offlineAble } from './auth.js';
import { isAdmin } from './masterData.jsx';
import { SERVER_MODS } from './records.jsx';
import { OB_HALT, OB_KEY, apprHeld, obBlocked, obCount, obDrain, obHalt, obPendingReports } from './outbox.js';
import { obPanelRender, swPanelRender, swReleaseRender } from './installedApp.jsx';
import { allKeys } from './backup.js';
import { render } from './router.jsx';

/* ================================================================
   SYNC ENGINE — offline-first, pushes all perp_* keys
   ================================================================ */
export const SYNC_CFG_KEY = 'perp_sync_cfg',
  SYNC_META_KEY = 'perp_sync_meta';
export function syncCfg() {
  try {
    return JSON.parse(localStorage.getItem(SYNC_CFG_KEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}
export function syncMeta() {
  try {
    return JSON.parse(localStorage.getItem(SYNC_META_KEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}
export function setSyncMeta(m) {
  try {
    localStorage.setItem(SYNC_META_KEY, JSON.stringify(m));
  } catch (e) {}
}
export function strHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  }
  return String(h);
}
export function syncLog(msg) {
  const el = document.getElementById('synclog');
  if (!el) return;
  el.textContent = (new Date().toLocaleTimeString() + ' — ' + msg + '\n' + el.textContent).split('\n').slice(0, 40).join('\n');
}
export function setSyncStatus(mode, text) {
  const bar = document.getElementById('syncchip');
  bar.classList.remove('online', 'offline', 'err');
  bar.classList.add(mode);
  document.getElementById('synctext').textContent = text;
}
/* Who this machine can let in with no connection. Worth being able to
   read before a laptop leaves for a site, and worth being able to clear
   when it comes back. */
export function offlineWhoHtml() {
  if (!offlineAble())
    return (
      <>
        <span className="pill r">Not available</span>
        {
          ' This app is being served over plain http, so the browser withholds the cryptography offline sign-in needs. Serve it over https (or from localhost) and it turns on by itself — a service worker needs the same thing.'
        }
      </>
    );
  const v = offVault();
  const ids = Object.keys(v);
  if (!ids.length)
    return (
      'Nobody yet. The first sign-in on this machine needs a connection; after that, ' +
      'that person can sign in here with no internet at all.'
    );
  return (
    <>
      {ids.map((k, i) => {
        const u = v[k].user || {};
        return (
          <div key={i}>
            {'• '}
            <b>{u.employeeId || k}</b>
            {' — '}
            {u.name || ''} <span className="pill">{roleText(u.role || '')}</span>
            {v[k].at ? (
              <>
                {' '}
                <span className="hint">
                  {'since '}
                  {today(new Date(v[k].at))}
                </span>
              </>
            ) : null}
          </div>
        );
      })}
      <button className="btn ghost small" style={{ marginTop: '8px' }} onClick={() => offlineForget()}>
        Forget offline sign-in on this machine
      </button>
    </>
  );
}
export function offlineWhoRender() {
  const el = document.getElementById('offline-who');
  if (el) show(el, offlineWhoHtml());
  obPanelRender();
  swPanelRender();
  swReleaseRender();
  // the release controls are an administrator's business and nobody else's
  const wrap = document.getElementById('sw-release-wrap');
  if (wrap) wrap.style.display = isAdmin() ? '' : 'none';
}
export function saveSyncSettings() {
  const cfg = {
    url: document.getElementById('sync-url').value.trim().replace(/\/+$/, ''),
    token: document.getElementById('sync-token').value.trim(),
    interval: parseInt(document.getElementById('sync-interval').value) || 0,
  };
  localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(cfg));
  closeModal('syncmodal');
  scheduleAutoSync();
  updateSyncBar();
  if (cfg.url && navigator.onLine) syncNow();
}
/* Keys the old whole-blob sync must leave alone: its own bookkeeping, UI
   state, the per-user login session (pushing/pulling it would hand one
   person's session to another), and every server-backed register — those
   are saved record-by-record through /api/records instead. */
export function syncSkip(k) {
  if (k === SYNC_CFG_KEY || k === SYNC_META_KEY || k === P + 'ui_route' || k === P + 'session') return true;
  if (k.startsWith(P + 'recmig_')) return true;
  /* The report library is one value holding every report. Pushed as a blob
     with last-write-wins, of two inspectors who both filed offline the one
     who reconnects second replaces the other's whole library. Reports go
     record by record through the outbox instead. */
  if (k === P + 'ir_library') return true;
  /* This machine's list of what it still owes the server, and the bytes
     waiting to go with it. Another machine must never receive either: it
     would re-send work it never did, under its own user, and lose its own
     queue in the process. */
  if (k === P + OB_KEY || k.startsWith(P + 'ob_file_')) return true;
  /* The verifier that lets this machine sign somebody in with no
     connection. Per-machine on purpose; it does not leave. */
  if (k === P + 'offline_auth') return true;
  // The locations list lives on the server (job_log_locations); each machine only caches it.
  if (k === P + 'job_locations') return true;
  return SERVER_MODS.has(k.slice(P.length)) || k === P + 'quotes'; // 'quotes' is a read-only mirror of the CRM quotations
}
export function syncKeys() {
  return allKeys().filter((k) => !syncSkip(k));
}
export function dirtyKeys() {
  const meta = syncMeta();
  return syncKeys().filter((k) => {
    const v = kvGet(k);
    if (v == null) return false;
    return !meta[k] || meta[k].hash !== strHash(v);
  });
}
export function updateSyncBar() {
  const cfg = syncCfg();
  const d = dirtyKeys().length;
  /* What is actually owed to the server, counted the way an inspector
     thinks about it: in reports, not in requests. */
  const reports = obPendingReports(),
    jobs = obCount(),
    stuck = obBlocked().length;
  const owed = reports
    ? reports + ' report' + (reports === 1 ? '' : 's') + ' pending sync'
    : jobs
      ? jobs + ' item' + (jobs === 1 ? '' : 's') + ' pending sync'
      : '';
  const warn = stuck ? ' \u00b7 ' + stuck + ' needs attention' : '';
  /* Reports and work orders still being written are not owed to anybody.
     They are said separately, and never as a problem: the inspector chose
     this, and a count that mixed them in would read as work going
     missing. */
  const held = apprHeld().length;
  const inproc = held ? ' \u00b7 ' + held + ' in process' : '';
  /* A dead token is the one state where what is owed is not going
     anywhere until the person does something, so it is said first. */
  if (OB_HALT === 'auth' && (reports || jobs)) {
    setSyncStatus('err', (owed || 'Queue') + ' \u00b7 sign in to send');
    return;
  }
  if (stuck) {
    setSyncStatus('err', (owed || 'Queue') + warn);
    return;
  }
  if (!cfg.url) {
    setSyncStatus('offline', (owed || 'Local only') + inproc);
    return;
  }
  if (!navigator.onLine) {
    setSyncStatus('offline', (owed || (d ? d + ' queued' : 'Offline \u2014 saved locally')) + inproc);
    return;
  }
  setSyncStatus('online', (owed || (d ? d + ' pending' : 'Synced')) + inproc);
}
export let syncBusy = false;
export async function syncNow() {
  const cfg = syncCfg();
  if (!cfg.url) {
    offlineWhoRender();
    openModal('syncmodal');
    return;
  }
  if (!navigator.onLine) {
    syncLog('Offline — queued until connection returns.');
    updateSyncBar();
    return;
  }
  if (syncBusy) return;
  syncBusy = true;
  /* The one press that sends a released report or work order. */
  await obDrain(true); // what we owe, before what we are given
  obPanelRender();
  /* The blob sync below carries its own configured token and can succeed
     while the outbox - which is what actually holds a filed report - has
     no sign-in at all. Said plainly here, or pressing this button reports
     success over work that has not moved. */
  if (obHalt() === 'auth' && obCount()) {
    const r = obPendingReports();
    const what = r ? r + ' report' + (r === 1 ? '' : 's') : obCount() + ' item' + (obCount() === 1 ? '' : 's');
    toast(
      'This machine has no current sign-in with the server, so ' +
        what +
        ' cannot be sent yet. Sign out and sign in again with this connection ' +
        '— nothing has been lost.',
      'err',
    );
  }
  const headers = { 'Content-Type': 'application/json' };
  if (cfg.token) headers['Authorization'] = 'Bearer ' + cfg.token;
  try {
    const pr = await fetch(cfg.url + '/sync/pull', { headers });
    if (!pr.ok) throw new Error('pull HTTP ' + pr.status);
    const remote = await pr.json();
    const meta = syncMeta();
    let pulled = 0;
    Object.entries(remote.keys || {}).forEach(([k, rec]) => {
      if (!k.startsWith(P) || syncSkip(k)) return;
      const localV = kvGet(k);
      const localTs = (meta[k] && meta[k].ts) || 0;
      const localDirty = localV != null && (!meta[k] || meta[k].hash !== strHash(localV));
      if (rec.ts > localTs && !localDirty) {
        kvSet(k, rec.value);
        meta[k] = { ts: rec.ts, hash: strHash(rec.value) };
        pulled++;
      }
    });
    const push = {};
    let pushed = 0;
    dirtyKeys().forEach((k) => {
      push[k] = { value: kvGet(k), ts: Date.now() };
      pushed++;
    });
    if (pushed) {
      const ps = await fetch(cfg.url + '/sync/push', { method: 'POST', headers, body: JSON.stringify({ keys: push }) });
      if (!ps.ok) throw new Error('push HTTP ' + ps.status);
      Object.entries(push).forEach(([k, rec]) => {
        meta[k] = { ts: rec.ts, hash: strHash(rec.value) };
      });
    }
    setSyncMeta(meta);
    if (pulled) render();
    syncLog('Sync OK — pushed ' + pushed + ' / pulled ' + pulled + '.');
    setSyncStatus('online', 'Synced ' + new Date().toLocaleTimeString());
  } catch (e) {
    syncLog('Sync failed: ' + e.message);
    setSyncStatus('err', 'Sync error — data safe locally');
  } finally {
    syncBusy = false;
    updateSyncBar();
  }
}
export let syncTimer = null;
export function scheduleAutoSync() {
  if (syncTimer) clearInterval(syncTimer);
  const cfg = syncCfg();
  if (cfg.url && cfg.interval > 0)
    syncTimer = setInterval(() => {
      if (navigator.onLine) {
        obDrain().then((n) => {
          if (n) {
            obPanelRender();
            updateSyncBar();
          }
        });
        syncNow();
      }
    }, cfg.interval * 60000);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  window.addEventListener('online', () => {
    updateSyncBar();
    syncLog('Connection restored.');
    /* The queue first: what this machine owes is work somebody did, and it
     goes up before anything is pulled down over it. */
    obDrain().then((n) => {
      if (n) {
        syncLog('Sent ' + n + ' queued item(s).');
        render();
      }
      obPanelRender();
      updateSyncBar();
      if (syncCfg().url) syncNow();
    });
  });
  window.addEventListener('offline', () => {
    updateSyncBar();
    syncLog('Connection lost — continuing offline.');
  });
  setInterval(updateSyncBar, 5000);
}
