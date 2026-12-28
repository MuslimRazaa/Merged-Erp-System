import {
  signDragEnd,
  signDragMove,
  signDragStart,
  signEditApply,
  signEditCancel,
  signRedraw,
  signResetCrop,
} from '../modules/hr/employeeForm.jsx';

export default function SigneditModal() {
  return (
    <div className="modal" id="signeditmodal">
      <div className="box" style={{ maxWidth: '640px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
          <h3 style={{ margin: '0' }}>Edit Sign / Stamp</h3>
          <button className="btn ghost small" onClick={() => signEditCancel()}>
            ✕ Close
          </button>
        </div>
        <div className="hint" style={{ marginBottom: '10px' }}>
          Drag on the image to crop to just the signature/stamp, then slide the background removal until the paper disappears and
          only the ink is left.
        </div>
        <div
          id="sign-canvas-wrap"
          style={{
            background: 'repeating-conic-gradient(#d9dde3 0% 25%, #fff 0% 50%) 0 0/16px 16px',
            border: '1px solid var(--line)',
            borderRadius: '10px',
            padding: '8px',
            display: 'flex',
            justifyContent: 'center',
            overflow: 'auto',
            maxHeight: '50vh',
          }}
        >
          <canvas
            id="sign-canvas"
            style={{ maxWidth: '100%', cursor: 'crosshair' }}
            onMouseDown={(event) => signDragStart(event)}
            onMouseMove={(event) => signDragMove(event)}
            onMouseUp={(event) => signDragEnd(event)}
            onMouseLeave={(event) => signDragEnd(event)}
          />
        </div>
        <div className="fgrid" style={{ marginTop: '14px' }}>
          <div className="field">
            <label>Remove background up to brightness</label>{' '}
            <input
              type="range"
              id="sign-threshold"
              min="0"
              max="255"
              defaultValue="200"
              onInput={() => signRedraw()}
              style={{ width: '100%' }}
            />
          </div>
          <div className="field" style={{ alignSelf: 'end' }}>
            <button type="button" className="btn ghost small" onClick={() => signResetCrop()}>
              Reset crop
            </button>
          </div>
        </div>
        <div className="lerr" id="sign-err" style={{ display: 'none' }} />
        <div className="actions" style={{ marginTop: '14px' }}>
          <button className="btn" onClick={() => signEditApply()}>
            Use this Sign / Stamp
          </button>{' '}
          <button className="btn ghost" onClick={() => signEditCancel()}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
