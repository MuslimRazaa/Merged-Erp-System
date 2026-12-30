import { Fragment } from 'react';
import { show } from '../../ui/show.jsx';
import { on, startDisabled, str } from '../../ui/dom.js';
import { toast, today } from './storage.jsx';
import { STOCK_LOCATIONS } from './approval.jsx';
import { MODULES } from './modules.jsx';
import { route } from './navigation.js';
import { IM_KEY, api, modKey, pbHold, pbRun } from './auth.js';
import { coll, collSet } from '../crm/services.jsx';
import { REC_BUSY, recPull } from './records.jsx';
import { selx, selxFilter, selxOptsHtml } from './searchSelect.jsx';
import { imAskDel } from './recordEditor.jsx';
import { buildXlsxBlob, dlBlob, dlXlsx } from './export.js';

/* ---------------- Locations: one list ----------------
   job_log_locations, managed on Inspection → Add Location (administrators)
   and read by the JLR page's Location, Stock Transactions' From / To and
   Work Orders' Location. Cached here as coll('job_locations'), which is
   never synced (the server holds it). STOCK_LOCATIONS above is filled
   from it in place, so the From / To dropdowns follow the list. */
export function jobLocNames() {
  return coll('job_locations')
    .map((r) => String((r && r.name) || ''))
    .filter(Boolean);
}
export function jobLocApply() {
  const n = jobLocNames();
  if (n.length) STOCK_LOCATIONS.splice(0, STOCK_LOCATIONS.length, ...n);
}
export let JOBLOC_AT = 0,
  JOBLOC_BUSY = null;
export function jobLocPull(force) {
  if (JOBLOC_BUSY) return JOBLOC_BUSY;
  if (!force && JOBLOC_AT && Date.now() - JOBLOC_AT < 60000) return Promise.resolve(false);
  JOBLOC_BUSY = api('/api/job-locations')
    .then((rows) => {
      if (Array.isArray(rows)) {
        collSet(
          'job_locations',
          rows.map((r) => ({ id: r.id, name: r.name })),
        );
        jobLocApply();
        JOBLOC_AT = Date.now();
      }
      return true;
    })
    .finally(() => {
      JOBLOC_BUSY = null;
    });
  return JOBLOC_BUSY;
}
/* A fresh list came in while a form is open: its Location dropdown gets it in
   place, so nothing typed is lost and no reload is needed. */
export function jobLocRefreshField() {
  const m = (IM_KEY || route.startsWith('m_')) && MODULES[modKey()];
  if (!m) return;
  m.fields
    .filter((f) => f.t === 'locref')
    .forEach((f) => {
      const id = 'f-' + f.k,
        el = document.getElementById(id),
        list = document.querySelector('#selx-' + id + ' .selx-list');
      if (!el || !list) return;
      const opts = jobLocNames();
      if (el.value && !opts.includes(el.value)) opts.unshift(el.value);
      show(list, selxOptsHtml(id, opts, el.value, true));
      if (document.querySelector('#selx-' + id + ' .selx-q').value) selxFilter(id);
    });
}
/* The Add Location screen: one form (Location, and its Sub Location beside
   it) and one table of both, with how many JLR jobs use each. */
/* Export / import of the locations list with its Sub Locations, one row per
   pair: S#, Location, SUB-Location, JLR-JOBS (the same columns both ways; on
   import S# and JLR-JOBS are ignored). */
export const jlOne = (s) =>
  String(s == null ? '' : s)
    .replace(/\s+/g, ' ')
    .trim();
