/**
 * Merge-quality tests for section-based AI processing.
 * All model responses are mocked — no quota is consumed.
 */
import { describe, expect, it } from 'vitest';

import { validateCourseDraft, type CourseDraft } from '../src/domain/courseSchema';
import { mergeDrafts } from '../src/services/courseExtractionService';
import { splitIntoSections } from '../src/services/courseExtractionService';

function makeDraft(moduleCount: number, tasksPerModule: number): CourseDraft {
  return validateCourseDraft({
    schemaVersion: 1,
    title: { value: 'Section Course', provenance: 'ai_proposed' },
    provider: { value: null, provenance: 'unknown' },
    description: { value: null, provenance: 'unknown' },
    language: { value: null, provenance: 'unknown' },
    format: { value: null, provenance: 'unknown' },
    prerequisites: { value: null, provenance: 'unknown' },
    targetCompletionDate: { value: null, provenance: 'unknown' },
    startDate: { value: null, provenance: 'unknown' },
    endDate: { value: null, provenance: 'unknown' },
    assessmentDeadline: { value: null, provenance: 'unknown' },
    estimatedTotalMinutes: { value: null, provenance: 'unknown' },
    weeklyWorkloadMinutes: { value: null, provenance: 'unknown' },
    sourceType: 'ai_proposed',
    sourceUrl: null,
    sourceDocumentName: null,
    importNote: null,
    modules: Array.from({ length: moduleCount }, (_, m) => ({
      localId: `src-${m}-mod`,
      title: `Module ${m + 1}`,
      description: { value: null, provenance: 'unknown' },
      sortOrder: m,
      estimatedMinutes: { value: 60, provenance: 'ai_proposed' },
      tasks: Array.from({ length: tasksPerModule }, (_, t) => ({
        localId: `src-${m}-t${t}`,
        title: `Task ${m + 1}.${t + 1}`,
        sortOrder: t,
        estimatedMinutes: { value: 30, provenance: 'ai_proposed' },
        dueDate: { value: null, provenance: 'unknown' },
        sourcePage: null,
        completedMinutes: 0,
      })),
    })),
    missingFields: [],
    assumptions: [],
  });
}

describe('mergeDrafts — section merge quality', () => {
  it('appends later-section modules after earlier ones', () => {
    const a = makeDraft(2, 2);
    const b = makeDraft(3, 2);
    const merged = validateCourseDraft(mergeDrafts(a, b));
    expect(merged.modules).toHaveLength(5);
    expect(merged.modules[0].title).toBe('Module 1');
    expect(merged.modules[4].title).toBe('Module 3');
    // sortOrder is contiguous after merge
    merged.modules.forEach((m, i) => expect(m.sortOrder).toBe(i));
  });

  it('creates no duplicate module or task local ids', () => {
    const a = makeDraft(2, 2);
    const b = makeDraft(2, 2);
    const merged = validateCourseDraft(mergeDrafts(a, b));
    const moduleIds = merged.modules.map((m) => m.localId);
    expect(new Set(moduleIds).size).toBe(moduleIds.length);
    const taskIds = merged.modules.flatMap((m) => m.tasks.map((t) => t.localId));
    expect(new Set(taskIds).size).toBe(taskIds.length);
  });

  it('keeps earlier values and only fills nulls from later sections', () => {
    const a = makeDraft(1, 1);
    a.title = { value: 'First Title', provenance: 'ai_proposed' };
    const b = makeDraft(1, 1);
    b.title = { value: 'Second Title', provenance: 'ai_proposed' };
    const merged = validateCourseDraft(mergeDrafts(a, b));
    expect(merged.title.value).toBe('First Title');
  });

  it('produces a schema-valid result that passes full validation', () => {
    const merged = mergeDrafts(makeDraft(2, 2), makeDraft(3, 3));
    // validateCourseDraft throws if the merged shape is invalid
    const validated = validateCourseDraft(merged);
    expect(validated.schemaVersion).toBe(1);
  });

  it('union-merges missingFields and assumptions from all sections', () => {
    const a = makeDraft(1, 1);
    a.missingFields = ['assessmentDeadline'];
    a.assumptions = ['durations estimated'];
    const b = makeDraft(1, 1);
    b.missingFields = ['assessmentDeadline', 'endDate'];
    b.assumptions = ['module order follows source order'];
    const merged = validateCourseDraft(mergeDrafts(a, b));
    expect(merged.missingFields.filter((f) => f === 'assessmentDeadline')).toHaveLength(1);
    expect(merged.missingFields).toContain('endDate');
    expect(merged.assumptions).toHaveLength(2);
  });
});
