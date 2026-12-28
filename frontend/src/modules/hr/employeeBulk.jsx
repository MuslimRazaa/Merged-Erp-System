import { show } from '../../ui/show.jsx';
import { str } from '../../ui/dom.js';
import { append } from '../../ui/show.jsx';
import { closeModal, esc, openModal, toast } from '../core/storage.jsx';
import { api } from '../core/auth.js';
import { pullSharedMaster } from '../core/masterData.jsx';
import { showErrEl } from './payroll.jsx';
import { EMP_LIST } from './businessCard.jsx';
import { empRefresh } from './employeeList.jsx';

/* ---------- Bulk Shift Time (Employees screen) ----------
   HR picks one or more departments and a shift; every employee of those departments gets that
   Shift Start / Shift End in one request (PUT /api/attendance/shift-bulk). The preview lists exactly
   the employees that are sent - nothing outside it changes. */
export function empShiftDeptKey(d) {
  return String(d || '')
    .trim()
    .toLowerCase();
}
export function empShiftDepts() {
  const m = new Map();
  (EMP_LIST || []).forEach((e) => {
    const k = empShiftDeptKey(e.department);
    if (!k) return;
    const g = m.get(k) || { key: k, label: String(e.department).trim(), n: 0 };
    g.n++;
    m.set(k, g);
  });
  return [...m.values()].sort((a, b) => a.label.localeCompare(b.label));
}
export async function empOpenShiftBulk() {
  if (!EMP_LIST || !EMP_LIST.length) await empRefresh();
  const depts = empShiftDepts();
  show(
    document.getElementById('empshift-depts'),
    depts.length ? (
      depts.map((d, i) => (
        <label key={i} className="eshift-dept">
          <input
            type="checkbox"
            value={str(d.key)}
            onChange={(event) => {
              event.currentTarget.parentNode.classList.toggle('on', event.currentTarget.checked);
              empShiftPreview();
            }}
          />
          <span>{d.label}</span>
          <small>{d.n}</small>
        </label>
      ))
    ) : (
      <div className="empty">No departments found on the employees.</div>
    ),
  );
  document.getElementById('empshift-start').value = '09:00';
  document.getElementById('empshift-end').value = '';
  document.getElementById('empshift-inactive').checked = false;
  empShiftPreview();
  openModal('empshiftmodal');
}
export function empShiftTargets() {
  const keys = new Set([...document.querySelectorAll('#empshift-depts input:checked')].map((i) => i.value));
  const inactive = document.getElementById('empshift-inactive').checked;
  return (EMP_LIST || [])
    .filter((e) => keys.has(empShiftDeptKey(e.department)) && (inactive || e.status !== 'Inactive'))
    .sort(
      (a, b) =>
        String(a.department || '').localeCompare(String(b.department || '')) ||
        String(a.name || '').localeCompare(String(b.name || '')),
    );
}
export function empShiftPreview() {
  const rows = empShiftTargets();
  const s = document.getElementById('empshift-start').value,
    en = document.getElementById('empshift-end').value;
  const err = document.getElementById('empshift-err');
  err.style.display = 'none';
  const go = document.getElementById('empshift-go');
  go.disabled = !rows.length || !s;
  go.textContent = rows.length ? 'Apply to ' + rows.length + ' employee' + (rows.length === 1 ? '' : 's') : 'Apply';
  const box = document.getElementById('empshift-preview');
  if (!rows.length) {
    show(box, <div className="hint">Select a department to see the employees it will change.</div>);
    return;
  }
  const cur = (e) => (e.shiftStart || '09:00') + ' – ' + (e.shiftEnd || '—');
  const nxt = (e) => (s || '—') + ' – ' + (en || e.shiftEnd || '—');
  const same = rows.filter((e) => cur(e) === nxt(e)).length;
  show(
    box,
    <>
      <div style={{ fontSize: '12.5px', marginBottom: '6px' }}>
        <b>{rows.length}</b>
        {' employee'}
        {rows.length === 1 ? null : 's'}
        {' will be set to '}
        <b>
          {s || '—'}
          {' – '}
          {en || '(current end)'}
        </b>
        {same ? (
          <>
            {' '}
            <span className="hint">
              ({same}
              {' already on this time)'}
            </span>
          </>
        ) : null}
      </div>
      <div className="tblwrap eshift-list">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Name</th>
              <th>Department</th>
              <th>Status</th>
              <th>Current shift</th>
              <th>New shift</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e, i) => (
              <tr key={i} className={cur(e) === nxt(e) ? 'same' : ''}>
                <td>{e.employeeId}</td>
                <td>{e.name || ''}</td>
                <td>{e.department || ''}</td>
                <td>{e.status || ''}</td>
                <td>{cur(e)}</td>
                <td className="new">{nxt(e)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>,
  );
}
export async function empShiftRun() {
  const rows = empShiftTargets();
  const s = document.getElementById('empshift-start').value,
    en = document.getElementById('empshift-end').value;
  const err = document.getElementById('empshift-err');
  if (!rows.length || !s) return;
  if (en && en === s) {
    err.textContent = 'Shift End cannot be the same as Shift Start.';
    err.style.display = 'block';
    return;
  }
  const depts = [...new Set(rows.map((e) => String(e.department || '').trim()))];
  if (
    !confirm(
      'Set shift ' +
        s +
        (en ? ' – ' + en : ' (end time unchanged)') +
        ' for ' +
        rows.length +
        ' employee' +
        (rows.length === 1 ? '' : 's') +
        '?\n\nDepartments: ' +
        depts.join(', '),
    )
  )
    return;
  const go = document.getElementById('empshift-go');
  go.disabled = true;
  go.textContent = 'Saving…';
  try {
    const r = await api('/api/attendance/shift-bulk', {
      method: 'PUT',
      body: JSON.stringify({ employeeIds: rows.map((e) => e.id), shiftStart: s, shiftEnd: en, departments: depts }),
    });
    closeModal('empshiftmodal');
    toast('Shift updated for ' + r.updated + ' employee' + (r.updated === 1 ? '' : 's') + '.', 'ok');
    await empRefresh();
    pullSharedMaster();
  } catch (e) {
    err.textContent = e.message;
    err.style.display = 'block';
    empShiftPreview();
  }
}
/* ---------- Import Employees from CSV ---------- */
// header text (lowercased, non-alnum stripped) -> our field key. Covers the
// exact header row this company's HR CSV export uses, plus a few natural
// variants, so re-exports with minor wording changes still auto-map.
export const EMP_IMPORT_HEADER_MAP = {
  srno: null,
  sr: null,
  empcode: 'employeeId',
  employeecode: 'employeeId',
  empid: 'employeeId',
  employeeid: 'employeeId',
  employeename: 'name',
  name: 'name',
  fathername: 'fatherHusbandName',
  fatherhusbandname: 'fatherHusbandName',
  mothername: 'motherName',
  contactnumber: 'phoneNumber',
  phonenumber: 'phoneNumber',
  mobilenumber: 'phoneNumber',
  contactno: 'phoneNumber',
  cnicno: 'nicNumber',
  cnic: 'nicNumber',
  nicnumber: 'nicNumber',
  bankname: 'bankName',
  empacno: 'accountNo',
  empaccountno: 'accountNo',
  accountno: 'accountNo',
  acno: 'accountNo',
  ibanno: 'iban',
  iban: 'iban',
  accounttitle: 'accountTitle',
  dateofbirth: 'dateOfBirth',
  dob: 'dateOfBirth',
  emailaddress: 'email',
  email: 'email',
  nationality: 'nationality',
  designation: 'designation',
  joiningdate: 'joinDate',
  joindate: 'joinDate',
  enddate: 'jobEndDate',
  address: 'homeAddress',
  grosssalary: 'grossSalary',
  salary: 'grossSalary',
  grosssalarypkr: 'grossSalary',
  shiftstart: 'shiftStart',
  shiftstarttime: 'shiftStart',
  starttime: 'shiftStart',
  shiftend: 'shiftEnd',
  shiftendtime: 'shiftEnd',
  endtime: 'shiftEnd',
  status: 'status',
  gender: 'gender',
  fieldallowance: 'fieldAllowance',
  typeofemployee: 'employmentType',
  employeetype: 'employmentType',
  employmenttype: 'employmentType',
  department: 'department',
  officelocation: 'location',
  location: 'location',
};
export let EMP_IMPORT_ROWS = [];
export function empOpenImport() {
  EMP_IMPORT_ROWS = [];
  document.getElementById('empimport-file').value = '';
  show(document.getElementById('empimport-preview'), null);
  const err = document.getElementById('empimport-err');
  err.style.display = 'none';
  err.textContent = '';
  document.getElementById('empimport-go').disabled = true;
  openModal('empimportmodal');
}
// Minimal CSV line splitter — handles quoted fields containing commas ("a, b").
export function empCsvParseLine(line, delim) {
  delim = delim || ',';
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += c;
    } else {
      if (c === '"') q = true;
      else if (c === delim) {
        out.push(cur);
        cur = '';
      } else cur += c;
    }
  }
  out.push(cur);
  return out;
}
// Excel's "Save As CSV" gives a true comma-delimited file, but copy-pasting
// cells straight from Excel into Notepad (and saving THAT as .csv) keeps
// Excel's clipboard delimiter — a TAB — instead; the header row then never
// splits into columns at all with a comma-only parser, and NOTHING maps.
// Picking whichever delimiter actually shows up more in the header line
// makes the import work either way without the person needing to know why.
export function empCsvDetectDelim(headerLine) {
  const tabs = (headerLine.match(/\t/g) || []).length;
  const commas = (headerLine.match(/,/g) || []).length;
  return tabs > commas ? '\t' : ',';
}
export function empImportFileChosen(ev) {
  const file = ev.target.files && ev.target.files[0];
  const err = document.getElementById('empimport-err');
  err.style.display = 'none';
  document.getElementById('empimport-go').disabled = true;
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const text = String(reader.result || '').replace(/^﻿/, '');
      const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim() !== '');
      if (lines.length < 2) throw new Error('CSV has no data rows.');
      const delim = empCsvDetectDelim(lines[0]);
      const headers = empCsvParseLine(lines[0], delim).map((h) => h.trim());
      const keys = headers.map((h) => EMP_IMPORT_HEADER_MAP[h.toLowerCase().replace(/[^a-z0-9]/g, '')]);
      if (!keys.includes('employeeId')) throw new Error('Could not find an "Emp Code" column in the CSV header.');
      if (!keys.includes('name')) throw new Error('Could not find an "Employee Name" column in the CSV header.');
      const rows = [];
      for (let i = 1; i < lines.length; i++) {
        const cells = empCsvParseLine(lines[i], delim);
        const row = {};
        keys.forEach((k, idx) => {
          if (k) row[k] = (cells[idx] !== undefined ? cells[idx] : '').trim();
        });
        if (row.employeeId || row.name) rows.push(row);
      }
      EMP_IMPORT_ROWS = rows;
      show(
        document.getElementById('empimport-preview'),
        <>
          <div className="hint">
            {rows.length}
            {' row(s) found. Columns mapped: '}
            {headers.filter((h, idx) => keys[idx]).join(', ')}
          </div>
          <div className="tblwrap" style={{ maxHeight: '260px', overflow: 'auto', marginTop: '8px' }}>
            <table>
              <thead>
                <tr>
                  <th>Emp Code</th>
                  <th>Name</th>
                  <th>Gender</th>
                  <th>Dept</th>
                  <th>Location</th>
                  <th>Type</th>
                  <th className="num">Field Allow.</th>
                  <th>Bank</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 50).map((r, i) => (
                  <tr key={i}>
                    <td>{r.employeeId || ''}</td>
                    <td>{r.name || ''}</td>
                    <td>{r.gender || ''}</td>
                    <td>{r.department || ''}</td>
                    <td>{r.location || ''}</td>
                    <td>{r.employmentType || ''}</td>
                    <td className="num">{r.fieldAllowance || ''}</td>
                    <td>{r.bankName || ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 50 ? (
            <div className="hint">
              {'…and '}
              {rows.length - 50}
              {' more.'}
            </div>
          ) : null}
        </>,
      );
      document.getElementById('empimport-go').disabled = rows.length === 0;
    } catch (e) {
      EMP_IMPORT_ROWS = [];
      show(document.getElementById('empimport-preview'), null);
      showErrEl(err, e.message);
    }
  };
  reader.onerror = () => showErrEl(err, 'Could not read the file.');
  reader.readAsText(file);
}
export async function empImportRun() {
  const err = document.getElementById('empimport-err');
  err.style.display = 'none';
  if (!EMP_IMPORT_ROWS.length) return;
  const btn = document.getElementById('empimport-go');
  btn.disabled = true;
  btn.textContent = 'Importing…';
  try {
    const res = await api('/api/shared/employees/import', { method: 'POST', body: JSON.stringify({ rows: EMP_IMPORT_ROWS }) });
    let msg = res.created + ' created, ' + res.updated + ' updated.';
    if (res.errors && res.errors.length) {
      msg += ' ' + res.errors.length + ' row(s) skipped.';
      append(
        document.getElementById('empimport-preview'),
        <div className="lerr" style={{ display: 'block', marginTop: '10px' }}>
          Skipped rows:
          <br />
          {res.errors.slice(0, 30).map((e, i) => (
            <div key={i}>{'Row ' + e.row + ' (' + str(e.employeeId || '') + '): ' + str(e.message)}</div>
          ))}
        </div>,
      );
    }
    if (res.nameWarnings && res.nameWarnings.length) {
      msg += ' ' + res.nameWarnings.length + ' name mismatch warning(s) — review below.';
      append(
        document.getElementById('empimport-preview'),
        <div
          className="lerr"
          style={{
            display: 'block',
            marginTop: '10px',
            color: 'var(--warn,#B54708)',
            background: '#FFFAEB',
            borderColor: '#FEDF89',
          }}
        >
          Emp Code matched but the name looks different — please double-check:
          <br />
          {res.nameWarnings.slice(0, 30).map((e, i) => (
            <div key={i}>{'Row ' + e.row + ': ' + str(e.message)}</div>
          ))}
        </div>,
      );
    }
    if ((res.errors && res.errors.length) || (res.nameWarnings && res.nameWarnings.length)) {
      toast(msg, 'info');
    } else {
      toast(msg, 'ok');
      closeModal('empimportmodal');
    }
    await empRefresh();
  } catch (e) {
    showErrEl(err, e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Import';
  }
}
