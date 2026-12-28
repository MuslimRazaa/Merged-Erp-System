import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { esc, lsGet, lsSet, toast, today } from './storage.jsx';
import { MODULES } from './modules.jsx';
import { api, pbHold, pbOn, pbRun } from './auth.js';
import { coll } from '../crm/services.jsx';
import { isSrv } from './records.jsx';
import { imAskDel } from './recordEditor.jsx';
import { REC_EDIT_ID, editRecModalNow } from './recordModals.jsx';
import { render } from './router.jsx';

/* ============ document attachments (Compliance) ============ */
export function attGet(id) {
  return lsGet('att_' + id, []);
}
export function attSet(id, v) {
  lsSet('att_' + id, v);
}
/* Server-backed modules: files live in MySQL (erp_record_files), listed /
   uploaded / downloaded through the API — the card below is filled in once
   the list arrives, so opening a record never blocks on it. */
export const ATT_SRV = {};
export function attRowsSrv(k, id, ro, pad) {
  const files = ATT_SRV[id];
  if (!files)
    return (
      <div className="empty" style={pad ? { padding: pad } : undefined}>
        Loading…
      </div>
    );
  if (!files.length)
    return (
      <div className="empty" style={pad ? { padding: pad } : undefined}>
        No documents attached yet.
      </div>
    );
  return (
    <table>
      <thead>
        <tr>
          <th>File</th>
          <th>Type</th>
          <th className="num">Size</th>
          {files.some((f) => f.by !== undefined) ? <th>By</th> : null}
          <th>Attached</th>
          <th className="no-print" />
        </tr>
      </thead>
      <tbody>
        {files.map((f, i) => (
          <tr key={i}>
            <td>
              <b>{f.name}</b>
            </td>
            <td>{(f.type || '').split('/').pop() || 'file'}</td>
            <td className="num">{attSize(f.size)}</td>
            {f.by !== undefined ? <td>{f.by}</td> : null}
            <td>{String(f.at || '').slice(0, 10)}</td>
            <td className="no-print">
              <button className="btn ghost small" onClick={() => attViewSrv(str(k), str(id), f.id)}>
                ⬈ View
              </button>{' '}
              <button className="btn ghost small" onClick={() => attDlSrv(str(k), str(id), f.id)}>
                ↓ Download
              </button>
              {ro || f.mine === false ? null : (
                <>
                  {' '}
                  <button className="del" onClick={() => attDelSrv(str(k), str(id), f.id)}>
                    ✕
                  </button>
                </>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
export function attRefreshSrv(k, id) {
  const z = document.getElementById('att-zone'),
    c = document.getElementById('att-count');
  if (z) show(z, attRowsSrv(k, id));
  if (c) c.textContent = (ATT_SRV[id] || []).length;
}
export async function attLoadSrv(k, id) {
  try {
    ATT_SRV[id] = await api('/api/records/' + k + '/' + encodeURIComponent(id) + '/files');
  } catch (e) {
    ATT_SRV[id] = [];
    toast('Could not load attached documents — ' + e.message, 'err');
  }
  attRefreshSrv(k, id);
}
export function attPanelSrv(k, id) {
  if (!id)
    return (
      <div className="card no-print">
        <div className="card-h">Attached documents</div>
        <div className="card-b">
          <div className="hint">
            Save the record first, then re-open it to attach supporting documents (PDF, images, Office files).
          </div>
        </div>
      </div>
    );
  attLoadSrv(k, id);
  return (
    <div className="card">
      <div className="card-h">
        {'Attached documents '}
        <span className="pill b" id="att-count">
          {(ATT_SRV[id] || []).length}
        </span>
      </div>
      <div className="card-b">
        <div className="dropzone no-print" onClick={() => document.getElementById('att-file').click()}>
          <b>Click to attach documents</b>
          {' — certificates, reports, evidence (max 15 MB each, saved on the server)'}
        </div>
        <input
          type="file"
          id="att-file"
          multiple
          style={{ display: 'none' }}
          onChange={(event) => attUploadSrv(str(k), str(id), event.currentTarget.files)}
        />
        <div className="tblwrap" id="att-zone">
          {attRowsSrv(k, id)}
        </div>
      </div>
    </div>
  );
}
export async function attUploadSrv(k, id, list) {
  const files = Array.from(list || []);
  if (!files.length) return;
  const big = files.filter((f) => f.size > 15 * 1048576);
  if (big.length) toast(big.map((f) => f.name).join(', ') + ' is larger than 15 MB — attach a compressed copy instead.', 'err');
  const ok = files.filter((f) => f.size <= 15 * 1048576);
  if (!ok.length) return;
  const fd = new FormData();
  ok.forEach((f) => fd.append('files', f, f.name));
  try {
    ATT_SRV[id] = await api('/api/records/' + k + '/' + encodeURIComponent(id) + '/files', { method: 'POST', body: fd });
    toast(ok.length + ' document(s) attached.', 'ok');
  } catch (e) {
    toast('NOT attached — ' + e.message, 'err');
  }
  attRefreshSrv(k, id);
  const inp = document.getElementById('att-file');
  if (inp) inp.value = '';
}
// Opens a new tab SYNCHRONOUSLY (before the fetch) and navigates it once the
// file is ready, rather than calling window.open() after an await — most
// browsers only allow window.open() without it being flagged/blocked as a
// popup when it happens directly inside the click's own call stack, and an
// async fetch in between breaks that for some of them (Safari in particular).
// A PDF opens and renders right there in the new tab; other file types fall
// back to however the browser normally handles that blob (usually a download).
export async function attViewSrv(k, id, fid) {
  const win = window.open('', '_blank');
  if (win) win.document.write('Loading…');
  try {
    const res = await pbHold(
      'Opening the document…',
      fetch('/api/records/' + k + '/' + encodeURIComponent(id) + '/files/' + fid + '/download', {
        headers: { Authorization: 'Bearer ' + localStorage.getItem('erp_jwt') },
      }),
    );
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
    const url = URL.createObjectURL(await res.blob());
    if (win) win.location.href = url;
    else window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 300000);
  } catch (e) {
    if (win) win.close();
    toast('Could not open — ' + e.message, 'err');
  }
}
export function attDlSrv(k, id, fid) {
  return pbRun('Downloading…', () => attDlSrvNow(k, id, fid));
}
export async function attDlSrvNow(k, id, fid) {
  try {
    const res = await fetch('/api/records/' + k + '/' + encodeURIComponent(id) + '/files/' + fid + '/download', {
      headers: { Authorization: 'Bearer ' + localStorage.getItem('erp_jwt') },
    });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
    const f = (ATT_SRV[id] || []).find((x) => x.id === fid);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await res.blob());
    a.download = f ? f.name : 'document';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  } catch (e) {
    toast('Download failed — ' + e.message, 'err');
  }
}
export async function attDelSrv(k, id, fid) {
  if (
    !(pbOn()
      ? await imAskDel({
          title: 'Remove this document?',
          facts: [['File', ((ATT_SRV[id] || []).find((f) => f.id === fid) || {}).name]],
          yes: 'Remove',
        })
      : confirm('Remove this attachment?'))
  )
    return;
  try {
    await api('/api/records/' + k + '/' + encodeURIComponent(id) + '/files/' + fid, { method: 'DELETE' });
  } catch (e) {
    toast('NOT removed — ' + e.message, 'err');
    return;
  }
  await attLoadSrv(k, id);
}
export function attPanel(k, id) {
  if (isSrv(k)) return attPanelSrv(k, id);
  if (!id)
    return (
      <div className="card no-print">
        <div className="card-h">Attached documents</div>
        <div className="card-b">
          <div className="hint">
            Save the record first, then re-open it to attach supporting documents (PDF, images, Office files).
          </div>
        </div>
      </div>
    );
  const files = attGet(id);
  const rows = files.length ? (
    <table>
      <thead>
        <tr>
          <th>File</th>
          <th>Type</th>
          <th className="num">Size</th>
          <th>Attached</th>
          <th className="no-print" />
        </tr>
      </thead>
      <tbody>
        {files.map((f, i) => (
          <tr key={i}>
            <td>
              <b>{f.name}</b>
            </td>
            <td>{(f.type || '').split('/').pop() || 'file'}</td>
            <td className="num">{attSize(f.size)}</td>
            <td>{f.at || ''}</td>
            <td className="no-print">
              <button className="btn ghost small" onClick={() => attDl(str(id), i)}>
                ↓ Download
              </button>{' '}
              <button className="del" onClick={() => attDel(str(id), i)}>
                ✕
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <div className="empty">No documents attached yet.</div>
  );
  return (
    <div className="card">
      <div className="card-h">
        {'Attached documents '}
        <span className="pill b">{files.length}</span>
      </div>
      <div className="card-b">
        <div className="dropzone no-print" style={{ cursor: 'default' }}>
          <button className="btn" type="button" onClick={() => document.getElementById('att-file').click()}>
            ⬆ Choose file to attach
          </button>
          <div className="hint" style={{ marginTop: '6px' }}>
            Certificates, reports, evidence, photos — max ~2 MB each, stored in this browser
          </div>
        </div>
        <input
          type="file"
          id="att-file"
          multiple
          style={{ display: 'none' }}
          onChange={(event) => attUpload(str(id), event.currentTarget.files)}
        />
        <div className="tblwrap">{rows}</div>
      </div>
    </div>
  );
}
export function attSize(n) {
  n = +n || 0;
  return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n > 1024 ? Math.round(n / 1024) + ' KB' : n + ' B';
}
// attPanel/photoPanel's upload/remove actions call the normal full-page
// render() — fine when they're shown in the top entry form, but a
// m.actionsCol module (e.g. Item Master) shows them inside the Edit modal
// instead, which lives outside #content and so never gets touched by
// render(). This refreshes that modal's contents in place when it's the
// one currently open, so an upload/remove shows up without closing it.
// Straight to editRecModalNow: this is the open modal redrawing itself, not
// somebody asking to edit, so it must not raise the closed-to-editing modal
// on top of the very modal it is refreshing.
export function refreshRecModalIfOpen(id) {
  if (REC_EDIT_ID === id && document.getElementById('recimodal').classList.contains('open')) editRecModalNow(id);
}
export function attUpload(id, list) {
  const files = Array.from(list || []);
  if (!files.length) return;
  let pend = files.length;
  files.forEach((f) => {
    if (f.size > 2 * 1048576) {
      alert(f.name + ' is larger than 2 MB — attach a compressed copy instead.');
      if (--pend === 0) {
        render();
        refreshRecModalIfOpen(id);
      }
      return;
    }
    const r = new FileReader();
    r.onload = () => {
      const cur = attGet(id);
      cur.push({ name: f.name, type: f.type, size: f.size, at: today(), data: r.result });
      try {
        attSet(id, cur);
      } catch (e) {
        alert('Could not store ' + f.name + ' — browser storage is full. Remove old attachments or export a backup first.');
      }
      if (--pend === 0) {
        render();
        refreshRecModalIfOpen(id);
      }
    };
    r.readAsDataURL(f);
  });
}
export function attDl(id, i) {
  const f = attGet(id)[i];
  if (!f) return;
  const a = document.createElement('a');
  a.href = f.data;
  a.download = f.name;
  a.click();
}
export function attDel(id, i) {
  if (!confirm('Remove this attachment?')) return;
  const cur = attGet(id);
  cur.splice(i, 1);
  attSet(id, cur);
  render();
  refreshRecModalIfOpen(id);
}
/* ============ profile photo (Employees) ============ */
export function photoPanel(k, id) {
  if (!id) return '';
  const p = lsGet('pic_' + id, null);
  return (
    <div className="card">
      <div className="card-h">Photograph</div>
      <div className="card-b">
        {p ? (
          <figure className="photo" style={{ maxWidth: '180px' }}>
            <img src={p} alt="employee photo" style={{ width: '100%', borderRadius: '6px' }} />
            <div className="pm no-print" style={{ marginTop: '6px' }}>
              <button className="btn ghost small" onClick={() => document.getElementById('emp-pic').click()}>
                Replace
              </button>{' '}
              <button
                className="del"
                onClick={() => {
                  if (confirm('Remove photo?')) {
                    lsSet(`pic_${str(id)}`, null);
                    render();
                  }
                }}
              >
                ✕
              </button>
            </div>
          </figure>
        ) : (
          <div className="dropzone no-print" onClick={() => document.getElementById('emp-pic').click()}>
            <b>Click to upload a photograph</b>
            {' — passport-style photo, compressed and stored in this browser'}
          </div>
        )}
        <input
          type="file"
          id="emp-pic"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(event) => empPic(str(id), event.currentTarget.files)}
        />
      </div>
    </div>
  );
}
export function empPic(id, list) {
  const f = list && list[0];
  if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    const img = new Image();
    img.onload = () => {
      const mx = 480,
        sc = Math.min(1, mx / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * sc);
      cv.height = Math.round(img.height * sc);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      try {
        lsSet('pic_' + id, cv.toDataURL('image/jpeg', 0.82));
      } catch (e) {
        alert('Could not store photo — browser storage is full.');
      }
      render();
      refreshRecModalIfOpen(id);
    };
    img.src = r.result;
  };
  r.readAsDataURL(f);
}

export function exportCsv(k) {
  const m = MODULES[k],
    data = coll(k);
  const cols = m.fields.map((f) => f.k);
  const csv = [m.fields.map((f) => f.l).join(',')]
    .concat(
      data.map((r) =>
        cols
          .map((c) => {
            const f = m.fields.find((f2) => f2.k === c);
            let v = f && f.t === 'computed' ? f.fn(r) : r[c] || '';
            return '"' + String(v).replace(/"/g, '""') + '"';
          })
          .join(','),
      ),
    )
    .join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = k + '.csv';
  a.click();
}
