import { closeModal } from '../modules/core/storage.jsx';
import { apprLockBack } from '../modules/inspection/equipmentPicker.jsx';

export default function ApprlockModal() {
  return (
    <div className="modal" id="apprlockmodal">
      <div className="box" style={{ maxWidth: '460px' }}>
        <h3 id="apprlock-title">Closed to editing</h3>
        <div id="apprlock-body" />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('apprlockmodal')}>
            Close
          </button>{' '}
          <button className="btn" id="apprlock-back" onClick={() => apprLockBack()}>
            Set back to In Process
          </button>
        </div>
      </div>
    </div>
  );
}
