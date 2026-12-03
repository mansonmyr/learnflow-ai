/**
 * Phase 5E.2 deployment-readiness tests (fixes 3 + 4).
 *
 * Fix 3: the scheduler's concurrency slot is reserved atomically inside the
 * serialized ticket and released exactly once — concurrent scrapes must
 * never exceed the configured maxConcurrency.
 * Fix 4: extractWithFirecrawl honours the caller's deadline — no request
 * may start after it, in-flight fetches abort at it, and the failure is a
 * structured deadline_exceeded result.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The scheduler reads its limits ONCE at module load — set them before the
// import via vi.hoisted so the test's limits are the ones actually in force.
const envReady = vi.hoisted(() => {
  process.env.FIRECRAWL_API_KEY = 'test-key';
  process.env.FIRECRAWL_MAX_CONCURRENCY = '2';
  process.env.FIRECRAWL_MAX_RPM = '60';
  return true;
});

import {
  extractWithFirecrawl,
  resetFirecrawlUsageForTest,
  schedulerInFlightForTest,
  schedulerLimitsForTest,
} from '../../netlify/functions-src/scraperAdapters';

const originalEnv = { ...process.env };

beforeEach(() => {
  resetFirecrawlUsageForTest();
  process.env.FIRECRAWL_API_KEY = 'test-key';
  delete process.env.FIRECRAWL_API_URL;
  // Deterministic limits for the concurrency test (also set pre-import).
  process.env.FIRECRAWL_MAX_CONCURRENCY = '2';
  process.env.FIRECRAWL_MAX_RPM = '60';
});
afterEach(() => {
  process.env = { ...originalEnv };
});

function okScrapeData(url: string, marker: string) {
  return {
    markdown: `# Course ${marker} `.padEnd(250, 'x'),
    html: '<html><body>course page</body></html>',
    links: [],
    metadata: { title: `Course ${marker}`, sourceURL: url, statusCode: 200 },
  };
}

describe('Fix 3: concurrency limit is never exceeded', () => {
  it('12 concurrent scrapes with maxConcurrency=2: in-flight never exceeds 2, ends at 0', async () => {
    let active = 0;
    let peak = 0;
    const fetchFn = (async (input: RequestInfo | URL) => {
      const url = String(input);
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 40));
      active -= 1;
      const marker = url.split('-')[1] ?? 'x';
      return new Response(
        JSON.stringify({ success: true, creditsUsed: 1, data: okScrapeData(url, marker) }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const urls = Array.from({ length: 12 }, (_, i) => `https://conc-${i}.example.org/`);
    await Promise.all(urls.map((u) => extractWithFirecrawl(u, fetchFn)));

    // The actual scheduler implementation never allowed more than the limit.
    expect(peak).toBeLessThanOrEqual(2);
    // Every slot released exactly once — nothing leaked.
    expect(schedulerInFlightForTest()).toBe(0);
    expect(schedulerLimitsForTest().maxConcurrency).toBe(2);
  }, 120_000);
});

describe('Fix 4: deadline enforcement', () => {
  it('no request launches after the deadline — structured deadline failure', async () => {
    let launched = 0;
    const fetchFn = (async () => {
      launched += 1;
      return new Response(
        JSON.stringify({ success: true, creditsUsed: 1, data: okScrapeData('https://dl.example.org/', 'a') }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    // Deadline already in the past: the call must not touch the provider.
    const result = await extractWithFirecrawl('https://dl.example.org/', fetchFn, Date.now() - 1);
    expect(result.ok).toBe(false);
    expect(launched).toBe(0);
    expect(result.errorInfo?.message).toContain('deadline');
  });

  it('in-flight fetch aborts when the deadline expires mid-request', async () => {
    // Wait for the burst test's reservation queue to drain (slots are
    // reserved at ticket time and freed as fetches complete).
    await vi.waitFor(() => { expect(schedulerInFlightForTest()).toBe(0); }, { timeout: 10_000 });
    await new Promise((r) => setTimeout(r, 250)); // let chained tickets finish
    let aborted = false;
    const fetchFn = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      // Hang until the caller's AbortSignal fires (the deadline path).
      await new Promise<never>((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
          reject(new DOMException('This operation was aborted', 'AbortError'));
        });
      });
      throw new Error('unreachable');
    }) as unknown as typeof fetch;

    const result = await extractWithFirecrawl(
      'https://abort.example.org/',
      fetchFn,
      Date.now() + 300, // deadline 300ms out
    );
    expect(aborted).toBe(true);
    expect(result.ok).toBe(false);
    // The abort is classified as timeout — a transient, honest outcome.
    expect(result.errorInfo?.kind).toBe('timeout');
  }, 30_000);

  it('a deadline far in the future does not interfere with a normal scrape', async () => {
    await vi.waitFor(() => { expect(schedulerInFlightForTest()).toBe(0); }, { timeout: 10_000 });
    await new Promise((r) => setTimeout(r, 250));
    const fetchFn = (async (input: RequestInfo | URL) => {
      const url = String(input);
      return new Response(
        JSON.stringify({ success: true, creditsUsed: 1, data: okScrapeData(url, 'ok') }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const result = await extractWithFirecrawl('https://normal.example.org/', fetchFn, Date.now() + 30_000);
    expect(result.ok).toBe(true);
    expect(result.title).toBe('Course ok');
  }, 30_000);
});
