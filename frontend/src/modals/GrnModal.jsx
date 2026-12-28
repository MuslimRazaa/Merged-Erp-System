import { set_editId } from '../modules/core/auth.js';
import { closeModal } from '../modules/core/storage.jsx';
import { render } from '../modules/core/router.jsx';

export default function GrnModal() {
  return (
    <div className="modal" id="grnmodal">
      <div className="box" style={{ maxWidth: '1020px', width: '96vw', maxHeight: '92vh' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
          <h3 style={{ margin: '0' }}>Edit — Goods Receipt</h3>
          <button
            className="btn ghost small"
            onClick={() => {
              set_editId(null);
              closeModal('grnmodal');
              render();
            }}
          >
            ✕ Close
          </button>
        </div>
        <div id="grnmodal-body" />
      </div>
    </div>
  );
}
