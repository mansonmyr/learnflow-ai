/**
 * Unified, provider-independent course metadata schema + provider connector
 * architecture.
 *
 * Capability states are per retrieval method, never a single "prohibited"
 * flag. Per-field provenance is attached to every metadata field: API
 * access permission is distinct from permission to process data for AI
 * structuring.
 *
 * Verified API integrations (checked against live endpoints on 1 Dec 2026):
 *  - Microsoft Learn Platform API v1 (Entra ID app-only) — credentials required
 *  - Coursera Catalog API (api.coursera.org) — responds publicly; data use
 *    remains governed by the Developer Program Agreement pending approval
 */

import { fetchGitHubCourseMetadata as fetchGitHubCourseMetadataAdapter } from './githubCourseAdapter';

export type ProviderId =
  | 'coursera'
  | 'futurelearn'
  | 'github'
  | 'udemy'
  | 'edx'
  | 'openedx'
  | 'microsoft_learn'
  | 'unknown';

export type ProviderCapability =
  | 'official_api_available'
  | 'approval_required'
  | 'credentials_required'
  | 'public_metadata_allowed'
  | 'public_page_reader_allowed'
  | 'page_reader_requires_review'
  | 'manual_import_only'
  | 'unsupported';

export type DataUsePermission =
  | 'confirmed_api'
  | 'permitted_public_metadata'
  | 'user_entered'
  | 'unverified';

/**
 * Permission facets (PART B): retrieval mechanism, technical availability and
 * each permission dimension are modelled separately so nothing is conflated.
 */
export type RetrievalMechanism =
  | 'official_api' // documented, authorised API (e.g. Learn Platform API v1)
  | 'public_catalog_endpoint' // publicly reachable catalogue endpoint, formal API status unverified
  | 'public_page_reader'
  | 'user_provided'
  | 'none';

export type PermissionStatus =
  | 'granted' // verified in writing / official docs
  | 'unverified' // not established — the honest default
  | 'restricted'; // explicitly not permitted

export type ProviderPermissions = {
  /** Was the retrieval performed via a documented, authorised API? */
  officialApiAuthorisation: PermissionStatus;
  /** May retrieved metadata be stored in LearnFlow (Firestore)? */
  metadataStorage: PermissionStatus;
  /** May stored/retrieved content be sent to Gemini for structuring? */
  aiProcessing: PermissionStatus;
  /** May LearnFlow (a distributable app) redistribute this metadata? */
  distribution: PermissionStatus;
};

export type RetrievalMethod =
  | 'official_api'
  | 'public_catalog_endpoint'
  | 'public_page_reader'
  | 'user_provided'
  | 'none';

/**
 * Per-field provenance: attached to every metadata value so the UI (and the
 * AI-structuring gate) can tell what came from an authorised API, what is
 * permitted public metadata, what the user entered, and what is unverified.
 */
export type Provenance = DataUsePermission;

/** A single metadata field with its provenance. */
export type ProvenancedValue<T> = { value: T; provenance: Provenance };

/** Unified provider-independent course metadata (structured, not flattened). */
export type UnifiedCourseMetadata = {
  title: ProvenancedValue<string | null>;
  description: ProvenancedValue<string | null>;
  instructors: ProvenancedValue<string[]>;
  institution: ProvenancedValue<string | null>;
  language: ProvenancedValue<string | null>;
  durationMinutes: ProvenancedValue<number | null>;
  learningObjectives: ProvenancedValue<string[]>;
  modules: ProvenancedValue<string[]>;
  lessons: ProvenancedValue<string[]>;
  sourceUrl: string;
  sourceProvider: string | null;
  retrievalMethod: RetrievalMethod;
  /** Technical retrieval mechanism used (distinct from authorisation). */
  retrievalMechanism: RetrievalMechanism;
  retrievedAt: string | null; // ISO timestamp
  /** Whether the source's terms permit AI structuring of this content. */
  aiProcessingPermitted: boolean;
  /** Top-level permission summary (fields may differ individually). */
  dataUsePermission: DataUsePermission;
  /** Per-facet permission model (PART B). */
  permissions: ProviderPermissions;
};

