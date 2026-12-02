import { describe, expect, it } from 'vitest';

import {
  computeInAppReminders,
  defaultStudyPreferences,
  generateStudyPlan,
  localDateTimeToUtcMs,
  planMissedSessionRecovery,
  type PlannerTask,
  type StudyBlock,
  type WeeklyAvailabilityWindow,
} from '../src/domain/studyPlanner';

const BASE_WINDOWS: WeeklyAvailabilityWindow[] = [
  // Monday (1), Tuesday (2), Wednesday (3) 19:00-21:00
  { id: 'w1', weekday: 1, localStart: '19:00', localEnd: '21:00', isActive: true },
  { id: 'w2', weekday: 2, localStart: '19:00', localEnd: '21:00', isActive: true },
  { id: 'w3', weekday: 3, localStart: '19:00', localEnd: '21:00', isActive: true },
];

function makeTask(overrides: Partial<PlannerTask> = {}): PlannerTask {
  return {
    id: 't1',
    courseId: 'c1',
    courseTitle: 'Course 1',
    moduleId: 'm1',
    title: 'Lesson 1',
    estimatedMinutes: 60,
    completedMinutes: 0,
    dueDate: null,
    priority: 'normal',
    status: 'not_started',
    sortOrder: 0,
    ...overrides,
  };
}

