/**
 * Phase 5E §9 — live Firecrawl end-to-end across independent sources.
 * Opt-in: FIRECRAWL_LIVE=1 + FIRECRAWL_API_KEY. Records per-source evidence
 * (pages retrieved, modules/lessons, tables, timings) to the console.
 */
import { describe, expect, it } from 'vitest';

const LIVE = process.env.FIRECRAWL_LIVE === '1' && !!process.env.FIRECRAWL_API_KEY;

const SOURCES = [
  { name: 'GitHub learning repo', url: 'https://github.com/walkinglabs/learn-harness-engineering' },
  { name: 'MIT OCW homepage', url: 'https://ocw.mit.edu/courses/6-100l-introduction-to-cs-and-programming-using-python-fall-2022/' },
  // §7 required sources: MIT subpages
  { name: 'MIT OCW Calendar', url: 'https://ocw.mit.edu/courses/6-100l-introduction-to-cs-and-programming-using-python-fall-2022/pages/calendar/' },
  { name: 'MIT OCW Materials by Lecture', url: 'https://ocw.mit.edu/courses/6-100l-introduction-to-cs-and-programming-using-python-fall-2022/pages/material-by-lecture/' },
  { name: 'MIT OCW Download', url: 'https://ocw.mit.edu/courses/6-100l-introduction-to-cs-and-programming-using-python-fall-2022/download/' },
  // Three independent public course pages with different layouts:
  { name: 'Harvard CS50 (independent layout)', url: 'https://cs50.harvard.edu/x/2024/' },
  { name: 'Stanford CS229 (linked syllabus style)', url: 'https://cs229.stanford.edu/' },
  // Public PDF associated with a course (Firecrawl parses PDFs natively):
  { name: 'Public course PDF (CS224N lecture)', url: 'https://web.stanford.edu/class/cs224n/slides_w26/cs224n-2026-lecture06-final-project.pdf' },
];

describe.skipIf(!LIVE)('Phase 5E §9 — live Firecrawl retrieval across sources', { timeout: 120_000 }, () => {
  // Sequential pacing: the free-tier Firecrawl key rate-limits rapid
  // successive calls (observed HTTP 429), so sources are tested one at a
  // time with a pause between requests.
  let chain: Promise<unknown> = Promise.resolve();
  for (const source of SOURCES) {
    it(`retrieves: ${source.name}`, { timeout: 120_000 }, async () => {
      await chain; // wait for the previous source (rate-limit pacing)
      const { extractWithFirecrawl } = await import('../../netlify/functions-src/scraperAdapters');
      const { extractStructureFromMarkdown, extractHtmlTables } = await import('../../netlify/functions-src/syllabusDiscovery');
      const { extractCourseMetadata } = await import('../../netlify/functions-src/courseMetadata');

      const started = Date.now();
      const result = await extractWithFirecrawl(source.url);
      chain = new Promise((r) => setTimeout(r, 10_000));
      const elapsed = Date.now() - started;
      console.log(`[${source.name}] ok=${result.ok} credits=${result.creditsUsed} ms=${elapsed} links=${result.links?.length ?? 0}`);
      if (!result.ok) {
        // §7: a live-source failure is recorded as a genuine FAILURE with
        // the typed error detail — never a silent pass.
        const info = result.errorInfo;
        console.error(
          `[${source.name}] FAILED: kind=${info?.kind} status=${info?.httpStatus} retryAfterMs=${info?.retryAfterMs} msg=${result.error}`,
        );
        throw new Error(
          `Live source ${source.name} failed: ${info?.kind ?? 'unknown'} (HTTP ${info?.httpStatus ?? '—'}): ${result.error}`,
        );
      }
      const structure = extractStructureFromMarkdown(result.markdown ?? '', result.html);
      const tables = extractHtmlTables(result.html ?? '');
      const meta = extractCourseMetadata(
        result.markdown ?? '',
        result.html ?? '',
        result.sourceMetadata,
        tables,
        source.url,
      );
      console.log(
        `[${source.name}] title=${result.title?.slice(0, 60)} | modules=${structure.modules.length} lessons=${structure.modules.reduce((s, m) => s + m.lessons.length, 0) + structure.orphanLessons.length} | tables=${tables.length} | metadata channels=${meta.channels.join(',')} | duration=${meta.totalDuration.value ?? '—'} | fee=${meta.fee.value ?? '—'}`,
      );
      expect(result.title || result.description).toBeTruthy();
      expect(result.markdown?.length ?? 0).toBeGreaterThan(200);
    });
  }
});
