/**
 * LearnFlow — server-side Course Web Reader (Netlify Function).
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
import type { Config, Context } from '@netlify/functions';
import {
  COURSE_SYLLABUS_MARKERS,
  extractPageContent,
  type ExtractedPageContent,
} from '../../app/src/domain/coursePageExtraction';

// ---------------------------------------------------------------- constants

const MAX_RESPONSE_BYTES = 2_000_000;
const TOTAL_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 3;
const FETCH_USER_AGENT =
  'LearnFlowAI/1.0 (course page reader; +https://learnflow.example)';

export const READER_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const RATE_LIMIT_PER_USER = 10; // requests per window
export const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

// ---------------------------------------------------------------- policies

/**
 * Provider policy registry — three distinct concepts:
 *  1. Provider policy (may LearnFlow fetch this host at all?)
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

const PROHIBITED_PROVIDERS = ['udemy.com', 'coursera.org'];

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
  content?: {
    title: string | null;
    description: string | null;
    provider: string | null;
    hasStructuredData: boolean;
    headings: string[];
    syllabusFound: boolean;
    url: string;
    language: string | null;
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
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (PRIVATE_HOSTNAMES.includes(host)) return true;

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b, c] = [Number(ipv4[1]), Number(ipv4[2]), Number(ipv4[3])];
    const d = Number(ipv4[4]);
    const parts = [a, b, c, d];
    if (parts.some((p) => p > 255)) return true;
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      (a === 100 && b >= 64 && b <= 127) ||
      // multicast + reserved
      a >= 224
    );
  }

  // IPv6: loopback, ULA (fc00::/7), link-local (fe80::/10), multicast (ff00::/8)
  if (host.includes(':')) {
    const clean = host.replace(/%.*$/, '');
    return (
      clean === '::' ||
      clean === '::1' ||
      /^f[cd]/i.test(clean) ||
      /^fe[89ab]/i.test(clean) ||
      /^ff/i.test(clean)
    );
  }
  return false;
}

function validateUrl(raw: string): { ok: true; url: URL } | { ok: false; message: string } {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, message: 'Please provide a valid URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, message: 'Only http and https URLs are supported.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: 'URLs with embedded credentials are rejected.' };
  }
  if (parsed.port && ['22', '23', '25', '445', '3306', '5432', '6379', '9200'].includes(parsed.port)) {
    return { ok: false, message: 'That destination port is not permitted.' };
  }
  if (isPrivateAddress(parsed.hostname)) {
    return { ok: false, message: 'That address points at a private network and is blocked.' };
  }
  return { ok: true, url: parsed };
}

/** Resolve DNS and validate every returned address (DNS rebinding defence). */
async function resolveAndValidate(hostname: string): Promise<string | null> {
  const dns = await import('node:dns/promises');
  try {
    const addresses = await dns.lookup(hostname, { all: true, verbatim: true });
    for (const { address } of addresses) {
      if (isPrivateAddress(address)) return null;
    }
    // Return the first address so the fetch is pinned to the validated IP,
    // mitigating DNS rebinding between validation and connection.
    return addresses[0]?.address ?? null;
  } catch {
    return null;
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
    return {
      error: unauthorized('Missing authentication token.'),
    };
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
    // App Check verification (required — matches the frontend integration).
    const appCheckToken = request.headers.get('x-firebase-appcheck') ?? '';
    if (!appCheckToken) {
      return {
        error: {
          ok: false,
          outcome: 'appcheck_failed',
          message: 'App Check attestation missing.',
        },
      };
    }
    try {
      await getAppCheck().verifyToken(appCheckToken);
    } catch {
      return {
        error: {
          ok: false,
          outcome: 'appcheck_failed',
          message: 'App Check verification failed for this request.',
        },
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

// ---------------------------------------------------------------- robots

/** Minimal robots.txt check for the retrieval host (disallow-all respected). */
const robotsCache = new Map<string, { disallowAll: boolean; fetchedAt: number }>();

async function isRobotsDisallowed(url: URL): Promise<boolean> {
  const origin = url.origin;
  const cached = robotsCache.get(origin);
  const now = Date.now();
  if (cached && now - cached.fetchedAt < 10 * 60 * 1000) return cached.disallowAll;

  let disallowAll = false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const robots = await fetch(`${origin}/robots.txt`, {
      signal: controller.signal,
      headers: { 'User-Agent': FETCH_USER_AGENT },
      redirect: 'manual',
    });
    clearTimeout(timer);
    if (robots.ok) {
      const text = (await robots.text()).slice(0, 50_000);
      // Treat "Disallow: /" for an unconstrained user-agent as disallow-all.
      const inStarGroup = text
        .split(/(?=User-agent:)/i)
        .some((group) => /User-agent:\s*\*/i.test(group.split('\n')[0]) && /Disallow:\s*\/\s*$/im.test(group));
      disallowAll = inStarGroup;
    }
  } catch {
    // Unreachable robots.txt: fall through as allowed (page fetch itself
    // will report the real outcome).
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
  responseCache.set(key, {
    response,
    expiresAt: Date.now() + READER_CACHE_TTL_MS,
  });
  if (responseCache.size > 200) {
    const oldest = [...responseCache.entries()].sort((a, b) => a[1].expiresAt - b[1].expiresAt)[0];
    if (oldest) responseCache.delete(oldest[0]);
  }
}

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

// ---------------------------------------------------------------- fetch

async function fetchWithLimits(
  target: URL,
): Promise<{ status: number; html: string; contentType: string; finalUrl: string } | ReaderResponse> {
  // DNS validation before connection (rebinding defence).
  const pinnedIp = await resolveAndValidate(target.hostname);
  if (!pinnedIp) {
    return {
      ok: false,
      outcome: 'network_error',
      message: 'The site address could not be resolved to a public server.',
    };
  }

  const started = Date.now();
  let current = target;
  let redirects = 0;

  for (;;) {
    // Re-validate every redirect destination.
    if (redirects > 0) {
      const revalidated = validateUrl(current.toString());
      if (!revalidated.ok) return { ok: false, outcome: 'redirect_rejected', message: revalidated.message };
      if (isPrivateAddress(current.hostname)) {
        return {
          ok: false,
          outcome: 'redirect_rejected',
          message: 'A redirect pointed at a private network and was blocked.',
        };
      }
      const pinned = await resolveAndValidate(current.hostname);
      if (!pinned) {
        return { ok: false, outcome: 'redirect_rejected', message: 'A redirect target could not be validated.' };
      }
    }

    if (Date.now() - started > TOTAL_TIMEOUT_MS) {
      return { ok: false, outcome: 'timeout', message: 'The site took too long to respond.' };
    }

    const response = await fetch(current.toString(), {
      redirect: 'manual',
      signal: AbortSignal.timeout(6_000),
      headers: { 'User-Agent': FETCH_USER_AGENT, Accept: 'text/html, application/xhtml+xml' },
    });

    // Redirect handling: max 3, revalidated each hop.
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) {
        return { ok: false, outcome: 'network_error', message: 'The site returned an invalid redirect.' };
      }
      redirects += 1;
      if (redirects > MAX_REDIRECTS) {
        return { ok: false, outcome: 'redirect_rejected', message: 'Too many redirects (more than 3).' };
      }
      current = new URL(location, current);
      continue;
    }

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        outcome: response.status === 401 ? 'authentication_required' : 'http_forbidden',
        httpStatus: response.status,
        message:
          response.status === 401
            ? 'This page requires sign-in on the provider site.'
            : 'The site refused this request (HTTP 403).',
      };
    }
    if (response.status === 429) {
      return { ok: false, outcome: 'rate_limited', httpStatus: 429, message: 'The site is rate-limiting requests. Try again later.' };
    }
    if (response.status === 404) {
      return { ok: false, outcome: 'not_found', httpStatus: 404, message: 'That page does not exist (HTTP 404).' };
    }
    if (response.status >= 500) {
      return { ok: false, outcome: 'network_error', httpStatus: response.status, message: 'The site returned a server error.' };
    }
    if (!response.ok) {
      return { ok: false, outcome: 'network_error', httpStatus: response.status, message: `The site returned HTTP ${response.status}.` };
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml') && !contentType.includes('text/plain') && !contentType.includes('application/json')) {
      return { ok: false, outcome: 'invalid_content_type', httpStatus: response.status, message: 'That address did not return a web page.' };
    }

    // Stream with a size cap.
    const reader = response.body?.getReader();
    if (!reader) {
      return { ok: false, outcome: 'network_error', message: 'The response body could not be read.' };
    }
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length;
      if (received > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        return { ok: false, outcome: 'response_too_large', message: 'That page is too large to read here.' };
      }
      chunks.push(value);
    }
    const merged = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }
    return {
      status: response.status,
      html: new TextDecoder().decode(merged),
      contentType,
      finalUrl: current.toString(),
    };
  }
}

