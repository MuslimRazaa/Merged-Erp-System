import { set_editId } from '../modules/core/auth.js';
import { closeModal } from '../modules/core/storage.jsx';
import { render } from '../modules/core/router.jsx';

export default function SmeditModal() {
  return (
    <div className="modal" id="smeditmodal">
      <div className="box" style={{ maxWidth: 'none', width: '95vw', maxHeight: '95vh' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
          <h3 style={{ margin: '0' }}>Edit — Stock Transaction</h3>
          <button
            className="btn ghost small"
            onClick={() => {
              set_editId(null);
              closeModal('smeditmodal');
              render();
            }}
          >
            ✕ Close
          </button>
        </div>
        <div id="smeditmodal-body" />
      </div>
    </div>
  );
}
