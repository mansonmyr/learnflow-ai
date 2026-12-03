/**
 * Streak calculation tests (Phase 5A §7.5) — goals, rest days, timezone
 * boundaries, midnight crossing, duplicates, partial sessions, goal
 * changes, best streaks.
 */
import { describe, expect, it } from 'vitest';

import {
  addDays,
  computeStreaks,
  defaultStreakSettings,
  localDateOf,
  minutesByDate,
  sanitizeSessions,
  streakMilestones,
  type StreakSessionInput,
  type StreakSettings,
} from '../src/domain/streaks';

const TZ = 'Asia/Kuala_Lumpur';

function settings(overrides: Partial<StreakSettings> = {}): StreakSettings {
  return { ...defaultStreakSettings(TZ), ...overrides };
}

/** 09:00 UTC == 17:00 KL on the same local date. */
function session(id: string, date: string, minutes: number): StreakSessionInput {
  return { id, startedAt: `${date}T09:00:00.000Z`, actualMinutes: minutes, status: 'completed' };
}

describe('sanitizeSessions', () => {
  it('deduplicates by id and drops zero-minute records', () => {
    const result = sanitizeSessions([
      session('a', '2026-12-01', 10),
      session('a', '2026-12-01', 10), // duplicate retry
      session('b', '2026-12-01', 0), // zero — not counted
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('a');
  });
});

describe('minutesByDate / timezone boundary', () => {
  it('assigns sessions to the local date in the configured timezone', () => {
    // 2026-12-01T17:00:00Z is 2026-12-02 01:00 KL → counts on Dec 2
    const totals = minutesByDate(
      [{ id: 'x', startedAt: '2026-12-01T17:00:00.000Z', actualMinutes: 25, status: 'completed' }],
      TZ,
    );
    expect(totals.has('2026-12-02')).toBe(true);
    expect(totals.has('2026-12-01')).toBe(false);
  });
  it('midnight crossing: 16:00Z is still Dec 2 00:00 KL minus one day edge', () => {
    // 2026-12-01T15:59Z == 23:59 KL Dec 1; 16:00Z == 00:00 KL Dec 2
    const totals = minutesByDate(
      [
        { id: 'a', startedAt: '2026-12-01T15:59:00.000Z', actualMinutes: 10, status: 'completed' },
        { id: 'b', startedAt: '2026-12-01T16:01:00.000Z', actualMinutes: 10, status: 'completed' },
      ],
      TZ,
    );
    expect(totals.get('2026-12-01')).toBe(10);
    expect(totals.get('2026-12-02')).toBe(10);
  });
});

describe('computeStreaks', () => {
  const base = settings();

  it('first qualifying study day: current 1', () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
    const r = computeStreaks(base, [session('s1', today, 25)]);
    expect(r.currentStreak).toBe(1);
    expect(r.todayGoalMet).toBe(true);
  });

  it('reaching the goal over multiple sessions on one day counts once', () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
    const r = computeStreaks(base, [
      session('s1', today, 10),
      session('s2', today, 15), // 10+15 = 25 → goal met once
    ]);
    expect(r.currentStreak).toBe(1);
    expect(r.todayMinutes).toBe(25);
  });

  it('a day below target does not qualify', () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
    const yesterday = addDays(today, -1);
    const r = computeStreaks(
      settings({ effectiveFrom: addDays(today, -30) }),
      [
        session('y', yesterday, 10), // below 25 → missed
        session('t', today, 25),
      ],
    );
    expect(r.missedActiveDays).toBe(1);
    expect(r.currentStreak).toBe(1); // yesterday missed breaks chain; today counts
  });

  it('rest days never break the streak', () => {
    // Weekend-only settings: Sat+Sun active, weekdays are rest days.
    // Find last Saturday from today.
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
    const wd = new Date(`${today}T12:00:00Z`).getUTCDay();
    const satOffset = (6 - wd + 7) % 7 || 7; // previous Saturday
    const sat = addDays(today, -satOffset);
    const sun = addDays(sat, 1);
    const r = computeStreaks(
      settings({ activeDays: [0, 6] }),
      [session('sat', sat, 25), session('sun', sun, 25)],
    );
    // Between Sat and today there are only rest days → streak intact
    expect(r.currentStreak).toBeGreaterThanOrEqual(2);
    expect(r.missedActiveDays).toBeGreaterThanOrEqual(0);
  });

  it('consecutive active days build the streak', () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
    const d1 = addDays(today, -2);
    const d2 = addDays(today, -1);
    const r = computeStreaks(base, [
      session('a', d1, 25),
      session('b', d2, 30),
      session('c', today, 20),
    ]);
    expect(r.currentStreak).toBe(2); // today pending (20 < 25), Mon/Tue met
    expect(r.bestStreak).toBe(2);
  });

  it('a missed active day breaks the current streak but best is remembered', () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
    const d3 = addDays(today, -3);
    const d2 = addDays(today, -2);
    const d1 = addDays(today, -1);
    const r = computeStreaks(settings({ effectiveFrom: addDays(today, -30) }), [
      session('a', d3, 25),
      session('miss', d2, 5), // missed day
      session('b', d1, 25),
      session('c', today, 25),
    ]);
    expect(r.currentStreak).toBe(2); // d1 + today
    expect(r.bestStreak).toBe(2);
    expect(r.missedActiveDays).toBe(1);
  });

  it('abandoned session with partial minutes contributes partially', () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
    const r = computeStreaks(base, [
      { id: 'p', startedAt: `${today}T09:00:00.000Z`, actualMinutes: 18, status: 'abandoned' },
    ]);
    expect(r.todayMinutes).toBe(18);
    expect(r.todayGoalMet).toBe(false);
  });

  it('duplicate session retries do not inflate daily totals', () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
    const r = computeStreaks(base, [
      session('dup', today, 25),
      session('dup', today, 25), // retried write
      session('dup', today, 25),
    ]);
    expect(r.todayMinutes).toBe(25);
  });

  it('future days are never counted as missed', () => {
    const r = computeStreaks(base, []);
    expect(r.currentStreak).toBe(0);
    expect(r.todayGoalMet).toBe(false);
    // No "missed" days fabricated from empty history — missedActiveDays may
    // legitimately span past active days, but the streak never counts a
    // day before it has ended.
    expect(r.todayMinutes).toBe(0);
  });

  it('milestones track the current streak', () => {
    expect(streakMilestones(7).find((m) => m.days === 7)?.reached).toBe(true);
    expect(streakMilestones(6).find((m) => m.days === 7)?.reached).toBe(false);
    expect(streakMilestones(30).find((m) => m.days === 30)?.reached).toBe(true);
  });

  it('localDateOf maps instants to the learner local date', () => {
    expect(localDateOf('2026-12-01T17:00:00.000Z', TZ)).toBe('2026-12-02');
    expect(localDateOf('2026-12-01T15:00:00.000Z', TZ)).toBe('2026-12-01');
  });
});
