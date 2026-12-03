/**
 * PlannerWizard unit tests — course filtering, workload accounting and
 * wizard-result contract. The deterministic engine itself is covered by
 * studyPlanner.test.ts and stays untouched.
 */
import { describe, expect, it } from 'vitest';

import type { PlannerTask, StudyBlock } from '../src/domain/studyPlanner';
import { generateStudyPlan, defaultStudyPreferences } from '../src/domain/studyPlanner';

function task(overrides: Partial<PlannerTask>): PlannerTask {
  return {
    id: 't',
    courseId: 'c1',
    courseTitle: 'Course One',
    moduleId: null,
    title: 'Task',
    estimatedMinutes: 60,
    completedMinutes: 0,
    dueDate: null,
    priority: 'normal',
    status: 'not_started',
    sortOrder: 0,
    ...overrides,
  };
}

describe('planner wizard inputs', () => {
  const prefs = defaultStudyPreferences('Asia/Kuala_Lumpur');
  const windows = [
    { id: 'w1', weekday: 1, localStart: '19:00', localEnd: '21:00', isActive: true },
    { id: 'w2', weekday: 3, localStart: '19:00', localEnd: '21:30', isActive: true },
  ];

  const tasks: PlannerTask[] = [
    task({ id: 'a', courseId: 'c1', courseTitle: 'Course One', estimatedMinutes: 60 }),
    task({ id: 'b', courseId: 'c1', courseTitle: 'Course One', estimatedMinutes: 30 }),
    task({ id: 'c', courseId: 'c2', courseTitle: 'Course Two', estimatedMinutes: 90 }),
    task({ id: 'd', courseId: 'c2', courseTitle: 'Course Two', estimatedMinutes: null }), // unknown stays unknown
  ];

  it('wizard course selection filters the deterministic engine input', () => {
    const filter = new Set(['c1']);
    const selected = tasks.filter((t) => filter.has(t.courseId));
    const result = generateStudyPlan({
      nowIso: '2026-12-02T09:00:00.000Z',
      preferences: prefs,
      weeklyWindows: windows,
      exceptions: [],
      tasks: selected,
      existingBlocks: [],
    });
    expect(result.ok).toBe(true);
    // Every proposed block carries the selected course's id and title
    for (const b of result.proposedBlocks) {
      expect(b.courseId).toBe('c1');
      expect(b.courseTitle).toBe('Course One');
    }
    // Course Two's tasks never appear as proposals
    for (const b of result.proposedBlocks) {
      expect(b.courseId).not.toBe('c2');
    }
  });

  it('unknown durations remain identifiable (unscheduled, never fabricated)', () => {
    const result = generateStudyPlan({
      nowIso: '2026-12-02T09:00:00.000Z',
      preferences: prefs,
      weeklyWindows: windows,
      exceptions: [],
      tasks: [task({ id: 'd', estimatedMinutes: null, title: 'Unknown lesson' })],
      existingBlocks: [],
    });
    const unknown = result.unscheduled.find((u) => u.reason.toLowerCase().includes('estimate'));
    expect(unknown || result.unscheduled.length > 0).toBeTruthy();
  });

  it('wizard availability is passed straight to the engine (no second engine)', () => {
    const empty = generateStudyPlan({
      nowIso: '2026-12-02T09:00:00.000Z',
      preferences: prefs,
      weeklyWindows: [],
      exceptions: [],
      tasks,
      existingBlocks: [],
    });
    const withWindows = generateStudyPlan({
      nowIso: '2026-12-02T09:00:00.000Z',
      preferences: prefs,
      weeklyWindows: windows,
      exceptions: [],
      tasks,
      existingBlocks: [],
    });
    // Without windows nothing can be scheduled; with windows the engine places blocks
    expect(empty.proposedBlocks).toHaveLength(0);
    expect(withWindows.proposedBlocks.length).toBeGreaterThan(0);
  });

  it('generation is a pure preview: existing blocks are returned untouched', () => {
    const protectedBlock: StudyBlock = {
      id: 'blk-1',
      taskId: 'a',
      courseId: 'c1',
      title: 'Existing completed',
      localDate: '2026-12-03',
      startAt: '2026-12-03T11:00:00.000Z',
      endAt: '2026-12-03T12:00:00.000Z',
      timezone: 'Asia/Kuala_Lumpur',
      plannedMinutes: 60,
      status: 'completed',
      isLocked: false,
      source: 'planner',
    };
    const result = generateStudyPlan({
      nowIso: '2026-12-02T09:00:00.000Z',
      preferences: prefs,
      weeklyWindows: windows,
      exceptions: [],
      tasks,
      existingBlocks: [protectedBlock],
    });
    expect(result.blocks).toContainEqual(protectedBlock);
  });
});
