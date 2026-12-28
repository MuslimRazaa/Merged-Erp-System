import { imEditClose } from '../modules/core/recordEditor.jsx';

export default function RecordEditModal() {
  return (
    <div className="modal im" id="imedit" role="dialog" aria-modal="true" aria-labelledby="imedit-title">
      <div className="box">
        <div className="rk-head">
          <button className="rk-x" aria-label="Close" onClick={() => imEditClose()}>
            ✕
          </button>
          <div className="rk-eyebrow" id="imedit-eye" />
          <div className="rk-title" id="imedit-title" />
          <div className="rk-chips" id="imedit-chips" />
        </div>
        <div className="rk-body im-form" id="imedit-body" />
        <div className="rk-foot" id="imedit-foot" />
      </div>
    </div>
  );
}
