/**
 * Deterministic Phase 3 Adaptive Study Planner & Missed-Session Recovery Engine.
 *
 * Operates completely independently of Gemini or any generative AI model.
 * Given identical validated inputs, timezone, protected blocks, and
 * algorithmVersion ('v1'), it produces identical deterministic results.
 */

export const PLANNER_ALGORITHM_VERSION = 'v1' as const;

export type StudyPreferences = {
  timezone: string; // IANA timezone, e.g. 'Asia/Kuala_Lumpur'
  planningHorizonDays: number; // default 7, range 7..28
  preferredBlockMinutes: number; // default 50
  minBlockMinutes: number; // default 15
  maxBlockMinutes: number; // default 90
  maxDailyMinutes: number; // default 120
  bufferMinutes: number; // default 10
  focusMinutes: number; // default 25
  shortBreakMinutes: number; // default 5
};

export function defaultStudyPreferences(timezone?: string): StudyPreferences {
  let detected = 'Asia/Kuala_Lumpur';
  if (timezone) {
    detected = timezone;
  } else {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (tz) detected = tz;
    } catch {
      // keep default
    }
  }
  return {
    timezone: detected,
    planningHorizonDays: 7,
    preferredBlockMinutes: 50,
    minBlockMinutes: 15,
    maxBlockMinutes: 90,
    maxDailyMinutes: 120,
    bufferMinutes: 10,
    focusMinutes: 25,
    shortBreakMinutes: 5,
  };
}

/** 0 = Sunday, 1 = Monday, ..., 6 = Saturday */
export type WeeklyAvailabilityWindow = {
  id: string;
  weekday: number;
  localStart: string; // 'HH:MM'
  localEnd: string; // 'HH:MM'
  isActive: boolean;
};

export type AvailabilityException = {
  id: string;
  date: string; // 'YYYY-MM-DD' in learner's timezone
  kind: 'blocked' | 'custom';
  localStart?: string; // 'HH:MM' for custom
  localEnd?: string; // 'HH:MM' for custom
  note?: string;
};

export type PlannerTask = {
  id: string;
  courseId: string;
  courseTitle: string;
  moduleId: string | null;
  title: string;
  estimatedMinutes: number | null;
  completedMinutes: number;
  dueDate: string | null; // 'YYYY-MM-DD'
  priority: 'low' | 'normal' | 'high';
  status: 'not_started' | 'in_progress' | 'completed';
  sortOrder: number;
  splitAllowed?: boolean;
  sourceUrl?: string | null;
};

export type StudyBlockStatus =
  | 'planned'
  | 'completed'
  | 'missed'
  | 'cancelled';

export type StudyBlockSource = 'planner' | 'manual' | 'recovery';

export type StudyBlock = {
  id: string;
  courseId: string;
  courseTitle?: string;
  taskId: string;
  title: string;
  startAt: string; // ISO UTC timestamp
  endAt: string; // ISO UTC timestamp
  localDate: string; // 'YYYY-MM-DD' in learner's timezone
  timezone: string;
  status: StudyBlockStatus;
  isLocked: boolean;
  source: StudyBlockSource;
  algorithmVersion: string;
  plannedMinutes: number;
  actualMinutes?: number | null;
};

export type UnscheduledReason =
  | 'missing_estimate'
  | 'no_availability'
  | 'deadline_conflict'
  | 'daily_limit'
  | 'insufficient_window';

export type UnscheduledTaskItem = {
  taskId: string;
  courseId: string;
  title: string;
  remainingMinutes: number | null;
  dueDate: string | null;
  reason: UnscheduledReason;
  explanation: string;
};

export type PlannerInput = {
  nowIso: string; // Reference start time (ISO UTC)
  preferences: StudyPreferences;
  weeklyWindows: WeeklyAvailabilityWindow[];
  exceptions: AvailabilityException[];
  tasks: PlannerTask[];
  existingBlocks: StudyBlock[];
  sourceMode?: 'planner' | 'recovery';
};

