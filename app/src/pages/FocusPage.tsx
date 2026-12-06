/**
 * Focus Mode — Pomodoro workspace UI (directive §7–11).
 *
 * Pure view layer: the Pomodoro engine and soundscape playback are owned by
 * FocusProvider at the app-shell level, so the timer and BGM keep running
 * when the learner navigates to other pages. Only the play/pause button and
 * the auto-stop countdown can stop the background sound.
 */

import { useEffect, useMemo, useRef, useState } from 'react';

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
import {
  loadFavoriteStations,
  loadRadioCountries,
  loadRadioTags,
  searchRadioStations,
} from '../lib/radioDirectory';
import type { RadioCountry, RadioStation, RadioTag } from '../lib/radioDirectory';
import type { SessionKind } from '../lib/focusEngine';

const KIND_LABELS: Record<SessionKind, string> = {
  focus: 'Focus',
  short_break: 'Short Break',
  long_break: 'Long Break',
};

const RADIO_MOODS = [
  { id: 'calm', label: 'Calm', tags: ['ambient', 'chillout', 'relax'] },
  { id: 'deep-focus', label: 'Deep focus', tags: ['classical', 'instrumental', 'piano', 'lofi'] },
  { id: 'upbeat', label: 'Upbeat', tags: ['electronic', 'funk', 'pop'] },
] as const;
const FOCUS_TAGS = ['ambient', 'classical', 'instrumental', 'jazz', 'lofi', 'piano', 'relax'];
const FAVORITES_KEY_PREFIX = 'minuora-radio-favorites:';

function stationTags(station: RadioStation): string[] {
  return station.tags.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean);
}

