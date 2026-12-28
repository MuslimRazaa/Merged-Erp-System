import { P, kvDel, kvGet, lsGet, lsSet, toast, uid } from './storage.jsx';
import { api } from './auth.js';
import { engine } from '../inspection/engine.js';
import { obEnqueue, obFileKey } from './outbox.js';
import { irLibClean, irLibLocal } from './installedApp.jsx';
import { allKeys } from './backup.js';

/* ---- the report library lives on the server ------------------------------
   Reports used to sit in localStorage, so a report written on one computer
   was invisible everywhere else. They now go through the same records API the
   other shared modules use, under the module name "ir_library".

   Nothing here blocks on the network: if the server can't be reached the
   report is still saved on this machine and flagged, and the flagged ones are
   pushed on the next pull that does get through — which is what the field
   inspectors need. */
export const IR_LIB = 'ir_library';
export let IR_LIB_AT = 0,
  IR_LIB_BUSY = null;
/* ================================================================
   PHOTOGRAPHS, NAMED BY THEIR OWN CONTENTS

   A report used to carry its photographs inside its own JSON. A big sheet
   came to about 23.5 MB of base64 against a 25 MB limit, and - the part
   that actually cost something - every save sent all of them again, so
   correcting a serial number re-uploaded the lot over a phone signal.

   Each photograph is now sent as a file named img-<sha256>.jpg, once, and
   the report's JSON keeps `img:<sha256>` in its place. Amending the report
   sends a few kilobytes.

   The pictures come out at the boundary and go back in at the boundary.
   Nothing that reads a picture out of a record changed: a record is
   thinned on its way to the queue, and filled back in on its way to the
   editor or the printer.
   ================================================================ */
