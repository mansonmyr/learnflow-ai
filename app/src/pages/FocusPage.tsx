/**
 * Focus Mode — Pomodoro workspace (directive §7–11).
 *
 * Timer: timestamp-derived remaining time; localStorage persistence across
 * refreshes; Firestore focusSessions for completed/partial segments
 * (honest actual-minutes accounting). Audio: procedural noise via
 * focusEngine.startAudio, started only by explicit user action, stopped on
 * pause/unmount/error.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '../auth/AuthContext';
import {
  CYCLES_BEFORE_LONG_BREAK,
  LONG_BREAK_DEFAULT_MIN,
  PRESETS,
  isExpired,
  isPaused,
  loadPersistedState,
  nextSegment,
  pause as pauseSegment,
  persistState,
  remainingMs,
  resume as resumeSegment,
  playChime,
  startSegment,
  type PomodoroState,
  type SessionKind,
} from '../lib/focusEngine';
import {
  deleteFocusSession,
  listAllPlannerTasks,
  loadFocusSessions,
  saveFocusSession,
  type StoredFocusSession,
} from '../services/plannerRepository';
import {
  enqueueSession,
  listEntries,
  syncPending,
  type OutboxEntry,
} from '../lib/focusOutbox';
import type { PlannerTask } from '../domain/studyPlanner';

function fmt(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

import { soundscapeIconSvg } from '../lib/soundscapeIcons';
import {
  SOUNDSCAPES,
  soundscapeById,
  startSoundscape,
  type SoundscapeHandle,
} from '../lib/soundscapes';

const KIND_LABELS: Record<SessionKind, string> = {
  focus: 'Focus',
  short_break: 'Short Break',
  long_break: 'Long Break',
};

export default function FocusPage() {
  const { user } = useAuth();
  const [tasks, setTasks] = useState<PlannerTask[]>([]);
  const [courses, setCourses] = useState<{ courseId: string; title: string }[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<string>('');
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');

  const [preset, setPreset] = useState<'classic' | 'extended' | 'custom'>('classic');
  const [customFocusMin, setCustomFocusMin] = useState(35);
  const [customBreakMin, setCustomBreakMin] = useState(8);
  const longBreakMin = LONG_BREAK_DEFAULT_MIN;

  const [state, setState] = useState<PomodoroState | null>(null);
  const [, forceTick] = useState(0);
  const [completionNotice, setCompletionNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<StoredFocusSession[]>([]);
  const [outbox, setOutbox] = useState<OutboxEntry[]>([]);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const [soundOn, setSoundOn] = useState(false);
  const [soundscapeId, setSoundscapeId] = useState('rain');
  const [volume, setVolume] = useState(0.35);
  const [muted, setMuted] = useState(false);
  const [autoStop, setAutoStop] = useState({ h: '', m: '', s: '' });
  const autoStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [autoStopRemainingMs, setAutoStopRemainingMs] = useState<number | null>(null);
  const autoStopDeadlineRef = useRef<number | null>(null);
  const audioRef = useRef<SoundscapeHandle | null>(null);

  const stateRef = useRef<PomodoroState | null>(null);
  stateRef.current = state;

  // Load tasks + sessions
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const [loadedTasks, loadedSessions] = await Promise.all([
          listAllPlannerTasks(user.uid),
          loadFocusSessions(user.uid),
        ]);
        if (cancelled) return;
        setTasks(loadedTasks.filter((t) => t.status !== 'completed'));
        setSessions(loadedSessions);
        const courseMap = new Map<string, string>();
        for (const t of loadedTasks) courseMap.set(t.courseId, t.courseTitle);
        setCourses([...courseMap.entries()].map(([courseId, title]) => ({ courseId, title })));
      } catch {
        if (!cancelled) setError('Could not load your courses and sessions.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const runSync = useCallback(async () => {
    if (!user) return;
    const { synced, timedOut } = await syncPending(
      user.uid,
      async (session) => saveFocusSession(user.uid, session),
    );
    if (synced.length > 0) {
      const loaded = await loadFocusSessions(user.uid);
      setSessions(loaded);
      setSyncNotice(`${synced.length} session record(s) synced to the cloud.`);
    } else if (timedOut.length > 0) {
      setSyncNotice(
        `${timedOut.length} session record(s) are saved locally — cloud confirmation not received yet. They will retry automatically.`,
      );
    }
    setOutbox(await listEntries(user.uid));
  }, [user]);

  const recordSession = useCallback((s: PomodoroState, status: 'completed' | 'abandoned', actualMinutes: number): Promise<void> => {
    if (!user || s.kind !== 'focus' || !s.sessionId) return Promise.resolve();
    const session: StoredFocusSession = {
      id: s.sessionId,
      courseId: s.courseId,
      courseTitle: s.courseTitle,
      taskTitle: s.taskTitle,
      startedAt: new Date(s.startedAt).toISOString(),
      endedAt: new Date().toISOString(),
      plannedMinutes: Math.round(s.plannedMs / 60_000),
      actualMinutes,
      status,
    };
    return enqueueSession(session, user.uid).then(() => runSync());
  }, [user, runSync]);

  // Restore a persisted active session (refresh survival) — only the
  // CURRENT user's timer and outbox entries (Phase 5D A1/A2).
  useEffect(() => {
    if (!user) return;
    const restored = loadPersistedState(user.uid);
    if (restored) setState(restored);
    // Outbox: pending records survive refresh; retry on load (owner-scoped)
    void listEntries(user.uid).then(setOutbox);
    void runSync();
  }, [runSync, user]);

  // Retry sync when back online or the tab becomes visible again
  useEffect(() => {
    const onOnline = () => void runSync();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void runSync();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [runSync]);

  // Tick loop: re-render ~4x/sec; remaining time is timestamp-derived.
  useEffect(() => {
    if (!state && autoStopRemainingMs === null) return;
    const t = setInterval(() => forceTick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [state, autoStopRemainingMs]);

  const persist = useCallback((s: PomodoroState | null) => {
    setState(s);
    if (user) persistState(s, user.uid);
  }, [user]);

  const handleDeleteSession = useCallback(async (id: string) => {
    if (!user) return;
    try {
      await deleteFocusSession(user.uid, id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch {
      setError('Could not delete the session record.');
    }
  }, [user]);

  const stopAudio = useCallback(() => {
    const handle = audioRef.current;
    audioRef.current = null;
    setSoundOn(false);
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (handle) void handle.stop();
  }, []);

  /** (Re)schedule the auto-stop countdown from the current h/m/s inputs.
   *  Starts counting the moment the values are keyed in, per the directive. */
  const scheduleAutoStop = useCallback(() => {
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    const totalMs =
      (Number(autoStop.h) || 0) * 3_600_000 +
      (Number(autoStop.m) || 0) * 60_000 +
      (Number(autoStop.s) || 0) * 1000;
    if (totalMs <= 0 || !soundOn) {
      autoStopDeadlineRef.current = null;
      setAutoStopRemainingMs(null);
      return;
    }
    autoStopDeadlineRef.current = Date.now() + totalMs;
    setAutoStopRemainingMs(totalMs);
    autoStopTimerRef.current = setTimeout(() => {
      stopAudio();
      autoStopDeadlineRef.current = null;
      setAutoStopRemainingMs(null);
      setCompletionNotice('Background sound auto-stopped — countdown reached zero.');
    }, totalMs);
  }, [autoStop.h, autoStop.m, autoStop.s, soundOn, stopAudio]);

  const autoStopTotal = useCallback((): number => {
    return (
      (Number(autoStop.h) || 0) * 3_600_000 +
      (Number(autoStop.m) || 0) * 60_000 +
      (Number(autoStop.s) || 0) * 1000
    );
  }, [autoStop.h, autoStop.m, autoStop.s]);

  const startAutoStop = useCallback(() => {
    if (!soundOn) return;
    scheduleAutoStop();
  }, [soundOn, scheduleAutoStop]);

  const cancelAutoStop = useCallback(() => {
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    autoStopDeadlineRef.current = null;
    setAutoStopRemainingMs(null);
  }, []);

  // Unmount: stop audio, persist state
  useEffect(() => {
    return () => {
      const handle = audioRef.current;
      audioRef.current = null;
      if (autoStopTimerRef.current) clearTimeout(autoStopTimerRef.current);
      if (handle) void handle.stop();
      if (user) persistState(stateRef.current, user.uid);
    };
  }, []);

  const selectedTask = useMemo(
    () => tasks.find((t) => t.id === selectedTaskId) ?? null,
    [tasks, selectedTaskId],
  );
  const courseTitle = useMemo(
    () => courses.find((c) => c.courseId === selectedCourse)?.title ?? null,
    [courses, selectedCourse],
  );

  const focusMinutes = preset === 'classic' ? PRESETS.classic.focusMin : preset === 'extended' ? PRESETS.extended.focusMin : customFocusMin;
  const breakMinutes = preset === 'classic' ? PRESETS.classic.shortBreakMin : preset === 'extended' ? PRESETS.extended.shortBreakMin : customBreakMin;

  const startFocus = () => {
    setError(null);
    const now = Date.now();
    const sessionId = `fs-${now}-${Math.random().toString(36).slice(2, 8)}`;
    const next = startSegment('focus', focusMinutes * 60_000, {
      courseId: selectedCourse || null,
      courseTitle,
      taskTitle: selectedTask?.title ?? null,
      completedFocusCycles: state?.completedFocusCycles ?? 0,
      sessionId,
    }, now);
    persist(next);
  };

  // Segment completion watcher
  useEffect(() => {
    if (!state || state.pausedAt !== null) return;
    if (!isExpired(state, Date.now())) return;
    (async () => {
      const now = Date.now();
      if (state.kind === 'focus') {
        if (soundOn && audioRef.current) {
          // Priority chime: BGM dips, bell rings in the same context, BGM resumes.
          void audioRef.current.chimeBell();
        } else {
          void playChime(volume);
        }
        await recordSession(state, 'completed', Math.round(state.plannedMs / 60_000));
        const next = nextSegment(state, longBreakMin);
        const plannedMs =
          next.kind === 'short_break' ? breakMinutes * 60_000 : next.plannedMs;
        setCompletionNotice(
          next.kind === 'long_break'
            ? `Great cycle ${next.completedFocusCycles} — take a long break (${longBreakMin} min).`
            : `Focus session complete — take a ${breakMinutes}-minute break.`,
        );
        persist(startSegment(next.kind, plannedMs, {
          courseId: state.courseId,
          courseTitle: state.courseTitle,
          taskTitle: state.taskTitle,
          completedFocusCycles: next.completedFocusCycles,
        }, now));
      } else {
        if (soundOn && audioRef.current) {
          // Priority chime: BGM dips, bell rings in the same context, BGM resumes.
          void audioRef.current.chimeBell();
        } else {
          void playChime(volume);
        }
        setCompletionNotice('Break finished — start another focus session when ready.');
        persist(null);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const handlePauseResume = () => {
    if (!state) return;
    const now = Date.now();
    persist(isPaused(state) ? resumeSegment(state, now) : pauseSegment(state, now));
  };

  const handleEnd = () => {
    if (!state) return;
    const now = Date.now();
    if (state.kind === 'focus') {
      const focused = Math.round(Math.max(0, state.plannedMs - remainingMs(state, now)) / 60_000);
      // Stop the timer FIRST (optimistic) — never leave the learner waiting
      // on a slow Firestore round-trip. The record write continues in the
      // background; if it fails, surface a non-blocking warning.
      const notice =
        focused > 0
          ? `Session ended early — ${focused} focused minute(s) recorded.`
          : 'Session ended before any focus time was recorded.';
      const snapshot = state;
      persist(null);
      setCompletionNotice(notice);
      void recordSession(snapshot, 'abandoned', focused).then(() => {
        setError(null);
      }).catch(() => setError('The session record could not be saved yet — it will not appear in history.'));
    } else {
      persist(null);
    }
  };

  const handleSkipBreak = () => {
    if (!state || state.kind === 'focus') return;
    setCompletionNotice(null);
    persist(null);
  };

  // Audio controls
  const toggleSound = async () => {
    if (soundOn) {
      stopAudio();
      return;
    }
    try {
      const handle = startSoundscape(soundscapeId, muted ? 0 : volume);
      audioRef.current = handle;
      setSoundOn(true);
      const totalMs =
        (Number(autoStop.h) || 0) * 3_600_000 +
        (Number(autoStop.m) || 0) * 60_000 +
        (Number(autoStop.s) || 0) * 1000;
      if (totalMs > 0) {
        if (autoStopTimerRef.current) clearTimeout(autoStopTimerRef.current);
        autoStopDeadlineRef.current = Date.now() + totalMs;
        setAutoStopRemainingMs(totalMs);
        autoStopTimerRef.current = setTimeout(() => {
          stopAudio();
          autoStopDeadlineRef.current = null;
          setAutoStopRemainingMs(null);
          setCompletionNotice('Background sound auto-stopped — countdown reached zero.');
        }, totalMs);
      }
    } catch {
      setError('Audio could not start in this browser.');
    }
  };

  useEffect(() => {
    audioRef.current?.setVolume(muted ? 0 : volume);
  }, [volume, muted]);

  useEffect(() => {
    // Switching soundscape while playing: restart with the new scene
    if (!soundOn) return;
    const old = audioRef.current;
    audioRef.current = null;
    if (old) void old.stop();
    (async () => {
      try {
        const handle = startSoundscape(soundscapeId, muted ? 0 : volume);
        audioRef.current = handle;
      } catch {
        setSoundOn(false);
        setError('Audio could not start in this browser.');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundscapeId]);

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
                disabled={state !== null || !selectedCourse}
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
              <button type="button" className="btn btn-primary" onClick={startFocus}>
                Start focus ({focusMinutes} min)
              </button>
            )}
            {state !== null && (
              <>
                <button type="button" className="btn btn-primary" onClick={handlePauseResume}>
                  {isPaused(state) ? 'Resume' : 'Pause'}
                </button>
                {state.kind !== 'focus' && (
                  <button type="button" className="btn btn-secondary" onClick={handleSkipBreak}>
                    Skip break
                  </button>
                )}
                <button type="button" className="btn btn-ghost" onClick={() => void handleEnd()}>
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
              <button type="button" className="btn btn-ghost" onClick={() => setMuted((m) => !m)}>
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
                    onChange={(e) => setAutoStop((p) => ({ ...p, h: e.target.value }))}
                    aria-label="Auto-stop hours"
                  />
                  <input
                    type="number"
                    min={0}
                    max={59}
                    placeholder="m"
                    value={autoStop.m}
                    onChange={(e) => setAutoStop((p) => ({ ...p, m: e.target.value }))}
                    aria-label="Auto-stop minutes"
                  />
                  <input
                    type="number"
                    min={0}
                    max={59}
                    placeholder="s"
                    value={autoStop.s}
                    onChange={(e) => setAutoStop((p) => ({ ...p, s: e.target.value }))}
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
                    onClick={() => void handleDeleteSession(s.id)}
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
