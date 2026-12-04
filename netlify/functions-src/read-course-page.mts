/**
 * MINUORA — server-side Course Web Reader (Netlify Function).
 *
 * POST /.netlify/functions/read-course-page
 * Body: { url: string }
 * Headers: Authorization: Bearer <Firebase ID token>,
 *          X-Firebase-AppCheck: <App Check token>
 *
 * Responsibilities:
 * 1. Verify the caller (Firebase ID token) and App Check attestation.
 * 2. Classify the URL against the provider policy registry.
 * 3. Retrieve the publicly accessible page server-side (GET only, no
 *    cookies, no impersonation, ≤3 redirects, ≤12s, ≤2 MB, HTML/JSON only).
 * 4. Extract course metadata (shared extraction module — identical logic
 *    to the browser reader).
 * 5. Cache successful results briefly (in-memory, per-instance).
 *
 * Retrieval outcomes are reported exactly as observed; a blocked or
 * unavailable page is never reclassified as a policy prohibition.
 *
 * Required environment variables (Netlify UI — never committed):
 * - FIREBASE_SERVICE_ACCOUNT_PROJECT_ID
 * - FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL
 * - FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY
 *   (values from the Firebase service-account JSON; used only to verify
 *   App Check tokens. If unset, the function runs in "auth-only" mode:
 *   ID tokens are verified, App Check is enforced as unavailable→rejected.)
 */

import {
  initializeApp,
  cert,
  getApps,
} from 'firebase-admin/app';
import { getAppCheck } from 'firebase-admin/app-check';
import { getAuth } from 'firebase-admin/auth';
import type { LookupAddress } from 'node:dns';
import type { Config, Context } from '@netlify/functions';
import {
  COURSE_SYLLABUS_MARKERS,
  extractPageContent,
  type ExtractedPageContent,
} from './coursePageExtraction';
import {
  adapterFor,
  type UnifiedCourseMetadata,
} from './providerConnectors';
import {
  extractWithFirecrawl,
  extractWithLlmScraper,
} from './scraperAdapters';
import type { CourseMetadataResult, ProvenancedField } from './courseMetadata';
import { mergeCourseMetadata } from './courseMetadata';
import type { NormalisedTable, ExtractedStructure } from './syllabusDiscovery';
import {
  firecrawlResultProcessable,
  firecrawlUsageSnapshot,
  type ScraperExtractionResult,
  type FirecrawlUsage,
} from './scraperAdapters';
import {
  scoreSyllabusLinks,
  extractStructureFromMarkdown,
  extractHtmlTables,
  mergeStructures,
  novelFraction,
} from './syllabusDiscovery';
import { extractCourseMetadata } from './courseMetadata';

// ---------------------------------------------------------------- constants

const MAX_RESPONSE_BYTES = 2_000_000;
const TOTAL_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 3;
const FETCH_USER_AGENT =
  'MINUORACourseReader/1.0 (course page reader; +https://minuora.netlify.app)';

export const READER_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const RATE_LIMIT_PER_USER = 10; // requests per window
export const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

// ---------------------------------------------------------------- policies

/**
 * Provider policy registry — three distinct concepts:
 *  1. Provider policy (may MINUORA fetch this host at all?)
 *  2. Network retrieval result (what actually happened)
 *  3. Browser CORS behaviour (irrelevant server-side — not a status here)
 *
 * `prohibited`: documented provider policy forbids automated retrieval.
 * `allowed`: public-page retrieval is attempted, subject to the page's own
 * access controls and robots signals. Unknown providers default to `allowed`
 * with conservative per-request behaviour — being unknown is not evidence of
 * prohibition.
 */
export type ProviderPolicy = 'prohibited' | 'allowed';

// Udemy remains restricted by documented policy; Coursera routes through the
// adapter registry (Catalog API connector).
// The hard PROHIBITED_PROVIDERS list is intentionally empty: automated
// retrieval gating is handled by the adapter capability registry
// (publicPageReader = manual_import_only / page_reader_requires_review),
// which keeps FutureLearn, edX and Udemy available for link saving and
// manual workflows while blocking automated scraping pending authorisation.
const PROHIBITED_PROVIDERS: string[] = [];

export function providerPolicyFor(hostname: string): ProviderPolicy {
  const host = hostname.toLowerCase();
  return PROHIBITED_PROVIDERS.some((d) => host === d || host.endsWith(`.${d}`))
    ? 'prohibited'
    : 'allowed';
}

// ---------------------------------------------------------------- statuses

export type ReaderOutcome =
  | 'success'
  | 'policy_restricted'
  | 'robots_disallowed'
  | 'authentication_required'
  | 'http_forbidden'
  | 'rate_limited'
  | 'not_found'
  | 'timeout'
  | 'network_error'
  | 'invalid_content_type'
  | 'response_too_large'
  | 'redirect_rejected'
  | 'no_course_metadata'
  | 'no_syllabus'
  | 'partial_extraction'
  | 'invalid_request'
  | 'unauthorized'
  | 'appcheck_failed';

