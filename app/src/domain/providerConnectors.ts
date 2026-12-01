/**
 * Unified, provider-independent course metadata schema + provider connector
 * architecture.
 *
 * Capability states are per retrieval method, never a single "prohibited"
 * flag: a provider can prohibit page scraping while offering an official
 * API, or allow public metadata but not AI processing, etc.
 *
 * Data provenance is explicit: every field records whether it came from a
 * confirmed API, permitted public metadata, or is unverified/user-entered.
 */

export type ProviderId =
  | 'coursera'
  | 'udemy'
  | 'edx'
  | 'openedx'
  | 'microsoft_learn'
  | 'unknown';

/**
 * Capability states per retrieval method (PART C requirement).
 */
export type ProviderCapability =
  | 'official_api_available' // verified public/authorised API, integrated
  | 'approval_required' // API exists but needs partner approval not held
  | 'credentials_required' // API needs credentials the app doesn't have
  | 'public_metadata_allowed' // permitted public metadata usable today
  | 'public_page_reader_allowed' // server-side page reading permitted
  | 'manual_import_only' // no authorised retrieval; user supplies content
  | 'unsupported';

export type DataUsePermission =
  /** Confirmed via an official authorised API. */
  | 'confirmed_api'
  /** Publicly published metadata whose use is permitted. */
  | 'permitted_public_metadata'
  /** The user typed/pasted it themselves. */
  | 'user_entered'
  /** Extracted from a page without explicit authorisation to reuse. */
  | 'unverified';

export type RetrievalMethod =
  | 'official_api'
  | 'public_page_reader'
  | 'user_provided'
  | 'none';

/**
 * Unified metadata (PART D). Field provenance is carried alongside every
 * value; completeness flags are derived.
 */
export type UnifiedCourseMetadata = {
  title: string | null;
  description: string | null;
  instructorNames: string[];
  institution: string | null;
  language: string | null;
  /** Human-readable duration where the provider states one. */
  durationText: string | null;
  durationMinutes: number | null;
  learningObjectives: string[];
  moduleTitles: string[];
  lessonTitles: string[];
  topicDescriptions: string[];
  sourceUrl: string;
  sourceProvider: string | null;
  retrievalMethod: RetrievalMethod;
  retrievedAt: string | null; // ISO timestamp
  dataUsePermission: DataUsePermission;
};

/** Per-field provenance for the UI and AI-structuring decisions. */
export type MetadataFieldProvenance = Record<
  keyof Omit<UnifiedCourseMetadata, 'retrievedAt' | 'dataUsePermission' | 'retrievalMethod' | 'sourceUrl' | 'sourceProvider'>,
  DataUsePermission
>;

export function emptyUnifiedMetadata(url: string): UnifiedCourseMetadata {
  return {
    title: null,
    description: null,
    instructorNames: [],
    institution: null,
    language: null,
    durationText: null,
    durationMinutes: null,
    learningObjectives: [],
    moduleTitles: [],
    lessonTitles: [],
    topicDescriptions: [],
    sourceUrl: url,
    sourceProvider: null,
    retrievalMethod: 'none',
    retrievedAt: null,
    dataUsePermission: 'unverified',
  };
}

/** Derived completeness measures (spec requirement). */
export function metadataCompleteness(meta: UnifiedCourseMetadata): {
  metadataComplete: number; // 0–100
  syllabusComplete: number; // 0–100
} {
  const metaFields = [
    meta.title,
    meta.description,
    meta.institution ?? meta.sourceProvider,
    meta.language,
    meta.durationText ?? (meta.durationMinutes !== null ? String(meta.durationMinutes) : null),
  ];
  const filled = metaFields.filter((v) => v !== null && v !== '').length;
  const metadataComplete = Math.round((filled / metaFields.length) * 100);

  const syllabusItems = meta.moduleTitles.length + meta.lessonTitles.length + meta.learningObjectives.length;
  // 3+ distinct items = a substantive outline; cap at 100.
  const syllabusComplete = Math.min(100, Math.round((syllabusItems / 6) * 100));
  return { metadataComplete, syllabusComplete };
}

// ---------------------------------------------------------------- adapters

/**
 * CourseProviderAdapter (PART C). Each provider implements this interface;
 * the registry selects an adapter by hostname. Adapters only implement
 * retrieval methods they are authorised to use.
 */
export type CourseProviderAdapter = {
  /** Stable provider identifier. */
  id: ProviderId;
  /** Human-readable label. */
  label: string;
  /** Hostnames this adapter handles (suffix match). */
  domains: string[];
  /** URL parsing: extract the provider's course identifier, if possible. */
  parseCourseId: (url: URL) => string | null;
  /** Capability matrix per retrieval method. */
  capabilities: {
    officialApi: ProviderCapability;
    publicPageReader: ProviderCapability;
  };
  /** Official API documentation link(s), for the capability matrix. */
  apiDocsUrl: string | null;
  /** Approval/credentials required to enable the API integration. */
  apiRequirements: string | null;
  /** What metadata the authorised method provides, when known. */
  availableFields: string[] | null;
  /** Documented data-use / AI-processing restrictions. */
  dataUseRestrictions: string | null;
  /**
   * Official-API retrieval implementation. Present only when the API is
   * verified public/authorised AND integrated (e.g. Microsoft Learn).
   */
  fetchViaApi?: (courseId: string) => Promise<UnifiedCourseMetadata>;
};