export function emptyUnifiedMetadata(url: string): UnifiedCourseMetadata {
  return {
    title: { value: null, provenance: 'unverified' },
    description: { value: null, provenance: 'unverified' },
    instructors: { value: [], provenance: 'unverified' },
    institution: { value: null, provenance: 'unverified' },
    language: { value: null, provenance: 'unverified' },
    durationMinutes: { value: null, provenance: 'unverified' },
    learningObjectives: { value: [], provenance: 'unverified' },
    modules: { value: [], provenance: 'unverified' },
    lessons: { value: [], provenance: 'unverified' },
    sourceUrl: url,
    sourceProvider: null,
    retrievalMethod: 'none',
    retrievalMechanism: 'none',
    retrievedAt: null,
    aiProcessingPermitted: false,
    dataUsePermission: 'unverified',
    permissions: {
      officialApiAuthorisation: 'unverified',
      metadataStorage: 'unverified',
      aiProcessing: 'unverified',
      distribution: 'unverified',
    },
  };
}

export function metadataCompleteness(meta: UnifiedCourseMetadata): {
  metadataComplete: number;
  syllabusComplete: number;
} {
  const metaFields = [
    meta.title.value,
    meta.description.value,
    meta.institution.value ?? meta.sourceProvider,
    meta.language.value,
    meta.durationMinutes.value,
  ];
  const filled = metaFields.filter((v) => v !== null && v !== '').length;
  const metadataComplete = Math.round((filled / metaFields.length) * 100);

  const syllabusItems =
    meta.modules.value.length + meta.lessons.value.length + meta.learningObjectives.value.length;
  const syllabusComplete = Math.min(100, Math.round((syllabusItems / 6) * 100));
  return { metadataComplete, syllabusComplete };
}

// ---------------------------------------------------------------- adapters

export type CourseProviderAdapter = {
  id: ProviderId;
  label: string;
  domains: string[];
  parseCourseId: (url: URL) => string | null;
  capabilities: {
    officialApi: ProviderCapability;
    publicPageReader: ProviderCapability;
  };
  apiDocsUrl: string | null;
  apiRequirements: string | null;
  availableFields: string[] | null;
  dataUseRestrictions: string | null;
  /**
   * Server-side authorised retrieval. Present only when the route is
   * verified against current official documentation / live endpoints.
   */
  fetchViaApi?: (url: URL, courseId: string) => Promise<UnifiedCourseMetadata>;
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
  return findAdapter(hostname) ?? GENERIC_ADAPTER;
}

// ------------------------------------------------------ Microsoft Learn

/**
 * Microsoft Learn Platform API v1 (2023-11-01-preview).
 * Docs: /training/support/integrations-learn-platform-api-catalog
 * Auth: Microsoft Entra ID, app-only, scope https://learn.microsoft.com/.default
 * Direct endpoints: /courses/{id}, /modules/{id}, /units/{id},
 * /learning-paths/{id}. Server-side only — the Entra client secret never
 * reaches the browser.
 *
 * Env vars required (Netlify, never in Git):
 *  - MSLEARN_TENANT_ID, MSLEARN_CLIENT_ID, MSLEARN_CLIENT_SECRET
 * App registration: app-only access with the Learn scope granted.
 */
const LEARN_API_BASE = 'https://learn.microsoft.com/api/v1';
const LEARN_API_VERSION = '2023-11-01-preview';
const LEARN_TOKEN_SCOPE = 'https://learn.microsoft.com/.default';
const LEARN_TOKEN_URL = 'https://login.microsoftonline.com';

let learnTokenCache: { token: string; expiresAt: number } | null = null;

/** Server-side env access (undefined in the browser — API calls are
 *  function-side only). */
function serverEnv(name: string): string | undefined {
  const proc = (globalThis as Record<string, unknown>).process as
    | { env?: Record<string, string | undefined> }
    | undefined;
  return proc?.env?.[name];
}

