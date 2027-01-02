import { atsApply, atsFile, atsPreview } from '../modules/hr/attendanceReport.jsx';
import { closeModal } from '../modules/core/storage.jsx';
import { startDisabled } from '../ui/startDisabled.js';

export default function AttsheetModal() {
  return (
    <div className="modal" id="attsheetmodal">
      <div className="box" style={{ maxWidth: '820px' }}>
        <h3>Apply Attendance Sheet</h3>
        <div className="hint" style={{ marginBottom: '12px' }}>
          Choose the monthly sheet saved as CSV: either ID, Name and one column per day, the office schedule (dated columns like
          “26th Nov 2026”, “CIS ID#” in the staff name, the leave type in the row under it), or a leave list (EMP ID, NAME, DATE,
          LEAVE TYPE — one row per day). AL, CL, ML, FB, LWP, WFH and L (half day) are applied only to days the ERP has as Absent
          (or as Work From Home only because the attendance machine was out of order). Saturdays are left as they are. Nothing is
          saved until you press Apply.
        </div>
        <div className="fgrid">
          <div className="field">
            <label>Sheet (CSV)</label>
            <input type="file" id="attsheet-file" accept=".csv,text/csv" onChange={(event) => atsFile(event)} />
          </div>
          <div className="field">
            <label>First day in the sheet</label>
            <input type="date" id="attsheet-from" onChange={() => atsPreview()} />
          </div>
        </div>
        <div id="attsheet-body" style={{ marginTop: '12px', maxHeight: '55vh', overflow: 'auto' }} />
        <div className="lerr" id="attsheet-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('attsheetmodal')}>
            Close
          </button>{' '}
          <button className="btn" id="attsheet-go" onClick={() => atsApply()} ref={startDisabled}>
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
