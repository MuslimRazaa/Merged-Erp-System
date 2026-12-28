import { pbDismiss } from '../modules/core/auth.js';

export default function PageBusy() {
  return (
    <div id="pagebusy" className="no-print" role="status" aria-live="polite">
      <div className="pb-box">
        <div className="pb-ring" />
        <b id="pb-text">Saving…</b>
        <small>Please wait</small>
        <div className="pb-long">
          This is taking longer than usual. It is still in progress, so there is no need to press again.
          <br />
          <button className="btn ghost small" onClick={() => pbDismiss()}>
            Hide and keep working
          </button>
        </div>
      </div>
    </div>
  );
}
