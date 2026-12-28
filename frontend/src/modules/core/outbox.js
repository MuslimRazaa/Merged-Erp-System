import { lsDel, lsGet, lsSet, toast, uid } from './storage.jsx';
import { APPR_INPROC, APPR_MODS, APPR_RELEASED, apprOf } from './approval.jsx';
import { SESSION, api } from './auth.js';
import { coll, collSet } from '../crm/services.jsx';
import { IR_LIB } from '../inspection/equipmentPicker.jsx';
import { irImgHaveAdd } from './photos.js';
import { irLibLocal, irLibSetLocal, obPanelRender } from './installedApp.jsx';
import { updateSyncBar } from './sync.jsx';
import { render } from './router.jsx';

/* ================================================================
   THE OUTBOX

   Everything that has to reach the server goes through here, and nothing
   else talks to it on a save. A save writes to this machine and leaves a
   job; the queue delivers it whenever there is a connection.

   The queue lives in the store, so it survives a reload, a crash and a
   week in a truck. A job is only taken off it once the server has
   confirmed it - and because every record carries the id this browser
   chose, and the server upserts by that id, sending one twice is harmless.

   A job the server REFUSES is a different thing from a job that could not
   be sent. The first is this job's own problem: it is marked, set aside
   after a few attempts, and the queue goes on past it, so one unacceptable
   report cannot hold up the ones filed after it. The second means there is
   no connection, and the whole pass stops and waits.
   ================================================================ */
export const OB_KEY = 'outbox',
  OB_GIVEUP = 5; // attempts before a refusal is set aside
export function obAll() {
  return lsGet(OB_KEY, []);
}
/* Could this machine have reached the server at this moment? The same
   four things obDrainOnce needs before it sends anything, asked at the
   moment a record is saved instead.

   navigator.onLine alone is not enough and never was - it says yes on a
   yard LAN with no route out - so the session and its token are asked
   for too. It can still be wrong in the optimistic direction, and that
   is the safe direction to be wrong in: the record goes in the queue
   either way, and a queue that cannot be drained holds it. */
export function obOnlineNow() {
  return !!(navigator.onLine && typeof SESSION !== 'undefined' && SESSION && !SESSION.offline && localStorage.getItem('erp_jwt'));
}
/* Is this job being held back for the reason the offline rule exists?

   Only work saved while disconnected is. A report filled in on the live
   system belongs to everybody working on that system - they are all
   looking at the one database, so there is nothing to shield them from.
   What the rule protects is the inspector with no signal, whose
   half-written report must not go up the moment signal returns, and
   that is why this is settled when the record is saved rather than when
   the queue runs.

   `j.offline!==false` and not `j.offline===true`: a job queued by an
   older build carries no stamp, and the cautious reading of no stamp is
   the behaviour it was queued under. */
export function obOfflineBorn(j) {
  return !j || j.offline !== false;
}
/* What the queue is holding back, counted in reports rather than requests:
   the inspector thinks in reports, and "3 items" means nothing to them. */
export function apprHeld() {
  return obAll().filter(
    (j) => j.kind === 'rec' && APPR_MODS.has(j.module) && obOfflineBorn(j) && obJobApproval(j) === APPR_INPROC,
  );
}
/* What the job would actually put on the server, which is the only thing
   worth gating on: if the body says InProcess then sending it would put
   InProcess on the live system, whatever the local copy has since become. */
export function obJobApproval(j) {
  if (!j || j.kind !== 'rec') return APPR_RELEASED; // files follow their record
  try {
    return apprOf(JSON.parse(j.body || '{}'));
  } catch (e) {
    return APPR_INPROC;
  }
}
export function obSet(q) {
  lsSet(OB_KEY, q);
}
export function obLive() {
  return obAll().filter((j) => !j.blocked);
}
export function obCount() {
  return obLive().length;
}
export function obBlocked() {
  return obAll().filter((j) => j.blocked);
}
/* How many reports are waiting - the thing an inspector actually wants to
   know. Counted by report, not by job: a report and its two photographs
   are one report waiting, not three. */
export function obPendingReports() {
  return new Set(
    obAll()
      .filter((j) => j.module === IR_LIB && !j.blocked)
      .map((j) => j.recId),
  ).size;
}
export function obPendingFor(module, recId) {
  return obAll().some((j) => j.module === module && j.recId === recId && !j.blocked);
}
/* A file's bytes are too big to sit in the job, and a File object cannot be
   stored at all, so the bytes go in the store under the job's own key. */