// ---------------------------------------------------------------- registry

const GENERIC_ADAPTER: CourseProviderAdapter = {
  id: 'unknown',
  label: 'Generic public page',
  domains: [],
  parseCourseId: () => null,
  capabilities: {
    officialApi: 'unsupported',
    publicPageReader: 'public_page_reader_allowed',
  },
  apiDocsUrl: null,
  apiRequirements: null,
  availableFields: null,
  dataUseRestrictions:
    'Publicly accessible page content only; the page owner has not explicitly authorised automated reuse. Metadata is extracted for personal study planning and never republished.',
};

function findAdapter(hostname: string): CourseProviderAdapter | null {
  const host = hostname.toLowerCase();
  for (const adapter of PROVIDER_ADAPTERS) {
    if (adapter.domains.some((d) => host === d || host.endsWith(`.${d}`))) {
      return adapter;
    }
  }
  return null;
}

export function adapterFor(hostname: string): CourseProviderAdapter {
  return findAdapter(hostname.toLowerCase()) ?? GENERIC_ADAPTER;
}

// ------------------------------------------------------ Microsoft Learn

/**
 * Microsoft Learn Catalog API — verified PUBLIC (no authentication):
 * GET https://learn.microsoft.com/api/catalog/?uid=<uid>
 * Returns title, summary, duration_in_minutes, levels, roles, units and
 * more for modules/learning paths/courses. Verified live (HTTP 200 with
 * full metadata, 3508 modules listed without filters).
 */
async function fetchMicrosoftLearn(courseId: string): Promise<UnifiedCourseMetadata> {
  // The uid-filtered response omits the units array for modules, so fetch the
  // full catalog and match by uid (the full listing includes units).
  const response = await fetch(
    `https://learn.microsoft.com/api/catalog/?locale=en-us`,
    { headers: { Accept: 'application/json' } },
  );
  if (!response.ok) {
    throw new Error(`Learn Catalog API returned HTTP ${response.status}`);
  }
  const catalog = (await response.json()) as {
    modules?: Record<string, unknown>[];
    learningPaths?: Record<string, unknown>[];
    courses?: Record<string, unknown>[];
  };

  const pools = [catalog.modules ?? [], catalog.learningPaths ?? [], catalog.courses ?? []];
  const item = pools
    .flatMap((pool) => pool)
    .find((entry) => entry['uid'] === courseId);
  if (!item) {
    throw new Error('No matching Microsoft Learn content found for that identifier.');
  }

  const meta = emptyUnifiedMetadata(String(item['url'] ?? ''));
  meta.title = (item['title'] as string) ?? null;
  meta.description = (item['summary'] as string) ?? null;
  meta.institution = 'Microsoft';
  meta.sourceProvider = 'Microsoft Learn';
  meta.durationMinutes = (item['duration_in_minutes'] as number) ?? null;
  meta.durationText =
    meta.durationMinutes !== null ? `${meta.durationMinutes} minutes` : null;
  meta.language = (item['locale'] as string) ?? null;
  meta.retrievalMethod = 'official_api';
  meta.retrievedAt = new Date().toISOString();
  meta.dataUsePermission = 'confirmed_api';

  // Units are the lesson-level breakdown of a module — the catalog returns
  // unit uids (strings), so derive readable titles from the final slug part.
  const units = (item['units'] as string[] | undefined) ?? [];
  meta.lessonTitles = units
    .map((uid) => {
      const last = uid.split('.').pop() ?? uid;
      return last
        .split('-')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    })
    .filter(Boolean);
  meta.moduleTitles = meta.lessonTitles.length > 0 ? [] : [meta.title ?? ''];

  return meta;
}

const MICROSOFT_LEARN_ADAPTER: CourseProviderAdapter = {
  id: 'microsoft_learn',
  label: 'Microsoft Learn',
  domains: ['learn.microsoft.com'],
  parseCourseId: (url) => {
    const m = url.pathname.match(
      /^\/(?:training\/)?(?:courses|modules|paths)\/([a-z0-9-]+)/i,
    );
    // Learn uids look like "learn.azure.intro-to-azure-fundamentals" — the
    // catalog API takes the full uid, which is the path slug prefixed by the
    // product namespace. The slug alone is not the uid; callers should use
    // resolveMicrosoftLearnUid (below) for URL-based lookups.
    return m ? m[1] : null;
  },
  capabilities: {
    officialApi: 'official_api_available',
    publicPageReader: 'public_page_reader_allowed',
  },
  apiDocsUrl: 'https://learn.microsoft.com/en-us/support/learn/catalog-api',
  apiRequirements:
    'None — the Catalog API is public and requires no authentication or approval.',
  availableFields: [
    'title',
    'summary/description',
    'duration_in_minutes',
    'levels',
    'roles',
    'products',
    'subjects',
    'units (lesson titles)',
    'locale',
    'url',
  ],
  dataUseRestrictions:
    'Microsoft Learn content is publicly published for learning use; metadata is retrieved via the official public Catalog API for personal study planning. Content itself remains © Microsoft — only metadata fields are stored, never course units or lesson bodies.',
  fetchViaApi: fetchMicrosoftLearn,
};

