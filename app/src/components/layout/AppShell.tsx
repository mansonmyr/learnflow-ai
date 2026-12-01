import { NavLink, Outlet, useNavigate } from 'react-router-dom';

import { useAuth } from '../../auth/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/courses', label: 'My Courses', end: false },
  { to: '/planner', label: 'Study Planner', end: false },
  { to: '/focus', label: 'Focus Mode', end: false },
  { to: '/settings', label: 'Settings', end: false },
];

export function AppShell() {
  const { user, signOutUser } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await signOutUser();
    navigate('/signin', { replace: true });
  };

  const displayName = user?.displayName || user?.email || 'Learner';

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner">
          <NavLink to="/" className="app-logo" aria-label="LearnFlow AI home">
            <img src="/favicon.svg" alt="" width="32" height="32" />
            <span>LearnFlow AI</span>
          </NavLink>
          <nav className="app-nav" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `app-nav-link${isActive ? ' app-nav-link-active' : ''}`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="app-user">
            <span className="app-user-name" title={displayName}>
              {displayName}
            </span>
            <button type="button" className="btn btn-ghost" onClick={handleSignOut}>
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="app-main" id="main-content">
        <Outlet />
      </main>
      <footer className="app-footer">
        <p>
          LearnFlow AI · study planning workspace. Background timer accuracy and
          notifications depend on your browser.
        </p>
      </footer>
    </div>
  );
}
