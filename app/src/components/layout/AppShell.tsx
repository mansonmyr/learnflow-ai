import { NavLink, Outlet, useNavigate } from 'react-router-dom';

import { OfflineIndicator } from '../ui/OfflineIndicator';

import { useAuth } from '../../auth/AuthContext';
import { FocusProvider } from '../../focus/FocusProvider';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: '◧', end: true },
  { to: '/courses', label: 'My Courses', icon: '▦', end: false },
  { to: '/planner', label: 'ILMUtime', icon: '⧗', end: false },
  { to: '/focus', label: 'Focus Mode', icon: '◷', end: false },
  { to: '/settings', label: 'Settings', icon: '⚙', end: false },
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
    <FocusProvider>
      <div className="app-shell">
        <div className="app-ambient" aria-hidden="true" />

        {/* Desktop: floating glass sidebar. iPad: collapses into bottom glass bar. */}
        <nav className="glass-navigation app-sidebar" aria-label="Main navigation">
          <NavLink to="/" className="app-logo" aria-label="LearnFlow AI home">
            <img src="/favicon.svg" alt="" width="34" height="34" />
            <span className="app-logo-text">LearnFlow</span>
          </NavLink>

          <div className="app-sidebar-links">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `app-nav-link${isActive ? ' app-nav-link-active' : ''}`
                }
              >
                <span className="app-nav-icon" aria-hidden="true">{item.icon}</span>
                <span className="app-nav-label">{item.label}</span>
              </NavLink>
            ))}
          </div>

          <div className="app-sidebar-footer">
            <div className="app-user" title={displayName}>
              <span className="app-user-avatar" aria-hidden="true">
                {displayName.charAt(0).toUpperCase()}
              </span>
              <span className="app-user-name">{displayName}</span>
            </div>
            <button type="button" className="btn btn-ghost app-signout" onClick={handleSignOut}>
              Sign out
            </button>
          </div>
        </nav>

        <main className="app-main" id="main-content">
          <OfflineIndicator />
          <Outlet />
        </main>
      </div>
    </FocusProvider>
  );
}