export function obFileKey(id) {
  return 'ob_file_' + id;
}
export function obEnqueue(job) {
  const q = obAll();
  job.id = job.id || uid();
  job.at = job.at || new Date().toISOString();
  /* Whether this was written on the live system or away from it, settled
     here and never revisited - see obOfflineBorn. A record saved again
     later replaces this job and is stamped afresh, which is right: that
     save is as live, or as offline, as the machine was then. */
  if (job.offline === undefined) job.offline = !obOnlineNow();
  job.tries = 0;
  job.lastErr = '';
  delete job.blocked;
  if (job.kind === 'del') {
    /* Deleted after being saved offline: the save never happened as far as
       the server is concerned, so neither has to. */
    const doomed = q.filter((j) => j.module === job.module && j.recId === job.recId);
    if (doomed.some((j) => j.kind === 'rec')) {
      doomed.forEach((j) => {
        if (j.kind === 'file') lsDel(obFileKey(j.id));
      });
      obSet(q.filter((j) => !(j.module === job.module && j.recId === job.recId)));
      obBump();
      return null;
    }
  }
  /* A record saved three times before a connection returns is sent once, as
     it finally stands. Files are each their own job and never coalesce. */
  if (job.kind !== 'file') {
    const i = q.findIndex((j) => j.kind === job.kind && j.module === job.module && j.recId === job.recId);
    if (i >= 0) {
      q[i] = job;
      obSet(q);
      obBump();
      return job.id;
    }
  }
  q.push(job);
  obSet(q);
  obBump();
  return job.id;
}
export function obDrop(id) {
  obSet(obAll().filter((j) => j.id !== id));
  lsDel(obFileKey(id));
}
export function obNote(id, err, fatal) {
  const q = obAll(),
    j = q.find((x) => x.id === id);
  if (!j) return;
  j.tries = (j.tries || 0) + 1;
  j.lastErr = err;
  j.lastTry = new Date().toISOString();
  /* Set aside, not thrown away: it stays in the queue, visible, with a
     Retry beside it. */
  if (fatal || j.tries >= OB_GIVEUP) j.blocked = true;
  obSet(q);
}
export function obRetryAll() {
  const q = obAll();
  q.forEach((j) => {
    delete j.blocked;
    j.tries = 0;
    j.lastErr = '';
  });
  obSet(q);
  toast('Queued again \u2014 ' + q.length + ' item(s).', 'ok');
  /* Somebody pressed a button, so this counts as a press: a released
     report that was set aside has to be able to go again. */
  obDrain(true).then(() => {
    obPanelRender();
    updateSyncBar();
  });
}
export function obDiscard(id) {
  const j = obAll().find((x) => x.id === id);
  if (!j) return;
  if (
    !confirm(
      'Discard this item?\n\n' + obJobLabel(j) + '\n\nIt stays saved on this machine, but it will never be sent to the server.',
    )
  )
    return;
  obDrop(id);
  obPanelRender();
  updateSyncBar();
}
export function obJobLabel(j) {
  if (j.kind === 'file') return 'Document "' + (j.fileName || 'file') + '" for ' + j.module + ' ' + j.recId;
  if (j.kind === 'del') return 'Deletion of ' + j.module + ' ' + j.recId;
  return (j.module === IR_LIB ? 'Report ' : 'Record ') + (j.label || j.recId);
}
/* ---- sending one job ------------------------------------------------- */
export async function obRun(j) {
  if (j.kind === 'rec') {
    // POST upserts by the id the browser chose, so a retry is harmless
    return api('/api/records/' + j.module, { method: 'POST', body: j.body, quiet: true });
  }
  if (j.kind === 'del') {
    try {
      return await api('/api/records/' + j.module + '/' + encodeURIComponent(j.recId), { method: 'DELETE', quiet: true });
    } catch (e) {
      // already gone is the outcome this job wanted
      if (/not found/i.test(e.message)) return { ok: true };
      throw e;
    }
  }
  if (j.kind === 'file') {
    const f = lsGet(obFileKey(j.id), null);
    if (!f || !f.data) throw Object.assign(new Error('The file is no longer on this machine.'), { fatal: true });
    const blob = await (await fetch(f.data)).blob();
    const fd = new FormData();
    fd.append('files', blob, f.name || 'file');
    return api('/api/records/' + j.module + '/' + encodeURIComponent(j.recId) + '/files', {
      method: 'POST',
      body: fd,
      quiet: true,
    });
  }
  throw Object.assign(new Error('Unknown job kind "' + j.kind + '".'), { fatal: true });
}
/* Why the last pass stopped, when it stopped for a reason the person can
   do something about. Not stored: the next pass finds out again, and a
   remembered reason would outlive the thing it described. */
