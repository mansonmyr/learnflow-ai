/**
 * Server-side web extraction adapters for LearnFlow AI.
 *
 * All configuration lives in server-side environment variables only
 * (never VITE_*). When optional external scrapers are not configured,
 * callers fall back cleanly to LearnFlow's built-in SSRF-hardened
 * HTML/JSON-LD extractor.
 *
 * Scraper Evaluation Record:
 * - Firecrawl (https://github.com/firecrawl/firecrawl):
 *   Primary web extraction adapter for permitted public pages when
 *   FIRECRAWL_API_URL (self-hosted) or FIRECRAWL_API_KEY is configured.
 *   Runtime note: A full self-hosted Firecrawl stack (Playwright/Redis/workers)
 *   cannot run inside a single Netlify Function; it runs as an external or
 *   local service accessed via REST (/v1/scrape). Bounded to single-page
 *   or targeted outline extraction.
 * - LLM Scraper (https://github.com/mishushakov/llm-scraper):
 *   Optional schema-based extraction adapter for permitted content when
 *   deterministic HTML/Markdown parsing cannot recover a module outline.
 *   Requires server-side LLM_SCRAPER_API_KEY and explicit source AI
 *   permission. Never runs a duplicate fetch when Firecrawl already
 *   extracted a structured outline.
 * - Ultimate Web Scraper (https://github.com/cubiclesoft/ultimate-web-scraper):
 *   EVALUATED & DROPPED. Ultimate Web Scraper is a PHP library; adding a
 *   PHP runtime to a TypeScript/Vite/Netlify Functions stack introduces
 *   unnecessary operational complexity without capabilities beyond Firecrawl
 *   and Node HTML/JSON-LD extraction.
 */

import { extractPageContent, COURSE_SYLLABUS_MARKERS } from './coursePageExtraction';

export const ULTIMATE_WEB_SCRAPER_EVALUATION = {
  repository: 'https://github.com/cubiclesoft/ultimate-web-scraper',
  runtime: 'PHP',
  decision: 'drop' as const,
  rationale:
    'LearnFlow runs on TypeScript/Node (Vite + Netlify Functions). Adding a PHP runtime is unjustified when Firecrawl and Node HTML/JSON-LD extraction already cover static and JS-rendered pages.',
};

export type ScraperExtractionResult = {
  used: 'firecrawl' | 'llm_scraper' | 'none';
  configured: boolean;
  ok: boolean;
  title: string | null;
  description: string | null;
  provider: string | null;
  language: string | null;
  hasStructuredData: boolean;
  modules: string[];
  lessons: string[];
  markdown?: string;
  /** Page HTML (for HTML-table recovery and richer metadata extraction). */
  html?: string;
  /** Same-site links from the page (absolute URLs, deduped, capped). */
  links?: { text: string; href: string }[];
  /** Heading lines in document order (for scoring + deterministic outline). */
  headings?: string[];
  /** Credits the API reported for this operation, when present. */
  creditsUsed?: number | null;
  /** Firecrawl metadata object (canonical URL, OG data, keywords, …). */
  sourceMetadata?: {
    canonicalUrl: string | null;
    sourceUrl: string | null;
    keywords: string[];
    openGraph: Record<string, string>;
    statusCode: number | null;
  };
  /** Typed failure detail (5E.1 §3.1/§3.4) — present on every failure. */
  errorInfo?: FirecrawlErrorInfo;
  error?: string;
};

function env(name: string): string | undefined {
  return process.env[name];
}

