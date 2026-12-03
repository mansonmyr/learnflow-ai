import { describe, expect, it } from 'vitest';

import {
  CourseDraftValidationError,
  SCHEMA_VERSION,
  draftReadyToConfirm,
  emptyManualDraft,
  isCourseDraftValid,
  validateCourseDraft,
} from '../src/domain/courseSchema';

function validDraft() {
  return {
    ...emptyManualDraft(),
    title: { value: 'Intro to Machine Learning', provenance: 'user_entered' as const },
    modules: [
      {
        localId: 'mod-1',
        title: 'Week 1: Regression',
        description: { value: 'Linear regression basics', provenance: 'source_stated' as const },
        sortOrder: 0,
        estimatedMinutes: { value: 120, provenance: 'source_stated' as const },
        tasks: [
          {
            localId: 'task-1',
            title: 'Watch lecture 1',
            sortOrder: 0,
            estimatedMinutes: { value: 45, provenance: 'source_stated' as const },
            dueDate: { value: '2026-12-05', provenance: 'source_stated' as const },
            sourcePage: 2,
            completedMinutes: 0,
          },
        ],
      },
    ],
  };
}

describe('course draft schema', () => {
  it('accepts a well-formed draft', () => {
    const draft = validateCourseDraft(validDraft());
    expect(draft.schemaVersion).toBe(SCHEMA_VERSION);
    expect(draft.modules).toHaveLength(1);
    expect(draft.modules[0].tasks[0].dueDate.value).toBe('2026-12-05');
  });

  it('accepts a blank manual draft with everything null', () => {
    const draft = validateCourseDraft(emptyManualDraft());
    expect(draft.title.value).toBeNull();
    expect(draft.modules).toEqual([]);
  });

  it('keeps unknown values null rather than fabricating them', () => {
    const draft = validateCourseDraft(emptyManualDraft());
    expect(draft.estimatedTotalMinutes.value).toBeNull();
    expect(draft.estimatedTotalMinutes.provenance).toBe('unknown');
    expect(draft.targetCompletionDate.value).toBeNull();
  });

  it('allows a null title in the draft, but draftReadyToConfirm blocks saving', () => {
    const draft = validateCourseDraft({
      ...validDraft(),
      title: { value: null, provenance: 'user_entered' },
    });
    const { ready, reasons } = draftReadyToConfirm(draft);
    expect(ready).toBe(false);
    expect(reasons.some((r) => r.includes('title'))).toBe(true);
  });

  it('draftReadyToConfirm requires at least one module or task', () => {
    const blank = validateCourseDraft(emptyManualDraft());
    const { ready, reasons } = draftReadyToConfirm({
      ...blank,
      title: { value: 'A Course', provenance: 'user_entered' },
    });
    expect(ready).toBe(false);
    expect(reasons.some((r) => r.includes('module or task'))).toBe(true);
  });

  it('a complete draft is ready to confirm', () => {
    const { ready, reasons } = draftReadyToConfirm(validateCourseDraft(validDraft()));
    expect(ready).toBe(true);
    expect(reasons).toHaveLength(0);
  });

  it('rejects malformed AI output: wrong types', () => {
    const bad = {
      ...validDraft(),
      modules: 'not an array',
    };
    expect(() => validateCourseDraft(bad)).toThrow(CourseDraftValidationError);
  });

  it('rejects malformed AI output: invalid date format', () => {
    const bad = validDraft();
    bad.modules[0].tasks[0].dueDate = { value: '05/12/2026', provenance: 'source_stated' };
    expect(() => validateCourseDraft(bad)).toThrow(CourseDraftValidationError);
    try {
      validateCourseDraft(bad);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(CourseDraftValidationError);
      expect(JSON.stringify((e as CourseDraftValidationError).issues)).toContain('YYYY-MM-DD');
    }
  });

  it('rejects negative and absurd estimates', () => {
    const bad = validDraft();
    bad.modules[0].estimatedMinutes = { value: -5, provenance: 'source_stated' };
    expect(() => validateCourseDraft(bad)).toThrow(CourseDraftValidationError);

    const bad2 = validDraft();
    bad2.estimatedTotalMinutes = { value: 999999999, provenance: 'derived' };
    expect(() => validateCourseDraft(bad2)).toThrow(CourseDraftValidationError);
  });

  it('tolerates empty task titles while editing; readiness blocks saving them', () => {
    const draft = validDraft();
    draft.modules[0].tasks[0].title = '   ';
    const parsed = validateCourseDraft(draft); // schema accepts (editing tolerance)
    const { ready, reasons } = draftReadyToConfirm(parsed);
    expect(ready).toBe(false);
    expect(reasons.some((r) => r.includes('needs a title'))).toBe(true);
  });

  it('rejects unknown provenance values', () => {
    const bad = validDraft();
    (bad as Record<string, unknown>).title = { value: 'X', provenance: 'guessed' };
    expect(() => validateCourseDraft(bad)).toThrow();
  });

  it('rejects a wrong schema version', () => {
    const bad = { ...validDraft(), schemaVersion: 99 };
    expect(() => validateCourseDraft(bad)).toThrow();
  });

  it('reports structured issues for recoverable UI errors', () => {
    const bad = validDraft();
    bad.modules[0].tasks[0].dueDate = { value: 'tomorrow', provenance: 'source_stated' };
    try {
      validateCourseDraft(bad);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(CourseDraftValidationError);
      const issues = (e as CourseDraftValidationError).issues;
      expect(issues.length).toBeGreaterThan(0);
      expect(issues[0].path.length).toBeGreaterThan(0);
    }
  });

  it('isCourseDraftValid is a non-throwing structural check', () => {
    expect(isCourseDraftValid(validDraft())).toBe(true);
    expect(isCourseDraftValid({ garbage: true })).toBe(false);
    expect(isCourseDraftValid(null)).toBe(false);
  });
});
