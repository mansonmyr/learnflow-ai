/**
 * Focus Mode — Pomodoro workspace UI (directive §7–11).
 *
 * Pure view layer: the Pomodoro engine and soundscape playback are owned by
 * FocusProvider at the app-shell level, so the timer and BGM keep running
 * when the learner navigates to other pages. Only the play/pause button and
 * the auto-stop countdown can stop the background sound.
 */

import { useEffect, useMemo, useState } from 'react';

import { useAuth } from '../auth/AuthContext';
import { listAllPlannerTasks } from '../services/plannerRepository';
import type { PlannerTask } from '../domain/studyPlanner';

import {
  CYCLES_BEFORE_LONG_BREAK,
  isPaused,
  remainingMs,
} from '../lib/focusEngine';
import { useFocus } from '../focus/FocusProvider';
import { soundscapeIconSvg } from '../lib/soundscapeIcons';
import { SOUNDSCAPES, soundscapeById } from '../lib/soundscapes';
import type { SessionKind } from '../lib/focusEngine';

const KIND_LABELS: Record<SessionKind, string> = {
  focus: 'Focus',
  short_break: 'Short Break',
  long_break: 'Long Break',
};

function fmt(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function FocusPage() {
  const focus = useFocus();
  const {
    state,
    preset,
    setPreset,
    customFocusMin,
    setCustomFocusMin,
    customBreakMin,
    setCustomBreakMin,
    focusMinutes,
    breakMinutes,
    longBreakMin,
    startFocus,
    pauseResume,
    endSession,
    skipBreak,
    completionNotice,
    soundOn,
    soundscapeId,
    setSoundscapeId,
    volume,
    setVolume,
    muted,
    toggleMuted,
    toggleSound,
    autoStop,
    setAutoStopField,
    autoStopRemainingMs,
    startAutoStop,
    cancelAutoStop,
    sessions,
    outbox,
    syncNotice,
    error,
    setError,
    deleteSession,
  } = focus;

  const { user } = useAuth();

  // Local re-render loop for the countdown display: the provider's tick
  // updates its own subtree, but the memoised context value doesn't change
  // on ticks, so the page needs its own heartbeat while a segment runs.
  const [, forceTick] = useState(0);
  useEffect(() => {
    if (!state || isPaused(state)) return;
    const t = setInterval(() => forceTick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [state]);

  // Page-local selection state (course/task) — feeds startFocus.
  const [selectedCourse, setSelectedCourse] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [tasks, setTasks] = useState<PlannerTask[]>([]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void listAllPlannerTasks(user.uid).then((loaded) => {
      if (!cancelled) setTasks(loaded.filter((t) => t.status !== 'completed'));
    }).catch(() => {
      // Course/task pickers just stay empty; timer still works.
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const courses = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tasks) map.set(t.courseId, t.courseTitle);
    return [...map.entries()].map(([courseId, title]) => ({ courseId, title }));
  }, [tasks]);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? null,
    [tasks, selectedTaskId],
  );

  const handleStartFocus = () => {
    startFocus({
      courseId: selectedCourse || null,
      courseTitle: courses.find((c) => c.courseId === selectedCourse)?.title ?? null,
      taskTitle: selectedTask?.title ?? null,
    });
  };

  const autoStopTotal = (): number =>
    (Number(autoStop.h) || 0) * 3_600_000 +
    (Number(autoStop.m) || 0) * 60_000 +
    (Number(autoStop.s) || 0) * 1000;

  const remaining = state ? remainingMs(state, Date.now()) : focusMinutes * 60_000;
  const progress = state ? 1 - remaining / state.plannedMs : 0;
  const cycles = state?.completedFocusCycles ?? 0;

  return (
    <section className="page focus-page">
      <header className="page-header">
        <h1>Focus Mode</h1>
        <p>Timestamp-accurate Pomodoro sessions linked to your courses.</p>
      </header>

      {error && (
        <div className="state state-notice" role="alert">
          <p>{error}</p>
          <button type="button" className="btn btn-ghost" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}
      {completionNotice && (
        <div className="state state-notice" role="status">
          <p>{completionNotice}</p>
        </div>
      )}

      <div className="focus-grid">
        <div className="card focus-main">
          <div className="field-grid">
            <label className="field">
              Course
              <select
                value={selectedCourse}
                onChange={(e) => { setSelectedCourse(e.target.value); setSelectedTaskId(''); }}
                disabled={state !== null}
              >
                <option value="">— none —</option>
                {courses.map((c) => (
                  <option key={c.courseId} value={c.courseId}>{c.title}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Lesson / task
              <select
                value={selectedTaskId}
                onChange={(e) => setSelectedTaskId(e.target.value)}
                disabled={state !== null || !selectedCourse || tasks.length === 0}
              >
                <option value="">— none —</option>
                {tasks.filter((t) => t.courseId === selectedCourse).map((t) => (
                  <option key={t.id} value={t.id}>{t.title}</option>
                ))}
              </select>
            </label>
          </div>

          <p className="focus-kind" aria-live="polite">
            {state ? KIND_LABELS[state.kind] : 'Focus'} {state && isPaused(state) ? '· paused' : ''}
          </p>
          <p className="focus-timer" role="timer" aria-label="Remaining time">{fmt(remaining)}</p>
          <div className="focus-progress" aria-hidden="true">
            <div className="focus-progress-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
          <p className="muted">
            Cycles completed: {cycles} · next long break after {CYCLES_BEFORE_LONG_BREAK} cycles
          </p>

          <div className="wizard-inline-actions focus-controls">
            {state === null && (
              <button type="button" className="btn btn-primary" onClick={handleStartFocus}>
                Start focus ({focusMinutes} min)
              </button>
            )}
            {state !== null && (
              <>
                <button type="button" className="btn btn-primary" onClick={pauseResume}>
                  {isPaused(state) ? 'Resume' : 'Pause'}
                </button>
                {state.kind !== 'focus' && (
                  <button type="button" className="btn btn-secondary" onClick={skipBreak}>
                    Skip break
                  </button>
                )}
                <button type="button" className="btn btn-ghost" onClick={endSession}>
                  End session
                </button>
              </>
            )}
          </div>

          <fieldset className="focus-presets" disabled={state !== null}>
            <legend>Presets</legend>
            <label><input type="radio" name="preset" checked={preset === 'classic'} onChange={() => setPreset('classic')} /> Classic Pomodoro (25/5)</label>
            <label><input type="radio" name="preset" checked={preset === 'extended'} onChange={() => setPreset('extended')} /> Extended Focus (50/10)</label>
            <label><input type="radio" name="preset" checked={preset === 'custom'} onChange={() => setPreset('custom')} /> Custom</label>
            {preset === 'custom' && (
              <span className="wizard-inline-actions">
                <label>Focus <input type="number" min={1} max={120} value={customFocusMin} onChange={(e) => setCustomFocusMin(Math.max(1, Number(e.target.value) || 1))} /> min</label>
                <label>Break <input type="number" min={1} max={30} value={customBreakMin} onChange={(e) => setCustomBreakMin(Math.max(1, Number(e.target.value) || 1))} /> min</label>
              </span>
            )}
          </fieldset>
          <p className="muted">
            The timer never marks lessons complete by itself — track progress in the planner.
            Long break default: {longBreakMin} minutes.
          </p>
        </div>

        <div className="card focus-secondary">
          <h2>Background sound</h2>
          <div className="focus-sound">
            <div className="focus-sound-grid" role="radiogroup" aria-label="Background soundscape">
              {SOUNDSCAPES.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  role="radio"
                  aria-checked={soundscapeId === sc.id}
                  title={`${sc.label} — ${sc.description}`}
                  className={`focus-sound-icon-btn${soundscapeId === sc.id ? ' focus-sound-selected' : ''}`}
                  onClick={() => setSoundscapeId(sc.id)}
                >
                  <span
                    className="focus-sound-icon"
                    aria-hidden="true"
                    dangerouslySetInnerHTML={{ __html: soundscapeIconSvg(sc) }}
                  />
                </button>
              ))}
            </div>
            <p className="focus-sound-current">
              {soundscapeById(soundscapeId)?.label}
              <span className="muted"> — {soundscapeById(soundscapeId)?.description}</span>
            </p>
            <div className="wizard-inline-actions focus-sound-controls">
              <button
                type="button"
                className="btn btn-secondary focus-sound-play"
                onClick={() => void toggleSound()}
                aria-label={soundOn ? 'Pause background sound' : 'Play background sound'}
                title={soundOn ? 'Pause background sound' : 'Play background sound'}
              >
                {soundOn ? (
                  <svg viewBox="0 0 24 24" className="focus-sound-play-icon" aria-hidden="true"><path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" /></svg>
                ) : (
                  <svg viewBox="0 0 24 24" className="focus-sound-play-icon" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="currentColor" /></svg>
                )}
              </button>
              <button type="button" className="btn btn-ghost" onClick={toggleMuted}>
                {muted ? 'Unmute' : 'Mute'}
              </button>
              <label className="field focus-volume">
                Volume
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(volume * 100)}
                  onChange={(e) => setVolume(Number(e.target.value) / 100)}
                />
              </label>
              <label className="field focus-auto-stop" title="Auto-stop: hours, minutes, seconds — press Start to begin the countdown">
                Auto-stop (hh mm ss)
                <span className="focus-auto-stop-inputs">
                  <input
                    type="number"
                    min={0}
                    max={23}
                    placeholder="h"
                    value={autoStop.h}
                    onChange={(e) => setAutoStopField('h', e.target.value)}
                    aria-label="Auto-stop hours"
                  />
                  <input
                    type="number"
                    min={0}
                    max={59}
                    placeholder="m"
                    value={autoStop.m}
                    onChange={(e) => setAutoStopField('m', e.target.value)}
                    aria-label="Auto-stop minutes"
                  />
                  <input
                    type="number"
                    min={0}
                    max={59}
                    placeholder="s"
                    value={autoStop.s}
                    onChange={(e) => setAutoStopField('s', e.target.value)}
                    aria-label="Auto-stop seconds"
                  />
                </span>
              </label>
              {soundOn && (
                autoStopRemainingMs !== null ? (
                  <button
                    type="button"
                    className="btn btn-ghost focus-auto-stop-cancel"
                    onClick={cancelAutoStop}
                    aria-label="Cancel auto-stop countdown"
                  >
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary focus-auto-stop-start"
                    onClick={startAutoStop}
                    disabled={autoStopTotal() <= 0}
                    aria-label="Start auto-stop countdown"
                  >
                    Start
                  </button>
                )
              )}
            </div>
            <p className="muted focus-auto-stop-countdown" aria-live="off">
              {autoStopRemainingMs !== null
                ? `Auto-stop countdown: ${fmt(autoStopRemainingMs)} remaining`
                : 'All soundscapes are generated locally in your browser — nothing is streamed, downloaded or recorded.'}
            </p>
          </div>

          <h2>Session history</h2>
          {syncNotice && <p className="muted" role="status">{syncNotice}</p>}
          {outbox.filter((e) => e.status !== 'synced').length > 0 && (
            <ul className="task-view-list" aria-label="Synchronisation queue">
              {outbox
                .filter((e) => e.status !== 'synced')
                .map((e) => (
                  <li key={e.session.id}>
                    <span>
                      <strong>{e.session.taskTitle ?? e.session.courseTitle ?? 'Focus'}</strong>{' '}
                      <span className="muted">· {e.session.actualMinutes} min</span>
                    </span>
                    <span className="chip">
                      {e.status === 'local_pending'
                        ? 'Saved locally — awaiting sync'
                        : e.status === 'syncing'
                          ? 'Synchronising…'
                          : 'Synchronisation failed — retry pending'}
                    </span>
                  </li>
                ))}
            </ul>
          )}
          {sessions.length > 0 && (
            <ul className="task-view-list">
              {sessions.map((s) => (
                <li key={s.id}>
                  <span>
                    <strong>{s.taskTitle ?? s.courseTitle ?? 'Focus'}</strong>{' '}
                    <span className="muted">
                      · {new Date(s.startedAt).toLocaleString()} · {s.actualMinutes} of {s.plannedMinutes} min · {s.status}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    aria-label={`Delete session from ${new Date(s.startedAt).toLocaleString()}`}
                    onClick={() => void deleteSession(s.id)}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
          {sessions.length === 0 && outbox.filter((e) => e.status !== 'synced').length === 0 ? (
            <p className="muted">No focus sessions recorded yet.</p>
          ) : (
            <ul className="task-view-list">
              {sessions.slice(0, 8).map((s) => (
                <li key={s.id}>
                  <span>
                    <strong>{s.taskTitle ?? s.courseTitle ?? 'Focus'}</strong>{' '}
                    <span className="muted">
                      · {new Date(s.startedAt).toLocaleString()} · {s.actualMinutes} of {s.plannedMinutes} min · {s.status}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
