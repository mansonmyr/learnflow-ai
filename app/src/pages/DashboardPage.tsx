import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import { DashboardClock } from '../components/dashboard/DashboardClock';
import { EmptyState } from '../components/ui/EmptyState';
import { computeInAppReminders, type InAppReminder, type StudyBlock } from '../domain/studyPlanner';
import { listCourses, type StoredCourse } from '../services/courseRepository';
import {
  listAllPlannerTasks,
  loadStudyBlocks,
  loadStudyPreferences,
} from '../services/plannerRepository';

export default function DashboardPage() {
  const { user } = useAuth();
  const firstName = (user?.displayName || user?.email || 'there').split(' ')[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const [courses, setCourses] = useState<StoredCourse[] | null>(null);
  const [nextBlock, setNextBlock] = useState<StudyBlock | null>(null);
  const [reminders, setReminders] = useState<InAppReminder[]>([]);
  const [timezone, setTimezone] = useState('Asia/Kuala_Lumpur');

  useEffect(() => {
    let cancelled = false;
    if (!user) return;
    Promise.all([
      listCourses(user.uid),
      loadStudyBlocks(user.uid),
      listAllPlannerTasks(user.uid),
      loadStudyPreferences(user.uid),
    ])
      .then(([loadedCourses, loadedBlocks, loadedTasks, prefs]) => {
        if (cancelled) return;
        setCourses(loadedCourses);
        const nowMs = Date.now();
        const upcoming = loadedBlocks.find(
          (b) => b.status === 'planned' && Date.parse(b.endAt) >= nowMs,
        );
        setNextBlock(upcoming ?? null);
        setTimezone(prefs.timezone);
        setReminders(
          computeInAppReminders({
            nowIso: new Date(nowMs).toISOString(),
            timezone: prefs.timezone,
            blocks: loadedBlocks,
            tasks: loadedTasks,
          }),
        );
      })
      .catch(() => {
        if (!cancelled) setCourses([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <section className="page">
      <header className="page-header">
        <h1>{greeting}, {firstName}</h1>
        <p>Your study workspace at a glance.</p>
      </header>

      <div className="dashboard-clock-row">
        <DashboardClock timezone={timezone} />
      </div>

      {reminders.length > 0 && (
        <div className="card" aria-label="Study reminders">
          <h2>Reminders</h2>
          <ul className="task-view-list">
            {reminders.slice(0, 4).map((r) => (
              <li key={r.id}>
                <span>
                  <strong>{r.title}</strong> — <span className="muted">{r.detail}</span>
                </span>
                <Link to={r.linkTo} className="link">Open</Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {courses !== null && courses.length === 0 && (
        <EmptyState
          title="No courses yet"
          message="Add your first course to start building a study plan. You can enter it manually, paste a syllabus, import a PDF outline, or import from GitHub."
          action={
            <Link to="/courses/new" className="btn btn-primary">
              Add a course
            </Link>
          }
        />
      )}

      <div className="dashboard-grid">
        <div className="card card-muted">
          <h2>Next study block</h2>
          {nextBlock ? (
            <>
              <p>
                <strong>{nextBlock.title}</strong> ({nextBlock.plannedMinutes} min on{' '}
                {nextBlock.localDate})
              </p>
              <Link to="/planner" className="btn btn-secondary">Open planner</Link>
            </>
          ) : (
            <>
              <p className="muted">Your next scheduled session will appear here once you have a plan.</p>
              <Link to="/planner" className="btn btn-secondary">Open planner</Link>
            </>
          )}
        </div>
        <div className="card card-muted">
          <h2>Focus Mode</h2>
          <p className="muted">Run a Pomodoro focus session, with or without a course.</p>
          <Link to="/focus" className="btn btn-secondary">Start a session</Link>
        </div>
        <div className="card card-muted">
          <h2>Active courses ({courses?.length ?? 0})</h2>
          {courses && courses.length > 0 ? (
            <ul className="task-view-list">
              {courses.slice(0, 3).map((c) => (
                <li key={c.id}>
                  <Link to={`/courses/${c.id}`}>{c.title}</Link>
                  <span className="muted">{c.provider ?? c.sourceType}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Courses you add will show progress here.</p>
          )}
          <Link to="/courses" className="btn btn-secondary" style={{ marginTop: '0.5rem' }}>
            My courses
          </Link>
        </div>
      </div>
    </section>
  );
}
