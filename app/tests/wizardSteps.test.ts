import { describe, expect, it } from 'vitest';

import { emptyManualDraft, type CourseDraft } from '../src/domain/courseSchema';
import {
  WIZARD_STEPS,
  canAdvance,
  stepIndexForKey,
  validateAvailabilityWindow,
  validateStep,
  validateTimeline,
} from '../src/domain/wizardSteps';

function draftWith(overrides: Partial<CourseDraft>): CourseDraft {
  return { ...emptyManualDraft(), ...overrides };
}

function titledDraft(): CourseDraft {
  return draftWith({
    title: { value: 'A Real Course', provenance: 'user_entered' },
  });
}

function structuredDraft(): CourseDraft {
  return draftWith({
    title: { value: 'A Real Course', provenance: 'user_entered' },
    modules: [
      {
        localId: 'm1',
        title: 'Module One',
        description: { value: null, provenance: 'unknown' },
        sortOrder: 0,
        estimatedMinutes: { value: 120, provenance: 'user_entered' },
        tasks: [
          {
            localId: 't1',
            title: 'Task One',
            sortOrder: 0,
            estimatedMinutes: { value: 45, provenance: 'user_entered' },
            dueDate: { value: null, provenance: 'unknown' },
            sourcePage: null,
            completedMinutes: 0,
          },
        ],
      },
    ],
  });
}

describe('wizard step model', () => {
  it('defines exactly eight steps in the required order', () => {
    expect(WIZARD_STEPS.map((s) => s.key)).toEqual([
      'source',
      'basics',
      'modules',
      'lessons',
      'workload',
      'timeline',
      'timetable',
      'review',
    ]);
  });

  it('maps step keys to indices', () => {
    expect(stepIndexForKey('source')).toBe(0);
    expect(stepIndexForKey('basics')).toBe(1);
    expect(stepIndexForKey('modules')).toBe(2);
    expect(stepIndexForKey('lessons')).toBe(3);
    expect(stepIndexForKey('workload')).toBe(4);
    expect(stepIndexForKey('timeline')).toBe(5);
    expect(stepIndexForKey('timetable')).toBe(6);
    expect(stepIndexForKey('review')).toBe(7);
  });
});

