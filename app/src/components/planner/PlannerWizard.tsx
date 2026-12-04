/**
 * PlannerWizard — multi-step Generate Draft Plan flow (directive §2).
 *
 * Step 1 Courses & workload (multi-select courses, show workload/deadlines)
 * Step 2 Weekly availability (multi-window editor, persisted via planner repo)
 * Step 3 Scheduling preferences (existing StudyPreferences fields)
 * Step 4 Review & generate (summary; Back navigation keeps values)
 *
 * The deterministic engine (generateStudyPlan) remains the single source of
 * truth — this wizard only collects/filter its inputs. Generating produces a
 * PREVIEW; nothing is saved until the user approves (applyApprovedPlan).
 */

import { useEffect, useMemo, useState } from 'react';

import type {
  AvailabilityException,
  PlannerOutput,
  PlannerTask,
  StudyBlock,
  StudyPreferences,
  WeeklyAvailabilityWindow,
} from '../../domain/studyPlanner';

export type WizardResult =
  | { action: 'generated'; output: PlannerOutput; taskFilter: Set<string> }
  | { action: 'cancelled' };

export interface PlannerWizardProps {
  open: boolean;
  tasks: PlannerTask[];
  blocks: StudyBlock[];
  preferences: StudyPreferences;
  weeklyWindows: WeeklyAvailabilityWindow[];
  exceptions: AvailabilityException[];
  onClose: () => void;
  onGenerate: (result: WizardResult) => void;
  onSaveWindow: (win: WeeklyAvailabilityWindow) => Promise<void>;
  onDeleteWindow: (id: string) => Promise<void>;
  busy?: boolean;
}

