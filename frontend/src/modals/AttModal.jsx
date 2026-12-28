import { closeModal } from '../modules/core/storage.jsx';

export default function AttModal() {
  return (
    <div className="modal" id="attmodal">
      <div className="box" style={{ maxWidth: '640px' }}>
        <h3 id="attmodal-title">Punches</h3>
        <div id="attmodal-body" />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('attmodal')}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
