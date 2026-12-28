import { show } from '../../ui/show.jsx';
import { css, str } from '../../ui/dom.js';
import { empOpenForm } from './employeeList.jsx';
import { esc, fmt, lsSet, toast, today } from '../core/storage.jsx';
import { go, nav, route, set_route } from '../core/navigation.js';
import { api } from '../core/auth.js';
import { rptDayTypeLabel, rptFmtDate, rptFmtDay, rptTimeMode } from './attendanceReport.jsx';
import { LV_TYPES } from './leave.jsx';
import { lvStatusPill } from './overtime.jsx';
import { EMP_LIST, set_EMP_LIST } from './businessCard.jsx';
import { signEditOpen } from './employeeForm.jsx';
import { attSize } from '../core/attachments.jsx';
import { PdfDoc } from '../pdf/engine.js';
import { buildXlsxBlob, dlBlob, dlXlsx } from '../core/export.js';
import { render } from '../core/router.jsx';

/* ---------- Employee detail (read-only "View") — separate page, no input fields ---------- */
export let EMP_VIEW_ID = null,
  EMP_VIEW_TAB = 'general';
export function empOpenView(id) {
  EMP_VIEW_ID = id;
  EMP_VIEW_TAB = 'general';
  set_route('hr_employee_view');
  lsSet('ui_route', route);
  nav();
  render();
  window.scrollTo(0, 0);
}
export function evField(label, value) {
  return (
    <div>
      <div className="hint" style={{ marginBottom: '2px' }}>
        {label}
      </div>
      <div>{value ? value : <span className="hint">—</span>}</div>
    </div>
  );
}
export function evCard(title, fieldsHtml) {
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: '10px', padding: '14px 16px' }}>
      <div style={{ fontWeight: '700', marginBottom: '12px' }}>{title}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px 20px' }}>{fieldsHtml}</div>
    </div>
  );
}
export async function renderEmpView() {
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-b">
        <div className="empty">Loading…</div>
      </div>
    </div>,
  );
  try {
    if (!EMP_LIST || !EMP_LIST.length) set_EMP_LIST(await api('/api/shared/employees'));
    const e = EMP_LIST.find((r) => String(r.id) === String(EMP_VIEW_ID));
    if (!e) {
      show(
        c,
        <div className="card">
          <div className="card-b">
            <div className="empty">Employee not found.</div>
          </div>
        </div>,
      );
      return;
    }
    const p = e.profile || {};
    const ini = (e.name || '?')
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    const hod = p.reportsTo ? (EMP_LIST.find((r) => String(r.id) === String(p.reportsTo)) || {}).name : '';
    const phone = [p.phoneCode, p.phoneNumber].filter(Boolean).join(' ');
    const emgPhone = [p.emergencyCode, p.emergencyNumber].filter(Boolean).join(' ') || p.kinContact;

    const tabs = [
      ['general', 'General'],
      ['payroll', 'Payroll'],
      ['attendance', 'Attendance'],
      ['leave', 'Leave'],
      ['performance', 'Performance'],
      ['documents', 'Documents'],
    ];

    let body = '';
    if (EMP_VIEW_TAB === 'general') {
      body = (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
            {evCard(
              'Detail Employee',
              <>
                {evField('Full Name', e.name)}
                {evField('Work Email', e.email)}
                {evField('Phone Number', phone)}
                {evField('Date of Birth', p.dateOfBirth)}
                {evField('Gender', p.gender)}
                {evField('Marital Status', p.maritalStatus)}
                <div style={{ gridColumn: '1/-1' }}>{evField('Address', p.homeAddress)}</div>
              </>,
            )}
            {evCard(
              'Employment Details',
              <>
                {evField('Employee ID', e.employeeId)}
                {evField('Job Title', p.designation)}
                {evField('Department', e.department)}
                {evField('Reporting To', hod)}
                {evField('Employment Type', p.employmentType)}
                {evField('Work Schedule', e.shiftStart && e.shiftEnd ? e.shiftStart + ' – ' + e.shiftEnd : '')}
                {evField('Status', e.status)}
                {evField('Start Date', p.joinDate)}
              </>,
            )}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
            {evCard(
              'Emergency Contact',
              <>
                {evField('Name', p.kinName)}
                {evField('Relationship', p.kinRelation)}
                {evField('Phone', emgPhone)}
                {evField('Email', p.kinEmail)}
              </>,
            )}
            {evCard(
              'Reference',
              <>
                {evField('Name', p.refName)}
                {evField('Office', p.refOffice)}
                {evField('Contact', p.refContact)}
                {evField('Email', p.refEmail)}
              </>,
            )}
          </div>
          {evCard(
            'Compensation & Benefits',
            <>
              {evField('Currency', p.currency)}
              {p.perDayRate != null ? evField('Per Day Rate', p.perDayRate) : evField('Gross Salary', p.grossSalary)}
              {evField('Bank Name', p.bankName)}
              {evField('Account No.', p.accountNo)}
              {evField('IBAN', p.iban)}
              {evField('Account Title', p.accountTitle)}
            </>,
          )}
        </>
      );
    } else if (EMP_VIEW_TAB === 'payroll') {
      body = (
        <>
          {evCard(
            'Compensation Summary',
            <>
              {evField('Currency', p.currency)}
              {evField('Gross Salary', p.grossSalary)}
              {evField('Utility Allowance', p.utilityAllowance)}
              {evField('HRA', p.hra)}
              {evField('Field Allowance', p.fieldAllowance)}
              {evField('Cost Center', p.costCenter)}
            </>,
          )}
          <div style={{ marginTop: '12px' }}>
            <button className="btn ghost small" onClick={() => go('hr_payroll')}>
              Open Payroll module ›
            </button>
          </div>
        </>
      );
    } else if (EMP_VIEW_TAB === 'attendance') {
      body = (
        <>
          <div id="ev-att-kpis" className="kpis" style={{ marginBottom: '16px' }}>
            <div className="empty">Loading…</div>
          </div>
          <div className="fgrid" style={{ marginBottom: '16px' }}>
            <div className="field">
              <label>From</label>
              <input type="date" id="ev-att-from" />
            </div>
            <div className="field">
              <label>To</label>
              <input type="date" id="ev-att-to" />
            </div>
            <div className="field" style={{ alignSelf: 'end' }}>
              <button className="btn" onClick={() => evAttGenerate()}>
                ▸ Generate
              </button>
            </div>
            <div className="field" style={{ alignSelf: 'end' }}>
              <button className="btn ghost" id="ev-att-toggle-btn" onClick={() => evAttToggleShow()}>
                Show Attendance
              </button>
            </div>
          </div>
          <div id="ev-att-result" style={{ display: 'none' }}>
            <div id="ev-att-preview" className="tblwrap" style={{ marginBottom: '16px' }} />
            <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
              <button className="btn ghost small" onClick={() => evAttExportPdf()}>
                ⬇ PDF
              </button>
              <button className="btn ghost small" onClick={() => evAttExportXlsx()}>
                ⬇ Excel
              </button>
              <button className="btn ghost small" onClick={() => evAttExportCsv()}>
                ⬇ CSV
              </button>
            </div>
            <div className="hint" style={{ marginBottom: '6px' }}>
              PDF preview
            </div>
            <iframe
              id="ev-att-pdf-frame"
              style={{ width: '100%', height: '420px', border: '1px solid var(--line)', borderRadius: '8px', display: 'none' }}
            />
            <div id="ev-att-pdf-empty" className="empty" style={{ display: 'none' }}>
              No data to preview.
            </div>
          </div>
        </>
      );
    } else if (EMP_VIEW_TAB === 'leave') {
      body = (
        <>
          <div id="ev-leave-kpis" className="kpis" style={{ marginBottom: '16px' }}>
            <div className="empty">Loading…</div>
          </div>
          <div id="ev-leave-table" className="tblwrap" style={{ marginBottom: '16px' }}>
            <div className="empty">Loading…</div>
          </div>
          <div id="ev-fb-days" className="tblwrap" style={{ marginBottom: '16px' }} />
          <div style={{ fontWeight: '700', marginBottom: '8px' }}>Leave history — which days were applied for</div>
          <div id="ev-leave-history" className="tblwrap">
            <div className="empty">Loading…</div>
          </div>
        </>
      );
    } else if (EMP_VIEW_TAB === 'documents') {
      body = (
        <div id="ev-docs">
          <div className="empty">Loading…</div>
        </div>
      );
    } else {
      body = (
        <div className="empty">
          {'No '}
          {EMP_VIEW_TAB}
          {' records on file yet.'}
        </div>
      );
    }

    show(
      c,
      <div className="card">
        <div className="card-h">
          <button className="btn ghost small" onClick={() => go('hr_employees')}>
            ‹ Employees
          </button>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: '8px' }}>
            <button className="btn ghost" onClick={() => empOpenForm(str(e.id))}>
              ✎ Edit
            </button>
            <button className="btn ghost small" style={{ color: '#b42318' }} onClick={() => empViewDelete()}>
              🗑 Delete
            </button>
          </span>
        </div>
        <div className="card-b">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              paddingBottom: '16px',
              borderBottom: '1px solid var(--line)',
              marginBottom: '16px',
            }}
          >
            <div
              id="ev-avatar"
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '50%',
                background: 'var(--soft) center/cover no-repeat',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: '700',
                fontSize: '17px',
                flexShrink: '0',
                overflow: 'hidden',
              }}
            >
              {ini}
            </div>
            <div>
              <div style={{ fontSize: '18px', fontWeight: '700', display: 'flex', alignItems: 'center', gap: '8px' }}>
                {e.name}
                <span className={`pill ${e.status === 'Active' ? 'g' : 'r'}`}>{e.status || ''}</span>
              </div>
              <div className="hint">{e.employeeId}</div>
            </div>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4,1fr)',
              gap: '16px',
              paddingBottom: '16px',
              borderBottom: '1px solid var(--line)',
              marginBottom: '16px',
            }}
          >
            {evField('Job Title', p.designation)}
            {evField('Department', e.department)}
            {evField('Employment Type', p.employmentType)}
            {evField('Work Location', e.location)}
          </div>
          <div className="att-tabs">
            {tabs.map((t, i) => (
              <button
                key={i}
                className={`att-tab${EMP_VIEW_TAB === t[0] ? ' on' : ''}`}
                onClick={() => empViewSwitchTab(str(t[0]))}
              >
                {t[1]}
              </button>
            ))}
          </div>
          <div style={{ marginTop: '16px' }}>{body}</div>
        </div>
      </div>,
    );

    evLoadAvatar(e.id);
    if (EMP_VIEW_TAB === 'attendance') evAttInit(e);
    else if (EMP_VIEW_TAB === 'leave') evLeaveInit(e);
    else if (EMP_VIEW_TAB === 'documents') evDocsInit(e);
  } catch (err) {
    show(
      c,
      <div className="card">
        <div className="card-b">
          <div className="empty">
            {'Failed to load: '}
            {err.message}
          </div>
        </div>
      </div>,
    );
  }
}
export function empViewSwitchTab(tab) {
  EMP_VIEW_TAB = tab;
  render();
}

