import { closeModal } from '../modules/core/storage.jsx';
import { lvConfirmOverride } from '../modules/hr/leaveRecords.jsx';

export default function LvoverrideModal() {
  return (
    <div className="modal" id="lvoverridemodal">
      <div className="box" style={{ maxWidth: '480px' }}>
        <h3>Edit Leave Decision</h3>
        <div className="hint" style={{ marginBottom: '10px' }}>
          For correcting a request that's already been decided (or its remarks) — HR/Admin only.
        </div>
        <div
          id="lvoverride-summary"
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
          <label>Status</label>
          <select id="lvoverride-status" />
        </div>
        <div className="field" style={{ marginTop: '9px' }}>
          <label>Remarks / Message</label>
          <textarea
            id="lvoverride-remarks"
            rows={3}
            style={{ width: '100%', border: '1px solid var(--line)', borderRadius: '8px', padding: '8px 10px', font: 'inherit' }}
          />
        </div>
        <div className="lerr" id="lvoverride-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('lvoverridemodal')}>
            Cancel
          </button>
          <button className="btn" onClick={() => lvConfirmOverride()}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
