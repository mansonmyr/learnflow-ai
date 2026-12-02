/**
 * Web research tools — mocked-provider tests (no external network).
 * Covers: search success/failure, domain filters, page retrieval and
 * structured extraction, crawl limits, invalid/unsafe URLs, rate limits,
 * timeouts, restricted-provider handling, unconfigured state.
 */
import { afterEach, describe, expect, it } from 'vitest';

import {
  toolWebSearch,
  toolFetchWebpage,
  toolCrawlWebsite,
  validateResearchUrl,
  RESEARCH_LIMITS,
} from '../../netlify/functions-src/web-research';

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
});

function okFetch(payload: unknown) {
  return async () => new Response(JSON.stringify(payload), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

describe('validateResearchUrl', () => {
  it('accepts a public https URL', () => {
    const res = validateResearchUrl('https://example.org/course');
    expect(res.ok).toBe(true);
  });
  it('rejects http, credentials, ports and private addresses', () => {
    expect(validateResearchUrl('http://example.org').ok).toBe(false);
    expect(validateResearchUrl('https://user:pass@example.org').ok).toBe(false);
    expect(validateResearchUrl('https://example.org:8443/x').ok).toBe(false);
    expect(validateResearchUrl('https://localhost/x').ok).toBe(false);
    expect(validateResearchUrl('https://169.254.169.254/latest/meta-data').ok).toBe(false);
    expect(validateResearchUrl('https://10.0.0.5/x').ok).toBe(false);
    expect(validateResearchUrl('not a url').ok).toBe(false);
  });
});

describe('toolWebSearch', () => {
  it('reports not_configured without credentials', async () => {
    delete process.env.FIRECRAWL_API_KEY;
    delete process.env.FIRECRAWL_API_URL;
    const res = await toolWebSearch({ query: 'machine learning course' });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('not_configured');
  });

  it('returns filtered, safe sources on success', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    const fetchFn = okFetch({
      data: {
        web: [
          { url: 'https://ocw.mit.edu/courses/intro-ml/', title: 'Intro ML', description: 'A beginner course.' },
          { url: 'https://www.udemy.com/course/ml/', title: 'Udemy ML', description: 'Prohibited provider.' },
          { url: 'https://evil.example.com/x', title: 'Bad', description: 'Not in allowed list.' },
          { url: 'http://localhost:8080/private', title: 'Unsafe', description: 'Private address.' },
        ],
      },
    });
    const res = await toolWebSearch({ query: 'machine learning course', allowedDomains: ['ocw.mit.edu', 'udemy.com'] }, fetchFn);
    expect(res.ok).toBe(true);
    if (res.ok) {
      const data = res.data as { sources: { url: string }[] };
      expect(data.sources).toHaveLength(1);
      expect(data.sources[0].url).toBe('https://ocw.mit.edu/courses/intro-ml/');
    }
  });

  it('maps rate-limit responses to reason rate_limited', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    const res = await toolWebSearch({ query: 'x' }, async () => new Response('{}', { status: 429 }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('rate_limited');
  });

  it('maps auth failures to reason auth_failed', async () => {
    process.env.FIRECRAWL_API_KEY = 'bad-key';
    const res = await toolWebSearch({ query: 'x' }, async () => new Response('{}', { status: 401 }));
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('auth_failed');
  });

  it('rejects an empty query without any request', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    let called = false;
    const res = await toolWebSearch({ query: '  ' }, async () => { called = true; return new Response('{}'); });
    expect(called).toBe(false);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('invalid_request');
  });

  it('clamps the result limit to the hard ceiling', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    let captured: Record<string, unknown> | null = null;
    await toolWebSearch({ query: 'x', limit: 500 }, async (_url, init) => {
      captured = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({ data: { web: [] } }), { status: 200 });
    });
    expect(captured?.limit).toBe(RESEARCH_LIMITS.MAX_SEARCH_RESULTS);
  });
});