/* ---- Employee View: Documents tab (photo, CV, ID, certificates... saved on the server) ---- */
export const EMP_DOC_CATEGORIES = ['CV', 'ID / Passport', 'Education', 'Certificate', 'Contract', 'Other'];
export let EMP_FILES = [],
  EMP_PHOTO_URL = null,
  EMP_SIGN_URL = null,
  EMP_STAMP_URL = null;
export async function evFetchBlob(path) {
  const res = await fetch(path, { headers: { Authorization: 'Bearer ' + localStorage.getItem('erp_jwt') } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.blob();
}
/* Real photo in the header circle (initials stay if there is none). */
export async function evLoadAvatar(empId) {
  const el0 = document.getElementById('ev-avatar');
  if (el0 && !el0.dataset.ini) el0.dataset.ini = el0.textContent;
  try {
    const blob = await evFetchBlob('/api/employee-files/' + empId + '/photo');
    if (EMP_PHOTO_URL) URL.revokeObjectURL(EMP_PHOTO_URL);
    EMP_PHOTO_URL = URL.createObjectURL(blob);
    const el = document.getElementById('ev-avatar');
    if (el && String(EMP_VIEW_ID) === String(empId)) {
      el.style.backgroundImage = 'url(' + EMP_PHOTO_URL + ')';
      el.textContent = '';
    }
  } catch (e) {
    EMP_PHOTO_URL = null;
  } // no photo yet — initials stay
}
/* The saved Sign/Stamp's own blobs — plain fetches rather than a header
   element to drive (nothing else on this page shows them live), mirrors
   evLoadAvatar() above. */
export async function evLoadMark(kind, empId) {
  // EMP_SIGN_URL/EMP_STAMP_URL are lexical `let` globals, not window
  // properties, so this can't use a dynamic window[...] lookup — hence the
  // explicit branch instead of a one-liner.
  const endpoint = kind === 'sign' ? 'signature' : 'stamp';
  try {
    const blob = await evFetchBlob('/api/employee-files/' + empId + '/' + endpoint);
    if (kind === 'sign') {
      if (EMP_SIGN_URL) URL.revokeObjectURL(EMP_SIGN_URL);
      EMP_SIGN_URL = URL.createObjectURL(blob);
    } else {
      if (EMP_STAMP_URL) URL.revokeObjectURL(EMP_STAMP_URL);
      EMP_STAMP_URL = URL.createObjectURL(blob);
    }
  } catch (e) {
    if (kind === 'sign') EMP_SIGN_URL = null;
    else EMP_STAMP_URL = null; // nothing uploaded yet
  }
}
// Sign and Stamp are two separate items (not one combined thing) — same
// card layout as Photo's, just built once per kind instead of twice.
export function evMarkCardHtml(kind, label, hintExtra) {
  const cat = kind === 'sign' ? 'Signature' : 'Stamp';
  const url = kind === 'sign' ? EMP_SIGN_URL : EMP_STAMP_URL;
  const item = EMP_FILES.find((f) => f.category === cat);
  const hasPic = !!(url && item);
  const fileId = 'ev-' + kind + '-file';
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: '10px', padding: '14px 16px', marginBottom: '16px' }}>
      <div style={{ fontWeight: '700', marginBottom: '12px' }}>{label}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div
          style={css(
            `width:110px;height:110px;border-radius:10px;overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:12px;${hasPic ? 'background:repeating-conic-gradient(#e3e6ea 0% 25%, #fff 0% 50%) 0 0/14px 14px' : 'background:var(--soft)'}`,
          )}
        >
          {hasPic ? (
            <img src={url} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
          ) : (
            'No ' + label.toLowerCase()
          )}
        </div>
        <div>
          <div className="hint" style={{ marginBottom: '8px' }}>
            {hintExtra}
            {" — background is removed automatically before saving. Used wherever this employee's "}
            {label.toLowerCase()}
            {' needs to go on a document.'}
          </div>
          <button className="btn ghost small" onClick={() => document.getElementById(str(fileId)).click()}>
            {item ? 'Replace ' + label.toLowerCase() : 'Upload ' + label.toLowerCase()}
          </button>{' '}
          {item ? (
            <button className="btn ghost small" style={{ color: '#b42318' }} onClick={() => evDocDelete(item.id)}>
              Remove
            </button>
          ) : null}
          <input
            type="file"
            id={fileId}
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(event) => evPickMark(str(kind), event.currentTarget.files)}
          />
        </div>
      </div>
    </div>
  );
}
export function evDocsHtml() {
  const photo = EMP_FILES.find((f) => f.category === 'Photo');
  const docs = EMP_FILES.filter((f) => f.category !== 'Photo' && f.category !== 'Signature' && f.category !== 'Stamp');
  const hasPic = !!(EMP_PHOTO_URL && photo);
  const photoCard = (
    <div style={{ border: '1px solid var(--line)', borderRadius: '10px', padding: '14px 16px', marginBottom: '16px' }}>
      <div style={{ fontWeight: '700', marginBottom: '12px' }}>Photograph</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div
          style={css(
            `width:110px;height:110px;border-radius:10px;background:var(--soft) center/cover no-repeat;${hasPic ? `background-image:url(${EMP_PHOTO_URL});` : ''}display:flex;align-items:center;justify-content:center;font-size:12px`,
          )}
        >
          {hasPic ? null : 'No photo'}
        </div>
        <div>
          <div className="hint" style={{ marginBottom: '8px' }}>
            JPG / PNG, resized automatically. Shown in the header of this employee.
          </div>
          <button className="btn ghost small" onClick={() => document.getElementById('ev-photo-file').click()}>
            {photo ? 'Replace photo' : 'Upload photo'}
          </button>{' '}
          {photo ? (
            <button className="btn ghost small" style={{ color: '#b42318' }} onClick={() => evDocDelete(photo.id)}>
              Remove
            </button>
          ) : null}
          <input
            type="file"
            id="ev-photo-file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={(event) => evPhotoUpload(event.currentTarget.files)}
          />
        </div>
      </div>
    </div>
  );
  const signCard = evMarkCardHtml('sign', 'Sign', 'A photo of the signature');
  const stampCard = evMarkCardHtml('stamp', 'Stamp', 'A photo of the stamp/seal');
  const rows = docs.length ? (
    <table>
      <thead>
        <tr>
          <th>File</th>
          <th>Category</th>
          <th className="num">Size</th>
          <th>Uploaded</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {docs.map((f, i) => (
          <tr key={i}>
            <td>
              <b>{f.name}</b>
            </td>
            <td>
              <span className="pill b">{f.category}</span>
            </td>
            <td className="num">{attSize(f.size)}</td>
            <td>{String(f.at || '').slice(0, 10)}</td>
            <td>
              <button className="btn ghost small" onClick={() => evDocDownload(f.id)}>
                ↓ Download
              </button>{' '}
              <button className="del" onClick={() => evDocDelete(f.id)}>
                ✕
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ) : (
    <div className="empty">No documents uploaded yet.</div>
  );
  const docCard = (
    <div style={{ border: '1px solid var(--line)', borderRadius: '10px', padding: '14px 16px' }}>
      <div style={{ fontWeight: '700', marginBottom: '12px' }}>
        {'CV & Documents '}
        <span className="pill b">{docs.length}</span>
      </div>
      <div className="fgrid" style={{ marginBottom: '12px' }}>
        <div className="field">
          <label>Category</label>
          <select id="ev-doc-cat">
            {EMP_DOC_CATEGORIES.map((c, i) => (
              <option key={i}>{c}</option>
            ))}
          </select>
        </div>
        <div className="field" style={{ alignSelf: 'end' }}>
          <button className="btn" onClick={() => document.getElementById('ev-doc-file').click()}>
            {'⬆ Choose file(s) & upload'}
          </button>
          <input
            type="file"
            id="ev-doc-file"
            multiple
            style={{ display: 'none' }}
            onChange={(event) => evDocUpload(event.currentTarget.files)}
          />
        </div>
      </div>
      <div className="hint" style={{ marginBottom: '8px' }}>
        PDF, Word, images or any file — up to 15 MB each.
      </div>
      <div className="tblwrap">{rows}</div>
    </div>
  );
  return (
    <>
      {photoCard}
      {signCard}
      {stampCard}
      {docCard}
    </>
  );
}
export async function evDocsInit(e) {
  const box = document.getElementById('ev-docs');
  try {
    EMP_FILES = await api('/api/employee-files/' + e.id);
    if (EMP_FILES.some((f) => f.category === 'Photo') && !EMP_PHOTO_URL) await evLoadAvatar(e.id);
    if (EMP_FILES.some((f) => f.category === 'Signature') && !EMP_SIGN_URL) await evLoadMark('sign', e.id);
    if (EMP_FILES.some((f) => f.category === 'Stamp') && !EMP_STAMP_URL) await evLoadMark('stamp', e.id);
    show(box, evDocsHtml());
  } catch (err) {
    show(
      box,
      <div className="empty">
        {'Could not load documents — '}
        {err.message}
      </div>,
    );
  }
}
export function evDocsRefresh() {
  const box = document.getElementById('ev-docs');
  if (box) show(box, evDocsHtml());
}
export async function evDocUpload(list) {
  const files = Array.from(list || []);
  if (!files.length) return;
  const cat = document.getElementById('ev-doc-cat').value;
  const ok = files.filter((f) => f.size <= 15 * 1048576);
  if (ok.length < files.length)
    toast(
      files
        .filter((f) => f.size > 15 * 1048576)
        .map((f) => f.name)
        .join(', ') + ' is larger than 15 MB — not uploaded.',
      'err',
    );
  if (!ok.length) return;
  const fd = new FormData();
  fd.append('category', cat);
  ok.forEach((f) => fd.append('files', f, f.name));
  try {
    EMP_FILES = await api('/api/employee-files/' + EMP_VIEW_ID, { method: 'POST', body: fd });
    toast(ok.length + ' file(s) uploaded.', 'ok');
  } catch (err) {
    toast('NOT uploaded — ' + err.message, 'err');
  }
  evDocsRefresh();
}
/* Downscale the photo in the browser first (max 1000px, JPEG) — a phone
   camera shot is several MB and nobody needs that for a profile picture. */
export function evShrinkImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(),
      u = URL.createObjectURL(file);
    img.onload = () => {
      const sc = Math.min(1, 1000 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * sc);
      cv.height = Math.round(img.height * sc);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(u);
      cv.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process the image.'))), 'image/jpeg', 0.85);
    };
    img.onerror = () => {
      URL.revokeObjectURL(u);
      reject(new Error('That file is not a readable image.'));
    };
    img.src = u;
  });
}
export async function evPhotoUpload(list) {
  const f = list && list[0];
  if (!f) return;
  try {
    const blob = await evShrinkImage(f);
    const fd = new FormData();
    fd.append('category', 'Photo');
    fd.append('files', blob, (f.name || 'photo').replace(/.[^.]+$/, '') + '.jpg');
    EMP_FILES = await api('/api/employee-files/' + EMP_VIEW_ID, { method: 'POST', body: fd });
    EMP_PHOTO_URL = null;
    await evLoadAvatar(EMP_VIEW_ID);
    toast('Photo saved.', 'ok');
  } catch (err) {
    toast('NOT saved — ' + err.message, 'err');
  }
  evDocsRefresh();
}
export async function evDocDownload(fid) {
  try {
    const blob = await evFetchBlob('/api/employee-files/' + EMP_VIEW_ID + '/' + fid + '/download');
    const f = EMP_FILES.find((x) => x.id === fid);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = f ? f.name : 'document';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  } catch (err) {
    toast('Download failed — ' + err.message, 'err');
  }
}
export async function evDocDelete(fid) {
  if (!confirm('Delete this file?')) return;
  try {
    await api('/api/employee-files/' + EMP_VIEW_ID + '/' + fid, { method: 'DELETE' });
  } catch (err) {
    toast('NOT deleted — ' + err.message, 'err');
    return;
  }
  const cat = (EMP_FILES.find((f) => f.id === fid) || {}).category;
  EMP_FILES = EMP_FILES.filter((f) => f.id !== fid);
  if (cat === 'Photo') {
    EMP_PHOTO_URL = null;
    const el = document.getElementById('ev-avatar');
    if (el) {
      el.style.backgroundImage = '';
      el.textContent = el.dataset.ini || '';
    }
  }
  if (cat === 'Signature' && EMP_SIGN_URL) {
    URL.revokeObjectURL(EMP_SIGN_URL);
    EMP_SIGN_URL = null;
  }
  if (cat === 'Stamp' && EMP_STAMP_URL) {
    URL.revokeObjectURL(EMP_STAMP_URL);
    EMP_STAMP_URL = null;
  }
  evDocsRefresh();
  toast('Deleted.', 'ok');
}
// kind: 'sign' or 'stamp' — uploads straight away (the employee already
// exists on this screen, unlike the Add/Edit form's queued EMP_Q version).
export async function evPickMark(kind, list) {
  const f = list && list[0];
  if (!f) return;
  const cat = kind === 'sign' ? 'Signature' : 'Stamp';
  signEditOpen(f, async (blob) => {
    try {
      const fd = new FormData();
      fd.append('category', cat);
      fd.append('files', blob, kind + '.png');
      EMP_FILES = await api('/api/employee-files/' + EMP_VIEW_ID, { method: 'POST', body: fd });
      if (kind === 'sign') EMP_SIGN_URL = null;
      else EMP_STAMP_URL = null;
      await evLoadMark(kind, EMP_VIEW_ID);
      toast((kind === 'sign' ? 'Sign' : 'Stamp') + ' saved.', 'ok');
    } catch (err) {
      toast('NOT saved — ' + err.message, 'err');
    }
    evDocsRefresh();
  });
  document.getElementById('ev-' + kind + '-file').value = '';
}

