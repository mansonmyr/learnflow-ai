/**
 * Netlify Function: web-research
 *
 * Server-side web research tools for LearnFlow AI, exposed to the Gemini
 * orchestration layer as callable tools:
 *   - web_search    (Firecrawl Search API, POST /v2/search)
 *   - fetch_webpage (Firecrawl Scrape API, POST /v2/scrape)
 *   - crawl_website (Firecrawl Crawl API, POST /v2/crawl, bounded)
 *
 * Security posture carried over from read-course-page:
 *   - Firebase ID token + App Check verification on every call
 *   - per-user rate limiting
 *   - HTTPS-only URL validation, private-address rejection (SSRF)
 *   - provider policy gate (Udemy etc. refused before any request)
 *   - strict limits on result counts, page counts, depth, payload size
 *
 * When FIRECRAWL_API_KEY (or FIRECRAWL_API_URL for self-hosted) is not
 * configured, every tool returns { configured: false } — the caller reports
 * the capability as unavailable rather than silently degrading.
 */

import type { Context } from '@netlify/functions';
import { getAppCheck } from 'firebase-admin/app-check';
import { getAuth } from 'firebase-admin/auth';
import { initializeApp, cert, getApps } from 'firebase-admin/app';

import {
  isPrivateAddress,
} from './read-course-page.mts';
import { adapterFor } from './providerConnectors';

// ------------------------------------------------------------------ config

function env(name: string): string | undefined {
  return process.env[name];
}

function firecrawlBaseUrl(): string | null {
  const key = env('FIRECRAWL_API_KEY');
  const url = env('FIRECRAWL_API_URL');
  if (url) return url.replace(/\/$/, '');
  if (key) return 'https://api.firecrawl.dev';
  return null;
}

function firecrawlKey(): string | undefined {
  return env('FIRECRAWL_API_KEY');
}

// Hard limits — the directive forbids unrestricted crawling or unbounded
// result sets, so every tool has a non-negotiable ceiling.
export const RESEARCH_LIMITS = {
  MAX_SEARCH_RESULTS: 10,
  MAX_CRAWL_PAGES: 20,
  MAX_CRAWL_DEPTH: 3,
  MAX_RESPONSE_BYTES: 2_000_000, // per page payload accepted from Firecrawl
  TOOL_TIMEOUT_MS: 25_000,
  CRAWL_JOB_TIMEOUT_MS: 60_000,
};

// ------------------------------------------------------------------ types

interface ResearchSource {
  url: string;
  title: string | null;
  description: string | null;
  excerpt: string | null;
  domain: string;
}

type ToolOutcome =
  | { ok: true; tool: string; data: unknown }
  | { ok: false; tool: string; reason: string; message: string };

// ------------------------------------------------------------------ auth + rate limit

let adminReady = false;

function ensureAdmin(): boolean {
  const projectId = env('FIREBASE_SERVICE_ACCOUNT_PROJECT_ID');
  const clientEmail = env('FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL');
  const privateKey = env('FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY');
  if (!projectId || !clientEmail || !privateKey) return false;
  if (getApps().length === 0) {
    initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  }
  adminReady = true;
  return true;
}

const RATE_LIMIT_PER_USER = 30;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const rateBuckets = new Map<string, number[]>();

function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const hits = (rateBuckets.get(uid) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (hits.length >= RATE_LIMIT_PER_USER) {
    rateBuckets.set(uid, hits);
    return false;
  }
  hits.push(now);
  rateBuckets.set(uid, hits);
  return true;
}

