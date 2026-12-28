import { show } from '../../ui/show.jsx';
import { P, kvGet, lsDel, lsGet, lsSet } from './storage.jsx';
import { MODULES } from './modules.jsx';
import { route } from './navigation.js';
import { IM_KEY, api, editId, modKey } from './auth.js';
import { canSee } from './masterData.jsx';
import { set_CRM_QREF_AT } from '../crm/customers.js';
import { coll, collRead } from '../crm/services.jsx';
import { selxOptsHtml } from './searchSelect.jsx';
import { formBusy } from './moduleScreen.jsx';
import { attGet, attSet } from './attachments.jsx';
import { set_ACCT_COMPANIES, set_CTR_REF_AT, set_CTR_WON_QTNS } from '../inspection/contracts.jsx';
import { render } from './router.jsx';

/* ============ server-backed registers ============
   Modules listed in SERVER_MODS keep their records in MySQL (erp_records /
   erp_record_files, routes/records.js) instead of only in this browser, so
   what one person saves is there after logout/login and on any other PC.
   localStorage is kept purely as a read cache (so every screen that reads
   coll('ncrs') etc. synchronously keeps working unchanged) — the server is
   the source of truth: a save only counts once the server confirmed it.
   Compliance first; Inventory / Procurement / Fixed Assets are enabled the
   same way by adding their keys here. */
export const SERVER_MODS = new Set([
  'woalloc',
  'docs',
  'audits',
  'ncrs',
  'risks',
  'hse',
  'mgtreviews',
  'calibrations',
  'apiq2',
  'invoices',
  'receipts',
  'salesorders',
  'assets',
  'maintenance',
  'trainings',
  'workorders',
  'items',
  'stockmoves',
  'purchaseorders',
  'grns',
  'vendorbills',
  'payments',
  'leads',
  'activities',
  'contracts',
  'insplocs',
]);
export function isSrv(k) {
  return SERVER_MODS.has(k);
}
export const REC_AT = {},
  REC_BUSY = {};
/* One-time rescue per browser: records (and attached files) that only ever
   existed in THIS browser's localStorage are uploaded to the server the
   first time it's reached. INSERT-IGNORE on the server, so it never
   overwrites or duplicates anything already there. */
