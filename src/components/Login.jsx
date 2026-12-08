import { useState } from 'react';
import { errorMessage } from '../lib/errors.js';
import { signIn } from '../lib/store.js';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signIn(email, password);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="login">
      <div className="login-copy">
        <h1>Monthly check-ins, scored fairly and written well.</h1>
        <p>Managers score each person 1–5 on Output Quality, Attendance and Teamwork, with an AI coach that checks the comment matches the scores. Employees see their history as a timeline with a plain-English trend summary.</p>
      </div>
      <form className="card login-form" onSubmit={submit}>
        <h2>Sign in</h2>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="hint">Accounts are provisioned by your administrator. Contact them if you need access.</p>
      </form>
    </section>
  );
}
