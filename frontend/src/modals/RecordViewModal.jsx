import { imViewClose } from '../modules/core/recordEditor.jsx';

export default function RecordViewModal() {
  return (
    <div className="modal im" id="imview" role="dialog" aria-modal="true" aria-labelledby="imview-title">
      <div className="box">
        <div className="rk-head">
          <button className="rk-x" aria-label="Close" onClick={() => imViewClose()}>
            ✕
          </button>
          <div className="rk-eyebrow" id="imview-eye" />
          <div className="rk-title" id="imview-title" />
          <div className="rk-chips" id="imview-chips" />
        </div>
        <div className="rk-body" id="imview-body" />
        <div className="rk-foot" id="imview-foot" />
      </div>
    </div>
  );
}