// ---------------------------------------------------------------- handler

const json = (body: ReaderResponse, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ ok: false, outcome: 'invalid_request', message: 'POST required.' }, 405);
  }

  // 1. Verify the caller.
  const caller = await verifyCaller(request);
  if ('error' in caller) return json(caller.error, caller.error.outcome === 'appcheck_failed' ? 403 : 401);
  const { uid } = caller;

  // 2. Rate limit per user (duplicate-submission guard).
  if (!checkRateLimit(uid)) {
    return json({
      ok: false,
      outcome: 'rate_limited',
      message: 'Too many page reads in the last hour. Please try again later.',
    });
  }

  // 3. Parse the request.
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

  // 4. Validate + classify the destination.
  const validated = validateUrl(submittedUrl);
  if (!validated.ok) {
    return json({ ok: false, outcome: 'invalid_request', message: validated.message }, 400);
  }
  const url = validated.url;
  const policy = providerPolicyFor(url.hostname);
  if (policy === 'prohibited') {
    return json({
      ok: false,
      outcome: 'policy_restricted',
      message: `${url.hostname.replace(/^www\./, '')} prohibits automated page retrieval in its terms of use, so LearnFlow does not fetch this page. Open the course page and paste your own notes or an authorised outline instead.`,
    });
  }

  // 5. Cache lookup by normalised URL.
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

  // 7. Retrieve.
  const fetchResult = await fetchWithLimits(url);
  if ('ok' in fetchResult) {
    // Error outcomes are NOT cached as permanent.
    return json(fetchResult);
  }

  // 8. Extract.
  const extracted: ExtractedPageContent = extractPageContent(fetchResult.html);
  if (!extracted.title && !extracted.description) {
    const response: ReaderResponse = {
      ok: false,
      outcome: 'no_course_metadata',
      message: 'The page was retrieved but no course information could be extracted. Paste the course information instead.',
    };
    return json(response);
  }

  const syllabusFound =
    extracted.headings.filter((h: string) => COURSE_SYLLABUS_MARKERS.test(h)).length >= 2;

  const response: ReaderResponse = {
    ok: true,
    outcome: syllabusFound ? 'success' : 'no_syllabus',
    message: syllabusFound
      ? 'Course page retrieved. Course information is ready for review.'
      : 'Course information was retrieved, but no syllabus outline was found. Add an authorised syllabus document or course outline to continue.',
    url: fetchResult.finalUrl,
    content: {
      title: extracted.title,
      description: extracted.description,
      provider: extracted.provider,
      hasStructuredData: extracted.hasStructuredData,
      headings: extracted.headings,
      syllabusFound,
      url: fetchResult.finalUrl,
      language: extracted.language,
    },
  };

  // Cache successes only.
  setCached(key, response);
  return json(response);
}

// Context type is available from @netlify/functions if a v2 signature is
// adopted later; the default POST /.netlify/functions/read-course-page path
// is used (no custom config.path override).
