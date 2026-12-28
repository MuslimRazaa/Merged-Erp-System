import { closeModal } from '../modules/core/storage.jsx';
import { otConfirmSubmit } from '../modules/hr/overtime.jsx';

export default function OtconfirmModal() {
  return (
    <div className="modal" id="otconfirmmodal">
      <div className="box" style={{ maxWidth: '440px' }}>
        <h3>Confirm Entry</h3>
        <div id="otconfirm-body" />
        <label
          style={{
            display: 'flex',
            gap: '8px',
            alignItems: 'flex-start',
            marginTop: '14px',
            fontSize: '12.5px',
            cursor: 'pointer',
            lineHeight: '1.5',
          }}
        >
          <input type="checkbox" id="otconfirm-check" style={{ marginTop: '3px' }} />{' '}
          <span>I confirm this is accurate — this is really the time I was working, read from my own device's clock.</span>
        </label>
        <div className="lerr" id="otconfirm-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('otconfirmmodal')}>
            Cancel
          </button>{' '}
          <button className="btn" id="otconfirm-submit-btn" onClick={() => otConfirmSubmit()}>
            Confirm & Log
          </button>
        </div>
      </div>
    </div>
  );
}
