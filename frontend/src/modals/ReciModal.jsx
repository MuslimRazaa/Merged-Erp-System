import { closeModal } from '../modules/core/storage.jsx';
import { recEditSave } from '../modules/core/recordModals.jsx';

export default function ReciModal() {
  return (
    <div className="modal" id="recimodal">
      <div className="box" style={{ maxWidth: '640px' }}>
        <h3 id="recedit-title">Edit record</h3>
        <div id="recedit-body" />
        <div className="lerr" id="recedit-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('recimodal')}>
            Cancel
          </button>
          <button className="btn" onClick={() => recEditSave()}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
