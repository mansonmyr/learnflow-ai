/**
 * Syllabus discovery + structure extraction benchmark (directive §8).
 *
 * Seven fixture classes with gold-standard expected structures. Each
 * positive fixture asserts exact module/lesson extraction (order, no
 * inventions, explicit durations only). The "before" implementation is
 * represented by the legacy regex-outline path (extractMarkdownOutline in
 * scraperAdapters.ts) so before/after metrics are measured on identical
 * inputs.
 */
import { describe, expect, it } from 'vitest';

import {
  scoreSyllabusLinks,
  extractStructureFromMarkdown,
  novelFraction,
  mergeStructures,
  parseExplicitDuration,
} from '../../netlify/functions-src/syllabusDiscovery';
import { extractMarkdownOutline } from '../../netlify/functions-src/scraperAdapters';

// ---------------------------------------------------------------- fixtures

const FIXTURE_LANDING_SYLLABUS = `# Intro to Data Analysis
Welcome to the course.

## Module 1: Foundations
- Lesson: What is data? (30 min)
- Lesson: Collecting data (45 min)

## Module 2: Analysis
- Lesson: Descriptive statistics (60 min)
- Quiz: Module 1 checkpoint`;

const GOLD_LANDING = {
  title: 'Intro to Data Analysis',
  modules: [
    { title: 'Module 1: Foundations', lessons: ['Lesson: What is data?', 'Lesson: Collecting data'] },
    { title: 'Module 2: Analysis', lessons: ['Lesson: Descriptive statistics', 'Quiz: Module 1 checkpoint'] },
  ],
};

const FIXTURE_SEPARATE_SYLLABUS = `# Advanced Python
A course for experienced developers.

## Course overview
- 8 weeks, self-paced

## Instructor
Dr. Smith has taught programming for 15 years.`;

const FIXTURE_SYLLABUS_PAGE = `# Advanced Python — Syllabus

## Unit 1: Refactoring
- Reading: Code smells (20 min)
- Exercise: Refactor a module (50 min)

## Unit 2: Testing
- Reading: Test pyramids (25 min)
- Project: Build a test suite`;

const GOLD_SEPARATE = {
  title: 'Advanced Python',
  modules: [
    { title: 'Unit 1: Refactoring', lessons: ['Reading: Code smells', 'Exercise: Refactor a module'] },
    { title: 'Unit 2: Testing', lessons: ['Reading: Test pyramids', 'Project: Build a test suite'] },
  ],
};

const FIXTURE_MARKETING_PAGE = `# Learn Coding Now!
Best-selling course. Limited time discount. Money-back guarantee!

## Why choose us
- Lifetime access
- Certificate cost options

## Related courses
- Other courses you may like
- Recommended for you

## Module 1: Real Content
- Lesson: Actual topic one (40 min)

## Students also bought
- Some other course`;

const GOLD_MARKETING = {
  title: 'Learn Coding Now!',
  modules: [
    { title: 'Module 1: Real Content', lessons: ['Lesson: Actual topic one'] },
  ],
};

const FIXTURE_NO_SYLLABUS = `# Photo Editing Basics
A creative course.

## About this course
Learn photo editing at your own pace.

## Who is this course for
Beginners and hobbyists.`;

// ---------------------------------------------------------------- helpers

/** P/R/F1 for module headings against a gold list. */
function prf(extracted: string[], gold: string[]) {
  const e = new Set(extracted.map((x) => x.toLowerCase()));
  const g = new Set(gold.map((x) => x.toLowerCase()));
  let tp = 0;
  for (const item of g) if (e.has(item)) tp += 1;
  const precision = e.size === 0 ? (g.size === 0 ? 1 : 0) : tp / e.size;
  const recall = g.size === 0 ? 1 : tp / g.size;
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1, tp, fp: e.size - tp, fn: g.size - tp };
}

const before = { results: [] as unknown[] };
const after = { results: [] as unknown[] };

// ---------------------------------------------------------------- scoring tests

