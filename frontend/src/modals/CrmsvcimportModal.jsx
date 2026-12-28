import { closeModal } from '../modules/core/storage.jsx';
import { crmSvcImportRun } from '../modules/crm/services.jsx';

export default function CrmsvcimportModal() {
  return (
    <div className="modal" id="crmsvcimportmodal">
      <div className="box" style={{ maxWidth: '560px' }}>
        <h3>Import Equipment Catalog from CSV</h3>
        <div className="hint" style={{ marginBottom: '10px' }}>
          The Equipment / Standards / Item Descriptions sheet (Equipment on its own row, one Standard per column below it, then
          Item Descriptions column-aligned to each Standard). Re-uploading an updated version of the same sheet only adds what's
          new — nothing already on file gets duplicated.
        </div>
        <div className="field">
          <input type="file" id="crmsvcimport-file" accept=".csv,text/csv" />
        </div>
        <div id="crmsvcimport-result" style={{ marginTop: '12px' }} />
        <div className="lerr" id="crmsvcimport-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('crmsvcimportmodal')}>
            Cancel
          </button>{' '}
          <button className="btn" id="crmsvcimport-go" onClick={() => crmSvcImportRun()}>
            Import
          </button>
        </div>
      </div>
    </div>
  );
}
