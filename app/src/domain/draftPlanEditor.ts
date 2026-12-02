/**
 * Draft-plan editor domain (Phase 5A §4.3): pure validation + adjustment
 * helpers for moving/resizing/allocating proposed blocks. The deterministic
 * generator stays authoritative — these functions only gate MANUAL changes
 * on the SAME constraints the engine respects (availability windows,
 * overlaps, daily cap, buffer, protected blocks).
 *
 * All time math uses epoch ms + the learner's IANA timezone via Intl.
 */

import type { AvailabilityException, StudyBlock, StudyPreferences, WeeklyAvailabilityWindow } from './studyPlanner';

export interface DraftAdjustment {
  blockId: string;
  newStartUtc: number;
  newPlannedMinutes: number;
}

export interface ValidationContext {
  /** Draft blocks (proposed + preserved protected) in their current state. */
  draftBlocks: StudyBlock[];
  /** Completed/locked blocks that must never move or be overlapped. */
  protectedBlocks: StudyBlock[];
  weeklyWindows: WeeklyAvailabilityWindow[];
  /** Date-specific exceptions: blocked dates and custom one-off windows. */
  exceptions: AvailabilityException[];
  preferences: StudyPreferences;
}

export interface ValidationResult {
  ok: boolean;
  reason?: 'outside_availability' | 'overlap' | 'daily_cap' | 'buffer' | 'past_block' | 'invalid_duration';
  message?: string;
}

// ---------------------------------------------------------------- helpers

/** Minutes-since-midnight of an epoch instant in a timezone. */
export function minutesOfDay(ms: number, timezone: string): { minutes: number; weekday: number; localDate: string } {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour12: false,
    weekday: 'short',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });
  const parts = dtf.formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const weekdayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0;
  return {
    minutes: hour * 60 + Number(get('minute')),
    weekday: weekdayMap[get('weekday')] ?? 1,
    localDate: `${get('year')}-${get('month')}-${get('day')}`,
  };
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** Snap epoch ms to the nearest SNAP_MINUTES (directive: 5/15-min snapping). */
export const SNAP_MINUTES = 15;
export function snapToStep(ms: number, stepMinutes = SNAP_MINUTES): number {
  const step = stepMinutes * 60_000;
  return Math.round(ms / step) * step;
}

// ---------------------------------------------------------------- validation

/**
 * Validate a manual move/resize of a DRAFT block against all scheduling
 * constraints (§4.3). Protected blocks (completed/locked) are never
 * validated for movement — the UI must not offer the action for them.
 */
