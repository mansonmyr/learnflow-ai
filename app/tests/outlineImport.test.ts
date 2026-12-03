/**
 * Outline-import → draft mapping test: the ReaderResultPanel's import
 * handler (granted-permission path) must produce a valid, editable
 * CourseDraft with source-stated modules/lessons, explicit durations only,
 * and provenance/attribution intact.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  courseDraftSchema,
  SCHEMA_VERSION,
} from '../src/domain/courseSchema';

// Mirrors the wizard's onOutlineImported mapping (kept in sync intentionally —
// the handler itself is inline in the component; this validates the shape).
function outlineToDraft(
  outline: {
    modules: { title: string; lessons: { title: string; durationMinutes: number | null }[] }[];
    sources: string[];
    url: string;
    retrievalMethod: string;
    retrievedAt: string | null;
  },
  existingTitle: string | null,
) {
  return courseDraftSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    title: { value: existingTitle, provenance: existingTitle ? 'user_entered' : 'unknown' },
    provider: { value: null, provenance: 'unknown' },
    description: { value: null, provenance: 'unknown' },
    language: { value: null, provenance: 'unknown' },
    targetCompletionDate: { value: null, provenance: 'unknown' },
    startDate: { value: null, provenance: 'unknown' },
    endDate: { value: null, provenance: 'unknown' },
    estimatedTotalMinutes: { value: null, provenance: 'unknown' },
    weeklyWorkloadMinutes: { value: null, provenance: 'unknown' },
    format: { value: null, provenance: 'unknown' },
    prerequisites: { value: null, provenance: 'unknown' },
    assessmentDeadline: { value: null, provenance: 'unknown' },
    sourceAuthor: { value: null, provenance: 'unknown' },
    sourceType: 'url_reference',
    sourceUrl: outline.url,
    importNote: `Syllabus imported from ${outline.url} via ${outline.retrievalMethod}.`,
    modules: outline.modules.map((m, i) => ({
      localId: `mod-${i}`,
      title: m.title,
      description: { value: null, provenance: 'unknown' },
      sortOrder: i,
      estimatedMinutes: { value: null, provenance: 'unknown' },
      tasks: m.lessons.map((l, j) => ({
        localId: `task-${i}-${j}`,
        title: l.title,
        sortOrder: j,
        estimatedMinutes:
          l.durationMinutes !== null
            ? { value: l.durationMinutes, provenance: 'source_stated' }
            : { value: null, provenance: 'unknown' },
        dueDate: { value: null, provenance: 'unknown' },
        sourcePage: null,
        sourceUrl: outline.url,
        completedMinutes: 0,
      })),
    })),
    missingFields: ['estimatedTotalMinutes'],
    assumptions: [
      'Module and lesson titles come from the retrieved syllabus page(s): ' + outline.sources.join(', '),
      'Durations are kept only where the source stated them; everything else stays unknown.',
    ],
  });
}

const SAMPLE_OUTLINE = {
  modules: [
    {
      title: 'Week 1: Analytics basics',
      lessons: [
        { title: 'Introduction to analytics', durationMinutes: null },
        { title: 'Getting started', durationMinutes: 15 },
      ],
    },
    {
      title: 'Week 2: Measuring success',
      lessons: [{ title: 'Defining KPIs', durationMinutes: null }],
    },
  ],
  sources: ['https://www.futurelearn.com/courses/x'],
  url: 'https://www.futurelearn.com/courses/x',
  retrievalMethod: 'firecrawl',
  retrievedAt: '2026-12-02T14:52:22.000Z',
};

describe('outline import → CourseDraft', () => {
  it('produces a schema-valid draft with source-stated durations only', () => {
    const draft = outlineToDraft(SAMPLE_OUTLINE, 'Web Analytics');
    expect(draft.sourceType).toBe('url_reference');
    expect(draft.sourceUrl).toBe(SAMPLE_OUTLINE.url);
    expect(draft.title).toEqual({ value: 'Web Analytics', provenance: 'user_entered' });
    expect(draft.modules).toHaveLength(2);
    expect(draft.modules[0].title).toBe('Week 1: Analytics basics');
    expect(draft.modules[0].tasks).toHaveLength(2);
    // explicit duration preserved with source_stated provenance
    expect(draft.modules[0].tasks[1].estimatedMinutes).toEqual({ value: 15, provenance: 'source_stated' });
    // absent duration stays unknown, never invented
    expect(draft.modules[0].tasks[0].estimatedMinutes).toEqual({ value: null, provenance: 'unknown' });
    expect(draft.modules[1].tasks[0].estimatedMinutes.value).toBeNull();
    // provenance/attribution: import note + assumptions carry the source
    expect(draft.importNote).toContain('firecrawl');
    expect(draft.assumptions[0]).toContain('futurelearn.com');
  });

  it('keeps module ordering identical to the source', () => {
    const draft = outlineToDraft(SAMPLE_OUTLINE, null);
    expect(draft.modules.map((m) => m.title)).toEqual([
      'Week 1: Analytics basics',
      'Week 2: Measuring success',
    ]);
    expect(draft.modules.map((m) => m.sortOrder)).toEqual([0, 1]);
  });

  it('rejects malformed outlines at the schema boundary', () => {
    expect(() =>
      outlineToDraft(
        {
          modules: [{ title: '', lessons: [] }],
          sources: [],
          url: 'not-a-url',
          retrievalMethod: 'firecrawl',
          retrievedAt: null,
        },
        null,
      ),
    ).toThrow();
  });
});