export type PlannerOutput = {
  ok: boolean;
  error?: string;
  algorithmVersion: typeof PLANNER_ALGORITHM_VERSION;
  /** All blocks in the proposed schedule (preserved protected + new draft blocks). */
  blocks: StudyBlock[];
  /** Only the newly proposed blocks (useful for diff/preview). */
  proposedBlocks: StudyBlock[];
  /** Unscheduled tasks or remaining unallocated minutes with reasons. */
  unscheduled: UnscheduledTaskItem[];
  summary: {
    totalPlannedMinutes: number;
    totalUnscheduledMinutes: number;
    scheduledTaskCount: number;
    unscheduledTaskCount: number;
  };
};

// ------------------------------------------------------------------ Timezone Helpers

const dtfPartsCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timezone: string): Intl.DateTimeFormat {
  let fmt = dtfPartsCache.get(timezone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    dtfPartsCache.set(timezone, fmt);
  }
  return fmt;
}

export function isValidTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Format an epoch ms timestamp as 'YYYY-MM-DD' and weekday (0..6) in `timezone`. */
export function getLocalDateInfo(
  epochMs: number,
  timezone: string,
): { date: string; weekday: number; hour: number; minute: number } {
  const parts = getPartsFormatter(timezone).formatToParts(new Date(epochMs));
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour === '24' ? '00' : map.hour);
  const minute = Number(map.minute);
  const date = `${map.year}-${map.month}-${map.day}`;
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { date, weekday, hour, minute };
}

/**
 * Convert a local wall-clock date ('YYYY-MM-DD') and time ('HH:MM') in an
 * IANA timezone into UTC epoch milliseconds. Handles DST transitions accurately.
 */
