import { closeModal } from '../modules/core/storage.jsx';

export default function BdayModal() {
  return (
    <div className="modal" id="bdaymodal">
      <div className="box" style={{ maxWidth: '420px' }}>
        <h3>🎂 Upcoming Birthdays</h3>
        <div id="bdaymodal-body" />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={() => closeModal('bdaymodal')}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
