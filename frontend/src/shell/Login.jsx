import { useRef, useState } from 'react';
import ForgotPassword from './ForgotPassword.jsx';
import PasswordInput from '../ui/PasswordInput.jsx';
import { doLogin, doSetup, pbHide, pbShow, switchLoginType } from '../modules/core/auth.js';

export default function Login() {
  const [forgot, setForgot] = useState(null); // the ID typed so far, while a password is being reset
  const [done, setDone] = useState(false);
  const [shown, setShown] = useState(false);
  const sending = useRef(false);
  // Under the "in progress" screen until signed in or refused, as on the ISO portal.
  // The password is hidden again on submit: this page stays loaded behind the app until sign-out.
  const submit = async (send) => {
    if (sending.current) return;
    sending.current = true;
    setShown(false);
    setDone(false);
    document.getElementById('l-err').style.display = 'none';
    pbShow('Signing in…');
    try {
      await send();
    } finally {
      sending.current = false;
      pbHide();
    }
  };
  const login = () => submit(doLogin);
  const setup = () => submit(doSetup);
  const openForgot = () => {
    setDone(false);
    setForgot(document.getElementById('l-user').value.trim());
  };
  const finished = (id) => {
    setForgot(null);
    setDone(true);
    document.getElementById('l-user').value = id;
    document.getElementById('l-pass').value = '';
    document.getElementById('l-err').style.display = 'none';
  };
  return (
    <div id="login">
      <div className="lbox">
        <img className="llogo" src="/ptis-logo.png" alt="PTIS" />
        <div className="lbrand">PREMIER TUBULAR SERVICES</div>
        {forgot !== null && <ForgotPassword startId={forgot} onBack={() => setForgot(null)} onDone={finished} />}
        {/* Kept in the page while hidden: core/auth.js fills these in by id. */}
        <div hidden={forgot !== null}>
          <div className="lsub" id="l-sub">
            Sign in to Premier ERP
          </div>
          <div id="l-form">
            <div className="ltype" id="l-type">
              <div className="ltype-opt active" id="lt-user" onClick={() => switchLoginType('user')}>
                User
              </div>
              <div className="ltype-opt" id="lt-admin" onClick={() => switchLoginType('admin')}>
                Admin
              </div>
            </div>
            <label>Employee ID</label>
            <input
              id="l-user"
              autoComplete="username"
              placeholder="Same ID you use on the ISO/LMS portal"
              onKeyDown={(event) => {
                if (event.key === 'Enter') document.getElementById('l-pass').focus();
              }}
            />{' '}
            <label>Password</label>
            <PasswordInput
              shown={shown}
              setShown={setShown}
              id="l-pass"
              autoComplete="current-password"
              onKeyDown={(event) => {
                if (event.key === 'Enter') login();
              }}
            />{' '}
            <button className="lbtn" onClick={login} id="l-submit">
              User Login
            </button>
            <div className="llinks">
              <button type="button" id="l-forgot" onClick={openForgot}>
                Forgot password?
              </button>
            </div>
            {done && (
              <div className="lnote" role="status">
                Your password is changed. Sign in with the new one.
              </div>
            )}
          </div>
          <div id="l-setup" style={{ display: 'none' }}>
            <label>Your Employee ID</label>
            <input id="s-user" placeholder="Same ID you use on the ISO/LMS portal" /> <label>Your ISO/LMS password</label>
            <PasswordInput
              shown={shown}
              setShown={setShown}
              id="s-pass"
              onKeyDown={(event) => {
                if (event.key === 'Enter') setup();
              }}
            />{' '}
            <label>Designation (optional)</label>
            <input id="s-desig" placeholder="General Manager" />{' '}
            <button className="lbtn" onClick={setup}>
              Claim administrator & sign in
            </button>
          </div>
          <div className="lerr" id="l-err" />
          <div className="lfoot">Same login as the ISO/LMS portal. Contact your ERP administrator for access.</div>
        </div>
      </div>
    </div>
  );
}
