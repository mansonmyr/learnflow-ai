/**
 * Draft-plan editor constraint tests (Phase 5D B1): manual move/resize must
 * respect date-specific blocked dates, custom one-off windows, weekly
 * windows, overlaps, buffers, daily caps and protected blocks.
 */
import { describe, expect, it } from 'vitest';

import {
  applyAdjustment,
  isBlockEditable,
  snapToStep,
  validateAdjustment,
} from '../src/domain/draftPlanEditor';
import type {
  AvailabilityException,
  StudyBlock,
  StudyPreferences,
  WeeklyAvailabilityWindow,
} from '../src/domain/studyPlanner';

const TZ = 'Asia/Kuala_Lumpur';

function prefs(): StudyPreferences {
  return {
    timezone: TZ,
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

function windows(): WeeklyAvailabilityWindow[] {
  return [{ id: 'w1', weekday: 1, localStart: '19:00', localEnd: '21:00', isActive: true }]; // Monday
}

function block(id: string, startLocal: string, minutes: number, overrides: Partial<StudyBlock> = {}): StudyBlock {
  // Monday 2026-12-07 19:00 KL == 11:00Z
  const [h, m] = startLocal.split(':').map(Number);
  const start = Date.UTC(2026, 11, 7, h - 8, m);
  return {
    id,
    courseId: 'c1',
    courseTitle: 'Course',
    taskId: 't',
    title: 'Block ' + id,
    startAt: new Date(start).toISOString(),
    endAt: new Date(start + minutes * 60_000).toISOString(),
    localDate: '2026-12-07',
    timezone: TZ,
    status: 'planned',
    isLocked: false,
    source: 'planner',
    algorithmVersion: 'v1',
    plannedMinutes: minutes,
    ...overrides,
  };
}

function ctx(overrides: Partial<Parameters<typeof validateAdjustment>[1]> = {}) {
  return {
    draftBlocks: [block('a', '19:00', 30)],
    protectedBlocks: [],
    weeklyWindows: windows(),
    exceptions: [],
    preferences: prefs(),
    ...overrides,
  };
}

describe('validateAdjustment — availability', () => {
  it('accepts a move inside the weekly window', () => {
    const r = validateAdjustment(
      { blockId: 'a', newStartUtc: Date.UTC(2026, 11, 7, 11, 30), newPlannedMinutes: 30 },
      ctx(),
    );
    expect(r.ok).toBe(true);
  });

  it('rejects a move outside the weekly window', () => {
    const r = validateAdjustment(
      { blockId: 'a', newStartUtc: Date.UTC(2026, 11, 7, 9, 0), newPlannedMinutes: 30 },
      ctx(),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('outside_availability');
  });

  it('B1: rejects a move onto a date-specific BLOCKED date', () => {
    const exceptions: AvailabilityException[] = [
      { id: 'e1', date: '2026-12-07', kind: 'blocked' },
    ];
    const r = validateAdjustment(
      { blockId: 'a', newStartUtc: Date.UTC(2026, 11, 7, 11, 0), newPlannedMinutes: 30 },
      ctx({ exceptions }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe('outside_availability');
      expect(r.message).toContain('blocked');
    }
  });

  it('B1: custom one-off window REPLACES the weekly pattern for that date', () => {
    const exceptions: AvailabilityException[] = [
      { id: 'e1', date: '2026-12-07', kind: 'custom', localStart: '14:00', localEnd: '16:00' },
    ];
    // 15:00 KL = 07:00Z — outside weekly (Mon 19-21) but inside the custom window
    const r = validateAdjustment(
      { blockId: 'a', newStartUtc: Date.UTC(2026, 11, 7, 7, 0), newPlannedMinutes: 30 },
      ctx({ exceptions }),
    );
    expect(r.ok).toBe(true);
    // 20:00 KL (weekly window) is now REFUSED because custom replaces weekly
    const r2 = validateAdjustment(
      { blockId: 'a', newStartUtc: Date.UTC(2026, 11, 7, 12, 0), newPlannedMinutes: 30 },
      ctx({ exceptions }),
    );
    expect(r2.ok).toBe(false);
  });
});

describe('validateAdjustment — conflicts', () => {
  it('rejects overlap with another draft block', () => {
    const r = validateAdjustment(
      { blockId: 'a', newStartUtc: Date.UTC(2026, 11, 7, 11, 15), newPlannedMinutes: 30 },
      ctx({ draftBlocks: [block('a', '19:00', 30), block('b', '19:30', 30)] }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('overlap');
  });

  it('rejects overlap with a protected (completed/locked) block', () => {
    const protectedBlock = block('p', '19:00', 30, { status: 'completed', isLocked: true });
    const r = validateAdjustment(
      { blockId: 'a', newStartUtc: Date.UTC(2026, 11, 7, 11, 0), newPlannedMinutes: 30 },
      ctx({ protectedBlocks: [protectedBlock] }),
    );
    expect(r.ok).toBe(false);
  });

  it('rejects a buffer violation (< 10 min gap)', () => {
    // b ends 19:30 (11:30Z); a starting 11:35 leaves 5 min < buffer 10
    const r = validateAdjustment(
      { blockId: 'a', newStartUtc: Date.UTC(2026, 11, 7, 11, 35), newPlannedMinutes: 30 },
      ctx({ draftBlocks: [block('a', '19:00', 30), block('b', '19:00', 30)] }),
    );
    // b starts at 19:00 too — overlap rejected first; craft a non-overlap case:
    const r2 = validateAdjustment(
      { blockId: 'a', newStartUtc: Date.UTC(2026, 11, 7, 11, 35), newPlannedMinutes: 25 },
      ctx({ draftBlocks: [block('a', '19:00', 30), block('b', '19:00', 30, { startAt: new Date(Date.UTC(2026, 11, 7, 10, 30)).toISOString(), endAt: new Date(Date.UTC(2026, 11, 7, 11, 30)).toISOString() })] }),
    );
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.reason).toBe('buffer');
  });

  it('rejects exceeding the daily study cap', () => {
    // Custom window 14:00-18:00 KL (06:00-10:00Z); existing b = 120 min
    // (14:00-16:00), adjustment 60 min (16:00-17:00) → 180 > 120 cap,
    // in-window and non-overlapping.
    const exceptions: AvailabilityException[] = [
      { id: 'e1', date: '2026-12-07', kind: 'custom', localStart: '14:00', localEnd: '18:00' },
    ];
    const b = block('b', '19:00', 120);
    b.startAt = new Date(Date.UTC(2026, 11, 7, 6, 0)).toISOString();
    b.endAt = new Date(Date.UTC(2026, 11, 7, 8, 0)).toISOString();
    const r = validateAdjustment(
      { blockId: 'a', newStartUtc: Date.UTC(2026, 11, 7, 8, 10), newPlannedMinutes: 60 },
      ctx({ exceptions, draftBlocks: [block('a', '19:00', 30), b] }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('daily_cap');
  });

  it('rejects an invalid duration (< min block)', () => {
    const r = validateAdjustment(
      { blockId: 'a', newStartUtc: Date.UTC(2026, 11, 7, 11, 0), newPlannedMinutes: 2 },
      ctx(),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe('invalid_duration');
  });
});

describe('helpers', () => {
  it('snapToStep rounds to 15 minutes', () => {
    expect(snapToStep(Date.UTC(2026, 11, 7, 11, 7))).toBe(Date.UTC(2026, 11, 7, 11, 0)); // :07 rounds down
    expect(snapToStep(Date.UTC(2026, 11, 7, 11, 8))).toBe(Date.UTC(2026, 11, 7, 11, 15)); // :08 rounds up
    expect(snapToStep(Date.UTC(2026, 11, 7, 11, 22))).toBe(Date.UTC(2026, 11, 7, 11, 15)); // 22m rounds down
    expect(snapToStep(Date.UTC(2026, 11, 7, 11, 31))).toBe(Date.UTC(2026, 11, 7, 11, 30));
  });

  it('isBlockEditable: planned+unlocked only', () => {
    expect(isBlockEditable(block('x', '19:00', 30))).toBe(true);
    expect(isBlockEditable(block('x', '19:00', 30, { status: 'completed' }))).toBe(false);
    expect(isBlockEditable(block('x', '19:00', 30, { isLocked: true }))).toBe(false);
  });

  it('applyAdjustment moves and resizes the block only', () => {
    const blocks = [block('a', '19:00', 30), block('b', '20:00', 30)];
    const out = applyAdjustment(blocks, {
      blockId: 'a',
      newStartUtc: Date.UTC(2026, 11, 7, 11, 45),
      newPlannedMinutes: 45,
    });
    expect(out[0].plannedMinutes).toBe(45);
    expect(Date.parse(out[0].startAt)).toBe(Date.UTC(2026, 11, 7, 11, 45));
    expect(out[1].plannedMinutes).toBe(30); // untouched
  });
});
