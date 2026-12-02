import { useEffect, useState } from 'react';

import { useAuth } from '../auth/AuthContext';
import { ErrorMessage } from '../components/ui/ErrorMessage';
import {
  defaultStudyPreferences,
  isValidTimezone,
  type AvailabilityException,
  type StudyPreferences,
  type WeeklyAvailabilityWindow,
} from '../domain/studyPlanner';
import {
  deleteAvailabilityRecord,
  loadAvailability,
  loadStudyPreferences,
  saveAvailabilityException,
  saveStudyPreferences,
  saveWeeklyWindow,
} from '../services/plannerRepository';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const COMMON_TIMEZONES = [
  'UTC',
  'Asia/Kuala_Lumpur',
  'Asia/Singapore',
  'Asia/Jakarta',
  'Asia/Manila',
  'Asia/Bangkok',
  'Asia/Hong_Kong',
  'Asia/Taipei',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Asia/Shanghai',
  'Asia/Kolkata',
  'Asia/Karachi',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Europe/London',
  'Europe/Dublin',
  'Europe/Paris',
  'Europe/Berlin',
  'Europe/Madrid',
  'Europe/Rome',
  'Europe/Amsterdam',
  'Europe/Stockholm',
  'Europe/Warsaw',
  'Europe/Istanbul',
  'Europe/Moscow',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Anchorage',
  'America/Sao_Paulo',
  'America/Argentina/Buenos_Aires',
  'America/Mexico_City',
  'America/Toronto',
  'America/Vancouver',
  'Australia/Sydney',
  'Australia/Melbourne',
  'Australia/Perth',
  'Pacific/Auckland',
  'Africa/Cairo',
  'Africa/Lagos',
  'Africa/Johannesburg',
  'Africa/Nairobi',
];