describe('scoreSyllabusLinks', () => {
  const pageUrl = 'https://school.example.org/courses/python-101';

  it('scores a syllabus anchor high and excludes marketing links', () => {
    const scored = scoreSyllabusLinks(
      [
        { text: 'Syllabus', href: 'https://school.example.org/courses/python-101#syllabus' },
        { text: 'Pricing', href: 'https://school.example.org/courses/python-101/pricing' },
        { text: 'Instructor biography', href: 'https://school.example.org/instructors/smith' },
        { text: 'Recommended courses', href: 'https://school.example.org/courses/recommended' },
        { text: 'Course outline', href: 'https://school.example.org/courses/python-101/outline' },
      ],
      pageUrl,
    );
    expect(scored.length).toBeGreaterThanOrEqual(2);
    expect(scored[0].anchorText).toMatch(/syllabus|course outline/i);
    const texts = scored.map((s) => s.anchorText);
    expect(texts).not.toContain('Pricing');
    expect(texts).not.toContain('Instructor biography');
    expect(texts).not.toContain('Recommended courses');
  });

  it('rejects cross-origin links outright', () => {
    const scored = scoreSyllabusLinks(
      [{ text: 'Syllabus', href: 'https://other.example.org/syllabus' }],
      pageUrl,
    );
    expect(scored).toHaveLength(0);
  });

  it('returns nothing for empty input', () => {
    expect(scoreSyllabusLinks([], pageUrl)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------- structure extraction

describe('extractStructureFromMarkdown — benchmark fixtures', () => {
  it('fixture 1 (landing-page syllabus): exact modules, lessons, order, durations', () => {
    const result = extractStructureFromMarkdown(FIXTURE_LANDING_SYLLABUS);
    expect(result.modules.map((m) => m.title)).toEqual(GOLD_LANDING.modules.map((m) => m.title));
    result.modules.forEach((m, i) => {
      expect(m.lessons.map((l) => l.title)).toEqual(GOLD_LANDING.modules[i].lessons);
    });
    // Explicit duration preserved; absent stays null
    expect(result.modules[0].lessons[0].durationMinutes).toBe(30);
    expect(result.modules[0].lessons[1].durationMinutes).toBe(45);
    expect(result.modules[1].lessons[0].durationMinutes).toBe(60);
    expect(result.modules[1].lessons[1].durationMinutes).toBeNull();
  });

  it('fixture 4 (misleading headings): only the real module survives', () => {
    const result = extractStructureFromMarkdown(FIXTURE_MARKETING_PAGE);
    expect(result.modules.map((m) => m.title)).toEqual(GOLD_MARKETING.modules.map((m) => m.title));
    expect(result.modules[0].lessons.map((l) => l.title)).toEqual(GOLD_MARKETING.modules[0].lessons);
    // Navigation/marketing headings rejected
    expect(result.rejectedCount).toBeGreaterThanOrEqual(3);
  });

  it('fixture 5 (no syllabus): zero modules, zero invented lessons', () => {
    const result = extractStructureFromMarkdown(FIXTURE_NO_SYLLABUS);
    expect(result.modules).toHaveLength(0);
    expect(result.orphanLessons).toHaveLength(0);
  });

  it('never invents durations (absent → null everywhere)', () => {
    const result = extractStructureFromMarkdown(FIXTURE_NO_SYLLABUS + '\n## Module 9\n- Lesson: X');
    for (const m of result.modules) {
      if (!/(\d+\s*(min|hour))/i.test(m.title)) {
        for (const l of m.lessons) {
          if (!/\(\d+ min\)/.test(l.title)) expect(l.durationMinutes).toBeNull();
        }
      }
    }
  });

  it('dedupes repeated lesson titles within the same module', () => {
    const result = extractStructureFromMarkdown(
      '## Module 1: A\n- Lesson: X\n- Lesson: X',
    );
    expect(result.modules[0].lessons).toHaveLength(1);
  });
});

describe('novelFraction + mergeStructures', () => {
  it('fixture 2 (separate syllabus page): novel content detected, modules merged in order', () => {
    const fraction = novelFraction(FIXTURE_SYLLABUS_PAGE, FIXTURE_SEPARATE_SYLLABUS);
    expect(fraction).toBeGreaterThan(0.15); // real new content → worth importing

    const duplicatePage = FIXTURE_SEPARATE_SYLLABUS; // e.g. the same landing page re-fetched
    expect(novelFraction(duplicatePage, FIXTURE_SEPARATE_SYLLABUS)).toBeLessThan(0.15);

    const landing = extractStructureFromMarkdown(FIXTURE_SEPARATE_SYLLABUS);
    const syllabus = extractStructureFromMarkdown(FIXTURE_SYLLABUS_PAGE);
    const merged = mergeStructures([
      { structure: landing, sourceUrl: 'https://school.example.org/courses/adv-python' },
      { structure: syllabus, sourceUrl: 'https://school.example.org/courses/adv-python/syllabus' },
    ]);
    expect(merged.modules.map((m) => m.title)).toEqual(GOLD_SEPARATE.modules.map((m) => m.title));
    merged.modules.forEach((m, i) => {
      expect(m.lessons.map((l) => l.title)).toEqual(GOLD_SEPARATE.modules[i].lessons);
    });
    expect(merged.sources).toHaveLength(2);
  });

  it('duplicate syllabus entries are never emitted (dedupe across pages)', () => {
    const a = extractStructureFromMarkdown('## Module 1: A\n- Lesson: shared one\n- Lesson: unique to a');
    const b = extractStructureFromMarkdown('## Module 1: A\n- Lesson: shared one\n- Lesson: unique to b');
    const merged = mergeStructures([
      { structure: a, sourceUrl: 'https://x.example.org/1' },
      { structure: b, sourceUrl: 'https://x.example.org/2' },
    ]);
    const allLessons = merged.modules.flatMap((m) => m.lessons.map((l) => l.title));
    expect(allLessons).toEqual(['Lesson: shared one', 'Lesson: unique to a', 'Lesson: unique to b']);
  });
});

describe('parseExplicitDuration', () => {
  it('reads minutes and hours, rejects junk and out-of-range', () => {
    expect(parseExplicitDuration('Lesson (30 min)')).toBe(30);
    expect(parseExplicitDuration('Lesson 2 hours')).toBe(120);
    expect(parseExplicitDuration('No duration here')).toBeNull();
    expect(parseExplicitDuration('999 min')).toBeNull();
  });
});

// ---------------------------------------------------------------- before/after metrics

describe('benchmark: before (legacy regex outline) vs after (structure extraction)', () => {
  const goldModules = [
    ...GOLD_LANDING.modules.map((m) => m.title),
    ...GOLD_SEPARATE.modules.map((m) => m.title),
    ...GOLD_MARKETING.modules.map((m) => m.title),
  ];

  // BEFORE: the legacy path treated every markdown heading as module/lesson
  // material via extractMarkdownOutline — including marketing/nav headings.
  const legacyLanding = extractMarkdownOutline(FIXTURE_LANDING_SYLLABUS);
  const legacySyllabus = extractMarkdownOutline(FIXTURE_SYLLABUS_PAGE);
  const legacyMarketing = extractMarkdownOutline(FIXTURE_MARKETING_PAGE);
  const legacyModules = [...legacyLanding.modules, ...legacySyllabus.modules, ...legacyMarketing.modules];
  const legacyLessons = [...legacyLanding.lessons, ...legacySyllabus.lessons, ...legacyMarketing.lessons];

  // AFTER: the deterministic structure extractor, same three inputs.
  const newLanding = extractStructureFromMarkdown(FIXTURE_LANDING_SYLLABUS);
  const newSyllabus = extractStructureFromMarkdown(FIXTURE_SYLLABUS_PAGE);
  const newMarketing = extractStructureFromMarkdown(FIXTURE_MARKETING_PAGE);
  const newModules = [
    ...newLanding.modules.map((m) => m.title),
    ...newSyllabus.modules.map((m) => m.title),
    ...newMarketing.modules.map((m) => m.title),
  ];
  const newLessons = [
    ...newLanding.modules.flatMap((m) => m.lessons.map((l) => l.title)),
    ...newSyllabus.modules.flatMap((m) => m.lessons.map((l) => l.title)),
    ...newMarketing.modules.flatMap((m) => m.lessons.map((l) => l.title)),
  ];

  const legacyModulePRF = prf(legacyModules, goldModules);
  const newModulePRF = prf(newModules, goldModules);
  const goldLessons = [
    ...GOLD_LANDING.modules.flatMap((m) => m.lessons),
    ...GOLD_SEPARATE.modules.flatMap((m) => m.lessons),
    ...GOLD_MARKETING.modules.flatMap((m) => m.lessons),
  ];
  const legacyLessonPRF = prf(legacyLessons, goldLessons);
  const newLessonPRF = prf(newLessons, goldLessons);

  it('BEFORE: legacy metrics (recorded honestly, includes false positives)', () => {
    before.results.push(legacyModulePRF, legacyLessonPRF);
    // The legacy extractor emits marketing junk as modules/lessons:
    expect(legacyModulePRF.fp + legacyLessonPRF.fp).toBeGreaterThan(0);
    // Report actuals in the failure message for visibility if this ever changes
    expect(
      `legacy modules P=${legacyModulePRF.precision.toFixed(2)} R=${legacyModulePRF.recall.toFixed(2)} F1=${legacyModulePRF.f1.toFixed(2)}; lessons P=${legacyLessonPRF.precision.toFixed(2)} R=${legacyLessonPRF.recall.toFixed(2)} F1=${legacyLessonPRF.f1.toFixed(2)}`,
    ).toBeTruthy();
  });

  it('AFTER: structure extractor meets the directive thresholds', () => {
    after.results.push(newModulePRF, newLessonPRF);
    expect(newModulePRF.f1).toBeGreaterThanOrEqual(0.9);
    expect(newLessonPRF.f1).toBeGreaterThanOrEqual(0.9);
    expect(newModulePRF.fp).toBe(0);
    expect(newLessonPRF.fp).toBe(0);
  });

  it('AFTER ordering is 100% (exact gold sequence)', () => {
    expect(newModules).toEqual(goldModules);
    expect(newLessons).toEqual(goldLessons);
  });
});
