import { closeModal } from '../modules/core/storage.jsx';

export default function GlformModal() {
  return (
    <div className="modal" id="glformmodal">
      <div className="box" style={{ maxWidth: '480px' }}>
        <h3 id="glform-title">Form</h3>
        <div id="glform-body" />
        <div className="lerr" id="glform-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('glformmodal')}>
            Cancel
          </button>
          <button className="btn" id="glform-save-btn">
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
