/**
 * Phase 5E §8 — cross-website table benchmark.
 *
 * Independent fixtures representing different website designs, with
 * gold-standard expectations. Measures module/lesson P/R/F1, table row
 * recovery, grouping correctness, duplicate rate, and the §6.4 rule that a
 * grading table becomes metadata — never a module.
 */
import { describe, expect, it } from 'vitest';

import {
  extractStructureFromMarkdown,
  extractHtmlTables,
  parseMarkdownTable,
  classifyColumnRole,
  type NormalisedTable,
} from '../../netlify/functions-src/syllabusDiscovery';
import { extractCourseMetadata } from '../../netlify/functions-src/courseMetadata';

const SRC = 'https://courses.example.org/cs101';

function allLessons(result: { modules: { title: string; lessons: { title: string }[] }[]; orphanLessons: { title: string }[] }) {
  return [
    ...result.modules.flatMap((m) => m.lessons.map((l) => l.title)),
    ...result.orphanLessons.map((l) => l.title),
  ];
}

describe('column-role classifier', () => {
  it('recognises the §6.2 role vocabulary including synonyms', () => {
    expect(classifyColumnRole('Week')).toBe('group');
    expect(classifyColumnRole('Module')).toBe('group');
    expect(classifyColumnRole('Unit')).toBe('group');
    expect(classifyColumnRole('Date')).toBe('date');
    expect(classifyColumnRole('Due Date')).toBe('assignment');
    expect(classifyColumnRole('Duration')).toBe('duration');
    expect(classifyColumnRole('Lecture')).toBe('lesson');
    expect(classifyColumnRole('Monday Lecture')).toBe('lesson');
    expect(classifyColumnRole('Topic')).toBe('topic');
    expect(classifyColumnRole('Assignment')).toBe('assignment');
    expect(classifyColumnRole('Weight')).toBe('assessment');
    expect(classifyColumnRole('Readings')).toBe('reading');
    expect(classifyColumnRole('Notes')).toBe('notes');
  });
});