export type ReaderResponse = {
  ok: boolean;
  outcome: ReaderOutcome;
  message: string;
  httpStatus?: number;
  url?: string;
  /** Structured course metadata (per-field provenance preserved). */
  content?: {
    title: { value: string | null; provenance: string };
    description: { value: string | null; provenance: string };
    instructors: { value: string[]; provenance: string };
    institution: { value: string | null; provenance: string };
    language: { value: string | null; provenance: string };
    durationMinutes: { value: number | null; provenance: string };
    learningObjectives: { value: string[]; provenance: string };
    modules: { value: string[]; provenance: string };
    lessons: { value: string[]; provenance: string };
    provider: string | null;
    hasStructuredData: boolean;
    syllabusFound: boolean;
    url: string;
    retrievalMethod: string;
    retrievalMechanism: string;
    retrievedAt: string | null;
    aiProcessingPermitted: boolean;
    dataUsePermission: string;
    permissions: {
      officialApiAuthorisation: string;
      metadataStorage: string;
      aiProcessing: string;
      distribution: string;
    };
    /** Structured syllabus payload for the client draft mapper. */
    draftOutline?: {
      modules: { title: string; lessons: { title: string; durationMinutes: number | null }[] }[];
      sources: string[];
      pagesRetrieved: number;
      creditsUsed: number | null;
      /** Per-page provenance: structural vs metadata-only, novelty. (5E.1 §1) */
      pageSources?: { url: string; structural: boolean; novelFraction: number }[];
      /** Firecrawl request accounting (5E.1 §4): invocations, retries,
       *  returned documents, estimated credits — estimates are labelled. */
      usage?: FirecrawlUsage;
    };
    /** Phase 5E §4: comprehensive metadata (per-field provenance). */
    courseMetadata?: CourseMetadataResult;
    /** Phase 5E §4.2: recognised fields with no form input, preserved. */
    additionalMetadata?: CourseMetadataResult['additionalMetadata'];
  };
};

// ---------------------------------------------------------------- SSRF

const PRIVATE_HOSTNAMES = [
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
  'metadata.google.internal',
  'instance-data',
];

