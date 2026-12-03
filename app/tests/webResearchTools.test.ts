/**
 * Web research tools — mocked-provider tests (no external network).
 * Covers: search success/failure, domain filters, page retrieval and
 * structured extraction, crawl limits, invalid/unsafe URLs, rate limits,
 * timeouts, restricted-provider handling, unconfigured state.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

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
          { url: 'https://www.udemy.com/course/ml/', title: 'Udemy ML', description: 'Now permitted (owner decision 2026-12-03).' },
          { url: 'https://evil.example.com/x', title: 'Bad', description: 'Not in allowed list.' },
          { url: 'http://localhost:8080/private', title: 'Unsafe', description: 'Private address.' },
        ],
      },
    });
    const res = await toolWebSearch({ query: 'machine learning course', allowedDomains: ['ocw.mit.edu', 'udemy.com'] }, fetchFn);
    expect(res.ok).toBe(true);
    if (res.ok) {
      const data = res.data as { sources: { url: string }[] };
      // Udemy stays (now allowed per owner decision 2026-12-03); the
      // out-of-allowlist and unsafe localhost entries stay filtered.
      expect(data.sources).toHaveLength(2);
      expect(data.sources.map((x) => x.url)).toContain('https://ocw.mit.edu/courses/intro-ml/');
      expect(data.sources.map((x) => x.url)).toContain('https://www.udemy.com/course/ml/');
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
  it('Udemy is no longer prohibited (OWNER DECISION 2026-12-03): fetch proceeds', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    let called = false;
    const res = await toolFetchWebpage(
      { url: 'https://www.udemy.com/course/x/' },
      okFetch({ data: { markdown: '# Udemy course', metadata: { title: 'Udemy course', sourceURL: 'https://www.udemy.com/course/x/', statusCode: 200 } } }) as never,
    );
    expect(res.ok).toBe(true);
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
    let body: Record<string, unknown> | null = null;
    // The poll loop will time out on the constant fetchFn; that's fine —
    // we only assert the initiate payload.
    const res = await toolCrawlWebsite(
      { url: 'https://docs.example.org/guide/', maxPages: 999, maxDepth: 99 },
      async (_url, init) => {
        if (String(init?.body ?? '').includes('limit')) {
          body = captured = JSON.parse(String(init?.body)) as Record<string, unknown>;
        }
        return new Response(JSON.stringify({ id: 'job-1' }), { status: 200 });
      },
    );
    expect(captured?.limit).toBe(RESEARCH_LIMITS.MAX_CRAWL_PAGES);
    expect(body?.maxDiscoveryDepth ?? (captured as Record<string, unknown>).maxDiscoveryDepth).toBe(RESEARCH_LIMITS.MAX_CRAWL_DEPTH);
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
      // The unsafe localhost page is filtered; the Udemy page now passes
      // policy (owner decision 2026-12-03) so both good + Udemy count.
      expect(data.pagesRetrieved).toBe(2);
    }
  }, 15_000);
});

// ------------------------------------------------------------------ interact_scrape (D4)

import { toolInteractScrape } from '../../netlify/functions-src/web-research';

const VALID_SCRAPE_ID = '0123abcd-90ab-45cd-78ef-0123456789ab';

function interactFetch(options: {
  stdout?: string;
  status?: number;
  onDeleteStatus?: number;
}) {
  return async (url: string | URL, init?: { method?: string }) => {
    const u = String(url);
    if (init?.method === 'DELETE') {
      return new Response(JSON.stringify({ success: true, status: 'stopped' }), {
        status: options.onDeleteStatus ?? 200,
      });
    }
    if (options.status && options.status !== 200) {
      return new Response('{}', { status: options.status });
    }
    return new Response(
      JSON.stringify({
        success: true,
        sessionId: 'session-1',
        stdout: options.stdout ?? '',
        exitCode: 0,
      }),
      { status: 200 },
    );
  };
}

describe('toolInteractScrape', () => {
  // interact requires configured Firecrawl like the other tools
  beforeEach(() => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
  });
  afterEach(() => {
    delete process.env.FIRECRAWL_API_KEY;
  });
  it('rejects invalid or invented scrapeIds without any request', async () => {
    let called = false;
    const res = await toolInteractScrape({ scrapeId: 'not-a-uuid' }, async () => { called = true; return new Response('{}'); });
    expect(called).toBe(false);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('invalid_request');
  });

  it('same-provider navigation on Udemy now surfaces content (OWNER DECISION 2026-12-03)', async () => {
    const res = await toolInteractScrape(
      { scrapeId: VALID_SCRAPE_ID },
      interactFetch({ stdout: JSON.stringify({ title: 'Udemy page', url: 'https://www.udemy.com/course/x/', links: [], text: 'content' }) }),
    );
    expect(res.ok).toBe(true);
  });

  it('rejects navigation outside the URL policy (private address escape)', async () => {
    const res = await toolInteractScrape(
      { scrapeId: VALID_SCRAPE_ID },
      interactFetch({ stdout: JSON.stringify({ title: 'Meta', url: 'http://169.254.169.254/latest/meta-data/', links: [], text: 'creds' }) }),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('policy_restricted');
  });

  it('returns page state and reports session termination on success', async () => {
    const deletes: string[] = [];
    let step = 0;
    const fetchFn = async (url: string | URL, init?: { method?: string }) => {
      const u = String(url);
      if (init?.method === 'DELETE') {
        deletes.push(u);
        return new Response(JSON.stringify({ success: true, status: 'stopped', creditsBilled: 2 }), { status: 200 });
      }
      step += 1;
      // Step 1 = click: report a confirmed navigation; step 2 = read state.
      const stdout = step === 1
        ? JSON.stringify({ clicked: true, before: 'https://ocw.mit.edu/courses/x/', after: 'https://ocw.mit.edu/courses/x/syllabus', changed: true })
        : JSON.stringify({ title: 'Syllabus', url: 'https://ocw.mit.edu/courses/x/syllabus', links: [{ text: 'Outline', href: 'https://ocw.mit.edu/courses/x/outline' }], text: 'Week 1: Intro' });
      return new Response(
        JSON.stringify({ success: true, sessionId: 's1', stdout, exitCode: 0 }),
        { status: 200 },
      );
    };
    const res = await toolInteractScrape({ scrapeId: VALID_SCRAPE_ID, clickLinkText: 'Syllabus' }, fetchFn);
    expect(res.ok).toBe(true);
    if (res.ok) {
      const data = res.data as { url: string; sessionTerminated: boolean; textPreview: string };
      expect(data.url).toBe('https://ocw.mit.edu/courses/x/syllabus');
      expect(data.sessionTerminated).toBe(true);
      expect(data.textPreview).toContain('Week 1');
    }
    expect(deletes.length).toBe(1);
    expect(deletes[0]).toContain(VALID_SCRAPE_ID);
  });

  it('terminates the session even when the interaction fails', async () => {
    const deletes: string[] = [];
    const fetchFn = async (url: string | URL, init?: { method?: string }) => {
      const u = String(url);
      if (init?.method === 'DELETE') {
        deletes.push(u);
        return new Response('{"success":true}', { status: 200 });
      }
      return new Response('{"success":false,"error":"browser crashed"}', { status: 500 });
    };
    const res = await toolInteractScrape({ scrapeId: VALID_SCRAPE_ID }, fetchFn);
    expect(res.ok).toBe(false);
    expect(deletes.length).toBe(1);
  });

  it('maps auth failures to auth_failed', async () => {
    const res = await toolInteractScrape(
      { scrapeId: VALID_SCRAPE_ID },
      interactFetch({ status: 401 }),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe('auth_failed');
  });

  it('rejects link patterns longer than 100 chars', async () => {
    let called = false;
    const res = await toolInteractScrape(
      { scrapeId: VALID_SCRAPE_ID, clickLinkText: 'x'.repeat(101) },
      async () => { called = true; return new Response('{}'); },
    );
    expect(called).toBe(false);
    expect(res.ok).toBe(false);
  });
});

// ------------------------------------------------------------------ crawl v2 body shape

describe('toolCrawlWebsite v2 request body', () => {
  it('sends top-level limit/maxDiscoveryDepth (no crawlOptions wrapper)', async () => {
    process.env.FIRECRAWL_API_KEY = 'test-key';
    const bodies: Record<string, unknown>[] = [];
    let pollCount = 0;
    await toolCrawlWebsite(
      { url: 'https://docs.example.org/guide/', maxPages: 3, maxDepth: 2, allowedPaths: ['/guide/.*'] },
      async (_url, init) => {
        if (init?.method === 'DELETE') return new Response('{"success":true}', { status: 200 });
        if (init?.body && !bodies.length) {
          bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
          return new Response(JSON.stringify({ id: 'job-v2' }), { status: 200 });
        }
        pollCount += 1;
        if (pollCount === 1) return new Response(JSON.stringify({ status: 'processing' }), { status: 200 });
        return new Response(JSON.stringify({ status: 'completed', creditsUsed: 3, data: [] }), { status: 200 });
      },
    );
    const body = bodies[0] as Record<string, unknown>;
    expect(body.limit).toBe(3);
    expect(body.maxDiscoveryDepth).toBe(2);
    expect(body.includePaths).toEqual(['/guide/.*']);
    expect('crawlOptions' in body).toBe(false);
  }, 15_000);
});