describe('validateStep', () => {
  it('source: requires a chosen source', () => {
    expect(validateStep('source', emptyManualDraft(), false).canContinue).toBe(false);
    expect(validateStep('source', emptyManualDraft(), true).canContinue).toBe(true);
  });

  it('basics: blocks missing or too-short titles', () => {
    expect(validateStep('basics', emptyManualDraft(), true).canContinue).toBe(false);
    expect(validateStep('basics', emptyManualDraft(), true).messages).toContain(
      'Course title is required.',
    );
    const short = draftWith({ title: { value: 'A', provenance: 'user_entered' } });
    expect(validateStep('basics', short, true).messages).toContain(
      'Course title is too short.',
    );
    expect(validateStep('basics', titledDraft(), true).canContinue).toBe(true);
  });

  it('modules: reports empty module titles precisely', () => {
    const draft = draftWith({
      title: { value: 'A Real Course', provenance: 'user_entered' },
      modules: [
        {
          localId: 'm1',
          title: '',
          description: { value: null, provenance: 'unknown' },
          sortOrder: 0,
          estimatedMinutes: { value: null, provenance: 'unknown' },
          tasks: [],
        },
      ],
    });
    const result = validateStep('modules', draft, true);
    expect(result.canContinue).toBe(false);
    expect(result.messages).toContain('Module 1 needs a title.');
  });

  it('modules: accepts a titled module even with no lessons', () => {
    const draft = draftWith({
      title: { value: 'A Real Course', provenance: 'user_entered' },
      modules: [
        {
          localId: 'm1',
          title: 'Module One',
          description: { value: null, provenance: 'unknown' },
          sortOrder: 0,
          estimatedMinutes: { value: null, provenance: 'unknown' },
          tasks: [],
        },
      ],
    });
    expect(validateStep('modules', draft, true).canContinue).toBe(true);
  });

  it('lessons: empty task titles block continue but lesson-less modules stay valid', () => {
    const draft = draftWith({
      title: { value: 'A Real Course', provenance: 'user_entered' },
      modules: [
        {
          localId: 'm1',
          title: 'Module One',
          description: { value: null, provenance: 'unknown' },
          sortOrder: 0,
          estimatedMinutes: { value: null, provenance: 'unknown' },
          tasks: [
            {
              localId: 't1',
              title: '',
              sortOrder: 0,
              estimatedMinutes: { value: null, provenance: 'unknown' },
              dueDate: { value: null, provenance: 'unknown' },
              sourcePage: null,
              completedMinutes: 0,
            },
          ],
        },
      ],
    });
    const result = validateStep('lessons', draft, true);
    expect(result.canContinue).toBe(false);
    expect(result.messages.some((m) => m.includes('needs a title'))).toBe(true);

    const noTasks = structuredDraft();
    void noTasks;
    // A module with zero tasks: valid but planner-informed
    const emptyTasks = draftWith({
      title: { value: 'A Real Course', provenance: 'user_entered' },
      modules: [
        {
          localId: 'm1',
          title: 'Module One',
          description: { value: null, provenance: 'unknown' },
          sortOrder: 0,
          estimatedMinutes: { value: null, provenance: 'unknown' },
          tasks: [],
        },
      ],
    });
    const res2 = validateStep('lessons', emptyTasks, true);
    expect(res2.canContinue).toBe(true);
    expect(res2.messages[0]).toContain('planner needs');
  });

  it('workload: estimates are entirely optional', () => {
    expect(validateStep('workload', titledDraft(), true).canContinue).toBe(true);
    expect(validateStep('workload', titledDraft(), true).messages).toHaveLength(0);
  });

  it('timeline: detects end date before start date', () => {
    const bad = draftWith({
      title: { value: 'A Real Course', provenance: 'user_entered' },
      startDate: { value: '2026-12-10', provenance: 'user_entered' },
      endDate: { value: '2026-12-01', provenance: 'user_entered' },
    });
    const result = validateStep('timeline', bad, true);
    expect(result.canContinue).toBe(false);
    expect(result.messages[0]).toContain('end date is before the start date');
  });

  it('timeline: detects target completion before start', () => {
    const bad = draftWith({
      title: { value: 'A Real Course', provenance: 'user_entered' },
      startDate: { value: '2026-12-10', provenance: 'user_entered' },
      targetCompletionDate: { value: '2026-12-01', provenance: 'user_entered' },
    });
    expect(validateStep('timeline', bad, true).canContinue).toBe(false);
  });

  it('timeline: entirely empty dates stay valid', () => {
    expect(validateStep('timeline', titledDraft(), true).canContinue).toBe(true);
  });

  it('timetable: always optional', () => {
    expect(validateStep('timetable', titledDraft(), true).canContinue).toBe(true);
    expect(validateStep('timetable', titledDraft(), true).messages).toHaveLength(0);
  });

  it('review: applies full save-time readiness', () => {
    const complete = structuredDraft();
    expect(validateStep('review', complete, true).canContinue).toBe(true);

    const noTitle = draftWith({ modules: structuredDraft().modules });
    expect(validateStep('review', noTitle, true).canContinue).toBe(false);
  });
});

describe('validateTimeline (pure)', () => {
  it('returns no messages for consistent dates', () => {
    expect(validateTimeline({ startDate: '2026-01-01', endDate: '2026-02-01', targetCompletionDate: '2026-01-15' })).toEqual([]);
  });
  it('flags inverted end and target dates', () => {
    expect(validateTimeline({ startDate: '2026-02-01', endDate: '2026-01-01', targetCompletionDate: null }).length).toBe(1);
    expect(validateTimeline({ startDate: '2026-02-01', endDate: null, targetCompletionDate: '2026-01-01' }).length).toBe(1);
  });
});

describe('validateAvailabilityWindow', () => {
  it('accepts a well-formed window', () => {
    expect(validateAvailabilityWindow({ localStart: '19:00', localEnd: '21:00' })).toEqual([]);
  });
  it('rejects inverted and malformed times', () => {
    expect(validateAvailabilityWindow({ localStart: '21:00', localEnd: '19:00' }).length).toBe(1);
    expect(validateAvailabilityWindow({ localStart: '19', localEnd: '21:00' }).length).toBe(1);
  });
});

describe('canAdvance', () => {
  it('gates each step on its own validation', () => {
    expect(canAdvance('basics', emptyManualDraft(), true)).toBe(false);
    expect(canAdvance('basics', titledDraft(), true)).toBe(true);
    expect(canAdvance('timetable', titledDraft(), true)).toBe(true);
    expect(canAdvance('review', structuredDraft(), true)).toBe(true);
  });
});