export function jobLocExportRows() {
  const out = [['S#', 'Location', 'SUB-Location', 'JLR-JOBS']];
  let n = 0;
  jobLocGroups()
    .filter((g) => g.id != null)
    .forEach((g) => g.lines.forEach((l) => out.push([String(++n), jlOne(g.name), l.sub, String(l.jobs)])));
  return out;
}
export function jobLocExport(kind) {
  return pbRun('Preparing the file…', () => jobLocExportNow(kind));
}
export async function jobLocExportNow(kind) {
  if (!JL.rows) return toast('The list is still loading.', 'err');
  try {
    await recPull('insplocs', true);
  } catch (e) {}
  const rows = jobLocExportRows(),
    name = 'locations-' + today();
  if (kind === 'csv')
    return dlBlob(
      '\ufeff' + rows.map((r) => r.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\r\n'),
      'text/csv;charset=utf-8',
      name + '.csv',
    );
  dlXlsx(buildXlsxBlob(rows), name + '.xlsx');
}
// CSV text -> rows of cells: quoted cells (with commas, quotes or line breaks
// inside), and a comma, semicolon or tab delimiter, whichever the header uses.
// Blank lines are left out, unless keepBlank (to name a row by its number).
export function csvParseText(text, keepBlank) {
  text = String(text || '').replace(/^\uFEFF/, '');
  const first = text.split(/\r\n|\n|\r/, 1)[0] || '';
  const d = [',', ';', '\t'].map((c) => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [],
    cell = '',
    q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"') {
      q = true;
      continue;
    }
    if (ch === d) {
      row.push(cell);
      cell = '';
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      continue;
    }
    cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return keepBlank ? rows : rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}
// Rows -> [{location, sub}], columns found by their header (S# / Location /
// SUB-Location / JLR-JOBS, any spelling of those). A Location written once
// above its sub locations (merged cells) carries down to the rows under it.
export function jobLocImportMap(rows) {
  if (!rows.length) throw new Error('The file is empty.');
  const norm = (h) =>
    String(h || '')
      .toLowerCase()
      .replace(/[^a-z]/g, '');
  const head = rows[0].map(norm);
  let li = -1,
    si = -1,
    start = 0;
  if (head.some((h) => h.includes('location'))) {
    start = 1;
    si = head.findIndex((h) => h.startsWith('sub') && h.includes('location'));
    li = head.findIndex((h, i) => i !== si && h.includes('location'));
    if (li < 0) throw new Error('Could not find a "Location" column in the header.');
  } else {
    const w = Math.max(...rows.map((r) => r.length));
    if (w >= 3) {
      li = 1;
      si = 2;
    } else {
      li = 0;
      si = w > 1 ? 1 : -1;
    }
  }
  const out = [];
  let last = '';
  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    let loc = jlOne(r[li]);
    const sub = si >= 0 ? jlOne(r[si]) : '';
    if (!loc && sub && last) loc = last;
    if (loc) last = loc;
    if (loc || sub) out.push({ location: loc, sub });
  }
  return out;
}
export let JL_IMPORT = null;
export function jobLocImportPick() {
  const f = document.getElementById('jl-file');
  if (f) f.click();
}
export function jobLocImportFile(ev) {
  const f = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!f) return;
  if (!/\.(csv|txt)$/i.test(f.name)) return toast('Choose a .csv file (in Excel: File → Save As → CSV).', 'err');
  const rd = new FileReader();
  rd.onload = async () => {
    try {
      const rows = jobLocImportMap(csvParseText(rd.result));
      if (!rows.length) throw new Error('No rows with a Location were found in the file.');
      const sum = await api('/api/job-locations/import', {
        method: 'POST',
        body: JSON.stringify({ rows, dryRun: true }),
        busy: 'Checking the file…',
      });
      JL_IMPORT = { file: f.name, rows, sum };
    } catch (e) {
      JL_IMPORT = null;
      toast(e.message || 'Could not read the file.', 'err');
    }
    jobLocImportDraw();
  };
  rd.onerror = () => toast('Could not read the file.', 'err');
  rd.readAsText(f);
}
export function jobLocImportDraw() {
  const el = document.getElementById('jl-import');
  if (!el) return;
  if (!JL_IMPORT) {
    show(el, null);
    el.style.display = 'none';
    return;
  }
  const s = JL_IMPORT.sum,
    nothing = !s.newLocations && !s.newSubLocations;
  const list = (arr, f) =>
    arr.length ? (
      <ul style={{ margin: '4px 0 0 18px', padding: '0' }}>
        {arr.map((x, i) => (
          <li key={i}>{f(x)}</li>
        ))}
      </ul>
    ) : (
      <div className="hint">—</div>
    );
  el.style.display = '';
  show(
    el,
    <div
      style={{
        border: '1px solid #F2A7B2',
        background: '#FFF7F8',
        borderRadius: '10px',
        padding: '12px 14px',
        marginBottom: '12px',
      }}
    >
      <div style={{ fontWeight: '700', marginBottom: '4px' }}>
        {'Import preview — '}
        {JL_IMPORT.file}
      </div>
      <div style={{ fontSize: '13px' }}>
        {fmtInt(s.rows)}
        {' row(s) read · '}
        <b>{fmtInt(s.newLocations)}</b>
        {' new location(s) · '}
        <b>{fmtInt(s.newSubLocations)}</b>
        {' new sub location(s) '}
        <span className="hint">— names already in the list are skipped</span>
      </div>
      {s.problemCount ? (
        <div style={{ color: '#B42318', fontSize: '12.5px', marginTop: '6px' }}>
          <b>
            {fmtInt(s.problemCount)}
            {' row(s) skipped:'}
          </b>{' '}
          {s.problems
            .slice(0, 6)
            .map((p) => 'row ' + p.row + ' — ' + str(p.error))
            .join('; ')}
          {s.problemCount > 6 ? ' …' : null}
        </div>
      ) : null}
      {nothing ? null : (
        <div style={{ display: 'flex', gap: '24px', flexWrap: 'wrap', fontSize: '12.5px', marginTop: '8px' }}>
          <div style={{ minWidth: '220px' }}>
            <b>New locations</b>
            {s.newLocations > s.sampleLocations.length ? (
              <>
                {' '}
                <span className="hint">
                  {'(first '}
                  {s.sampleLocations.length})
                </span>
              </>
            ) : null}
            {list(s.sampleLocations, (x) => x)}
          </div>
          <div style={{ minWidth: '220px' }}>
            <b>New sub locations</b>
            {s.newSubLocations > s.sampleSubLocations.length ? (
              <>
                {' '}
                <span className="hint">
                  {'(first '}
                  {s.sampleSubLocations.length})
                </span>
              </>
            ) : null}
            {list(s.sampleSubLocations, (x) => x.loc + ' | ' + x.subloc)}
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
        <button
          className="btn small"
          id="jl-import-go"
          onClick={() => jobLocImportRun()}
          ref={!!nothing ? startDisabled : undefined}
        >
          {nothing ? 'Nothing new to import' : 'Import ' + fmtInt(s.newLocations + s.newSubLocations) + ' name(s)'}
        </button>
        <button
          className="btn ghost small"
          onClick={() => {
            JL_IMPORT = null;
            jobLocImportDraw();
          }}
        >
          Cancel
        </button>
      </div>
    </div>,
  );
}
export async function jobLocImportRun() {
  if (!JL_IMPORT || JL.busy) return;
  JL.busy = true;
  const btn = document.getElementById('jl-import-go');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Importing…';
  }
  try {
    const r = await api('/api/job-locations/import', { method: 'POST', body: JSON.stringify({ rows: JL_IMPORT.rows }) });
    JL_IMPORT = null;
    toast('Imported ' + fmtInt(r.newLocations) + ' location(s) and ' + fmtInt(r.newSubLocations) + ' sub location(s).');
    JL.busy = false;
    await jobLocSubsPull();
    await pbHold('Saving…', jobLocLoad());
    jobLocFormDraw();
  } catch (e) {
    toast(e.message || 'Import failed.', 'err');
    jobLocImportDraw();
  } finally {
    JL.busy = false;
  }
}
/* JL.f is the form on top: which Location (picked from the list, or typed
   as a new one) and the Sub Location beside it. Kept here so a redraw
   never loses what has been typed. */
