/**
 * StreakDashboard — Study Plan streaks UI (Phase 5A §7.3/7.4).
 * First-use setup wizard (goal / study days / review-confirm), then a
 * dashboard: current & best streak, today's progress, weekly calendar,
 * milestones, per-day session inspection. Uses genuine focusSessions data.
 * A locally pending session is shown provisionally and labelled.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import { useAuth } from '../../auth/AuthContext';
import {
  computeStreaks,
  dayStatuses,
  defaultStreakSettings,
  localDateOf,
  STREAK_GOAL_CHOICES,
  streakMilestones,
  type StreakSettings,
  type StreakSessionInput,
} from '../../domain/streaks';
import {
  listFocusSessionsForStreaks,
  loadPersistedStateStreaks,
  persistStreakSettings,
} from '../../services/plannerRepository';

export function StreakDashboard({ timezone }: { timezone: string }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<StreakSettings | null>(null);
  const [sessions, setSessions] = useState<Array<StreakSessionInput & { taskTitle?: string | null; courseTitle?: string | null }>>([]);
  const [wizardStep, setWizardStep] = useState<number | null>(null);
  const [draftSettings, setDraftSettings] = useState<StreakSettings>(defaultStreakSettings(timezone));
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Load settings + sessions (settings stored under users/{uid}/preferences/streaks)
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const [loadedSettings, loadedSessions] = await Promise.all([
          loadPersistedStateStreaks(user.uid),
          listFocusSessionsForStreaks(user.uid),
        ]);
        if (cancelled) return;
        if (loadedSettings) {
          setSettings(loadedSettings);
        } else {
          setDraftSettings(defaultStreakSettings(timezone));
          setWizardStep(0); // first-use wizard
        }
        setSessions(loadedSessions);
      } catch {
        if (!cancelled) setError('Could not load streak data.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, timezone]);

  const [error, setError] = useState<string | null>(null);
  void error;

  const confirmSetup = useCallback(async (s: StreakSettings) => {
    if (!user) return;
    try {
      await persistStreakSettings(user.uid, s);
      setSettings(s);
      setWizardStep(null);
    } catch {
      setError('Could not save streak settings. Try again.');
    }
  }, [user]);

  const streaks = useMemo(
    () => (settings ? computeStreaks(settings, sessions) : null),
    [settings, sessions],
  );

  const week = useMemo(() => {
    if (!settings) return [];
    const today = localDateOf(new Date().toISOString(), settings.timezone);
    const dayOfWeek = new Date(`${today}T12:00:00Z`).getUTCDay();
    const mondayOffset = (dayOfWeek + 6) % 7;
    const monday = new Date(`${today}T12:00:00Z`);
    monday.setUTCDate(monday.getUTCDate() - mondayOffset);
    const mondayIso = monday.toISOString().slice(0, 10);
    return dayStatuses(settings, sessions, mondayIso, addDaysIso(mondayIso, 6));
  }, [settings, sessions]);

  const milestones = streaks ? streakMilestones(streaks.currentStreak) : [];

  const daySessions = useMemo(() => {
    if (!selectedDay) return [];
    return sessions.filter((s) => localDateOf(s.startedAt, settings?.timezone ?? timezone) === selectedDay);
  }, [sessions, selectedDay, settings, timezone]);

  if (loading) return <p className="muted">Loading streaks…</p>;

  // -------- First-use setup wizard --------
  if (wizardStep !== null && wizardStep < 3) {
    return (
      <div className="card streak-setup" aria-label="Streak setup">
        <h2>Study Plan Streaks — setup</h2>
        {wizardStep === 0 && (
          <>
            <h3>Step 1: Daily study goal</h3>
            <div className="wizard-inline-actions">
              {STREAK_GOAL_CHOICES.map((m) => (
                <label key={m} className="pw-course-select">
                  <input
                    type="radio"
                    name="goal"
                    checked={draftSettings.dailyGoalMinutes === m}
                    onChange={() => setDraftSettings({ ...draftSettings, dailyGoalMinutes: m })}
                  />
                  {m} minutes
                </label>
              ))}
              <label className="pw-course-select">
                <input
                  type="radio"
                  name="goal"
                  checked={!STREAK_GOAL_CHOICES.includes(draftSettings.dailyGoalMinutes as never)}
                  onChange={() => setDraftSettings({ ...draftSettings, dailyGoalMinutes: 20 })}
                />
                Custom
                <input
                  type="number"
                  min={5}
                  max={480}
                  value={draftSettings.dailyGoalMinutes}
                  onChange={(e) =>
                    setDraftSettings({ ...draftSettings, dailyGoalMinutes: Math.max(5, Number(e.target.value) || 25) })
                  }
                  style={{ width: '5rem' }}
                />
                min
              </label>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => setWizardStep(1)}>
              Continue →
            </button>
          </>
        )}
        {wizardStep === 1 && (
          <>
            <h3>Step 2: Weekly study days</h3>
            <div className="wizard-inline-actions">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
                <label key={d} className="pw-course-select">
                  <input
                    type="checkbox"
                    checked={draftSettings.activeDays.includes(i)}
                    onChange={() =>
                      setDraftSettings({
                        ...draftSettings,
                        activeDays: draftSettings.activeDays.includes(i)
                          ? draftSettings.activeDays.filter((x) => x !== i)
                          : [...draftSettings.activeDays, i].sort(),
                      })
                    }
                  />
                  {d}
                </label>
              ))}
            </div>
            <p className="muted">Unselected days are rest days — they never break your streak.</p>
            <div className="wizard-inline-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setWizardStep(0)}>← Back</button>
              <button type="button" className="btn btn-primary" disabled={draftSettings.activeDays.length === 0} onClick={() => setWizardStep(2)}>
                Continue →
              </button>
            </div>
          </>
        )}
        {wizardStep === 2 && (
          <>
            <h3>Step 3: Review</h3>
            <dl className="detail-list">
              <div><dt>Daily focus goal</dt><dd>{draftSettings.dailyGoalMinutes} minutes</dd></div>
              <div><dt>Active study days</dt><dd>{draftSettings.activeDays.map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')}</dd></div>
              <div><dt>Rest days</dt><dd>{[0, 1, 2, 3, 4, 5, 6].filter((d) => !draftSettings.activeDays.includes(d)).map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ') || 'none'}</dd></div>
              <div><dt>Timezone</dt><dd>{draftSettings.timezone}</dd></div>
            </dl>
            <p className="muted">
              A study day qualifies when your recorded focus minutes reach the
              goal. Planned blocks and unstarted timers never count — only real
              focus sessions do.
            </p>
            <div className="wizard-inline-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setWizardStep(1)}>← Back</button>
              <button type="button" className="btn btn-primary" onClick={() => void confirmSetup(draftSettings)}>
                Confirm & start tracking
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  if (!settings || !streaks) return null;

  const pendingOutbox = sessions.filter((s) => (s as StreakSessionInput & { syncState?: string }).syncState === 'local_pending');

  return (
    <div className="card streak-dashboard" aria-label="Study Plan streaks">
      <div className="streak-header">
        <h2>Study Plan Streaks</h2>
        <button type="button" className="link" onClick={() => { setDraftSettings(settings); setWizardStep(0); }}>
          Edit goal & days
        </button>
      </div>
      <div className="dashboard-grid">
        <div className="card"><h3>Current streak</h3><p className="streak-number">{streaks.currentStreak} day(s)</p></div>
        <div className="card"><h3>Best streak</h3><p className="streak-number">{streaks.bestStreak} day(s)</p></div>
        <div className="card">
          <h3>Today</h3>
          <p className="streak-number">{streaks.todayMinutes} / {settings.dailyGoalMinutes} min</p>
          <p className="muted">{streaks.todayGoalMet ? 'Goal met ✓' : 'Keep going'}</p>
        </div>
        <div className="card"><h3>Missed active days</h3><p>{streaks.missedActiveDays}</p></div>
      </div>

      <h3>This week</h3>
      <ul className="streak-week" aria-label="Weekly study calendar">
        {week.map((d) => (
          <li
            key={d.date}
            className={`streak-day${d.goalMet ? ' streak-day-met' : ''}${d.isRestDay ? ' streak-day-rest' : ''}`}
            title={`${d.date}: ${d.minutes} min${d.isRestDay ? ' (rest day)' : ''}`}
          >
            <button type="button" className="link" onClick={() => setSelectedDay(d.date)}>
              {d.date.slice(5)}
            </button>
            <span>{d.minutes} min{d.isRestDay ? ' · rest' : ''}</span>
          </li>
        ))}
      </ul>

      <h3>Milestones</h3>
      <div className="wizard-inline-actions">
        {milestones.map((m) => (
          <span key={m.days} className={`chip${m.reached ? ' chip-reached' : ''}`}>
            {m.days}-day{m.reached ? ' ✓' : ''}
          </span>
        ))}
      </div>

      {selectedDay && (
        <div className="card" role="region" aria-label={`Sessions on ${selectedDay}`}>
          <h3>Sessions on {selectedDay}</h3>
          {daySessions.length === 0 ? (
            <p className="muted">No focus sessions recorded on this day.</p>
          ) : (
            <ul className="task-view-list">
              {daySessions.map((s) => {
                const pending = pendingOutbox.some((p) => p.id === s.id);
                return (
                  <li key={s.id}>
                    <span>
                      {s.taskTitle ?? s.courseTitle ?? 'Focus'} · {s.actualMinutes} min
                      {pending && <span className="chip">Saved locally — awaiting sync</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function addDaysIso(date: string, delta: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}
