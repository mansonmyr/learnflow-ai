import { describe, expect, it } from 'vitest';
// Verify HTTP 410 (v1 shutdown response) classifies as a permanent failure,
// not transient — so the adapter never retries against a dead endpoint.
// Uses the classifier through the public extractWithFirecrawl path with a
// mocked fetch (no real credits consumed).
process.env.FIRECRAWL_API_KEY = 'test-key';
process.env.FIRECRAWL_MAX_RPM = '100';
process.env.FIRECRAWL_MAX_CONCURRENCY = '10';

describe('HTTP 410 (v1 shutdown) handling', { timeout: 30_000 }, () => {
  it('classifies 410 as permanent — single attempt, no retry', async () => {
    const { extractWithFirecrawl } = await import('../../netlify/functions-src/scraperAdapters');
    let calls = 0;
    const fetchMock = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: 'Gone', code: 'SCRAPE_GONE' }), {
        status: 410,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;
    const result = await extractWithFirecrawl('https://example.com/course', fetchMock, Date.now() + 10_000);
    expect(result.ok).toBe(false);
    expect(result.used).toBe('firecrawl');
    expect(result.errorInfo?.httpStatus).toBe(410);
    expect(result.errorInfo?.transient).toBe(false);
    expect(calls).toBe(1); // never retried a dead endpoint
  });
});
