/**
 * DayTimeline layout tests (Stage B): proportional heights, overlap
 * columns, timezone minute mapping, never-hidden overlap rule.
 */
import { describe, expect, it } from 'vitest';

import { layoutDayBlocks, minutesInTz } from '../src/components/planner/DayTimeline';
import type { StudyBlock } from '../src/domain/studyPlanner';

function block(overrides: Partial<StudyBlock>): StudyBlock {
  return {
    id: 'b',
    courseId: 'c1',
    courseTitle: 'Course',
    taskId: 't',
    title: 'Lesson',
    startAt: '2026-12-03T11:00:00.000Z',
    endAt: '2026-12-03T12:00:00.000Z',
    localDate: '2026-12-03',
    timezone: 'Asia/Kuala_Lumpur',
    status: 'planned',
    isLocked: false,
    source: 'planner',
    algorithmVersion: 'test',
    plannedMinutes: 60,
    ...overrides,
  };
}

describe('minutesInTz', () => {
  it('maps an ISO instant to local wall-clock minutes', () => {
    // 2026-12-03T11:00Z == 19:00 in Kuala Lumpur
    expect(minutesInTz('2026-12-03T11:00:00.000Z', 'Asia/Kuala_Lumpur')).toBe(19 * 60);
    expect(minutesInTz('2026-12-03T11:30:00.000Z', 'Asia/Kuala_Lumpur')).toBe(19 * 60 + 30);
  });

  it('returns null for invalid input rather than guessing', () => {
    expect(minutesInTz('not-a-date', 'Asia/Kuala_Lumpur')).toBeNull();
  });
});

describe('layoutDayBlocks', () => {
  const dayStart = (h: number, m = 0) => {
    // KL is UTC+8: 19:00 local == 11:00Z
    const z = new Date(Date.UTC(2026, 11, 3, h - 8, m));
    return z.toISOString();
  };

  it('proportional heights: 30-min block is half a 60-min block; 90-min is 1.5×', () => {
    const b60 = block({ id: 'b60', startAt: dayStart(19), endAt: dayStart(20) });
    const b30 = block({ id: 'b30', startAt: dayStart(20), endAt: dayStart(20, 30) });
    const b90 = block({ id: 'b90', startAt: dayStart(21), endAt: dayStart(22, 30) });
    const layout = layoutDayBlocks([
      { blk: b60, startMin: 19 * 60, endMin: 20 * 60 },
      { blk: b30, startMin: 20 * 60, endMin: 20 * 60 + 30 },
      { blk: b90, startMin: 21 * 60, endMin: 22 * 60 + 30 },
    ]);
    const h60 = layout.find((l) => l.blk.id === 'b60')!.heightPct;
    const h30 = layout.find((l) => l.blk.id === 'b30')!.heightPct;
    const h90 = layout.find((l) => l.blk.id === 'b90')!.heightPct;
    expect(Math.abs(h30 / h60 - 0.5)).toBeLessThan(0.001);
    expect(Math.abs(h90 / h60 - 1.5)).toBeLessThan(0.001);
  });

  it('overlapping blocks land in separate columns (never hidden)', () => {
    const a = block({ id: 'a', startAt: dayStart(19), endAt: dayStart(20) });
    const b = block({ id: 'b', startAt: dayStart(19, 30), endAt: dayStart(20, 30) });
    const layout = layoutDayBlocks([
      { blk: a, startMin: 19 * 60, endMin: 20 * 60 },
      { blk: b, startMin: 19 * 60 + 30, endMin: 20 * 60 + 30 },
    ]);
    expect(layout).toHaveLength(2);
    expect(layout[0].columns).toBe(2);
    expect(layout[0].column).not.toBe(layout[1].column);
  });

  it('non-overlapping blocks share column 0 at full width', () => {
    const a = block({ id: 'a', startAt: dayStart(19), endAt: dayStart(20) });
    const b = block({ id: 'b', startAt: dayStart(20), endAt: dayStart(21) });
    const layout = layoutDayBlocks([
      { blk: a, startMin: 19 * 60, endMin: 20 * 60 },
      { blk: b, startMin: 20 * 60, endMin: 21 * 60 },
    ]);
    expect(layout.every((l) => l.column === 0 && l.columns === 1)).toBe(true);
  });

  it('preserves chronological order', () => {
    const a = block({ id: 'later', startAt: dayStart(21), endAt: dayStart(22) });
    const b = block({ id: 'earlier', startAt: dayStart(19), endAt: dayStart(20) });
    const layout = layoutDayBlocks([
      { blk: a, startMin: 21 * 60, endMin: 22 * 60 },
      { blk: b, startMin: 19 * 60, endMin: 20 * 60 },
    ]);
    expect(layout[0].blk.id).toBe('earlier');
  });
});