/* ---- Employee View: Attendance tab (this-month KPIs + own date-range report + PDF/Excel/CSV) ---- */
// Company month = 25th of one month to 25th of the next (same cycle as
// Payroll — see renderPayroll's hint text), but for "this month so far"
// KPIs the end is always today, not the 25th (the cycle isn't over yet).
export function evCompanyMonthStart() {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (d.getDate() <= 25) d.setMonth(d.getMonth() - 1);
  d.setDate(25);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export async function evAttInit(e) {
  const monthFrom = evCompanyMonthStart();
  const monthTo = today();
  const fromEl = document.getElementById('ev-att-from'),
    toEl = document.getElementById('ev-att-to');
  if (fromEl) fromEl.value = monthFrom;
  if (toEl) toEl.value = monthTo;
  await evAttGenerate();
}
export let EV_ATT_ROWS = [],
  EV_ATT_EMP = null,
  EV_ATT_PDF_URL = null;
export function evAttToggleShow() {
  const resEl = document.getElementById('ev-att-result'),
    btn = document.getElementById('ev-att-toggle-btn');
  if (!resEl || !btn) return;
  const showing = resEl.style.display !== 'none';
  resEl.style.display = showing ? 'none' : 'block';
  btn.textContent = showing ? 'Show Attendance' : 'Hide Attendance';
}
// Stat cards reflect whatever range evAttGenerate() last fetched — rebuilt
// here from EV_ATT_ROWS (no separate API call) so Generate always refreshes
// both the cards and the table/PDF from the exact same data.
export function evAttRenderKpis(from, to) {
  const kEl = document.getElementById('ev-att-kpis');
  if (!kEl) return;
  const rows = EV_ATT_ROWS;
  const lates = rows.filter((r) => r.late).length;
  const absents = rows.filter((r) => r.dayType === 'Absent').length;
  const presents = rows.filter((r) => r.dayType === 'Present' || r.dayType === 'Field').length;
  const leaves = rows.filter((r) => r.dayType === 'Leave' || r.dayType === 'LeaveWithoutPay').length;
  // Same count Payroll itself uses for this employee's Field Allowance
  // (fieldDays × the per-day rate on their Compensation tab) — shown right
  // here so HR can sanity-check the payroll figure against this employee's
  // own attendance for the exact same date range before running payroll.
  const fieldDays = rows.filter((r) => r.dayType === 'Field').length;
  const p = (EV_ATT_EMP && EV_ATT_EMP.profile) || {};
  const fieldAllowancePerDay = p.fieldAllowance != null ? Number(p.fieldAllowance) : 0;
  const fieldAllowanceTotal = fieldAllowancePerDay * fieldDays;
  const currency = p.currency || 'PKR';
  show(
    kEl,
    <>
      <div className="hint" style={{ gridColumn: '1/-1', marginBottom: '2px' }}>
        {from}
        {' → '}
        {to}
      </div>
      <div className="kpi">
        <span>Lates</span>
        <b className={lates ? 'warn' : undefined}>{lates}</b>
      </div>
      <div className="kpi">
        <span>Absents</span>
        <b className={absents ? 'warn' : undefined}>{absents}</b>
      </div>
      <div className="kpi">
        <span>Presents</span>
        <b>{presents}</b>
      </div>
      <div className="kpi">
        <span>Leaves</span>
        <b>{leaves}</b>
      </div>
      <div className="kpi">
        <span>Field Days</span>
        <b>{fieldDays}</b>
        <div className="hint" style={{ marginTop: '3px' }}>
          {'Field Allowance: '}
          {currency} {fmt(fieldAllowanceTotal)}
          {fieldAllowancePerDay ? (
            <>
              {' ('}
              {currency} {fmt(fieldAllowancePerDay)}/day)
            </>
          ) : (
            ' — no per-day rate set'
          )}
        </div>
      </div>
    </>,
  );
}
export async function evAttGenerate() {
  const e = EMP_LIST.find((r) => String(r.id) === String(EMP_VIEW_ID));
  if (!e) return;
  EV_ATT_EMP = e;
  const fromEl = document.getElementById('ev-att-from'),
    toEl = document.getElementById('ev-att-to');
  const from = fromEl ? fromEl.value : today(),
    to = toEl ? toEl.value : today();
  const resEl = document.getElementById('ev-att-result');
  const kEl = document.getElementById('ev-att-kpis');
  if (!resEl) return;
  try {
    const rows = await api('/api/attendance/summary?from=' + from + '&to=' + to + '&q=' + encodeURIComponent(e.employeeId));
    EV_ATT_ROWS = rows.slice().sort((a, b) => a.date.localeCompare(b.date));
    window.__evAttFrom = from;
    window.__evAttTo = to;
    evAttRenderKpis(from, to);
    const { headers, rows: tblRows } = evAttBuildDetailed();
    show(
      document.getElementById('ev-att-preview'),
      tblRows.length ? (
        <table>
          <thead>
            <tr>
              {headers.map((h, i) => (
                <th key={i}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tblRows.map((r, i) => (
              <tr key={i}>
                {r.map((cel, i) => (
                  <td key={i}>{cel}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="empty">No attendance found for this range.</div>
      ),
    );
    evAttRenderPdfPreview();
  } catch (err) {
    if (kEl)
      show(
        kEl,
        <div className="empty">
          {'Failed to load: '}
          {err.message}
        </div>,
      );
    show(
      document.getElementById('ev-att-preview'),
      <div className="empty">
        {'Failed to load: '}
        {err.message}
      </div>,
    );
  }
}
export function evAttBuildDetailed() {
  const headers = ['Sr#', 'Date', 'Day', 'Time In', 'Time Out'];
  const rows = EV_ATT_ROWS.map((r, i) => {
    const label = rptDayTypeLabel(r);
    return [
      i + 1,
      rptFmtDate(r.date),
      rptFmtDay(r.date),
      label || rptTimeMode(r.checkIn, r.checkInMode, r.date),
      label ? r.leaveDocNo || '' : rptTimeMode(r.checkOut, r.checkOutMode, r.date),
    ];
  });
  return { headers, rows };
}
export function evAttBuildPdfDoc() {
  const { headers, rows } = evAttBuildDetailed();
  if (!rows.length) return null;
  const doc = new PdfDoc();
  doc.header(
    'ATTENDANCE REPORT',
    (EV_ATT_EMP ? EV_ATT_EMP.name + ' (' + EV_ATT_EMP.employeeId + ')' : '') +
      ' · ' +
      window.__evAttFrom +
      ' to ' +
      window.__evAttTo,
  );
  doc.table(headers, rows);
  return doc;
}
export function evAttExportPdf() {
  const doc = evAttBuildPdfDoc();
  if (!doc) return toast('No attendance found for this range.', 'info');
  doc.out('Attendance_' + (EV_ATT_EMP ? EV_ATT_EMP.employeeId : '') + '_' + window.__evAttFrom + '_to_' + window.__evAttTo);
}
export function evAttRenderPdfPreview() {
  const frame = document.getElementById('ev-att-pdf-frame');
  if (!frame) return;
  if (EV_ATT_PDF_URL) {
    URL.revokeObjectURL(EV_ATT_PDF_URL);
    EV_ATT_PDF_URL = null;
  }
  const doc = evAttBuildPdfDoc();
  const emptyEl = document.getElementById('ev-att-pdf-empty');
  if (!doc) {
    frame.style.display = 'none';
    if (emptyEl) emptyEl.style.display = 'block';
    return;
  }
  const blob = new Blob([doc.bytes()], { type: 'application/pdf' });
  EV_ATT_PDF_URL = URL.createObjectURL(blob);
  frame.src = EV_ATT_PDF_URL;
  frame.style.display = 'block';
  if (emptyEl) emptyEl.style.display = 'none';
}
export function evAttExportXlsx() {
  const { headers, rows } = evAttBuildDetailed();
  if (!rows.length) return toast('No attendance found for this range.', 'info');
  const grid = [headers].concat(rows.map((r) => r.map((c) => (c == null ? '' : String(c)))));
  dlXlsx(
    buildXlsxBlob(grid),
    'Attendance_' + (EV_ATT_EMP ? EV_ATT_EMP.employeeId : '') + '_' + window.__evAttFrom + '_to_' + window.__evAttTo + '.xlsx',
  );
}
export function evAttExportCsv() {
  const { headers, rows } = evAttBuildDetailed();
  if (!rows.length) return toast('No attendance found for this range.', 'info');
  const cell = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const lines = [headers.map(cell).join(',')].concat(rows.map((r) => r.map(cell).join(',')));
  dlBlob(
    '﻿' + lines.join('\r\n'),
    'text/csv;charset=utf-8',
    'Attendance_' + (EV_ATT_EMP ? EV_ATT_EMP.employeeId : '') + '_' + window.__evAttFrom + '_to_' + window.__evAttTo + '.csv',
  );
}

/* ---- Employee View: Leave tab (Casual/Medical/Annual balances + all other leave types availed) ---- */
// Casual/Medical: 12 days/year each, Permanent employees only. Annual: 1
// day/year, Permanent employees only, and only once they've completed a
// full year of service (join date). Every other leave type in LV_TYPES
// (Field Break, Compensatory Leave, Maternity Leave, Leave Without Pay,
// Field Shift) has no fixed quota — those are entirely
// HR/HOD approval-based, so only an "Availed" count is shown for them.
export function evLeaveDays(r) {
  const d1 = new Date(r.fromDate),
    d2 = new Date(r.toDate);
  return Math.max(1, Math.round((d2 - d1) / 86400000) + 1);
}
export function evBuildLeaveBalanceTable(mine, p, fb) {
  const isPermanent = p.employmentType === 'Permanent';
  const joinDate = p.joinDate ? new Date(p.joinDate) : null;
  const oneYearDone = !!(joinDate && Date.now() - joinDate.getTime() >= 365 * 86400000);
  const annualEntitled = isPermanent && oneYearDone ? 1 : 0;
  const thisYear = new Date().getFullYear();
  const approved = mine.filter((r) => r.status === 'Approved' && new Date(r.fromDate).getFullYear() === thisYear);
  const availedByType = {};
  approved.forEach((r) => {
    availedByType[r.leaveType] = (availedByType[r.leaveType] || 0) + evLeaveDays(r);
  });
  return LV_TYPES.map((t) => {
    let entitled = null;
    if (t === 'Casual Leave') entitled = isPermanent ? 12 : 0;
    else if (t === 'Medical Leave') entitled = isPermanent ? 12 : 0;
    else if (t === 'Annual Leave') entitled = annualEntitled;
    // Field Break: earned from Sundays / holidays worked on JLR field jobs, per
    // July–June financial year, straight from the server (same day
    // classification as the Attendance Report) — never a fixed quota.
    if (t === 'Field Break' && fb)
      return { type: 'Field Break (FY ' + fb.fy + ')', entitled: fb.earned, availed: fb.availed, remaining: fb.remaining };
    const availed = availedByType[t] || 0;
    const remaining = entitled != null ? Math.max(0, entitled - availed) : null;
    return { type: t, entitled, availed, remaining };
  });
}
export async function evLeaveInit(e) {
  const kEl = document.getElementById('ev-leave-kpis'),
    tEl = document.getElementById('ev-leave-table'),
    hEl = document.getElementById('ev-leave-history');
  try {
    const all = await api('/api/leave');
    const mine = all.filter((r) => String(r.employeeId) === String(e.id));
    const fb = await api('/api/attendance/field-breaks/' + e.id).catch(() => null);
    const rows = evBuildLeaveBalanceTable(mine, e.profile || {}, fb);
    const quotaRows = rows.filter((r) => r.entitled !== null);
    const totalEntitled = quotaRows.reduce((s, r) => s + r.entitled, 0);
    const totalRemaining = quotaRows.reduce((s, r) => s + r.remaining, 0);
    const totalAvailedAll = rows.reduce((s, r) => s + r.availed, 0);
    if (kEl)
      show(
        kEl,
        <>
          <div className="kpi">
            <span>Total Entitled ({new Date().getFullYear()})</span>
            <b>{totalEntitled}</b>
          </div>
          <div className="kpi">
            <span>Total Availed</span>
            <b>{totalAvailedAll}</b>
          </div>
          <div className="kpi">
            <span>Total Remaining</span>
            <b>{totalRemaining}</b>
          </div>
        </>,
      );
    if (tEl)
      show(
        tEl,
        <table>
          <thead>
            <tr>
              <th>Leave Type</th>
              <th>Entitled ({new Date().getFullYear()})</th>
              <th>Availed</th>
              <th>Remaining</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{r.type}</td>
                <td>{r.entitled == null ? <span className="hint">Approval-based</span> : r.entitled}</td>
                <td>{r.availed}</td>
                <td>{r.remaining == null ? '—' : r.remaining}</td>
              </tr>
            ))}
          </tbody>
        </table>,
      );
    const fbEl = document.getElementById('ev-fb-days');
    if (fbEl)
      show(
        fbEl,
        fb ? (
          <>
            <div style={{ fontWeight: '700', marginBottom: '8px' }}>
              {'Field Breaks earned — '}
              {fb.fy}{' '}
              <span className="hint" style={{ fontWeight: '400' }}>
                (1 for each Sunday / holiday worked on a field job · resets every July 1)
              </span>
            </div>
            {fb.overdrawn ? (
              <div className="hint" style={{ color: '#b42318', marginBottom: '8px' }}>
                {fb.overdrawn}
                {
                  ' day(s) of Field Break were approved that are no longer backed by a field day (the job record was corrected later) — please review.'
                }
              </div>
            ) : null}
            {fb.earnedDays.length ? (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Day</th>
                    <th>Field job</th>
                  </tr>
                </thead>
                <tbody>
                  {fb.earnedDays.map((d, i) => (
                    <tr key={i}>
                      <td>{d.date}</td>
                      <td>{d.reason}</td>
                      <td>{d.job || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="empty">No Field Breaks earned yet this year.</div>
            )}
          </>
        ) : null,
      );
    // Every leave application this employee has filed — which days, what
    // type, and where it stands — not just the aggregated counts above.
    const hist = mine.slice().sort((a, b) => new Date(b.fromDate) - new Date(a.fromDate));
    if (hEl)
      show(
        hEl,
        hist.length ? (
          <table>
            <thead>
              <tr>
                <th>Doc No.</th>
                <th>Type</th>
                <th>From</th>
                <th>To</th>
                <th>Days</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {hist.map((r, i) => (
                <tr key={i}>
                  <td>
                    <b>{r.docNo}</b>
                  </td>
                  <td>{r.leaveType}</td>
                  <td>{String(r.fromDate).slice(0, 10)}</td>
                  <td>{String(r.toDate).slice(0, 10)}</td>
                  <td>{evLeaveDays(r)}</td>
                  <td>{lvStatusPill(r.status, r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="empty">No leave applications on file.</div>
        ),
      );
  } catch (err) {
    if (kEl) show(kEl, null);
    if (tEl)
      show(
        tEl,
        <div className="empty">
          {'Failed to load: '}
          {err.message}
        </div>,
      );
    if (hEl) show(hEl, null);
  }
}
export async function empViewDelete() {
  const e = EMP_LIST.find((r) => String(r.id) === String(EMP_VIEW_ID));
  if (!e) return;
  if (!confirm('Delete employee "' + e.name + '"? This removes their login and all records. This cannot be undone.')) return;
  try {
    await api('/api/shared/employees/' + e.id, { method: 'DELETE' });
    toast('Employee deleted.', 'ok');
    go('hr_employees');
  } catch (err) {
    toast(err.message, 'err');
  }
}