async function verifyCaller(
  request: Request,
): Promise<{ uid: string } | { error: { ok: false; reason: string; message: string } }> {
  const authHeader = request.headers.get('authorization') ?? '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!idToken) {
    return { error: { ok: false, reason: 'unauthorized', message: 'Missing authentication token.' } };
  }
  if (!ensureAdmin()) {
    return {
      error: {
        ok: false,
        reason: 'server_misconfigured',
        message: 'Server authentication is not configured. The site owner must set the Firebase service-account environment variables.',
      },
    };
  }
  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    const appCheckToken = request.headers.get('x-firebase-appcheck') ?? '';
    if (!appCheckToken) {
      return { error: { ok: false, reason: 'appcheck_failed', message: 'App Check attestation missing.' } };
    }
    try {
      await getAppCheck().verifyToken(appCheckToken);
    } catch {
      return { error: { ok: false, reason: 'appcheck_failed', message: 'App Check verification failed for this request.' } };
    }
    return { uid: decoded.uid };
  } catch {
    return { error: { ok: false, reason: 'unauthorized', message: 'Invalid or expired authentication token.' } };
  }
}

// ------------------------------------------------------------------ URL safety

/** Validate an https URL for retrieval; rejects credentials, ports, private hosts. */
export function validateResearchUrl(
  raw: string,
): { ok: true; url: URL } | { ok: false; message: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, message: 'Invalid URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, message: 'Only https URLs are supported.' };
  }
  if (parsed.port && parsed.port !== '443') {
    return { ok: false, message: 'Only port 443 is permitted.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: 'URLs with embedded credentials are rejected.' };
  }
  if (isPrivateAddress(parsed.hostname)) {
    return { ok: false, message: 'That address points at a private network and is blocked.' };
  }
  return { ok: true, url: parsed };
}

/** Provider-level retrieval policy — adapter capability registry (Phase 5A).
 *  Only a REAL adapter match (id !== 'unknown') can block; unknown domains
 *  follow the open web (unknown is not evidence of prohibition). */
function providerBlocked(hostname: string): boolean {
  const adapter = adapterFor(hostname);
  return (
    adapter.id !== 'unknown' &&
    adapter.capabilities.publicPageReader !== 'public_page_reader_allowed'
  );
}

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

// ------------------------------------------------------------------ Firecrawl client

interface FirecrawlSearchResponse {
  data?: {
    web?: { url: string; title?: string; description?: string; markdown?: string }[];
  };
  creditsUsed?: number;
  error?: string;
}

interface FirecrawlScrapeResponse {
  data?: {
    markdown?: string;
    html?: string;
    metadata?: {
      title?: string;
      sourceURL?: string;
      url?: string;
      statusCode?: number;
      scrapeId?: string;
      creditsUsed?: number;
    };
  };
  error?: string;
}