export function isPrivateAddress(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, '');

  if (PRIVATE_HOSTNAMES.includes(host)) return true;

  // IPv4 (including IPv4-mapped/compatible IPv6 forms — both the dotted
  // ::ffff:10.0.0.5 form and URL-normalised hex ::ffff:a00:5)
  const mapped =
    host.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i) ??
    host.match(/^::(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i) ??
    host.match(/^::ffff:([0-9a-f]{1,4})(?::([0-9a-f]{1,4}))?$/i);
  let effective = mapped ? mapped[1] : host;
  // Hex form ::ffff:a00:5 -> convert the last two groups to dotted decimal.
  if (mapped && mapped[2] !== undefined && !effective.includes('.')) {
    const hi = parseInt(mapped[1], 16);
    const lo = parseInt(mapped[2], 16);
    effective = `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  const ipv4 = effective.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const parts = ipv4.slice(1).map(Number);
    if (parts.some((p) => p > 255)) return true;
    const [a, b] = parts;
    return (
      a === 0 || // "this network"
      a === 10 || // private
      a === 127 || // loopback
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      (a === 169 && b === 254) || // link-local
      (a === 172 && b >= 16 && b <= 31) || // private
      (a === 192 && b === 168) || // private
      (a === 192 && b === 0 && parts[2] === 2) || // benchmarking
      (a === 198 && (b === 18 || b === 19)) || // benchmarking
      (a === 198 && b === 51 && parts[2] === 100) || // documentation
      (a === 203 && b === 0 && parts[2] === 113) || // documentation
      a >= 224 // multicast + reserved
    );
  }

  // IPv6: loopback, unspecified, ULA fc00::/7, link-local fe80::/10,
  // multicast ff00::/8, documentation 2001:db8::/32
  if (host.includes(':')) {
    return (
      host === '::' ||
      host === '::1' ||
      /^f[cd]/i.test(host) ||
      /^fe[89ab]/i.test(host) ||
      /^ff/i.test(host) ||
      /^2001:db8:/i.test(host)
    );
  }
  return false;
}

/** Destination restrictions enforced before any connection. */
export function validateDestination(
  raw: string,
): { ok: true; url: URL } | { ok: false; message: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, message: 'Please provide a valid URL.' };
  }
  // HTTPS only; port restricted to 443 (default).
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

/**
 * Resolve DNS and validate EVERY returned address. Returns the selected
 * public address for the pinned connection, or null when all addresses are
 * unsafe or resolution fails.
 */
async function resolveValidatedAddress(hostname: string): Promise<string | null> {
  const dns = await import('node:dns/promises');
  try {
    const addresses = await dns.lookup(hostname, { all: true, verbatim: true });
    const usable = addresses.find((a) => !isPrivateAddress(a.address));
    return usable?.address ?? null;
  } catch {
    return null;
  }
}

interface SafeGetResult {
  status: number;
  location?: string;
  html?: string;
  contentType?: string;
  finalUrl?: string;
}

/**
 * Single SSRF-safe HTTPS GET transport used for EVERY external request
 * (course pages and robots.txt alike).
 *
 * DNS pinning: the hostname is resolved once, every address is validated,
 * and the request connects to the validated IP via the `lookup` option —
 * so no second DNS lookup can swap the address between validation and
 * connection. The original hostname is preserved for TLS SNI and the
 * HTTP Host header (Node does this automatically when connecting by IP
 * with a `host` header override via the url option's hostname).
 */
function safeGet(
  target: URL,
  pinnedIp: string,
  options: { maxBytes: number; timeoutMs: number },
): Promise<SafeGetResult> {
  return new Promise((resolvePromise, rejectPromise) => {
    const https = require('node:https') as typeof import('node:https');
    const timer = setTimeout(() => {
      req.destroy(new Error('timeout'));
    }, options.timeoutMs);

    let received = 0;
    const chunks: Buffer[] = [];

    // `lookup` pins DNS: Node calls OUR function instead of resolving again.
    const req = https.request(
      {
        ...( {
        method: 'GET',
        host: target.hostname,
        // Connect to the validated IP while keeping SNI/Host correct:
        servername: target.hostname,
        ...(target.port ? { port: Number(target.port) } : {}),
        path: `${target.pathname}${target.search}`,
        headers: { Host: target.host, 'User-Agent': FETCH_USER_AGENT, Accept: 'text/html, application/xhtml+xml, text/plain' },
        } as unknown as import('node:https').RequestOptions),
        lookup: (
          _hostname: string,
          _options: unknown,
          callback: (err: NodeJS.ErrnoException | null, address?: string | LookupAddress[], family?: number) => void,
        ) => {
          // Return ONLY the validated address — a rebinding change is ignored.
          // Node >=20 enables autoSelectFamily by default, which calls lookup
          // with all:true and requires the array form; the single-address form
          // leaves address undefined (ERR_INVALID_IP_ADDRESS).
          const family = pinnedIp.includes(':') ? 6 : 4;
          const allOptions = _options as { all?: boolean } | undefined;
          if (allOptions?.all) {
            callback(null, [{ address: pinnedIp, family }]);
          } else {
            callback(null, pinnedIp, family);
          }
        },
      } as unknown as import('node:https').RequestOptions & { lookup: unknown },
      (res) => {
        const status = res.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status)) {
          const location = res.headers.location;
          res.resume();
          clearTimeout(timer);
          resolvePromise({ status, location });
          return;
        }
        res.on('data', (chunk: Buffer) => {
          received += chunk.length;
          if (received > options.maxBytes) {
            req.destroy();
            clearTimeout(timer);
            rejectPromise(Object.assign(new Error('response_too_large'), { code: 'LF_TOO_LARGE' }));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          clearTimeout(timer);
          resolvePromise({
            status,
            html: Buffer.concat(chunks).toString('utf8'),
            contentType: String(res.headers['content-type'] ?? ''),
            finalUrl: target.toString(),
          });
        });
        res.on('error', (err) => {
          clearTimeout(timer);
          rejectPromise(err);
        });
      },
    );
    req.on('error', (err) => {
      clearTimeout(timer);
      rejectPromise(err);
    });
    req.end();
  });
}

/** Perform a safe GET with redirects, each hop DNS-pinned and revalidated. */
async function safeGetWithRedirects(
  startUrl: URL,
): Promise<
  | { ok: true; html: string; contentType: string; finalUrl: string }
  | { ok: false; outcome: ReaderOutcome; message: string; httpStatus?: number }
> {
  let current = startUrl;
  let redirects = 0;
  const started = Date.now();

  for (;;) {
    if (Date.now() - started > TOTAL_TIMEOUT_MS) {
      return { ok: false, outcome: 'timeout', message: 'The site took too long to respond.' };
    }

    // Re-validate each destination (first hop included).
    const validated = validateDestination(current.toString());
    if (!validated.ok) {
      return {
        ok: false,
        outcome: redirects > 0 ? 'redirect_rejected' : 'network_error',
        message: validated.message,
      };
    }

    // DNS pinning for this hop.
    const pinnedIp = await resolveValidatedAddress(validated.url.hostname);
    if (!pinnedIp) {
      return {
        ok: false,
        outcome: 'network_error',
        message: 'The site address could not be resolved to a public server.',
      };
    }

    let result: SafeGetResult;
    try {
      result = await safeGet(validated.url, pinnedIp, {
        maxBytes: MAX_RESPONSE_BYTES,
        timeoutMs: 8_000,
      });
    } catch (error) {
      const err = error as Error & { code?: string };
      if (err.code === 'LF_TOO_LARGE') {
        return { ok: false, outcome: 'response_too_large', message: 'That page is too large to read here.' };
      }
      if (err.message === 'timeout') {
        return { ok: false, outcome: 'timeout', message: 'The site took too long to respond.' };
      }
      return {
        ok: false,
        outcome: 'network_error',
        message: 'MINUORA could not reach the course website. Your course link remains saved.',
      };
    }

    if ([301, 302, 303, 307, 308].includes(result.status)) {
      if (!result.location) {
        return { ok: false, outcome: 'network_error', message: 'The site returned an invalid redirect.' };
      }
      redirects += 1;
      if (redirects > MAX_REDIRECTS) {
        return { ok: false, outcome: 'redirect_rejected', message: 'Too many redirects (more than 3).' };
      }
      current = new URL(result.location, current);
      continue;
    }

    if (result.status === 401 || result.status === 403) {
      return {
        ok: false,
        outcome: result.status === 401 ? 'authentication_required' : 'http_forbidden',
        httpStatus: result.status,
        message:
          result.status === 401
            ? 'This page requires sign-in on the provider site.'
            : 'The site refused this request (HTTP 403).',
      };
    }
    if (result.status === 429) {
      return { ok: false, outcome: 'rate_limited', httpStatus: 429, message: 'The site is rate-limiting requests. Try again later.' };
    }
    if (result.status === 404) {
      return { ok: false, outcome: 'not_found', httpStatus: 404, message: 'That page does not exist (HTTP 404).' };
    }
    if (result.status >= 500) {
      return { ok: false, outcome: 'network_error', httpStatus: result.status, message: 'The site returned a server error.' };
    }
    if (result.status < 200 || result.status >= 300) {
      return { ok: false, outcome: 'network_error', httpStatus: result.status, message: `The site returned HTTP ${result.status}.` };
    }

    const contentType = result.contentType ?? '';
    if (
      !contentType.includes('text/html') &&
      !contentType.includes('application/xhtml') &&
      !contentType.includes('text/plain') &&
      !contentType.includes('application/json')
    ) {
      return { ok: false, outcome: 'invalid_content_type', httpStatus: result.status, message: 'That address did not return a web page.' };
    }

    return { ok: true, html: result.html ?? '', contentType, finalUrl: current.toString() };
  }
}

// ---------------------------------------------------------------- auth

let adminReady = false;
function ensureAdmin(): boolean {
  if (adminReady) return true;
  const projectId = process.env.FIREBASE_SERVICE_ACCOUNT_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!projectId || !clientEmail || !privateKey) return false;
  if (getApps().length === 0) {
    initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  }
  adminReady = true;
  return true;
}

async function verifyCaller(request: Request): Promise<{ uid: string } | { error: ReaderResponse }> {
  const authHeader = request.headers.get('authorization') ?? '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!idToken) {
    return { error: unauthorized('Missing authentication token.') };
  }
  if (!ensureAdmin()) {
    return {
      error: serverError(
        'Server authentication is not configured. The site owner must set the Firebase service-account environment variables.',
      ),
    };
  }
  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    const appCheckToken = request.headers.get('x-firebase-appcheck') ?? '';
    if (!appCheckToken) {
      return {
        error: { ok: false, outcome: 'appcheck_failed', message: 'App Check attestation missing.' },
      };
    }
    try {
      await getAppCheck().verifyToken(appCheckToken);
    } catch {
      return {
        error: { ok: false, outcome: 'appcheck_failed', message: 'App Check verification failed for this request.' },
      };
    }
    return { uid: decoded.uid };
  } catch {
    return { error: unauthorized('Invalid or expired authentication token.') };
  }
}

function unauthorized(message: string): ReaderResponse {
  return { ok: false, outcome: 'unauthorized', message };
}

function serverError(message: string): ReaderResponse {
  return { ok: false, outcome: 'network_error', message };
}

/** Minimal robots.txt check via the SSRF-safe transport (disallow-all respected). */
const robotsCache = new Map<string, { disallowAll: boolean; fetchedAt: number }>();

async function isRobotsDisallowed(url: URL): Promise<boolean> {
  const origin = url.origin;
  const cached = robotsCache.get(origin);
  const now = Date.now();
  if (cached && now - cached.fetchedAt < 10 * 60 * 1000) return cached.disallowAll;

  let disallowAll = false;
  try {
    const validated = validateDestination(`${origin}/robots.txt`);
    if (!validated.ok) return false;
    const pinnedIp = await resolveValidatedAddress(validated.url.hostname);
    if (!pinnedIp) return false;

    const result = await safeGet(validated.url, pinnedIp, { maxBytes: 50_000, timeoutMs: 5_000 });
    if ('html' in result && result.status === 200 && result.html) {
      disallowAll = result.html
        .split(/(?=User-agent:)/i)
        .some(
          (group) =>
            /User-agent:\s*\*/i.test(group.split('\n')[0]) &&
            /Disallow:\s*\/\s*$/im.test(group),
        );
    }
  } catch {
    // Unreachable robots.txt: the page fetch itself will report the outcome.
    disallowAll = false;
  }
  robotsCache.set(origin, { disallowAll, fetchedAt: now });
  return disallowAll;
}

// ---------------------------------------------------------------- cache

interface CacheEntry {
  response: ReaderResponse;
  expiresAt: number;
}
const responseCache = new Map<string, CacheEntry>();
const rateWindow = new Map<string, { count: number; windowStart: number }>();

function cacheKey(url: string): string {
  try {
    const u = new URL(url);
    u.search = '';
    u.hash = '';
    return `${u.origin}${u.pathname.replace(/\/$/, '')}`;
  } catch {
    return url;
  }
}

function getCached(key: string): ReaderResponse | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.response;
}

function setCached(key: string, response: ReaderResponse) {
  responseCache.set(key, { response, expiresAt: Date.now() + READER_CACHE_TTL_MS });
  if (responseCache.size > 200) {
    const oldest = [...responseCache.entries()].sort((a, b) => a[1].expiresAt - b[1].expiresAt)[0];
    if (oldest) responseCache.delete(oldest[0]);
  }
}

/**
 * BEST-EFFORT per-user rate limit, local to this function instance.
 * NOT a guaranteed global quota: Netlify instances are independent, so
 * concurrent instances each keep their own window. Documented limitation —
 * production enforcement would need a shared store (e.g. Firestore
 * counters), which is deliberately not introduced here.
 */
function checkRateLimit(uid: string): boolean {
  const now = Date.now();
  const entry = rateWindow.get(uid);
  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    rateWindow.set(uid, { count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= RATE_LIMIT_PER_USER) return false;
  entry.count += 1;
  return true;
}


// ---------------------------------------------------------------- helpers

/** Convert an explicit total-study duration phrase ("3 hours", "45 minutes")
 *  to minutes. Week/day spans are course duration, not study time — they
 *  never become durationMinutes (never invent a duration, §4.C). */
function parseTotalDurationMinutes(phrase: string): number | null {
  const m = phrase.match(/(\d{1,3}(?:\.\d)?)\s*(hours?|hrs|minutes?|mins)\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return m[2].toLowerCase().startsWith('h') ? Math.round(n * 60) : Math.round(n);
}



/** Convert UnifiedCourseMetadata into a ReaderResponse, preserving structure. */
function unifiedToResponse(meta: UnifiedCourseMetadata): ReaderResponse {
  const syllabusFound =
    meta.modules.value.length + meta.lessons.value.length + meta.learningObjectives.value.length > 0;

  const message = syllabusFound
    ? 'Course page retrieved. Course information is ready for review.'
    : 'Course information was retrieved, but no syllabus outline was found. Add an authorised syllabus document or course outline to continue.';

  return {
    ok: true,
    outcome: syllabusFound ? 'success' : 'no_syllabus',
    message,
    url: meta.sourceUrl,
    content: {
      title: meta.title,
      description: meta.description,
      instructors: meta.instructors,
      institution: meta.institution,
      language: meta.language,
      durationMinutes: meta.durationMinutes,
      learningObjectives: meta.learningObjectives,
      modules: meta.modules,
      lessons: meta.lessons,
      provider: meta.sourceProvider,
      hasStructuredData: meta.retrievalMethod === 'official_api',
      syllabusFound,
      url: meta.sourceUrl,
      retrievalMethod: meta.retrievalMethod,
      retrievalMechanism: meta.retrievalMechanism,
      retrievedAt: meta.retrievedAt,
      aiProcessingPermitted: meta.aiProcessingPermitted,
      dataUsePermission: meta.dataUsePermission,
      permissions: meta.permissions,
    },
  };
}

// ---------------------------------------------------------------- handler

const json = (body: ReaderResponse, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/**
 * Credential preflight (GET): reports whether the Firebase service-account
 * environment variables are present and parseable WITHOUT printing any
 * credential value. Used by deployment verification.
 */
export async function credentialPreflight(): Promise<Response> {
  const projectId = process.env.FIREBASE_SERVICE_ACCOUNT_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const checks = {
    projectIdPresent: Boolean(projectId),
    clientEmailPresent: Boolean(clientEmail),
    privateKeyPresent: Boolean(privateKey),
    privateKeyFormatValid: Boolean(
      privateKey?.includes('BEGIN PRIVATE KEY') && privateKey?.includes('END PRIVATE KEY'),
    ),
    // firebase-admin v12 works with the Firebase Admin SDK's minimum IAM
    // roles: Firebase Admin (or Service Account User + Token Requestor on
    // the service account). No credential values are returned.
    adminInitialised: false,
  };
  try {
    if (checks.projectIdPresent && checks.clientEmailPresent && checks.privateKeyFormatValid) {
      if (getApps().length === 0) {
        initializeApp({
          credential: cert({
            projectId: projectId!,
            clientEmail: clientEmail!,
            privateKey: privateKey!,
          }),
        });
      }
      checks.adminInitialised = true;
    }
  } catch {
    checks.adminInitialised = false;
  }
  return new Response(JSON.stringify({ ok: checks.adminInitialised, checks }), {
    status: checks.adminInitialised ? 200 : 503,
    headers: { 'content-type': 'application/json' },
  });
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ ok: false, outcome: 'invalid_request', message: 'POST required.' }, 405);
  }

  // 1. Parse the request.
  let submittedUrl = '';
  try {
    const body = (await request.json()) as { url?: string };
    submittedUrl = typeof body.url === 'string' ? body.url : '';
  } catch {
    return json({ ok: false, outcome: 'invalid_request', message: 'Invalid request body.' }, 400);
  }
  if (!submittedUrl) {
    return json({ ok: false, outcome: 'invalid_request', message: 'A course URL is required.' }, 400);
  }

  // 2. Destination validation + provider policy BEFORE auth: cheap local
  // checks that leak nothing and give immediate accurate feedback.
  const validated = validateDestination(submittedUrl);
  if (!validated.ok) {
    return json({ ok: false, outcome: 'invalid_request', message: validated.message }, 400);
  }
  const url = validated.url;
  const policy = providerPolicyFor(url.hostname);
  if (policy === 'prohibited') {
    return json({
      ok: false,
      outcome: 'policy_restricted',
      message: `${url.hostname.replace(/^www\./, '')} prohibits automated page retrieval in its terms of use, so MINUORA does not fetch this page. Open the course page and paste your own notes or an authorised outline instead.`,
    });
  }

  // 3. Verify the caller (Firebase ID token + App Check).
  const caller = await verifyCaller(request);
  if ('error' in caller) return json(caller.error, caller.error.outcome === 'appcheck_failed' ? 403 : 401);
  const { uid } = caller;

  // 4. Rate limit per user (duplicate-submission guard).
  if (!checkRateLimit(uid)) {
    return json({
      ok: false,
      outcome: 'rate_limited',
      message: 'Too many page reads in the last hour. Please try again later.',
    });
  }

  // 5. Official-API adapters run before page reading: authorised retrieval
  // beats scraping whenever the provider offers a verified public API.
  // Phase 5E.1: a catalog API that returns NO module outline (Coursera's
  // public Catalog API has no lesson data) does not satisfy course-intake —
  // fall through to Firecrawl and MERGE: API metadata (confirmed provider
  // fields) + scraped outline. The API result is still preferred when it
  // actually contains a syllabus structure.
  let courseraApiMeta: UnifiedCourseMetadata | null = null;
  const adapter = adapterFor(url.hostname);
  if (adapter.fetchViaApi) {
    const courseId = adapter.parseCourseId(url) ?? '';
    try {
      const apiMeta = await adapter.fetchViaApi(url, courseId);
      const apiHasOutline =
        apiMeta.modules.value.length > 0 ||
        apiMeta.lessons.value.length > 0 ||
        apiMeta.learningObjectives.value.length > 0;
      if (apiHasOutline) {
        return json(unifiedToResponse(apiMeta));
      }
      // API gave identity only — keep it and let Firecrawl supply the
      // outline below (the merged response prefers API provenance for
      // identity fields; scraped outline for modules).
      courseraApiMeta = apiMeta;
    } catch (apiError) {
      const reason = apiError instanceof Error ? apiError.message : String(apiError);
      // Credential/config problems are reported clearly — NOT as network
      // failures, and never triggering an unauthorised fallback.
      if (reason === 'MSLEARN_CREDENTIALS_MISSING' || reason === 'MSLEARN_AUTH_FAILED') {
        return json({
          ok: false,
          outcome: 'invalid_request',
          message:
            'The Microsoft Learn integration is not configured on this deployment (missing or invalid Microsoft Entra credentials). Your link is saved — you can continue with manual entry.',
        });
      }
      if (reason === 'COURSERA_NOT_FOUND') {
        return json({
          ok: false,
          outcome: 'not_found',
          message: 'No Coursera course matched that link. Check the URL, or enter the course manually.',
        });
      }
      // Other API failures fall through to page reading ONLY when the
      // adapter permits it (page_reader allowed and not manual_import_only).
      const allowsPageFallback = adapter.capabilities.publicPageReader === 'public_page_reader_allowed';
      if (!allowsPageFallback) {
        return json({
          ok: false,
          outcome: 'policy_restricted',
          message:
            'The authorised API route for this provider failed. Your link is saved — continue with course information you are authorised to provide.',
        });
      }
      console.error('[read-course-page] API adapter failed:', reason);
    }
  }

  // 5b. Cache lookup by normalised URL.
  const key = cacheKey(url.toString());
  const cached = getCached(key);
  if (cached) {
    return json(cached);
  }

  // 6. Respect robots disallow-all.
  if (await isRobotsDisallowed(url)) {
    return json({
      ok: false,
      outcome: 'robots_disallowed',
      message: 'This site requests that automated readers stay out (robots.txt). Paste the course information instead.',
    });
  }

  // 6b. Adapter capability gate for automated retrieval (Firecrawl):
  // providers whose publicPageReader is not explicitly allowed are never
  // scraped. Manual entry, paste and link saving remain fully available.
  const retrievalAdapter = adapterFor(url.hostname);
  if (
    retrievalAdapter.id !== 'unknown' &&
    retrievalAdapter.capabilities.publicPageReader !== 'public_page_reader_allowed'
  ) {
    return json({
      ok: false,
      outcome: 'policy_restricted',
      message: `${url.hostname.replace(/^www\./, '')} automated retrieval is not permitted yet (${retrievalAdapter.capabilities.publicPageReader}). Your link is saved — paste your own notes or an authorised outline, or enter the details manually.`,
    });
  }

  // 7. Retrieve: Firecrawl-first (v2 scrape: markdown + html + links),
  // with syllabus discovery — up to 4 highly-scored same-origin curriculum
  // links (≤5 pages total, depth 1). Falls back cleanly to the built-in
  // SSRF-hardened GET + HTML/JSON-LD extraction.
  // 5E.2 deploy fix 4: ONE overall deadline for the complete multi-page
  // intake, propagated into every Firecrawl call (scheduler waits, retries
  // and the fetch AbortSignal itself).
  const intakeDeadline = Date.now() + 40_000;
  const firecrawlResult = await extractWithFirecrawl(url.toString(), fetch, intakeDeadline);
  if (firecrawlResultProcessable(firecrawlResult)) {
    // Phase 5E.1 §1.1: retain EVERY retrieved page's full content (final
    // URL, Firecrawl result, markdown, HTML, tables, structure) until all
    // pages are processed and merged — metadata from linked pages must not
    // be discarded.
    interface RetrievedPage {
      url: string;
      finalUrl: string;
      fetch: ScraperExtractionResult;
      markdown: string;
      html: string;
      tables: NormalisedTable[];
      structure: ExtractedStructure;
      /** This page contributes structure (modules/lessons), not just metadata. */
      structural: boolean;
      /** Novelty fraction vs. everything already retained (dedupe signal). */
      novelFractionValue: number;
    }

    const parsePage = (fetch: ScraperExtractionResult, pageUrl: string): RetrievedPage => ({
      url: pageUrl,
      finalUrl: fetch.sourceMetadata?.sourceUrl ?? pageUrl,
      fetch,
      markdown: fetch.markdown ?? '',
      html: fetch.html ?? '',
      tables: extractHtmlTables(fetch.html ?? ''),
      structure: extractStructureFromMarkdown(fetch.markdown ?? '', fetch.html),
      structural: false,
      novelFractionValue: 1,
    });

    const retrievedPages: RetrievedPage[] = [];
    const landingPage = parsePage(firecrawlResult, url.toString());
    landingPage.structural =
      landingPage.structure.modules.length > 0 || landingPage.structure.orphanLessons.length >= 2;
    retrievedPages.push(landingPage);

    const discoveryNotes: string[] = [];
    let metadataOnlyPages = 0;
    // 5E.2 P2/deploy fix 4: the overall deadline was declared before the
    // landing fetch so every Firecrawl call shares it. When it passes,
    // discovery stops launching — retrieved pages are preserved.
    let deadlineReached = false;
    if ((firecrawlResult.links?.length ?? 0) > 0) {
      const candidates = scoreSyllabusLinks(firecrawlResult.links ?? [], url.toString(), 6);
      for (const candidate of candidates) {
        if (retrievedPages.length >= 5) break;
        if (Date.now() >= intakeDeadline) {
          deadlineReached = true;
          break;
        }
        // Validate the destination with the same SSRF/policy gate.
        const dest = validateDestination(candidate.url);
        if (!dest.ok) continue;
        const candidateFetch = await extractWithFirecrawl(candidate.url, fetch, intakeDeadline);
        if (!firecrawlResultProcessable(candidateFetch)) continue;
        const page = parsePage(candidateFetch, candidate.url);

        // Dedupe (§3 / 5E.2 P1A): novelty must be measured on SUBSTANTIVE
        // page content, not just accepted structural lines. A metadata-only
        // page (prerequisites/instructors/grading, no schedule) can have
        // zero acceptedLines — structure-only novelty would reject it at
        // 0.0 before its metadata is ever retained. Combine both signals:
        // a page is novel if EITHER its structure OR its raw markdown is
        // sufficiently novel vs everything already retained.
        const existingStructural = retrievedPages
          .map((p) => p.structure.acceptedLines.join(' '))
          .join(' ');
        const existingSubstantive = retrievedPages
          .map((p) => p.markdown.slice(0, 20_000))
          .join(' ');
        const structuralNovelty = novelFraction(page.structure.acceptedLines.join(' '), existingStructural);
        const contentNovelty = novelFraction(page.markdown.slice(0, 20_000), existingSubstantive);
        page.novelFractionValue = Math.max(structuralNovelty, contentNovelty);
        if (page.novelFractionValue < 0.15) continue;

        // §1.3: two independent decisions.
        // - Structural: contributes modules/lessons to the outline.
        page.structural = page.structure.modules.length > 0 || page.structure.orphanLessons.length >= 2;
        // - Metadata: any processable candidate page with novel content is
        // worth keeping even when it has NO module hierarchy (a Syllabus
        // page with prerequisites/instructors/grading but no schedule).
        if (!page.structural) metadataOnlyPages += 1;

        retrievedPages.push(page);
        discoveryNotes.push(`"${candidate.anchorText}" → ${candidate.url}${page.structural ? '' : ' (metadata only)'}`);
        if (retrievedPages.length >= 5) break;
      }
    }
    const syllabusNote = discoveryNotes.length > 0
      ? ` Syllabus pages retrieved: ${discoveryNotes.join('; ')}.`
      : '';
    const deadlineNote = deadlineReached
      ? ` Discovery stopped early — the intake time budget was reached with ${retrievedPages.length} page(s) retrieved; remaining candidate pages were not fetched.`
      : '';

    // Structure merge: only structural pages feed the module outline so a
    // metadata-only page cannot inject junk groups.
    const merged = mergeStructures(
      retrievedPages.filter((p) => p.structural).map((p) => ({ structure: p.structure, sourceUrl: p.url })),
    );
    // §1.2 + 5E.2 P1B: extract metadata from EACH retained page separately
    // (with that page's own HTML and Firecrawl metadata) and merge with
    // first-wins conflict resolution — a conflicting value from a later
    // page never silently overwrites an earlier one, and every field keeps
    // the URL of the page it actually came from.
    const perPageMetadata = retrievedPages.map((p) => ({
      url: p.url,
      meta: extractCourseMetadata(
        p.markdown,
        p.html,
        p.url === url.toString()
          ? {
              keywords: firecrawlResult.sourceMetadata?.keywords,
              canonicalUrl: firecrawlResult.sourceMetadata?.canonicalUrl ?? undefined,
              openGraph: firecrawlResult.sourceMetadata?.openGraph,
            }
          : {
              keywords: p.fetch.sourceMetadata?.keywords,
              canonicalUrl: p.fetch.sourceMetadata?.canonicalUrl ?? undefined,
              openGraph: p.fetch.sourceMetadata?.openGraph,
            },
        p.tables,
        p.url,
      ),
    }));
    const courseMetadata = mergeCourseMetadata(perPageMetadata);
    // Page-provenance for the report/UI (§12): which pages were used.
    const pageSources = retrievedPages.map((p) => ({
      url: p.url,
      structural: p.structural,
      novelFraction: Math.round(p.novelFractionValue * 100) / 100,
    }));
    const moduleTitles = merged.modules.map((m) => m.title);
    const lessonTitles = merged.modules.flatMap((m) => m.lessons.map((l) =>
      l.durationMinutes !== null ? `${l.title} (${l.durationMinutes} min)` : l.title,
    ));
    const fcSyllabusFound = merged.totalLessons >= 2 || merged.modules.length >= 1;
    const fcResponse: ReaderResponse = {
      ok: true,
      outcome: fcSyllabusFound ? 'success' : 'no_syllabus',
      message: fcSyllabusFound
        ? `Course page retrieved via Firecrawl. ${merged.modules.length} module(s) and ${merged.totalLessons} lesson(s) extracted.${syllabusNote}${deadlineNote}`
        : 'Course information was retrieved via Firecrawl, but no syllabus outline was found. Add an authorised syllabus document or course outline to continue.',
      url: url.toString(),
      content: {
        // Phase 5E.1: when the provider's catalog API supplied identity
        // fields (Coursera), prefer those — confirmed_api provenance beats
        // scraped metadata.
        title: {
          value: courseraApiMeta?.title.value ?? firecrawlResult.title,
          provenance: courseraApiMeta?.title.value ? 'confirmed_api' : 'permitted_public_metadata',
        },
        description: {
          value: courseraApiMeta?.description.value ?? firecrawlResult.description,
          provenance: courseraApiMeta?.description.value ? 'confirmed_api' : 'permitted_public_metadata',
        },
        instructors: {
          value: courseMetadata.instructors.value,
          provenance: courseMetadata.instructors.value.length ? 'permitted_public_metadata' : 'unverified',
        },
        institution: {
          value: courseMetadata.institution.value ?? firecrawlResult.provider,
          provenance: (courseMetadata.institution.value ?? firecrawlResult.provider) ? 'permitted_public_metadata' : 'unverified',
        },
        language: { value: firecrawlResult.language, provenance: 'permitted_public_metadata' },
        durationMinutes: {
          // Only explicit statements produce a duration — never an invention.
          value: courseMetadata.totalDuration.value
            ? parseTotalDurationMinutes(courseMetadata.totalDuration.value)
            : null,
          provenance: courseMetadata.totalDuration.value ? 'permitted_public_metadata' : 'unverified',
        },
        learningObjectives: {
          value: courseMetadata.learningObjectives.value.slice(0, 12),
          provenance: courseMetadata.learningObjectives.value.length ? 'permitted_public_metadata' : 'unverified',
        },
        modules: {
          value: moduleTitles,
          provenance: moduleTitles.length ? 'permitted_public_metadata' : 'unverified',
        },
        lessons: {
          value: lessonTitles,
          provenance: lessonTitles.length ? 'permitted_public_metadata' : 'unverified',
        },
        provider: firecrawlResult.provider,
        hasStructuredData: firecrawlResult.hasStructuredData,
        syllabusFound: fcSyllabusFound,
        url: url.toString(),
        retrievalMethod: 'firecrawl',
        retrievalMechanism: 'public_page_reader',
        retrievedAt: new Date().toISOString(),
        // Structured syllabus payload for the client draft mapper (evidence:
        // per-module lesson lists with explicit durations, plus source URLs).
        draftOutline: {
          modules: merged.modules.map((m) => ({
            title: m.title,
            lessons: m.lessons.map((l) => ({ title: l.title, durationMinutes: l.durationMinutes })),
          })),
          sources: merged.sources,
          pagesRetrieved: retrievedPages.length,
          pageSources,
          usage: firecrawlUsageSnapshot(),
          creditsUsed: firecrawlResult.creditsUsed ?? null,
        },
        courseMetadata,
        additionalMetadata: courseMetadata.additionalMetadata,
        aiProcessingPermitted: false,
        dataUsePermission: 'unverified',
        permissions: {
          officialApiAuthorisation: 'unverified',
          metadataStorage: 'unverified',
          aiProcessing: 'unverified',
          distribution: 'unverified',
        },
      },
    };
    setCached(key, fcResponse);
    return json(fcResponse);
  }

  const fetchResult = await safeGetWithRedirects(url);
  if (!fetchResult.ok) {
    // Error outcomes are NOT cached as permanent.
    return json({ ok: false, outcome: fetchResult.outcome, message: fetchResult.message, httpStatus: fetchResult.httpStatus });
  }

  // 8. Extract (deterministic HTML/JSON-LD, with optional LLM Scraper only
  // when permitted and deterministic outline extraction found no syllabus).
  const extracted: ExtractedPageContent = extractPageContent(fetchResult.html);
  if (!extracted.title && !extracted.description) {
    const response: ReaderResponse = {
      ok: false,
      outcome: 'no_course_metadata',
      message: 'The page was retrieved but no course information could be extracted. Paste the course information instead.',
    };
    return json(response);
  }

  let modulesList = extracted.headings.filter((h: string) => COURSE_SYLLABUS_MARKERS.test(h));
  let lessonsList = extracted.headings.filter((h: string) => !COURSE_SYLLABUS_MARKERS.test(h));
  let syllabusFound = modulesList.length >= 2;
  let retrievalMethod = 'public_page_reader';

  // LLM Scraper is only invoked when deterministic extraction found no
  // syllabus AND source permissions allow AI processing.
  if (!syllabusFound) {
    const llmResult = await extractWithLlmScraper({
      url: fetchResult.finalUrl,
      content: `${extracted.title ?? ''}\n${extracted.description ?? ''}\n${extracted.headings.join('\n')}`,
      aiProcessingPermitted: false,
    });
    if (llmResult.ok && (llmResult.modules.length > 0 || llmResult.lessons.length > 0)) {
      modulesList = llmResult.modules;
      lessonsList = llmResult.lessons;
      syllabusFound = true;
      retrievalMethod = 'llm_scraper';
    }
  }

  const response: ReaderResponse = {
    ok: true,
    outcome: syllabusFound ? 'success' : 'no_syllabus',
    message: syllabusFound
      ? 'Course page retrieved. Course information is ready for review.'
      : 'Course information was retrieved, but no syllabus outline was found. Add an authorised syllabus document or course outline to continue.',
    url: fetchResult.finalUrl,
    content: {
      title: { value: extracted.title, provenance: 'permitted_public_metadata' },
      description: { value: extracted.description, provenance: 'permitted_public_metadata' },
      instructors: { value: [], provenance: 'unverified' },
      institution: { value: extracted.provider, provenance: 'permitted_public_metadata' },
      language: { value: extracted.language, provenance: 'permitted_public_metadata' },
      durationMinutes: { value: null, provenance: 'unverified' },
      learningObjectives: { value: [], provenance: 'unverified' },
      modules: {
        value: syllabusFound ? modulesList : [],
        provenance: 'permitted_public_metadata',
      },
      lessons: {
        value: syllabusFound ? lessonsList : [],
        provenance: 'permitted_public_metadata',
      },
      provider: extracted.provider,
      hasStructuredData: extracted.hasStructuredData,
      syllabusFound,
      url: fetchResult.finalUrl,
      retrievalMethod,
      retrievalMechanism: 'public_page_reader',
      retrievedAt: new Date().toISOString(),
      // Public page extraction is not automatically authorised for AI
      // structuring; the user must confirm their right to process it.
      aiProcessingPermitted: false,
      dataUsePermission: 'unverified',
      permissions: {
        officialApiAuthorisation: 'unverified',
        metadataStorage: 'unverified',
        aiProcessing: 'unverified',
        distribution: 'unverified',
      },
    },
  };

  // Cache successes only.
  setCached(key, response);
  return json(response);
}

// Context type is available from @netlify/functions if a v2 signature is
// adopted later; the default POST /.netlify/functions/read-course-page path
// is used (no custom config.path override).