export default function SettingsPage() {
  const { user } = useAuth();
  const [prefs, setPrefs] = useState<StudyPreferences>(() => defaultStudyPreferences());
  const [weekly, setWeekly] = useState<WeeklyAvailabilityWindow[]>([]);
  const [exceptions, setExceptions] = useState<AvailabilityException[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // New weekly window form
  const [newWeekday, setNewWeekday] = useState(1);
  const [newStart, setNewStart] = useState('19:00');
  const [newEnd, setNewEnd] = useState('21:00');

  // New exception form
  const [excDate, setExcDate] = useState('');
  const [excKind, setExcKind] = useState<'blocked' | 'custom'>('blocked');
  const [excStart, setExcStart] = useState('10:00');
  const [excEnd, setExcEnd] = useState('12:00');
  const [excNote, setExcNote] = useState('');

  useEffect(() => {
    let cancelled = false;
    if (!user) return;
    setLoading(true);
    Promise.all([loadStudyPreferences(user.uid), loadAvailability(user.uid)])
      .then(([loadedPrefs, avail]) => {
        if (cancelled) return;
        setPrefs(loadedPrefs);
        setWeekly(avail.weeklyWindows);
        setExceptions(avail.exceptions);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load study settings.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || saving) return;
    if (!isValidTimezone(prefs.timezone)) {
      setError(`"${prefs.timezone}" is not a valid IANA timezone (e.g. Asia/Kuala_Lumpur).`);
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await saveStudyPreferences(user.uid, prefs);
      setNotice('Study preferences saved.');
    } catch {
      setError('Could not save preferences. Check your connection and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddWeekly = async () => {
    if (!user) return;
    if (newEnd <= newStart) {
      setError('End time must be after start time.');
      return;
    }
    const win: WeeklyAvailabilityWindow = {
      id: `win-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      weekday: newWeekday,
      localStart: newStart,
      localEnd: newEnd,
      isActive: true,
    };
    setError(null);
    try {
      await saveWeeklyWindow(user.uid, win);
      setWeekly((prev) =>
        [...prev, win].sort((a, b) => a.weekday - b.weekday || a.localStart.localeCompare(b.localStart)),
      );
      setNotice('Weekly availability window added.');
    } catch {
      setError('Could not save availability window.');
    }
  };

  const handleToggleWeekly = async (win: WeeklyAvailabilityWindow) => {
    if (!user) return;
    const updated = { ...win, isActive: !win.isActive };
    try {
      await saveWeeklyWindow(user.uid, updated);
      setWeekly((prev) => prev.map((w) => (w.id === win.id ? updated : w)));
    } catch {
      setError('Could not update availability window.');
    }
  };

  const handleDeleteAvail = async (id: string, kind: 'weekly' | 'exception') => {
    if (!user) return;
    try {
      await deleteAvailabilityRecord(user.uid, id);
      if (kind === 'weekly') {
        setWeekly((prev) => prev.filter((w) => w.id !== id));
      } else {
        setExceptions((prev) => prev.filter((e) => e.id !== id));
      }
    } catch {
      setError('Could not delete availability entry.');
    }
  };

  const handleAddException = async () => {
    if (!user || !excDate) {
      setError('Select a date for the availability exception.');
      return;
    }
    if (excKind === 'custom' && excEnd <= excStart) {
      setError('Custom window end time must be after start time.');
      return;
    }
    const exc: AvailabilityException = {
      id: `exc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: excDate,
      kind: excKind,
      ...(excKind === 'custom' ? { localStart: excStart, localEnd: excEnd } : {}),
      note: excNote.trim() || undefined,
    };
    setError(null);
    try {
      await saveAvailabilityException(user.uid, exc);
      setExceptions((prev) => [...prev, exc].sort((a, b) => a.date.localeCompare(b.date)));
      setExcDate('');
      setExcNote('');
      setNotice('Date exception saved.');
    } catch {
      setError('Could not save date exception.');
    }
  };

  return (
    <section className="page">
      <header className="page-header">
        <h1>Settings</h1>
        <p>Account, study preferences, and weekly availability.</p>
      </header>

      {notice && (
        <div className="state state-notice" role="status">
          <p>{notice}</p>
        </div>
      )}
      {error && <ErrorMessage message={error} onRetry={() => setError(null)} />}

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

      {loading ? (
        <div className="state" role="status">Loading study preferences…</div>
      ) : (
        <>
          <form className="card" onSubmit={handleSavePrefs}>
            <h2>Scheduling &amp; Timer Preferences</h2>
            <div className="dashboard-grid">
              <div className="field">
                <label htmlFor="pref-tz">IANA Timezone</label>
                <input
                  id="pref-tz"
                  list="common-tz-list"
                  value={prefs.timezone}
                  onChange={(e) => setPrefs({ ...prefs, timezone: e.target.value })}
                />
                <datalist id="common-tz-list">
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz} />
                  ))}
                </datalist>
              </div>
              <div className="field">
                <label htmlFor="pref-horizon">Planning horizon (days, 7–28)</label>
                <input
                  id="pref-horizon"
                  type="number"
                  min={7}
                  max={28}
                  value={prefs.planningHorizonDays}
                  onChange={(e) =>
                    setPrefs({ ...prefs, planningHorizonDays: Number(e.target.value) || 7 })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="pref-preferred">Preferred session (minutes)</label>
                <input
                  id="pref-preferred"
                  type="number"
                  min={15}
                  max={180}
                  value={prefs.preferredBlockMinutes}
                  onChange={(e) =>
                    setPrefs({ ...prefs, preferredBlockMinutes: Number(e.target.value) || 50 })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="pref-min">Minimum session (minutes)</label>
                <input
                  id="pref-min"
                  type="number"
                  min={5}
                  max={120}
                  value={prefs.minBlockMinutes}
                  onChange={(e) =>
                    setPrefs({ ...prefs, minBlockMinutes: Number(e.target.value) || 15 })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="pref-max">Maximum session (minutes)</label>
                <input
                  id="pref-max"
                  type="number"
                  min={15}
                  max={240}
                  value={prefs.maxBlockMinutes}
                  onChange={(e) =>
                    setPrefs({ ...prefs, maxBlockMinutes: Number(e.target.value) || 90 })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="pref-daily">Daily study cap (minutes)</label>
                <input
                  id="pref-daily"
                  type="number"
                  min={15}
                  max={720}
                  value={prefs.maxDailyMinutes}
                  onChange={(e) =>
                    setPrefs({ ...prefs, maxDailyMinutes: Number(e.target.value) || 120 })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="pref-buffer">Buffer between sessions (minutes)</label>
                <input
                  id="pref-buffer"
                  type="number"
                  min={0}
                  max={60}
                  value={prefs.bufferMinutes}
                  onChange={(e) =>
                    setPrefs({ ...prefs, bufferMinutes: Number(e.target.value) || 0 })
                  }
                />
              </div>
              <div className="field">
                <label htmlFor="pref-focus">Focus timer default (minutes)</label>
                <input
                  id="pref-focus"
                  type="number"
                  min={5}
                  max={90}
                  value={prefs.focusMinutes}
                  onChange={(e) =>
                    setPrefs({ ...prefs, focusMinutes: Number(e.target.value) || 25 })
                  }
                />
              </div>
            </div>
            <div className="intake-actions">
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save preferences'}
              </button>
            </div>
          </form>

          <div className="card">
            <h2>Weekly Study Availability</h2>
            <p className="muted">
              The deterministic planner only schedules sessions inside your active windows.
            </p>
            {weekly.length === 0 ? (
              <p className="muted">No weekly windows yet. Add your first study window below.</p>
            ) : (
              <ul className="task-view-list">
                {weekly.map((w) => (
                  <li key={w.id}>
                    <span>
                      <strong>{WEEKDAYS[w.weekday]}</strong> {w.localStart} – {w.localEnd}{' '}
                      <span className="chip">{w.isActive ? 'Active' : 'Paused'}</span>
                    </span>
                    <span className="wizard-inline-actions">
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => handleToggleWeekly(w)}
                      >
                        {w.isActive ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => handleDeleteAvail(w.id, 'weekly')}
                      >
                        Remove
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="wizard-inline-actions" style={{ marginTop: '1rem', flexWrap: 'wrap' }}>
              <select
                aria-label="Weekday"
                value={newWeekday}
                onChange={(e) => setNewWeekday(Number(e.target.value))}
              >
                {WEEKDAYS.map((day, idx) => (
                  <option key={day} value={idx}>{day}</option>
                ))}
              </select>
              <input
                type="time"
                aria-label="Start time"
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
              />
              <input
                type="time"
                aria-label="End time"
                value={newEnd}
                onChange={(e) => setNewEnd(e.target.value)}
              />
              <button type="button" className="btn btn-secondary" onClick={handleAddWeekly}>
                Add weekly window
              </button>
            </div>
          </div>

          <div className="card">
            <h2>Date-Specific Exceptions &amp; Blocked Dates</h2>
            <p className="muted">
              Block off busy days or override a specific date with custom study hours.
            </p>
            {exceptions.length === 0 ? (
              <p className="muted">No date exceptions configured.</p>
            ) : (
              <ul className="task-view-list">
                {exceptions.map((ex) => (
                  <li key={ex.id}>
                    <span>
                      <strong>{ex.date}</strong> ·{' '}
                      {ex.kind === 'blocked'
                        ? 'Blocked (unavailable)'
                        : `Custom ${ex.localStart} – ${ex.localEnd}`}
                      {ex.note ? ` · ${ex.note}` : ''}
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => handleDeleteAvail(ex.id, 'exception')}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="wizard-inline-actions" style={{ marginTop: '1rem', flexWrap: 'wrap' }}>
              <input
                type="date"
                aria-label="Exception date"
                value={excDate}
                onChange={(e) => setExcDate(e.target.value)}
              />
              <select
                aria-label="Exception type"
                value={excKind}
                onChange={(e) => setExcKind(e.target.value as 'blocked' | 'custom')}
              >
                <option value="blocked">Blocked (unavailable)</option>
                <option value="custom">Custom study window</option>
              </select>
              {excKind === 'custom' && (
                <>
                  <input
                    type="time"
                    aria-label="Custom start"
                    value={excStart}
                    onChange={(e) => setExcStart(e.target.value)}
                  />
                  <input
                    type="time"
                    aria-label="Custom end"
                    value={excEnd}
                    onChange={(e) => setExcEnd(e.target.value)}
                  />
                </>
              )}
              <input
                type="text"
                aria-label="Exception note"
                placeholder="Note (optional)"
                value={excNote}
                onChange={(e) => setExcNote(e.target.value)}
              />
              <button type="button" className="btn btn-secondary" onClick={handleAddException}>
                Add exception
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
