import { empImportFileChosen, empImportRun } from '../modules/hr/employeeBulk.jsx';
import { closeModal } from '../modules/core/storage.jsx';
import { startDisabled } from '../ui/startDisabled.js';

export default function EmpimportModal() {
  return (
    <div className="modal" id="empimportmodal">
      <div className="box" style={{ maxWidth: '640px' }}>
        <h3>Import Employees from CSV</h3>
        <div className="hint" style={{ marginBottom: '10px' }}>
          Expected columns (any order, header names matched automatically): Emp Code, Employee Name, Father Name, Mother Name,
          Contact Number, CNIC No., Bank Name, Emp A/C No., IBAN No., Account Title, Date Of Birth, Email Address, Nationality,
          Designation, Joining Date, End Date, Address, Gross Salary, Shift Start, Shift End, Status. Shift Start/Shift End:
          24-hour HH:MM (e.g. 09:00, 17:30) — 12-hour "9:00 AM"/"5:30 PM" also works. An existing employee is matched by Emp Code
          (e.g. "9" and "09" are treated as the same code) and updated — its Employee Name is left as-is (Attendance/Payroll/JLR
          all depend on it staying exactly what it is; rename someone from the Employees form instead); a new Emp Code creates a
          brand-new employee — no login access is granted by import, that stays a separate step. CNIC and Contact Number are
          reformatted automatically either way.
        </div>
        <div className="field">
          <input type="file" id="empimport-file" accept=".csv,text/csv" onChange={(event) => empImportFileChosen(event)} />
        </div>
        <div id="empimport-preview" style={{ marginTop: '12px' }} />
        <div className="lerr" id="empimport-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('empimportmodal')}>
            Cancel
          </button>{' '}
          <button className="btn" id="empimport-go" onClick={() => empImportRun()} ref={startDisabled}>
            Import
          </button>
        </div>
      </div>
    </div>
  );
}
