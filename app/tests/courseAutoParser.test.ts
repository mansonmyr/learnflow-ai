/**
 * Deterministic course-auto-parser benchmark (Phase 5C Stage H).
 *
 * Project-owned fixtures with reference extractions. Measures title
 * accuracy, module/lesson precision/recall, duration + date extraction,
 * missing-value handling and schema-valid output rate — with exact counts
 * (no percentages without denominators).
 */
import { describe, expect, it } from 'vitest';

import {
  parseOutlineText,
  parseDuration,
  parseDate,
} from '../src/domain/courseAutoParser';

// ---------------------------------------------------------------- fixtures

/** Fixture 1: standard numbered-module syllabus (structured page style). */
const F1 = `Introduction to Data Analysis
Analyse real datasets with Python and spreadsheets.

Module 1: Foundations
- Lesson 1.1: What is data? (30 min)
- Lesson 1.2: Collecting data (45 min)
- Quiz 1: Checkpoint

Module 2: Analysis
- Lesson 2.1: Descriptive statistics (60 min)
- Assignment: Exploratory analysis due 2026-12-15

Prerequisites: basic high-school mathematics
Language: English`;

const F1_REF = {
  title: 'Introduction to Data Analysis',
  modules: ['Module 1: Foundations', 'Module 2: Analysis'],
  lessons: [
    'Lesson 1.1: What is data?',
    'Lesson 1.2: Collecting data',
    'Quiz 1: Checkpoint',
    'Lesson 2.1: Descriptive statistics',
    'Assignment: Exploratory analysis',
  ],
  durations: { 'Lesson 1.1: What is data?': 30, 'Lesson 1.2: Collecting data': 45, 'Lesson 2.1: Descriptive statistics': 60 },
  assessmentDeadline: '2026-12-15',
  prerequisites: /high-school mathematics|basic high-school/i,
};

/** Fixture 2: week-based course. */
const F2 = `Advanced Python for Developers

Week 1: Refactoring
- Reading: Code smells (20 min)
- Exercise: Refactor a module (50 min)

Week 2: Testing
- Reading: Test pyramids (25 min)
- Project: Build a test suite`;

const F2_REF = {
  title: 'Advanced Python for Developers',
  modules: ['Week 1: Refactoring', 'Week 2: Testing'],
  lessons: 4,
  durations: { 'Reading: Code smells': 20, 'Exercise: Refactor a module': 50, 'Reading: Test pyramids': 25 },
};

/** Fixture 3: inconsistent heading formats. */
const F3 = `Digital Marketing Essentials
Course outline

MODULE 3 — Content Strategy
* Lesson: Blogging (1 hour)
2. Video marketing

Unit 4 Email Marketing
+ Newsletter design (45 minutes)`;

const F3_REF = {
  modules: ['MODULE 3 — Content Strategy', 'Unit 4 Email Marketing'],
  lessons: ['Lesson: Blogging', 'Video marketing', 'Newsletter design'],
  durations: { 'Lesson: Blogging': 60, 'Newsletter design': 45 },
};

/** Fixture 4: missing durations entirely. */
const F4 = `Machine Learning Foundations

Module 1: Regression
- Linear regression
- Logistic regression

Module 2: Classification
- Decision trees
- Support vector machines`;

/** Fixture 5: ambiguous dates + nav noise (webpage style). */
const F5 = `Home | Courses | Sign up
Data Science Fundamentals
A practical introduction to data science.

Module 1: Statistics
- Lesson: Probability (30 min)
Assessment due 15th December 2026

Module 2: Visualisation
- Lesson: Charts (20 min)`;

/** Fixture 6: long outline (truncation handling, no invented data). */
const F6 = `Long Course Outline
${Array.from({ length: 40 }, (_, i) => `Module ${i + 1}: Topic ${i + 1}`).join('\n')}\n- Lesson A\n- Lesson B`;

// ---------------------------------------------------------------- helpers

function prf(extracted: string[], gold: string[]): { tp: number; fp: number; fn: number } {
  const e = new Set(extracted.map((x) => x.toLowerCase().trim()));
  const g = new Set(gold.map((x) => x.toLowerCase().trim()));
  let tp = 0;
  for (const item of g) if (e.has(item)) tp += 1;
  return { tp, fp: e.size - tp, fn: g.size - tp };
}

// ---------------------------------------------------------------- tests

describe('parseDuration', () => {
  it('reads minutes, hours and compound forms', () => {
    expect(parseDuration('Lesson (45 min)')).toBe(45);
    expect(parseDuration('Workshop 2 hours')).toBe(120);
    expect(parseDuration('Lab 1h 30m')).toBe(90);
    expect(parseDuration('no duration here')).toBeNull();
    expect(parseDuration('absurd 999 minutes')).toBeNull(); // range-guarded
  });
});

describe('parseDate', () => {
  it('parses ISO, day-month-name and month-name-day forms', () => {
    expect(parseDate('due 2026-12-15')).toBe('2026-12-15');
    expect(parseDate('15th December 2026')).toMatch(/^2026-12-/);
    expect(parseDate('December 15, 2026')).toMatch(/^2026-12-/);
    expect(parseDate('no date')).toBeNull();
  });
});