export let JL = {
  rows: null,
  q: '',
  page: 0,
  edit: null,
  subEdit: null,
  busy: false,
  err: '',
  f: { isNew: false, loc: '', name: '', sub: '' },
};
export const JL_PER = 15;
export function jobLocMount() {
  const c = document.getElementById('content');
  if (!c) return;
  show(
    c,
    <div id="jl-master">
      <div className="card">
        <div className="card-h">
          {'Locations '}
          <span className="pill" id="jl-count" style={{ marginLeft: '6px' }}>
            {JL.rows ? fmtInt(JL.rows.length) : '…'}
          </span>
          <span className="hint" style={{ fontWeight: '400' }}>
            {' — one list for JLR job entries, Stock Transactions (From / To) and Work Orders'}
          </span>
          <span className="sp" />
          <button
            className="btn ghost small"
            title="Download CSV (S#, Location, SUB-Location, JLR-JOBS)"
            onClick={() => jobLocExport('csv')}
          >
            ↓ CSV
          </button>{' '}
          <button
            className="btn ghost small"
            title="Download Excel (S#, Location, SUB-Location, JLR-JOBS)"
            onClick={() => jobLocExport('xlsx')}
          >
            ↓ Excel
          </button>{' '}
          <button className="btn small" title="Columns: S#, Location, SUB-Location, JLR-JOBS" onClick={() => jobLocImportPick()}>
            ↑ Import CSV
          </button>
          <input
            type="file"
            id="jl-file"
            accept=".csv,text/csv,.txt"
            style={{ display: 'none' }}
            onChange={(event) => jobLocImportFile(event)}
          />
        </div>
        <div className="card-b">
          <div className="jl-form">
            <div id="jl-loccell" />
            <div>
              <label htmlFor="jl-sub">
                {'Sub Location '}
                <span className="hint">(optional for a new location)</span>
              </label>
              <input
                id="jl-sub"
                maxLength="255"
                autoComplete="off"
                placeholder="e.g. Rig HL-9"
                defaultValue={str(JL.f.sub)}
                onInput={(event) => (JL.f.sub = event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') jobLocAdd();
                }}
              />
            </div>
            <button className="btn" id="jl-add-btn" onClick={() => jobLocAdd()}>
              Save
            </button>
          </div>
          <div className="hint" id="jl-has" style={{ margin: '0 0 14px' }} />
          <div id="jl-import" style={{ display: 'none' }} />
          <input
            type="search"
            id="jl-q"
            placeholder="Search location or sub location…"
            style={{ width: '320px', maxWidth: '100%', marginBottom: '12px' }}
            defaultValue={str(JL.q)}
            onInput={(event) => {
              JL.q = event.currentTarget.value;
              JL.page = 0;
              JL.edit = JL.subEdit = null;
              jobLocDrawBody();
            }}
          />
          <div id="jl-body" />
        </div>
      </div>
    </div>,
  );
  JL.edit = JL.subEdit = null;
  jobLocFormDraw();
  jobLocImportDraw();
  jobLocDrawBody();
  jobLocLoad(); // shown from memory at once, then refreshed (another administrator may have changed it)
}
/* The Location box: a dropdown of the list, or a text box for a new name. */
export function jobLocFormDraw() {
  const el = document.getElementById('jl-loccell');
  if (!el) return;
  show(
    el,
    <>
      <label>Location *</label>
      <div className="jl-pick">
        {JL.f.isNew ? (
          <>
            <input
              id="jl-new"
              maxLength="255"
              autoComplete="off"
              placeholder="New location, e.g. Mazari-19"
              defaultValue={str(JL.f.name)}
              onInput={(event) => (JL.f.name = event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') document.getElementById('jl-sub').focus();
              }}
            />
            <button className="btn ghost" onClick={() => jobLocFormMode(false)}>
              ‹ Pick from list
            </button>
          </>
        ) : (
          <>
            {selx(
              'jl-loc',
              JL.f.loc,
              jobLocNames(),
              (v) => {
                JL.f.loc = v;
                jobLocHasDraw();
                const s = document.getElementById('jl-sub');
                if (v && s) s.focus();
              },
              '— choose location —',
              true,
            )}
            <button className="btn ghost" id="jl-new-btn" onClick={() => jobLocFormMode(true)}>
              + Add location
            </button>
          </>
        )}
      </div>
    </>,
  );
  jobLocHasDraw();
}
export function jobLocFormMode(isNew) {
  if (isNew) {
    // a name searched for and not found is the name to add
    const q = document.querySelector('#selx-jl-loc .selx-q'),
      t = jlOne(q ? q.value : '');
    if (t && !jobLocNames().some((n) => n.toLowerCase().includes(t.toLowerCase()))) JL.f.name = t;
  }
  JL.f.isNew = isNew;
  jobLocFormDraw();
  const i = document.getElementById('jl-new');
  if (i) i.focus();
}
/* Under the form: what the picked location already has. */
export function jobLocHasDraw() {
  const el = document.getElementById('jl-has');
  if (!el) return;
  if (JL.f.isNew || !JL.f.loc) {
    el.textContent = '';
    return;
  }
  const s = (jobLocSubs().get(JL.f.loc.toLowerCase()) || { subs: [] }).subs;
  el.textContent = s.length
    ? 'Already under ' +
      JL.f.loc +
      ': ' +
      s
        .slice(0, 12)
        .map((x) => x.name)
        .join(', ') +
      (s.length > 12 ? ' … (' + s.length + ')' : '')
    : JL.f.loc + ' has no sub location yet.';
}
export async function jobLocLoad() {
  try {
    const before = jobLocNames().length;
    JL.rows = await api('/api/job-locations?counts=1');
    JL.err = '';
    jobLocCache();
    JOBLOC_AT = Date.now();
    const w = document.getElementById('selx-jl-loc');
    if (w && !w.classList.contains('open') && before !== JL.rows.length) jobLocFormDraw();
  } catch (e) {
    JL.err = e.message || 'Could not load the locations.';
  }
  jobLocDrawBody();
}
export function jobLocSort() {
  JL.rows.sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base' }));
}
export function jobLocCache() {
  collSet(
    'job_locations',
    JL.rows.map((r) => ({ id: r.id, name: r.name })),
  );
  jobLocApply();
}
/* Sub Locations register by location: lower-case name -> {name, subs:[{id,name}]}, A to Z. */
export function jobLocSubs() {
  const by = new Map();
  coll('insplocs').forEach((r) => {
    const l = jlOne(r.loc),
      s = jlOne(r.subloc);
    if (!l || !s) return;
    const k = l.toLowerCase();
    if (!by.has(k)) by.set(k, { name: l, subs: [] });
    by.get(k).subs.push({ id: r.id, name: s });
  });
  by.forEach((g) => g.subs.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })));
  return by;
}
/* One location's lines: its sub locations, and first a line without one
   ("-") when it has none, or when JLR jobs name only the location (or a
   sub location that is not in the register). The jobs always add up. */
