import { useEffect, useState } from 'react';
import Login from './components/Login.jsx';
import ManagerDashboard from './components/ManagerDashboard.jsx';
import EmployeeDashboard from './components/EmployeeDashboard.jsx';
import { errorMessage } from './lib/errors.js';
import { getProfile, signOut, supabase } from './lib/store.js';

export default function App() {
  const [auth, setAuth] = useState({ loading: true, user: null, error: '' });

  useEffect(() => {
    if (!supabase) {
      setAuth({ loading: false, user: null, error: 'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.' });
      return undefined;
    }

    let active = true;
    let requestId = 0;
    const resolveSession = (session) => {
      const currentRequest = ++requestId;
      if (!session) {
        setAuth({ loading: false, user: null, error: '' });
        return;
      }
      setAuth({ loading: true, user: null, error: '' });
      queueMicrotask(async () => {
        try {
          const user = await getProfile(session.user);
          if (active && currentRequest === requestId) setAuth({ loading: false, user, error: '' });
        } catch (error) {
          if (active && currentRequest === requestId) setAuth({ loading: false, user: null, error: errorMessage(error) });
        }
      });
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== 'TOKEN_REFRESHED' && event !== 'PASSWORD_RECOVERY') resolveSession(session);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleSignOut() {
    try {
      await signOut();
    } catch (error) {
      setAuth((state) => ({ ...state, error: errorMessage(error) }));
    }
  }

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 2 4 9l8 13 8-13z" fill="currentColor" opacity=".9"/><path d="M4 9h16M12 2 9 9l3 13 3-13z" fill="none" stroke="var(--bg)" strokeWidth="1.2"/></svg>
          <span>Crystal <b>Check-ins</b></span>
        </div>
        {auth.user && (
          <div className="who">
            <span className="who-name">{auth.user.name}<small>{auth.user.role === 'manager' ? 'Manager' : auth.user.title}</small></span>
            <button className="btn ghost" onClick={handleSignOut}>Sign out</button>
          </div>
        )}
      </header>
      {auth.error && (
        <div className="page error" role="alert">
          {auth.error}
          {!auth.user && supabase && <button className="btn small" onClick={handleSignOut}>Sign out</button>}
        </div>
      )}
      <main>
        {auth.loading && <p className="loading page">Checking your session…</p>}
        {!auth.loading && !auth.user && supabase && <Login />}
        {auth.user?.role === 'manager' && <ManagerDashboard manager={auth.user} />}
        {auth.user?.role === 'employee' && <EmployeeDashboard employee={auth.user} />}
      </main>
      <footer style={{ textAlign: 'center', padding: '16px 12px 24px', color: 'var(--muted)', fontSize: '13px' }}>
        Designed by Trijit Adhikary
      </footer>
    </div>
  );
}