function readFavoriteIds(uid: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(`${FAVORITES_KEY_PREFIX}${uid}`) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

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
    longBreakMin,
    startFocus,
    pauseResume,
    endSession,
    skipBreak,
    completionNotice,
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
  const [soundPage, setSoundPage] = useState<'soundscapes' | 'radio'>('soundscapes');
  const [radioSearch, setRadioSearch] = useState('');
  const [showRadioSuggestions, setShowRadioSuggestions] = useState(false);
  const [showFocusHelp, setShowFocusHelp] = useState(false);
  const [radioGenre, setRadioGenre] = useState('');
  const [radioCountry, setRadioCountry] = useState('');
  const [radioMood, setRadioMood] = useState('');
  const [focusOnly, setFocusOnly] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [radioStations, setRadioStations] = useState<RadioStation[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [radioTags, setRadioTags] = useState<RadioTag[]>([]);
  const [radioCountries, setRadioCountries] = useState<RadioCountry[]>([]);
  const [favoritesLoaded, setFavoritesLoaded] = useState(false);
  const [radioLoading, setRadioLoading] = useState(false);
  const [radioPage, setRadioPage] = useState(0);
  const [radioHasMore, setRadioHasMore] = useState(false);
  const [radioError, setRadioError] = useState<string | null>(null);
  const [selectedRadioId, setSelectedRadioId] = useState<string | null>(null);
  const requestId = useRef(0);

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

  useEffect(() => {
    if (!user) {
      setFavoriteIds([]);
      setFavoritesLoaded(false);
      return;
    }
    setFavoriteIds(readFavoriteIds(user.uid));
    setFavoritesLoaded(true);
  }, [user]);

  useEffect(() => {
    if (!user || !favoritesLoaded) return;
    try {
      localStorage.setItem(`${FAVORITES_KEY_PREFIX}${user.uid}`, JSON.stringify(favoriteIds));
    } catch {
      setRadioError('Favorites could not be saved in this browser.');
    }
  }, [favoriteIds, favoritesLoaded, user]);

  useEffect(() => {
    setRadioPage(0);
  }, [radioSearch, radioGenre, radioCountry, radioMood, focusOnly, favoritesOnly, favoriteIds]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadRadioTags(), loadRadioCountries()]).then(([tags, countries]) => {
      if (cancelled) return;
      setRadioTags(tags.filter((tag) => tag.stationcount > 0));
      setRadioCountries(countries.filter((country) => country.stationcount > 0));
    }).catch((cause: unknown) => {
      if (!cancelled) setRadioError(cause instanceof Error ? cause.message : 'Could not load radio filters.');
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (soundPage !== 'radio') return;
    const currentRequest = ++requestId.current;
    const timer = window.setTimeout(() => {
      setRadioLoading(true);
      setRadioError(null);
      const mood = RADIO_MOODS.find((item) => item.id === radioMood);
      const selectedMoodTags: readonly string[] | undefined = mood?.tags;
      const tags = favoritesOnly ? [] : radioGenre ? [radioGenre] : mood ? [...mood.tags] : focusOnly ? FOCUS_TAGS : [''];
      const load = favoritesOnly
        ? loadFavoriteStations(favoriteIds).then((stations) => ({ stations, hasMore: false }))
        : Promise.all(tags.map((tag) => searchRadioStations({
          name: radioSearch.trim() || undefined,
          tag: tag || undefined,
          countrycode: radioCountry || undefined,
          limit: 35,
          offset: radioPage * 35,
        }))).then((lists) => ({ stations: lists.flat(), hasMore: lists.some((list) => list.length >= 35) }));

      void load.then(({ stations, hasMore }) => {
        if (requestId.current !== currentRequest) return;
        const unique = [...new Map(stations.map((station) => [station.stationuuid, station])).values()];
        const filtered = unique.filter((station) => {
          if (favoritesOnly && !favoriteIds.includes(station.stationuuid)) return false;
          if (focusOnly && !stationTags(station).some((tag) => FOCUS_TAGS.includes(tag))) return false;
          if (radioGenre && !stationTags(station).includes(radioGenre.toLowerCase())) return false;
          if (selectedMoodTags && !stationTags(station).some((tag) => selectedMoodTags.includes(tag))) return false;
          if (radioSearch.trim() && !station.name.toLowerCase().includes(radioSearch.trim().toLowerCase())) return false;
          if (radioCountry && station.countrycode.toLowerCase() !== radioCountry.toLowerCase()) return false;
          return true;
        });
        setRadioHasMore(hasMore);
        setRadioStations((current) => radioPage === 0
          ? filtered
          : [...new Map([...current, ...filtered].map((station) => [station.stationuuid, station])).values()]);
        setSelectedRadioId((selected) => selected && filtered.some((station) => station.stationuuid === selected) ? selected : null);
      }).catch((cause: unknown) => {
        if (requestId.current === currentRequest) setRadioError(cause instanceof Error ? cause.message : 'Could not search radio stations.');
      }).finally(() => {
        if (requestId.current === currentRequest) setRadioLoading(false);
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [soundPage, radioSearch, radioGenre, radioCountry, radioMood, focusOnly, favoritesOnly, favoriteIds, radioPage]);

  const toggleFavorite = (stationuuid: string) => {
    setFavoriteIds((current) => current.includes(stationuuid)
      ? current.filter((id) => id !== stationuuid)
      : [...current, stationuuid]);
  };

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

      <div className={`focus-grid${soundPage === 'radio' ? ' focus-grid-radio' : ''}`}>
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
          {soundPage === 'soundscapes' ? (
            <>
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
          <div className="radio-wizard-next">
            <span className="muted">Want live stations?</span>
            <button type="button" className="btn btn-secondary radio-icon-next" onClick={() => setSoundPage('radio')} aria-label="Browse radio stations" title="Browse radio stations">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3.5" y="7" width="17" height="13" rx="2" />
                <path d="m7 7 8-4M7 11h10M7 14h6M17 14h.01" />
              </svg>
            </button>
          </div>
            </>
          ) : (
            <div className="radio-browser">
              <div className="radio-wizard-heading">
                <div>
                  <h2>Radio stations</h2>
                </div>
                <button type="button" className="btn btn-ghost" onClick={() => setSoundPage('soundscapes')}>
                  ← Background sound
                </button>
              </div>
              <p className="muted">Search live stations by name, genre, mood, or country. Choose a station to play it during your focus session.</p>

              <div className="field radio-search-field">
                <label htmlFor="radio-station-search">Search stations</label>
                <input id="radio-station-search" role="combobox" aria-autocomplete="list" aria-expanded={showRadioSuggestions && radioStations.length > 0} aria-controls="radio-station-suggestions" value={radioSearch} onFocus={() => setShowRadioSuggestions(true)} onBlur={() => window.setTimeout(() => setShowRadioSuggestions(false), 120)} onChange={(event) => { setRadioSearch(event.target.value); setShowRadioSuggestions(true); }} placeholder="Station name…" />
                {showRadioSuggestions && radioSearch.trim().length >= 2 && radioStations.length > 0 && (
                  <div className="radio-suggestions" id="radio-station-suggestions" role="listbox" aria-label="Matching stations">
                    {radioStations.slice(0, 6).map((station) => (
                      <button type="button" role="option" aria-selected={selectedRadioId === station.stationuuid} key={station.stationuuid} onMouseDown={(event) => event.preventDefault()} onClick={() => { setRadioSearch(station.name); setSelectedRadioId(station.stationuuid); setShowRadioSuggestions(false); }}>
                        <strong>{station.name}</strong><span>{[station.country, station.tags].filter(Boolean).join(' · ')}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="radio-filter-grid">
                <label className="field">
                  Genre / station tag
                  <select value={radioGenre} onChange={(event) => setRadioGenre(event.target.value)}>
                    <option value="">All genres and tags</option>
                    {radioTags.map((tag) => <option key={tag.name} value={tag.name}>{tag.name} ({tag.stationcount.toLocaleString()})</option>)}
                  </select>
                </label>
                <label className="field">
                  Mood
                  <select value={radioMood} onChange={(event) => setRadioMood(event.target.value)}>
                    <option value="">Any mood</option>
                    {RADIO_MOODS.map((mood) => <option key={mood.id} value={mood.id}>{mood.label}</option>)}
                  </select>
                </label>
                <label className="field">
                  Country
                  <select value={radioCountry} onChange={(event) => setRadioCountry(event.target.value)}>
                    <option value="">All countries</option>
                    {radioCountries.map((country) => {
                      const countryLabel = new Intl.DisplayNames([navigator.language], { type: 'region' }).of(country.name) ?? country.name;
                      return <option key={country.name} value={country.name}>{countryLabel} ({country.stationcount.toLocaleString()})</option>;
                    })}
                  </select>
                </label>
              </div>
              <div className="radio-filter-actions">
                <div
                  className="radio-focus-filter"
                  onMouseEnter={() => setShowFocusHelp(true)}
                  onMouseLeave={() => setShowFocusHelp(false)}
                  onFocusCapture={() => setShowFocusHelp(true)}
                  onBlurCapture={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setShowFocusHelp(false);
                  }}
                >
                  <label className="radio-check-filter"><input type="checkbox" checked={focusOnly} onChange={(event) => setFocusOnly(event.target.checked)} /> Focus-friendly</label>
                  <button type="button" className="radio-help-button" aria-label="Focus-friendly filter information" aria-haspopup="dialog" aria-expanded={showFocusHelp} aria-controls="radio-focus-help">ⓘ</button>
                  {showFocusHelp && (
                    <div className="radio-help-popover" id="radio-focus-help" role="dialog" aria-label="Focus-friendly filter information">
                      <p>Shows stations tagged ambient, classical, instrumental, jazz, lo-fi, piano, or relax.</p>
                      <button type="button" className="radio-help-close" aria-label="Close help" onClick={() => setShowFocusHelp(false)}>×</button>
                    </div>
                  )}
                </div>
                <label className="radio-check-filter"><input type="checkbox" checked={favoritesOnly} onChange={(event) => setFavoritesOnly(event.target.checked)} /> Favorites ({favoriteIds.length})</label>
              </div>

              {radioOn && radioStation && (
                <div className="radio-now-playing" role="status">
                  <div className="radio-playing-label"><span className="radio-live-dot" /> Radio · <strong>{radioStation.name}</strong></div>
                  <div className="focus-sound-controls radio-playback-tools">
                    <button type="button" className="btn btn-secondary focus-sound-play" onClick={stopAudio} aria-label={`Pause ${radioStation.name}`}>
                      <svg className="focus-sound-play-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM15 5h4v14h-4z" /></svg>
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={toggleMuted}>{muted ? 'Unmute' : 'Mute'}</button>
                    <label className="field focus-volume">Volume<input type="range" min={0} max={100} value={Math.round(volume * 100)} onChange={(event) => setVolume(Number(event.target.value) / 100)} /></label>
                    <label className="field focus-auto-stop" title="Auto-stop: hours, minutes, seconds — press Start to begin the countdown">Auto-stop (hh mm ss)<span className="focus-auto-stop-inputs">
                      <input type="number" min={0} max={23} placeholder="h" value={autoStop.h} onChange={(e) => setAutoStopField('h', e.target.value)} aria-label="Radio auto-stop hours" />
                      <input type="number" min={0} max={59} placeholder="m" value={autoStop.m} onChange={(e) => setAutoStopField('m', e.target.value)} aria-label="Radio auto-stop minutes" />
                      <input type="number" min={0} max={59} placeholder="s" value={autoStop.s} onChange={(e) => setAutoStopField('s', e.target.value)} aria-label="Radio auto-stop seconds" />
                    </span></label>
                    {autoStopRemainingMs !== null ? <button type="button" className="btn btn-ghost focus-auto-stop-cancel" onClick={cancelAutoStop}>Cancel</button> : <button type="button" className="btn btn-secondary focus-auto-stop-start" onClick={startAutoStop} disabled={autoStopTotal() <= 0}>Start</button>}
                  </div>
                  <p className="muted focus-auto-stop-countdown" aria-live="off">{autoStopRemainingMs !== null ? `Auto-stop countdown: ${fmt(autoStopRemainingMs)} remaining` : `Playing ${radioStation.name} from its broadcaster.`}</p>
                </div>
              )}

              {radioError && <p className="state state-error" role="alert">{radioError}</p>}
              {radioLoading && <p className="muted" role="status">Finding stations…</p>}
              {!radioLoading && (
                <div className="radio-station-list" aria-live="polite">
                  {radioStations.map((station) => {
                    const isPlaying = radioOn && radioStation?.stationuuid === station.stationuuid;
                    const isFavorite = favoriteIds.includes(station.stationuuid);
                    return (
                      <article key={station.stationuuid} className={`radio-station${selectedRadioId === station.stationuuid ? ' radio-station-selected' : ''}`}>
                        <div className="radio-station-logo">
                          {station.favicon ? <img src={station.favicon} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} /> : <span aria-hidden="true">♫</span>}
                        </div>
                        <div className="radio-station-info">
                          <strong>{station.name}</strong>
                          <span className="muted">{[station.country, station.language, station.codec && station.bitrate ? `${station.codec} · ${station.bitrate} kbps` : station.codec].filter(Boolean).join(' · ')}</span>
                          <span className="radio-station-tags">{station.tags || 'Internet radio'}</span>
                        </div>
                        <button type="button" className="btn btn-secondary radio-station-play" onClick={(event) => { event.stopPropagation(); if (isPlaying) stopAudio(); else void playRadioStation(station); }} aria-label={`${isPlaying ? 'Pause' : 'Play'} ${station.name}`}>
                          {isPlaying ? 'Pause' : 'Play'}
                        </button>
                        <button type="button" className="btn btn-ghost radio-favorite" aria-pressed={isFavorite} aria-label={`${isFavorite ? 'Remove' : 'Add'} ${station.name} ${isFavorite ? 'from' : 'to'} favorites`} onClick={(event) => { event.stopPropagation(); toggleFavorite(station.stationuuid); }}>
                          {isFavorite ? '♥' : '♡'}
                        </button>
                      </article>
                    );
                  })}
                  {!radioStations.length && !radioError && <p className="muted">No stations matched. Try a broader search or another filter.</p>}
                </div>
              )}
              {radioHasMore && !favoritesOnly && (
                <button type="button" className="btn btn-secondary radio-load-more" onClick={() => setRadioPage((page) => page + 1)} disabled={radioLoading}>
                  {radioLoading ? 'Loading…' : 'Load more stations'}
                </button>
              )}
              <p className="radio-attribution">Station listings from <a href="https://www.radio-browser.info/" target="_blank" rel="noreferrer">Radio Browser</a>. Streams are provided by their broadcasters.</p>
              <div className="radio-wizard-next radio-wizard-back">
                <button type="button" className="btn btn-secondary" onClick={() => setSoundPage('soundscapes')}>
                  ← Back: Background sound
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <section className="card focus-history" aria-labelledby="focus-history-title">
        <h2 id="focus-history-title">Session history</h2>
        {syncNotice && <p className="muted" role="status">{syncNotice}</p>}
        {outbox.filter((entry) => entry.status !== 'synced').length > 0 && (
          <ul className="task-view-list" aria-label="Synchronisation queue">
            {outbox.filter((entry) => entry.status !== 'synced').map((entry) => (
              <li key={entry.session.id}>
                <span><strong>{entry.session.taskTitle ?? entry.session.courseTitle ?? 'Focus'}</strong> <span className="muted">· {entry.session.actualMinutes} min</span></span>
                <span className="chip">{entry.status === 'local_pending' ? 'Saved locally — awaiting sync' : entry.status === 'syncing' ? 'Synchronising…' : 'Synchronisation failed — retry pending'}</span>
              </li>
            ))}
          </ul>
        )}
        {sessions.length > 0 ? (
          <ul className="task-view-list">
            {sessions.map((session) => (
              <li key={session.id}>
                <span>
                  <strong>{session.taskTitle ?? session.courseTitle ?? 'Focus'}</strong>{' '}
                  <span className="muted">· {new Date(session.startedAt).toLocaleString()} · {session.actualMinutes} of {session.plannedMinutes} min · {session.status}</span>
                </span>
                <button type="button" className="btn btn-ghost" aria-label={`Delete session from ${new Date(session.startedAt).toLocaleString()}`} onClick={() => void deleteSession(session.id)}>Delete</button>
              </li>
            ))}
          </ul>
        ) : outbox.filter((entry) => entry.status !== 'synced').length === 0 ? (
          <p className="muted">No focus sessions recorded yet.</p>
        ) : null}
      </section>
    </section>
  );
}