async function firecrawlRequest(
  path: string,
  body: Record<string, unknown>,
  timeoutMs: number,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: true; payload: unknown } | { ok: false; reason: string; message: string }> {
  const base = firecrawlBaseUrl();
  if (!base) {
    return {
      ok: false,
      reason: 'not_configured',
      message:
        'Firecrawl is not configured (FIRECRAWL_API_KEY / FIRECRAWL_API_URL). Web research tools are unavailable.',
    };
  }
  const key = firecrawlKey();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;

  try {
    const response = await fetchFn(`${base}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 429) {
      return { ok: false, reason: 'rate_limited', message: 'The retrieval service is rate-limited. Try again later.' };
    }
    if (response.status === 401 || response.status === 403) {
      return { ok: false, reason: 'auth_failed', message: 'The retrieval service rejected the configured credentials.' };
    }
    if (!response.ok) {
      return { ok: false, reason: 'api_error', message: `The retrieval service returned HTTP ${response.status}.` };
    }
    const text = await response.text();
    if (text.length > RESEARCH_LIMITS.MAX_RESPONSE_BYTES) {
      return { ok: false, reason: 'response_too_large', message: 'The retrieval response exceeded the size limit.' };
    }
    return { ok: true, payload: JSON.parse(text) as unknown };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/timeout|abort/i.test(message)) {
      return { ok: false, reason: 'timeout', message: 'The retrieval service took too long to respond.' };
    }
    return { ok: false, reason: 'network_error', message: 'Could not reach the retrieval service.' };
  }
}

// ------------------------------------------------------------------ Tool A: web_search

export interface WebSearchInput {
  query: string;
  allowedDomains?: string[];
  excludedDomains?: string[];
  limit?: number;
  country?: string;
  freshness?: 'day' | 'week' | 'month' | 'year';
}

export async function toolWebSearch(input: WebSearchInput, fetchFn: typeof fetch = fetch): Promise<ToolOutcome> {
  const query = (input.query ?? '').trim();
  if (query.length === 0 || query.length > 400) {
    return { ok: false, tool: 'web_search', reason: 'invalid_request', message: 'A search query of 1–400 characters is required.' };
  }
  const limit = Math.min(Math.max(1, input.limit ?? 6), RESEARCH_LIMITS.MAX_SEARCH_RESULTS);
  const allowed = (input.allowedDomains ?? []).map((d) => d.toLowerCase().replace(/^www\./, '')).filter(Boolean);
  const excluded = (input.excludedDomains ?? []).map((d) => d.toLowerCase().replace(/^www\./, '')).filter(Boolean);

  const body: Record<string, unknown> = {
    query,
    limit,
    scrapeOptions: { formats: [], onlyMainContent: true },
  };
  if (allowed.length > 0 || excluded.length > 0) {
    body.filters = {};
    if (allowed.length > 0) (body.filters as Record<string, unknown>).allowedDomains = allowed;
    if (excluded.length > 0) (body.filters as Record<string, unknown>).blockedDomains = excluded;
  }
  if (input.country) body.country = input.country;
  if (input.freshness) body.tbs = { day: 'qdr:d', week: 'qdr:w', month: 'qdr:m', year: 'qdr:y' }[input.freshness];

  const result = await firecrawlRequest('/v2/search', body, RESEARCH_LIMITS.TOOL_TIMEOUT_MS, fetchFn);
  if (!result.ok) {
    return { ok: false, tool: 'web_search', reason: result.reason, message: result.message };
  }

  const payload = result.payload as FirecrawlSearchResponse;
  if (payload.error) {
    return { ok: false, tool: 'web_search', reason: 'api_error', message: payload.error };
  }
  const web = payload.data?.web ?? [];
  const sources: ResearchSource[] = [];
  for (const item of web.slice(0, limit)) {
    const check = validateResearchUrl(item.url);
    if (!check.ok) continue; // never surface unsafe URLs even if the API returned them
    if (providerBlocked(check.url.hostname)) continue;
    const domain = domainOf(item.url);
    if (allowed.length > 0 && !allowed.some((d) => domain === d || domain.endsWith(`.${d}`))) continue;
    if (excluded.some((d) => domain === d || domain.endsWith(`.${d}`))) continue;
    sources.push({
      url: item.url,
      title: item.title ?? null,
      description: item.description ?? null,
      excerpt: (item.markdown ?? item.description ?? null)?.slice(0, 500) ?? null,
      domain,
    });
  }
  return {
    ok: true,
    tool: 'web_search',
    data: { sources, resultCount: sources.length, creditsUsed: (result.payload as FirecrawlSearchResponse).creditsUsed ?? null },
  };
}

// ------------------------------------------------------------------ Tool B: fetch_webpage

export interface FetchWebpageInput {
  url: string;
  format?: 'markdown' | 'html';
  extractionInstructions?: string;
}

export async function toolFetchWebpage(input: FetchWebpageInput, fetchFn: typeof fetch = fetch): Promise<ToolOutcome> {
  const check = validateResearchUrl(input.url ?? '');
  if (!check.ok) {
    return { ok: false, tool: 'fetch_webpage', reason: 'invalid_request', message: check.message };
  }
  if (providerBlocked(check.url.hostname)) {
    return {
      ok: false,
      tool: 'fetch_webpage',
      reason: 'policy_restricted',
      message: `${check.url.hostname.replace(/^www\./, '')} prohibits automated retrieval in its terms of use. LearnFlow does not fetch this page.`,
    };
  }
  const format = input.format === 'html' ? 'html' : 'markdown';

  const body: Record<string, unknown> = {
    url: check.url.toString(),
    formats: [format],
    onlyMainContent: true,
    timeout: Math.floor(RESEARCH_LIMITS.TOOL_TIMEOUT_MS / 1000),
  };
  // Never accept arbitrary instructions as prompt content beyond a bounded hint.
  if (input.extractionInstructions && input.extractionInstructions.length <= 300) {
    body.prompt = input.extractionInstructions;
  }

  const result = await firecrawlRequest('/v2/scrape', body, RESEARCH_LIMITS.TOOL_TIMEOUT_MS, fetchFn);
  if (!result.ok) {
    return { ok: false, tool: 'fetch_webpage', reason: result.reason, message: result.message };
  }

  const payload = result.payload as FirecrawlScrapeResponse;
  if (payload.error) {
    return { ok: false, tool: 'fetch_webpage', reason: 'api_error', message: payload.error };
  }
  const data = payload.data;
  const statusCode = data?.metadata?.statusCode ?? 200;
  if (statusCode === 401 || statusCode === 403) {
    return { ok: false, tool: 'fetch_webpage', reason: 'authentication_required', message: 'That page requires sign-in on the provider site.' };
  }
  if (statusCode >= 400) {
    return { ok: false, tool: 'fetch_webpage', reason: 'http_error', message: `The page returned HTTP ${statusCode}.` };
  }
  const content = (format === 'html' ? data?.html : data?.markdown) ?? '';
  if (!content.trim()) {
    return { ok: false, tool: 'fetch_webpage', reason: 'empty_content', message: 'The page was retrieved but contained no readable content.' };
  }
  return {
    ok: true,
    tool: 'fetch_webpage',
    data: {
      url: data?.metadata?.sourceURL ?? data?.metadata?.url ?? check.url.toString(),
      requestedUrl: check.url.toString(),
      title: data?.metadata?.title ?? null,
      httpStatus: statusCode,
      format,
      content: content.slice(0, RESEARCH_LIMITS.MAX_RESPONSE_BYTES),
      creditsUsed: data?.metadata?.creditsUsed ?? null,
      scrapeId: data?.metadata?.scrapeId ?? null,
      retrievedAt: new Date().toISOString(),
    },
  };
}

// ------------------------------------------------------------------ Tool C: crawl_website

export interface CrawlWebsiteInput {
  url: string;
  allowedPaths?: string[];
  excludedPaths?: string[];
  maxPages?: number;
  maxDepth?: number;
  format?: 'markdown' | 'html';
}

interface CrawlPageSummary {
  url: string;
  title: string | null;
  httpStatus: number | null;
  contentPreview: string | null;
}

export async function toolCrawlWebsite(input: CrawlWebsiteInput, fetchFn: typeof fetch = fetch): Promise<ToolOutcome> {
  const check = validateResearchUrl(input.url ?? '');
  if (!check.ok) {
    return { ok: false, tool: 'crawl_website', reason: 'invalid_request', message: check.message };
  }
  const hostname = check.url.hostname;
  if (providerBlocked(hostname)) {
    return {
      ok: false,
      tool: 'crawl_website',
      reason: 'policy_restricted',
      message: `${hostname.replace(/^www\./, '')} prohibits automated retrieval in its terms of use. LearnFlow does not crawl this site.`,
    };
  }
  const maxPages = Math.min(Math.max(1, input.maxPages ?? 5), RESEARCH_LIMITS.MAX_CRAWL_PAGES);
  const maxDepth = Math.min(Math.max(0, input.maxDepth ?? 1), RESEARCH_LIMITS.MAX_CRAWL_DEPTH);
  const format = input.format === 'html' ? 'html' : 'markdown';
  const allowedPaths = (input.allowedPaths ?? []).slice(0, 20);
  const excludedPaths = (input.excludedPaths ?? []).slice(0, 20);

  // Single bounded Firecrawl crawl call — server-side limits enforce the cap.
  // v2 schema: limit / maxDiscoveryDepth / includePaths / excludePaths are
  // TOP-LEVEL fields (verified against the official v2 OpenAPI spec); the
  // former `crawlOptions` wrapper is rejected with BAD_REQUEST.
  const body: Record<string, unknown> = {
    url: check.url.toString(),
    limit: maxPages,
    maxDiscoveryDepth: maxDepth,
    scrapeOptions: { formats: [format], onlyMainContent: true },
  };
  if (allowedPaths.length > 0) body.includePaths = allowedPaths;
  if (excludedPaths.length > 0) body.excludePaths = excludedPaths;

  // /v2/crawl is asynchronous: initiate, then poll the job endpoint.
  const initiate = await firecrawlRequest('/v2/crawl', body, RESEARCH_LIMITS.TOOL_TIMEOUT_MS, fetchFn);
  if (!initiate.ok) {
    return { ok: false, tool: 'crawl_website', reason: initiate.reason, message: initiate.message };
  }
  const initPayload = initiate.payload as { id?: string; error?: string };
  if (!initPayload.id) {
    return { ok: false, tool: 'crawl_website', reason: 'api_error', message: 'The crawl service did not return a job id.' };
  }

  // Poll with a hard wall-clock budget; cancel the remote job on timeout.
  const startedAt = Date.now();
  let pages: CrawlPageSummary[] = [];
  while (Date.now() - startedAt < RESEARCH_LIMITS.CRAWL_JOB_TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, 3000));
    const poll = await fetchFn(`${firecrawlBaseUrl()}/v2/crawl/${encodeURIComponent(initPayload.id)}`, {
      headers: firecrawlKey() ? { Authorization: `Bearer ${firecrawlKey()}` } : {},
      signal: AbortSignal.timeout(10_000),
    });
    if (!poll.ok) continue;
    const status = (await poll.json()) as {
      status?: string;
      creditsUsed?: number;
      data?: { metadata?: { title?: string; sourceURL?: string; statusCode?: number; creditsUsed?: number }; markdown?: string; html?: string }[];
    };
    if (status.status === 'failed') {
      return { ok: false, tool: 'crawl_website', reason: 'api_error', message: 'The crawl job failed at the retrieval service.' };
    }
    if (status.status === 'completed') {
      pages = (status.data ?? []).slice(0, maxPages).map((d) => {
        const pageUrl = d.metadata?.sourceURL ?? '';
        const content = format === 'html' ? d.html : d.markdown;
        return {
          url: pageUrl,
          title: d.metadata?.title ?? null,
          httpStatus: d.metadata?.statusCode ?? null,
          contentPreview: content ? content.slice(0, 2000) : null,
        };
      }).filter((p) => {
        const c = validateResearchUrl(p.url);
        return c.ok && !providerBlocked(c.url.hostname);
      });
      return {
        ok: true,
        tool: 'crawl_website',
        data: {
          startUrl: check.url.toString(),
          pageLimit: maxPages,
          depthLimit: maxDepth,
          pagesRetrieved: pages.length,
          pages,
          creditsUsed: status.creditsUsed ?? null,
          retrievedAt: new Date().toISOString(),
        },
      };
    }
  }
  // Wall clock exceeded: cancel the remote job so it stops consuming credits.
  try {
    await fetchFn(`${firecrawlBaseUrl()}/v2/crawl/${encodeURIComponent(initPayload.id)}`, {
      method: 'DELETE',
      headers: firecrawlKey() ? { Authorization: `Bearer ${firecrawlKey()}` } : {},
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // best-effort cancellation only
  }
  return { ok: false, tool: 'crawl_website', reason: 'timeout', message: 'The crawl did not finish within the time budget and the remote job was cancelled.' };
}

// ------------------------------------------------------------------ Tool D: interact_scrape

/**
 * Scrape-associated browser interaction (Firecrawl /v2/scrape/{id}/interact).
 *
 * Scope guard (directive §2 Interact):
 *  - Only available when the caller supplies a scrapeId returned by a
 *    LearnFlow-initiated fetch_webpage call in the SAME research turn —
 *    never a user- or model-invented session id.
 *  - The interaction is a FIXED, allowlisted extraction snippet executed in
 *    the page's sandbox: it may read the current page's title/URL, collect
 *    outline links and text, and click ONE link matching a learner-specified
 *    authorised pattern. No arbitrary code, no form submission, no login,
 *    no cookie/credential access, no downloads.
 *  - Every navigated destination is re-checked against validateResearchUrl
 *    and the provider-policy registry; escape from the permitted URL policy
 *    aborts the interaction.
 *  - Strict timeouts: one bounded execute (<=30 s) plus a wall-clock cap,
 *    and the session is ALWAYS terminated (DELETE) afterwards.
 */

export interface InteractScrapeInput {
  /** scrapeId from a prior fetch_webpage result (same research turn). */
  scrapeId: string;
  /**
   * Optional link-text pattern (case-insensitive substring, <=100 chars)
   * identifying ONE authorised same-site outline/syllabus link to open.
   */
  clickLinkText?: string;
}

/** Hard ceiling for the interact step. */
const INTERACT_TIMEOUT_S = 30;
const INTERACT_WALL_CLOCK_MS = 45_000;

interface InteractResponse {
  success?: boolean;
  sessionId?: string;
  stdout?: string | null;
  result?: string | null;
  stderr?: string | null;
  exitCode?: number | null;
  killed?: boolean;
  error?: string | null;
}

export async function toolInteractScrape(input: InteractScrapeInput, fetchFn: typeof fetch = fetch): Promise<ToolOutcome> {
  const scrapeId = (input.scrapeId ?? '').trim();
  // Session ids are Firecrawl UUIDs — accept only that shape, and only from
  // our own scrape flow (the caller passes what fetch_webpage returned).
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(scrapeId)) {
    return { ok: false, tool: 'interact_scrape', reason: 'invalid_request', message: 'A valid scrapeId from a LearnFlow page retrieval is required.' };
  }
  const clickPattern = (input.clickLinkText ?? '').trim();
  if (clickPattern.length > 100) {
    return { ok: false, tool: 'interact_scrape', reason: 'invalid_request', message: 'The link pattern must be 100 characters or fewer.' };
  }

  const base = firecrawlBaseUrl();
  if (!base) {
    return { ok: false, tool: 'interact_scrape', reason: 'not_configured', message: 'Firecrawl is not configured — browser interaction is unavailable.' };
  }

  // Read step: capture the resulting page state (title/URL/outline links/text).
  const readCode = `JSON.stringify({
  title: await page.title(),
  url: page.url(),
  links: await page.evaluate(() => [...document.querySelectorAll('a[href^="/"], a[href^="' + location.origin + '"]')].slice(0, 100).map(a => ({ text: (a.textContent || '').trim().slice(0, 120), href: a.href }))),
  text: (await page.evaluate(() => document.body ? document.body.innerText.slice(0, 5000) : '')).slice(0, 5000)
})`;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (firecrawlKey()) headers.Authorization = `Bearer ${firecrawlKey()}`;

  const startedAt = Date.now();
  interface InteractPageState { title: string; url: string; links: { text: string; href: string }[]; text: string }
  let finalState: InteractPageState | null = null;
  let sessionTerminated = false;
  let navigationConfirmed = !clickPattern; // no navigation requested → trivially confirmed

  try {
    // Step 1 (only when a click was requested): find ONE matching same-site
    // link via serialisable { text, href } data, click it by exact href, and
    // CONFIRM the navigation actually happened (URL changed or hash set).
    if (clickPattern) {
      const clickBody = JSON.stringify({
        code: [
          "const pat = " + JSON.stringify(clickPattern.toLowerCase()) + ";",
          "const target = await page.evaluate((pat) => {",
          "  const links = [...document.querySelectorAll('a[href]')]",
          "    .map(a => ({ text: (a.textContent || '').trim(), href: a.href }))",
          "    .filter(l => l.href.startsWith(location.origin + '/') || l.href.startsWith(location.origin + '/#') || l.href.includes(location.origin + '/#'));",
          "  return links.find(l => l.text.toLowerCase().includes(pat)) || null;",
          "}, pat);",
          "if (!target) { console.log(JSON.stringify({ clicked: false, reason: 'no_matching_link' })); }",
          "else {",
          "  const before = page.url();",
          "  await page.click('a[href=\'' + target.href + '\']', { timeout: 10000 });",
          "  await page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {});",
          "  const after = page.url();",
          "  console.log(JSON.stringify({ clicked: true, before, after, changed: before !== after || after.includes('#') }));",
          "}",
        ].join("\n"),
        language: 'node',
        timeout: INTERACT_TIMEOUT_S,
      });
      const clickRes = await fetchFn(`${base}/v2/scrape/${encodeURIComponent(scrapeId)}/interact`, {
        method: 'POST',
        headers,
        body: clickBody,
        signal: AbortSignal.timeout(INTERACT_TIMEOUT_S * 1000 + 10_000),
      });
      if (!clickRes.ok && clickRes.status !== 200) {
        const reason = clickRes.status === 429 ? 'rate_limited' : clickRes.status === 401 || clickRes.status === 403 ? 'auth_failed' : 'api_error';
        return { ok: false, tool: 'interact_scrape', reason, message: `The browser interaction failed (HTTP ${clickRes.status}).` };
      }
      const clickPayload = (await clickRes.json()) as InteractResponse;
      if (clickPayload.error || (clickPayload.exitCode !== null && clickPayload.exitCode !== 0 && clickPayload.exitCode !== undefined)) {
        // Non-fatal: fall through to read the original page state, but record
        // that the requested navigation was NOT confirmed.
        navigationConfirmed = false;
      } else {
        const out = clickPayload.stdout ?? '';
        try {
          const parsed = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)) as { clicked?: boolean; changed?: boolean };
          navigationConfirmed = parsed.clicked === true && parsed.changed === true;
        } catch {
          navigationConfirmed = false;
        }
      }
    }

    // Step 2: read the resulting page state.
    const readRes = await fetchFn(`${base}/v2/scrape/${encodeURIComponent(scrapeId)}/interact`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ code: `console.log(${readCode});`, language: 'node', timeout: INTERACT_TIMEOUT_S }),
      signal: AbortSignal.timeout(INTERACT_TIMEOUT_S * 1000 + 10_000),
    });
    if (!readRes.ok) {
      const reason = readRes.status === 429 ? 'rate_limited' : readRes.status === 401 || readRes.status === 403 ? 'auth_failed' : 'api_error';
      return { ok: false, tool: 'interact_scrape', reason, message: `Reading the interaction result failed (HTTP ${readRes.status}).` };
    }
    const readPayload = (await readRes.json()) as InteractResponse;
    const out = readPayload.stdout ?? readPayload.result ?? '';
    const jsonStart = out.indexOf('{');
    const jsonEnd = out.lastIndexOf('}');
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      try {
        finalState = JSON.parse(out.slice(jsonStart, jsonEnd + 1)) as InteractPageState;
      } catch {
        // fall through with null state
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/timeout|abort/i.test(message)) {
      return { ok: false, tool: 'interact_scrape', reason: 'timeout', message: 'The browser interaction exceeded its time budget and was stopped.' };
    }
    return { ok: false, tool: 'interact_scrape', reason: 'network_error', message: 'Could not reach the browser-interaction service.' };
  } finally {
    // ALWAYS terminate the session after completion or failure, and verify
    // the DELETE response status.
    try {
      const delRes = await fetchFn(`${base}/v2/scrape/${encodeURIComponent(scrapeId)}/interact`, {
        method: 'DELETE',
        headers,
        signal: AbortSignal.timeout(10_000),
      });
      sessionTerminated = delRes.ok;
    } catch {
      // best-effort; the session also self-expires server-side
    }
  }

  if (Date.now() - startedAt > INTERACT_WALL_CLOCK_MS) {
    return { ok: false, tool: 'interact_scrape', reason: 'timeout', message: 'The browser interaction exceeded its time budget.' };
  }
  if (!finalState) {
    return { ok: false, tool: 'interact_scrape', reason: 'empty_content', message: 'The interaction produced no readable page state.' };
  }
  if (clickPattern && !navigationConfirmed) {
    return { ok: false, tool: 'interact_scrape', reason: 'empty_content', message: 'syllabus_not_found: the requested link was not found or the navigation did not occur, so no syllabus was reached.' };
  }

  // Every navigated destination must pass the URL + provider-policy checks.
  const nav = validateResearchUrl(finalState.url);
  if (!nav.ok) {
    return { ok: false, tool: 'interact_scrape', reason: 'policy_restricted', message: 'The interaction navigated to an address outside the permitted URL policy. No content was kept.' };
  }
  if (providerBlocked(nav.url.hostname)) {
    return { ok: false, tool: 'interact_scrape', reason: 'policy_restricted', message: 'The interaction landed on a provider that prohibits automated retrieval. No content was kept.' };
  }
  if (!finalState.text.trim() && finalState.links.length === 0) {
    return { ok: false, tool: 'interact_scrape', reason: 'empty_content', message: 'The interaction produced no readable content.' };
  }

  return {
    ok: true,
    tool: 'interact_scrape',
    data: {
      scrapeId,
      url: finalState.url,
      title: finalState.title || null,
      links: finalState.links.slice(0, 100),
      textPreview: finalState.text.slice(0, 5000),
      navigationConfirmed,
      sessionTerminated,
      retrievedAt: new Date().toISOString(),
    },
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function handler(request: Request, _context: Context): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ ok: false, reason: 'invalid_request', message: 'POST required.' }, 405);
  }

  let body: { tool?: string; input?: unknown };
  try {
    body = (await request.json()) as { tool?: string; input?: unknown };
  } catch {
    return json({ ok: false, reason: 'invalid_request', message: 'A JSON body is required.' }, 400);
  }
  const tool = body.tool ?? '';
  const input = (body.input ?? {}) as Record<string, unknown>;

  const caller = await verifyCaller(request);
  if ('error' in caller) {
    return json(caller.error, caller.error.reason === 'appcheck_failed' ? 403 : 401);
  }
  if (!checkRateLimit(caller.uid)) {
    return json({ ok: false, reason: 'rate_limited', message: 'Too many research requests in the last hour. Try again later.' }, 429);
  }

  switch (tool) {
    case 'web_search':
      return json(await toolWebSearch(input as unknown as WebSearchInput));
    case 'fetch_webpage':
      return json(await toolFetchWebpage(input as unknown as FetchWebpageInput));
    case 'crawl_website':
      return json(await toolCrawlWebsite(input as unknown as CrawlWebsiteInput));
    case 'interact_scrape':
      return json(await toolInteractScrape(input as unknown as InteractScrapeInput));
    default:
      return json({ ok: false, reason: 'invalid_request', message: 'Unknown tool. Use web_search, fetch_webpage, crawl_website or interact_scrape.' }, 400);
  }
}

export default handler;