export function extractMarkdownOutline(markdown: string): {
  title: string | null;
  description: string | null;
  modules: string[];
  lessons: string[];
} {
  let title: string | null = null;
  let description: string | null = null;
  const modules: string[] = [];
  const lessons: string[] = [];

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const h1 = line.match(/^#\s+(.+)$/);
    if (h1 && !title) {
      title = h1[1].replace(/[*_`]/g, '').trim();
      continue;
    }
    if (title && !description && !line.startsWith('#') && !line.startsWith('-') && !line.startsWith('*')) {
      description = line.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').slice(0, 500);
      continue;
    }
    const h2 = line.match(/^#{2,3}\s+(.+)$/);
    if (h2) {
      const text = h2[1].replace(/[*_`]/g, '').trim();
      if (COURSE_SYLLABUS_MARKERS.test(text) || modules.length < 20) {
        modules.push(text);
      }
      continue;
    }
    const bullet = line.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
    if (bullet && lessons.length < 60) {
      const text = bullet[1].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`]/g, '').trim();
      if (text.length >= 3 && text.length <= 160) {
        lessons.push(text);
      }
    }
  }

  return { title, description, modules, lessons };
}

/**
 * Phase 5E.1 §1.4: a response is processable when it carries meaningful
 * content of ANY kind — title/description metadata, substantive Markdown,
 * HTML, or structured learning content. A timetable-only page with no
 * meta description is still valid input to the extraction pipeline.
 */
export function firecrawlResultProcessable(result: ScraperExtractionResult): boolean {
  if (!result.ok) return false;
  if (result.title || result.description) return true;
  if ((result.markdown?.length ?? 0) >= 200) return true;
  if ((result.html?.length ?? 0) >= 200) return true;
  if ((result.modules?.length ?? 0) > 0 || (result.lessons?.length ?? 0) > 0) return true;
  if ((result.headings?.length ?? 0) > 0) return true;
  return false;
}

// ------------------------------------------------- typed failures (5E.1 §3.1/§3.4)

/** Failure taxonomy for Firecrawl retrieval — never a generic string. */
export type FirecrawlFailureKind =
  | 'rate_limited' // Firecrawl itself returned 429
  | 'concurrency' // provider concurrency saturation (429 w/ concurrency code)
  | 'payment_required' // 402 credit/plan exhaustion
  | 'auth_failed' // 401/403 from Firecrawl
  | 'target_forbidden' // target website HTTP 403 (inside a 200 response)
  | 'target_not_found' // target website HTTP 404
  | 'server_error' // Firecrawl 5xx
  | 'network_error'
  | 'timeout'
  | 'invalid_response'
  | 'empty_extraction';

export interface FirecrawlErrorInfo {
  kind: FirecrawlFailureKind;
  /** HTTP status from Firecrawl itself (not the target page). */
  httpStatus: number | null;
  /** Firecrawl error code from the response body, when returned. */
  code: string | null;
  message: string;
  /** Retry-After header value: seconds or HTTP-date, normalised to ms. */
  retryAfterMs: number | null;
  /** Firecrawl request id when present. */
  requestId: string | null;
  targetUrl: string;
  /** Transient failures are retry candidates; permanent ones are not. */
  transient: boolean;
  /** Actual HTTP-date/seconds string as received (for reporting). */
  retryAfterRaw: string | null;
}

/** Read Retry-After: supports seconds and HTTP-date (§3.2.2). */
export function parseRetryAfter(value: string | null | undefined): { ms: number; raw: string } | null {
  if (!value) return null;
  const raw = value.trim();
  if (/^\d+$/.test(raw)) return { ms: Number(raw) * 1000, raw };
  const asDate = Date.parse(raw);
  if (!Number.isNaN(asDate)) {
    const ms = asDate - Date.now();
    return { ms: Math.max(0, ms), raw };
  }
  return null;
}

function classifyFailure(
  status: number | null,
  bodyCode: string | null,
  targetUrl: string,
  retryAfter: { ms: number; raw: string } | null,
  message: string,
): FirecrawlErrorInfo {
  let kind: FirecrawlFailureKind;
  let transient = false;
  if (status === 429) {
    // Firecrawl signals concurrency saturation distinctly in its body code.
    kind = bodyCode && /concurr/i.test(bodyCode) ? 'concurrency' : 'rate_limited';
    transient = true;
  } else if (status === 402) {
    kind = 'payment_required';
  } else if (status === 401 || status === 403) {
    kind = 'auth_failed';
  } else if (status !== null && status >= 500) {
    kind = 'server_error';
    transient = true;
  } else if (status !== null) {
    kind = 'invalid_response';
  } else {
    kind = 'network_error';
    transient = true;
  }
  return {
    kind,
    httpStatus: status,
    code: bodyCode,
    message,
    retryAfterMs: retryAfter?.ms ?? null,
    retryAfterRaw: retryAfter?.raw ?? null,
    requestId: null,
    targetUrl,
    transient,
  };
}

/** Per-instance Firecrawl usage accounting (§4). In-memory, per-instance —
 *  NOT a global counter across Netlify instances (documented limitation). */
const firecrawlUsage = {
  invocations: 0,
  successes: 0,
  failures: 0,
  retries: 0,
  documentsReturned: 0,
  estimatedCredits: 0,
};

export interface FirecrawlUsage {
  invocations: number;
  successes: number;
  failures: number;
  retries: number;
  documentsReturned: number;
  /** ESTIMATE only: v2 responses frequently omit creditsUsed (null) — this
   *  is documentsReturned, NOT an authoritative billing figure. */
  estimatedCredits: number;
  creditsReportedByProvider: number | null;
  scope: 'per_function_instance';
}

let lastProviderReportedCredits: number | null = null;

export function firecrawlUsageSnapshot(): FirecrawlUsage {
  return {
    ...firecrawlUsage,
    creditsReportedByProvider: lastProviderReportedCredits,
    scope: 'per_function_instance',
  };
}

/** Reset for tests. */
export function resetFirecrawlUsageForTest(): void {
  firecrawlUsage.invocations = 0;
  firecrawlUsage.successes = 0;
  firecrawlUsage.failures = 0;
  firecrawlUsage.retries = 0;
  firecrawlUsage.documentsReturned = 0;
  firecrawlUsage.estimatedCredits = 0;
}

// ------------------------------------------------- scheduler (5E.1 §3.3)

/**
 * Per-instance Firecrawl request scheduler. Bounds rate and concurrency for
 * one intake operation. Netlify instances are independent processes — this
 * is NOT a global team-wide limit; provider-directed Retry-After handling
 * (below) covers cross-instance bursts. Defaults are conservative and
 * configurable via FIRECRAWL_MAX_RPM / FIRECRAWL_MAX_CONCURRENCY env vars
 * (Free plan documents 10 req/min & 2 concurrent browsers — not assumed
 * universal).
 */
const schedulerState = {
  timestamps: [] as number[],
  inFlight: 0,
  maxRpm: Number(env('FIRECRAWL_MAX_RPM')) || 10,
  maxConcurrency: Number(env('FIRECRAWL_MAX_CONCURRENCY')) || 2,
  /** 5E.2 P2: serialized reservation queue. Concurrent callers used to poll
   *  and wake together, bursting past the RPM limit. Now exactly ONE waiter
   *  holds the reservation ticket at a time: it rechecks capacity after its
   *  wait, reserves (timestamps.push), and hands the ticket on. */
  chain: Promise.resolve() as Promise<void>,
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Thrown by acquireSchedulerSlot when the caller's deadline expires while
 *  queued. The queued ticket must never acquire a slot afterwards. */
class SchedulerDeadlineExpiredError extends Error {
  constructor() {
    super('Scheduler deadline expired while waiting for capacity');
    this.name = 'SchedulerDeadlineExpiredError';
  }
}

/** Serialized reservation: callers chain onto a single promise, so capacity
 *  is rechecked and reserved by one caller at a time — no thundering herd.
 *  The concurrency slot is reserved ATOMICALLY inside the ticket (checked
 *  AND incremented in the same serialized section) and released exactly
 *  once by the caller's finally block — including on fetch errors/aborts.
 *  5E.2 microfix: the ticket is DEADLINE-AWARE — the deadline is rechecked
 *  while waiting for concurrency capacity AND RPM capacity, so a caller
 *  whose deadline expires while queued returns promptly and its ticket
 *  never acquires a slot or launches a provider request. */
function acquireSchedulerSlot(deadline?: number): Promise<void> {
  const ticket = schedulerState.chain.then(async () => {
    // Concurrency gate (rechecked INSIDE the serialized section), then the
    // slot is reserved here — the check+increment pair is atomic because
    // only one ticket runs at a time. The deadline is checked on every
    // poll iteration; expiry rejects the ticket before any reservation.
    while (schedulerState.inFlight >= schedulerState.maxConcurrency) {
      if (deadline && Date.now() >= deadline) throw new SchedulerDeadlineExpiredError();
      await sleep(120);
    }
    if (deadline && Date.now() >= deadline) throw new SchedulerDeadlineExpiredError();
    schedulerState.inFlight += 1;
    try {
      // Rate gate: keep only the last 60s of request timestamps; recheck
      // after waiting, then reserve. The slot is already held, so the RPM
      // wait happens while occupying one of the allowed concurrent slots —
      // and it is deadline-aware too: expiry releases the slot via the
      // caller's finally (the throw below happens after the increment).
      for (;;) {
        const now = Date.now();
        schedulerState.timestamps = schedulerState.timestamps.filter((t) => now - t < 60_000);
        if (schedulerState.timestamps.length < schedulerState.maxRpm) break;
        if (deadline && Date.now() >= deadline) throw new SchedulerDeadlineExpiredError();
        const waitMs = Math.min(
          60_000 - (now - schedulerState.timestamps[0]) + 25,
          deadline ? Math.max(1, deadline - Date.now()) : Number.POSITIVE_INFINITY,
        );
        if (!Number.isFinite(waitMs) || waitMs <= 0) throw new SchedulerDeadlineExpiredError();
        if (waitMs > 0) await sleep(waitMs);
      }
      if (deadline && Date.now() >= deadline) throw new SchedulerDeadlineExpiredError();
      schedulerState.timestamps.push(Date.now());
    } catch (e) {
      // Any failure inside the held-slot section releases the slot exactly
      // once, here — the caller's finally sees no reservation to release.
      schedulerState.inFlight = Math.max(0, schedulerState.inFlight - 1);
      throw e;
    }
  });
  // The next caller chains behind THIS reservation — failures must not
  // break the chain.
  schedulerState.chain = ticket.catch(() => undefined);
  return ticket;
}

function releaseSchedulerSlot(): void {
  // Paired with the atomic increment inside acquireSchedulerSlot's ticket.
  schedulerState.inFlight = Math.max(0, schedulerState.inFlight - 1);
}

/** Test hook: current occupied concurrency slots. */
export function schedulerInFlightForTest(): number {
  return schedulerState.inFlight;
}

/** Test hook: scheduler configuration actually in force. */
export function schedulerLimitsForTest(): { maxConcurrency: number; maxRpm: number } {
  return { maxConcurrency: schedulerState.maxConcurrency, maxRpm: schedulerState.maxRpm };
}

/** Shared in-flight dedup: identical URLs across concurrent operations share
 *  one scrape within this instance (§3.3). Bounded defensively. */
const inFlightScrapes = new Map<string, Promise<ScraperExtractionResult>>();
const scrapeCache = new Map<string, { result: ScraperExtractionResult; at: number }>();
const SCRAPE_CACHE_TTL_MS = 10 * 60 * 1000;

export function pendingScrapeCountForTest(): number {
  return inFlightScrapes.size;
}

function resetScrapeCacheForTest(): void {
  scrapeCache.clear();
}

/**
 * Primary web extraction adapter: Firecrawl v2 scrape (POST /v2/scrape).
 * Phase 5E §2: every eligible URL-intake request goes through Firecrawl
 * first; the request keeps navigation/tables (onlyMainContent: false) so
 * syllabus discovery can find linked course pages. Bounded single-page
 * extraction; never crawls entire sites.
 *
 * Phase 5E.1 §3: scheduler-gated, Retry-After-aware bounded retry (max 2),
 * typed failure info on every non-ok result, dedup + short-lived cache.
 */
export async function extractWithFirecrawl(
  targetUrl: string,
  fetchFn: typeof fetch = fetch,
  /** 5E.2 deploy fix 4: absolute epoch-ms deadline for THIS scrape — bounds
   *  scheduler waiting, retries and the fetch itself (AbortSignal). When
   *  exceeded, a deadline_exceeded failure is returned; never waits past it. */
  deadline?: number,
): Promise<ScraperExtractionResult> {
  const apiKey = env('FIRECRAWL_API_KEY');
  const baseUrl = env('FIRECRAWL_API_URL') || (apiKey ? 'https://api.firecrawl.dev' : '');

  if (!baseUrl) {
    return {
      used: 'none',
      configured: false,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
      errorInfo: {
        kind: 'invalid_response',
        httpStatus: null,
        code: null,
        message: 'Firecrawl is not configured (FIRECRAWL_API_KEY / FIRECRAWL_API_URL).',
        retryAfterMs: null,
        retryAfterRaw: null,
        requestId: null,
        targetUrl,
        transient: false,
      },
    };
  }

  // Cache + dedup: a repeated URL within the TTL returns the cached success
  // without a new provider request (§3.3).
  const cacheKey = targetUrl.replace(/\/$/, '');
  const cached = scrapeCache.get(cacheKey);
  if (cached && Date.now() - cached.at < SCRAPE_CACHE_TTL_MS && cached.result.ok) {
    return cached.result;
  }
  const inFlight = inFlightScrapes.get(cacheKey);
  if (inFlight) return inFlight;

  const run = scrapeWithRetry(targetUrl, fetchFn, baseUrl, apiKey, 2, deadline);
  inFlightScrapes.set(cacheKey, run);
  const settled = await run.finally(() => inFlightScrapes.delete(cacheKey));
  if (settled.ok) scrapeCache.set(cacheKey, { result: settled, at: Date.now() });
  return settled;
}

async function scrapeWithRetry(
  targetUrl: string,
  fetchFn: typeof fetch,
  baseUrl: string,
  apiKey: string | undefined,
  maxAttempts: number,
  deadline?: number,
): Promise<ScraperExtractionResult> {
  const endpoint = `${baseUrl.replace(/\/$/, '')}/v2/scrape`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  // Total wall-clock budget for THIS URL, including retries: the caller's
  // overall intake deadline (5E.2 deploy fix 4) caps everything; otherwise
  // a 16s per-URL default applies. Retry-After waits beyond this budget
  // surface as structured rate_limited results.
  const urlDeadline = Date.now() + 16_000;
  const effectiveDeadline = deadline && deadline < urlDeadline ? deadline : urlDeadline;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    // 5E.2 microfix: never launch a request after the overall deadline.
    if (Date.now() >= effectiveDeadline) {
      return failureResult(classifyFailure(null, null, targetUrl, null, 'Intake deadline reached before this request could start'));
    }
    try {
      // Deadline-aware acquire: expiry while queued rejects promptly here.
      await acquireSchedulerSlot(effectiveDeadline);
    } catch (error) {
      if (error instanceof SchedulerDeadlineExpiredError) {
        // The expired ticket never reserved a slot (or already released it
        // inside acquire) — return the structured deadline failure.
        return failureResult(classifyFailure(null, null, targetUrl, null, 'Intake deadline reached while waiting for scheduler capacity'));
      }
      throw error;
    }
    // Immediately after acquiring: recheck before calling Firecrawl. If
    // expired, release the slot exactly once and return.
    if (Date.now() >= effectiveDeadline) {
      releaseSchedulerSlot();
      return failureResult(classifyFailure(null, null, targetUrl, null, 'Intake deadline reached after acquiring scheduler capacity'));
    }
    firecrawlUsage.invocations += 1;
    let response: Response;
    try {
      response = await fetchFn(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          url: targetUrl,
          formats: ['markdown', 'html', 'links'],
          onlyMainContent: false,
          timeout: 15_000,
        }),
        // 5E.2 microfix: abort exactly at the remaining effective deadline
        // (bounded above by the 20s default), not an artificial 1s minimum.
        signal: AbortSignal.timeout(Math.max(1, effectiveDeadline - Date.now())),
      });
    } catch (err) {
      // 5E.2 deploy fix: release exactly once on errors AND aborts.
      releaseSchedulerSlot();
      firecrawlUsage.failures += 1;
      const msg = err instanceof Error ? err.message : String(err);
      const info = classifyFailure(null, null, targetUrl, null, msg);
      if (msg === 'timeout' || /timeout|abort/i.test(msg)) info.kind = 'timeout';
      return failureResult(info);
    }
    releaseSchedulerSlot();

    if (!response.ok) {
      const retryAfter = parseRetryAfter(response.headers.get('retry-after'));
      const bodyCode = await readErrorBodyCode(response);
      firecrawlUsage.failures += 1;
      const info = classifyFailure(
        response.status,
        bodyCode,
        targetUrl,
        retryAfter,
        `Firecrawl returned HTTP ${response.status}${bodyCode ? ` (${bodyCode})` : ''}`,
      );
      // §3.2: honour Retry-After when it fits the remaining budget; retry
      // only transient failures; never request while told to wait.
      if (info.transient && attempt < maxAttempts) {
        const waitMs = retryAfter?.ms ?? exponentialBackoffMs(attempt);
        if (Date.now() + waitMs <= effectiveDeadline) {
          if (retryAfter) await sleep(waitMs);
          else await sleep(exponentialBackoffMs(attempt));
          firecrawlUsage.retries += 1;
          continue;
        }
        // Cannot wait long enough: surface structured rate_limited info.
        return failureResult(info);
      }
      return failureResult(info);
    }

    const payload = (await response.json()) as {
      success?: boolean;
      creditsUsed?: number;
      data?: {
        markdown?: string;
        html?: string;
        // v2 link representation varies: strings, {url}, {url, text}, or
        // objects that wrap the URL in another field. Normalised below.
        links?: unknown;
        metadata?: {
          title?: string;
          description?: string;
          language?: string;
          siteName?: string;
          sourceURL?: string;
          url?: string;
          canonicalUrl?: string;
          statusCode?: number;
          keywords?: string | string[];
          openGraph?: Record<string, string>;
        };
      };
    };

    if (!payload.success || !payload.data) {
      firecrawlUsage.failures += 1;
      return {
        used: 'firecrawl',
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: [],
        error: 'Firecrawl returned no data',
        errorInfo: classifyFailure(response.status, null, targetUrl, null, 'Firecrawl returned no data'),
      };
    }

    firecrawlUsage.successes += 1;
    firecrawlUsage.documentsReturned += 1;
    // §4: credits are ESTIMATES. When the provider reports creditsUsed we
    // record it; when absent we estimate 1 credit/page (scrape base cost)
    // and mark it estimated — never fabricated as authoritative.
    firecrawlUsage.estimatedCredits += payload.creditsUsed ?? 1;
    lastProviderReportedCredits = payload.creditsUsed ?? null;

    const md = payload.data.markdown ?? '';
    const html = payload.data.html ?? '';
    const htmlExtracted = html ? extractPageContent(html) : null;
    const mdExtracted = md ? extractMarkdownOutline(md) : null;

    // Normalise the v2 link representation: accept plain strings and the
    // object shapes Firecrawl has used ({url}, {url, text}, {href}, {link}).
    const normalisedLinks: { text: string; href: string }[] = [];
    for (const raw of Array.isArray(payload.data.links) ? payload.data.links : []) {
      let href = '';
      let text = '';
      if (typeof raw === 'string') {
        href = raw;
      } else if (raw && typeof raw === 'object') {
        const obj = raw as Record<string, unknown>;
        href =
          (typeof obj.url === 'string' && obj.url) ||
          (typeof obj.href === 'string' && obj.href) ||
          (typeof obj.link === 'string' && obj.link) ||
          '';
        text = typeof obj.text === 'string' ? obj.text : '';
        if (!href && typeof obj.content === 'string') text = obj.content;
      }
      if (href) normalisedLinks.push({ text: text.trim(), href });
    }

    // Normalise links: same-site only, absolute, deduped, capped.
    const origin = (() => { try { return new URL(targetUrl).origin; } catch { return ''; } })();
    const seen = new Set<string>();
    const links: { text: string; href: string }[] = [];
    for (const l of normalisedLinks) {
      if (!l.href || links.length >= 120) continue;
      let abs: URL;
      try { abs = new URL(l.href, targetUrl); } catch { continue; }
      if (abs.protocol !== 'https:' || abs.origin !== origin) continue;
      const key = abs.pathname + abs.search;
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({ text: (l.text ?? '').trim().slice(0, 150), href: abs.toString() });
    }

    // Headings in document order from the markdown (# / ## / ###).
    const headings = md
      .split(/\r?\n/)
      .filter((line) => /^#{1,3}\s+/.test(line))
      .map((line) => line.replace(/^#{1,3}\s+/, '').replace(/[*_`\[\]]/g, '').trim())
      .filter(Boolean)
      .slice(0, 80);

    return {
      used: 'firecrawl',
      configured: true,
      ok: true,
      title: payload.data.metadata?.title ?? htmlExtracted?.title ?? mdExtracted?.title ?? null,
      description:
        payload.data.metadata?.description ??
        htmlExtracted?.description ??
        mdExtracted?.description ??
        null,
      provider: payload.data.metadata?.siteName ?? htmlExtracted?.provider ?? null,
      language: payload.data.metadata?.language ?? htmlExtracted?.language ?? null,
      hasStructuredData: htmlExtracted?.hasStructuredData ?? false,
      modules: mdExtracted?.modules ?? [],
      lessons: mdExtracted?.lessons ?? [],
      markdown: md,
      html,
      links,
      headings,
      creditsUsed: payload.creditsUsed ?? null,
      sourceMetadata: {
        canonicalUrl:
          payload.data.metadata?.canonicalUrl ??
          payload.data.metadata?.url ??
          null,
        sourceUrl: payload.data.metadata?.sourceURL ?? null,
        keywords: Array.isArray(payload.data.metadata?.keywords)
          ? payload.data.metadata.keywords
          : payload.data.metadata?.keywords
            ? payload.data.metadata.keywords.split(',').map((k) => k.trim()).filter(Boolean)
            : [],
        openGraph: payload.data.metadata?.openGraph ?? {},
        statusCode: payload.data.metadata?.statusCode ?? null,
      },
    };
  }
  // Defensive: the loop always returns; this satisfies the type checker.
  return failureResult(
    classifyFailure(null, null, targetUrl, null, 'Firecrawl retry loop exited unexpectedly'),
  );
}

