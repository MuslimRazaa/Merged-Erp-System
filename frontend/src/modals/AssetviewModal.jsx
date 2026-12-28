import { closeModal } from '../modules/core/storage.jsx';

export default function AssetviewModal() {
  return (
    <div className="modal" id="assetviewmodal">
      <div className="box" style={{ maxWidth: 'none', width: '70vw', maxHeight: '70vh' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <h3 style={{ margin: '0' }} id="assetviewmodal-title">
            Asset
          </h3>
          <button className="btn ghost small" onClick={() => closeModal('assetviewmodal')}>
            ✕ Close
          </button>
        </div>
        <div id="assetviewmodal-body" />
      </div>
    </div>
  );
}
