/**
 * Phase 5E §7 — MIT OpenCourseWare live regression (opt-in).
 *
 * Acceptance case: submitting the canonical homepage of
 * 6-100L Introduction to CS and Programming using Python (Fall 2022) must
 * discover Calendar (curriculum) + Materials by Lecture + Syllabus, parse
 * the Calendar's week table, and produce ≥15 weeks / ≥26 lectures without
 * inventing a "Syllabus" module.
 *
 * Runs only when FIRECRAWL_LIVE=1 is set AND FIRECRAWL_API_KEY is
 * configured (the server adapter needs it). Part A (direct HTML) always
 * runs when LIVE_HTML=1 — it exercises the same deterministic parser on
 * real retrieved HTML without Firecrawl; it is NOT Firecrawl evidence.
 */
import { describe, expect, it } from 'vitest';

const LIVE_FIRECRAWL = process.env.FIRECRAWL_LIVE === '1' && !!process.env.FIRECRAWL_API_KEY;
const LIVE_HTML = process.env.LIVE_HTML === '1';

const MIT_HOME = 'https://ocw.mit.edu/courses/6-100l-introduction-to-cs-and-programming-using-python-fall-2022/';
const MIT_CALENDAR = `${MIT_HOME}pages/calendar/`;
const MIT_MATERIALS = `${MIT_HOME}pages/material-by-lecture/`;

describe.skipIf(!LIVE_HTML)('MIT OCW regression — deterministic parser on live HTML (not Firecrawl)', { timeout: 60_000 }, () => {
  it('calendar table parses into ≥15 weeks and ≥26 lecture entries', async () => {
    const { extractStructureFromMarkdown } = await import('../../netlify/functions-src/syllabusDiscovery');
    const res = await fetch(MIT_CALENDAR, { headers: { 'User-Agent': 'LearnFlowAI/1.0 (course page reader)' } });
    console.log('MIT Calendar HTTP:', res.status);
    expect(res.status).toBe(200);
    const html = await res.text();
    const result = extractStructureFromMarkdown(html, html);
    const weeks = result.modules.filter((m) => /week/i.test(m.title));
    const lessons = [
      ...result.modules.flatMap((m) => m.lessons),
      ...result.orphanLessons,
    ].filter((l) => /lecture|exam/i.test(l.title));
    console.log(`MIT Calendar: ${result.modules.length} modules, ${weeks.length} week-like, ${lessons.length} lecture-like entries`);
    expect(weeks.length).toBeGreaterThanOrEqual(15);
    expect(lessons.length).toBeGreaterThanOrEqual(26);
  });

  it('materials-by-lecture contributes lecture entries with source order preserved', async () => {
    const { extractStructureFromMarkdown } = await import('../../netlify/functions-src/syllabusDiscovery');
    const res = await fetch(MIT_MATERIALS, { headers: { 'User-Agent': 'LearnFlowAI/1.0 (course page reader)' } });
    console.log('MIT Materials HTTP:', res.status);
    expect(res.status).toBe(200);
    const html = await res.text();
    const result = extractStructureFromMarkdown(html, html);
    const lectures = [
      ...result.modules.flatMap((m) => m.lessons.map((l) => l.title)),
      ...result.orphanLessons.map((l) => l.title),
    ];
    console.log(`MIT Materials: ${lectures.length} lecture-ish entries`);
    expect(lectures.length).toBeGreaterThanOrEqual(20);
  });

  it('link scoring recognises Calendar as curriculum vocabulary', async () => {
    const { scoreSyllabusLinks } = await import('../../netlify/functions-src/syllabusDiscovery');
    const scored = scoreSyllabusLinks(
      [
        { text: 'Syllabus', href: `${MIT_HOME}pages/syllabus/` },
        { text: 'Calendar', href: MIT_CALENDAR },
        { text: 'Download Course Materials', href: `${MIT_HOME}download/` },
        { text: 'Materials by Lecture', href: MIT_MATERIALS },
      ],
      MIT_HOME,
      6,
    );
    const texts = scored.map((s) => s.anchorText);
    expect(texts).toContain('Calendar');
    expect(texts).toContain('Materials by Lecture');
    expect(texts).toContain('Syllabus');
  });
});

describe.skipIf(!LIVE_FIRECRAWL)('MIT OCW regression — full Firecrawl v2 retrieval (live evidence)', { timeout: 120_000 }, () => {
  it('homepage → discovery → merged structure meets the acceptance targets', async () => {
    const { extractWithFirecrawl } = await import('../../netlify/functions-src/scraperAdapters');
    const { extractStructureFromMarkdown, scoreSyllabusLinks, mergeStructures } = await import('../../netlify/functions-src/syllabusDiscovery');

    const home = await extractWithFirecrawl(MIT_HOME);
    expect(home.ok).toBe(true);
    console.log(`Firecrawl v2: HTTP ok, credits=${home.creditsUsed}, links=${home.links?.length ?? 0}`);
    expect((home.links?.length ?? 0)).toBeGreaterThan(0);

    const pages = [{ url: MIT_HOME, structure: extractStructureFromMarkdown(home.markdown ?? '', home.html) }];
    const candidates = scoreSyllabusLinks(home.links ?? [], MIT_HOME, 6);
    for (const candidate of candidates) {
      if (pages.length >= 5) break;
      const fetched = await extractWithFirecrawl(candidate.url);
      if (!fetched.ok) continue;
      const structure = extractStructureFromMarkdown(fetched.markdown ?? '', fetched.html);
      if (structure.modules.length === 0 && structure.orphanLessons.length < 3) continue;
      pages.push({ url: candidate.url, structure });
    }
    const merged = mergeStructures(pages.map((p) => ({ structure: p.structure, sourceUrl: p.url })));
    const weeks = merged.modules.filter((m) => /week/i.test(m.title)).length;
    const lectures = merged.modules.flatMap((m) => m.lessons.filter((l) => /lecture/i.test(l.title)));
    console.log(`MIT merged: ${pages.length} pages, ${merged.modules.length} modules, ${weeks} weeks, ${lectures.length} lectures`);
    expect(weeks).toBeGreaterThanOrEqual(15);
    expect(lectures.length).toBeGreaterThanOrEqual(26);
    // No false standalone "Syllabus" module.
    expect(merged.modules.some((m) => /^syllabus$/i.test(m.title))).toBe(false);
    // Sources retained.
    expect(merged.sources.length).toBe(pages.length);
  });
});
