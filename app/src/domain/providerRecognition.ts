/**
 * Course URL provider recognition (no fetching).
 *
 * Recognises Udemy, Coursera and edX course URLs, extracts a stable course
 * identifier where the URL shape allows it, and rejects malformed/unsafe
 * URLs. Recognition NEVER fetches anything — retrieval stays prohibited for
 * Udemy/Coursera per their terms; edX likewise has no authorised public
 * metadata API for third-party apps, so recognition always leads to the
 * user-assisted import workflow.
 */
import { checkUrlPolicy } from './urlPolicy';

export type RecognisedProvider = 'udemy' | 'coursera' | 'edx';

export type ProviderRecognition = {
  ok: true;
  provider: RecognisedProvider;
  providerLabel: string;
  /** Original URL, canonicalised (tracking params stripped). */
  url: string;
  /** Stable course identifier where the URL shape allows it, else null. */
  courseId: string | null;
  /** Suggested slug-derived title (user-verifiable, never authoritative). */
  suggestedTitle: string | null;
};

export type ProviderRejection = {
  ok: false;
  /** Distinct outcome categories for accurate UI messaging. */
  outcome: 'invalid_url' | 'unsafe_url' | 'unsupported_provider';
  message: string;
};

export type RecognitionResult = ProviderRecognition | ProviderRejection;

export const PROVIDER_LABELS: Record<RecognisedProvider, string> = {
  udemy: 'Udemy',
  coursera: 'Coursera',
  edx: 'edX',
};

/**
 * Course-URL patterns per provider. Only public course-detail paths are
 * recognised — these expose a stable slug/identifier without authentication.
 */
const PROVIDER_PATTERNS: {
  provider: RecognisedProvider;
  domain: string;
  pattern: RegExp;
  idGroup: number;
}[] = [
  {
    provider: 'udemy',
    domain: 'udemy.com',
    pattern: /^\/course\/([a-z0-9-]+)\/?$/i,
    idGroup: 1,
  },
  {
    provider: 'coursera',
    domain: 'coursera.org',
    pattern: /^\/learn\/([a-z0-9-]+)\/?$/i,
    idGroup: 1,
  },
  {
    provider: 'edx',
    domain: 'edx.org',
    pattern: /^\/course\/([a-z0-9-]+)\/?$/i,
    idGroup: 1,
  },
];

function slugToTitle(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Recognise a course URL. Performs only local parsing — zero network
 * activity, no SSRF surface (no DNS resolution, no connection attempt).
 */
export function recogniseCourseUrl(rawUrl: string): RecognitionResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return {
      ok: false,
      outcome: 'invalid_url',
      message: 'Please enter a valid course URL.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      outcome: 'unsafe_url',
      message: 'Only http and https URLs can be saved as course references.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      outcome: 'unsafe_url',
      message: 'URLs containing usernames or passwords are not accepted.',
    };
  }

  const hostname = parsed.hostname.toLowerCase();

  // Unsupported provider: not one of the recognised course hosts.
  const candidate = PROVIDER_PATTERNS.find(
    (p) => hostname === p.domain || hostname.endsWith(`.${p.domain}`),
  );

  if (!candidate) {
    return {
      ok: false,
      outcome: 'unsupported_provider',
      message:
        'This course website is not currently supported for automatic metadata retrieval. You can still save the link and enter the course details manually.',
    };
  }

  // Apply the provider-policy gate for the recognised host (policy_restricted
  // for Udemy/Coursera; unknown-domain handling for others). This keeps the
  // no-fetch guarantee central in one place.
  const policy = checkUrlPolicy(rawUrl);
  if (policy.status === 'invalid_url') {
    return {
      ok: false,
      outcome: 'invalid_url',
      message: 'Please enter a valid course URL.',
    };
  }

  const pathMatch = parsed.pathname.match(candidate.pattern);
  const courseId = pathMatch ? pathMatch[candidate.idGroup] : null;

  return {
    ok: true,
    provider: candidate.provider,
    providerLabel: PROVIDER_LABELS[candidate.provider],
    url: policy.normalizedUrl ?? parsed.toString(),
    courseId,
    suggestedTitle: courseId ? slugToTitle(courseId) : null,
  };
}
