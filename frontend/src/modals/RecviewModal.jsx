import { closeModal } from '../modules/core/storage.jsx';

export default function RecviewModal() {
  return (
    <div className="modal" id="recviewmodal">
      <div className="box" style={{ maxWidth: '560px' }}>
        <h3 id="recview-title">View record</h3>
        <div id="recview-body" />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('recviewmodal')}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
