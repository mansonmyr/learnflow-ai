/**
 * Study Plan Streaks (Phase 5A §7) — pure calculation over actual
 * focus-session records.
 *
 * A study day qualifies when summed actualMinutes across that LOCAL day
 * (learner's IANA timezone) reaches the configured daily goal. Rest days
 * never break the streak; today never counts as missed until the local day
 * has ended. Goal changes are dated (effectiveFrom) so history is not
 * silently rewritten.
 */

export interface StreakSettings {
  dailyGoalMinutes: number;
  /** ISO date 'YYYY-MM-DD' the goal became effective. */
  effectiveFrom: string;
  /** Active study weekdays (0=Sun..6=Sat). */
  activeDays: number[];
  timezone: string;
  confirmedAt: string; // ISO
}

export const STREAK_GOAL_CHOICES = [15, 25, 30, 45] as const;
export const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

export function defaultStreakSettings(timezone: string): StreakSettings {
  return {
    dailyGoalMinutes: 25,
    effectiveFrom: new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date()),
    activeDays: [1, 2, 3, 4, 5], // Mon–Fri by default
    timezone,
    confirmedAt: new Date().toISOString(),
  };
}

export interface StreakSessionInput {
  id: string;
  startedAt: string; // ISO UTC
  actualMinutes: number;
  status: string;
}

/** Local date 'YYYY-MM-DD' of an ISO instant in a timezone. */
export function localDateOf(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(iso));
}

/** Today's local date in the timezone. */
export function todayIn(timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
}

/** Add N days to a YYYY-MM-DD string (UTC arithmetic is exact for date-only). */
export function addDays(date: string, delta: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Weekday (0-6) of a YYYY-MM-DD date. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

/** Deduplicate sessions by id and drop zero/negative-minute records. */
export function sanitizeSessions(sessions: StreakSessionInput[]): StreakSessionInput[] {
  const seen = new Set<string>();
  return sessions.filter((s) => {
    if (seen.has(s.id)) return false;
    seen.add(s.id);
    return s.actualMinutes > 0;
  });
}

/** Minutes per local date, deduplicated (prevents duplicate inflation). */
export function minutesByDate(
  sessions: StreakSessionInput[],
  timezone: string,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const s of sanitizeSessions(sessions)) {
    const date = localDateOf(s.startedAt, timezone);
    totals.set(date, (totals.get(date) ?? 0) + s.actualMinutes);
  }
  return totals;
}

/** Effective goal for a given local date (goal changes are dated). */
export function effectiveGoal(settings: StreakSettings, date: string): number {
  return date >= settings.effectiveFrom ? settings.dailyGoalMinutes : settings.dailyGoalMinutes;
}

export interface DayStatus {
  date: string;
  minutes: number;
  goalMet: boolean;
  isRestDay: boolean;
  isFuture: boolean;
}

/**
 * Qualifying-day map over a date range. A day is:
 *  - active + goalMet: counts toward streak continuity
 *  - rest day: never breaks the streak
 *  - future: not yet evaluated
 */
export function dayStatuses(
  settings: StreakSettings,
  sessions: StreakSessionInput[],
  fromDate: string,
  toDate: string,
): DayStatus[] {
  const totals = minutesByDate(sessions, settings.timezone);
  const today = todayIn(settings.timezone);
  const statuses: DayStatus[] = [];
  for (let d = fromDate; d <= toDate; d = addDays(d, 1)) {
    const isRestDay = !settings.activeDays.includes(weekdayOf(d));
    statuses.push({
      date: d,
      minutes: totals.get(d) ?? 0,
      goalMet: (totals.get(d) ?? 0) >= effectiveGoal(settings, d) && (totals.get(d) ?? 0) > 0,
      isRestDay,
      isFuture: d > today,
    });
  }
  return statuses;
}

export interface StreakResult {
  currentStreak: number;
  bestStreak: number;
  /** Days missed (active days before today with minutes below goal). */
  missedActiveDays: number;
  todayMinutes: number;
  todayGoalMet: boolean;
}

/**
 * Current + best streak over the full history.
 *
 * Current streak walks backward from the most recent evaluated day
 * (today if it already qualifies, otherwise yesterday). Rest days never
 * break it; a missed active day does. Days before the goal's effectiveFrom
 * use the same goal (no historical data implies no qualifying days anyway).
 */
export function computeStreaks(
  settings: StreakSettings,
  sessions: StreakSessionInput[],
  lookbackDays = 365,
): StreakResult {
  const today = todayIn(settings.timezone);
  const from = addDays(today, -lookbackDays);
  const statuses = dayStatuses(settings, sessions, from, today);

  const todayStatus = statuses[statuses.length - 1];
  const todayMinutes = todayStatus?.minutes ?? 0;

  // Current streak: walk backward from today (or yesterday if today not yet met).
  let currentStreak = 0;
  let idx = statuses.length - 1;
  if (todayStatus && !todayStatus.goalMet) idx -= 1; // today pending — not yet counted, not yet broken
  let brokeByMiss = false;
  while (idx >= 0 && !brokeByMiss) {
    const day = statuses[idx];
    if (day.isRestDay || day.goalMet) {
      currentStreak += day.goalMet ? 1 : 0;
      idx -= 1;
    } else {
      brokeByMiss = true; // missed active day ends the streak
    }
  }

  // Best streak over the whole window.
  let best = 0;
  let running = 0;
  for (const day of statuses) {
    if (day.goalMet) {
      running += 1;
      best = Math.max(best, running);
    } else if (!day.isRestDay && day.date < today) {
      running = 0; // missed active day (in the past) resets
    }
  }

  // A day is "missed" only inside the learner's active span: from the
  // earliest recorded session (the learner's actual engagement) — but never
  // before the goal's effective date — up to today. Days before the learner
  // started are never counted as missed.
  const sessionDates = statuses
    .filter((d) => d.minutes > 0)
    .map((d) => d.date)
    .sort();
  const spanStart = sessionDates.length > 0
    ? (sessionDates[0] > settings.effectiveFrom ? sessionDates[0] : settings.effectiveFrom)
    : undefined;
  const missedActiveDays = statuses.filter(
    (d) =>
      d.date < today &&
      spanStart !== undefined &&
      d.date >= spanStart &&
      !d.isRestDay &&
      !d.goalMet,
  ).length;

  return {
    currentStreak,
    bestStreak: best,
    missedActiveDays,
    todayMinutes,
    todayGoalMet: todayStatus?.goalMet ?? false,
  };
}

/** Milestones (7/14/30/60/100 days), based on current streak. */
export function streakMilestones(currentStreak: number): { days: number; reached: boolean }[] {
  return [7, 14, 30, 60, 100].map((days) => ({ days, reached: currentStreak >= days }));
}
