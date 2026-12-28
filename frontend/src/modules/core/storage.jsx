import { show } from '../../ui/show.jsx';
import { set_IM_KEY } from './auth.js';
import { set_FORM_GUARD } from '../hr/employeeForm.jsx';
import { collRead } from '../crm/services.jsx';
import { renderModule } from './moduleScreen.jsx';
import { stockAvailable } from '../inventory/stockLines.js';

/* ================================================================
   PREMIER ERP — single-file, offline-first
   Storage: one localStorage key per collection (perp_*) so the
   sync engine can push/pull each set independently.
   ================================================================ */
export const P = 'perp_';
/* ---- where the data actually lives -------------------------------------
   localStorage holds about five megabytes for the whole origin. One
   inspection report with its photographs can be a megabyte, so a few
   reports in and a save fails - and in the field there is nobody to fix
   it. IndexedDB has the room, so that is the store of record.

   lsGet stays a synchronous read, because everything in this file reads
   it that way: every stored key is kept in memory and read from there.
   Writes go to memory at once, to IndexedDB a moment later, and to
   localStorage only while they fit - the code that runs as this file is
   parsed reads storage before IndexedDB can be opened, and a browser with
   IndexedDB blocked must still work. */
export const MEM = new Map();
export let IDB = null;
export function kvGet(full) {
  const v = MEM.get(full);
  return v === undefined ? null : v;
}
export function kvSet(full, str) {
  MEM.set(full, str);
  idbPut(full, str);
  /* While it fits. A full localStorage is no longer an error - the value
     is safe in IndexedDB - so it is only worth telling the user when
     there is no IndexedDB to fall back on. */
  try {
    localStorage.setItem(full, str);
  } catch (e) {
    if (!IDB && IDB_OPENED) alert('Save failed: ' + e.message);
  }
}
export function kvDel(full) {
  MEM.delete(full);
  idbPut(full, null);
  try {
    localStorage.removeItem(full);
  } catch (e) {}
}
export function lsGet(k, d) {
  try {
    const v = JSON.parse(kvGet(P + k));
    return v == null ? d : v;
  } catch (e) {
    return d;
  }
}
export function lsSet(k, v) {
  kvSet(P + k, JSON.stringify(v));
}
export function lsDel(k) {
  kvDel(P + k);
}
/* ---- IndexedDB ---------------------------------------------------------
   Writes are batched into one transaction per tick: saving a report
   rewrites its whole collection, and a screen can do that several times
   in a row. A transaction that fails puts its keys back in the queue, so
   the next write retries them rather than dropping them. */
export let IDB_OPENED = false,
  IDB_Q = new Map(),
  IDB_T = null;