export function validateAdjustment(
  adjustment: DraftAdjustment,
  ctx: ValidationContext,
): ValidationResult {
  const { blockId, newStartUtc, newPlannedMinutes } = adjustment;
  const target = ctx.draftBlocks.find((b) => b.id === blockId);
  if (!target) return { ok: false, reason: 'overlap', message: 'Block not found in the draft.' };
  if (newPlannedMinutes < 5) {
    return { ok: false, reason: 'invalid_duration', message: 'A session must be at least 5 minutes.' };
  }
  const newEnd = newStartUtc + newPlannedMinutes * 60_000;

  // Within availability? Date-specific exceptions take precedence over the
  // weekly pattern: a BLOCKED date always refuses; a custom one-off window
  // replaces the weekly windows for that date (B1).
  const tz = ctx.preferences.timezone;
  const { minutes: startMin, weekday, localDate } = minutesOfDay(newStartUtc, tz);
  const { minutes: endMin } = minutesOfDay(newEnd - 1, tz); // inclusive last minute
  const sameDay = minutesOfDay(newStartUtc, tz).localDate === minutesOfDay(newEnd - 1, tz).localDate;

  const dayExceptions = ctx.exceptions.filter((x) => x.date === localDate);
  const blocked = dayExceptions.find((x) => x.kind === 'blocked');
  if (blocked) {
    return {
      ok: false,
      reason: 'outside_availability',
      message: `${localDate} is blocked in your availability (date-specific exception).`,
    };
  }

  const inWindow = (w: { localStart: string; localEnd: string }) => {
    const [sh, sm] = w.localStart.split(':').map(Number);
    const [eh, em] = w.localEnd.split(':').map(Number);
    const wStart = sh * 60 + sm;
    const wEnd = eh * 60 + em;
    return sameDay && startMin >= wStart && endMin <= wEnd;
  };

  let windowHit: boolean;
  const custom = dayExceptions.filter((x): x is AvailabilityException & { kind: 'custom'; localStart: string; localEnd: string } => x.kind === 'custom');
  if (custom.length > 0) {
    // Custom windows REPLACE the weekly pattern on that date.
    windowHit = custom.some((w) => inWindow(w));
  } else {
    windowHit = ctx.weeklyWindows.some((w) => w.isActive && w.weekday === weekday && inWindow(w));
  }
  if (!windowHit) {
    return {
      ok: false,
      reason: 'outside_availability',
      message: 'That time is outside your availability for that date.',
    };
  }

  // Overlap with any other draft block (excluding the one being moved)?
  for (const b of ctx.draftBlocks) {
    if (b.id === blockId) continue;
    const bStart = Date.parse(b.startAt);
    const bEnd = Date.parse(b.endAt);
    if (overlaps(newStartUtc, newEnd, bStart, bEnd)) {
      return {
        ok: false,
        reason: 'overlap',
        message: `Overlaps "${b.title}" (${new Date(bStart).toLocaleTimeString()}).`,
      };
    }
  }

  // Protected (completed/locked) blocks never move but must not be overlapped.
  for (const p of ctx.protectedBlocks) {
    const pStart = Date.parse(p.startAt);
    const pEnd = Date.parse(p.endAt);
    if (overlaps(newStartUtc, newEnd, pStart, pEnd)) {
      return {
        ok: false,
        reason: 'overlap',
        message: `Overlaps a protected ${p.status}${p.isLocked ? '/locked' : ''} block "${p.title}".`,
      };
    }
  }

  // Buffer between sessions (min gap from neighbours).
  const bufferMs = (ctx.preferences.bufferMinutes || 0) * 60_000;
  for (const b of ctx.draftBlocks) {
    if (b.id === blockId) continue;
    const bStart = Date.parse(b.startAt);
    const bEnd = Date.parse(b.endAt);
    const gapOk =
      newEnd + bufferMs <= bStart || newStartMsGap(bStart, bEnd, newStartUtc, newEnd) >= bufferMs;
    if (!gapOk) {
      return {
        ok: false,
        reason: 'buffer',
        message: `Needs at least ${ctx.preferences.bufferMinutes} min gap from "${b.title}".`,
      };
    }
  }

  // Daily cap for the destination day (all blocks on that local date).
  const dayOfAdjustment = minutesOfDay(newStartUtc, tz).localDate;
  let dayMinutes = newPlannedMinutes;
  for (const b of ctx.draftBlocks) {
    if (b.id === blockId) continue;
    if (minutesOfDay(Date.parse(b.startAt), tz).localDate === dayOfAdjustment) {
      dayMinutes += b.plannedMinutes;
    }
  }
  if (dayMinutes > ctx.preferences.maxDailyMinutes) {
    return {
      ok: false,
      reason: 'daily_cap',
      message: `Daily cap exceeded (${dayMinutes} > ${ctx.preferences.maxDailyMinutes} min on ${dayOfAdjustment}).`,
    };
  }

  return { ok: true };
}

function newStartMsGap(bStart: number, bEnd: number, newStart: number, newEnd: number): number {
  if (newStart >= bEnd) return newStart - bEnd;
  if (newEnd <= bStart) return bStart - newEnd;
  return 0;
}

/** Apply an already-validated adjustment to a draft list (pure). */
export function applyAdjustment(
  blocks: StudyBlock[],
  adjustment: DraftAdjustment,
): StudyBlock[] {
  return blocks.map((b) =>
    b.id === adjustment.blockId
      ? {
          ...b,
          startAt: new Date(adjustment.newStartUtc).toISOString(),
          endAt: new Date(adjustment.newStartUtc + adjustment.newPlannedMinutes * 60_000).toISOString(),
          plannedMinutes: adjustment.newPlannedMinutes,
        }
      : b,
  );
}

/** Can this block be moved at all? Protected blocks are immovable. */
export function isBlockEditable(blk: StudyBlock): boolean {
  return blk.status === 'planned' && !blk.isLocked;
}

/** Detect conflicts introduced by the CURRENT draft (used in Panel 3). */
export function findDraftConflicts(blocks: StudyBlock[]): string[] {
  const conflicts: string[] = [];
  const sorted = [...blocks].sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt));
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    if (overlaps(Date.parse(prev.startAt), Date.parse(prev.endAt), Date.parse(cur.startAt), Date.parse(cur.endAt))) {
      conflicts.push(`"${prev.title}" overlaps "${cur.title}" on ${cur.localDate}.`);
    }
  }
  return conflicts;
}