describe('benchmark: deterministic parser', () => {
  it('F1 standard syllabus: exact title, all modules/lessons, durations, deadline', () => {
    const r = parseOutlineText(F1, { sourceType: 'pasted_text' });
    expect(r.draft).not.toBeNull();
    if (!r.draft) return;
    expect(r.draft.title.value).toBe(F1_REF.title); // 1/1 exact
    const modPRF = prf(r.draft.modules.map((m) => m.title), F1_REF.modules);
    expect(modPRF).toEqual({ tp: 2, fp: 0, fn: 0 }); // 2/2, 0 FP, 0 FN
    const lessons = r.draft.modules.flatMap((m) => m.tasks.map((t) => t.title));
    const lesPRF = prf(lessons, F1_REF.lessons);
    expect(lesPRF.tp).toBe(5);
    expect(lesPRF.fp).toBe(0);
    expect(lesPRF.fn).toBe(0);
    // durations preserved exactly
    const byTitle = new Map(r.draft.modules.flatMap((m) => m.tasks).map((t) => [t.title, t.estimatedMinutes.value]));
    for (const [title, mins] of Object.entries(F1_REF.durations)) {
      expect(byTitle.get(title)).toBe(mins);
    }
    expect(r.draft.assessmentDeadline.value).toBe(F1_REF.assessmentDeadline);
    expect(r.draft.prerequisites.value).toMatch(F1_REF.prerequisites);
    // derived total = 30+45+60 = 135
    expect(r.totalDerivedMinutes).toBe(135);
    expect(r.draft.estimatedTotalMinutes.value).toBe(135);
    expect(r.draft.estimatedTotalMinutes.provenance).toBe('derived');
  });

  it('F2 week-based course: weeks become modules', () => {
    const r = parseOutlineText(F2, { sourceType: 'pasted_text' });
    expect(r.draft).not.toBeNull();
    if (!r.draft) return;
    expect(r.draft.title.value).toBe(F2_REF.title);
    expect(r.draft.modules.map((m) => m.title)).toEqual(F2_REF.modules);
    const lessonCount = r.draft.modules.reduce((s, m) => s + m.tasks.length, 0);
    expect(lessonCount).toBe(F2_REF.lessons);
    // Project with no duration stays null
    const project = r.draft.modules.flatMap((m) => m.tasks).find((t) => t.title.startsWith('Project'));
    expect(project?.estimatedMinutes.value).toBeNull();
  });

  it('F3 inconsistent headings: MODULE 3 / Unit 4 / mixed bullets all parse', () => {
    const r = parseOutlineText(F3, { sourceType: 'pasted_text' });
    expect(r.draft).not.toBeNull();
    if (!r.draft) return;
    const mods = r.draft.modules.map((m) => m.title);
    for (const ref of F3_REF.modules) {
      expect(mods.join('\n').toLowerCase()).toContain(ref.toLowerCase().slice(0, 8));
    }
    const lessons = r.draft.modules.flatMap((m) => m.tasks.map((t) => t.title));
    const prfRes = prf(lessons, F3_REF.lessons);
    expect(prfRes.tp).toBeGreaterThanOrEqual(2);
    expect(prfRes.fn).toBe(0);
    const byTitle = new Map(r.draft.modules.flatMap((m) => m.tasks).map((t) => [t.title, t.estimatedMinutes.value]));
    expect(byTitle.get('Lesson: Blogging')).toBe(60);
    expect(byTitle.get('Newsletter design')).toBe(45);
  });

  it('F4 missing durations: 0 invented, all null, no total derived', () => {
    const r = parseOutlineText(F4, { sourceType: 'pasted_text' });
    expect(r.draft).not.toBeNull();
    if (!r.draft) return;
    const all = r.draft.modules.flatMap((m) => m.tasks);
    expect(all.length).toBe(4);
    expect(all.every((t) => t.estimatedMinutes.value === null)).toBe(true);
    expect(r.draft.estimatedTotalMinutes.value).toBeNull();
    expect(r.durationsFound).toBe(0);
  });

  it('F5 nav noise removed; ambiguous date still captured; title from content', () => {
    const r = parseOutlineText(F5, { sourceType: 'url_reference' });
    expect(r.draft).not.toBeNull();
    if (!r.draft) return;
    expect(r.draft.title.value).toBe('Data Science Fundamentals');
    const mods = r.draft.modules.map((m) => m.title);
    expect(mods).toContain('Module 1: Statistics');
    expect(mods).toContain('Module 2: Visualisation');
    expect(r.draft.assessmentDeadline.value).toMatch(/2026-12-/);
    // nav junk must NOT become lessons/modules
    const everything = [mods.join(' '), r.draft.modules.flatMap((m) => m.tasks.map((t) => t.title)).join(' ')].join(' ');
    expect(everything).not.toMatch(/home|sign up|courses \|/i);
  });

  it('F6 long outline: all modules present in order, capped output stays schema-valid', () => {
    const r = parseOutlineText(F6, { sourceType: 'pasted_text' });
    expect(r.draft).not.toBeNull();
    if (!r.draft) return;
    expect(r.draft.modules.length).toBe(40);
    expect(r.draft.modules[39].title).toBe('Module 40: Topic 40');
  });

  it('schema-valid output rate: 100% across fixtures (no malformed drafts)', () => {
    for (const [text, ctx] of [
      [F1, { sourceType: 'pasted_text' as const }],
      [F2, { sourceType: 'pdf' as const }],
      [F3, { sourceType: 'url_reference' as const }],
      [F4, { sourceType: 'pasted_text' as const }],
      [F5, { sourceType: 'url_reference' as const }],
      [F6, { sourceType: 'pasted_text' as const }],
    ]) {
      const r = parseOutlineText(text, ctx);
      expect(r.draft, 'draft should validate').not.toBeNull();
    }
  });

  it('ordering preserved (fixture 1 module sequence)', () => {
    const r = parseOutlineText(F1, { sourceType: 'pasted_text' });
    expect(r.draft?.modules.map((m) => m.title)).toEqual(F1_REF.modules);
  });
});