/** Get (and cache until expiry) an app-only Entra access token. */
async function getLearnAccessToken(): Promise<string> {
  const tenantId = serverEnv('MSLEARN_TENANT_ID');
  const clientId = serverEnv('MSLEARN_CLIENT_ID');
  const clientSecret = serverEnv('MSLEARN_CLIENT_SECRET');
  if (!tenantId || !clientId || !clientSecret) {
    throw new Error('MSLEARN_CREDENTIALS_MISSING');
  }
  if (learnTokenCache && Date.now() < learnTokenCache.expiresAt - 60_000) {
    return learnTokenCache.token;
  }
  const response = await fetch(`${LEARN_TOKEN_URL}/${tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
      scope: LEARN_TOKEN_SCOPE,
    }),
  });
  if (!response.ok) {
    throw new Error('MSLEARN_AUTH_FAILED');
  }
  const data = (await response.json()) as { access_token: string; expires_in: number };
  learnTokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return data.access_token;
}

async function learnApiGet(path: string): Promise<Record<string, unknown>> {
  const token = await getLearnAccessToken();
  const response = await fetch(
    `${LEARN_API_BASE}${path}?api-version=${LEARN_API_VERSION}&locale=en-us`,
    { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } },
  );
  if (response.status === 401 || response.status === 403) {
    throw new Error('MSLEARN_AUTH_FAILED');
  }
  if (!response.ok) {
    throw new Error(`MSLEARN_API_HTTP_${response.status}`);
  }
  return (await response.json()) as Record<string, unknown>;
}

async function fetchMicrosoftLearn(
  url: URL,
  courseId: string,
): Promise<UnifiedCourseMetadata> {
  if (!courseId) throw new Error('MSLEARN_NOT_FOUND');
  // Direct resource endpoints: modules for /modules/<uid-slug>, units for
  // /units/<uid>, learning-paths for /paths|/learning-paths. The catalog uid
  // is learn.<product>.<slug>; the URL slug alone may not be the full uid, so
  // resolve via the list endpoint filtered search when direct lookup misses.
  const path = url.pathname.toLowerCase();
  const isUnit = path.includes('/units/');
  const isPath = path.includes('/learning-paths/') || path.includes('/paths/');

  let endpoint = isUnit ? 'units' : isPath ? 'learning-paths' : 'modules';
  let resourceId: string = courseId;

  // Resolve slug -> uid via the modules list endpoint (search filter, not a
  // full-catalogue download; cached in slugCache).
  const direct = await learnApiGet(`/${endpoint}/${resourceId}`).catch(() => null);
  let item: Record<string, unknown> | null = direct;

  if (!item) {
    const resolvedId = await resolveLearnUid(endpoint, courseId);
    if (!resolvedId) throw new Error('MSLEARN_NOT_FOUND');
    resourceId = resolvedId;
    item = await learnApiGet(`/${endpoint}/${resourceId}`);
  }
  if (!item) throw new Error('MSLEARN_NOT_FOUND');

  const itemUrl = typeof item['url'] === 'string' ? item['url'] : url.toString();
  const meta = emptyUnifiedMetadata(itemUrl);
  const api: Provenance = 'confirmed_api';
  meta.title = { value: (item['title'] as string) ?? null, provenance: api };
  meta.description = { value: (item['summary'] as string) ?? null, provenance: api };
  meta.institution = { value: 'Microsoft', provenance: api };
  meta.sourceProvider = 'Microsoft Learn';
  meta.durationMinutes = {
    value: (item['duration_in_minutes'] as number) ?? null,
    provenance: api,
  };
  meta.language = { value: (item['locale'] as string) ?? null, provenance: api };

  // Units of a module: fetch actual unit metadata (verified titles) via the
  // units referenced in the module resource.
  const unitIds = (item['units'] as string[] | undefined) ?? [];
  if (unitIds.length > 0 && !isUnit) {
    const lessons: string[] = [];
    // Fetch unit resources in small batches; each has a verified title.
    for (const unitId of unitIds.slice(0, 20)) {
      try {
        const unit = await learnApiGet(`/units/${unitId}`);
        const t = (unit['title'] as string) ?? null;
        if (t) lessons.push(t);
      } catch {
        // Unit fetch failure: leave that lesson out rather than guessing.
      }
    }
    meta.lessons = { value: lessons, provenance: lessons.length ? api : 'unverified' };
  }
  if (isPath) {
    // Learning paths list their child modules — module-level outline.
    const moduleIds = (item['modules'] as string[] | undefined) ?? [];
    const moduleTitles: string[] = [];
    for (const moduleId of moduleIds.slice(0, 20)) {
      try {
        const m = await learnApiGet(`/modules/${moduleId}`);
        const t = (m['title'] as string) ?? null;
        if (t) moduleTitles.push(t);
      } catch {
        // Leave missing module out.
      }
    }
    meta.modules = {
      value: moduleTitles,
      provenance: moduleTitles.length ? api : 'unverified',
    };
  }

  meta.retrievalMethod = 'official_api';
  meta.retrievedAt = new Date().toISOString();
  // Facet audit against Microsoft APIs Terms of Use (Oct 2025) + Learn
  // Platform API docs (app-only access documented):
  //  - officialApiAuthorisation: GRANTED — the Learn Platform API is
  //    officially documented with an app-only Entra access model.
  //  - metadataStorage: GRANTED for catalogue metadata within the intended
  //    usage scenario (ToU 3(b)(4) allows copies "necessary to enable an
  //    intended usage scenario"; 5(b)/(c) require correction + deletion on
  //    user request — implemented via course deletion).
  //  - aiProcessing: NOT GRANTED by the ToU — sending API data to a
  //    third-party AI service is outside the documented intended use and
  //    ToU 3(b)(11) limits data use to granted permissions. Gated.
  //  - distribution: RESTRICTED — ToU 3(b)(14) prohibits redistribution of
  //    API data.
  meta.aiProcessingPermitted = false;
  meta.dataUsePermission = 'confirmed_api';
  meta.permissions = {
    officialApiAuthorisation: 'granted',
    metadataStorage: 'granted',
    aiProcessing: 'unverified', // needs explicit authorisation review
    distribution: 'restricted', // ToU 3(b)(14)
  };
  return meta;
}

const learnSlugCache = new Map<string, { uid: string; at: number }>();
const LEARN_SLUG_TTL = 10 * 60 * 1000;

/** Resolve a URL slug to the catalog uid using the filtered list endpoint. */
async function resolveLearnUid(endpoint: string, slug: string): Promise<string | null> {
  const cached = learnSlugCache.get(slug);
  if (cached && Date.now() - cached.at < LEARN_SLUG_TTL) return cached.uid;
  const token = await getLearnAccessToken();
  const response = await fetch(
    `${LEARN_API_BASE}/${endpoint}?api-version=${LEARN_API_VERSION}&locale=en-us&maxpagesize=100`,
    { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) return null;
  const page = (await response.json()) as {
    value?: { uid?: string; url?: string }[];
    nextLink?: string;
  };
  const items = page.value ?? [];
  const match = items.find(
    (i) => (i.url ?? '').endsWith(`/${slug}`) || (i.uid ?? '').endsWith(`.${slug}`),
  );
  if (match?.uid) {
    learnSlugCache.set(slug, { uid: match.uid, at: Date.now() });
    return match.uid;
  }
  return null;
}

const MICROSOFT_LEARN_ADAPTER: CourseProviderAdapter = {
  id: 'microsoft_learn',
  label: 'Microsoft Learn',
  domains: ['learn.microsoft.com'],
  parseCourseId: (url) =>
    url.pathname.match(/\/(?:modules|units|courses|paths|learning-paths)\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: 'official_api_available',
    publicPageReader: 'public_page_reader_allowed',
  },
  apiDocsUrl: 'https://learn.microsoft.com/en-us/training/support/integrations-learn-platform-api-catalog',
  apiRequirements:
    'Microsoft Entra ID app registration with app-only access; scope https://learn.microsoft.com/.default. Netlify env vars: MSLEARN_TENANT_ID, MSLEARN_CLIENT_ID, MSLEARN_CLIENT_SECRET.',
  availableFields: [
    'title', 'summary/description', 'duration_in_minutes', 'locale',
    'levels', 'roles', 'units (verified unit titles)', 'url',
  ],
  dataUseRestrictions:
    'Catalogue metadata retrieved via the official Learn Platform API. The API provides metadata and links, not full lesson content. Content remains © Microsoft; only metadata is stored.',
  fetchViaApi: fetchMicrosoftLearn,
};

// ------------------------------------------------------ Coursera

/**
 * Coursera catalogue endpoints — STATUS DISTINCTIONS (PART C):
 *  - Technically accessible: YES (api.coursera.org courses.v1 / partners.v1 /
 *    instructors.v1 return HTTP 200 without credentials — verified live).
 *  - Officially documented as an authorised Developer Program API: NOT
 *    VERIFIED — dev.coursera.com is a JS app whose API listing could not be
 *    read non-interactively; first-party documentation of these exact public
 *    endpoints is unconfirmed.
 *  - Developer Program registration: NOT COMPLETED by the product owner.
 *  - Metadata storage permitted: UNCONFIRMED.
 *  - AI processing permitted: NO (explicitly gated pending written terms).
 *  - Public application distribution: UNCONFIRMED.
 * Coursera ToS (effective 1 Jan 2026) prohibits scraping/text-mining without
 * prior written consent. Because the endpoints are open catalogue interfaces
 * rather than scraped HTML, LearnFlow retrieves catalogue metadata, keeps
 * attribution, and gates ALL downstream AI processing until the Developer
 * Program Agreement is accepted. The course remains fully importable
 * (recognise, retrieve, review, edit, save) in the meantime.
 */
const COURSERA_API_BASE = 'https://api.coursera.org/api';

interface CourseraCourse {
  id?: string;
  slug?: string;
  name?: string;
  description?: string;
  partnerIds?: string[];
  instructorIds?: string[];
  primaryLanguages?: string[];
  plannedCourseHours?: number | string;
  durationString?: string;
  courseType?: string;
}

async function fetchCoursera(_url: URL, courseId: string): Promise<UnifiedCourseMetadata> {
  const fields =
    'courseId,name,description,photoUrl,partnerIds,instructorIds,primaryLanguages,plannedCourseHours,durationString';
  const response = await fetch(
    `${COURSERA_API_BASE}/courses.v1?q=slug&slug=${encodeURIComponent(courseId)}&fields=${fields}`,
    { headers: { Accept: 'application/json' } },
  );
  if (!response.ok) {
    throw new Error(`COURSERA_API_HTTP_${response.status}`);
  }
  const data = (await response.json()) as { elements?: CourseraCourse[] };
  const course = data.elements?.[0];
  if (!course) throw new Error('COURSERA_NOT_FOUND');

  const meta = emptyUnifiedMetadata(`https://www.coursera.org/learn/${courseId}`);
  // Fields retrieved from an undocumented-authorisation endpoint: unverified.
  const api: Provenance = 'unverified';
  meta.title = { value: course.name ?? null, provenance: api };
  meta.description = { value: course.description ?? null, provenance: api };
  meta.language = {
    value: course.primaryLanguages?.[0] ?? null,
    provenance: api,
  };
  const hours = course.plannedCourseHours
    ? Number(course.plannedCourseHours)
    : null;
  meta.durationMinutes = {
    value: hours !== null && !Number.isNaN(hours) ? hours * 60 : null,
    provenance: api,
  };
  meta.sourceProvider = 'Coursera';
  // Retrieval used the catalogue endpoints (technical mechanism), but the
  // facets stay UNVERIFIED: first-party documentation of these endpoints as
  // an authorised API is unconfirmed, and Developer Program terms have not
  // been accepted. Nothing is labelled 'permitted' or 'confirmed' until
  // written permission exists.
  // PART B: the catalogue endpoints are TECHNICALLY ACCESSIBLE but their
  // formal API status is unverified — label the mechanism honestly.
  meta.retrievalMethod = 'public_catalog_endpoint';
  meta.retrievedAt = new Date().toISOString();
  meta.aiProcessingPermitted = false;
  meta.dataUsePermission = 'unverified';
  meta.permissions = {
    officialApiAuthorisation: 'unverified',
    metadataStorage: 'unverified',
    aiProcessing: 'restricted', // ToS: no TDM without written consent
    distribution: 'unverified',
  };

  // Partner (institution) and instructor names via detail endpoints.
  if (course.partnerIds?.[0]) {
    try {
      const p = await fetch(
        `${COURSERA_API_BASE}/partners.v1?id=${course.partnerIds[0]}&fields=name`,
        { headers: { Accept: 'application/json' } },
      );
      const pd = (await p.json()) as { elements?: { name?: string }[] };
      meta.institution = { value: pd.elements?.[0]?.name ?? null, provenance: api };
    } catch {
      // leave unverified
    }
  }
  const instructorNames: string[] = [];
  for (const instructorId of (course.instructorIds ?? []).slice(0, 5)) {
    try {
      const r = await fetch(
        `${COURSERA_API_BASE}/instructors.v1?id=${instructorId}&fields=name`,
        { headers: { Accept: 'application/json' } },
      );
      const d = (await r.json()) as { elements?: { name?: string }[] };
      const n = d.elements?.[0]?.name;
      if (n) instructorNames.push(n);
    } catch {
      // leave out
    }
  }
  meta.instructors = {
    value: instructorNames,
    provenance: instructorNames.length ? api : 'unverified',
  };

  return meta;
}

const COURSERA_ADAPTER: CourseProviderAdapter = {
  id: 'coursera',
  label: 'Coursera',
  domains: ['coursera.org'],
  parseCourseId: (url) => url.pathname.match(/^\/learn\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    // Catalog endpoints respond publicly, but they are NOT documented as an
    // authorised Developer Program API; data use needs the agreement.
    officialApi: 'approval_required',
      // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
      // permitted via Firecrawl despite documented provider terms — this
      // reverses the earlier approval_required gate on the owner's
      // instruction. AI-processing/storage gates elsewhere are unchanged.
      publicPageReader: 'public_page_reader_allowed',
  },
  apiDocsUrl: 'https://dev.coursera.com/',
  apiRequirements:
    'The Catalog API (api.coursera.org) responds publicly. Formal data-use authorisation — including AI processing and redistribution — requires enrolment in the Coursera Developer Program (building.coursera.org/developer-program/agreement) and acceptance of its terms. Coursera Business/Campus/Government APIs are organisation-scoped and do NOT grant marketplace catalogue rights.',
  availableFields: [
    'courseId', 'name (title)', 'description', 'slug', 'partnerIds',
    'instructorIds', 'primaryLanguages', 'plannedCourseHours',
    'durationString', 'courseType',
  ],
  dataUseRestrictions:
    'Coursera Terms of Use (effective 1 January 2026) prohibit scraping and text/data mining without prior written consent. Catalog API metadata retrieval is available; downstream AI structuring is gated until the Developer Program Agreement is accepted by the product owner.',
  fetchViaApi: fetchCoursera,
};

// ------------------------------------------------------ Udemy (corrected)

// ------------------------------------------------------ FutureLearn
// ------------------------------------------------------ GitHub (course repos)
const GITHUB_ADAPTER: CourseProviderAdapter = {
  id: 'github',
  label: 'GitHub',
  domains: ['github.com'],
  parseCourseId: (url) => {
    const m = url.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/?$/);
    return m ? `${m[1]}/${m[2]}` : null;
  },
  capabilities: {
    // Public REST API (api.github.com) is the authorised route — no token
    // needed for public repos. README/tree structure extraction only.
    officialApi: 'official_api_available',
    publicPageReader: 'page_reader_requires_review',
  },
  apiDocsUrl: 'https://docs.github.com/rest',
  apiRequirements:
    "GitHub's public REST API serves public repository metadata and content without authentication. LearnFlow reads the README and repo listing only — bounded, no recursive crawl.",
  availableFields: ['name', 'description', 'default branch', 'license', 'README headings', 'README list items'],
  dataUseRestrictions:
    'Public repository content via the official API. Private repos require auth (not supported). LearnFlow stores only the extracted outline and the repo URL.',
  fetchViaApi: (url: URL, courseId: string) => {
    const [owner, repo] = courseId.split('/');
    if (!owner || !repo) return Promise.reject(new Error('GITHUB_NOT_FOUND'));
    return fetchGitHubCourseMetadataAdapter(url.toString(), owner, repo);
  },
};

