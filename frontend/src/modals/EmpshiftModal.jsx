import { empShiftPreview, empShiftRun } from '../modules/hr/employeeBulk.jsx';
import { closeModal } from '../modules/core/storage.jsx';
import { startDisabled } from '../ui/startDisabled.js';

export default function EmpshiftModal() {
  return (
    <div className="modal" id="empshiftmodal">
      <div className="box" style={{ maxWidth: '720px' }}>
        <h3>Bulk Shift Time</h3>
        <div className="hint" style={{ marginBottom: '12px' }}>
          Pick one or more departments and the shift time — every employee of those departments gets this Shift Start / Shift End.
          Each employee keeps their own grace minutes.
        </div>
        <div className="eshift-cap">Departments</div>
        <div className="eshift-depts" id="empshift-depts" />
        <div className="fgrid" style={{ marginTop: '14px' }}>
          <div className="field">
            <label>Shift Start</label>
            <input type="time" id="empshift-start" defaultValue="09:00" onInput={() => empShiftPreview()} />
          </div>
          <div className="field">
            <label>Shift End</label>
            <input type="time" id="empshift-end" onInput={() => empShiftPreview()} />
          </div>
        </div>
        <div className="hint" style={{ marginTop: '6px' }}>
          Leave Shift End empty to keep each employee's current end time.
        </div>
        <label className="eshift-inact">
          <input type="checkbox" id="empshift-inactive" onChange={() => empShiftPreview()} /> Include Inactive employees
        </label>
        <div id="empshift-preview" style={{ marginTop: '12px' }} />
        <div className="lerr" id="empshift-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('empshiftmodal')}>
            Cancel
          </button>{' '}
          <button className="btn" id="empshift-go" onClick={() => empShiftRun()} ref={startDisabled}>
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}
