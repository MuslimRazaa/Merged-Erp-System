import { closeModal } from '../modules/core/storage.jsx';
import { itemImportFile, itemImportRun } from '../modules/inventory/itemImport.jsx';
import { startDisabled } from '../ui/startDisabled.js';

export default function ItemimportModal() {
  return (
    <div className="modal" id="itemimportmodal">
      <div className="box" style={{ maxWidth: '1040px' }}>
        <h3>Upload Items from CSV</h3>
        <div className="hint" style={{ marginBottom: '12px' }}>
          Columns: Description, Manufacturer, Model No. (optional), Category, UoM, Reorder level, Currency, Item Price, Default
          location, Notes. A dash (—) counts as blank, and item codes are given automatically. Nothing is saved until you press
          Add, and items already in Item Master are not changed.
        </div>
        <div className="field">
          <label>File (CSV)</label>
          <input type="file" id="itemimport-file" accept=".csv,text/csv,.txt" onChange={(event) => itemImportFile(event)} />
        </div>
        <div id="itemimport-body" style={{ marginTop: '12px' }} />
        <div className="lerr" id="itemimport-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('itemimportmodal')}>
            Close
          </button>{' '}
          <button className="btn" id="itemimport-go" onClick={() => itemImportRun()} ref={startDisabled}>
            Add items
          </button>
        </div>
      </div>
    </div>
  );
}