describe('toolFetchWebpage', () => {
  it('refuses prohibited providers before any request', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    let called = false;
    const res = await toolFetchWebpage({ url: 'https://www.udemy.com/course/x/' }, async () => { called = true; return new Response('{}'); });
    expect(called).toBe(false);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('policy_restricted');
  });

  it('retrieves markdown content with metadata', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    const res = await toolFetchWebpage(
      { url: 'https://ocw.mit.edu/courses/intro-ml/' },
      okFetch({
        data: {
          markdown: '# Intro to ML\n\nA first course.',
          metadata: { title: 'Intro to ML', sourceURL: 'https://ocw.mit.edu/courses/intro-ml/', statusCode: 200 },
        },
      }),
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      const data = res.data as { title: string; format: string; retrievedAt: string };
      expect(data.title).toBe('Intro to ML');
      expect(data.format).toBe('markdown');
      expect(data.retrievedAt).toBeTruthy();
    }
  });

  it('maps sign-in pages to authentication_required', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    const res = await toolFetchWebpage(
      { url: 'https://courses.example.org/locked/' },
      okFetch({ data: { metadata: { statusCode: 403 } } }),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('authentication_required');
  });

  it('rejects unsafe URLs without a request', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    let called = false;
    const res = await toolFetchWebpage({ url: 'http://127.0.0.1:5173/' }, async () => { called = true; return new Response('{}'); });
    expect(called).toBe(false);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('invalid_request');
  });
});

describe('toolCrawlWebsite', () => {
  it('clamps page and depth limits', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    let captured: Record<string, unknown> | null = null;
    // The poll loop will time out on the constant fetchFn; that's fine —
    // we only assert the initiate payload.
    const res = await toolCrawlWebsite(
      { url: 'https://docs.example.org/guide/', maxPages: 999, maxDepth: 99 },
      async (_url, init) => {
        if (String(init?.body ?? '').includes('limit')) {
          captured = JSON.parse(String(init?.body)) as Record<string, unknown>;
        }
        return new Response(JSON.stringify({ id: 'job-1' }), { status: 200 });
      },
    );
    expect(captured?.limit).toBe(RESEARCH_LIMITS.MAX_CRAWL_PAGES);
    const crawlOptions = captured?.crawlOptions as Record<string, unknown> | undefined;
    expect(crawlOptions?.maxDepth).toBe(RESEARCH_LIMITS.MAX_CRAWL_DEPTH);
    expect(res.ok).toBe(false); // poll loop hits the wall clock with this stub
    if (!res.ok) expect(res.reason).toBe('timeout');
  });

  it('filters unsafe and prohibited pages from crawl results', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    let pollCount = 0;
    const res = await toolCrawlWebsite(
      { url: 'https://docs.example.org/guide/', maxPages: 5 },
      async (url) => {
        if (String(url).includes('/v2/crawl') && !String(url).includes('job-1')) {
          return new Response(JSON.stringify({ id: 'job-1' }), { status: 200 });
        }
        pollCount += 1;
        if (pollCount === 1) {
          return new Response(JSON.stringify({ status: 'processing' }), { status: 200 });
        }
        return new Response(
          JSON.stringify({
            status: 'completed',
            data: [
              { metadata: { title: 'Good page', sourceURL: 'https://docs.example.org/guide/ch1', statusCode: 200 }, markdown: '# Ch 1' },
              { metadata: { title: 'Bad page', sourceURL: 'http://localhost/x', statusCode: 200 }, markdown: '# Bad' },
              { metadata: { title: 'Udemy page', sourceURL: 'https://www.udemy.com/course/x', statusCode: 200 }, markdown: '# No' },
            ],
          }),
          { status: 200 },
        );
      },
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      const data = res.data as { pages: unknown[]; pagesRetrieved: number };
      expect(data.pagesRetrieved).toBe(1);
    }
  }, 15_000);
});
