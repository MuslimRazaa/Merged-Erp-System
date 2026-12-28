import { supportOpen } from '../modules/core/shell.js';

export default function Sidebar() {
  return (
    <aside id="sidebar">
      <a
        className="brand"
        href="https://iso.ptis.co"
        target="_blank"
        rel="noopener"
        title="Open the PTIS ISO portal (iso.ptis.co) in a new tab"
      >
        <span className="mark">
          <img src="/ptis-logo.png" alt="PTIS" />
        </span>
        <span>
          <b>Premier ERP</b>
          <span className="sub">Tubular Services</span>
        </span>
      </a>
      <div id="nav" />
      <div className="sidehelp" title="Offline-first: all work saves locally and syncs when online.">
        <svg className="wave" viewBox="0 0 248 120" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 30 C70 46 150 2 248 16 L248 120 L0 120 Z" fill="rgba(215,38,61,.14)" />
          <path d="M0 30 C70 46 150 2 248 16" fill="none" stroke="#D7263D" strokeWidth="1.6" opacity=".75" />
        </svg>
        {' '}
        <button className="helpcard" onClick={() => supportOpen()}>
          <span className="hic" id="help-ic" />
          <span>
            <b>Need Help?</b>
            <small>Contact Support</small>
          </span>
          <span className="harrow" id="help-arrow" />
        </button>
      </div>
    </aside>
  );
}
