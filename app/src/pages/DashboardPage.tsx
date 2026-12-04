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
      <header className="page-header page-header-actions">
        <div>
          <h1>{greeting}, {firstName}</h1>
          <p>Your study workspace at a glance.</p>
        </div>
        <div className="wizard-inline-actions">
          <a
            className="btn btn-secondary dashboard-github-btn"
            href="https://github.com/mansonmyr/learnflow-ai"
            target="_blank"
            rel="noreferrer noopener"
            aria-label="GitHub repository"
            title="GitHub repository"
          >
            <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" fill="currentColor">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
            </svg>
            GitHub
          </a>
        </div>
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