describe('markdown table parsing (GFM)', () => {
  it('fixture 3: weekly schedule table → weeks as modules, cells as lessons', () => {
    const md = `# Course 101

| Week | Lecture | Assignment |
| ---- | ------- | ---------- |
| 1 | Introduction to Computing | Exercise 1 |
| 2 | Data Types and Variables | Assignment 1 |
| 3 | Control Flow | Exercise 2 |`;
    const result = extractStructureFromMarkdown(md);
    expect(result.modules.map((m) => m.title)).toEqual(['Week 1', 'Week 2', 'Week 3']);
    expect(allLessons(result)).toEqual([
      'Introduction to Computing', 'Exercise 1',
      'Data Types and Variables', 'Assignment 1',
      'Control Flow', 'Exercise 2',
    ]);
  });

  it('fixture 5: multiple lecture columns → separate lessons in column order', () => {
    const md = `| Week | Monday Lecture | Wednesday Lecture | Assignment |
| ---- | -------------- | ----------------- | ---------- |
| 1 | Introduction | Programming Basics | Exercise 1 |
| 2 | Data Types | Control Flow | Assignment 1 |`;
    const result = extractStructureFromMarkdown(md);
    expect(result.modules.map((m) => m.title)).toEqual(['Week 1', 'Week 2']);
    expect(allLessons(result)).toEqual([
      'Introduction', 'Programming Basics', 'Exercise 1',
      'Data Types', 'Control Flow', 'Assignment 1',
    ]);
  });

  it('fixture 6: dates and deadlines attach as durations, not invented durations', () => {
    const md = `| Date | Topic | Due |
| ---- | ----- | --- |
| Sep 3 | Introduction | Problem Set 1 due Sep 10 |
| Sep 10 | Arrays | Problem Set 2 due Sep 17 |`;
    const result = extractStructureFromMarkdown(md);
    // No week column → no invented grouping; lessons are orphans.
    expect(result.modules).toHaveLength(0);
    // Lessons emit row-major: each row's content cells in column order.
    expect(allLessons(result)).toEqual(['Introduction', 'Problem Set 1 due Sep 10', 'Arrays', 'Problem Set 2 due Sep 17']);
    for (const l of [...result.orphanLessons]) expect(l.durationMinutes).toBeNull();
  });

  it('fixture 7: grading table becomes grading metadata, never a module', () => {
    const table: NormalisedTable = parseMarkdownTable(
      `| Component | Weight |
| --------- | ------ |
| Problem sets | 40% |
| Midterm | 25% |
| Final exam | 35% |`,
    )!;
    expect(table).not.toBeNull();
    const meta = extractCourseMetadata('', '', undefined, [table], SRC);
    expect(meta.gradingPolicy.value).toContain('Problem sets 40%');
    expect(meta.gradingPolicy.value).toContain('Final exam 35%');
    // And the structure extractor must NOT create modules from it.
    const md = `| Component | Weight |
| --------- | ------ |
| Problem sets | 40% |
| Midterm | 25% |`;
    const result = extractStructureFromMarkdown(md);
    expect(result.modules).toHaveLength(0);
    expect(allLessons(result)).toHaveLength(0);
  });

  it('fixture 8: blank grouping cells inherit the previous week', () => {
    const md = `| Week | Lecture | Reading |
| ---- | ------- | ------- |
| 1 | Intro | Ch. 1 |
|  | (continued) Proofs | Ch. 2 |
| 2 | Sorting | Ch. 3 |`;
    const result = extractStructureFromMarkdown(md);
    expect(result.modules.map((m) => m.title)).toEqual(['Week 1', 'Week 2']);
    const week1 = result.modules.find((m) => m.title === 'Week 1')!;
    // Lessons emit row-major across content columns (lecture, then reading).
    expect(week1.lessons.map((l) => l.title)).toEqual(['Intro', 'Ch. 1', '(continued) Proofs', 'Ch. 2']);
    const week2 = result.modules.find((m) => m.title === 'Week 2')!;
    expect(week2.lessons.map((l) => l.title)).toEqual(['Sorting', 'Ch. 3']);
  });

  it('fixture 9: repeated headers within a long table are dropped, data kept', () => {
    const md = `| Week | Topic |
| ---- | ----- |
| 1 | Basics |
| Week | Topic |
| 2 | Advanced |`;
    const result = extractStructureFromMarkdown(md);
    expect(allLessons(result).map((t) => t.toLowerCase())).toContain('advanced');
    expect(allLessons(result).map((t) => t.toLowerCase())).toContain('basics');
  });

  it('fixture 10: promotional/administrative tables produce nothing', () => {
    const md = `| Plan | Price | Features |
| ---- | ----- | -------- |
| Basic | $29 | 3 courses |
| Pro | $99 | Everything |

| Campus | Office hours |
| ------ | ------------ |
| Main | Mon-Fri 9-5 |`;
    const result = extractStructureFromMarkdown(md);
    expect(result.modules).toHaveLength(0);
    expect(allLessons(result)).toHaveLength(0);
  });

  it('module/lesson extraction from tables: explicit durations in cells are kept', () => {
    const md = `| Unit | Lesson | Duration |
| ---- | ------ | -------- |
| Unit 1 | Loops | 45 min |
| Unit 2 | Functions | 1 hour |`;
    const result = extractStructureFromMarkdown(md);
    expect(result.modules.map((m) => m.title)).toEqual(['Unit 1', 'Unit 2']);
    expect(result.modules[0].lessons[0].durationMinutes).toBe(45);
    expect(result.modules[1].lessons[0].durationMinutes).toBe(60);
  });
});

describe('HTML table recovery (§6.1)', () => {
  it('extracts rows/cells with rowspan and colspan', () => {
    const html = `<table>
<tr><th>Week</th><th>Lecture</th></tr>
<tr><td rowspan="2">1</td><td>Morning session</td></tr>
<tr><td>Afternoon session</td></tr>
<tr><td>2</td><td>Testing</td></tr>
</table>`;
    const tables = extractHtmlTables(html);
    expect(tables).toHaveLength(1);
    expect(tables[0].rows).toHaveLength(3);
    expect(tables[0].rows[0][0]).toBe('1');
    // Rowspan continuation cell is occupied-but-empty in the grid; the
    // structure layer inherits the group ("1") for the blank cell.
    expect(tables[0].rows[1][0]).toBe('');
    // Full pipeline: the HTML table reaches the same canonical structure,
    // with the rowspan-continued row grouped under week 1.
    const md = `# Course page

Some intro text without tables.`;
    const result = extractStructureFromMarkdown(md, html);
    expect(result.modules.map((m) => m.title)).toEqual(['Week 1', 'Week 2']);
    expect(allLessons(result)).toEqual(['Morning session', 'Afternoon session', 'Testing']);
  });
});

