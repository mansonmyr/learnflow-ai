import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import {
  completeGoogleRedirectIfPending,
  describeAuthError,
  registerWithEmail,
  signInWithEmail,
  signInWithGoogle,
} from '../auth/authService';

type Mode = 'signin' | 'register';

export default function SignInPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Consume a pending Google redirect result when returning from accounts.google.com.
  useEffect(() => {
    let cancelled = false;
    completeGoogleRedirectIfPending()
      .then((returnedUser) => {
        if (!cancelled && returnedUser) {
          navigate(from, { replace: true });
        }
      })
      .catch((err) => {
        if (!cancelled) setError(describeAuthError(err));
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, from]);

  if (user) {
    navigate(from, { replace: true });
  }

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'register') {
        await registerWithEmail(email, password, displayName);
      } else {
        await signInWithEmail(email, password);
      }
      navigate(from, { replace: true });
    } catch (err) {
      setError(describeAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await signInWithGoogle();
      // Popup path resolves here; redirect path navigates away and back.
      navigate(from, { replace: true });
    } catch (err) {
      setError(describeAuthError(err));
      setBusy(false);
    }
  };

  return (
    <div className="signin-page">
      <div className="signin-card">
        <div className="signin-hero">
          <img src="/favicon.svg" alt="" width={64} height={64} className="signin-hero-logo" />
          <p className="signin-hero-eyebrow">MINUORA</p>
          <p className="signin-hero-kicker">YOUR PERSONAL LEARNING WORKSPACE</p>
          <h1 className="signin-hero-headline">Make room for what you want to learn.</h1>
          <p className="signin-hero-sub">Your courses. Your available time. Your progress.</p>
          <hr className="signin-hero-rule" />
          <p className="signin-hero-foot">Turn online courses into a realistic learning schedule.</p>
        </div>

        <div className="signin-form-col">
          <form onSubmit={handleSubmit} noValidate>
          {mode === 'register' && (
            <div className="field">
              <label htmlFor="displayName">Name (optional)</label>
              <input
                id="displayName"
                type="text"
                autoComplete="name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
          )}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {notice && (
            <p className="form-notice" role="status">
              {notice}
            </p>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {mode === 'register' ? 'Create account' : 'Sign in'}
          </button>
          </form>

          <div className="signin-divider">
            <span>or</span>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={handleGoogle}
            disabled={busy}
          >
            Continue with Google
          </button>

          <p className="signin-switch">
            {mode === 'signin' ? (
              <>
                New to MINUORA?{' '}
                <button type="button" className="link" onClick={() => switchMode('register')}>
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button type="button" className="link" onClick={() => switchMode('signin')}>
                  Sign in
                </button>
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
