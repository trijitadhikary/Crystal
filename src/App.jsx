import { useEffect, useState } from 'react';
import Login from './components/Login.jsx';
import ManagerDashboard from './components/ManagerDashboard.jsx';
import EmployeeDashboard from './components/EmployeeDashboard.jsx';
import { findUser } from './lib/users.js';
import { backend } from './lib/store.js';

const SESSION_KEY = 'crystal.session';

export default function App() {
  const [user, setUser] = useState(() => {
    try { return findUser(sessionStorage.getItem(SESSION_KEY)) || null; } catch { return null; }
  });

  useEffect(() => {
    try { user ? sessionStorage.setItem(SESSION_KEY, user.username) : sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
  }, [user]);

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 2 4 9l8 13 8-13z" fill="currentColor" opacity=".9"/><path d="M4 9h16M12 2 9 9l3 13 3-13z" fill="none" stroke="var(--bg)" strokeWidth="1.2"/></svg>
          <span>Crystal <b>Check-ins</b></span>
        </div>
        {user && (
          <div className="who">
            <span className="who-name">{user.name}<small>{user.role === 'manager' ? 'Manager' : user.title}</small></span>
            <button className="btn ghost" onClick={() => setUser(null)}>Sign out</button>
          </div>
        )}
      </header>
      {backend === 'local' && (
        <div className="notice">Demo mode: Supabase isn't connected yet, so reviews are saved only in this browser.</div>
      )}
      <main>
        {!user && <Login onLogin={setUser} />}
        {user?.role === 'manager' && <ManagerDashboard manager={user} />}
        {user?.role === 'employee' && <EmployeeDashboard employee={user} />}
      </main>
    </div>
  );
}