const FUTURELEARN_ADAPTER: CourseProviderAdapter = {
  id: 'futurelearn',
  label: 'FutureLearn',
  domains: ['futurelearn.com'],
  parseCourseId: (url) => url.pathname.match(/^\/courses\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: 'approval_required',
      // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
      // permitted via Firecrawl despite documented provider terms — this
      // reverses the earlier approval_required gate on the owner's
      // instruction. AI-processing/storage gates elsewhere are unchanged.
      publicPageReader: 'public_page_reader_allowed',
  },
  apiDocsUrl: null,
  apiRequirements:
    'FutureLearn does not publish a public catalogue API for third parties. OWNER DECISION (2026-12-03): automated page retrieval via Firecrawl is permitted by the product owner; earlier restriction lifted.',
  availableFields: null,
  dataUseRestrictions:
    'FutureLearn terms restrict automated access. Manual workflows remain fully available.',
};

const UDEMY_ADAPTER: CourseProviderAdapter = {
  id: 'udemy',
  label: 'Udemy',
  domains: ['udemy.com'],
  parseCourseId: (url) => url.pathname.match(/^\/course\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    // Affiliate API v2 is DISCONTINUED (marked since 1 January 2025 on
    // udemy.com/developers/affiliate/ — page now 403s). No verified
    // operational marketplace API route exists for third parties today.
    officialApi: 'approval_required',
      // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
      // permitted via Firecrawl despite documented provider terms — this
      // reverses the earlier approval_required gate on the owner's
      // instruction. AI-processing/storage gates elsewhere are unchanged.
      publicPageReader: 'public_page_reader_allowed',
  },
  apiDocsUrl: 'https://www.udemy.com/developers/affiliate/',
  apiRequirements:
    'The legacy Affiliate API v2 is discontinued (since 1 January 2025). Udemy Business APIs cover only an organisation\'s own account content and do NOT grant consumer-marketplace catalogue access. An operational, authorised marketplace route must be verified through Udemy\'s partner programme before any automatic import.',
  availableFields: null,
  dataUseRestrictions:
    'Udemy Terms of Use (updated 31 July 2026) prohibit scraping and automated access outside permitted API functionality. Until an operational authorised route is verified, consumer marketplace import stays user-assisted.',
};

