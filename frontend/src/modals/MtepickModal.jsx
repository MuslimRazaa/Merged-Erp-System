import { mtePickAdd, mtePickSearch } from '../modules/inspection/equipmentPicker.jsx';
import { closeModal } from '../modules/core/storage.jsx';
import { startDisabled } from '../ui/startDisabled.js';

export default function MtepickModal() {
  return (
    <div className="modal" id="mtepickmodal">
      <div className="box" style={{ maxWidth: '1020px', width: '96vw' }}>
        <h3>Choose equipment from the M&TE register</h3>
        <p>
          Tick the instruments this report was inspected with. Everything the register knows about each one comes across, the
          calibration date included.
        </p>
        <div className="field" style={{ marginBottom: '10px' }}>
          <input
            id="mtepick-q"
            placeholder="Search equipment, make, serial, certificate, calibrated by, status…"
            onInput={(event) => mtePickSearch(event.currentTarget.value)}
          />
        </div>
        <div id="mtepick-body" />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('mtepickmodal')}>
            Cancel
          </button>{' '}
          <button className="btn" id="mtepick-go" onClick={() => mtePickAdd()} ref={startDisabled}>
            Add selected
          </button>
        </div>
      </div>
    </div>
  );
}