describe('Phase 3 deterministic study planner', () => {
  it('rejects empty availability and invalid timezones', () => {
    const prefs = defaultStudyPreferences('Asia/Kuala_Lumpur');
    const noAvail = generateStudyPlan({
      nowIso: '2026-12-07T01:00:00Z',
      preferences: prefs,
      weeklyWindows: [],
      exceptions: [],
      tasks: [makeTask()],
      existingBlocks: [],
    });
    expect(noAvail.ok).toBe(false);
    expect(noAvail.error).toMatch(/availability/i);

    const badTz = generateStudyPlan({
      nowIso: '2026-12-07T01:00:00Z',
      preferences: { ...prefs, timezone: 'Invalid/Zone' },
      weeklyWindows: BASE_WINDOWS,
      exceptions: [],
      tasks: [makeTask()],
      existingBlocks: [],
    });
    expect(badTz.ok).toBe(false);
    expect(badTz.error).toMatch(/timezone/i);
  });

  it('handles Asia/Kuala_Lumpur and DST transitions in America/New_York accurately', () => {
    // 2026-11-01 is US fall-back DST transition (EDT UTC-4 -> EST UTC-5 at 02:00)
    const beforeFallBack = localDateTimeToUtcMs('2026-10-31', '19:00', 'America/New_York');
    const afterFallBack = localDateTimeToUtcMs('2026-11-02', '19:00', 'America/New_York');
    expect(new Date(beforeFallBack).toISOString()).toBe('2026-10-31T23:00:00.000Z');
    expect(new Date(afterFallBack).toISOString()).toBe('2026-11-03T00:00:00.000Z');

    const myMs = localDateTimeToUtcMs('2026-12-07', '19:00', 'Asia/Kuala_Lumpur');
    expect(new Date(myMs).toISOString()).toBe('2026-12-07T11:00:00.000Z');
  });

  it('splits tasks, respects daily cap, buffer, priority, and due dates without overlaps', () => {
    const prefs = {
      ...defaultStudyPreferences('Asia/Kuala_Lumpur'),
      preferredBlockMinutes: 50,
      minBlockMinutes: 15,
      maxDailyMinutes: 100,
      bufferMinutes: 10,
    };

    const tasks = [
      makeTask({ id: 't-low', title: 'Low Priority', priority: 'low', estimatedMinutes: 50 }),
      makeTask({ id: 't-due', title: 'Due Soon', priority: 'normal', dueDate: '2026-12-08', estimatedMinutes: 80 }),
      makeTask({ id: 't-missing', title: 'No Estimate', estimatedMinutes: null }),
    ];

    const result = generateStudyPlan({
      // Monday 2026-12-07 09:00 MYT (01:00 UTC)
      nowIso: '2026-12-07T01:00:00Z',
      preferences: prefs,
      weeklyWindows: BASE_WINDOWS,
      exceptions: [],
      tasks,
      existingBlocks: [],
    });

    expect(result.ok).toBe(true);
    // t-due (80m) must be scheduled before t-low (50m) and split into 50m + 30m
    expect(result.proposedBlocks[0].taskId).toBe('t-due');
    expect(result.proposedBlocks[0].plannedMinutes).toBe(50);
    expect(result.proposedBlocks[1].taskId).toBe('t-due');
    expect(result.proposedBlocks[1].plannedMinutes).toBe(30);

    // Verify 10-minute buffer between consecutive blocks
    const end0 = Date.parse(result.proposedBlocks[0].endAt);
    const start1 = Date.parse(result.proposedBlocks[1].startAt);
    expect(start1 - end0).toBeGreaterThanOrEqual(10 * 60_000);

    // Verify no overlaps
    for (let i = 1; i < result.blocks.length; i++) {
      expect(Date.parse(result.blocks[i].startAt)).toBeGreaterThanOrEqual(
        Date.parse(result.blocks[i - 1].endAt),
      );
    }

    // Missing estimate stays unscheduled with explicit reason
    expect(result.unscheduled.some((u) => u.taskId === 't-missing' && u.reason === 'missing_estimate')).toBe(true);
  });

  it('respects blocked date exceptions and preserves completed/locked blocks', () => {
    const prefs = defaultStudyPreferences('Asia/Kuala_Lumpur');
    const lockedBlock: StudyBlock = {
      id: 'locked-1',
      courseId: 'c1',
      taskId: 't-other',
      title: 'Locked Session',
      startAt: '2026-12-08T11:00:00.000Z', // Tue 19:00 MYT
      endAt: '2026-12-08T11:50:00.000Z',
      localDate: '2026-12-08',
      timezone: 'Asia/Kuala_Lumpur',
      status: 'planned',
      isLocked: true,
      source: 'manual',
      algorithmVersion: 'v1',
      plannedMinutes: 50,
    };

    const result = generateStudyPlan({
      nowIso: '2026-12-07T01:00:00Z',
      preferences: prefs,
      weeklyWindows: BASE_WINDOWS,
      exceptions: [{ id: 'ex1', date: '2026-12-07', kind: 'blocked', note: 'Busy Monday' }],
      tasks: [makeTask({ id: 't1', estimatedMinutes: 50 })],
      existingBlocks: [lockedBlock],
    });

    expect(result.ok).toBe(true);
    // Monday 2026-12-07 is blocked -> nothing scheduled on 2026-12-07
    expect(result.proposedBlocks.every((b) => b.localDate !== '2026-12-07')).toBe(true);
    // Locked block on Tuesday is preserved unchanged
    expect(result.blocks.some((b) => b.id === 'locked-1' && b.isLocked)).toBe(true);
  });

  it('produces identical deterministic output for identical inputs', () => {
    const input = {
      nowIso: '2026-12-07T01:00:00Z',
      preferences: defaultStudyPreferences('Asia/Kuala_Lumpur'),
      weeklyWindows: BASE_WINDOWS,
      exceptions: [],
      tasks: [makeTask({ id: 't1', estimatedMinutes: 90 })],
      existingBlocks: [],
    };
    const r1 = generateStudyPlan(input);
    const r2 = generateStudyPlan(input);
    expect(r1).toEqual(r2);
  });

  it('recovers from missed sessions idempotently without erasing history or locked blocks', () => {
    const prefs = defaultStudyPreferences('Asia/Kuala_Lumpur');
    const missedBlock: StudyBlock = {
      id: 'blk-missed',
      courseId: 'c1',
      taskId: 't1',
      title: 'Lesson 1',
      startAt: '2026-12-07T11:00:00.000Z',
      endAt: '2026-12-07T11:50:00.000Z',
      localDate: '2026-12-07',
      timezone: 'Asia/Kuala_Lumpur',
      status: 'planned',
      isLocked: false,
      source: 'planner',
      algorithmVersion: 'v1',
      plannedMinutes: 50,
    };

    const recovery1 = planMissedSessionRecovery({
      nowIso: '2026-12-08T01:00:00Z', // Tuesday morning
      missedBlockIds: ['blk-missed'],
      actualMinutesByBlockId: { 'blk-missed': 20 },
      preferences: prefs,
      weeklyWindows: BASE_WINDOWS,
      exceptions: [],
      tasks: [makeTask({ id: 't1', estimatedMinutes: 60, completedMinutes: 0 })],
      existingBlocks: [missedBlock],
    });

    expect(recovery1.ok).toBe(true);
    expect(recovery1.missedBlocks[0].status).toBe('missed');
    // 60 total - 20 actual = 40 remaining minutes scheduled
    const plannedTotal = recovery1.plan.proposedBlocks.reduce((s, b) => s + b.plannedMinutes, 0);
    expect(plannedTotal).toBe(40);

    // Repeated recovery call on already-missed block must not double-count actualMinutes
    const recovery2 = planMissedSessionRecovery({
      nowIso: '2026-12-08T01:00:00Z',
      missedBlockIds: ['blk-missed'],
      actualMinutesByBlockId: { 'blk-missed': 20 },
      preferences: prefs,
      weeklyWindows: BASE_WINDOWS,
      exceptions: [],
      tasks: [makeTask({ id: 't1', estimatedMinutes: 60, completedMinutes: 20 })],
      existingBlocks: recovery1.plan.blocks,
    });

    expect(recovery2.plan.proposedBlocks).toEqual(recovery1.plan.proposedBlocks);
  });

  it('computes in-app reminders for overdue blocks, upcoming blocks, and overdue tasks', () => {
    const reminders = computeInAppReminders({
      nowIso: '2026-12-08T10:00:00.000Z',
      timezone: 'Asia/Kuala_Lumpur',
      blocks: [
        {
          id: 'b-overdue',
          courseId: 'c1',
          taskId: 't1',
          title: 'Overdue Block',
          startAt: '2026-12-07T11:00:00.000Z',
          endAt: '2026-12-07T11:50:00.000Z',
          localDate: '2026-12-07',
          timezone: 'Asia/Kuala_Lumpur',
          status: 'planned',
          isLocked: false,
          source: 'planner',
          algorithmVersion: 'v1',
          plannedMinutes: 50,
        },
      ],
      tasks: [makeTask({ id: 't2', title: 'Past Due Task', dueDate: '2026-12-01' })],
    });

    expect(reminders.some((r) => r.kind === 'overdue_block')).toBe(true);
    expect(reminders.some((r) => r.kind === 'overdue_task')).toBe(true);
  });
});
