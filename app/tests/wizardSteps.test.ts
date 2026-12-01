import { describe, expect, it } from 'vitest';

import { emptyManualDraft, type CourseDraft } from '../src/domain/courseSchema';
import {
  WIZARD_STEPS,
  canAdvance,
  stepIndexForKey,
  validateStep,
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
  it('defines exactly five steps in the required order', () => {
    expect(WIZARD_STEPS.map((s) => s.key)).toEqual([
      'source',
      'details',
      'structure',
      'workload',
      'review',
    ]);
  });

  it('maps step keys to indices', () => {
    expect(stepIndexForKey('source')).toBe(0);
    expect(stepIndexForKey('review')).toBe(4);
  });
});

describe('validateStep', () => {
  it('source: requires a chosen source', () => {
    expect(validateStep('source', emptyManualDraft(), false).canContinue).toBe(false);
    expect(validateStep('source', emptyManualDraft(), true).canContinue).toBe(true);
  });

  it('details: blocks missing or too-short titles', () => {
    expect(validateStep('details', emptyManualDraft(), true).canContinue).toBe(false);
    expect(validateStep('details', emptyManualDraft(), true).messages).toContain(
      'Course title is required.',
    );
    const short = draftWith({ title: { value: 'A', provenance: 'user_entered' } });
    expect(validateStep('details', short, true).messages).toContain(
      'Course title is too short.',
    );
    expect(validateStep('details', titledDraft(), true).canContinue).toBe(true);
  });

  it('structure: requires at least one module or task', () => {
    const result = validateStep('structure', titledDraft(), true);
    expect(result.canContinue).toBe(false);
    expect(result.messages[0]).toContain('at least one module');
  });

  it('structure: reports empty module and task titles precisely', () => {
    const draft = draftWith({
      title: { value: 'A Real Course', provenance: 'user_entered' },
      modules: [
        {
          localId: 'm1',
          title: '',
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
    const result = validateStep('structure', draft, true);
    expect(result.canContinue).toBe(false);
    expect(result.messages).toContain('Module 1 needs a title.');
    expect(result.messages.some((m) => m.includes('needs a title'))).toBe(true);
  });

  it('structure: accepts a complete structure', () => {
    expect(validateStep('structure', structuredDraft(), true).canContinue).toBe(true);
  });

  it('workload: allows entirely unknown estimates and dates', () => {
    expect(validateStep('workload', structuredDraft(), true).canContinue).toBe(true);
    expect(validateStep('workload', structuredDraft(), true).messages).toHaveLength(0);
  });

  it('workload: detects end date before start date', () => {
    const bad = draftWith({
      title: { value: 'A Real Course', provenance: 'user_entered' },
      startDate: { value: '2026-12-10', provenance: 'user_entered' },
      endDate: { value: '2026-12-01', provenance: 'user_entered' },
    });
    const result = validateStep('workload', bad, true);
    expect(result.canContinue).toBe(false);
    expect(result.messages[0]).toContain('end date is before the start date');
  });

  it('workload: detects target completion before start', () => {
    const bad = draftWith({
      title: { value: 'A Real Course', provenance: 'user_entered' },
      startDate: { value: '2026-12-10', provenance: 'user_entered' },
      targetCompletionDate: { value: '2026-12-01', provenance: 'user_entered' },
    });
    expect(validateStep('workload', bad, true).canContinue).toBe(false);
  });

  it('review: applies full save-time readiness', () => {
    const complete = structuredDraft();
    expect(validateStep('review', complete, true).canContinue).toBe(true);

    const noTitle = draftWith({ modules: structuredDraft().modules });
    expect(validateStep('review', noTitle, true).canContinue).toBe(false);
  });
});

describe('canAdvance', () => {
  it('gates each step on its own validation', () => {
    expect(canAdvance('details', emptyManualDraft(), true)).toBe(false);
    expect(canAdvance('details', titledDraft(), true)).toBe(true);
    expect(canAdvance('review', structuredDraft(), true)).toBe(true);
  });
});
