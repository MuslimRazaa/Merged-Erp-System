import { closeModal } from '../modules/core/storage.jsx';

export default function SmviewModal() {
  return (
    <div className="modal" id="smviewmodal">
      <div className="box" style={{ maxWidth: 'none', width: '95vw', maxHeight: '95vh' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <h3 style={{ margin: '0' }} id="smviewmodal-title">
            Stock Transaction
          </h3>
          <button className="btn ghost small" onClick={() => closeModal('smviewmodal')}>
            ✕ Close
          </button>
        </div>
        <div id="smviewmodal-body" />
      </div>
    </div>
  );
}
