import { doLogin, doSetup, switchLoginType } from '../modules/core/auth.js';

export default function Login() {
  return (
    <div id="login">
      <div className="lbox">
        <img className="llogo" src="/ptis-logo.png" alt="PTIS" />
        <div className="lbrand">PREMIER TUBULAR SERVICES</div>
        <div className="lsub" id="l-sub">Sign in to Premier ERP</div>
        <div id="l-form">
          <div className="ltype" id="l-type">
            <div className="ltype-opt active" id="lt-user" onClick={() => switchLoginType('user')}>User</div>
            <div className="ltype-opt" id="lt-admin" onClick={() => switchLoginType('admin')}>Admin</div>
          </div>
          <label>Employee ID</label>
          <input
            id="l-user"
            autoComplete="username"
            placeholder="Same ID you use on the ISO/LMS portal"
            onKeyDown={event => { if(event.key==='Enter')document.getElementById('l-pass').focus(); }}
           />
          {' '}
          <label>Password</label>
          <input
            id="l-pass"
            type="password"
            autoComplete="current-password"
            onKeyDown={event => { if(event.key==='Enter')doLogin(); }}
           />
          {' '}
          <button className="lbtn" onClick={() => doLogin()} id="l-submit">User Login</button>
        </div>
        <div id="l-setup" style={{ display: 'none' }}>
          <label>Your Employee ID</label>
          <input id="s-user" placeholder="Same ID you use on the ISO/LMS portal" />
          {' '}
          <label>Your ISO/LMS password</label>
          <input id="s-pass" type="password" onKeyDown={event => { if(event.key==='Enter')doSetup(); }} />
          {' '}
          <label>Designation (optional)</label>
          <input id="s-desig" placeholder="General Manager" />
          {' '}
          <button className="lbtn" onClick={() => doSetup()}>Claim administrator & sign in</button>
        </div>
        <div className="lerr" id="l-err" />
        <div className="lfoot">Same login as the ISO/LMS portal. Contact your ERP administrator for access.</div>
      </div>
    </div>
  );
}
