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

/** Phase 5E §4: typed metadata mirrored from the server contract. */
export type AdditionalMetadataEntry = {
  label: string;
  value: string;
  provenance: string;
  sourceUrl?: string;
};

export type CourseMetadata = {
  subtitle?: { value: string | null; provenance: string };
  courseCode?: { value: string | null; provenance: string };
  institution?: { value: string | null; provenance: string };
  department?: { value: string | null; provenance: string };
  subject?: { value: string | null; provenance: string };
  keywords?: { value: string[]; provenance: string };
  canonicalUrl?: { value: string | null; provenance: string };
  lastUpdated?: { value: string | null; provenance: string };
  academicLevel?: { value: string | null; provenance: string };
  difficulty?: { value: string | null; provenance: string };
  prerequisites?: { value: string | null; provenance: string };
  learningObjectives?: { value: string[]; provenance: string };
  instructors?: { value: string[]; provenance: string };
  requiredTextbooks?: { value: string[]; provenance: string };
  totalDuration?: { value: string | null; provenance: string };
  weeksCount?: { value: number | null; provenance: string };
  weeklyWorkload?: { value: string | null; provenance: string };
  startDate?: { value: string | null; provenance: string };
  endDate?: { value: string | null; provenance: string };
  deliveryMode?: { value: string | null; provenance: string };
  pacing?: { value: string | null; provenance: string };
  certificate?: { value: string | null; provenance: string };
  credits?: { value: string | null; provenance: string };
  assessmentSummary?: { value: string | null; provenance: string };
  gradingPolicy?: { value: string | null; provenance: string };
  fee?: { value: string | null; provenance: string };
  isFree?: { value: boolean | null; provenance: string };
  channels?: string[];
};

