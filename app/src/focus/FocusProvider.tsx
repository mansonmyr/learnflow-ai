/**
 * FocusProvider — app-scoped owner of the Pomodoro engine and the
 * soundscape playback (Phase 5D).
 *
 * Mounted once inside the authenticated shell, OUTSIDE the router outlet,
 * so navigating between pages (My Courses, Study Plan, …) never unmounts the
 * timer watcher or tears down the background audio. Only the explicit
 * play/pause button and the auto-stop countdown may stop the BGM.
 *
 * FocusPage is a pure UI consumer of this context.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useAuth } from '../auth/AuthContext';
import {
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
} from '../lib/focusEngine';
import {
  enqueueSession,
  listEntries,
  syncPending,
  type OutboxEntry,
} from '../lib/focusOutbox';
import {
  deleteFocusSession,
  loadFocusSessions,
  saveFocusSession,
  type StoredFocusSession,
} from '../services/plannerRepository';
import { startSoundscape, type SoundscapeHandle } from '../lib/soundscapes';
import { countRadioPlay, type RadioStation } from '../lib/radioDirectory';
import type { PlannerTask } from '../domain/studyPlanner';

interface FocusContextValue {
  // Timer
  state: PomodoroState | null;
  preset: 'classic' | 'extended' | 'custom';
  setPreset: (p: 'classic' | 'extended' | 'custom') => void;
  customFocusMin: number;
  setCustomFocusMin: (n: number) => void;
  customBreakMin: number;
  setCustomBreakMin: (n: number) => void;
  focusMinutes: number;
  breakMinutes: number;
  longBreakMin: number;
  startFocus: (ctx: { courseId: string | null; courseTitle: string | null; taskTitle: string | null }) => void;
  pauseResume: () => void;
  endSession: () => void;
  skipBreak: () => void;
  completionNotice: string | null;
  dismissCompletionNotice: () => void;
  // Audio
  soundOn: boolean;
  soundscapeId: string;
  setSoundscapeId: (id: string) => void;
  volume: number;
  setVolume: (v: number) => void;
  muted: boolean;
  toggleMuted: () => void;
  toggleSound: () => Promise<void>;
  radioOn: boolean;
  radioStation: RadioStation | null;
  playRadioStation: (station: RadioStation) => Promise<void>;
  stopAudio: () => void;
  // Auto-stop
  autoStop: { h: string; m: string; s: string };
  setAutoStopField: (field: 'h' | 'm' | 's', value: string) => void;
  autoStopRemainingMs: number | null;
  startAutoStop: () => void;
  cancelAutoStop: () => void;
  // History / sync
  sessions: StoredFocusSession[];
  outbox: OutboxEntry[];
  syncNotice: string | null;
  error: string | null;
  setError: (msg: string | null) => void;
  deleteSession: (id: string) => Promise<void>;
}

const FocusContext = createContext<FocusContextValue | null>(null);

export function useFocus(): FocusContextValue {
  const value = useContext(FocusContext);
  if (!value) throw new Error('useFocus must be used within FocusProvider');
  return value;
}

export function FocusProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();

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
  const [radioOn, setRadioOn] = useState(false);
  const [radioStation, setRadioStation] = useState<RadioStation | null>(null);
  const [soundscapeId, setSoundscapeId] = useState('rain');
  const [volume, setVolume] = useState(0.35);
  const [muted, setMuted] = useState(false);
  const [autoStop, setAutoStop] = useState({ h: '', m: '', s: '' });
  const autoStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [autoStopRemainingMs, setAutoStopRemainingMs] = useState<number | null>(null);
  const autoStopDeadlineRef = useRef<number | null>(null);
  const audioRef = useRef<SoundscapeHandle | null>(null);
  const radioAudioRef = useRef<HTMLAudioElement | null>(null);
  const radioAttemptRef = useRef(0);
  const audioActiveRef = useRef(false);

  const stateRef = useRef<PomodoroState | null>(null);
  stateRef.current = state;

  // Load session history
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const loaded = await loadFocusSessions(user.uid);
        if (!cancelled) setSessions(loaded);
      } catch {
        if (!cancelled) setError('Could not load your focus session history.');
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
    radioAttemptRef.current += 1;
    const handle = audioRef.current;
    audioRef.current = null;
    const radio = radioAudioRef.current;
    radioAudioRef.current = null;
    audioActiveRef.current = false;
    setSoundOn(false);
    setRadioOn(false);
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    if (handle) void handle.stop();
    if (radio) {
      radio.pause();
      radio.removeAttribute('src');
      radio.load();
    }
  }, []);

  /** (Re)schedule the auto-stop countdown from the current h/m/s inputs. */
  const scheduleAutoStop = useCallback(() => {
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    const totalMs = autoStopTotalMsRef.current();
    if (totalMs <= 0 || !audioActiveRef.current) {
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
  }, [stopAudio]);

  const autoStopTotalMsRef = useRef<() => number>(() => 0);
  autoStopTotalMsRef.current = () =>
    (Number(autoStop.h) || 0) * 3_600_000 +
    (Number(autoStop.m) || 0) * 60_000 +
    (Number(autoStop.s) || 0) * 1000;

  const startAutoStop = useCallback(() => {
    if (!audioActiveRef.current) return;
    scheduleAutoStop();
  }, [scheduleAutoStop]);

  const cancelAutoStop = useCallback(() => {
    if (autoStopTimerRef.current) {
      clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
    autoStopDeadlineRef.current = null;
    setAutoStopRemainingMs(null);
  }, []);

  // The provider unmounts only on sign-out / app teardown: stop audio and
  // persist the timer so nothing is left ringing without an owner.
  useEffect(() => {
    return () => {
      const handle = audioRef.current;
      audioRef.current = null;
      const radio = radioAudioRef.current;
      radioAudioRef.current = null;
      if (autoStopTimerRef.current) clearTimeout(autoStopTimerRef.current);
      if (handle) void handle.stop();
      if (radio) radio.pause();
      if (user) persistState(stateRef.current, user.uid);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const focusMinutes = preset === 'classic' ? PRESETS.classic.focusMin : preset === 'extended' ? PRESETS.extended.focusMin : customFocusMin;
  const breakMinutes = preset === 'classic' ? PRESETS.classic.shortBreakMin : preset === 'extended' ? PRESETS.extended.shortBreakMin : customBreakMin;

  const startFocus = useCallback((ctx: { courseId: string | null; courseTitle: string | null; taskTitle: string | null }) => {
    setError(null);
    const now = Date.now();
    const sessionId = `fs-${now}-${Math.random().toString(36).slice(2, 8)}`;
    const next = startSegment('focus', focusMinutes * 60_000, {
      courseId: ctx.courseId,
      courseTitle: ctx.courseTitle,
      taskTitle: ctx.taskTitle,
      completedFocusCycles: stateRef.current?.completedFocusCycles ?? 0,
      sessionId,
    }, now);
    persist(next);
  }, [focusMinutes, persist]);

  // Segment completion watcher — polled on the tick loop, because expiry
  // does not change `state` identity (a dep on [state] would only fire on
  // the NEXT user action, never at the moment the countdown reaches zero).
  // Lives here so a Pomodoro transition fires even while the learner is
  // browsing another page.
  const breakMinutesRef = useRef(breakMinutes);
  breakMinutesRef.current = breakMinutes;
  const longBreakMinRef = useRef(longBreakMin);
  longBreakMinRef.current = longBreakMin;
  const advancingRef = useRef(false);
  const soundOnRef = useRef(soundOn);
  soundOnRef.current = soundOn;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  useEffect(() => {
    const advance = async () => {
      const s = stateRef.current;
      if (!s || s.pausedAt !== null || advancingRef.current) return;
      if (!isExpired(s, Date.now())) return;
      advancingRef.current = true;
      try {
        const now = Date.now();
        if (soundOnRef.current && audioRef.current) {
          // Priority chime: BGM dips, bell rings in the same context, BGM resumes.
          void audioRef.current.chimeBell();
        } else {
          void playChime(volumeRef.current);
        }
        if (s.kind === 'focus') {
          await recordSession(s, 'completed', Math.round(s.plannedMs / 60_000));
          const next = nextSegment(s, longBreakMinRef.current);
          const plannedMs =
            next.kind === 'short_break' ? breakMinutesRef.current * 60_000 : next.plannedMs;
          setCompletionNotice(
            next.kind === 'long_break'
              ? `Great cycle ${next.completedFocusCycles} — take a long break (${longBreakMinRef.current} min).`
              : `Focus session complete — take a ${breakMinutesRef.current}-minute break.`,
          );
          persist(startSegment(next.kind, plannedMs, {
            courseId: s.courseId,
            courseTitle: s.courseTitle,
            taskTitle: s.taskTitle,
            completedFocusCycles: next.completedFocusCycles,
          }, now));
        } else {
          setCompletionNotice('Break finished — start another focus session when ready.');
          persist(null);
        }
      } finally {
        advancingRef.current = false;
      }
    };
    const t = setInterval(() => void advance(), 300);
    return () => clearInterval(t);
  }, [persist, recordSession]);

  const pauseResume = useCallback(() => {
    const s = stateRef.current;
    if (!s) return;
    const now = Date.now();
    persist(isPaused(s) ? resumeSegment(s, now) : pauseSegment(s, now));
  }, [persist]);

  const endSession = useCallback(() => {
    const s = stateRef.current;
    if (!s) return;
    const now = Date.now();
    if (s.kind === 'focus') {
      const focused = Math.round(Math.max(0, s.plannedMs - remainingMs(s, now)) / 60_000);
      // Stop the timer FIRST (optimistic) — never leave the learner waiting
      // on a slow Firestore round-trip. The record write continues in the
      // background; if it fails, surface a non-blocking warning.
      const notice =
        focused > 0
          ? `Session ended early — ${focused} focused minute(s) recorded.`
          : 'Session ended before any focus time was recorded.';
      persist(null);
      setCompletionNotice(notice);
      void recordSession(s, 'abandoned', focused).then(() => {
        setError(null);
      }).catch(() => setError('The session record could not be saved yet — it will not appear in history.'));
    } else {
      persist(null);
    }
  }, [persist, recordSession]);

  const skipBreak = useCallback(() => {
    const s = stateRef.current;
    if (!s || s.kind === 'focus') return;
    setCompletionNotice(null);
    persist(null);
  }, [persist]);

  // Audio controls
  const toggleSound = useCallback(async () => {
    if (soundOn) {
      stopAudio();
      return;
    }
    try {
      stopAudio();
      const handle = startSoundscape(soundscapeId, muted ? 0 : volume);
      audioRef.current = handle;
      audioActiveRef.current = true;
      setSoundOn(true);
      const totalMs = autoStopTotalMsRef.current();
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
  }, [muted, soundscapeId, soundOn, stopAudio, volume]);

  const playRadioStation = useCallback(async (station: RadioStation) => {
    stopAudio();
    const attempt = radioAttemptRef.current;
    const streamUrl = station.url_resolved || station.url;
    if (!streamUrl) {
      setError('This station does not have a playable stream URL.');
      return;
    }
    const audio = new Audio(streamUrl);
    audio.preload = 'none';
    audio.volume = muted ? 0 : volume;
    radioAudioRef.current = audio;
    setRadioStation(station);
    audio.onerror = () => {
      if (radioAudioRef.current !== audio) return;
      audioActiveRef.current = false;
      setRadioOn(false);
      radioAudioRef.current = null;
      if (autoStopTimerRef.current) clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
      autoStopDeadlineRef.current = null;
      setAutoStopRemainingMs(null);
      setError(`${station.name} could not be played. The station may be offline or use an unsupported stream.`);
    };
    audio.onended = () => {
      if (radioAudioRef.current === audio) stopAudio();
    };
    try {
      await audio.play();
      if (radioAttemptRef.current !== attempt || radioAudioRef.current !== audio) return;
      audioActiveRef.current = true;
      setRadioOn(true);
      setError(null);
      void countRadioPlay(station.stationuuid).catch(() => undefined);
      const totalMs = autoStopTotalMsRef.current();
      if (totalMs > 0) scheduleAutoStop();
    } catch {
      if (radioAttemptRef.current === attempt && radioAudioRef.current === audio) {
        setError(`Could not start ${station.name}. Check the stream and try again.`);
        stopAudio();
      }
    }
  }, [muted, volume, stopAudio, scheduleAutoStop]);

  useEffect(() => {
    audioRef.current?.setVolume(muted ? 0 : volume);
    if (radioAudioRef.current) radioAudioRef.current.volume = muted ? 0 : volume;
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
        audioActiveRef.current = true;
      } catch {
        audioActiveRef.current = false;
        setSoundOn(false);
        setError('Audio could not start in this browser.');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundscapeId]);

  const setAutoStopField = useCallback((field: 'h' | 'm' | 's', value: string) => {
    setAutoStop((p) => ({ ...p, [field]: value }));
  }, []);

  const value = useMemo<FocusContextValue>(() => ({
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
    dismissCompletionNotice: () => setCompletionNotice(null),
    soundOn,
    radioOn,
    radioStation,
    playRadioStation,
    stopAudio,
    soundscapeId,
    setSoundscapeId,
    volume,
    setVolume,
    muted,
    toggleMuted: () => setMuted((m) => !m),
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
    deleteSession: handleDeleteSession,
  }), [state, preset, customFocusMin, customBreakMin, focusMinutes, breakMinutes, longBreakMin, startFocus, pauseResume, endSession, skipBreak, completionNotice, soundOn, radioOn, radioStation, playRadioStation, stopAudio, soundscapeId, volume, muted, toggleSound, autoStop, autoStopRemainingMs, startAutoStop, cancelAutoStop, sessions, outbox, syncNotice, error, handleDeleteSession, setAutoStopField]);

  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}

// Re-export for consumers that want the task shape without extra imports.
export type { PlannerTask };