export let OB_HALT = '';
export function obHalt() {
  return OB_HALT;
}
export let OB_BUSY = null;
/* The guard is set from out here, not from inside the pass. Written as
   `OB_BUSY=(async()=>{...})()` the body runs first, and a pass that returns
   without ever awaiting - offline, which is the common case - reached its
   own `finally` and cleared the guard BEFORE the assignment put a resolved
   promise there. Every later pass then saw a truthy guard, returned that
   stale promise, and sent nothing for the rest of the session. */
/* `manual` is true only when a person pressed Sync now. A report and a
   work order go up on that press and on nothing else - not when the
   signal comes back, not on the timer, not at boot. Everything else in
   the queue still goes whenever it can. */
export function obDrain(manual) {
  if (OB_BUSY) return OB_BUSY;
  OB_BUSY = obDrainOnce(!!manual).finally(() => {
    OB_BUSY = null;
  });
  return OB_BUSY;
}
export async function obDrainOnce(manual) {
  if (!navigator.onLine) return 0;
  // an offline session has no server token to send with
  if (!SESSION || SESSION.offline || !localStorage.getItem('erp_jwt')) {
    /* Two ways a signed-in session arrives here with no token to send
       with: it signed in offline and never had one, or api() struck a 401
       and dropped the expired one. Both need the same thing from the
       person, and saying nothing for the second left the queue sitting
       there with no reason given and Sync now looking broken. */
    OB_HALT = SESSION ? 'auth' : '';
    return 0;
  }
  let sent = 0;
  for (const snap of obAll()) {
    const j = obAll().find((x) => x.id === snap.id);
    if (!j || j.blocked) continue; // superseded, or set aside
    /* A document can only be attached to a record the server has, so a
       file waits while the record it belongs to is still queued. */
    if (j.kind === 'file' && obAll().some((x) => x.kind === 'rec' && x.recId === j.recId && !x.blocked)) continue;
    /* The two gates on a report or a work order WRITTEN OFFLINE. A
       photograph is held by the rule above for as long as its record is
       still queued, so it needs no gate of its own.

       Neither gate applies to work saved on the live system: it goes up
       the way every other module's does, so everybody on that system
       sees it, In Process and all. Making them press Sync now to show
       their colleagues a report they are all sitting next to was never
       the point of either gate. */
    if (APPR_MODS.has(j.module) && obOfflineBorn(j)) {
      if (obJobApproval(j) === APPR_INPROC) continue; // still being written
      if (!manual) continue; // waits for Sync now
    }
    try {
      await obRun(j);
      obDrop(j.id);
      obSynced(j);
      sent++;
    } catch (e) {
      /* A 401 is the token, not the work. The sign-in token lasts hours
         and an inspector can be out for days, so this is the ordinary way
         a long trip ends - and counting it against the jobs set the whole
         queue aside and stopped sync for good. Leave the queue exactly as
         it is; signing in again sends it. */
      if (e.authFailed) {
        OB_HALT = 'auth';
        break;
      }
      obNote(j.id, e.message, e.fatal);
      /* Nothing got through at all - the rest will not either, and
         trying them would only run their attempt counts up. */
      if (e.offline) {
        OB_HALT = '';
        break;
      }
    }
  }
  if (sent) OB_HALT = '';
  return sent;
}
/* The record this job was carrying is now on the server, so the local copy
   stops being marked as waiting. */
export function obSynced(j) {
  /* The server now holds this photograph for this report, so the next save
     of it sends the JSON alone. */
  if (j.kind === 'file' && j.imgHash) {
    irImgHaveAdd(j.recId, j.imgHash);
    return;
  }
  if (j.kind !== 'rec') return;
  if (j.module === IR_LIB) {
    const lib = irLibLocal(),
      r = lib.find((x) => x.id === j.recId);
    if (r && (r._dirty || r._sync !== 'synced')) {
      delete r._dirty;
      r._sync = 'synced';
      irLibSetLocal(lib);
    }
    return;
  }
  const cur = coll(j.module),
    r = cur.find((x) => x.id === j.recId);
  if (r && (r._dirty || r._sync !== 'synced')) {
    delete r._dirty;
    r._sync = 'synced';
    collSet(j.module, cur);
  }
}
/* Something was queued: try it now if there is a connection, and in any
   case show the new count. */
export let OB_T = null;
export function obBump() {
  updateSyncBar();
  if (OB_T) clearTimeout(OB_T);
  OB_T = setTimeout(() => {
    OB_T = null;
    obDrain().then((n) => {
      if (n) render();
      obPanelRender();
      updateSyncBar();
    });
  }, 300);
}

/* Other files change these through here: an import is read-only. */
export function set_OB_HALT(v) {
  return (OB_HALT = v);
}