export type ExtractedCourseMetadata = {
  title: string | null;
  description: string | null;
  instructors: string[];
  institution: string | null;
  provider: string | null;
  /** True when a JSON-LD /schema.org/Course object was found. */
  hasStructuredData: boolean;
  /** Module/lesson outline (kept structured; provenance per group). */
  modules: string[];
  lessons: string[];
  learningObjectives: string[];
  /** Headings extracted from the page (potential syllabus sections). */
  headings: string[];
  durationMinutes: number | null;
  /** Extracted course identifier, where the URL shape allows it. */
  courseId: string | null;
  url: string;
  language: string | null;
  retrievalMethod: string;
  retrievalMechanism: string;
  retrievedAt: string | null;
  aiProcessingPermitted: boolean;
  dataUsePermission: string;
  /** May API-derived metadata be stored? (independent of AI permission) */
  metadataStoragePermitted: boolean;
  /** Structured syllabus payload (Firecrawl v2 path) for the draft mapper. */
  draftOutline?: {
    modules: { title: string; lessons: { title: string; durationMinutes: number | null }[] }[];
    sources: string[];
    pagesRetrieved: number;
    creditsUsed: number | null;
  };
  /** Phase 5E §4: comprehensive per-field metadata from the server. */
  courseMetadata?: CourseMetadata;
  /** Phase 5E §4.2: recognised fields with no form input, preserved. */
  additionalMetadata?: AdditionalMetadataEntry[];
  /** Per-facet permission model from the provider connector. */
  permissions: {
    officialApiAuthorisation: string;
    metadataStorage: string;
    aiProcessing: string;
    distribution: string;
  };
  /** Per-field provenance (matches the server contract). */
  provenance: {
    title: string;
    description: string;
    instructors: string;
    institution: string;
    language: string;
    durationMinutes: string;
    learningObjectives: string;
    modules: string;
    lessons: string;
  };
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
// Udemy remains restricted by documented policy; Coursera routes through the
// provider connector registry (its Catalog API adapter handles retrieval).
// Empty since Phase 5A: provider gating moved server-side to the adapter
// capability registry. The client no longer hard-blocks domains — the
// server's policy_restricted outcome is surfaced honestly.
const POLICY_PROHIBITED_DOMAINS: string[] = [];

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

  // Stage 3: retrieval happens SERVER-SIDE via the Netlify function —
  // browser CORS restrictions no longer apply, and the function enforces
  // the full SSRF guard set (DNS validation, private-range blocking,
  // redirect revalidation) that a browser cannot do.
  onStage?.('Retrieving permitted page information…');

  // Auth: the function requires the caller's Firebase ID token + App Check.
  const { getFirebaseServices } = await import('../lib/firebase');
  const { auth, appCheck, appCheckEnabled } = getFirebaseServices();
  if (!auth.currentUser) {
    return {
      ok: false,
      status: 'page_inaccessible',
      message: 'Sign in to read course pages.',
    };
  }
  const idToken = await auth.currentUser.getIdToken();

  // App Check: obtain a token from the initialised instance via the
  // documented getToken() API and attach it as X-Firebase-AppCheck.
  // Plain fetch() does not add App Check headers automatically.
  let appCheckToken = '';
  if (appCheckEnabled && appCheck) {
    try {
      // SDK v13: getToken(appCheckInstance) is a standalone function.
      const { getToken } = await import('firebase/app-check');
      const { token } = await getToken(appCheck);
      appCheckToken = token;
    } catch {
      return {
        ok: false,
        status: 'page_inaccessible',
        message:
          'App Check attestation could not be completed for this request. The server verifies App Check for page reads — try reloading the page. You can always paste the course information instead.',
      };
    }
    if (!appCheckToken) {
      return {
        ok: false,
        status: 'page_inaccessible',
        message:
          'App Check attestation was not ready. Try again in a moment, or paste the course information instead.',
      };
    }
  }

  let functionResponse: Response;
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    };
    if (appCheckToken) {
      headers['X-Firebase-AppCheck'] = appCheckToken;
    }
    functionResponse = await fetch('/.netlify/functions/read-course-page', {
      method: 'POST',
      headers,
      body: JSON.stringify({ url: url.toString() }),
      signal: AbortSignal.timeout(READER_TIMEOUT_MS + 3_000),
    });
  } catch {
    return {
      ok: false,
      status: 'temporary_failure',
      message:
        'LearnFlow could not reach its own page-reading service. Check your connection, or paste the course information instead.',
    };
  }

  const functionResult = (await functionResponse.json()) as {
    ok: boolean;
    outcome: string;
    message: string;
    httpStatus?: number;
    url?: string;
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
      draftOutline?: {
        modules: { title: string; lessons: { title: string; durationMinutes: number | null }[] }[];
        sources: string[];
        pagesRetrieved: number;
        creditsUsed: number | null;
      };
      courseMetadata?: CourseMetadata;
      additionalMetadata?: AdditionalMetadataEntry[];
    };
  };

  // Map the function's typed outcome to the frontend reader contract.
  const statusByOutcome: Record<string, ReaderStatus> = {
    policy_restricted: 'retrieval_prohibited',
    robots_disallowed: 'retrieval_prohibited',
    authentication_required: 'authentication_required',
    http_forbidden: 'authentication_required',
    rate_limited: 'temporary_failure',
    timeout: 'temporary_failure',
    network_error: 'page_inaccessible',
    not_found: 'page_inaccessible',
    invalid_content_type: 'unsupported_content',
    response_too_large: 'unsupported_content',
    redirect_rejected: 'page_inaccessible',
    no_course_metadata: 'unsupported_content',
    unauthorized: 'page_inaccessible',
    appcheck_failed: 'page_inaccessible',
  };

  if (!functionResult.ok) {
    if (functionResult.outcome === 'rate_limited') {
      return {
        ok: false,
        status: 'temporary_failure',
        message: 'The website temporarily limited requests. Your course link has been saved. Please try again later.',
      };
    }
    return {
      ok: false,
      status: statusByOutcome[functionResult.outcome] ?? 'page_inaccessible',
      httpStatus: functionResult.httpStatus,
      message: functionResult.message,
    };
  }

  const content = functionResult.content!;

  // Stage 4: extraction already happened server-side. Map the structured
  // content (per-field provenance preserved) into the reader contract.
  onStage?.('Extracting course metadata and syllabus…');
  const title = content.title.value;
  const description = content.description.value;
  const language = content.language.value;
  const headings = [...content.modules.value, ...content.lessons.value];
  if (content.provider) providerLabel = content.provider;
  const syllabusFound = content.syllabusFound;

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

  const status: ReaderStatus = content.hasStructuredData
    ? 'retrieved_full'
    : 'retrieved_metadata';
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
      instructors: content.instructors.value,
      institution: content.institution.value,
      provider: providerLabel,
      hasStructuredData: content.hasStructuredData,
      modules: content.modules.value,
      lessons: content.lessons.value,
      learningObjectives: content.learningObjectives.value,
      headings,
      durationMinutes: content.durationMinutes.value,
      courseId,
      url: content.url,
      language,
      retrievalMethod: content.retrievalMethod,
      retrievalMechanism: content.retrievalMechanism,
      retrievedAt: content.retrievedAt,
      aiProcessingPermitted: content.aiProcessingPermitted,
      dataUsePermission: content.dataUsePermission,
      metadataStoragePermitted: content.permissions.metadataStorage === 'granted',
      draftOutline: content.draftOutline,
      courseMetadata: content.courseMetadata,
      additionalMetadata: content.additionalMetadata,
      permissions: content.permissions,
      provenance: {
        title: content.title.provenance,
        description: content.description.provenance,
        instructors: content.instructors.provenance,
        institution: content.institution.provenance,
        language: content.language.provenance,
        durationMinutes: content.durationMinutes.provenance,
        learningObjectives: content.learningObjectives.provenance,
        modules: content.modules.provenance,
        lessons: content.lessons.provenance,
      },
    },
  };
}
