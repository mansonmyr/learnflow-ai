import { useAuth } from '../auth/AuthContext';

export default function SettingsPage() {
  const { user } = useAuth();

  return (
    <section className="page">
      <header className="page-header">
        <h1>Settings</h1>
        <p>Account and study preferences.</p>
      </header>
      <div className="card">
        <h2>Account</h2>
        <dl className="detail-list">
          <div>
            <dt>Email</dt>
            <dd>{user?.email ?? '—'}</dd>
          </div>
          <div>
            <dt>Display name</dt>
            <dd>{user?.displayName || '—'}</dd>
          </div>
        </dl>
      </div>
      <div className="card card-muted">
        <h2>Study preferences</h2>
        <p className="muted">
          Timezone, weekly availability, block sizes and timer durations will be
          configurable here in the next phase.
        </p>
      </div>
    </section>
  );
}
