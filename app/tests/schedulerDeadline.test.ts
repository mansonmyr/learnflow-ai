/**
 * Final microfix — deadline-aware scheduler queue regression tests.
 *
 * Scenarios (mocked fetches only, no real Firecrawl):
 * 1. Both scheduler slots held by slow requests; a third queued request
 *    with a short deadline returns AT the deadline without calling the
 *    provider, and never starts later when the slots free up.
 * 2. No scheduler slot leaks after the expiry.
 * 3. The same expiry while waiting for RPM capacity.
 * 4. In-flight abort and normal-request behaviour still pass.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The scheduler reads its limits ONCE at module load — set the env before
// the import via vi.hoisted so the test's limits are the ones in force.
const env = vi.hoisted(() => {
  process.env.FIRECRAWL_API_KEY = 'test-key';
  process.env.FIRECRAWL_MAX_CONCURRENCY = '2';
  process.env.FIRECRAWL_MAX_RPM = '60';
  return { set: true };
});

import {
  extractWithFirecrawl,
  resetFirecrawlUsageForTest,
  schedulerInFlightForTest,
} from '../../netlify/functions-src/scraperAdapters';

const originalEnv = { ...process.env };

beforeEach(() => {
  resetFirecrawlUsageForTest();
  process.env.FIRECRAWL_API_KEY = 'test-key';
  process.env.FIRECRAWL_MAX_CONCURRENCY = '2';
  process.env.FIRECRAWL_MAX_RPM = '60';
  delete process.env.FIRECRAWL_API_URL;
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

describe('deadline-aware scheduler queue', () => {
  it('queued request with a short deadline expires without calling the provider and never starts later', async () => {
    const providerCalls: string[] = [];
    // Each held request gets its OWN resolver — a single shared variable
    // would leave the first holder hanging forever.
    const heldResolvers: (() => void)[] = [];

    const fetchFn = (async (input: RequestInfo | URL) => {
      const url = String(input);
      providerCalls.push(url);
      if (providerCalls.length <= 2) {
        // Hold both slots until the test releases them.
        await new Promise<void>((resolve) => { heldResolvers.push(resolve); });
      }
      return new Response(
        JSON.stringify({ success: true, creditsUsed: 1, data: okScrapeData(url, url.split('-')[1] ?? 'x') }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    // 1+2: occupy both slots.
    const firstTwo = [
      extractWithFirecrawl('https://hold-1.example.org/', fetchFn),
      extractWithFirecrawl('https://hold-2.example.org/', fetchFn),
    ];
    // Wait until both slots are actually held.
    await vi.waitFor(() => { expect(providerCalls.length).toBe(2); }, { timeout: 5_000 });

    // 3: queued third request with a deadline 400ms out. Its ticket queues
    // behind the two held slots and must expire at the deadline.
    const deadline = Date.now() + 400;
    const queued = extractWithFirecrawl('https://queued-3.example.org/', fetchFn, deadline);
    const queuedResult = await queued;

    // Expired: structured deadline failure, provider NOT called for it.
    expect(queuedResult.ok).toBe(false);
    expect(queuedResult.errorInfo?.message).toContain('deadline');
    expect(providerCalls.filter((u) => u.includes('queued-3'))).toHaveLength(0);

    // 4: release the original requests — the expired ticket must NEVER
    // start afterwards.
    heldResolvers.forEach((resolve) => resolve());
    await Promise.all(firstTwo);
    // Give any (incorrectly) late start a chance to show up.
    await new Promise((r) => setTimeout(r, 300));
    expect(providerCalls.filter((u) => u.includes('queued-3'))).toHaveLength(0);

    // No scheduler slot leaked.
    expect(schedulerInFlightForTest()).toBe(0);
    // Exactly the two holder requests hit the provider.
    expect(providerCalls).toHaveLength(2);
  }, 60_000);

  it('expiry while waiting for RPM capacity also returns promptly without a provider call', async () => {
    // RPM=2: two immediate requests fill the 60s rate window; a third
    // queued request must wait ~60s for rate capacity — a short deadline
    // expires while queued there. The scheduler reads limits at module
    // load, so this test re-imports the module with the env set.
    vi.resetModules();
    process.env.FIRECRAWL_MAX_CONCURRENCY = '5';
    process.env.FIRECRAWL_MAX_RPM = '2';
    const { extractWithFirecrawl: extractRpm, schedulerInFlightForTest: rpmInFlight } =
      await import('../../netlify/functions-src/scraperAdapters');
    const providerCalls: string[] = [];
    const fetchFn = (async (input: RequestInfo | URL) => {
      const url = String(input);
      providerCalls.push(url);
      return new Response(
        JSON.stringify({ success: true, creditsUsed: 1, data: okScrapeData(url, url.split('-')[1] ?? 'x') }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const started = Date.now();
    // Two requests consume the entire RPM window.
    await Promise.all([
      extractRpm('https://rpm-1.example.org/', fetchFn),
      extractRpm('https://rpm-2.example.org/', fetchFn),
    ]);
    // Third request: deadline 400ms out, queued behind the exhausted rate window.
    const queued = await extractRpm('https://rpm-3.example.org/', fetchFn, Date.now() + 400);
    const elapsed = Date.now() - started;

    expect(queued.ok).toBe(false);
    expect(queued.errorInfo?.message).toContain('deadline');
    // Returned promptly AT the deadline (~400ms), not after the ~60s RPM wait.
    expect(elapsed).toBeLessThan(5_000);
    expect(providerCalls.filter((u) => u.includes('rpm-3'))).toHaveLength(0);
    expect(rpmInFlight()).toBe(0);
  }, 30_000);

  it('in-flight abort at the deadline still works (previous behaviour preserved)', async () => {
    let aborted = false;
    const fetchFn = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      await new Promise<never>((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
          reject(new DOMException('This operation was aborted', 'AbortError'));
        });
      });
      throw new Error('unreachable');
    }) as unknown as typeof fetch;

    const result = await extractWithFirecrawl('https://abort.example.org/', fetchFn, Date.now() + 300);
    expect(aborted).toBe(true);
    expect(result.ok).toBe(false);
    expect(result.errorInfo?.kind).toBe('timeout');
    expect(schedulerInFlightForTest()).toBe(0);
  }, 30_000);

  it('normal request with a far-future deadline still succeeds', async () => {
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
    expect(schedulerInFlightForTest()).toBe(0);
  }, 30_000);
});
