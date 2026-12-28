import { gsFilter, gsHide, gsKey, set_GS_SEL } from '../modules/core/shell.jsx';
import { syncNow } from '../modules/core/sync.jsx';
import { restoreFile } from '../modules/core/backup.js';

export default function Topbar() {
  return (
    <div className="topbar">
      <button
        className="tb-icon"
        id="menu-toggle"
        title="Menu"
        onClick={() => document.getElementById('sidebar').classList.toggle('open')}
      />
      <div className="tb-search">
        <span className="sic" id="gs-ic" />{' '}
        <input
          id="gsearch"
          type="text"
          autoComplete="off"
          placeholder="Search anything…  (Ctrl + K)"
          onInput={() => {
            set_GS_SEL(0);
            gsFilter();
          }}
          onFocus={() => gsFilter()}
          onKeyDown={(event) => gsKey(event)}
          onBlur={() => setTimeout(gsHide, 120)}
        />
        <div className="gs-list" id="gs-list" />
      </div>
      <div className="top-actions">
        <button className="chip-sync offline" id="syncchip" onClick={() => syncNow()} title="Sync status — click to sync now">
          <div className="dot" />
          <span id="synctext">Local only</span>
        </button>{' '}
        <span id="lv-inbox-slot" style={{ position: 'relative', display: 'flex' }} /> <span className="tb-sep" />{' '}
        <span id="userchip-slot" style={{ display: 'contents' }}>
          <span id="userchip" />
        </span>{' '}
        <input
          type="file"
          id="restore-file"
          accept=".json"
          style={{ display: 'none' }}
          onChange={(event) => restoreFile(event)}
        />
      </div>
    </div>
  );
}
