import { crmCustImportFileChosen, crmCustImportRun } from '../modules/crm/customerImport.jsx';
import { closeModal } from '../modules/core/storage.jsx';
import { startDisabled } from '../ui/startDisabled.js';

export default function CrmcustimportModal() {
  return (
    <div className="modal" id="crmcustimportmodal">
      <div className="box" style={{ maxWidth: '640px' }}>
        <h3>Import Customers / Vendors from CSV</h3>
        <div className="hint" style={{ marginBottom: '10px' }}>
          Needs a <b>Name</b> column (also recognizes "Business Partner Name (Vendor)"/"Customer Name"). Also picks up Address,
          Contact No./Phone, Contact Person, Payment Type/Terms and CNIC when present — anything else can be filled in later by
          editing the record. A row whose name already matches an existing record is merged into it (becomes "Both" if the types
          differ) instead of creating a duplicate, and never overwrites a field that's already filled in.
        </div>
        <div className="field">
          <label>Import as</label>{' '}
          <select id="crmcustimport-type">
            <option>Customer</option>
            <option>Vendor</option>
            <option>Both</option>
          </select>
        </div>
        <div className="field" style={{ marginTop: '9px' }}>
          <input
            type="file"
            id="crmcustimport-file"
            accept=".csv,text/csv"
            onChange={(event) => crmCustImportFileChosen(event)}
          />
        </div>
        <div id="crmcustimport-preview" style={{ marginTop: '12px' }} />
        <div className="lerr" id="crmcustimport-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('crmcustimportmodal')}>
            Cancel
          </button>{' '}
          <button className="btn" id="crmcustimport-go" onClick={() => crmCustImportRun()} ref={startDisabled}>
            Import
          </button>
        </div>
      </div>
    </div>
  );
}