export function jobLocLines(r, subs) {
  const sj = r.subJobs || {},
    seen = new Set();
  let left = r.jobs || 0;
  const out = subs.map((s) => {
    const k = s.name.toLowerCase(),
      n = seen.has(k) ? 0 : sj[k] || 0;
    seen.add(k);
    left -= n;
    return { id: s.id, sub: s.name, jobs: n };
  });
  if (!out.length || left > 0) out.unshift({ id: null, sub: '', jobs: Math.max(left, 0) });
  return out;
}
/* Every location with its lines; sub locations whose location is not in the list come last. */
export function jobLocGroups() {
  const by = jobLocSubs(),
    out = (JL.rows || []).map((r) => {
      const k = jlOne(r.name).toLowerCase(),
        g = by.get(k);
      by.delete(k);
      return { id: r.id, name: r.name, jobs: r.jobs, lines: jobLocLines(r, g ? g.subs : []) };
    });
  by.forEach((g) => out.push({ id: null, name: g.name, jobs: 0, lines: jobLocLines({}, g.subs) }));
  return out;
}
export function jobLocDrawBody() {
  const el = document.getElementById('jl-body');
  if (!el) return;
  const cnt = document.getElementById('jl-count');
  if (cnt) cnt.textContent = JL.rows ? fmtInt(JL.rows.length) : '…';
  if (JL.err && !JL.rows) {
    show(
      el,
      <div className="empty">
        {JL.err}{' '}
        <button className="btn ghost small" onClick={() => jobLocLoad()}>
          Try again
        </button>
      </div>,
    );
    return;
  }
  if (!JL.rows) {
    show(el, <div className="hint">Loading locations…</div>);
    return;
  }
  jobLocHasDraw();
  const q = JL.q.trim().toLowerCase();
  let hits = jobLocGroups();
  if (q)
    hits = hits
      .map((g) =>
        g.name.toLowerCase().includes(q) ? g : { ...g, lines: g.lines.filter((l) => l.sub.toLowerCase().includes(q)) },
      )
      .filter((g) => g.lines.length);
  const pages = Math.max(1, Math.ceil(hits.length / JL_PER));
  if (JL.page >= pages) JL.page = pages - 1;
  if (JL.page < 0) JL.page = 0;
  const from = JL.page * JL_PER,
    shown = hits.slice(from, from + JL_PER);
  const ib = (t, ic, fnc, red) => (
    <button className="btn ghost small" title={t} style={red ? { color: '#DC2626' } : undefined} onClick={() => fnc()}>
      {ic}
    </button>
  );
  const cell = (txt, btns) => (
    <div className="jl-cell">
      <span>{txt}</span>
      <span className="jl-btns">{btns}</span>
    </div>
  );
  const editBox = (id, v, save, cancel) =>
    cell(
      <input
        id={id}
        defaultValue={str(v)}
        maxLength="255"
        style={{ width: '100%' }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') save();
          if (event.key === 'Escape') cancel();
        }}
      />,
      <>
        <button className="btn small" onClick={() => save()} ref={!!JL.busy ? startDisabled : undefined}>
          Save
        </button>
        <button className="btn ghost small" onClick={() => cancel()}>
          Cancel
        </button>
      </>,
    );
  const locCell = (g) =>
    g.id == null
      ? cell(
          <>
            {g.name} <span className="hint">not in the list</span>
          </>,
          <button
            className="btn ghost small"
            data-loc={str(g.name)}
            onClick={(event) => jobLocListAdd(event.currentTarget.dataset.loc)}
          >
            + Add to list
          </button>,
        )
      : JL.edit === g.id
        ? editBox(
            'jl-edit-in',
            g.name,
            () => jobLocSave(g.id),
            () => jobLocEdit(null),
          )
        : cell(
            str(g.name),
            <>
              {ib('Add a sub location here', '+ Sub', () => jobLocSubFor(g.id))}
              {ib('Rename location', '✎', () => jobLocEdit(g.id))}
              {ib('Delete location', '🗑', () => jobLocDel(g.id), 1)}
            </>,
          );
  const subCell = (l) => {
    if (l.id == null) return <span className="jl-none">-</span>;
    const id = l.id;
    return JL.subEdit === l.id
      ? editBox(
          'jl-subedit-in',
          l.sub,
          () => jobLocSubSave(id),
          () => jobLocSubEdit(null),
        )
      : cell(
          str(l.sub),
          <>
            {ib('Rename sub location', '✎', () => jobLocSubEdit(id))}
            {ib('Delete sub location', '🗑', () => jobLocSubDel(id), 1)}
          </>,
        );
  };
  const rows = (g, i) =>
    g.lines.map((l, n) => (
      <tr key={n}>
        {n ? null : (
          <>
            <td className="num" rowSpan={g.lines.length} style={{ width: '56px', color: 'var(--faint,#98A2B3)' }}>
              {from + i + 1}
            </td>
            <td rowSpan={g.lines.length}>{locCell(g)}</td>
          </>
        )}
        <td>{subCell(l)}</td>
        <td className="num" style={{ width: '90px' }}>
          {l.jobs ? fmtInt(l.jobs) : <span style={{ color: 'var(--faint,#98A2B3)' }}>0</span>}
        </td>
      </tr>
    ));
  show(
    el,
    <>
      <div className="tblwrap">
        <table>
          <thead>
            <tr>
              <th className="num">#</th>
              <th style={{ width: '48%' }}>Location</th>
              <th>Sub Location</th>
              <th className="num">JLR jobs</th>
            </tr>
          </thead>
          <tbody>
            {shown.length ? (
              shown.map((x, i) => <Fragment key={i}>{rows(x, i)}</Fragment>)
            ) : (
              <tr>
                <td colSpan="4">
                  <div className="empty">
                    {q ? <>Nothing matches “{JL.q}”.</> : 'No locations yet — add the first one above.'}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pagerHtml(
        from,
        shown.length,
        hits.length,
        JL.page,
        pages,
        'jobLocPage',
        'location' + (hits.length === 1 ? '' : 's') + (q ? ' found' : ''),
      )}
    </>,
  );
  const inp = document.getElementById('jl-edit-in') || document.getElementById('jl-subedit-in');
  if (inp) {
    inp.focus();
    inp.select();
  }
}
export function fmtInt(n) {
  return Number(n || 0).toLocaleString('en-US');
}
/* Under a paged list: what is shown, and the way to the other pages.
   fn is the name of the function given the page to go to (from 0). */