export function idbOpen() {
  return new Promise((res) => {
    let rq;
    try {
      rq = indexedDB.open('premier_erp', 1);
    } catch (e) {
      return res(null);
    }
    rq.onupgradeneeded = () => {
      const db = rq.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => res(null);
    rq.onblocked = () => res(null);
  });
}
export function idbPut(full, str) {
  IDB_Q.set(full, str); // queued until the store opens
  if (IDB && !IDB_T) IDB_T = setTimeout(idbFlush, 0);
}
export function idbFlush() {
  IDB_T = null;
  if (!IDB || !IDB_Q.size) return;
  const batch = IDB_Q;
  IDB_Q = new Map();
  const back = () =>
    batch.forEach((v, k) => {
      if (!IDB_Q.has(k)) IDB_Q.set(k, v);
    });
  try {
    const st = IDB.transaction('kv', 'readwrite').objectStore('kv');
    batch.forEach((v, k) => {
      if (v == null) st.delete(k);
      else st.put(v, k);
    });
    st.transaction.onerror = back;
    st.transaction.onabort = back;
  } catch (e) {
    back();
  }
}
/* Open the store and read it into memory. Where both stores hold a key,
   IndexedDB wins: it is the one that kept working when localStorage
   filled up. Anything only localStorage has is carried across, which is
   what happens the first time a machine runs this version. */
export async function idbBoot() {
  IDB = await idbOpen();
  IDB_OPENED = true;
  if (!IDB) {
    IDB_Q.clear();
    return false;
  }
  const rows = await new Promise((res) => {
    const out = [];
    try {
      const cur = IDB.transaction('kv', 'readonly').objectStore('kv').openCursor();
      cur.onsuccess = () => {
        const c = cur.result;
        if (!c) return res(out);
        out.push([c.key, c.value]);
        c.continue();
      };
      cur.onerror = () => res(out);
    } catch (e) {
      res(out);
    }
  });
  const fromIdb = new Set();
  rows.forEach(([k, v]) => {
    if (typeof k === 'string' && k.startsWith(P) && typeof v === 'string') {
      MEM.set(k, v);
      fromIdb.add(k);
    }
  });
  // first run on this machine: what only localStorage has moves in
  [...MEM.keys()].forEach((k) => {
    if (!fromIdb.has(k) && !IDB_Q.has(k)) IDB_Q.set(k, MEM.get(k));
  });
  if (IDB_Q.size) idbFlush();
  return fromIdb.size > 0;
}
export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}
// Toast notification — replaces bare alert()/inline error text for things the
// user should notice but not have to dismiss with a click. type: 'ok'|'err'|'info'.
export function toast(msg, type) {
  const wrap = document.getElementById('toast-wrap');
  if (!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast ' + (type || 'info');
  show(
    el,
    <>
      <span className="tx" />
      <span className="tc" onClick={(event) => event.currentTarget.parentElement.remove()}>
        ✕
      </span>
    </>,
  );
  el.querySelector('.tx').textContent = msg;
  wrap.appendChild(el);
  setTimeout(
    () => {
      if (el.parentElement) el.remove();
    },
    type === 'err' ? 6000 : 3500,
  );
}
export function uid() {
  return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
// LOCAL calendar date, not UTC: toISOString() reads the date in UTC, which
// for Pakistan (UTC+5) is the PREVIOUS day for roughly the first 5 hours of
// every local day (00:00–04:59 PKT) — every date picker/default across the
// app that calls today() would silently be one day behind during that
// window. Every date-only reading here uses local Y/M/D components instead.
export function today(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function fmt(n) {
  n = +n || 0;
  return (n < 0 ? '-' : '') + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('open');
}
export function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (id === 'imedit' && el.classList.contains('open')) {
    set_IM_KEY(null);
    set_FORM_GUARD(false);
    renderModule._lk = false;
  }
  el.classList.remove('open');
}
// Modules whose "editing an EXISTING record" form is shown inside a big
// modal instead of inline at the top of the list (see renderModule()) --
// keyed by module, value is that modal's element id.
export const MODAL_EDIT_ID = {
  grns: 'grnmodal',
  stockmoves: 'smeditmodal',
  assets: 'asseteditmodal',
  contracts: 'imedit',
  workorders: 'imedit',
  woalloc: 'imedit',
};
// Item Master categories that are fixed assets, not consumables — the only
// ones the Asset Register's "Item (from Item Master)" picker offers, and
// the ones Stock Reports leaves out (those live here instead).
export const ASSET_ITEM_CATS = ['Tool', 'Equipment'];
export function assetDisposalDate(acq, life) {
  if (!acq || !life) return '';
  const d = new Date(acq + 'T00:00:00');
  d.setFullYear(d.getFullYear() + (+life || 0));
  return d.toISOString().slice(0, 10);
}
// Total Quantity: the item's whole Stock Transaction quantity. Tagged
// Quantity: how many of those units already have their own Asset
// Register entry (asset tag). Shown side by side on the New Record form
// the moment an item is picked, on every already-saved asset, and as the
// list's two grouping-header columns -- all four read off this one place
// so they can never disagree.
export function assetTotalQty(itemName) {
  if (!itemName) return 0;
  const v = stockAvailable(itemName);
  return v == null ? 0 : v;
}
export function assetTaggedQty(itemName) {
  if (!itemName) return 0;
  return collRead('assets').filter((a) => a.item === itemName).length;
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  (function () {
    // what this machine already holds, before anything asks
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(P)) MEM.set(k, localStorage.getItem(k));
      }
    } catch (e) {}
  })();
}
