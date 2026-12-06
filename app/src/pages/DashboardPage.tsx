import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';

import { useAuth } from '../auth/AuthContext';
import { applyTheme, getStoredTheme, type ThemeChoice } from '../theme/themeController';
import { DashboardClock } from '../components/dashboard/DashboardClock';
import { EmptyState } from '../components/ui/EmptyState';
import { computeInAppReminders, type InAppReminder, type PlannerTask, type StudyBlock } from '../domain/studyPlanner';
import { listCourses, type StoredCourse } from '../services/courseRepository';
import {
  listAllPlannerTasks,
  loadStudyBlocks,
  loadStudyPreferences,
} from '../services/plannerRepository';

/** Brief day-context line under the welcome heading (real clock, no copy fluff). */
function dayContext(timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: timezone,
    }).format(new Date());
  } catch {
    return new Date().toDateString();
  }
}

export default function DashboardPage() {
  const { user } = useAuth();
  const firstName = (user?.displayName || user?.email || 'there').split(' ')[0];
  const [theme, setTheme] = useState<ThemeChoice>(() => getStoredTheme());

  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [courses, setCourses] = useState<StoredCourse[]>([]);
  const [tasks, setTasks] = useState<PlannerTask[]>([]);
  const [blocks, setBlocks] = useState<StudyBlock[]>([]);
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
        setTasks(loadedTasks);
        setBlocks(loadedBlocks);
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
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  /* Learning overview — every figure derived from real records, nothing fabricated. */
  const overview = useMemo(() => {
    const nowMs = Date.now();
    const activeCourses = courses.filter((c) => c.importStatus === 'confirmed').length;
    const plannedSessions = blocks.filter(
      (b) => b.status === 'planned' && Date.parse(b.startAt) >= nowMs,
    ).length;
    const completedSessions = blocks.filter((b) => b.status === 'completed').length;
    const completedCount = blocks
      .filter((b) => b.status === 'completed')
      .reduce((sum, b) => sum + (b.actualMinutes ?? b.plannedMinutes), 0);
    const overdue = tasks.filter(
      (t) =>
        t.status !== 'completed' &&
        t.dueDate !== null &&
        Date.parse(`${t.dueDate}T23:59:59`) < nowMs,
    ).length;
    return { activeCourses, plannedSessions, completedSessions, completedCount, overdue };
  }, [courses, blocks, tasks]);

  /* Upcoming deadlines from real task due dates (next 7 days). */
  const upcomingDeadlines = useMemo(() => {
    const nowMs = Date.now();
    const horizon = nowMs + 7 * 86_400_000;
    return tasks
      .filter(
        (t) =>
          t.status !== 'completed' &&
          t.dueDate !== null &&
          Date.parse(`${t.dueDate}T23:59:59`) >= nowMs &&
          Date.parse(`${t.dueDate}T23:59:59`) <= horizon,
      )
      .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
      .slice(0, 4);
  }, [tasks]);

  /* Next actionable task per active course (course activity section). */
  const courseActivity = useMemo(() => {
    return courses
      .filter((c) => c.importStatus === 'confirmed')
      .slice(0, 4)
      .map((c) => {
        const courseTasks = tasks.filter((t) => t.courseId === c.id);
        const done = courseTasks.filter((t) => t.status === 'completed').length;
        const next =
          courseTasks
            .filter((t) => t.status !== 'completed')
            .sort((a, b) => a.sortOrder - b.sortOrder)[0] ?? null;
        return { course: c, total: courseTasks.length, done, next };
      });
  }, [courses, tasks]);

  /* Weekly overview: planned/completed minutes per day for the current week (Mon-based). */
  const weekDays = useMemo(() => {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: timezone,
    });
    const todayStr = fmt.format(new Date());
    const base = new Date(`${todayStr}T12:00:00`);
    const mondayOffset = (base.getDay() + 6) % 7;
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() - mondayOffset + i);
      const key = fmt.format(d);
      const dayBlocks = blocks.filter((b) => b.localDate === key);
      return {
        key,
        label: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i],
        isToday: key === todayStr,
        plannedMin: dayBlocks
          .filter((b) => b.status === 'planned')
          .reduce((s, b) => s + b.plannedMinutes, 0),
        doneMin: dayBlocks
          .filter((b) => b.status === 'completed')
          .reduce((s, b) => s + (b.actualMinutes ?? b.plannedMinutes), 0),
      };
    });
  }, [blocks, timezone]);

  const weekMax = Math.max(1, ...weekDays.map((d) => Math.max(d.plannedMin, d.doneMin)));
  const nextTask = tasks.find((t) => t.id === nextBlock?.taskId) ?? null;
  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme);
    setTheme(nextTheme);
  };

  return (
    <section className="page">
      <header className="page-header page-header-actions">
        <div>
          <h1>Make a little room for learning today, {firstName}.</h1>
          <p className="muted" style={{ margin: 0 }}>{dayContext(timezone)} · {timezone}</p>
        </div>
        <div className="wizard-inline-actions">
          <button
            type="button"
            className="btn btn-secondary dashboard-theme-toggle"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            aria-pressed={theme === 'dark'}
          >
            {theme === 'dark' ? (
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z" /></svg>
            )}
          </button>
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

      {loadFailed && (
        <div className="card" role="alert">
          <p className="muted" style={{ margin: 0 }}>
            Learning data could not be loaded. Check your connection and reload the page.
          </p>
        </div>
      )}

      {!loadFailed && !loaded && (
        <div className="card" aria-busy="true" aria-live="polite">
          <p className="muted" style={{ margin: 0 }}>Loading your workspace…</p>
        </div>
      )}

      {loaded && !loadFailed && (
        <>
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

          {courses.length === 0 ? (
            <EmptyState
              title="No courses yet"
              message="Add your first course to start building a study plan. You can enter it manually, paste a syllabus, import a PDF outline, or import from GitHub."
              action={
                <Link to="/courses/new" className="btn btn-primary">
                  Add a course
                </Link>
              }
            />
          ) : (
            <>
              {/* B. Next learning session — the most prominent component. */}
              <div className="card dash-next-session" aria-labelledby="dash-next-heading">
                <h2 id="dash-next-heading">Next learning session</h2>
                {nextBlock ? (
                  <div className="dash-next-body">
                    <div className="dash-next-main">
                      <p className="dash-next-title">{nextBlock.title}</p>
                      <p className="muted" style={{ margin: 0 }}>
                        {nextBlock.courseTitle ?? ''}
                      </p>
                      <p style={{ margin: '0.4rem 0 0' }}>
                        <strong>
                          {new Intl.DateTimeFormat('en-GB', {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                            timeZone: timezone,
                          }).format(Date.parse(nextBlock.startAt))}
                        </strong>
                        {' · '}
                        {new Intl.DateTimeFormat('en-GB', {
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: timezone,
                        }).format(Date.parse(nextBlock.startAt))}
                        {' – '}
                        {new Intl.DateTimeFormat('en-GB', {
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: timezone,
                        }).format(Date.parse(nextBlock.endAt))}
                        {' · '}
                        {nextBlock.plannedMinutes} min
                        {nextTask && (
                          <span className="muted"> · task {nextTask.status.replace('_', ' ')}</span>
                        )}
                      </p>
                    </div>
                    <div className="dash-next-actions">
                      <Link to="/focus" className="btn btn-accent">Enter Focus Mode</Link>
                      <Link to="/planner" className="btn btn-secondary">Open Study Plan</Link>
                    </div>
                  </div>
                ) : (
                  <div className="dash-next-body">
                    <p className="muted" style={{ margin: 0 }}>
                      No session is scheduled. Generate a plan to reclaim your available time.
                    </p>
                    <div className="dash-next-actions">
                      <Link to="/planner" className="btn btn-primary">Open Study Plan</Link>
                    </div>
                  </div>
                )}
              </div>

              {/* C. Learning overview — compact real-data cards. */}
              <div className="dash-overview-grid">
                <div className="card dash-stat">
                  <p className="dash-stat-value">{overview.activeCourses}</p>
                  <p className="dash-stat-label">Active courses</p>
                </div>
                <div className="card dash-stat">
                  <p className="dash-stat-value">{overview.plannedSessions}</p>
                  <p className="dash-stat-label">Planned sessions</p>
                </div>
                <div className="card dash-stat">
                  <p className="dash-stat-value">{overview.completedSessions}</p>
                  <p className="dash-stat-label">Completed sessions</p>
                </div>
                <div className="card dash-stat">
                  <p className="dash-stat-value">{overview.overdue}</p>
                  <p className="dash-stat-label">Overdue tasks</p>
                </div>
              </div>

              {/* D. Weekly overview + E. upcoming deadlines, side by side. */}
              <div className="dash-mid-grid">
                <div className="card" aria-labelledby="dash-week-heading">
                  <h2 id="dash-week-heading">This week</h2>
                  <div className="dash-week" role="img" aria-label="Planned and completed minutes per day this week">
                    {weekDays.map((d) => (
                      <div key={d.key} className={`dash-week-col${d.isToday ? ' dash-week-today' : ''}`}>
                        <div className="dash-week-bars">
                          {d.doneMin > 0 && (
                            <div
                              className="dash-week-bar dash-week-done"
                              style={{ height: `${Math.round((d.doneMin / weekMax) * 56)}px` }}
                              title={`${d.doneMin} min completed`}
                            />
                          )}
                          {d.plannedMin > 0 && (
                            <div
                              className="dash-week-bar dash-week-planned"
                              style={{ height: `${Math.round((d.plannedMin / weekMax) * 56)}px` }}
                              title={`${d.plannedMin} min planned`}
                            />
                          )}
                          {d.plannedMin === 0 && d.doneMin === 0 && <div className="dash-week-bar dash-week-empty" style={{ height: '4px' }} />}
                        </div>
                        <span className="dash-week-label">{d.label}</span>
                      </div>
                    ))}
                  </div>
                  <p className="muted" style={{ fontSize: '0.85rem', margin: '0.5rem 0 0' }}>
                    Persimmon = planned · sage = completed
                  </p>
                  <Link to="/planner" className="link">Open the full Study Plan</Link>
                </div>
                <div className="card" aria-labelledby="dash-deadlines-heading">
                  <h2 id="dash-deadlines-heading">Upcoming deadlines</h2>
                  {upcomingDeadlines.length === 0 ? (
                    <p className="muted">No task deadlines in the next 7 days.</p>
                  ) : (
                    <ul className="task-view-list">
                      {upcomingDeadlines.map((t) => (
                        <li key={t.id}>
                          <span>
                            <Link to={`/courses/${t.courseId}`}>{t.title}</Link>
                            <span className="muted"> · due {t.dueDate}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* E. Course activity — next action per course. */}
              <div className="card" aria-labelledby="dash-courses-heading">
                <h2 id="dash-courses-heading">Course activity</h2>
                <ul className="task-view-list">
                  {courseActivity.map(({ course, total, done, next }) => (
                    <li key={course.id}>
                      <span>
                        <Link to={`/courses/${course.id}`}>{course.title}</Link>
                        <span className="muted">
                          {' '}· {done}/{total} tasks done
                          {next ? ` · next: ${next.title}` : ' · all tasks done'}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
                <Link to="/courses" className="btn btn-secondary" style={{ marginTop: '0.5rem' }}>
                  All courses
                </Link>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
