import { set_editId } from '../modules/core/auth.js';
import { closeModal } from '../modules/core/storage.jsx';
import { render } from '../modules/core/router.jsx';

export default function AsseteditModal() {
  return (
    <div className="modal" id="asseteditmodal">
      <div className="box" style={{ maxWidth: 'none', width: '70vw', maxHeight: '70vh' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
          <h3 style={{ margin: '0' }}>Edit — Asset</h3>
          <button
            className="btn ghost small"
            onClick={() => {
              set_editId(null);
              closeModal('asseteditmodal');
              render();
            }}
          >
            ✕ Close
          </button>
        </div>
        <div id="asseteditmodal-body" />
      </div>
    </div>
  );
}
