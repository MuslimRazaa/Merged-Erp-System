import { useRef, useState } from 'react';
import { api } from '../modules/core/auth.js';
import PasswordInput from '../ui/PasswordInput.jsx';

const post = (path, body) => api('/api/auth/forgot' + path, { method: 'POST', body: JSON.stringify(body) });
const RULES = [
  ['At least 8 characters', (p) => p.length >= 8],
  ['A letter', (p) => /[A-Za-z]/.test(p)],
  ['A number', (p) => /[0-9]/.test(p)],
];

/* ID and email, then the emailed code, then the new password.
   onDone(employeeId) goes back to signing in. */
export default function ForgotPassword({ startId, onBack, onDone }) {
  const [step, setStep] = useState('who'); // who -> code -> password
  const [id, setId] = useState(startId);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pass, setPass] = useState('');
  const [again, setAgain] = useState('');
  const [shown, setShown] = useState(false);
  const [seen, setSeen] = useState(false);
  const [grant, setGrant] = useState(null); // what a right code gives: { token, superAdmin }
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const codeBox = useRef(null);
  const who = { employeeId: id.trim(), email: email.trim() };

  async function run(work) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNote('');
    try {
      await work();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const sendCode = () =>
    run(async () => {
      if (!who.employeeId || !who.email) throw new Error('Employee ID and email are required.');
      const r = await post('', who);
      setCode('');
      setStep('code');
      setNote(
        `If this ID and email match our records, a 4-digit code is on its way. It works for ${r.minutes} minutes. Check your spam folder too.`,
      );
    });
  const checkCode = () =>
    run(async () => {
      if (!/^\d{4}$/.test(code)) throw new Error('Enter the 4-digit code from the email.');
      // Tries are few: empty the box so a wrong code is not sent twice.
      setGrant(
        await post('/verify', { ...who, code }).catch((e) => {
          setCode('');
          codeBox.current?.focus();
          throw e;
        }),
      );
      setStep('password');
    });
  const save = () =>
    run(async () => {
      if (!RULES.every(([, ok]) => ok(pass))) throw new Error('Use at least 8 characters, with a letter and a number.');
      if (pass !== again) throw new Error('The two passwords do not match.');
      if (!grant.superAdmin && !seen) throw new Error('Please tick the box to confirm you have read the notice.');
      const r = await post('/reset', { token: grant.token, password: pass, acknowledged: seen });
      onDone(r.employeeId);
    });

  const submit = { who: sendCode, code: checkCode, password: save }[step];
  const label = { who: 'Send code', code: 'Verify code', password: 'Set new password' }[step];
  return (
    <form
      id="forgot"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="lsub">{{ who: 'Forgot password', code: 'Enter the code', password: 'Choose a new password' }[step]}</div>
      {step === 'who' && (
        <>
          <label htmlFor="fp-id">Employee ID</label>
          <input id="fp-id" autoFocus autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} />
          <label htmlFor="fp-email">Email</label>
          <input
            id="fp-email"
            type="email"
            autoComplete="email"
            placeholder="The email on your employee record"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </>
      )}
      {step === 'code' && (
        <>
          <label htmlFor="fp-code">4-digit code</label>
          <input
            id="fp-code"
            ref={codeBox}
            className="lcode"
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={4}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </>
      )}
      {step === 'password' && (
        <>
          <input type="text" autoComplete="username" value={who.employeeId} readOnly hidden />
          <label htmlFor="fp-new">New password</label>
          <PasswordInput
            shown={shown}
            setShown={setShown}
            id="fp-new"
            autoFocus
            autoComplete="new-password"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
          />
          <ul className="lrules">
            {RULES.map(([t, ok]) => (
              <li key={t} className={ok(pass) ? 'ok' : undefined}>
                {t}
              </li>
            ))}
          </ul>
          <label htmlFor="fp-again">Confirm new password</label>
          <PasswordInput
            shown={shown}
            setShown={setShown}
            id="fp-again"
            autoComplete="new-password"
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
          {!grant.superAdmin && (
            <label className="lack">
              <input id="fp-seen" type="checkbox" checked={seen} onChange={(e) => setSeen(e.target.checked)} />
              <span>
                I understand that ERP administrators can view this password, and I am not using a password from any other account.
              </span>
            </label>
          )}
        </>
      )}
      {note && (
        <div className="lnote" role="status">
          {note}
        </div>
      )}
      {error && (
        <div className="lerr" role="alert" style={{ display: 'block' }}>
          {error}
        </div>
      )}
      <button className="lbtn" type="submit" disabled={busy}>
        {busy ? 'Please wait…' : label}
      </button>
      <div className="llinks">
        <button type="button" onClick={onBack}>
          Back to login
        </button>
        {step === 'code' && (
          <button type="button" disabled={busy} onClick={sendCode}>
            Send a new code
          </button>
        )}
        {step === 'code' && (
          <button
            type="button"
            onClick={() => {
              setStep('who');
              setError('');
              setNote('');
            }}
          >
            Change ID or email
          </button>
        )}
      </div>
    </form>
  );
}