export async function recMigrateLocal(k) {
  if (!lsGet('recmig_' + k, false)) {
    const local = coll(k);
    if (local.length)
      await api('/api/records/' + k + '/import', { method: 'POST', body: JSON.stringify({ records: local }), quiet: true });
    for (const rec of local) {
      const files = attGet(rec.id);
      while (files.length) {
        const f = files[0];
        const blob = await (await fetch(f.data)).blob();
        const fd = new FormData();
        fd.append('files', blob, f.name);
        await api('/api/records/' + k + '/' + encodeURIComponent(rec.id) + '/files', { method: 'POST', body: fd, quiet: true });
        files.shift();
        attSet(rec.id, files); // drop each local copy only after the server has it
      }
      lsDel('att_' + rec.id);
    }
    lsSet('recmig_' + k, true);
  }
  // Item Master's single-attachment field (FILEF/'att1_<id>') used to be
  // localStorage-only — same kind of rescue as above, just a different key
  // and gated separately (a browser that already finished the main
  // migration above, before this fix existed, would otherwise never run
  // this part and a photo someone already attached would stay orphaned).
  if (!lsGet('recmig1_' + k, false)) {
    const hasFileField = MODULES[k] && MODULES[k].fields.some((f) => f.t === 'file');
    if (hasFileField) {
      for (const rec of coll(k)) {
        const fl = lsGet('att1_' + rec.id, null);
        if (fl && fl.data) {
          try {
            // Another browser/device may have already migrated this exact
            // record's attachment — never add a second file on top of it.
            const already = await api('/api/records/' + k + '/' + encodeURIComponent(rec.id) + '/files');
            if (!already.length) {
              const blob = await (await fetch(fl.data)).blob();
              const fd = new FormData();
              fd.append('files', blob, fl.name);
              await api('/api/records/' + k + '/' + encodeURIComponent(rec.id) + '/files', {
                method: 'POST',
                body: fd,
                quiet: true,
              });
            }
          } catch (e) {
            console.warn('Attachment migrate failed for', rec.id, e.message);
          }
        }
        lsDel('att1_' + rec.id);
      }
    }
    lsSet('recmig1_' + k, true);
  }
}
export async function recPull(k, force) {
  if (REC_BUSY[k]) return REC_BUSY[k];
  if (!force && REC_AT[k] && kvGet(P + k) != null && Date.now() - REC_AT[k] < 15000) return false; // never throttle an empty cache
  REC_BUSY[k] = (async () => {
    try {
      await recMigrateLocal(k);
      const list = await api('/api/records/' + k);
      REC_AT[k] = Date.now();
      if (kvGet(P + k) === JSON.stringify(list)) return false;
      lsSet(k, list);
      return true;
    } catch (e) {
      console.warn('records pull failed (' + k + '):', e.message);
      return false;
    } finally {
      delete REC_BUSY[k];
    }
  })();
  return REC_BUSY[k];
}
export function recEnsure(k) {
  if (!isSrv(k)) return;
  recPull(k).then((changed) => {
    if (!changed) return;
    if (route === 'm_' + k) {
      if (!editId && !formBusy()) render();
      else if (!editId) recRefreshRefs(k);
    } else if (IM_KEY || route.startsWith('m_')) recRefreshRefs(k);
  });
}
/* A screen's dropdowns (REF fields, e.g. Invoice -> Sales order) read ANOTHER
   collection from the cache. When that collection gets refreshed in the
   background, update just those <select>s in place — a full re-render would
   throw away whatever the user has already typed into the open form. */
export function recRefreshRefs(collName) {
  const m = MODULES[modKey()];
  if (!m) return;
  m.fields
    .filter((f) => f.t === 'ref' && f.coll === collName)
    .forEach((f) => {
      const el = document.getElementById('f-' + f.k);
      if (!el) return;
      const cur = el.value;
      // A searchable dropdown (selx): refill its list, keeping the field's own filter.
      const box = document.getElementById('selx-f-' + f.k);
      if (box) {
        const opts = [
          ...new Set(
            collRead(f.coll)
              .filter((r) => !f.filter || f.filter(r))
              .map((r) => r[f.dk])
              .filter(Boolean),
          ),
        ];
        if (cur && !opts.includes(cur)) opts.unshift(cur);
        const list = box.querySelector('.selx-list');
        if (list) show(list, selxOptsHtml('f-' + f.k, opts, cur));
        return;
      }
      show(el, refOptions(f.coll, f.dk, cur));
      if (cur && el.value !== cur) {
        const o = document.createElement('option');
        o.textContent = cur;
        el.appendChild(o);
        el.value = cur;
      } // keep a saved value that's no longer in the list
    });
}
/* After login: warm every server-backed module this user can see, so the
   dashboard / compliance snapshot (which read the cache) are current too. */
export async function recBootstrap() {
  const res = await Promise.all([...SERVER_MODS].filter((k) => MODULES[k] && canSee(MODULES[k].g)).map((k) => recPull(k, true)));
  if (res.some(Boolean) && !editId && !formBusy()) render();
}
export function recClearCache() {
  SERVER_MODS.forEach((k) => {
    lsDel(k);
    delete REC_AT[k];
  });
  lsDel('quotes');
  set_CRM_QREF_AT(0);
  set_CTR_REF_AT(0);
  set_ACCT_COMPANIES(null);
  set_CTR_WON_QTNS(null);
}
export function refOptions(collName, dk, sel) {
  return (
    <>
      <option value="" />
      {coll(collName).map((r, i) => {
        const v = r[dk] || '';
        return (
          <option key={i} selected={v === sel}>
            {v}
          </option>
        );
      })}
    </>
  );
}
