import { useEffect, useState } from 'react';
import { errorMessage } from '../lib/errors.js';
import { requestPasswordReset, resetPassword, signIn, supabase } from '../lib/store.js';
import { DEMO_ACCOUNTS } from '../lib/demoAccounts.js';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mode, setMode] = useState('signin');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return undefined;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setMode('update');
        setError('');
        setNotice('Choose a new password for your account.');
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (mode === 'signin') {
        await signIn(email, password);
      } else if (mode === 'request') {
        await requestPasswordReset(email);
        setNotice('If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.');
      } else {
        if (newPassword.length < 8) throw new Error('Use a password with at least 8 characters.');
        if (newPassword !== confirmPassword) throw new Error('The passwords do not match.');
        await resetPassword(newPassword);
        setMode('signin');
        setPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setNotice('Your password has been updated. You can now sign in.');
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  // Fills in a demo account and signs in with it.
  async function signInAsDemo(account) {
    setEmail(account.email);
    setPassword(account.password);
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await signIn(account.email, account.password);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const title = mode === 'signin' ? 'Sign in' : mode === 'request' ? 'Reset your password' : 'Choose a new password';

  return (
    <section className="login">
      <div className="login-copy">
        <h1>Monthly check-ins, scored fairly and written well.</h1>
        <p>Managers score each person 1–5 on Output Quality, Attendance and Teamwork, with an AI coach that checks the comment matches the scores. Employees see their history as a timeline with a plain-English trend summary.</p>
      </div>
      <form className="card login-form" onSubmit={submit}>
        <h2>{title}</h2>
        {mode !== 'update' && (
          <>
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </>
        )}
        {mode === 'signin' && (
          <>
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          </>
        )}
        {mode === 'update' && (
          <>
            <label htmlFor="new-password">New password</label>
            <input id="new-password" type="password" autoComplete="new-password" minLength={8} required value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
            <label htmlFor="confirm-password">Confirm new password</label>
            <input id="confirm-password" type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="hint" role="status">{notice}</p>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'request' ? 'Send reset link' : 'Update password'}</button>
        {mode === 'signin' && <button className="btn ghost" type="button" onClick={() => { setMode('request'); setError(''); setNotice(''); }}>Forgot password?</button>}
        {mode !== 'signin' && mode !== 'update' && <button className="btn ghost" type="button" onClick={() => { setMode('signin'); setError(''); setNotice(''); }}>Back to sign in</button>}
        {mode === 'update' && <button className="btn ghost" type="button" onClick={() => { setMode('signin'); setError(''); setNotice(''); }}>Back to sign in</button>}
        {mode === 'signin' && <p className="hint">Accounts are provisioned by your administrator. Contact them if you need access.</p>}
        {mode === 'signin' && DEMO_ACCOUNTS.length > 0 && (
          <div className="demo" aria-labelledby="demo-title">
            <h3 id="demo-title">Demo accounts</h3>
            <p className="hint">For evaluating this prototype. All data is fictional.</p>
            <ul>
              {DEMO_ACCOUNTS.map((account) => (
                <li key={account.email}>
                  <div className="demo-who">
                    <span className="demo-name"><b>{account.role}</b> · {account.name}</span>
                    <span><code>{account.email}</code> · password <code>{account.password}</code></span>
                  </div>
                  <button type="button" className="btn small" disabled={busy} onClick={() => signInAsDemo(account)}>
                    Sign in as {account.name.split(' ')[0]}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>
    </section>
  );
}
