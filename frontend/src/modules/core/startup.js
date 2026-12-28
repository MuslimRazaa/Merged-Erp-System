import { idbBoot, lsGet, lsSet, toast } from './storage.jsx';
import { jobLocApply } from './jobLocations.jsx';
import { calibMigrate } from './modules.jsx';
import { bootGoTake, nav, route, set_route } from './navigation.js';
import { SESSION, api, applySession, lerr, offVault, offlineApply, set_SESSION, showLogin, ssoWatch } from './auth.js';
import { canSee, pullSharedMaster, routeGroup } from './masterData.jsx';
import { drawUserChip } from './shell.jsx';
import { pwCheck } from '../admin/users.jsx';
import { lvPollPending } from '../hr/leaveRecords.jsx';
import { recBootstrap } from './records.jsx';
import { irMigrateReportNos } from '../inspection/report.jsx';
import { irFormLeave } from '../inspection/criteria.jsx';
import { irPhotos } from '../inspection/equipmentPicker.jsx';
import { obDrain } from './outbox.js';
import { swRegister } from './installedApp.jsx';
import { scheduleAutoSync, syncCfg, syncLog, syncNow, updateSyncBar } from './sync.jsx';
import { render } from './router.jsx';

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  /* ---- drag & drop photos ---- */
  document.addEventListener('dragover', (e) => {
    const dz = document.getElementById('ir-drop');
    if (dz) {
      e.preventDefault();
      dz.classList.add('drag');
    }
  });
  document.addEventListener('dragleave', (e) => {
    const dz = document.getElementById('ir-drop');
    if (dz) dz.classList.remove('drag');
  });
  document.addEventListener('drop', (e) => {
    const dz = document.getElementById('ir-drop');
    if (dz) {
      e.preventDefault();
      dz.classList.remove('drag');
      if (route === 'insp_report') irPhotos(e.dataTransfer.files);
    }
  });
  /* ---- init ---- */
  (async function () {
    /* The store first: until IndexedDB has been read into memory, every
     collection is only as complete as localStorage's copy of it. */
    await idbBoot();
    jobLocApply(); // the cached locations list, until a fresh one arrives
    calibMigrate();
    set_route(lsGet('ui_route', 'dashboard'));
    /* A reload starts a fresh report rather than reopening what was in the
     editor: a report filed yesterday sitting in the editor this morning is
     how one gets filed twice. */
    irFormLeave();
    irMigrateReportNos();
    const cfg = syncCfg();
    if (cfg.url) document.getElementById('sync-url').value = cfg.url;
    if (cfg.token) document.getElementById('sync-token').value = cfg.token;
    if (cfg.interval != null) document.getElementById('sync-interval').value = cfg.interval;
    let restored = false;
    const held = lsGet('session', null);
    if (localStorage.getItem('erp_jwt')) {
      try {
        const u = await api('/api/auth/me');
        set_SESSION({
          uid: u.id,
          user: u.employeeId,
          name: u.name,
          role: u.role,
          desig: u.desig || '',
          at: new Date().toISOString(),
        });
        lsSet('session', SESSION);
        document.getElementById('login').style.display = 'none';
        document.body.classList.remove('locked');
        drawUserChip();
        if (!canSee(routeGroup(route))) set_route('dashboard');
        bootGoTake();
        nav();
        render();
        bootDone();
        restored = true;
        pullSharedMaster();
        recBootstrap();
        lvPollPending();
        pwCheck();
      } catch (e) {
        /* Only an actual rejection signs anybody out. Being unable to reach
         the server is the normal state on a remote site, and the session
         this machine already has is carried on with - the token is kept
         for when a connection returns. */
        if (e.authFailed) {
          localStorage.removeItem('erp_jwt');
        } else if (held && held.user && offVault()[String(held.user).toLowerCase()]) {
          offlineApply(offVault()[String(held.user).toLowerCase()].user);
          restored = true;
          toast('Working offline \u2014 signed in from this machine\u2019s records.', 'info');
        }
      }
    }
    /* Signed in already in the ISO portal on this browser? No password then. */
    let ssoMsg = '';
    if (!restored && navigator.onLine !== false) {
      try {
        applySession(await api('/api/auth/sso', { method: 'POST' }));
        restored = true;
      } catch (e) {
        if (e.noErpAccess) ssoMsg = e.message;
      }
    }
    if (!restored) {
      await showLogin();
      if (ssoMsg) lerr(ssoMsg);
    }
    setInterval(ssoWatch, 60000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) ssoWatch();
    });
    window.addEventListener('focus', () => ssoWatch());
    updateSyncBar();
    scheduleAutoSync();
    /* Whatever was still owed when this machine was last closed - a report
     filed on a rig last week - goes up now, before anything is pulled down
     over it. */
    if (navigator.onLine)
      obDrain().then((n) => {
        if (n) {
          syncLog('Sent ' + n + ' item(s) left from last time.');
          render();
        }
        updateSyncBar();
      });
    if (cfg.url && navigator.onLine) setTimeout(syncNow, 1500);
    /* Last, and never blocking: the app is already usable by here, and
     installing the offline copy is a few megabytes that should not stand
     between an inspector and the form. */
    swRegister();
  })();
}
