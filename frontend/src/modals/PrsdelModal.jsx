import { prsConfirmDelete, prsDelTypeChecked } from '../modules/hr/payrollSlips.jsx';
import { closeModal } from '../modules/core/storage.jsx';
import { startDisabled } from '../ui/startDisabled.js';

export default function PrsdelModal() {
  return (
    <div className="modal" id="prsdelmodal">
      <div className="box" style={{ maxWidth: '480px' }}>
        <h3>Delete saved payroll?</h3>
        <div className="hint" style={{ marginBottom: '10px', color: '#b42318' }}>
          This permanently deletes the saved payroll and UN-LOCKS this month — payroll can then be generated and saved again for
          it. This cannot be undone.
        </div>
        <div
          id="prsdel-summary"
          style={{
            fontSize: '12.5px',
            background: 'var(--soft)',
            border: '1px solid var(--line)',
            borderRadius: '8px',
            padding: '10px 12px',
            marginBottom: '12px',
          }}
        />
        <div className="field">
          <label>Type the month shown above to confirm</label>
          <input id="prsdel-type" type="text" onInput={() => prsDelTypeChecked()} />
        </div>
        <div className="lerr" id="prsdel-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('prsdelmodal')}>
            Cancel
          </button>
          <button
            className="btn"
            id="prsdel-go"
            onClick={() => prsConfirmDelete()}
            style={{ background: '#b42318' }}
            ref={startDisabled}
          >
            Delete permanently
          </button>
        </div>
      </div>
    </div>
  );
}
