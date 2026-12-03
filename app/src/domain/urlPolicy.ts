/**
 * Local URL provider-policy gate (SPECIFICATION.md v1.5 §6.2).
 *
 * The policy decision happens BEFORE any network request is created.
 * There is no fetch path in this module by design: importing it must not
 * make any network activity possible.
 *
 * Restricted providers (Udemy, Coursera) and every unknown domain result
 * in no fetch. The MVP URL-fetch allowlist is empty.
 */

export type UrlPolicyStatus =
  | 'policy_restricted' // known-restricted provider: never fetch
  | 'unknown_domain' // not in the (empty) allowlist: default to no fetch
  | 'invalid_url'; // not a usable URL at all

export type UrlPolicyResult = {
  status: UrlPolicyStatus;
  fetchPerformed: false;
  extractionMethod: null;
  course: null;
  messageCode:
    | 'PROVIDER_AUTOMATED_ACCESS_RESTRICTED'
    | 'DOMAIN_NOT_APPROVED_FOR_RETRIEVAL'
    | 'INVALID_URL';
  message: string;
  normalizedUrl: string | null;
  domain: string | null;
};

/**
 * Domains whose terms prohibit automated access. Empty since Phase 5A:
 * provider gating moved to the server-side adapter capability registry
 * (publicPageReader), which blocks FutureLearn, edX and Udemy automated
 * retrieval pending authorisation while keeping link-saving and manual
 * workflows available. Add a domain here only when its terms prohibit
 * automated access outright.
 */
export const RESTRICTED_DOMAINS: readonly string[] = [];

/**
 * Approved domains for automated retrieval. Empty in this MVP:
 * a domain may only be added after the product owner checks its current
 * terms and access rules (spec §6.3 reserves server-side retrieval for
 * any future addition).
 */
export const APPROVED_DOMAINS: readonly string[] = [];

/** Tracking/coupon parameters removed when storing a URL as a reference. */
const STRIPPED_QUERY_PARAMS: readonly string[] = [
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'utm_id',
  'gclid',
  'fbclid',
  'mc_cid',
  'mc_eid',
  'couponCode',
  'couponCode1',
];

function stripTrackingParams(url: URL): string {
  const cleaned = new URL(url.toString());
  for (const key of STRIPPED_QUERY_PARAMS) {
    cleaned.searchParams.delete(key);
  }
  if (cleaned.searchParams.size === 0) {
    cleaned.search = '';
  }
  return cleaned.toString();
}

function restrictedMessage(domain: string): string {
  return `${domain} prohibits automated access in its terms of use. LearnFlow will not retrieve this page. You can save the link as a personal reference and enter the course details manually, paste text you are authorised to process, or import a document you have the rights to use.`;
}

const UNKNOWN_DOMAIN_MESSAGE =
  'LearnFlow does not automatically retrieve course pages in this version. You can save the link as a personal reference and enter the course details manually, paste text you are authorised to process, or import a document you have the rights to use.';

/**
 * Check a submitted course URL against the local provider policy.
 * This function performs zero network activity.
 */
export function checkUrlPolicy(rawUrl: string): UrlPolicyResult {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return {
      status: 'invalid_url',
      fetchPerformed: false,
      extractionMethod: null,
      course: null,
      messageCode: 'INVALID_URL',
      message: 'That does not look like a valid URL.',
      normalizedUrl: null,
      domain: null,
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      status: 'invalid_url',
      fetchPerformed: false,
      extractionMethod: null,
      course: null,
      messageCode: 'INVALID_URL',
      message: 'Only http and https URLs can be saved as references.',
      normalizedUrl: null,
      domain: null,
    };
  }

  // Reject credentials embedded in the URL — never store them.
  if (parsed.username || parsed.password) {
    return {
      status: 'invalid_url',
      fetchPerformed: false,
      extractionMethod: null,
      course: null,
      messageCode: 'INVALID_URL',
      message: 'URLs containing usernames or passwords are not accepted.',
      normalizedUrl: null,
      domain: null,
    };
  }

  const hostname = parsed.hostname.toLowerCase();

  const restricted = RESTRICTED_DOMAINS.find(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );

  if (restricted) {
    return {
      status: 'policy_restricted',
      fetchPerformed: false,
      extractionMethod: null,
      course: null,
      messageCode: 'PROVIDER_AUTOMATED_ACCESS_RESTRICTED',
      message: restrictedMessage(hostname),
      normalizedUrl: stripTrackingParams(parsed),
      domain: hostname,
    };
  }

  const approved = APPROVED_DOMAINS.find(
    (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
  );

  if (!approved) {
    return {
      status: 'unknown_domain',
      fetchPerformed: false,
      extractionMethod: null,
      course: null,
      messageCode: 'DOMAIN_NOT_APPROVED_FOR_RETRIEVAL',
      message: UNKNOWN_DOMAIN_MESSAGE,
      normalizedUrl: stripTrackingParams(parsed),
      domain: hostname,
    };
  }

  // The allowlist is empty in this MVP, so this branch is currently
  // unreachable; kept for the documented future extension only.
  return {
    status: 'unknown_domain',
    fetchPerformed: false,
    extractionMethod: null,
    course: null,
    messageCode: 'DOMAIN_NOT_APPROVED_FOR_RETRIEVAL',
    message: UNKNOWN_DOMAIN_MESSAGE,
    normalizedUrl: stripTrackingParams(parsed),
    domain: hostname,
  };
}
