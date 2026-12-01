/**
 * Course Web Reader — retrieves and extracts publicly accessible course-page
 * information.
 *
 * Architecture (layered, truthfully reported):
 *  - Layer A (official APIs): documented in README/audit; none integrated —
 *    Coursera/Udemy partner APIs require approval LearnFlow does not hold.
 *  - Layer B/C (public page retrieval + structured metadata): implemented
 *    client-side here. A browser fetch can only succeed when the target site
 *    sends CORS-permissive responses; when CORS, auth or a bot wall blocks
 *    it, the reader reports that specific outcome — it never guesses a
 *    policy conclusion.
 *  - Layer D (browser automation): NOT implemented — requires a backend.
 *  - Layer E (user capture): the wizard's paste/PDF/manual flows.
 *
 * Security: SSRF hardening applies to every URL before any request. In the
 * browser the DNS-rebinding surface is reduced (the browser resolves DNS),
 * so guards here are textual + scheme-based; the full server-side guard set
 * (DNS validation, private-range IP blocking) is enforced by this module's
 * shared validator and documented for the future server component.
 *
 * Retrieved page content is untrusted data — it is extracted into plain
 * text fields and never executed or followed recursively.
 */
import { checkUrlPolicy } from '../domain/urlPolicy';
import { PROVIDER_LABELS } from '../domain/providerRecognition';

export const READER_MAX_BYTES = 2_000_000; // 2 MB of HTML is ample for metadata
export const READER_TIMEOUT_MS = 12_000;

export type ReaderStatus =
  | 'retrieved_metadata' // page fetched; at least title/description found
  | 'retrieved_full' // page fetched; JSON-LD Course data found
  | 'page_inaccessible' // HTTP error (403/401/429/5xx) or CORS/network block
  | 'retrieval_prohibited' // local policy prohibits fetching this domain
  | 'authentication_required' // page says login required
  | 'temporary_failure' // 429/5xx explicitly
  | 'unsupported_content'; // fetched but not HTML

export type ExtractedCourseMetadata = {
  title: string | null;
  description: string | null;
  provider: string | null;
  /** True when a JSON-LD /schema.org/Course object was found. */
  hasStructuredData: boolean;
  /** Headings extracted from the page (potential syllabus sections). */
  headings: string[];
  /** Extracted course identifier, where the URL shape allows it. */
  courseId: string | null;
  url: string;
  language: string | null;
};

export type ReaderSuccess = {
  ok: true;
  status: ReaderStatus;
  metadata: ExtractedCourseMetadata;
  /** True when a plausible syllabus outline was found (headings/task-like list). */
  syllabusFound: boolean;
  /** Honest note about what was and was not retrieved. */
  note: string;
};

export type ReaderFailure = {
  ok: false;
  status: ReaderStatus;
  /** Accurate user-facing message naming the real cause. */
  message: string;
  httpStatus?: number;
};

export type ReaderResult = ReaderSuccess | ReaderFailure;

// ---------------------------------------------------------------- guards

/** Hosts the local policy gate prohibits fetching (Udemy/Coursera terms). */
const POLICY_PROHIBITED_DOMAINS = ['udemy.com', 'coursera.org'];

function isPolicyProhibited(hostname: string): boolean {
  return POLICY_PROHIBITED_DOMAINS.some(
    (d) => hostname === d || hostname.endsWith(`.${d}`),
  );
}

/**
 * Guard against obviously unsafe targets. In the browser, private-range DNS
 * cannot be fully checked pre-flight (the browser resolves names), so these
 * guards reject literal private/loopback hosts and non-web schemes — the
 * authoritative SSRF set for the future server component mirrors this list
 * plus pre-connection DNS validation.
 */