export const IMG_MARK = /^img:([0-9a-f]{64})$/;
export function irImgKey(h) {
  return 'img_' + h;
}
export function irImgName(h) {
  return 'img-' + h + '.jpg';
}
export function irImgIsData(v) {
  return typeof v === 'string' && v.indexOf('data:image/') === 0;
}
export function irImgAble() {
  return typeof crypto !== 'undefined' && crypto.subtle;
}
export async function irImgHash(dataUrl) {
  const buf = await (await fetch(dataUrl)).arrayBuffer();
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/* Every string in a record, wherever it sits - the photograph grid, an
   item's picture, a line's pictures. Walked rather than listed from a map
   of known places, so a sheet that keeps a picture somewhere new is
   carried without this having to be told about it. Returning a value from
   fn replaces the string; returning undefined leaves it. */
export function irImgWalk(node, fn) {
  if (!node || typeof node !== 'object') return;
  const keys = Array.isArray(node) ? node.map((_, i) => i) : Object.keys(node);
  for (const k of keys) {
    const v = node[k];
    if (typeof v === 'string') {
      const r = fn(v);
      if (r !== undefined) node[k] = r;
    } else if (v && typeof v === 'object') irImgWalk(v, fn);
  }
}
/* ---- out, on the way to the queue ------------------------------------
   Returns the record with markers in place of pictures, and the pictures
   by hash. The bytes are also kept here: the server's thin copy replaces
   the local one on the next pull, and without this the machine that wrote
   the report would be the one machine that could not print it. */
export async function irImgThin(rec) {
  if (!irImgAble()) return { thin: rec, imgs: {} };
  const found = [];
  irImgWalk(rec, (v) => {
    if (irImgIsData(v)) found.push(v);
    return undefined;
  });
  if (!found.length) return { thin: rec, imgs: {} };
  const byData = new Map();
  for (const src of found) {
    if (byData.has(src)) continue;
    try {
      byData.set(src, await irImgHash(src));
    } catch (e) {
      /* left inline */
    }
  }
  const imgs = {};
  byData.forEach((h, src) => {
    imgs[h] = src;
    if (kvGet(P + irImgKey(h)) === null) lsSet(irImgKey(h), src); // kept here too
  });
  const thin = JSON.parse(JSON.stringify(rec));
  irImgWalk(thin, (v) => {
    if (!irImgIsData(v)) return undefined;
    const h = byData.get(v);
    return h ? 'img:' + h : undefined; // unhashable: left as it was
  });
  return { thin, imgs };
}
/* ---- back in, on the way to the editor or the printer --------------- */
export function irImgHydrate(rec) {
  const out = JSON.parse(JSON.stringify(rec));
  const missing = [];
  irImgWalk(out, (v) => {
    const m = IMG_MARK.exec(v || '');
    if (!m) return undefined;
    const src = lsGet(irImgKey(m[1]), null);
    if (src) return src;
    missing.push(m[1]);
    return undefined; // left as a marker; nothing drawn
  });
  return { rec: out, missing };
}
export function irImgMissing(rec) {
  const out = [];
  irImgWalk(JSON.parse(JSON.stringify(rec)), (v) => {
    const m = IMG_MARK.exec(v || '');
    if (m && !lsGet(irImgKey(m[1]), null)) out.push(m[1]);
    return undefined;
  });
  return [...new Set(out)];
}
/* Fetch whatever this machine has not got. One listing of the report's
   files, then the ones wanted - and they are kept, so this happens once
   per machine per photograph. */
export async function irImgFetch(rec) {
  const want = irImgMissing(rec);
  if (!want.length) return { got: 0, missing: [] };
  let files = [];
  try {
    files = await api('/api/records/' + IR_LIB + '/' + encodeURIComponent(rec.id) + '/files');
  } catch (e) {
    return { got: 0, missing: want, err: e };
  }
  const byName = {};
  (files || []).forEach((f) => {
    byName[f.name] = f;
  });
  let got = 0;
  const still = [];
  for (const h of want) {
    const f = byName[irImgName(h)];
    if (!f) {
      still.push(h);
      continue;
    }
    try {
      const res = await fetch('/api/records/' + IR_LIB + '/' + encodeURIComponent(rec.id) + '/files/' + f.id + '/download', {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('erp_jwt') },
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const blob = await res.blob();
      const src = await new Promise((ok, bad) => {
        const r = new FileReader();
        r.onload = () => ok(r.result);
        r.onerror = bad;
        r.readAsDataURL(blob);
      });
      lsSet(irImgKey(h), src);
      got++;
    } catch (e) {
      still.push(h);
    }
  }
  return { got, missing: still };
}
/* The one call the doors make. Nothing to fetch, or no way to fetch it,
   and it says so rather than printing empty boxes where photographs
   should be. */
export async function irImgEnsure(rec) {
  const want = irImgMissing(rec);
  if (!want.length) return true;
  if (!navigator.onLine || !localStorage.getItem('erp_jwt')) {
    toast(
      want.length +
        ' photograph' +
        (want.length === 1 ? '' : 's') +
        ' on this report ' +
        'are not on this machine yet. Connect once and open it again \u2014 the rest of ' +
        'the report is complete.',
      'err',
    );
    return false;
  }
  const r = await irImgFetch(rec);
  if (r.missing.length) {
    toast(
      r.missing.length +
        ' photograph' +
        (r.missing.length === 1 ? '' : 's') +
        ' could not be ' +
        'fetched' +
        (r.err ? ' \u2014 ' + r.err.message : '') +
        '. The rest of the report is complete.',
      'err',
    );
    return false;
  }
  return true;
}
/* ---- what the queue is given ---------------------------------------
   The record goes up thin; each photograph goes up once, as its own file,
   and is skipped if this machine has already seen the server take it. */
export function irImgHave() {
  return lsGet('img_have', {});
}
export function irImgHaveAdd(recId, h) {
  const m = irImgHave();
  const list = m[recId] || [];
  if (list.indexOf(h) < 0) {
    list.push(h);
    m[recId] = list;
    lsSet('img_have', m);
  }
}
export async function irImgQueue(rec, att) {
  /* A specimen is here to be looked at, not filed. The guard used to sit
     in irLibPush alone, so every OTHER way of queueing a record - the
     old Release button, the old approval picker, pulling one back - put
     demo reports on the server, where everybody then saw them among
     their own. It belongs here, where every caller passes. Filing a
     specimen is different: irStore drops _local first, because a
     specimen somebody worked on is their report now. */
  if (!rec || rec._local) return;
  const { thin, imgs } = await irImgThin(rec);
  obEnqueue({
    kind: 'rec',
    module: IR_LIB,
    recId: rec.id,
    label: (rec.fields && rec.fields.no) || rec.id,
    body: JSON.stringify(irLibClean(thin)),
  });
  const have = irImgHave()[rec.id] || [];
  Object.keys(imgs).forEach((h) => {
    if (have.indexOf(h) >= 0) return; // the server has this one already
    const jobId = uid();
    lsSet(obFileKey(jobId), { name: irImgName(h), type: 'image/jpeg', data: imgs[h] });
    obEnqueue({ id: jobId, kind: 'file', module: IR_LIB, recId: rec.id, fileName: irImgName(h), imgHash: h });
  });
  await Promise.all((att || []).map((f) => engine().irtQueueFile(rec.id, f)));
}
/* Pictures this machine is holding that no report refers to any more.
   Run after a pull, which is when a report can stop referring to one. */
export function irImgPrune() {
  const used = new Set();
  irLibLocal().forEach((r) =>
    irImgWalk(JSON.parse(JSON.stringify(r)), (v) => {
      const m = IMG_MARK.exec(v || '');
      if (m) used.add(m[1]);
      return undefined;
    }),
  );
  allKeys()
    .filter((k) => k.indexOf(P + 'img_') === 0 && k !== P + 'img_have')
    .forEach((k) => {
      const h = k.slice((P + 'img_').length);
      if (/^[0-9a-f]{64}$/.test(h) && !used.has(h)) kvDel(k);
    });
}

/* Other files change these through here: an import is read-only. */
export function set_IR_LIB_AT(v) {
  return (IR_LIB_AT = v);
}
export function set_IR_LIB_BUSY(v) {
  return (IR_LIB_BUSY = v);
}
