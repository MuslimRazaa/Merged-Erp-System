import { pdfPreviewClose } from '../modules/core/export.js';

export default function PdfModal() {
  return (
    <div className="modal" id="pdfmodal">
      <div className="box" style={{ maxWidth: '980px', width: '96vw' }}>
        <h3 id="pdfmodal-title">Preview</h3>
        <iframe
          id="pdfmodal-frame"
          title="PDF preview"
          style={{
            width: '100%',
            height: '72vh',
            border: '1px solid var(--bd,#d8dee9)',
            borderRadius: '6px',
            background: '#fff',
          }}
        />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" id="pdfmodal-dl">
            ↓ Download PDF
          </button>
          <button className="btn ghost" onClick={() => pdfPreviewClose()}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