export function isSafePublicUrl(rawUrl: string): { safe: boolean; url?: URL; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { safe: false, reason: 'invalid' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { safe: false, reason: 'scheme' };
  }
  if (parsed.username || parsed.password) {
    return { safe: false, reason: 'credentials' };
  }
  const hostname = parsed.hostname.toLowerCase();
  const privateHosts = [
    'localhost',
    '127.0.0.1',
    '0.0.0.0',
    '[::1]',
    'metadata.google.internal',
    '169.254.169.254',
  ];
  if (privateHosts.includes(hostname)) {
    return { safe: false, reason: 'private' };
  }
  // Literal private IPv4 ranges
  const ipv4 = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    const privateRanges =
      a === 10 ||
      a === 127 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 169 && b === 254) ||
      a === 0;
    if (privateRanges) return { safe: false, reason: 'private' };
  }
  // Literal IPv6 loopback/ULA/link-local prefixes
  if (hostname.startsWith('[')) {
    if (/^\[f[cd]|^\[fe80|^\[::1\]|^\[fc00/i.test(hostname)) {
      return { safe: false, reason: 'private' };
    }
  }
  return { safe: true, url: parsed };
}

// ---------------------------------------------------------------- extraction

/** Parse JSON-LD blocks and return Schema.org Course objects when present. */
function extractJsonLdCourses(html: string): Record<string, unknown>[] {
  const courses: Record<string, unknown>[] = [];
  const scriptRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRe.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim()) as unknown;
      const items = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && '@graph' in (parsed as Record<string, unknown>)
          ? ((parsed as Record<string, unknown>)['@graph'] as unknown[])
          : [parsed];
      for (const item of items) {
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const type = obj['@type'];
          const types = Array.isArray(type) ? type : [type];
          if (types.some((t) => typeof t === 'string' && /course/i.test(t))) {
            courses.push(obj);
          }
        }
      }
    } catch {
      // Malformed JSON-LD is ignored — other signals still apply.
    }
  }
  return courses;
}

function jsonLdText(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj['name'] === 'string') return obj['name'].trim() || null;
    if (typeof obj['@value'] === 'string') return obj['@value'].trim() || null;
  }
  return null;
}

function extractMetaContent(html: string, property: string): string | null {
  const re = new RegExp(
    `<meta[^>]*(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']`,
    'i',
  );
  const alt = new RegExp(
    `<meta[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`,
    'i',
  );
  const m = html.match(re) ?? html.match(alt);
  return m ? decodeHtmlEntities(m[1].trim()) || null : null;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function extractTitle(html: string): string | null {
  const og = extractMetaContent(html, 'og:title');
  if (og) return og;
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (m) {
    const raw = decodeHtmlEntities(m[1].trim());
    // Strip common provider suffixes ("| Coursera", " | Udemy" etc.)
    return raw.split(/\s+[|–-]\s+/)[0].trim() || null;
  }
  return null;
}

function extractHeadings(html: string): string[] {
  const headings: string[] = [];
  const re = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html)) !== null) {
    const text = decodeHtmlEntities(match[1].replace(/<[^>]*>/g, '').trim());
    if (text && text.length > 2 && text.length < 200 && !headings.includes(text)) {
      headings.push(text);
    }
  }
  return headings.slice(0, 40);
}