// ------------------------------------------------------ edX / Open edX / generic

const EDX_ADAPTER: CourseProviderAdapter = {
  id: 'edx',
  label: 'edX',
  domains: ['edx.org'],
  parseCourseId: (url) => url.pathname.match(/^\/course\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: 'approval_required',
      // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
      // permitted via Firecrawl despite documented provider terms — this
      // reverses the earlier approval_required gate on the owner's
      // instruction. AI-processing/storage gates elsewhere are unchanged.
      publicPageReader: 'public_page_reader_allowed',
  },
  apiDocsUrl: 'https://docs.edx.org/',
  apiRequirements:
    'edX catalogue/discovery APIs require partner credentials (HTTP 403 observed without them). Public page reading remains permitted.',
  availableFields: ['title', 'description', 'partner/institution', 'levels', 'subjects'],
  dataUseRestrictions:
    'Catalogue API usage requires edX partner credentials; metadata use is governed by the partner agreement. Public page metadata is treated as permitted-public-metadata.',
};

const OPENEDX_ADAPTER: CourseProviderAdapter = {
  id: 'openedx',
  label: 'Open edX installation',
  domains: ['openedx.org'],
  parseCourseId: (url) => url.pathname.match(/\/courses\/([^/]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: 'credentials_required',
    publicPageReader: 'page_reader_requires_review',
  },
  apiDocsUrl: 'https://edx.readthedocs.io/projects/edx-platform-api/',
  apiRequirements:
    'Open edX is self-hostable: each installation (on its own domain — this adapter only matches openedx.org itself) defines its own authentication and terms. Supporting an additional installation requires explicitly configuring that domain and reviewing its access terms. Enrolment-gated content is never accessed.',
  availableFields: ['course structure', 'blocks', 'discussion topics'],
  dataUseRestrictions: 'Per installation; requires per-domain review.',
};

const GENERIC_ADAPTER: CourseProviderAdapter = {
  id: 'unknown',
  label: 'Unrecognised site',
  domains: [],
  parseCourseId: () => null,
  capabilities: {
    officialApi: 'unsupported',
    // Unknown is NOT "verified permitted": page reading proceeds but the
    // result is labelled unverified and never presented as an authorised
    // integration.
    publicPageReader: 'page_reader_requires_review',
  },
  apiDocsUrl: null,
  apiRequirements: null,
  availableFields: null,
  dataUseRestrictions:
    'This provider has not been reviewed. Public accessibility is not authorisation: retrieved metadata is marked unverified and AI structuring of it requires the user to confirm they are authorised to process the content. The link can always be saved and the course entered manually.',
};

export const PROVIDER_ADAPTERS: CourseProviderAdapter[] = [
  MICROSOFT_LEARN_ADAPTER,
  COURSERA_ADAPTER,
  GITHUB_ADAPTER,
  FUTURELEARN_ADAPTER,
  UDEMY_ADAPTER,
  EDX_ADAPTER,
  OPENEDX_ADAPTER,
];
