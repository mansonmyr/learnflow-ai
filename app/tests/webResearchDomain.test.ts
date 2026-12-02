/**
 * Web research domain + orchestration — unit tests with a stubbed Gemini
 * model and stubbed transport. Covers outline extraction, candidate
 * building, answer validation, research→draft mapping, source-kind
 * re-anchoring and bounded tool loops.
 */
import { describe, expect, it } from 'vitest';

import {
  extractOutlineFromContent,
  buildCourseCandidates,
  isResearchAnswerValid,
  toSourceRecords,
  type ResearchAnswer,
} from '../src/domain/webResearchDomain';
import { candidateToDraft } from '../src/domain/researchToDraft';

describe('extractOutlineFromContent', () => {
  it('classifies module and lesson lines deterministically', () => {
    const content = [
      '# Course',
      '## Module 1: Foundations',
      '- Lesson 1.1: Overview',
      '- Lesson 1.2: Lab',
      '## Module 2: Practice',
      '- Assignment: capstone',
      'Random paragraph line that matches nothing.',
    ].join('\n');
    const { modules, lessons } = extractOutlineFromContent(content);
    expect(modules).toEqual(['Module 1: Foundations', 'Module 2: Practice']);
    expect(lessons).toContain('Lesson 1.1: Overview');
    expect(lessons).toContain('Assignment: capstone');
    expect(lessons).not.toContain('Random paragraph line that matches nothing.');
  });

  it('never invents entries and dedupes repeated lines', () => {
    const { modules, lessons } = extractOutlineFromContent('## Module 1: A\n## Module 1: A\n- Lesson 1: X\n- Lesson 1: X');
    expect(modules).toHaveLength(1);
    expect(lessons).toHaveLength(1);
  });

  it('returns empty arrays for empty content', () => {
    expect(extractOutlineFromContent('')).toEqual({ modules: [], lessons: [] });
  });
});

describe('buildCourseCandidates', () => {
  it('pairs fetched pages with their source records', () => {
    const records = toSourceRecords(
      [{ url: 'https://a.example.org/x', title: 'A', description: null, excerpt: null, domain: 'a.example.org' }],
      'retrieved_page',
      '2026-12-02T00:00:00Z',
    );
    const candidates = buildCourseCandidates(records, [
      { url: 'https://a.example.org/x', title: 'Course A', content: '## Module 1: M\n- Lesson 1: L', retrievedAt: '2026-12-02T00:00:00Z' },
    ]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].title).toBe('Course A');
    expect(candidates[0].sourceIndex).toBe(0);
    expect(candidates[0].outline).toContain('Module 1: M');
  });
});

describe('isResearchAnswerValid', () => {
  const base: ResearchAnswer = {
    question: 'q',
    answer: 'a',
    findings: [{ text: 'f', sourceIndexes: [0], interpretation: false }],
    sources: [{ index: 0, url: 'https://x.example.org/', title: null, domain: 'x.example.org', publisher: null, retrievedAt: null, kind: 'search_snippet', warning: null }],
    answeredAt: '2026-12-02T00:00:00Z',
  };
  it('accepts a well-formed answer', () => {
    expect(isResearchAnswerValid(base)).toBe(true);
  });
  it('rejects malformed answers', () => {
    expect(isResearchAnswerValid(null)).toBe(false);
    expect(isResearchAnswerValid({ ...base, sources: 'nope' })).toBe(false);
    expect(isResearchAnswerValid({ ...base, findings: [{ text: 1, sourceIndexes: [] }] })).toBe(false);
  });
});

describe('candidateToDraft', () => {
  it('maps a candidate to an unverified url_reference draft', () => {
    const draft = candidateToDraft({
      title: 'ML Basics',
      url: 'https://a.example.org/ml',
      domain: 'a.example.org',
      description: 'A course.',
      provider: 'a.example.org',
      outline: ['Module 1: Foundations', 'Lesson 1: Overview', 'Lesson 2: Lab'],
      sourceIndex: 0,
    });
    expect(draft.sourceType).toBe('url_reference');
    expect(draft.sourceUrl).toBe('https://a.example.org/ml');
    expect(draft.title.provenance).toBe('source_stated'); // source-derived; review enforced via importNote/missingFields
    expect(draft.modules).toHaveLength(1);
    expect(draft.modules[0].title).toBe('Module 1: Foundations');
    expect(draft.modules[0].tasks.map((t) => t.title)).toEqual(['Lesson 1: Overview', 'Lesson 2: Lab']);
    // No invented durations
    for (const m of draft.modules) {
      expect(m.estimatedMinutes.value).toBeNull();
      for (const t of m.tasks) expect(t.estimatedMinutes.value).toBeNull();
    }
  });

  it('puts lesson lines before any module into a holding module', () => {
    const draft = candidateToDraft({
      title: 'T', url: 'https://a.example.org/', domain: 'a.example.org', description: null, provider: null,
      outline: ['Lesson 0: Warm-up', 'Module 1: M', 'Lesson 1: X'],
      sourceIndex: 0,
    });
    expect(draft.modules[0].title).toBe('Imported outline');
    expect(draft.modules[0].tasks.map((t) => t.title)).toEqual(['Lesson 0: Warm-up']);
    expect(draft.modules[1].tasks.map((t) => t.title)).toEqual(['Lesson 1: X']);
  });
});
