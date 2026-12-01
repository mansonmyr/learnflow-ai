import { Link } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import { EmptyState } from '../components/ui/EmptyState';

export default function DashboardPage() {
  const { user } = useAuth();
  const firstName = (user?.displayName || user?.email || 'there').split(' ')[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  return (
    <section className="page">
      <header className="page-header">
        <h1>{greeting}, {firstName}</h1>
        <p>Your study workspace at a glance.</p>
      </header>

      <EmptyState
        title="No courses yet"
        message="Add your first course to start building a study plan. You can enter it manually, paste a syllabus, or import a PDF outline."
        action={
          <Link to="/courses" className="btn btn-primary">
            Add a course
          </Link>
        }
      />

      <div className="dashboard-grid">
        <div className="card card-muted">
          <h2>Next study block</h2>
          <p className="muted">Your next scheduled session will appear here once you have a plan.</p>
          <Link to="/planner" className="btn btn-secondary">Open planner</Link>
        </div>
        <div className="card card-muted">
          <h2>Focus Mode</h2>
          <p className="muted">Run a Pomodoro focus session, with or without a course.</p>
          <Link to="/focus" className="btn btn-secondary">Start a session</Link>
        </div>
        <div className="card card-muted">
          <h2>Active courses</h2>
          <p className="muted">Courses you add will show progress here.</p>
          <Link to="/courses" className="btn btn-secondary">My courses</Link>
        </div>
      </div>
    </section>
  );
}
