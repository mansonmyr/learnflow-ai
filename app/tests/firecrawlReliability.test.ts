/**
 * Phase 5E.1 §3 — Firecrawl error classification, Retry-After parsing,
 * scheduler gating, dedup/cache and usage accounting (mocked provider).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  extractWithFirecrawl,
  parseRetryAfter,
  firecrawlResultProcessable,
  firecrawlUsageSnapshot,
  resetFirecrawlUsageForTest,
} from '../../netlify/functions-src/scraperAdapters';

// The scheduler reads its limits ONCE at module load — set them before the
// import via vi.hoisted so the tests' limits are the ones actually in force.
const envReady = vi.hoisted(() => {
  process.env.FIRECRAWL_API_KEY = 'test-key';
  process.env.FIRECRAWL_MAX_CONCURRENCY = '5';
  process.env.FIRECRAWL_MAX_RPM = '60';
  return true;
});

const originalEnv = { ...process.env };

beforeEach(() => {
  resetFirecrawlUsageForTest();
  process.env.FIRECRAWL_API_KEY = 'test-key';
  process.env.FIRECRAWL_MAX_CONCURRENCY = '5';
  process.env.FIRECRAWL_MAX_RPM = '60';
  delete process.env.FIRECRAWL_API_URL;
});

afterEach(() => {
  process.env = { ...originalEnv };
  vi.useRealTimers();
});

function okFetch(data: object, creditsUsed?: number) {
  return async () =>
    new Response(JSON.stringify({ success: true, creditsUsed, data }), { status: 200 });
}

function okScrapeData(overrides: Record<string, unknown> = {}) {
  return {
    markdown: '# Course\n\nContent '.padEnd(250, 'x'),
    html: '<html><body>course page</body></html>',
    links: [],
    metadata: { title: 'Test Course', sourceURL: 'https://x.example.org/', statusCode: 200 },
    ...overrides,
  };
}

describe('parseRetryAfter (§3.2.2)', () => {
  it('supports seconds', () => {
    const r = parseRetryAfter('30');
    expect(r?.ms).toBe(30_000);
    expect(r?.raw).toBe('30');
  });
  it('supports HTTP-date', () => {
    const future = new Date(Date.now() + 45_000).toUTCString();
    const r = parseRetryAfter(future);
    expect(r?.ms).toBeGreaterThan(0);
    expect(r?.ms).toBeLessThanOrEqual(45_000);
  });
  it('past HTTP-date clamps to 0; junk returns null', () => {
    expect(parseRetryAfter(new Date(Date.now() - 60_000).toUTCString())?.ms).toBe(0);
    expect(parseRetryAfter('soon')).toBeNull();
    expect(parseRetryAfter(null)).toBeNull();
  });
});

describe('failure classification (§3.4)', () => {
  it('429 → rate_limited with Retry-After preserved, transient', async () => {
    let calls = 0;
    const fetchFn = async (_url: unknown, init?: RequestInit) => {
      calls += 1;
      void init;
      return new Response(JSON.stringify({ code: 'RATE_LIMITED' }), {
        status: 429,
        headers: { 'retry-after': '3600' }, // > budget → no wait, structured result
      });
    };
    const result = await extractWithFirecrawl('https://x.example.org/a', fetchFn as typeof fetch);
    expect(result.ok).toBe(false);
    expect(result.errorInfo?.kind).toBe('rate_limited');
    expect(result.errorInfo?.transient).toBe(true);
    expect(result.errorInfo?.retryAfterMs).toBe(3_600_000);
    expect(result.errorInfo?.httpStatus).toBe(429);
    expect(result.errorInfo?.targetUrl).toBe('https://x.example.org/a');
    expect(calls).toBe(1); // wait exceeds budget → single attempt, no hammering
  });

  it('429 with concurrency code → concurrency kind', async () => {
    const fetchFn = async () =>
      new Response(JSON.stringify({ code: 'CONCURRENT_LIMIT' }), { status: 429, headers: { 'retry-after': '3600' } });
    const result = await extractWithFirecrawl('https://x.example.org/b', fetchFn as typeof fetch);
    expect(result.errorInfo?.kind).toBe('concurrency');
  });

  it('402 → payment_required (permanent, no retry)', async () => {
    let calls = 0;
    const fetchFn = async () => {
      calls += 1;
      return new Response(JSON.stringify({}), { status: 402 });
    };
    const result = await extractWithFirecrawl('https://x.example.org/c', fetchFn as typeof fetch);
    expect(result.errorInfo?.kind).toBe('payment_required');
    expect(result.errorInfo?.transient).toBe(false);
    expect(calls).toBe(1);
  });

  it('401/403 → auth_failed; 5xx → server_error transient', async () => {
    const auth = await extractWithFirecrawl('https://x.example.org/d', (async () => new Response('{}', { status: 401 })) as typeof fetch);
    expect(auth.errorInfo?.kind).toBe('auth_failed');
    const server = await extractWithFirecrawl('https://x.example.org/e', (async () => new Response('{}', { status: 503 })) as typeof fetch);
    expect(server.errorInfo?.kind).toBe('server_error');
    expect(server.errorInfo?.transient).toBe(true);
  });

  it('target 403 inside a 200 response is distinct (statusCode metadata)', async () => {
    const fetchFn = okFetch(okScrapeData({ metadata: { title: 'Blocked', statusCode: 403 } }));
    const result = await extractWithFirecrawl('https://x.example.org/f', fetchFn as typeof fetch);
    // The scrape itself succeeded; the TARGET status stays in metadata —
    // never conflated with a Firecrawl-level auth failure.
    expect(result.ok).toBe(true);
    expect(result.sourceMetadata?.statusCode).toBe(403);
    expect(result.errorInfo).toBeUndefined();
  });

  it('network error → network_error with message preserved', async () => {
    const fetchFn = (async () => { throw new Error('ECONNREFUSED'); }) as typeof fetch;
    const result = await extractWithFirecrawl('https://x.example.org/g', fetchFn);
    expect(result.errorInfo?.kind).toBe('network_error');
    expect(result.errorInfo?.message).toContain('ECONNREFUSED');
  });
});

describe('retry + backoff (§3.2)', () => {
  it('retries a transient 429 once when Retry-After fits the budget, then succeeds', async () => {
    let calls = 0;
    const fetchFn = async () => {
      calls += 1;
      if (calls === 1) return new Response(JSON.stringify({ code: 'RATE_LIMITED' }), { status: 429, headers: { 'retry-after': '1' } });
      return new Response(JSON.stringify({ success: true, creditsUsed: 1, data: okScrapeData() }), { status: 200 });
    };
    const result = await extractWithFirecrawl('https://x.example.org/h', fetchFn as typeof fetch);
    expect(result.ok).toBe(true);
    expect(calls).toBe(2);
    const usage = firecrawlUsageSnapshot();
    expect(usage.retries).toBe(1);
    expect(usage.invocations).toBe(2);
  });

  it('does not retry permanent failures', async () => {
    let calls = 0;
    const fetchFn = async () => { calls += 1; return new Response('{}', { status: 402 }); };
    await extractWithFirecrawl('https://x.example.org/i', fetchFn as typeof fetch);
    expect(calls).toBe(1);
  });
});

describe('scheduler + dedup + cache (§3.3)', () => {
  it('identical concurrent URLs share one scrape (dedup)', async () => {
    let calls = 0;
    const fetchFn = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 30));
      return new Response(JSON.stringify({ success: true, creditsUsed: 1, data: okScrapeData() }), { status: 200 });
    };
    const base = `https://dedup-${Date.now()}.example.org/j`;
    const [a, b] = await Promise.all([
      extractWithFirecrawl(base, fetchFn as typeof fetch),
      extractWithFirecrawl(`${base}/`, fetchFn as typeof fetch), // trailing slash normalises
    ]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(calls).toBe(1);
  });

  it('cached success within TTL avoids a second provider call', async () => {
    let calls = 0;
    const fetchFn = async () => {
      calls += 1;
      return new Response(JSON.stringify({ success: true, creditsUsed: 1, data: okScrapeData() }), { status: 200 });
    };
    const url = `https://cache-${Date.now()}.example.org/k`;
    await extractWithFirecrawl(url, fetchFn as typeof fetch);
    await extractWithFirecrawl(url, fetchFn as typeof fetch);
    expect(calls).toBe(1);
  });

  it('failures are NOT cached (a later retry can succeed)', async () => {
    let calls = 0;
    const fetchFn = async () => {
      calls += 1;
      // 402 is permanent — no in-call retry, no caching of the failure.
      if (calls === 1) return new Response('{}', { status: 402 });
      return new Response(JSON.stringify({ success: true, creditsUsed: 1, data: okScrapeData() }), { status: 200 });
    };
    const url = `https://fresh-${Date.now()}.example.org/nocache`;
    const first = await extractWithFirecrawl(url, fetchFn as typeof fetch);
    expect(first.ok).toBe(false);
    expect(first.errorInfo?.kind).toBe('payment_required');
    const second = await extractWithFirecrawl(url, fetchFn as typeof fetch);
    expect(second.ok).toBe(true);
    expect(calls).toBe(2);
  });
});

describe('usage accounting (§4)', () => {
  it('counts invocations, successes, documents, estimated credits', async () => {
    const fetchFn = okFetch(okScrapeData(), 3);
    await extractWithFirecrawl('https://x.example.org/m', fetchFn as typeof fetch);
    const usage = firecrawlUsageSnapshot();
    expect(usage.invocations).toBe(1);
    expect(usage.successes).toBe(1);
    expect(usage.failures).toBe(0);
    expect(usage.documentsReturned).toBe(1);
    expect(usage.estimatedCredits).toBe(3); // provider-reported, not fabricated
    expect(usage.creditsReportedByProvider).toBe(3);
    expect(usage.scope).toBe('per_function_instance');
  });

  it('estimates 1 credit/page when creditsUsed is null (labelled estimate)', async () => {
    await extractWithFirecrawl('https://x.example.org/n', okFetch(okScrapeData()) as typeof fetch);
    const usage = firecrawlUsageSnapshot();
    expect(usage.estimatedCredits).toBe(1);
    expect(usage.creditsReportedByProvider).toBeNull();
  });
});

describe('§1.4 processable detection', () => {
  it('accepts timetable-only content without title/description', () => {
    expect(firecrawlResultProcessable({
      used: 'firecrawl', configured: true, ok: true, title: null, description: null,
      provider: null, language: null, hasStructuredData: false, modules: [], lessons: [],
      markdown: '# Schedule\n\n' + '| Week | Topic |\n| --- | --- |\n| 1 | Intro |'.padEnd(220, ' '),
    })).toBe(true);
  });

  it('rejects empty successful responses', () => {
    expect(firecrawlResultProcessable({
      used: 'firecrawl', configured: true, ok: true, title: null, description: null,
      provider: null, language: null, hasStructuredData: false, modules: [], lessons: [],
    })).toBe(false);
  });
});
