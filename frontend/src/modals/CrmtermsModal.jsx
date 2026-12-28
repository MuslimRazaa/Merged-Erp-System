import { crmTermsCmd, crmTermsFont, crmTermsSave } from '../modules/crm/quotations.jsx';
import { closeModal } from '../modules/core/storage.jsx';

export default function CrmtermsModal() {
  return (
    <div className="modal" id="crmtermsmodal">
      <div className="box" style={{ maxWidth: '820px' }}>
        <h3>Quotation Terms Template</h3>
        <div className="hint" style={{ marginBottom: '8px' }}>
          One shared block, written once — it prints on the terms page(s) of every Quotation PDF. Use the toolbar for headings /
          emphasis / size.
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '6px' }}>
          <button
            type="button"
            className="btn ghost small"
            onMouseDown={(event) => {
              event.preventDefault();
              crmTermsCmd('bold');
            }}
          >
            <b>B</b>
          </button>{' '}
          <button
            type="button"
            className="btn ghost small"
            onMouseDown={(event) => {
              event.preventDefault();
              crmTermsCmd('italic');
            }}
          >
            <i>I</i>
          </button>{' '}
          <button
            type="button"
            className="btn ghost small"
            onMouseDown={(event) => {
              event.preventDefault();
              crmTermsCmd('underline');
            }}
          >
            <u>U</u>
          </button>{' '}
          <button
            type="button"
            className="btn ghost small"
            onMouseDown={(event) => {
              event.preventDefault();
              crmTermsFont(2);
            }}
          >
            Small
          </button>{' '}
          <button
            type="button"
            className="btn ghost small"
            onMouseDown={(event) => {
              event.preventDefault();
              crmTermsFont(3);
            }}
          >
            Normal
          </button>{' '}
          <button
            type="button"
            className="btn ghost small"
            onMouseDown={(event) => {
              event.preventDefault();
              crmTermsFont(5);
            }}
          >
            Heading
          </button>{' '}
          <button
            type="button"
            className="btn ghost small"
            onMouseDown={(event) => {
              event.preventDefault();
              crmTermsCmd('insertUnorderedList');
            }}
          >
            • List
          </button>
        </div>
        <div
          id="crmterms-editor"
          contentEditable="true"
          suppressContentEditableWarning
          style={{
            minHeight: '340px',
            maxHeight: '52vh',
            overflow: 'auto',
            border: '1px solid var(--line)',
            borderRadius: '8px',
            padding: '12px 14px',
            fontSize: '13px',
            lineHeight: '1.5',
            background: '#fff',
          }}
        />
        <div className="lerr" id="crmterms-err" style={{ display: 'none' }} />
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('crmtermsmodal')}>
            Cancel
          </button>{' '}
          <button className="btn" onClick={() => crmTermsSave()}>
            Save Terms Template
          </button>
        </div>
      </div>
    </div>
  );
}
