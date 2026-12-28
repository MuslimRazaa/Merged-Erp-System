import { crmAttachFilePicked, crmDeleteRfq, crmSaveRfq } from '../modules/crm/rfqs.jsx';
import { closeModal } from '../modules/core/storage.jsx';

export default function CrmrfqModal() {
  return (
    <div className="modal" id="crmrfqmodal">
      <div className="box" style={{ maxWidth: '90vw', width: '90vw' }}>
        <h3 id="crmrfq-modal-title">New RFQ</h3>
        <div className="hint" style={{ marginBottom: '10px' }}>
          However the RFQ actually arrived (call, email, PDF) — just key in what it says below. It gets a fixed Serial No.
          (financial-year format, e.g. 2026-27/001) the moment you save.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          <div className="field">
            <label>RFQ-Quotation Date *</label>
            <input id="rf-received" type="date" />
          </div>
          <div className="field">
            <label>Source</label>
            <select id="rf-source">
              <option>Call</option>
              <option>Email</option>
              <option>Document</option>
            </select>
          </div>
        </div>
        <div className="field" style={{ marginTop: '9px' }}>
          <label>Customer *</label>
          <select id="rf-customer" style={{ width: '100%' }} />
        </div>
        <div className="field" style={{ marginTop: '9px' }}>
          <label>Subject / scope</label>
          <input id="rf-subject" style={{ width: '100%' }} />
        </div>
        <div className="field" id="rf-status-wrap" style={{ marginTop: '9px', display: 'none' }}>
          <label>Status</label>
          <select id="rf-status">
            <option>Open</option>
            <option>Quoted</option>
            <option>Declined</option>
            <option>Closed</option>
          </select>
        </div>
        <div className="field" style={{ marginTop: '12px' }}>
          <label>Items</label>
          <div id="rf-items" />
        </div>
        <div className="field" style={{ marginTop: '12px' }}>
          <label>
            Attachments <span className="hint">(original email / PDF / scanned document)</span>
          </label>{' '}
          <input
            type="file"
            id="rf-attach-file"
            multiple
            style={{ display: 'none' }}
            onChange={(event) => crmAttachFilePicked(event)}
          />
          <div id="rf-attachments" />
          <button
            type="button"
            className="btn ghost small"
            style={{ marginTop: '6px' }}
            onClick={() => document.getElementById('rf-attach-file').click()}
          >
            + Add attachment
          </button>
        </div>
        <div className="field" style={{ marginTop: '9px' }}>
          <label>Remarks (optional)</label>
          <textarea
            id="rf-notes"
            rows={2}
            style={{ width: '100%', border: '1px solid var(--line)', borderRadius: '8px', padding: '8px 10px', font: 'inherit' }}
          />
        </div>
        <div className="lerr" id="crmrfq-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'space-between' }}>
          <button className="btn ghost" id="rf-delete-btn" style={{ color: '#b42318' }} onClick={() => crmDeleteRfq()}>
            Delete
          </button>{' '}
          <span style={{ display: 'flex', gap: '8px' }}>
            <button className="btn ghost" onClick={() => closeModal('crmrfqmodal')}>
              Cancel
            </button>
            <button className="btn" onClick={() => crmSaveRfq()}>
              Save RFQ
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}
