import { useEffect, useState } from 'react';
import { SESSION, api, pbHide, pbShow } from '../core/auth.js';
import { isSuperAdmin } from '../core/masterData.jsx';
import { toast } from '../core/storage.jsx';
import { showPage } from '../../ui/show.jsx';

/* The ISO portal's admin password. Kept as a hash in the shared database, so it
   can be replaced here but not looked up. Super Admin only, on the server too. */
const RULES = [
  ['At least 8 characters', (p) => p.length >= 8],
  ['A letter', (p) => /[A-Za-z]/.test(p)],
  ['A number', (p) => /[0-9]/.test(p)],
];

function IsoAdminPassword() {
  const [now, setNow] = useState(null);
  const [pass, setPass] = useState('');
  const [again, setAgain] = useState('');
  const [shown, setShown] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/iso-admin-password')
      .then(setNow)
      .catch((e) => setError(e.message));
  }, []);

  const save = async (event) => {
    event.preventDefault();
    if (!RULES.every(([, ok]) => ok(pass))) return setError('Use at least 8 characters, with a letter and a number.');
    if (pass !== again) return setError('The two passwords do not match.');
    setError('');
    setShown(false);
    pbShow('Saving…');
    try {
      setNow(await api('/api/iso-admin-password', { method: 'PUT', body: JSON.stringify({ password: pass }) }));
      setPass('');
      setAgain('');
      toast('ISO admin password changed.', 'ok');
    } catch (e) {
      setError(e.message);
    } finally {
      pbHide();
    }
  };

  return (
    <div className="card" id="iso-admin" style={{ maxWidth: '560px' }}>
      <div className="card-h">ISO Admin Password</div>
      <form className="card-b" onSubmit={save}>
        <p className="hint" style={{ marginTop: 0 }}>
          The password for the <b>Admin</b> tab of the ISO portal’s login page. Changing it signs out everybody who is in there as
          Admin. Employee passwords are not affected.
        </p>
        {now?.starting && (
          <div className="pwm-note">
            <b>Change this password</b>
            The ISO portal is still on its first password. That one could be read in the old website’s code, so other people may
            know it.
          </div>
        )}
        {now?.at && (
          <p className="hint">
            Last changed {new Date(now.at).toLocaleString()} by <b>{now.by}</b>
          </p>
        )}
        <div className="pwm-f">
          <label htmlFor="iap-1">New password</label>
          <div className="pwm-in">
            <input
              id="iap-1"
              type={shown ? 'text' : 'password'}
              autoComplete="new-password"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
            />
            <button type="button" onClick={() => setShown(!shown)}>
              {shown ? 'Hide' : 'Show'}
            </button>
          </div>
        </div>
        <ul className="pwm-rules">
          {RULES.map(([text, ok]) => (
            <li key={text} className={ok(pass) ? 'ok' : ''}>
              {text}
            </li>
          ))}
        </ul>
        <div className="pwm-f">
          <label htmlFor="iap-2">Confirm new password</label>
          <div className="pwm-in">
            <input
              id="iap-2"
              type={shown ? 'text' : 'password'}
              autoComplete="new-password"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
            />
          </div>
        </div>
        {error && (
          <div className="pwm-err" style={{ display: 'block' }} role="alert">
            {error}
          </div>
        )}
        <button className="btn" type="submit" style={{ marginTop: '14px' }}>
          Change password
        </button>
      </form>
    </div>
  );
}

let drawnFor = null;
export function renderIsoAdmin() {
  if (!isSuperAdmin()) return showPage(<div className="empty">Super Admin access required.</div>);
  // A background sync draws the screen again: keep what is being typed.
  if (drawnFor === SESSION && document.getElementById('iso-admin')) return;
  drawnFor = SESSION;
  showPage(<IsoAdminPassword />);
}