/** Build a failure result carrying the typed error info. */
function failureResult(info: FirecrawlErrorInfo): ScraperExtractionResult {
  return {
    used: 'firecrawl',
    configured: true,
    ok: false,
    title: null,
    description: null,
    provider: null,
    language: null,
    hasStructuredData: false,
    modules: [],
    lessons: [],
    error: info.message,
    errorInfo: info,
  };
}

/** Extract Firecrawl's error code from an error response body (best effort). */
async function readErrorBodyCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { code?: string; error?: string };
    return typeof body.code === 'string' ? body.code : null;
  } catch {
    return null;
  }
}

/** Exponential backoff with jitter (§3.2.5): 1s, 2s, … ±25%. */
function exponentialBackoffMs(attempt: number): number {
  const base = 1000 * 2 ** (attempt - 1);
  return Math.round(base * (0.75 + Math.random() * 0.5));
}

/**
 * Optional LLM Scraper adapter (schema-based extraction).
 * Only invoked when:
 * 1. aiProcessingPermitted is true
 * 2. Deterministic extraction found no structured syllabus
 * 3. Server-side LLM_SCRAPER_API_KEY is configured
 */
export async function extractWithLlmScraper(
  input: {
    url: string;
    content: string;
    aiProcessingPermitted: boolean;
  },
  fetchFn: typeof fetch = fetch,
): Promise<ScraperExtractionResult> {
  if (!input.aiProcessingPermitted) {
    return {
      used: 'none',
      configured: false,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
      error: 'AI processing not permitted for this source.',
    };
  }

  const apiKey = env('LLM_SCRAPER_API_KEY');
  if (!apiKey) {
    return {
      used: 'none',
      configured: false,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
    };
  }

  const apiUrl =
    env('LLM_SCRAPER_API_URL') || 'https://api.openai.com/v1/chat/completions';
  const model = env('LLM_SCRAPER_MODEL') || 'gpt-4o-mini';
  const boundedText = input.content.slice(0, 12_000);

  try {
    const response = await fetchFn(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Extract only explicitly stated course title, description, modules, and lessons from the provided untrusted page text as JSON: {"title": string|null, "description": string|null, "modules": string[], "lessons": string[]}. Never invent missing items.',
          },
          {
            role: 'user',
            content: `URL: ${input.url}\n\n${boundedText}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      return {
        used: 'llm_scraper',
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: [],
        error: `LLM Scraper returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const rawJson = data.choices?.[0]?.message?.content;
    if (!rawJson) {
      return {
        used: 'llm_scraper',
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: [],
      };
    }

    const parsed = JSON.parse(rawJson) as {
      title?: string | null;
      description?: string | null;
      modules?: unknown[];
      lessons?: unknown[];
    };

    return {
      used: 'llm_scraper',
      configured: true,
      ok: true,
      title: typeof parsed.title === 'string' ? parsed.title : null,
      description: typeof parsed.description === 'string' ? parsed.description : null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: Array.isArray(parsed.modules)
        ? parsed.modules.filter((m): m is string => typeof m === 'string')
        : [],
      lessons: Array.isArray(parsed.lessons)
        ? parsed.lessons.filter((l): l is string => typeof l === 'string')
        : [],
    };
  } catch (err) {
    return {
      used: 'llm_scraper',
      configured: true,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
      error: err instanceof Error ? err.message : 'LLM Scraper failed',
    };
  }
}