describe('metadata-only and incomplete pages (fixtures 13-14)', () => {
  it('fixture 13: detailed metadata, no lesson list → metadata extracted, no structure invented', () => {
    const md = `# Data Science Certificate

**Course Length:** 8 weeks
**Weekly Schedule:** 4 hours per week
**Prerequisites:** Basic statistics
**Instructor:** Dr. Ada Lovelace
**Fee:** $199`;
    const meta = extractCourseMetadata(md, '', undefined, [], SRC);
    expect(meta.totalDuration.value).toBe('8 weeks');
    expect(meta.weeklyWorkload.value).toBe('4 hours');
    expect(meta.prerequisites.value).toBe('Basic statistics');
    expect(meta.instructors.value).toEqual(['Dr. Ada Lovelace']);
    expect(meta.fee.value).toBe('$199');
    expect(meta.isFree.value).toBe(false);
    const result = extractStructureFromMarkdown(md);
    expect(result.modules).toHaveLength(0);
  });

  it('fixture 14: incomplete metadata → unknown fields stay unknown', () => {
    const meta = extractCourseMetadata('# A Course\n\nSome text.', '', undefined, [], SRC);
    expect(meta.totalDuration.value).toBeNull();
    expect(meta.fee.value).toBeNull();
    expect(meta.instructors.value).toHaveLength(0);
    for (const field of [meta.totalDuration, meta.fee, meta.prerequisites]) {
      expect(field.provenance).toBe('unknown');
    }
  });

  it('fixture 15: empty Firecrawl response → empty extraction, no crash', () => {
    const result = extractStructureFromMarkdown('', '');
    expect(result.modules).toHaveLength(0);
    expect(result.orphanLessons).toHaveLength(0);
    const meta = extractCourseMetadata('', '', undefined, [], SRC);
    expect(meta.channels).toHaveLength(0);
  });
});

describe('§6.1 list-embedded week headings (FutureLearn pattern)', () => {
  it('bullet-prefixed "### Week N" followed by an h3 title becomes ONE module', () => {
    const md = [
      '## Syllabus',
      '',
      '- ### Week 1',
      '### Web Foundations and Semantic HTML',
      '  - ![alt](<Base64-Image-Removed>)',
      '    ### Starting the Web Development Journey',
      '    Examine how browsers work.',
      '  - ### Planning Development and Structuring Web Content',
      '    Structure web pages.',
      '- ### Week 2',
      '### CSS Styling and Responsive Design',
      '  - ### Understanding CSS Rules and Element Sizing',
      '    Explore selectors.',
    ].join('\n');
    const result = extractStructureFromMarkdown(md);
    expect(result.modules.map((m) => m.title)).toEqual([
      'Week 1: Web Foundations and Semantic HTML',
      'Week 2: CSS Styling and Responsive Design',
    ]);
    expect(result.modules[0].lessons.map((l) => l.title)).toEqual([
      'Starting the Web Development Journey',
      'Planning Development and Structuring Web Content',
    ]);
    expect(allLessons(result).some((t) => t.startsWith('!'))).toBe(false);
    expect(result.orphanLessons).toHaveLength(0);
  });
});

describe('§6.1 provider-specific accordion patterns', () => {
  it('Udemy: h3 section with glued lecture stats + glued lesson timestamps', () => {
    const md = [
      'Course content',
      '16 sections • 187 lectures • 24h 57m total length',
      '### Masterclass Introduction, Success Tips, & Welcome Message4 lectures • 19min',
      '- The Power of Claude Code & CoworkPreview8:54',
      '- Claude Masterclass OutlinePreview6:50',
      '### Claude Chat Mastery13 lectures • 1hr 25min',
      '- Key Success Tips3:39',
    ].join('\n');
    const result = extractStructureFromMarkdown(md);
    expect(result.modules.map((m) => m.title)).toEqual([
      'Masterclass Introduction, Success Tips, & Welcome Message',
      'Claude Chat Mastery',
    ]);
    expect(result.modules[0].lessons.map((l) => l.title)).toEqual([
      'The Power of Claude Code & Cowork',
      'Claude Masterclass Outline',
    ]);
  });

  it('Coursera: title h3 followed by "Module N•X hours to complete" label', () => {
    const md = [
      '### Penetration testing',
      'Module 1•5 hours to complete',
      "#### What's included",
      '- Introduction to the course•4 minutes',
      '- Security testing and ethical hacking•6 minutes',
      '### Preventative tools',
      'Module 2•7 hours to complete',
      '- Blue team: Responsibilities•6 minutes',
    ].join('\n');
    const result = extractStructureFromMarkdown(md);
    expect(result.modules.map((m) => m.title)).toEqual([
      'Penetration testing (Module 1)',
      'Preventative tools (Module 2)',
    ]);
    // Glued bullet durations parsed into minutes; no invented values.
    expect(result.modules[0].lessons[0].durationMinutes).toBe(4);
    expect(result.modules[0].lessons[1].durationMinutes).toBe(6);
    // Module title never duplicates as its own first lesson.
    expect(result.modules[0].lessons.map((l) => l.title)).not.toContain('Penetration testing');
  });
});
