import { useState } from 'react';
import { EMPLOYEES, MANAGERS, PASSWORD, findUser } from '../lib/users.js';

export default function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const u = findUser(username);
    if (!u || password !== PASSWORD) { setError('Unknown username or wrong password.'); return; }
    onLogin(u);
  };

  return (
    <section className="login">
      <div className="login-copy">
        <h1>Monthly check-ins, scored fairly and written well.</h1>
        <p>Managers score each person 1–5 on Output Quality, Attendance and Teamwork, with an AI coach that checks the comment matches the scores. Employees see their history as a timeline with a plain-English trend summary.</p>
      </div>
      <form className="card login-form" onSubmit={submit}>
        <h2>Sign in</h2>
        <label htmlFor="u">Username</label>
        <input id="u" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. alex or priya" />
        <label htmlFor="p">Password</label>
        <input id="p" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" type="submit">Sign in</button>
        <p className="hint">Prototype accounts — every password is <code>{PASSWORD}</code>. Quick pick:</p>
        <div className="chips">
          {MANAGERS.map((m) => (
            <button type="button" key={m.id} className="chip strong" onClick={() => onLogin(m)}>{m.name} · Manager</button>
          ))}
          {EMPLOYEES.slice(0, 6).map((e) => (
            <button type="button" key={e.id} className="chip" onClick={() => onLogin(e)}>{e.name}</button>
          ))}
        </div>
        <details className="all-users">
          <summary>All {EMPLOYEES.length} employee usernames</summary>
          <p>{EMPLOYEES.map((e) => e.username).join(', ')}</p>
        </details>
      </form>
    </section>
  );
}