export function localDateTimeToUtcMs(
  localDate: string,
  localTime: string,
  timezone: string,
): number {
  const [y, m, d] = localDate.split('-').map(Number);
  const [hh, mm] = localTime.split(':').map(Number);
  const targetUtcAsIfUtc = Date.UTC(y, m - 1, d, hh, mm, 0, 0);

  // Iterative fixed-point offset resolution (2 passes handle DST boundaries)
  let guess = targetUtcAsIfUtc;
  for (let i = 0; i < 3; i++) {
    const local = getLocalDateInfo(guess, timezone);
    const [ly, lm, ld] = local.date.split('-').map(Number);
    const localAsUtc = Date.UTC(ly, lm - 1, ld, local.hour, local.minute, 0, 0);
    const diff = targetUtcAsIfUtc - localAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}

export function addDaysToLocalDate(localDate: string, days: number): string {
  const [y, m, d] = localDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseTimeMinutes(hhmm: string): number | null {
  const match = hhmm.match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

// ------------------------------------------------------------------ Interval Math

type TimeInterval = {
  startMs: number;
  endMs: number;
  localDate: string;
};

function subtractInterval(
  intervals: TimeInterval[],
  blockStart: number,
  blockEnd: number,
): TimeInterval[] {
  const next: TimeInterval[] = [];
  for (const iv of intervals) {
    if (blockEnd <= iv.startMs || blockStart >= iv.endMs) {
      next.push(iv);
      continue;
    }
    if (blockStart > iv.startMs) {
      next.push({ startMs: iv.startMs, endMs: blockStart, localDate: iv.localDate });
    }
    if (blockEnd < iv.endMs) {
      next.push({ startMs: blockEnd, endMs: iv.endMs, localDate: iv.localDate });
    }
  }
  return next;
}

function priorityRank(p: PlannerTask['priority']): number {
  return p === 'high' ? 0 : p === 'normal' ? 1 : 2;
}

function isProtectedBlock(block: StudyBlock): boolean {
  return (
    block.status === 'completed' ||
    block.isLocked ||
    block.source === 'manual'
  );
}

// ------------------------------------------------------------------ Main Engine

export function generateStudyPlan(input: PlannerInput): PlannerOutput {
  const { preferences, weeklyWindows, exceptions, tasks, existingBlocks } = input;
  const timezone = preferences.timezone;

  if (!isValidTimezone(timezone)) {
    return {
      ok: false,
      error: `Invalid timezone "${timezone}". Select a valid IANA timezone in Settings.`,
      algorithmVersion: PLANNER_ALGORITHM_VERSION,
      blocks: existingBlocks,
      proposedBlocks: [],
      unscheduled: [],
      summary: {
        totalPlannedMinutes: 0,
        totalUnscheduledMinutes: 0,
        scheduledTaskCount: 0,
        unscheduledTaskCount: 0,
      },
    };
  }

  const activeWindows = weeklyWindows.filter((w) => w.isActive);
  const customExceptions = exceptions.filter((e) => e.kind === 'custom');
  if (activeWindows.length === 0 && customExceptions.length === 0) {
    return {
      ok: false,
      error:
        'No active study availability windows are configured. Add at least one weekly study window in Settings before generating a plan.',
      algorithmVersion: PLANNER_ALGORITHM_VERSION,
      blocks: existingBlocks,
      proposedBlocks: [],
      unscheduled: [],
      summary: {
        totalPlannedMinutes: 0,
        totalUnscheduledMinutes: 0,
        scheduledTaskCount: 0,
        unscheduledTaskCount: 0,
      },
    };
  }

  const nowMs = Date.parse(input.nowIso);
  if (Number.isNaN(nowMs)) {
    return {
      ok: false,
      error: 'Invalid reference timestamp.',
      algorithmVersion: PLANNER_ALGORITHM_VERSION,
      blocks: existingBlocks,
      proposedBlocks: [],
      unscheduled: [],
      summary: {
        totalPlannedMinutes: 0,
        totalUnscheduledMinutes: 0,
        scheduledTaskCount: 0,
        unscheduledTaskCount: 0,
      },
    };
  }

  const horizonDays = Math.min(28, Math.max(1, preferences.planningHorizonDays || 7));
  const minBlock = Math.max(5, preferences.minBlockMinutes || 15);
  const maxBlock = Math.max(minBlock, preferences.maxBlockMinutes || 90);
  const preferredBlock = Math.min(
    maxBlock,
    Math.max(minBlock, preferences.preferredBlockMinutes || 50),
  );
  const maxDaily = Math.max(minBlock, preferences.maxDailyMinutes || 120);
  const bufferMs = Math.max(0, preferences.bufferMinutes || 0) * 60_000;

  const startLocalDate = getLocalDateInfo(nowMs, timezone).date;

  // 1. Build candidate availability intervals across horizon
  let candidateIntervals: TimeInterval[] = [];
  for (let dayOffset = 0; dayOffset < horizonDays; dayOffset++) {
    const localDate = addDaysToLocalDate(startLocalDate, dayOffset);
    const dayEx = exceptions.filter((e) => e.date === localDate);

    // Full-day block exception
    const fullDayBlocked = dayEx.some(
      (e) => e.kind === 'blocked' && (!e.localStart || !e.localEnd),
    );
    if (fullDayBlocked) continue;

    // Determine day's windows (custom overrides weekly if present)
    const customs = dayEx.filter((e) => e.kind === 'custom' && e.localStart && e.localEnd);
    const weekday = new Date(
      Date.UTC(
        Number(localDate.slice(0, 4)),
        Number(localDate.slice(5, 7)) - 1,
        Number(localDate.slice(8, 10)),
      ),
    ).getUTCDay();

    const rawDayWindows =
      customs.length > 0
        ? customs.map((c) => ({ localStart: c.localStart!, localEnd: c.localEnd! }))
        : activeWindows
            .filter((w) => w.weekday === weekday)
            .map((w) => ({ localStart: w.localStart, localEnd: w.localEnd }));

    let dayIntervals: TimeInterval[] = [];
    for (const win of rawDayWindows) {
      const sMin = parseTimeMinutes(win.localStart);
      const eMin = parseTimeMinutes(win.localEnd);
      if (sMin === null || eMin === null || eMin <= sMin) continue;
      let startMs = localDateTimeToUtcMs(localDate, win.localStart, timezone);
      const endMs = localDateTimeToUtcMs(localDate, win.localEnd, timezone);
      if (endMs <= nowMs) continue;
      if (startMs < nowMs) {
        // Round up to next 5-minute boundary for clean block starts
        const fiveMin = 5 * 60_000;
        startMs = Math.ceil(nowMs / fiveMin) * fiveMin;
      }
      if (endMs > startMs) {
        dayIntervals.push({ startMs, endMs, localDate });
      }
    }

    // Subtract partial-day blocked periods
    for (const blk of dayEx.filter(
      (e) => e.kind === 'blocked' && e.localStart && e.localEnd,
    )) {
      const bStart = localDateTimeToUtcMs(localDate, blk.localStart!, timezone);
      const bEnd = localDateTimeToUtcMs(localDate, blk.localEnd!, timezone);
      if (bEnd > bStart) {
        dayIntervals = subtractInterval(dayIntervals, bStart, bEnd);
      }
    }

    candidateIntervals.push(...dayIntervals);
  }

  candidateIntervals.sort((a, b) => a.startMs - b.startMs);

  // 2. Preserve protected blocks (completed, locked, manual) & historical missed/cancelled
  const preservedBlocks = existingBlocks.filter(
    (b) => isProtectedBlock(b) || b.status === 'missed' || b.status === 'cancelled',
  );

  // Track already-allocated minutes per localDate from completed/locked/manual planned blocks
  const dailyUsedMinutes = new Map<string, number>();
  for (const blk of preservedBlocks) {
    if (blk.status === 'cancelled' || blk.status === 'missed') continue;
    const sMs = Date.parse(blk.startAt);
    const eMs = Date.parse(blk.endAt);
    if (!Number.isNaN(sMs) && !Number.isNaN(eMs)) {
      candidateIntervals = subtractInterval(
        candidateIntervals,
        sMs - bufferMs,
        eMs + bufferMs,
      );
    }
    const mins = blk.plannedMinutes || Math.round((eMs - sMs) / 60_000);
    dailyUsedMinutes.set(blk.localDate, (dailyUsedMinutes.get(blk.localDate) ?? 0) + mins);
  }

  // Subtract already-scheduled protected minutes from task remaining time
  const protectedMinutesByTask = new Map<string, number>();
  for (const blk of preservedBlocks) {
    if (blk.status === 'planned' && (blk.isLocked || blk.source === 'manual')) {
      protectedMinutesByTask.set(
        blk.taskId,
        (protectedMinutesByTask.get(blk.taskId) ?? 0) + blk.plannedMinutes,
      );
    }
  }

  // 3. Separate unschedulable (missing estimate) from schedulable tasks
  const unscheduled: UnscheduledTaskItem[] = [];
  const schedulable: (PlannerTask & { remainingMinutes: number })[] = [];

  for (const task of tasks) {
    if (task.status === 'completed') continue;
    if (task.estimatedMinutes === null || task.estimatedMinutes <= 0) {
      unscheduled.push({
        taskId: task.id,
        courseId: task.courseId,
        title: task.title,
        remainingMinutes: null,
        dueDate: task.dueDate,
        reason: 'missing_estimate',
        explanation:
          'No duration estimate is set for this lesson. Add an estimated duration before scheduling.',
      });
      continue;
    }
    const alreadyProtected = protectedMinutesByTask.get(task.id) ?? 0;
    const remaining = Math.max(0, task.estimatedMinutes - task.completedMinutes - alreadyProtected);
    if (remaining <= 0) continue;
    schedulable.push({ ...task, remainingMinutes: remaining });
  }

  // 4. Deterministic sort: earliest due date first, then priority, then sortOrder
  schedulable.sort((a, b) => {
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    const pDiff = priorityRank(a.priority) - priorityRank(b.priority);
    if (pDiff !== 0) return pDiff;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.id.localeCompare(b.id);
  });

  // 5. First-fit deterministic allocation
  const proposedBlocks: StudyBlock[] = [];
  const scheduledTaskIds = new Set<string>();
  const sourceLabel: StudyBlockSource = input.sourceMode ?? 'planner';

  for (const task of schedulable) {
    let remaining = task.remainingMinutes;
    let sawDeadlineConflict = false;
    let sawDailyLimit = false;
    let sawInsufficientWindow = false;
    const splitAllowed = task.splitAllowed !== false;

    let idx = 0;
    while (remaining > 0 && idx < candidateIntervals.length) {
      const iv = candidateIntervals[idx];

      // Deadline hard check: never silently schedule after dueDate
      if (task.dueDate && iv.localDate > task.dueDate) {
        sawDeadlineConflict = true;
        idx += 1;
        continue;
      }

      const usedToday = dailyUsedMinutes.get(iv.localDate) ?? 0;
      const dailyRemaining = maxDaily - usedToday;
      if (dailyRemaining < minBlock && remaining >= minBlock) {
        sawDailyLimit = true;
        idx += 1;
        continue;
      }

      const ivMinutes = Math.floor((iv.endMs - iv.startMs) / 60_000);
      const minRequired = splitAllowed ? Math.min(minBlock, remaining) : remaining;
      if (ivMinutes < minRequired) {
        sawInsufficientWindow = true;
        idx += 1;
        continue;
      }

      const targetChunk = splitAllowed
        ? Math.min(preferredBlock, remaining, ivMinutes, dailyRemaining)
        : Math.min(remaining, ivMinutes, dailyRemaining);

      if (targetChunk < minRequired || targetChunk <= 0) {
        if (dailyRemaining < minRequired) sawDailyLimit = true;
        else sawInsufficientWindow = true;
        idx += 1;
        continue;
      }

      const blockStartMs = iv.startMs;
      const blockEndMs = blockStartMs + targetChunk * 60_000;
      const blockId = `blk-${task.id}-${blockStartMs}`;

      proposedBlocks.push({
        id: blockId,
        courseId: task.courseId,
        courseTitle: task.courseTitle,
        taskId: task.id,
        title: task.title,
        startAt: new Date(blockStartMs).toISOString(),
        endAt: new Date(blockEndMs).toISOString(),
        localDate: iv.localDate,
        timezone,
        status: 'planned',
        isLocked: false,
        source: sourceLabel,
        algorithmVersion: PLANNER_ALGORITHM_VERSION,
        plannedMinutes: targetChunk,
        actualMinutes: null,
      });

      scheduledTaskIds.add(task.id);
      remaining -= targetChunk;
      dailyUsedMinutes.set(iv.localDate, usedToday + targetChunk);

      // Subtract block + buffer from candidate intervals
      candidateIntervals = subtractInterval(
        candidateIntervals,
        blockStartMs,
        blockEndMs + bufferMs,
      );
      // Reset index since candidateIntervals shifted
      idx = 0;
    }

    if (remaining > 0) {
      let reason: UnscheduledReason = 'no_availability';
      let explanation =
        'Not enough available study time in the current planning horizon.';
      if (sawDeadlineConflict) {
        reason = 'deadline_conflict';
        explanation = `Could not fit ${remaining} remaining minutes before the due date (${task.dueDate}).`;
      } else if (sawDailyLimit) {
        reason = 'daily_limit';
        explanation = `Daily study cap (${maxDaily} min/day) prevented scheduling ${remaining} remaining minutes.`;
      } else if (sawInsufficientWindow) {
        reason = 'insufficient_window';
        explanation = `Available windows were shorter than the minimum block size (${minBlock} min) for ${remaining} remaining minutes.`;
      }
      unscheduled.push({
        taskId: task.id,
        courseId: task.courseId,
        title: task.title,
        remainingMinutes: remaining,
        dueDate: task.dueDate,
        reason,
        explanation,
      });
    }
  }

  const allBlocks = [...preservedBlocks, ...proposedBlocks].sort((a, b) =>
    a.startAt.localeCompare(b.startAt),
  );

  const totalPlannedMinutes = proposedBlocks.reduce(
    (s, b) => s + b.plannedMinutes,
    0,
  );
  const totalUnscheduledMinutes = unscheduled.reduce(
    (s, u) => s + (u.remainingMinutes ?? 0),
    0,
  );

  return {
    ok: true,
    algorithmVersion: PLANNER_ALGORITHM_VERSION,
    blocks: allBlocks,
    proposedBlocks,
    unscheduled,
    summary: {
      totalPlannedMinutes,
      totalUnscheduledMinutes,
      scheduledTaskCount: scheduledTaskIds.size,
      unscheduledTaskCount: unscheduled.length,
    },
  };
}

// ------------------------------------------------------------------ Missed-Session Recovery

export type RecoveryInput = {
  nowIso: string;
  missedBlockIds: string[];
  /** Optional actual minutes recorded on missed blocks (partial progress). */
  actualMinutesByBlockId?: Record<string, number>;
  preferences: StudyPreferences;
  weeklyWindows: WeeklyAvailabilityWindow[];
  exceptions: AvailabilityException[];
  tasks: PlannerTask[];
  existingBlocks: StudyBlock[];
};

export type RecoveryPlanResult = {
  ok: boolean;
  error?: string;
  missedBlocks: StudyBlock[];
  plan: PlannerOutput;
  movedTaskTitles: string[];
  overdueTaskTitles: string[];
  explanation: string;
};

/**
 * Deterministic missed-session recovery.
 * 1. Marks target blocks as 'missed' (never 'completed').
 * 2. Applies any recorded actualMinutes to the task's completedMinutes.
 * 3. Preserves completed, locked, and manually protected blocks.
 * 4. Rebuilds future draft blocks idempotently (deterministic block IDs).
 */
export function planMissedSessionRecovery(input: RecoveryInput): RecoveryPlanResult {
  const missedSet = new Set(input.missedBlockIds);
  const actualMap = input.actualMinutesByBlockId ?? {};

  const additionalCompletedByTask = new Map<string, number>();
  const updatedExistingBlocks: StudyBlock[] = [];
  const missedBlocks: StudyBlock[] = [];

  for (const blk of input.existingBlocks) {
    if (missedSet.has(blk.id)) {
      // Idempotency: if already marked missed, do not double-count actualMinutes
      const alreadyMissed = blk.status === 'missed';
      const recordedActual = !alreadyMissed
        ? Math.max(0, actualMap[blk.id] ?? blk.actualMinutes ?? 0)
        : blk.actualMinutes ?? 0;

      if (!alreadyMissed && recordedActual > 0) {
        additionalCompletedByTask.set(
          blk.taskId,
          (additionalCompletedByTask.get(blk.taskId) ?? 0) + recordedActual,
        );
      }

      const missedBlk: StudyBlock = {
        ...blk,
        status: 'missed',
        isLocked: false,
        actualMinutes: recordedActual,
      };
      missedBlocks.push(missedBlk);
      updatedExistingBlocks.push(missedBlk);
    } else {
      updatedExistingBlocks.push(blk);
    }
  }

  const adjustedTasks = input.tasks.map((t) => {
    const extra = additionalCompletedByTask.get(t.id) ?? 0;
    if (extra === 0) return t;
    return {
      ...t,
      completedMinutes: t.completedMinutes + extra,
    };
  });

  const plan = generateStudyPlan({
    nowIso: input.nowIso,
    preferences: input.preferences,
    weeklyWindows: input.weeklyWindows,
    exceptions: input.exceptions,
    tasks: adjustedTasks,
    existingBlocks: updatedExistingBlocks,
    sourceMode: 'recovery',
  });

  const todayLocal = getLocalDateInfo(
    Date.parse(input.nowIso),
    input.preferences.timezone,
  ).date;

  const movedTaskTitles = Array.from(
    new Set(plan.proposedBlocks.map((b) => b.title)),
  );
  const overdueTaskTitles = adjustedTasks
    .filter((t) => t.status !== 'completed' && t.dueDate && t.dueDate < todayLocal)
    .map((t) => t.title);

  const explanationParts: string[] = [];
  if (missedBlocks.length > 0) {
    explanationParts.push(
      `${missedBlocks.length} missed session${missedBlocks.length > 1 ? 's' : ''} recorded in history.`,
    );
  }
  if (movedTaskTitles.length > 0) {
    explanationParts.push(
      `Proposed ${plan.proposedBlocks.length} recovery block${plan.proposedBlocks.length > 1 ? 's' : ''} for: ${movedTaskTitles.join(', ')}.`,
    );
  }
  if (plan.unscheduled.length > 0) {
    explanationParts.push(
      `${plan.unscheduled.length} task${plan.unscheduled.length > 1 ? 's' : ''} could not be scheduled in the current horizon.`,
    );
  }
  if (overdueTaskTitles.length > 0) {
    explanationParts.push(`Overdue tasks: ${overdueTaskTitles.join(', ')}.`);
  }

  return {
    ok: plan.ok,
    error: plan.error,
    missedBlocks,
    plan,
    movedTaskTitles,
    overdueTaskTitles,
    explanation: explanationParts.join(' '),
  };
}

// ------------------------------------------------------------------ In-App Reminders

export type InAppReminder = {
  id: string;
  kind: 'overdue_block' | 'upcoming_block' | 'overdue_task' | 'missed_history';
  title: string;
  detail: string;
  courseId: string;
  taskId?: string;
  linkTo: string;
};

export function computeInAppReminders(input: {
  nowIso: string;
  timezone: string;
  blocks: StudyBlock[];
  tasks: PlannerTask[];
}): InAppReminder[] {
  const nowMs = Date.parse(input.nowIso);
  if (Number.isNaN(nowMs)) return [];
  const todayLocal = getLocalDateInfo(nowMs, input.timezone).date;
  const reminders: InAppReminder[] = [];

  for (const blk of input.blocks) {
    const startMs = Date.parse(blk.startAt);
    const endMs = Date.parse(blk.endAt);
    if (blk.status === 'planned' && !Number.isNaN(endMs) && endMs < nowMs) {
      reminders.push({
        id: `rem-overdue-blk-${blk.id}`,
        kind: 'overdue_block',
        title: `Overdue session: ${blk.title}`,
        detail: `Scheduled for ${blk.localDate}. Mark completed or replan missed work.`,
        courseId: blk.courseId,
        taskId: blk.taskId,
        linkTo: '/planner',
      });
    } else if (
      blk.status === 'planned' &&
      !Number.isNaN(startMs) &&
      startMs >= nowMs &&
      startMs - nowMs <= 24 * 60 * 60_000
    ) {
      reminders.push({
        id: `rem-upcoming-blk-${blk.id}`,
        kind: 'upcoming_block',
        title: `Upcoming session: ${blk.title}`,
        detail: `${blk.plannedMinutes} min on ${blk.localDate}.`,
        courseId: blk.courseId,
        taskId: blk.taskId,
        linkTo: `/courses/${blk.courseId}`,
      });
    }
  }

  for (const task of input.tasks) {
    if (task.status !== 'completed' && task.dueDate && task.dueDate < todayLocal) {
      reminders.push({
        id: `rem-overdue-task-${task.id}`,
        kind: 'overdue_task',
        title: `Overdue task: ${task.title}`,
        detail: `Was due ${task.dueDate}.`,
        courseId: task.courseId,
        taskId: task.id,
        linkTo: `/courses/${task.courseId}`,
      });
    }
  }

  return reminders;
}