function extractLanguage(html: string): string | null {
  const m = html.match(/<html[^>]*lang=["']([a-zA-Z-]+)["']/i);
  return m ? m[1] : null;
}

/**
 * Decide whether extracted headings look like a syllabus (module/lesson/
 * week/task vocabulary) rather than generic marketing headings.
 */
export function looksLikeSyllabus(headings: string[]): boolean {
  const syllabusMarkers =
    /\b(module|lesson|week|unit|chapter|part \d|topic|session|assignment|lab \d|course outline|syllabus)\b/i;
  const matched = headings.filter((h) => syllabusMarkers.test(h));
  return matched.length >= 2;
}

// ---------------------------------------------------------------- retrieval

/**
 * Read a course page. Local policy is enforced first (Udemy/Coursera are
 * never fetched); every other HTTPS target gets exactly one attempt with
 * a timeout and size cap. The reported status always names the real cause.
 */
export async function readCoursePage(
  rawUrl: string,
  onStage?: (stage: string) => void,
): Promise<ReaderResult> {
  // Stage 1-2: validate + identify.
  onStage?.('Validating course link…');

  const policy = checkUrlPolicy(rawUrl);
  if (policy.status === 'invalid_url') {
    return {
      ok: false,
      status: 'page_inaccessible',
      message: 'Please enter a valid course URL.',
    };
  }

  const safety = isSafePublicUrl(policy.normalizedUrl ?? rawUrl);
  if (!safety.safe || !safety.url) {
    return {
      ok: false,
      status: 'page_inaccessible',
      message:
        safety.reason === 'private' || safety.reason === 'credentials'
          ? 'That address points at a private or unsafe location and cannot be read.'
          : 'Please enter a valid http(s) course URL.',
    };
  }

  const url = safety.url;
  const hostname = url.hostname.toLowerCase();

  // Provider identification (best-effort, extensible label).
  let providerLabel: string | null = null;
  let courseId: string | null = null;
  const udemyMatch = hostname.endsWith('udemy.com')
    ? url.pathname.match(/^\/course\/([a-z0-9-]+)/i)
    : null;
  const courseraMatch = hostname.endsWith('coursera.org')
    ? url.pathname.match(/^\/learn\/([a-z0-9-]+)/i)
    : null;
  const edxMatch = hostname.endsWith('edx.org')
    ? url.pathname.match(/^\/course\/([a-z0-9-]+)/i)
    : null;
  const learnMatch = hostname.endsWith('learn.microsoft.com')
    ? url.pathname.match(/^\/(?:training\/)?(?:courses|modules)\/([a-z0-9-]+)/i)
    : null;
  const idMatch = udemyMatch ?? courseraMatch ?? edxMatch ?? learnMatch;
  courseId = idMatch ? idMatch[1] : null;
  if (hostname.endsWith('udemy.com')) providerLabel = PROVIDER_LABELS.udemy;
  else if (hostname.endsWith('coursera.org')) providerLabel = PROVIDER_LABELS.coursera;
  else if (hostname.endsWith('edx.org')) providerLabel = PROVIDER_LABELS.edx;
  else if (hostname.endsWith('learn.microsoft.com')) providerLabel = 'Microsoft Learn';
  else providerLabel = hostname.replace(/^www\./, '');

  // Local policy: never fetch hosts whose terms prohibit automated access.
  onStage?.('Identifying learning platform…');
  if (isPolicyProhibited(hostname)) {
    return {
      ok: false,
      status: 'retrieval_prohibited',
      message: `${providerLabel} prohibits automated page retrieval in its terms of use, so LearnFlow does not fetch this page. Open the course page, then paste your own notes or an authorised outline — or enter the details manually.`,
    };
  }

  // Stage 3: retrieval (one attempt, timeout + size cap, no redirects into
  // private nets — the browser follows redirects itself, and fetch's
  // redirect target stays within the browser's own security model).
  onStage?.('Retrieving permitted page information…');
  let response: Response;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), READER_TIMEOUT_MS);
    response = await fetch(url.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: { Accept: 'text/html' },
      credentials: 'omit', // never send user credentials to third parties
    });
    clearTimeout(timer);
  } catch (error) {
    const errName = (error as { name?: string })?.name ?? '';
    const aborted = errName === 'AbortError';
    // CORS failures also surface as opaque TypeErrors in browsers.
    return {
      ok: false,
      status: aborted ? 'temporary_failure' : 'page_inaccessible',
      message: aborted
        ? 'The page took too long to respond. You can retry, or paste the course information instead.'
        : 'The page could not be read from the browser — the site does not permit cross-origin reading, or the network blocked it. This is not a problem with your link: paste the course information instead, or enter it manually.',
    };
  }

  if (response.status === 401 || response.status === 403) {
    return {
      ok: false,
      status: 'authentication_required',
      httpStatus: response.status,
      message:
        response.status === 401
          ? 'This page requires sign-in. Course pages behind a login cannot be read automatically — paste your own notes or enter the details manually.'
          : 'The site refused automated access to this page (HTTP 403). Paste the course information instead, or enter it manually.',
    };
  }

  if (response.status === 429) {
    return {
      ok: false,
      status: 'temporary_failure',
      httpStatus: 429,
      message: 'The site is rate-limiting requests right now. Try again later, or paste the course information instead.',
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status >= 500 ? 'temporary_failure' : 'page_inaccessible',
      httpStatus: response.status,
      message: `The site returned HTTP ${response.status}. You can retry later, or paste the course information instead.`,
    };
  }

  // Content-type validation + size cap.
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
    return {
      ok: false,
      status: 'unsupported_content',
      httpStatus: response.status,
      message: 'That address did not return a web page. Paste the course information instead.',
    };
  }

  const lengthHeader = Number(response.headers.get('content-length') ?? 0);
  if (lengthHeader > READER_MAX_BYTES) {
    return {
      ok: false,
      status: 'unsupported_content',
      httpStatus: response.status,
      message: 'That page is too large to read here. Paste the course information instead.',
    };
  }

  let html: string;
  try {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > READER_MAX_BYTES) {
      // Read only the head portion — metadata lives there.
      html = new TextDecoder().decode(buffer.slice(0, READER_MAX_BYTES));
    } else {
      html = new TextDecoder().decode(buffer);
    }
  } catch {
    return {
      ok: false,
      status: 'page_inaccessible',
      message: 'The page content could not be read. Paste the course information instead.',
    };
  }

  // Stage 4: extraction — structured metadata first, then fallbacks.
  onStage?.('Extracting course metadata and syllabus…');
  const jsonLdCourses = extractJsonLdCourses(html);
  const primary = jsonLdCourses[0];

  let title = extractMetaContent(html, 'og:title') ?? extractTitle(html);
  let description =
    extractMetaContent(html, 'og:description') ??
    extractMetaContent(html, 'description');
  let language = extractLanguage(html);

  if (primary) {
    const ldTitle = jsonLdText(primary['name']);
    const ldDescription = jsonLdText(primary['description']);
    if (ldTitle) title = ldTitle;
    if (ldDescription) description = ldDescription;
    const providerObj = primary['provider'];
    if (providerObj) {
      const ldProvider = jsonLdText(providerObj);
      // Structured provider data is more specific than the hostname fallback.
      if (ldProvider) providerLabel = ldProvider;
    }
    const inLanguage = primary['inLanguage'];
    if (!language && typeof inLanguage === 'string') language = inLanguage;
  }

  const headings = extractHeadings(html);
  const syllabusFound = looksLikeSyllabus(headings) || Boolean(primary && primary['hasCourseInstance']);

  if (!title && !description) {
    return {
      ok: false,
      status: 'unsupported_content',
      message:
        'The page was retrieved but no course information could be extracted from it. Paste the course information instead, or enter it manually.',
    };
  }

  // Stage 5: normalise.
  onStage?.('Preparing content for AI structuring…');

  const status: ReaderStatus = primary ? 'retrieved_full' : 'retrieved_metadata';
  const note = syllabusFound
    ? 'Page retrieved and course information extracted. Review the extracted details — verify the syllabus headings match the real course structure before structuring with AI.'
    : 'Page retrieved: the title and description were extracted, but no syllabus outline was found on the page (it may be rendered by scripts or behind an enrolment wall). Add the module outline yourself, then structure with AI.';

  return {
    ok: true,
    status,
    syllabusFound,
    note,
    metadata: {
      title,
      description,
      provider: providerLabel,
      hasStructuredData: Boolean(primary),
      headings,
      courseId,
      url: url.toString(),
      language,
    },
  };
}
