import { closeModal } from '../modules/core/storage.jsx';
import { lvConfirmDecide } from '../modules/hr/leaveRecords.jsx';

export default function LvdecideModal() {
  return (
    <div className="modal" id="lvdecidemodal">
      <div className="box" style={{ maxWidth: '480px' }}>
        <h3>Decide Leave Request</h3>
        <div
          id="lvdecide-summary"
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
          <label>Decision</label>
          <select id="lvdecide-status">
            <option value="">— choose —</option>
          </select>
        </div>
        <div className="field" style={{ marginTop: '9px' }}>
          <label>Remarks / Comments (optional — HR will see this)</label>
          <textarea
            id="lvdecide-remarks"
            rows={3}
            style={{ width: '100%', border: '1px solid var(--line)', borderRadius: '8px', padding: '8px 10px', font: 'inherit' }}
          />
        </div>
        <div className="lerr" id="lvdecide-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('lvdecidemodal')}>
            Cancel
          </button>
          <button className="btn" onClick={() => lvConfirmDecide()}>
            Confirm decision
          </button>
        </div>
      </div>
    </div>
  );
}
