import { closeModal } from '../modules/core/storage.jsx';
import { dcrSave } from '../modules/compliance/documentChange.jsx';

export default function DcrModal() {
  return (
    <div className="modal" id="dcrmodal">
      <div className="box" style={{ maxWidth: '980px', width: '96vw', maxHeight: '92vh' }}>
        <h3 id="dcrmodal-title" style={{ textAlign: 'center' }}>
          Document Change Request Form
        </h3>
        <div id="dcrmodal-body" />
        <div className="lerr" id="dcrmodal-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('dcrmodal')}>
            Cancel
          </button>
          <button className="btn" onClick={() => dcrSave()}>
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