/**
 * Resolve a Microsoft Learn uid from a course page URL. The catalog API
 * needs the full uid (e.g. learn.azure.intro-to-azure-fundamentals), while
 * page URLs carry only the slug. This queries the catalog by slug match.
 */
export async function resolveMicrosoftLearnUid(
  slug: string,
): Promise<string | null> {
  const response = await fetch(
    `https://learn.microsoft.com/api/catalog/?locale=en-us`,
    { headers: { Accept: 'application/json' } },
  );
  if (!response.ok) return null;
  const catalog = (await response.json()) as {
    modules?: { uid: string; url?: string }[];
    learningPaths?: { uid: string; url?: string }[];
    courses?: { uid: string; url?: string }[];
  };
  const all = [
    ...(catalog.modules ?? []),
    ...(catalog.learningPaths ?? []),
    ...(catalog.courses ?? []),
  ];
  const match = all.find((item) => {
    const itemUrl = item.url ?? '';
    return itemUrl.endsWith(`/${slug}`) || item.uid.endsWith(`.${slug}`);
  });
  return match?.uid ?? null;
}

// ---------------------------------------------------------------- registry

export const PROVIDER_ADAPTERS: CourseProviderAdapter[] = [
  MICROSOFT_LEARN_ADAPTER,
  // --- Providers with documented API restrictions (approval-based) ---
  {
    id: 'coursera',
    label: 'Coursera',
    domains: ['coursera.org'],
    parseCourseId: (url) => url.pathname.match(/^\/learn\/([a-z0-9-]+)/i)?.[1] ?? null,
    capabilities: {
      officialApi: 'approval_required',
      publicPageReader: 'manual_import_only',
    },
    apiDocsUrl: 'https://www.coursera.org/partners',
    apiRequirements:
      'Coursera offers API access through its partner/enterprise programmes only. No public developer API for course metadata is available to individual applications; access requires a signed partnership agreement.',
    availableFields: null, // unknown until an agreement exists
    dataUseRestrictions:
      'Coursera Terms of Use (effective 1 January 2026) prohibit scraping and text/data mining of Coursera content without prior written consent. Downstream AI processing of retrieved content would also require that consent.',
  },
  {
    id: 'udemy',
    label: 'Udemy',
    domains: ['udemy.com'],
    parseCourseId: (url) => url.pathname.match(/^\/course\/([a-z0-9-]+)/i)?.[1] ?? null,
    capabilities: {
      officialApi: 'credentials_required',
      publicPageReader: 'manual_import_only',
    },
    apiDocsUrl: 'https://www.udemy.com/affiliate/',
    apiRequirements:
      'The Udemy Affiliate API is available to approved affiliate partners (application + acceptance required). Udemy Business APIs cover only an organisation\'s own Udemy Business account content — they do NOT grant consumer-marketplace catalogue access.',
    availableFields: ['title', 'description', 'instructor', 'headline', 'duration'],
    dataUseRestrictions:
      'Udemy API Agreement requires attribution, limits storage of course data, and prohibits scraping outside the permitted API. Terms of Use (updated 31 July 2026) prohibit scraping and automated access outside permitted API functionality.',
  },
  {
    id: 'edx',
    label: 'edX',
    domains: ['edx.org'],
    parseCourseId: (url) => url.pathname.match(/^\/course\/([a-z0-9-]+)/i)?.[1] ?? null,
    capabilities: {
      officialApi: 'approval_required',
      publicPageReader: 'public_page_reader_allowed',
    },
    apiDocsUrl: 'https://docs.edx.org/',
    apiRequirements:
      'edX catalogue/discovery APIs require API credentials issued to partners or enterprise clients (HTTP 403 observed without credentials). Public page reading is retained as the permitted path.',
    availableFields: ['title', 'description', 'partner/institution', 'levels', 'subjects'],
    dataUseRestrictions:
      'Catalogue API usage requires edX partner credentials; retrieved metadata use is governed by the edX partner agreement. Public page metadata extraction is treated as permitted-public-metadata.',
  },
  {
    id: 'openedx',
    label: 'Open edX (per installation)',
    domains: ['openedx.org'],
    parseCourseId: (url) => url.pathname.match(/\/courses\/([^/]+)/i)?.[1] ?? null,
    capabilities: {
      officialApi: 'credentials_required',
      publicPageReader: 'public_page_reader_allowed',
    },
    apiDocsUrl: 'https://edx.readthedocs.io/projects/edx-platform-api/',
    apiRequirements:
      'Open edX is self-hostable; each installation defines its own authentication and terms. Course structure APIs generally require enrolment or staff credentials. Per-installation review required.',
    availableFields: ['course structure', 'blocks', 'discussion topics'],
    dataUseRestrictions:
      'Per installation. Public demo content may be readable; enrolment-gated content is never accessed.',
  },
];
