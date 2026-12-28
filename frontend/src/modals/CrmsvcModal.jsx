import {
  crmSvcCancelAddNew,
  crmSvcConfirmAddNew,
  crmSvcFilterDropdown,
  crmSvcHideDropdown,
  crmSvcModalDone,
  crmSvcNewKeydown,
  crmSvcShowAddNew,
} from '../modules/crm/services.jsx';

export default function CrmsvcModal() {
  return (
    <div className="modal" id="crmsvcmodal">
      <div className="box" style={{ maxWidth: '560px' }}>
        <h3>Add Equipment / Standard / Item Description</h3>
        <div className="hint" style={{ marginBottom: '10px' }}>
          Search an existing entry at each level, or use "+ New" to add one that isn't on file yet — it saves immediately.
        </div>
        <div className="field">
          <label>Equipment *</label>
          <div style={{ display: 'flex', gap: '8px' }}>
            <div style={{ position: 'relative', flex: '1' }}>
              <input
                type="text"
                id="sv-equipment-q"
                placeholder="Search equipment…"
                autoComplete="off"
                style={{ width: '100%' }}
                onInput={() => crmSvcFilterDropdown('equipment')}
                onFocus={() => crmSvcFilterDropdown('equipment')}
                onBlur={() => crmSvcHideDropdown('equipment')}
              />{' '}
              <input type="hidden" id="sv-equipment" />
              <div id="sv-equipment-list" className="crm-dd-list" style={{ display: 'none' }} />
            </div>
            <button type="button" className="btn ghost small" onClick={() => crmSvcShowAddNew('equipment')}>
              + New
            </button>
          </div>
          <div id="sv-equipment-newbox" style={{ display: 'none', gap: '8px', marginTop: '6px' }}>
            <input
              type="text"
              id="sv-equipment-new-input"
              placeholder="New equipment name"
              autoComplete="off"
              style={{ flex: '1' }}
              onKeyDown={(event) => crmSvcNewKeydown(event, 'equipment')}
            />{' '}
            <button type="button" className="btn small" onClick={() => crmSvcConfirmAddNew('equipment')}>
              Add
            </button>{' '}
            <button type="button" className="btn ghost small" onClick={() => crmSvcCancelAddNew('equipment')}>
              Cancel
            </button>
          </div>
        </div>
        <div className="field" style={{ marginTop: '9px' }}>
          <label>Standard *</label>
          <div style={{ display: 'flex', gap: '8px' }}>
            <div style={{ position: 'relative', flex: '1' }}>
              <input
                type="text"
                id="sv-standard-q"
                placeholder="Search standard…"
                autoComplete="off"
                style={{ width: '100%' }}
                onInput={() => crmSvcFilterDropdown('standard')}
                onFocus={() => crmSvcFilterDropdown('standard')}
                onBlur={() => crmSvcHideDropdown('standard')}
              />{' '}
              <input type="hidden" id="sv-standard" />
              <div id="sv-standard-list" className="crm-dd-list" style={{ display: 'none' }} />
            </div>
            <button type="button" className="btn ghost small" onClick={() => crmSvcShowAddNew('standard')}>
              + New
            </button>
          </div>
          <div id="sv-standard-newbox" style={{ display: 'none', gap: '8px', marginTop: '6px' }}>
            <input
              type="text"
              id="sv-standard-new-input"
              placeholder="New standard name (under this Equipment)"
              autoComplete="off"
              style={{ flex: '1' }}
              onKeyDown={(event) => crmSvcNewKeydown(event, 'standard')}
            />{' '}
            <button type="button" className="btn small" onClick={() => crmSvcConfirmAddNew('standard')}>
              Add
            </button>{' '}
            <button type="button" className="btn ghost small" onClick={() => crmSvcCancelAddNew('standard')}>
              Cancel
            </button>
          </div>
        </div>
        <div className="field" style={{ marginTop: '9px' }}>
          <label>Item Description *</label>
          <div style={{ display: 'flex', gap: '8px' }}>
            <div style={{ position: 'relative', flex: '1' }}>
              <input
                type="text"
                id="sv-itemdesc-q"
                placeholder="Search item description…"
                autoComplete="off"
                style={{ width: '100%' }}
                onInput={() => crmSvcFilterDropdown('itemdesc')}
                onFocus={() => crmSvcFilterDropdown('itemdesc')}
                onBlur={() => crmSvcHideDropdown('itemdesc')}
              />{' '}
              <input type="hidden" id="sv-itemdesc" />
              <div id="sv-itemdesc-list" className="crm-dd-list" style={{ display: 'none' }} />
            </div>
            <button type="button" className="btn ghost small" onClick={() => crmSvcShowAddNew('itemdesc')}>
              + New
            </button>
          </div>
          <div id="sv-itemdesc-newbox" style={{ display: 'none', gap: '8px', marginTop: '6px' }}>
            <input
              type="text"
              id="sv-itemdesc-new-input"
              placeholder="New item description (under this Standard)"
              autoComplete="off"
              style={{ flex: '1' }}
              onKeyDown={(event) => crmSvcNewKeydown(event, 'itemdesc')}
            />{' '}
            <button type="button" className="btn small" onClick={() => crmSvcConfirmAddNew('itemdesc')}>
              Add
            </button>{' '}
            <button type="button" className="btn ghost small" onClick={() => crmSvcCancelAddNew('itemdesc')}>
              Cancel
            </button>
          </div>
        </div>
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn" onClick={() => crmSvcModalDone()}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