export function pagerHtml(from, shown, total, page, pages, fn, what) {
  if (!total) return '';
  const b = (t, lab, n, off) => (
    <button className="btn ghost small" title={lab} onClick={() => window[fn](n)} ref={!!off ? startDisabled : undefined}>
      {t}
    </button>
  );
  return (
    <div className="pager hint no-print">
      <span>
        {'Showing '}
        {fmtInt(from + 1)}–{fmtInt(from + shown)}
        {' of '}
        {fmtInt(total)} {what}
      </span>
      <span style={{ flex: '1' }} />
      {pages < 2 ? null : (
        <>
          {b('«', 'First page', 0, page <= 0)}
          {b('‹ Prev', 'Previous page', page - 1, page <= 0)}
          <span>
            {'Page '}
            <input
              type="number"
              min="1"
              max={pages}
              defaultValue={page + 1}
              aria-label="Page"
              ref={on('change', (event) =>
                window[fn](Math.min(pages, Math.max(1, Math.round(+event.currentTarget.value) || 1)) - 1),
              )}
            />
            {' / '}
            {fmtInt(pages)}
          </span>
          {b('Next ›', 'Next page', page + 1, page >= pages - 1)}
          {b('»', 'Last page', pages - 1, page >= pages - 1)}
        </>
      )}
    </div>
  );
}
export function jobLocPage(n) {
  JL.page = n;
  JL.edit = JL.subEdit = null;
  jobLocDrawBody();
}
export function jobLocEdit(id) {
  JL.edit = id;
  JL.subEdit = null;
  jobLocDrawBody();
}
export function jobLocSubEdit(id) {
  JL.subEdit = id;
  JL.edit = null;
  jobLocDrawBody();
}
/* "+ Sub" on a row: that location in the form, ready for the name. */
export function jobLocSubFor(id) {
  const r = (JL.rows || []).find((x) => x.id === id);
  if (!r) return;
  JL.f.isNew = false;
  JL.f.loc = r.name;
  jobLocFormDraw();
  const s = document.getElementById('jl-sub');
  if (s) {
    s.focus({ preventScroll: true });
    s.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
}
export const jlNameBad = (n, what) => (n.includes('|') ? what + ' cannot contain "|".' : '');
/* The register as it is now: a pull already on its way may be older than the change just made. */
export function jobLocSubsPull() {
  return pbHold(
    'Saving…',
    (async () => {
      if (REC_BUSY.insplocs) await REC_BUSY.insplocs;
      return recPull('insplocs', true);
    })(),
  );
}
/* Both in one save: the server adds whichever of the two is not there yet. */
export async function jobLocSend(location, sub) {
  const r = await api('/api/job-locations/import', {
    method: 'POST',
    body: JSON.stringify({ rows: [{ location, sub }], form: true }),
  });
  if (r.problemCount) throw new Error(r.problems[0].error);
  await jobLocSubsPull();
  await pbHold('Saving…', jobLocLoad());
  return r;
}
export async function jobLocAdd() {
  const f = JL.f,
    typed = jlOne(f.isNew ? f.name : f.loc),
    sub = jlOne(f.sub);
  if (!typed)
    return toast(
      f.isNew ? 'Type the location name first.' : 'Choose a location, or press “+ Add location” for a new one.',
      'err',
    );
  if (!f.isNew && !sub) return toast('Type the sub location for “' + typed + '”.', 'err');
  const bad = jlNameBad(typed, 'A location name') || jlNameBad(sub, 'A sub location name');
  if (bad) return toast(bad, 'err');
  if (JL.busy) return;
  JL.busy = true;
  const btn = document.getElementById('jl-add-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Saving…';
  }
  try {
    const r = await jobLocSend(typed, sub);
    const name = jobLocNames().find((n) => n.toLowerCase() === typed.toLowerCase()) || typed; // as the list spells it
    // stay on this location: its next sub location only needs the name
    JL.f = { isNew: false, loc: name, name: '', sub: '' };
    const s = document.getElementById('jl-sub');
    if (s) s.value = '';
    JL.q = name;
    JL.page = 0;
    JL.edit = JL.subEdit = null;
    const qi = document.getElementById('jl-q');
    if (qi) qi.value = name;
    jobLocFormDraw();
    const full = '“' + name + (sub ? ' | ' + sub : '') + '”';
    if (r.newLocations || r.newSubLocations) toast(full + ' saved — it is now in the dropdowns.');
    else toast(full + ' is already in the list.', 'info');
    if (s) s.focus();
  } catch (e) {
    toast(e.message || 'Could not save the location.', 'err');
  } finally {
    JL.busy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Save';
    }
    jobLocDrawBody();
  }
}
export async function jobLocListAdd(name) {
  if (JL.busy) return;
  JL.busy = true;
  try {
    await jobLocSend(name, '');
    jobLocFormDraw();
    toast('“' + name + '” added to the list.');
  } catch (e) {
    toast(e.message || 'Could not add the location.', 'err');
  } finally {
    JL.busy = false;
    jobLocDrawBody();
  }
}
export async function jobLocSubSave(id) {
  const inp = document.getElementById('jl-subedit-in'),
    name = jlOne(inp ? inp.value : ''),
    cur = coll('insplocs').find((r) => r.id === id);
  if (!cur) return;
  if (!name) return toast('The name cannot be empty.', 'err');
  const bad = jlNameBad(name, 'A sub location name');
  if (bad) return toast(bad, 'err');
  if (name === cur.subloc) {
    JL.subEdit = null;
    return jobLocDrawBody();
  }
  const lcLoc = jlOne(cur.loc).toLowerCase();
  if (
    coll('insplocs').some(
      (r) => r.id !== id && jlOne(r.loc).toLowerCase() === lcLoc && jlOne(r.subloc).toLowerCase() === name.toLowerCase(),
    )
  )
    return toast('“' + name + '” is already under ' + cur.loc + '.', 'err');
  const n = jobLocSubJobs(cur);
  if (
    n &&
    !confirm('Rename “' + cur.subloc + '” to “' + name + '”?\n\n' + fmtInt(n) + ' JLR job(s) use it — they keep the old name.')
  )
    return;
  if (JL.busy) return;
  JL.busy = true;
  try {
    await api('/api/records/insplocs/' + encodeURIComponent(id), {
      method: 'PUT',
      body: JSON.stringify({ ...cur, subloc: name }),
    });
    await jobLocSubsPull();
    JL.subEdit = null;
    toast('Renamed to “' + name + '”.');
  } catch (e) {
    toast(e.message || 'Could not rename the sub location.', 'err');
  } finally {
    JL.busy = false;
    jobLocDrawBody();
  }
}
export function jobLocSubJobs(cur) {
  const r = (JL.rows || []).find((x) => jlOne(x.name).toLowerCase() === jlOne(cur.loc).toLowerCase());
  return (r && r.subJobs && r.subJobs[jlOne(cur.subloc).toLowerCase()]) || 0;
}
export async function jobLocSubDel(id) {
  const cur = coll('insplocs').find((r) => r.id === id);
  if (!cur) return;
  const n = jobLocSubJobs(cur);
  if (
    !(await imAskDel({
      title: 'Delete sub location “' + cur.subloc + '”?',
      facts: [['Location', cur.loc]],
      note: n ? fmtInt(n) + " JLR job(s) use it. They keep the name, it just won't be offered in the dropdowns any more." : '',
    }))
  )
    return;
  if (JL.busy) return;
  JL.busy = true;
  try {
    await api('/api/records/insplocs/' + encodeURIComponent(id), { method: 'DELETE' });
    collSet(
      'insplocs',
      coll('insplocs').filter((r) => r.id !== id),
    );
    await jobLocSubsPull();
    toast('“' + cur.subloc + '” deleted.');
  } catch (e) {
    toast(e.message || 'Could not delete the sub location.', 'err');
  } finally {
    JL.busy = false;
    jobLocDrawBody();
  }
}
export async function jobLocSave(id) {
  const inp = document.getElementById('jl-edit-in');
  const name = (inp ? inp.value : '').replace(/\s+/g, ' ').trim();
  const cur = (JL.rows || []).find((r) => r.id === id);
  if (!cur) return;
  if (!name) return toast('The name cannot be empty.', 'err');
  if (name === cur.name) {
    JL.edit = null;
    return jobLocDrawBody();
  }
  if (
    cur.jobs &&
    !confirm(
      'Rename “' +
        cur.name +
        '” to “' +
        name +
        '”?\n\nThe ' +
        fmtInt(cur.jobs) +
        ' JLR job(s) that use it, and any Stock Transactions / Work Orders / Sub Locations with this name, will show the new name.',
    )
  )
    return;
  if (JL.busy) return;
  JL.busy = true;
  try {
    const r = await api('/api/job-locations/' + id, { method: 'PUT', body: JSON.stringify({ name }) });
    const was = cur.name;
    cur.name = r.name;
    cur.jobs = r.jobs;
    jobLocSort();
    jobLocCache();
    JL.edit = null;
    const n = r.renamed || {};
    const parts = [];
    if (n.jobs) parts.push(fmtInt(n.jobs) + ' JLR job(s)');
    if (n.stock) parts.push(n.stock + ' stock transaction field(s)');
    if (n.workorders) parts.push(n.workorders + ' work order(s)');
    if (n.sublocations) parts.push(n.sublocations + ' sub location(s)');
    toast('Renamed to “' + r.name + '”' + (parts.length ? ' — also updated on ' + parts.join(', ') : '') + '.');
    if (n.stock) recPull('stockmoves', true);
    if (n.workorders) recPull('workorders', true);
    if (n.sublocations) jobLocSubsPull().then(jobLocDrawBody);
    if (JL.f.loc === was) {
      JL.f.loc = r.name;
    }
    jobLocFormDraw();
  } catch (e) {
    toast(e.message || 'Could not rename the location.', 'err');
  } finally {
    JL.busy = false;
    jobLocDrawBody();
  }
}
export async function jobLocDel(id) {
  const cur = (JL.rows || []).find((r) => r.id === id);
  if (!cur) return;
  const nSub = coll('insplocs').filter((r) => jlOne(r.loc).toLowerCase() === String(cur.name).toLowerCase()).length;
  if (
    !(await imAskDel({
      title: 'Delete location “' + cur.name + '”?',
      note: [
        nSub ? 'Its ' + nSub + ' sub location(s) are removed with it.' : '',
        cur.jobs
          ? fmtInt(cur.jobs) + " JLR job(s) use it. They keep the name, it just won't be offered in the dropdowns any more."
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    }))
  )
    return;
  if (JL.busy) return;
  JL.busy = true;
  try {
    await api('/api/job-locations/' + id, { method: 'DELETE' });
    JL.rows = JL.rows.filter((x) => x.id !== id);
    jobLocCache();
    toast('“' + cur.name + '” deleted.');
    if (JL.f.loc === cur.name) JL.f.loc = '';
    jobLocFormDraw();
    if (nSub) await jobLocSubsPull();
  } catch (e) {
    toast(e.message || 'Could not delete the location.', 'err');
  } finally {
    JL.busy = false;
    jobLocDrawBody();
  }
}

/* Other files change these through here: an import is read-only. */
export function set_JL_IMPORT(v) {
  return (JL_IMPORT = v);
}