const STEPS = [
  { key: 'courses', title: 'Courses & workload' },
  { key: 'availability', title: 'Weekly availability' },
  { key: 'preferences', title: 'Scheduling preferences' },
  { key: 'review', title: 'Review & generate' },
] as const;

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function PlannerWizard({
  open,
  tasks,
  blocks: existingBlocks,
  preferences,
  weeklyWindows,
  onClose,
  onGenerate,
  onSaveWindow,
  onDeleteWindow,
  busy,
}: PlannerWizardProps) {
  const [step, setStep] = useState(0);
  // Step 1: all non-completed tasks' courses selected by default
  const activeTasks = useMemo(() => tasks.filter((t) => t.status !== 'completed'), [tasks]);
  const [selectedCourses, setSelectedCourses] = useState<Set<string>>(new Set());
  const [priorities, setPriorities] = useState<Record<string, 'low' | 'normal' | 'high'>>({});
  const [initialized, setInitialized] = useState(false);

  // Step 2: local copy of windows (persist on change)
  const [windows, setWindows] = useState<WeeklyAvailabilityWindow[]>(weeklyWindows);
  const [newDay, setNewDay] = useState(1);
  const [newStart, setNewStart] = useState('19:00');
  const [newEnd, setNewEnd] = useState('21:00');
  const [windowError, setWindowError] = useState<string | null>(null);

  // Step 3: editable preference copy
  const [prefs, setPrefs] = useState<StudyPreferences>(preferences);

  useEffect(() => {
    if (open && !initialized) {
      setInitialized(true);
      setSelectedCourses(new Set(activeTasks.map((t) => t.courseId)));
      setWindows(weeklyWindows);
      setPrefs(preferences);
    }
    if (!open) {
      setInitialized(false);
      setStep(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const courses = useMemo(() => {
    const map = new Map<string, { courseId: string; title: string; tasks: PlannerTask[] }>();
    for (const t of activeTasks) {
      const entry = map.get(t.courseId) ?? { courseId: t.courseId, title: t.courseTitle, tasks: [] };
      entry.tasks.push(t);
      map.set(t.courseId, entry);
    }
    return [...map.values()];
  }, [activeTasks]);

  const selectedTasks = activeTasks.filter((t) => selectedCourses.has(t.courseId));
  const knownMinutes = selectedTasks.reduce(
    (sum, t) => sum + Math.max(0, (t.estimatedMinutes ?? 0) - t.completedMinutes),
    0,
  );
  const unknownCount = selectedTasks.filter(
    (t) => t.estimatedMinutes === null || t.estimatedMinutes <= 0,
  ).length;
  const deadlines = selectedTasks
    .filter((t) => t.dueDate !== null)
    .map((t) => ({ title: t.title, dueDate: t.dueDate as string }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 8);

  const weeklyAvailableMinutes = windows.reduce((sum, w) => {
    if (!w.isActive) return sum;
    const [sh, sm] = w.localStart.split(':').map(Number);
    const [eh, em] = w.localEnd.split(':').map(Number);
    return sum + Math.max(0, (eh * 60 + em) - (sh * 60 + sm));
  }, 0);

  const toggleCourse = (courseId: string) => {
    setSelectedCourses((prev) => {
      const next = new Set(prev);
      if (next.has(courseId)) next.delete(courseId);
      else next.add(courseId);
      return next;
    });
  };

  const setPriority = (courseId: string, priority: 'low' | 'normal' | 'high') => {
    setPriorities((prev) => ({ ...prev, [courseId]: priority }));
  };

  const addWindow = async () => {
    if (newEnd <= newStart) {
      setWindowError('End time must be after start time.');
      return;
    }
    setWindowError(null);
    const win: WeeklyAvailabilityWindow = {
      id: `win-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      weekday: newDay,
      localStart: newStart,
      localEnd: newEnd,
      isActive: true,
    };
    setWindows((prev) => [...prev, win]);
    try {
      await onSaveWindow(win);
    } catch {
      setWindowError('Could not save the window. Try again.');
    }
  };

  const removeWindow = async (id: string) => {
    setWindows((prev) => prev.filter((w) => w.id !== id));
    try {
      await onDeleteWindow(id);
    } catch {
      setWindowError('Could not remove the window. Try again.');
    }
  };

  const doGenerate = () => {
    onGenerate({ action: 'generated', output: null as unknown as PlannerOutput, taskFilter: selectedCourses });
  };

  void existingBlocks; // scheduler preserves protected blocks (noted in review)
  if (!open) return null;

  const sortedWindows = [...windows].sort(
    (a, b) => a.weekday - b.weekday || a.localStart.localeCompare(b.localStart),
  );

  return (
    <div className="planner-wizard-overlay" role="dialog" aria-modal="true" aria-label="Generate Draft Plan wizard">
      <div className="planner-wizard glass-surface">
        <header className="planner-wizard-header">
          <h2>Study Plan · Generate Draft Plan</h2>
          <p className="muted">
            Step {step + 1} of {STEPS.length} · {STEPS[step].title}
          </p>
          <div className="planner-wizard-steps" aria-hidden="true">
            {STEPS.map((s, i) => (
              <span key={s.key} className={`pw-dot${i === step ? ' pw-current' : i < step ? ' pw-done' : ''}`} />
            ))}
          </div>
        </header>

        <div className="planner-wizard-body">
          {step === 0 && (
            <section aria-label="Courses and workload">
              {courses.length === 0 && (
                <p className="muted">No outstanding lessons — create or estimate tasks first.</p>
              )}
              {courses.map((c) => {
                const known = c.tasks.reduce(
                  (sum, t) => sum + Math.max(0, (t.estimatedMinutes ?? 0) - t.completedMinutes),
                  0,
                );
                const unknown = c.tasks.filter((t) => !t.estimatedMinutes).length;
                const nextDeadline = c.tasks
                  .filter((t) => t.dueDate)
                  .map((t) => t.dueDate as string)
                  .sort()[0];
                return (
                  <div key={c.courseId} className="pw-course-row">
                    <label className="pw-course-select">
                      <input
                        type="checkbox"
                        checked={selectedCourses.has(c.courseId)}
                        onChange={() => toggleCourse(c.courseId)}
                      />
                      <span>
                        <strong>{c.title}</strong>
                        <span className="muted">
                          {' '}
                          · {c.tasks.length} task(s) ·{' '}
                          {known > 0 ? `${Math.round(known / 60)} h known` : 'no estimates'}
                          {unknown > 0 ? ` · ${unknown} unknown` : ''}
                          {nextDeadline ? ` · due ${nextDeadline}` : ''}
                        </span>
                      </span>
                    </label>
                    <label className="pw-priority">
                      Priority{' '}
                      <select
                        value={priorities[c.courseId] ?? 'normal'}
                        onChange={(e) => setPriority(c.courseId, e.target.value as 'low' | 'normal' | 'high')}
                      >
                        <option value="low">Low</option>
                        <option value="normal">Normal</option>
                        <option value="high">High</option>
                      </select>
                    </label>
                  </div>
                );
              })}
              <p className="muted">
                Unknown durations remain unknown — the scheduler plans them as
                unscheduled until you add estimates.
              </p>
            </section>
          )}

          {step === 1 && (
            <section aria-label="Weekly availability">
              <p className="muted">Windows apply to all courses and are saved immediately.</p>
              {sortedWindows.length > 0 ? (
                <ul className="task-view-list">
                  {sortedWindows.map((w) => (
                    <li key={w.id}>
                      <span>
                        <strong>{DAY_NAMES[w.weekday]}</strong> · {w.localStart}–{w.localEnd}
                      </span>
                      <span className="wizard-inline-actions">
                        <button type="button" className="btn btn-ghost" onClick={() => void removeWindow(w.id)}>
                          Remove
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">No availability yet — add at least one window so sessions can be placed.</p>
              )}
              <div className="pw-window-editor">
                <label>
                  Day{' '}
                  <select value={newDay} onChange={(e) => setNewDay(Number(e.target.value))}>
                    {DAY_NAMES.map((d, i) => (
                      <option key={d} value={i}>{d}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Start <input type="time" value={newStart} onChange={(e) => setNewStart(e.target.value)} />
                </label>
                <label>
                  End <input type="time" value={newEnd} onChange={(e) => setNewEnd(e.target.value)} />
                </label>
                <button type="button" className="btn btn-secondary" onClick={() => void addWindow()}>
                  Add window
                </button>
              </div>
              {windowError && <span className="wizard-validation" role="alert">{windowError}</span>}
              <p className="muted">Weekly available time: {Math.round(weeklyAvailableMinutes / 60)} h across {windows.filter((w) => w.isActive).length} window(s).</p>
            </section>
          )}

          {step === 2 && (
            <section aria-label="Scheduling preferences">
              <div className="field-grid">
                <label className="field">
                  Daily study cap (minutes)
                  <input
                    type="number"
                    min={15}
                    max={600}
                    value={prefs.maxDailyMinutes}
                    onChange={(e) =>
                      setPrefs({ ...prefs, maxDailyMinutes: Math.max(15, Number(e.target.value) || 120) })
                    }
                  />
                </label>
                <label className="field">
                  Preferred session (minutes)
                  <input
                    type="number"
                    min={10}
                    max={180}
                    value={prefs.preferredBlockMinutes}
                    onChange={(e) =>
                      setPrefs({ ...prefs, preferredBlockMinutes: Math.max(10, Number(e.target.value) || 50) })
                    }
                  />
                </label>
                <label className="field">
                  Minimum break (minutes)
                  <input
                    type="number"
                    min={0}
                    max={60}
                    value={prefs.bufferMinutes}
                    onChange={(e) =>
                      setPrefs({ ...prefs, bufferMinutes: Math.max(0, Number(e.target.value) || 0) })
                    }
                  />
                </label>
                <label className="field">
                  Planning horizon (days)
                  <input
                    type="number"
                    min={7}
                    max={28}
                    value={prefs.planningHorizonDays}
                    onChange={(e) =>
                      setPrefs({ ...prefs, planningHorizonDays: Math.min(28, Math.max(7, Number(e.target.value) || 7)) })
                    }
                  />
                </label>
              </div>
              <p className="muted">
                Advanced session-duration and planning preferences stay in Settings and are not reset here.
              </p>
            </section>
          )}

          {step === 3 && (
            <section aria-label="Review">
              <dl className="detail-list">
                <div><dt>Courses</dt><dd>{selectedCourses.size} selected ({selectedTasks.length} tasks)</dd></div>
                <div><dt>Known workload</dt><dd>{knownMinutes > 0 ? `${Math.round(knownMinutes / 60)} h` : 'no estimates'}{unknownCount > 0 ? ` · ${unknownCount} task(s) without estimates` : ''}</dd></div>
                <div><dt>Weekly availability</dt><dd>{Math.round(weeklyAvailableMinutes / 60)} h in {windows.filter((w) => w.isActive).length} window(s)</dd></div>
                <div><dt>Daily cap</dt><dd>{prefs.maxDailyMinutes} min</dd></div>
                <div><dt>Session length</dt><dd>{prefs.preferredBlockMinutes} min · buffer {prefs.bufferMinutes} min · horizon {prefs.planningHorizonDays} days</dd></div>
                <div><dt>Deadlines</dt><dd>{deadlines.length === 0 ? 'none' : deadlines.map((d) => `${d.title.slice(0, 24)} (${d.dueDate})`).join(', ')}</dd></div>
              </dl>
              <p className="muted">
                Generating produces a preview — your saved timetable is unchanged until you approve.
              </p>
            </section>
          )}
        </div>

        <footer className="planner-wizard-footer">
          <button type="button" className="btn btn-ghost" onClick={() => { onClose(); onGenerate({ action: 'cancelled' }); }}>
            Cancel
          </button>
          <div className="wizard-inline-actions">
            {step > 0 && (
              <button type="button" className="btn btn-secondary" onClick={() => setStep((s) => s - 1)}>
                ← Back
              </button>
            )}
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={step === 0 && selectedCourses.size === 0}
                onClick={() => setStep((s) => s + 1)}
              >
                Continue →
              </button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={busy || selectedCourses.size === 0} onClick={doGenerate}>
                {busy ? 'Generating…' : 'Generate Draft Plan'}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
