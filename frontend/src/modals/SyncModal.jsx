import { closeModal } from '../modules/core/storage.jsx';
import { saveSyncSettings } from '../modules/core/sync.jsx';

export default function SyncModal() {
  return (
    <div className="modal" id="syncmodal">
      <div className="box">
        <h3>Server sync settings</h3>
        <p>
          All work is always saved in this browser first. With a server URL set, changes push automatically when online and pull
          on load. Point at the tubular-suite backend <code>/api</code> base URL.
        </p>
        <div className="field">
          <label>Server API base URL</label>
          <input id="sync-url" placeholder="https://your-server.example.com/api" />
        </div>
        <div className="field" style={{ marginTop: '9px' }}>
          <label>API token</label>
          <input id="sync-token" placeholder="Bearer token" />
        </div>
        <div className="field" style={{ marginTop: '9px' }}>
          <label>Auto-sync interval (minutes, 0 = manual)</label>
          <input id="sync-interval" type="number" defaultValue="5" min="0" />
        </div>
        <div className="synclog" id="synclog">
          No sync activity yet.
        </div>
        <div className="field" style={{ marginTop: '12px', borderTop: '1px solid var(--line)', paddingTop: '12px' }}>
          <label>Offline app on this machine</label>
          <div id="sw-panel" style={{ fontSize: '12.5px', lineHeight: '1.5' }} />
        </div>
        <div
          className="field"
          id="sw-release-wrap"
          style={{ marginTop: '12px', borderTop: '1px solid var(--line)', paddingTop: '12px' }}
        >
          <label>Version released to the field</label>
          <div id="sw-release" style={{ fontSize: '12.5px', lineHeight: '1.5' }} />
        </div>
        <div className="field" style={{ marginTop: '12px', borderTop: '1px solid var(--line)', paddingTop: '12px' }}>
          <label>Waiting to reach the server</label>
          <div id="outbox-list" style={{ fontSize: '12.5px', lineHeight: '1.5' }} />
        </div>
        <div className="field" style={{ marginTop: '12px', borderTop: '1px solid var(--line)', paddingTop: '12px' }}>
          <label>Offline sign-in on this machine</label>
          <div id="offline-who" style={{ fontSize: '12.5px', lineHeight: '1.5' }} />
        </div>
        <div className="actions" style={{ justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={() => closeModal('syncmodal')}>
            Close
          </button>
          <button className="btn" onClick={() => saveSyncSettings()}>
            Save settings
          </button>
        </div>
      </div>
    </div>
  );
}
