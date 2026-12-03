// web-research.mts
import { getAppCheck as getAppCheck2 } from "firebase-admin/app-check";
import { getAuth as getAuth2 } from "firebase-admin/auth";
import { initializeApp as initializeApp2, cert as cert2, getApps as getApps2 } from "firebase-admin/app";

// read-course-page.mts
import {
  initializeApp,
  cert,
  getApps
} from "firebase-admin/app";
import { getAppCheck } from "firebase-admin/app-check";
import { getAuth } from "firebase-admin/auth";

// githubCourseAdapter.ts
async function fetchRepoInfo(owner, repo, fetchFn = fetch) {
  const data = await fetchViaGitHubRest(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    fetchFn
  );
  return {
    name: data.name ?? null,
    description: data.description ?? null,
    defaultBranch: data.default_branch || "main",
    license: data.license?.spdx_id ?? null
  };
}
async function fetchRepoReadme(owner, repo, fetchFn = fetch) {
  return fetchViaGitHubRestRaw(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`,
    fetchFn
  );
}
async function fetchGitHubCourseMetadata(repoUrl, owner, repo, fetchFn = fetch) {
  const meta = emptyUnifiedMetadata(`https://github.com/${owner}/${repo}`);
  const info = await fetchRepoInfo(owner, repo, fetchFn);
  const readme = await fetchRepoReadme(owner, repo, fetchFn);
  if (info.name) {
    meta.title = { value: info.name.replace(/[-_]/g, " ").trim(), provenance: "confirmed_api" };
  }
  if (info.description) {
    meta.description = { value: info.description.slice(0, 500), provenance: "confirmed_api" };
  }
  if (info.license && info.license !== "NOASSERTION") {
  }
  meta.modules = { value: extractReadmeModules(readme), provenance: readme ? "confirmed_api" : "unverified" };
  meta.lessons = { value: extractReadmeLessons(readme), provenance: readme ? "confirmed_api" : "unverified" };
  meta.retrievalMethod = "official_api";
  meta.retrievalMechanism = "official_api";
  meta.retrievedAt = (/* @__PURE__ */ new Date()).toISOString();
  meta.sourceProvider = "GitHub";
  meta.permissions = {
    officialApiAuthorisation: "granted",
    metadataStorage: "unverified",
    aiProcessing: "unverified",
    distribution: "unverified"
  };
  meta.dataUsePermission = meta.modules.value.length > 0 ? "confirmed_api" : "unverified";
  meta.aiProcessingPermitted = false;
  return meta;
}
function extractReadmeModules(readme) {
  const out = [];
  for (const raw of readme.split(/\r?\n/)) {
    const m = raw.match(/^##\s+(?!#+)(.{3,120})$/);
    if (!m) continue;
    const text = m[1].replace(/[#*`]/g, "").trim();
    if (!text || /^what'?s new|installation|contributing|license|acknowledg|table of contents|visual preview|table of content/i.test(text)) continue;
    if (/^[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}\u{200D}]/u.test(text)) continue;
    out.push(text);
    if (out.length >= 20) break;
  }
  return out;
}
function extractReadmeLessons(readme) {
  const out = [];
  for (const raw of readme.split(/\r?\n/)) {
    if (!/^\s*[-*+]\s+/.test(raw)) continue;
    const text = raw.replace(/^\s*[-*+]\s+/, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*`_]/g, "").trim();
    if (text.length < 6 || text.length > 150) continue;
    if (/^!?\[|shields\.io|badge/i.test(text)) continue;
    if (/^[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}\u{200D}]/u.test(text)) continue;
    if (/\b(breakdown|update|new section)\b.*\b(august|july|june|202[0-9])\b/i.test(text)) continue;
    out.push(text);
    if (out.length >= 40) break;
  }
  return out;
}
async function ghRequest(path, accept, fetchFn) {
  const response = await fetchFn(`https://api.github.com${path}`, {
    headers: {
      Accept: accept,
      "User-Agent": "LearnFlowCourseReader/1.0"
    },
    signal: AbortSignal.timeout(1e4)
  });
  return response;
}
async function fetchViaGitHubRest(path, fetchFn = fetch) {
  const res = await ghRequest(path, "application/vnd.github+json", fetchFn);
  if (res.status === 404) throw new Error("GITHUB_NOT_FOUND");
  if (!res.ok) throw new Error(`GITHUB_API_${res.status}`);
  return await res.json();
}
async function fetchViaGitHubRestRaw(path, fetchFn = fetch) {
  const res = await ghRequest(path, "application/vnd.github.raw", fetchFn);
  if (!res.ok) throw new Error(`GITHUB_API_${res.status}`);
  return res.text();
}

// providerConnectors.ts
function emptyUnifiedMetadata(url) {
  return {
    title: { value: null, provenance: "unverified" },
    description: { value: null, provenance: "unverified" },
    instructors: { value: [], provenance: "unverified" },
    institution: { value: null, provenance: "unverified" },
    language: { value: null, provenance: "unverified" },
    durationMinutes: { value: null, provenance: "unverified" },
    learningObjectives: { value: [], provenance: "unverified" },
    modules: { value: [], provenance: "unverified" },
    lessons: { value: [], provenance: "unverified" },
    sourceUrl: url,
    sourceProvider: null,
    retrievalMethod: "none",
    retrievalMechanism: "none",
    retrievedAt: null,
    aiProcessingPermitted: false,
    dataUsePermission: "unverified",
    permissions: {
      officialApiAuthorisation: "unverified",
      metadataStorage: "unverified",
      aiProcessing: "unverified",
      distribution: "unverified"
    }
  };
}
function findAdapter(hostname) {
  const host = hostname.toLowerCase();
  for (const adapter of PROVIDER_ADAPTERS) {
    if (adapter.domains.some((d) => host === d || host.endsWith(`.${d}`))) {
      return adapter;
    }
  }
  return null;
}
function adapterFor(hostname) {
  return findAdapter(hostname) ?? GENERIC_ADAPTER;
}
var LEARN_API_BASE = "https://learn.microsoft.com/api/v1";
var LEARN_API_VERSION = "2023-11-01-preview";
var LEARN_TOKEN_SCOPE = "https://learn.microsoft.com/.default";
var LEARN_TOKEN_URL = "https://login.microsoftonline.com";
var learnTokenCache = null;
function serverEnv(name) {
  const proc = globalThis.process;
  return proc?.env?.[name];
}
async function getLearnAccessToken() {
  const tenantId = serverEnv("MSLEARN_TENANT_ID");
  const clientId = serverEnv("MSLEARN_CLIENT_ID");
  const clientSecret = serverEnv("MSLEARN_CLIENT_SECRET");
  if (!tenantId || !clientId || !clientSecret) {
    throw new Error("MSLEARN_CREDENTIALS_MISSING");
  }
  if (learnTokenCache && Date.now() < learnTokenCache.expiresAt - 6e4) {
    return learnTokenCache.token;
  }
  const response = await fetch(`${LEARN_TOKEN_URL}/${tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: clientSecret,
      scope: LEARN_TOKEN_SCOPE
    })
  });
  if (!response.ok) {
    throw new Error("MSLEARN_AUTH_FAILED");
  }
  const data = await response.json();
  learnTokenCache = {
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1e3
  };
  return data.access_token;
}
async function learnApiGet(path) {
  const token = await getLearnAccessToken();
  const response = await fetch(
    `${LEARN_API_BASE}${path}?api-version=${LEARN_API_VERSION}&locale=en-us`,
    { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } }
  );
  if (response.status === 401 || response.status === 403) {
    throw new Error("MSLEARN_AUTH_FAILED");
  }
  if (!response.ok) {
    throw new Error(`MSLEARN_API_HTTP_${response.status}`);
  }
  return await response.json();
}
async function fetchMicrosoftLearn(url, courseId) {
  if (!courseId) throw new Error("MSLEARN_NOT_FOUND");
  const path = url.pathname.toLowerCase();
  const isUnit = path.includes("/units/");
  const isPath = path.includes("/learning-paths/") || path.includes("/paths/");
  let endpoint = isUnit ? "units" : isPath ? "learning-paths" : "modules";
  let resourceId = courseId;
  const direct = await learnApiGet(`/${endpoint}/${resourceId}`).catch(() => null);
  let item = direct;
  if (!item) {
    const resolvedId = await resolveLearnUid(endpoint, courseId);
    if (!resolvedId) throw new Error("MSLEARN_NOT_FOUND");
    resourceId = resolvedId;
    item = await learnApiGet(`/${endpoint}/${resourceId}`);
  }
  if (!item) throw new Error("MSLEARN_NOT_FOUND");
  const itemUrl = typeof item["url"] === "string" ? item["url"] : url.toString();
  const meta = emptyUnifiedMetadata(itemUrl);
  const api = "confirmed_api";
  meta.title = { value: item["title"] ?? null, provenance: api };
  meta.description = { value: item["summary"] ?? null, provenance: api };
  meta.institution = { value: "Microsoft", provenance: api };
  meta.sourceProvider = "Microsoft Learn";
  meta.durationMinutes = {
    value: item["duration_in_minutes"] ?? null,
    provenance: api
  };
  meta.language = { value: item["locale"] ?? null, provenance: api };
  const unitIds = item["units"] ?? [];
  if (unitIds.length > 0 && !isUnit) {
    const lessons = [];
    for (const unitId of unitIds.slice(0, 20)) {
      try {
        const unit = await learnApiGet(`/units/${unitId}`);
        const t = unit["title"] ?? null;
        if (t) lessons.push(t);
      } catch {
      }
    }
    meta.lessons = { value: lessons, provenance: lessons.length ? api : "unverified" };
  }
  if (isPath) {
    const moduleIds = item["modules"] ?? [];
    const moduleTitles = [];
    for (const moduleId of moduleIds.slice(0, 20)) {
      try {
        const m = await learnApiGet(`/modules/${moduleId}`);
        const t = m["title"] ?? null;
        if (t) moduleTitles.push(t);
      } catch {
      }
    }
    meta.modules = {
      value: moduleTitles,
      provenance: moduleTitles.length ? api : "unverified"
    };
  }
  meta.retrievalMethod = "official_api";
  meta.retrievedAt = (/* @__PURE__ */ new Date()).toISOString();
  meta.aiProcessingPermitted = false;
  meta.dataUsePermission = "confirmed_api";
  meta.permissions = {
    officialApiAuthorisation: "granted",
    metadataStorage: "granted",
    aiProcessing: "unverified",
    // needs explicit authorisation review
    distribution: "restricted"
    // ToU 3(b)(14)
  };
  return meta;
}
var learnSlugCache = /* @__PURE__ */ new Map();
var LEARN_SLUG_TTL = 10 * 60 * 1e3;
async function resolveLearnUid(endpoint, slug) {
  const cached = learnSlugCache.get(slug);
  if (cached && Date.now() - cached.at < LEARN_SLUG_TTL) return cached.uid;
  const token = await getLearnAccessToken();
  const response = await fetch(
    `${LEARN_API_BASE}/${endpoint}?api-version=${LEARN_API_VERSION}&locale=en-us&maxpagesize=100`,
    { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } }
  );
  if (!response.ok) return null;
  const page = await response.json();
  const items = page.value ?? [];
  const match = items.find(
    (i) => (i.url ?? "").endsWith(`/${slug}`) || (i.uid ?? "").endsWith(`.${slug}`)
  );
  if (match?.uid) {
    learnSlugCache.set(slug, { uid: match.uid, at: Date.now() });
    return match.uid;
  }
  return null;
}
var MICROSOFT_LEARN_ADAPTER = {
  id: "microsoft_learn",
  label: "Microsoft Learn",
  domains: ["learn.microsoft.com"],
  parseCourseId: (url) => url.pathname.match(/\/(?:modules|units|courses|paths|learning-paths)\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: "official_api_available",
    publicPageReader: "public_page_reader_allowed"
  },
  apiDocsUrl: "https://learn.microsoft.com/en-us/training/support/integrations-learn-platform-api-catalog",
  apiRequirements: "Microsoft Entra ID app registration with app-only access; scope https://learn.microsoft.com/.default. Netlify env vars: MSLEARN_TENANT_ID, MSLEARN_CLIENT_ID, MSLEARN_CLIENT_SECRET.",
  availableFields: [
    "title",
    "summary/description",
    "duration_in_minutes",
    "locale",
    "levels",
    "roles",
    "units (verified unit titles)",
    "url"
  ],
  dataUseRestrictions: "Catalogue metadata retrieved via the official Learn Platform API. The API provides metadata and links, not full lesson content. Content remains \xA9 Microsoft; only metadata is stored.",
  fetchViaApi: fetchMicrosoftLearn
};
var COURSERA_API_BASE = "https://api.coursera.org/api";
async function fetchCoursera(_url, courseId) {
  const fields = "courseId,name,description,photoUrl,partnerIds,instructorIds,primaryLanguages,plannedCourseHours,durationString";
  const response = await fetch(
    `${COURSERA_API_BASE}/courses.v1?q=slug&slug=${encodeURIComponent(courseId)}&fields=${fields}`,
    { headers: { Accept: "application/json" } }
  );
  if (!response.ok) {
    throw new Error(`COURSERA_API_HTTP_${response.status}`);
  }
  const data = await response.json();
  const course = data.elements?.[0];
  if (!course) throw new Error("COURSERA_NOT_FOUND");
  const meta = emptyUnifiedMetadata(`https://www.coursera.org/learn/${courseId}`);
  const api = "unverified";
  meta.title = { value: course.name ?? null, provenance: api };
  meta.description = { value: course.description ?? null, provenance: api };
  meta.language = {
    value: course.primaryLanguages?.[0] ?? null,
    provenance: api
  };
  const hours = course.plannedCourseHours ? Number(course.plannedCourseHours) : null;
  meta.durationMinutes = {
    value: hours !== null && !Number.isNaN(hours) ? hours * 60 : null,
    provenance: api
  };
  meta.sourceProvider = "Coursera";
  meta.retrievalMethod = "public_catalog_endpoint";
  meta.retrievedAt = (/* @__PURE__ */ new Date()).toISOString();
  meta.aiProcessingPermitted = false;
  meta.dataUsePermission = "unverified";
  meta.permissions = {
    officialApiAuthorisation: "unverified",
    metadataStorage: "unverified",
    aiProcessing: "restricted",
    // ToS: no TDM without written consent
    distribution: "unverified"
  };
  if (course.partnerIds?.[0]) {
    try {
      const p = await fetch(
        `${COURSERA_API_BASE}/partners.v1?id=${course.partnerIds[0]}&fields=name`,
        { headers: { Accept: "application/json" } }
      );
      const pd = await p.json();
      meta.institution = { value: pd.elements?.[0]?.name ?? null, provenance: api };
    } catch {
    }
  }
  const instructorNames = [];
  for (const instructorId of (course.instructorIds ?? []).slice(0, 5)) {
    try {
      const r = await fetch(
        `${COURSERA_API_BASE}/instructors.v1?id=${instructorId}&fields=name`,
        { headers: { Accept: "application/json" } }
      );
      const d = await r.json();
      const n = d.elements?.[0]?.name;
      if (n) instructorNames.push(n);
    } catch {
    }
  }
  meta.instructors = {
    value: instructorNames,
    provenance: instructorNames.length ? api : "unverified"
  };
  return meta;
}
var COURSERA_ADAPTER = {
  id: "coursera",
  label: "Coursera",
  domains: ["coursera.org"],
  parseCourseId: (url) => url.pathname.match(/^\/learn\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    // Catalog endpoints respond publicly, but they are NOT documented as an
    // authorised Developer Program API; data use needs the agreement.
    officialApi: "approval_required",
    // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
    // permitted via Firecrawl despite documented provider terms — this
    // reverses the earlier approval_required gate on the owner's
    // instruction. AI-processing/storage gates elsewhere are unchanged.
    publicPageReader: "public_page_reader_allowed"
  },
  apiDocsUrl: "https://dev.coursera.com/",
  apiRequirements: "The Catalog API (api.coursera.org) responds publicly. Formal data-use authorisation \u2014 including AI processing and redistribution \u2014 requires enrolment in the Coursera Developer Program (building.coursera.org/developer-program/agreement) and acceptance of its terms. Coursera Business/Campus/Government APIs are organisation-scoped and do NOT grant marketplace catalogue rights.",
  availableFields: [
    "courseId",
    "name (title)",
    "description",
    "slug",
    "partnerIds",
    "instructorIds",
    "primaryLanguages",
    "plannedCourseHours",
    "durationString",
    "courseType"
  ],
  dataUseRestrictions: "Coursera Terms of Use (effective 1 January 2026) prohibit scraping and text/data mining without prior written consent. Catalog API metadata retrieval is available; downstream AI structuring is gated until the Developer Program Agreement is accepted by the product owner.",
  fetchViaApi: fetchCoursera
};
var GITHUB_ADAPTER = {
  id: "github",
  label: "GitHub",
  domains: ["github.com"],
  parseCourseId: (url) => {
    const m = url.pathname.match(/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/?$/);
    return m ? `${m[1]}/${m[2]}` : null;
  },
  capabilities: {
    // Public REST API (api.github.com) is the authorised route — no token
    // needed for public repos. README/tree structure extraction only.
    officialApi: "official_api_available",
    publicPageReader: "page_reader_requires_review"
  },
  apiDocsUrl: "https://docs.github.com/rest",
  apiRequirements: "GitHub's public REST API serves public repository metadata and content without authentication. LearnFlow reads the README and repo listing only \u2014 bounded, no recursive crawl.",
  availableFields: ["name", "description", "default branch", "license", "README headings", "README list items"],
  dataUseRestrictions: "Public repository content via the official API. Private repos require auth (not supported). LearnFlow stores only the extracted outline and the repo URL.",
  fetchViaApi: (url, courseId) => {
    const [owner, repo] = courseId.split("/");
    if (!owner || !repo) return Promise.reject(new Error("GITHUB_NOT_FOUND"));
    return fetchGitHubCourseMetadata(url.toString(), owner, repo);
  }
};
var FUTURELEARN_ADAPTER = {
  id: "futurelearn",
  label: "FutureLearn",
  domains: ["futurelearn.com"],
  parseCourseId: (url) => url.pathname.match(/^\/courses\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: "approval_required",
    // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
    // permitted via Firecrawl despite documented provider terms — this
    // reverses the earlier approval_required gate on the owner's
    // instruction. AI-processing/storage gates elsewhere are unchanged.
    publicPageReader: "public_page_reader_allowed"
  },
  apiDocsUrl: null,
  apiRequirements: "FutureLearn does not publish a public catalogue API for third parties. OWNER DECISION (2026-12-03): automated page retrieval via Firecrawl is permitted by the product owner; earlier restriction lifted.",
  availableFields: null,
  dataUseRestrictions: "FutureLearn terms restrict automated access. Manual workflows remain fully available."
};
var UDEMY_ADAPTER = {
  id: "udemy",
  label: "Udemy",
  domains: ["udemy.com"],
  parseCourseId: (url) => url.pathname.match(/^\/course\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    // Affiliate API v2 is DISCONTINUED (marked since 1 January 2025 on
    // udemy.com/developers/affiliate/ — page now 403s). No verified
    // operational marketplace API route exists for third parties today.
    officialApi: "approval_required",
    // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
    // permitted via Firecrawl despite documented provider terms — this
    // reverses the earlier approval_required gate on the owner's
    // instruction. AI-processing/storage gates elsewhere are unchanged.
    publicPageReader: "public_page_reader_allowed"
  },
  apiDocsUrl: "https://www.udemy.com/developers/affiliate/",
  apiRequirements: "The legacy Affiliate API v2 is discontinued (since 1 January 2025). Udemy Business APIs cover only an organisation's own account content and do NOT grant consumer-marketplace catalogue access. An operational, authorised marketplace route must be verified through Udemy's partner programme before any automatic import.",
  availableFields: null,
  dataUseRestrictions: "Udemy Terms of Use (updated 31 July 2026) prohibit scraping and automated access outside permitted API functionality. Until an operational authorised route is verified, consumer marketplace import stays user-assisted."
};
var EDX_ADAPTER = {
  id: "edx",
  label: "edX",
  domains: ["edx.org"],
  parseCourseId: (url) => url.pathname.match(/^\/course\/([a-z0-9-]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: "approval_required",
    // OWNER DECISION (2026-12-03, Kai): automated retrieval explicitly
    // permitted via Firecrawl despite documented provider terms — this
    // reverses the earlier approval_required gate on the owner's
    // instruction. AI-processing/storage gates elsewhere are unchanged.
    publicPageReader: "public_page_reader_allowed"
  },
  apiDocsUrl: "https://docs.edx.org/",
  apiRequirements: "edX catalogue/discovery APIs require partner credentials (HTTP 403 observed without them). Public page reading remains permitted.",
  availableFields: ["title", "description", "partner/institution", "levels", "subjects"],
  dataUseRestrictions: "Catalogue API usage requires edX partner credentials; metadata use is governed by the partner agreement. Public page metadata is treated as permitted-public-metadata."
};
var OPENEDX_ADAPTER = {
  id: "openedx",
  label: "Open edX installation",
  domains: ["openedx.org"],
  parseCourseId: (url) => url.pathname.match(/\/courses\/([^/]+)/i)?.[1] ?? null,
  capabilities: {
    officialApi: "credentials_required",
    publicPageReader: "page_reader_requires_review"
  },
  apiDocsUrl: "https://edx.readthedocs.io/projects/edx-platform-api/",
  apiRequirements: "Open edX is self-hostable: each installation (on its own domain \u2014 this adapter only matches openedx.org itself) defines its own authentication and terms. Supporting an additional installation requires explicitly configuring that domain and reviewing its access terms. Enrolment-gated content is never accessed.",
  availableFields: ["course structure", "blocks", "discussion topics"],
  dataUseRestrictions: "Per installation; requires per-domain review."
};
var GENERIC_ADAPTER = {
  id: "unknown",
  label: "Unrecognised site",
  domains: [],
  parseCourseId: () => null,
  capabilities: {
    officialApi: "unsupported",
    // Unknown is NOT "verified permitted": page reading proceeds but the
    // result is labelled unverified and never presented as an authorised
    // integration.
    publicPageReader: "page_reader_requires_review"
  },
  apiDocsUrl: null,
  apiRequirements: null,
  availableFields: null,
  dataUseRestrictions: "This provider has not been reviewed. Public accessibility is not authorisation: retrieved metadata is marked unverified and AI structuring of it requires the user to confirm they are authorised to process the content. The link can always be saved and the course entered manually."
};
var PROVIDER_ADAPTERS = [
  MICROSOFT_LEARN_ADAPTER,
  COURSERA_ADAPTER,
  GITHUB_ADAPTER,
  FUTURELEARN_ADAPTER,
  UDEMY_ADAPTER,
  EDX_ADAPTER,
  OPENEDX_ADAPTER
];

// scraperAdapters.ts
function env(name) {
  return process.env[name];
}
var schedulerState = {
  timestamps: [],
  inFlight: 0,
  maxRpm: Number(env("FIRECRAWL_MAX_RPM")) || 10,
  maxConcurrency: Number(env("FIRECRAWL_MAX_CONCURRENCY")) || 2,
  /** 5E.2 P2: serialized reservation queue. Concurrent callers used to poll
   *  and wake together, bursting past the RPM limit. Now exactly ONE waiter
   *  holds the reservation ticket at a time: it rechecks capacity after its
   *  wait, reserves (timestamps.push), and hands the ticket on. */
  chain: Promise.resolve()
};
var SCRAPE_CACHE_TTL_MS = 10 * 60 * 1e3;

// read-course-page.mts
var READER_CACHE_TTL_MS = 10 * 60 * 1e3;
var RATE_LIMIT_WINDOW_MS = 60 * 60 * 1e3;
var PRIVATE_HOSTNAMES = [
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "metadata.google.internal",
  "instance-data"
];
function isPrivateAddress(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (PRIVATE_HOSTNAMES.includes(host)) return true;
  const mapped = host.match(/^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i) ?? host.match(/^::(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i) ?? host.match(/^::ffff:([0-9a-f]{1,4})(?::([0-9a-f]{1,4}))?$/i);
  let effective = mapped ? mapped[1] : host;
  if (mapped && mapped[2] !== void 0 && !effective.includes(".")) {
    const hi = parseInt(mapped[1], 16);
    const lo = parseInt(mapped[2], 16);
    effective = `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  const ipv4 = effective.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const parts = ipv4.slice(1).map(Number);
    if (parts.some((p) => p > 255)) return true;
    const [a, b] = parts;
    return a === 0 || // "this network"
    a === 10 || // private
    a === 127 || // loopback
    a === 100 && b >= 64 && b <= 127 || // CGNAT
    a === 169 && b === 254 || // link-local
    a === 172 && b >= 16 && b <= 31 || // private
    a === 192 && b === 168 || // private
    a === 192 && b === 0 && parts[2] === 2 || // benchmarking
    a === 198 && (b === 18 || b === 19) || // benchmarking
    a === 198 && b === 51 && parts[2] === 100 || // documentation
    a === 203 && b === 0 && parts[2] === 113 || // documentation
    a >= 224;
  }
  if (host.includes(":")) {
    return host === "::" || host === "::1" || /^f[cd]/i.test(host) || /^fe[89ab]/i.test(host) || /^ff/i.test(host) || /^2001:db8:/i.test(host);
  }
  return false;
}

// web-research.mts
function env2(name) {
  return process.env[name];
}
function firecrawlBaseUrl() {
  const key = env2("FIRECRAWL_API_KEY");
  const url = env2("FIRECRAWL_API_URL");
  if (url) return url.replace(/\/$/, "");
  if (key) return "https://api.firecrawl.dev";
  return null;
}
function firecrawlKey() {
  return env2("FIRECRAWL_API_KEY");
}
var RESEARCH_LIMITS = {
  MAX_SEARCH_RESULTS: 10,
  MAX_CRAWL_PAGES: 20,
  MAX_CRAWL_DEPTH: 3,
  MAX_RESPONSE_BYTES: 2e6,
  // per page payload accepted from Firecrawl
  TOOL_TIMEOUT_MS: 25e3,
  CRAWL_JOB_TIMEOUT_MS: 6e4
};
var adminReady = false;
function ensureAdmin() {
  const projectId = env2("FIREBASE_SERVICE_ACCOUNT_PROJECT_ID");
  const clientEmail = env2("FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL");
  const privateKey = env2("FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY");
  if (!projectId || !clientEmail || !privateKey) return false;
  if (getApps2().length === 0) {
    initializeApp2({ credential: cert2({ projectId, clientEmail, privateKey }) });
  }
  adminReady = true;
  return true;
}
var RATE_LIMIT_PER_USER = 30;
var RATE_LIMIT_WINDOW_MS2 = 60 * 60 * 1e3;
var rateBuckets = /* @__PURE__ */ new Map();
function checkRateLimit(uid) {
  const now = Date.now();
  const hits = (rateBuckets.get(uid) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS2);
  if (hits.length >= RATE_LIMIT_PER_USER) {
    rateBuckets.set(uid, hits);
    return false;
  }
  hits.push(now);
  rateBuckets.set(uid, hits);
  return true;
}
async function verifyCaller(request) {
  const authHeader = request.headers.get("authorization") ?? "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!idToken) {
    return { error: { ok: false, reason: "unauthorized", message: "Missing authentication token." } };
  }
  if (!ensureAdmin()) {
    return {
      error: {
        ok: false,
        reason: "server_misconfigured",
        message: "Server authentication is not configured. The site owner must set the Firebase service-account environment variables."
      }
    };
  }
  try {
    const decoded = await getAuth2().verifyIdToken(idToken);
    const appCheckToken = request.headers.get("x-firebase-appcheck") ?? "";
    if (!appCheckToken) {
      return { error: { ok: false, reason: "appcheck_failed", message: "App Check attestation missing." } };
    }
    try {
      await getAppCheck2().verifyToken(appCheckToken);
    } catch {
      return { error: { ok: false, reason: "appcheck_failed", message: "App Check verification failed for this request." } };
    }
    return { uid: decoded.uid };
  } catch {
    return { error: { ok: false, reason: "unauthorized", message: "Invalid or expired authentication token." } };
  }
}
function validateResearchUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, message: "Invalid URL." };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, message: "Only https URLs are supported." };
  }
  if (parsed.port && parsed.port !== "443") {
    return { ok: false, message: "Only port 443 is permitted." };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: "URLs with embedded credentials are rejected." };
  }
  if (isPrivateAddress(parsed.hostname)) {
    return { ok: false, message: "That address points at a private network and is blocked." };
  }
  return { ok: true, url: parsed };
}
function providerBlocked(hostname) {
  const adapter = adapterFor(hostname);
  return adapter.id !== "unknown" && adapter.capabilities.publicPageReader !== "public_page_reader_allowed";
}
function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
async function firecrawlRequest(path, body, timeoutMs, fetchFn = fetch) {
  const base = firecrawlBaseUrl();
  if (!base) {
    return {
      ok: false,
      reason: "not_configured",
      message: "Firecrawl is not configured (FIRECRAWL_API_KEY / FIRECRAWL_API_URL). Web research tools are unavailable."
    };
  }
  const key = firecrawlKey();
  const headers = { "Content-Type": "application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;
  try {
    const response = await fetchFn(`${base}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (response.status === 429) {
      return { ok: false, reason: "rate_limited", message: "The retrieval service is rate-limited. Try again later." };
    }
    if (response.status === 401 || response.status === 403) {
      return { ok: false, reason: "auth_failed", message: "The retrieval service rejected the configured credentials." };
    }
    if (!response.ok) {
      return { ok: false, reason: "api_error", message: `The retrieval service returned HTTP ${response.status}.` };
    }
    const text = await response.text();
    if (text.length > RESEARCH_LIMITS.MAX_RESPONSE_BYTES) {
      return { ok: false, reason: "response_too_large", message: "The retrieval response exceeded the size limit." };
    }
    return { ok: true, payload: JSON.parse(text) };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/timeout|abort/i.test(message)) {
      return { ok: false, reason: "timeout", message: "The retrieval service took too long to respond." };
    }
    return { ok: false, reason: "network_error", message: "Could not reach the retrieval service." };
  }
}
async function toolWebSearch(input, fetchFn = fetch) {
  const query = (input.query ?? "").trim();
  if (query.length === 0 || query.length > 400) {
    return { ok: false, tool: "web_search", reason: "invalid_request", message: "A search query of 1\u2013400 characters is required." };
  }
  const limit = Math.min(Math.max(1, input.limit ?? 6), RESEARCH_LIMITS.MAX_SEARCH_RESULTS);
  const allowed = (input.allowedDomains ?? []).map((d) => d.toLowerCase().replace(/^www\./, "")).filter(Boolean);
  const excluded = (input.excludedDomains ?? []).map((d) => d.toLowerCase().replace(/^www\./, "")).filter(Boolean);
  const body = {
    query,
    limit,
    scrapeOptions: { formats: [], onlyMainContent: true }
  };
  if (allowed.length > 0 || excluded.length > 0) {
    body.filters = {};
    if (allowed.length > 0) body.filters.allowedDomains = allowed;
    if (excluded.length > 0) body.filters.blockedDomains = excluded;
  }
  if (input.country) body.country = input.country;
  if (input.freshness) body.tbs = { day: "qdr:d", week: "qdr:w", month: "qdr:m", year: "qdr:y" }[input.freshness];
  const result = await firecrawlRequest("/v2/search", body, RESEARCH_LIMITS.TOOL_TIMEOUT_MS, fetchFn);
  if (!result.ok) {
    return { ok: false, tool: "web_search", reason: result.reason, message: result.message };
  }
  const payload = result.payload;
  if (payload.error) {
    return { ok: false, tool: "web_search", reason: "api_error", message: payload.error };
  }
  const web = payload.data?.web ?? [];
  const sources = [];
  for (const item of web.slice(0, limit)) {
    const check = validateResearchUrl(item.url);
    if (!check.ok) continue;
    if (providerBlocked(check.url.hostname)) continue;
    const domain = domainOf(item.url);
    if (allowed.length > 0 && !allowed.some((d) => domain === d || domain.endsWith(`.${d}`))) continue;
    if (excluded.some((d) => domain === d || domain.endsWith(`.${d}`))) continue;
    sources.push({
      url: item.url,
      title: item.title ?? null,
      description: item.description ?? null,
      excerpt: (item.markdown ?? item.description ?? null)?.slice(0, 500) ?? null,
      domain
    });
  }
  return {
    ok: true,
    tool: "web_search",
    data: { sources, resultCount: sources.length, creditsUsed: result.payload.creditsUsed ?? null }
  };
}
async function toolFetchWebpage(input, fetchFn = fetch) {
  const check = validateResearchUrl(input.url ?? "");
  if (!check.ok) {
    return { ok: false, tool: "fetch_webpage", reason: "invalid_request", message: check.message };
  }
  if (providerBlocked(check.url.hostname)) {
    return {
      ok: false,
      tool: "fetch_webpage",
      reason: "policy_restricted",
      message: `${check.url.hostname.replace(/^www\./, "")} prohibits automated retrieval in its terms of use. LearnFlow does not fetch this page.`
    };
  }
  const format = input.format === "html" ? "html" : "markdown";
  const body = {
    url: check.url.toString(),
    formats: [format],
    onlyMainContent: true,
    timeout: Math.floor(RESEARCH_LIMITS.TOOL_TIMEOUT_MS / 1e3)
  };
  if (input.extractionInstructions && input.extractionInstructions.length <= 300) {
    body.prompt = input.extractionInstructions;
  }
  const result = await firecrawlRequest("/v2/scrape", body, RESEARCH_LIMITS.TOOL_TIMEOUT_MS, fetchFn);
  if (!result.ok) {
    return { ok: false, tool: "fetch_webpage", reason: result.reason, message: result.message };
  }
  const payload = result.payload;
  if (payload.error) {
    return { ok: false, tool: "fetch_webpage", reason: "api_error", message: payload.error };
  }
  const data = payload.data;
  const statusCode = data?.metadata?.statusCode ?? 200;
  if (statusCode === 401 || statusCode === 403) {
    return { ok: false, tool: "fetch_webpage", reason: "authentication_required", message: "That page requires sign-in on the provider site." };
  }
  if (statusCode >= 400) {
    return { ok: false, tool: "fetch_webpage", reason: "http_error", message: `The page returned HTTP ${statusCode}.` };
  }
  const content = (format === "html" ? data?.html : data?.markdown) ?? "";
  if (!content.trim()) {
    return { ok: false, tool: "fetch_webpage", reason: "empty_content", message: "The page was retrieved but contained no readable content." };
  }
  return {
    ok: true,
    tool: "fetch_webpage",
    data: {
      url: data?.metadata?.sourceURL ?? data?.metadata?.url ?? check.url.toString(),
      requestedUrl: check.url.toString(),
      title: data?.metadata?.title ?? null,
      httpStatus: statusCode,
      format,
      content: content.slice(0, RESEARCH_LIMITS.MAX_RESPONSE_BYTES),
      creditsUsed: data?.metadata?.creditsUsed ?? null,
      scrapeId: data?.metadata?.scrapeId ?? null,
      retrievedAt: (/* @__PURE__ */ new Date()).toISOString()
    }
  };
}
async function toolCrawlWebsite(input, fetchFn = fetch) {
  const check = validateResearchUrl(input.url ?? "");
  if (!check.ok) {
    return { ok: false, tool: "crawl_website", reason: "invalid_request", message: check.message };
  }
  const hostname = check.url.hostname;
  if (providerBlocked(hostname)) {
    return {
      ok: false,
      tool: "crawl_website",
      reason: "policy_restricted",
      message: `${hostname.replace(/^www\./, "")} prohibits automated retrieval in its terms of use. LearnFlow does not crawl this site.`
    };
  }
  const maxPages = Math.min(Math.max(1, input.maxPages ?? 5), RESEARCH_LIMITS.MAX_CRAWL_PAGES);
  const maxDepth = Math.min(Math.max(0, input.maxDepth ?? 1), RESEARCH_LIMITS.MAX_CRAWL_DEPTH);
  const format = input.format === "html" ? "html" : "markdown";
  const allowedPaths = (input.allowedPaths ?? []).slice(0, 20);
  const excludedPaths = (input.excludedPaths ?? []).slice(0, 20);
  const body = {
    url: check.url.toString(),
    limit: maxPages,
    maxDiscoveryDepth: maxDepth,
    scrapeOptions: { formats: [format], onlyMainContent: true }
  };
  if (allowedPaths.length > 0) body.includePaths = allowedPaths;
  if (excludedPaths.length > 0) body.excludePaths = excludedPaths;
  const initiate = await firecrawlRequest("/v2/crawl", body, RESEARCH_LIMITS.TOOL_TIMEOUT_MS, fetchFn);
  if (!initiate.ok) {
    return { ok: false, tool: "crawl_website", reason: initiate.reason, message: initiate.message };
  }
  const initPayload = initiate.payload;
  if (!initPayload.id) {
    return { ok: false, tool: "crawl_website", reason: "api_error", message: "The crawl service did not return a job id." };
  }
  const startedAt = Date.now();
  let pages = [];
  while (Date.now() - startedAt < RESEARCH_LIMITS.CRAWL_JOB_TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, 3e3));
    const poll = await fetchFn(`${firecrawlBaseUrl()}/v2/crawl/${encodeURIComponent(initPayload.id)}`, {
      headers: firecrawlKey() ? { Authorization: `Bearer ${firecrawlKey()}` } : {},
      signal: AbortSignal.timeout(1e4)
    });
    if (!poll.ok) continue;
    const status = await poll.json();
    if (status.status === "failed") {
      return { ok: false, tool: "crawl_website", reason: "api_error", message: "The crawl job failed at the retrieval service." };
    }
    if (status.status === "completed") {
      pages = (status.data ?? []).slice(0, maxPages).map((d) => {
        const pageUrl = d.metadata?.sourceURL ?? "";
        const content = format === "html" ? d.html : d.markdown;
        return {
          url: pageUrl,
          title: d.metadata?.title ?? null,
          httpStatus: d.metadata?.statusCode ?? null,
          contentPreview: content ? content.slice(0, 2e3) : null
        };
      }).filter((p) => {
        const c = validateResearchUrl(p.url);
        return c.ok && !providerBlocked(c.url.hostname);
      });
      return {
        ok: true,
        tool: "crawl_website",
        data: {
          startUrl: check.url.toString(),
          pageLimit: maxPages,
          depthLimit: maxDepth,
          pagesRetrieved: pages.length,
          pages,
          creditsUsed: status.creditsUsed ?? null,
          retrievedAt: (/* @__PURE__ */ new Date()).toISOString()
        }
      };
    }
  }
  try {
    await fetchFn(`${firecrawlBaseUrl()}/v2/crawl/${encodeURIComponent(initPayload.id)}`, {
      method: "DELETE",
      headers: firecrawlKey() ? { Authorization: `Bearer ${firecrawlKey()}` } : {},
      signal: AbortSignal.timeout(1e4)
    });
  } catch {
  }
  return { ok: false, tool: "crawl_website", reason: "timeout", message: "The crawl did not finish within the time budget and the remote job was cancelled." };
}
var INTERACT_TIMEOUT_S = 30;
var INTERACT_WALL_CLOCK_MS = 45e3;
async function toolInteractScrape(input, fetchFn = fetch) {
  const scrapeId = (input.scrapeId ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(scrapeId)) {
    return { ok: false, tool: "interact_scrape", reason: "invalid_request", message: "A valid scrapeId from a LearnFlow page retrieval is required." };
  }
  const clickPattern = (input.clickLinkText ?? "").trim();
  if (clickPattern.length > 100) {
    return { ok: false, tool: "interact_scrape", reason: "invalid_request", message: "The link pattern must be 100 characters or fewer." };
  }
  const base = firecrawlBaseUrl();
  if (!base) {
    return { ok: false, tool: "interact_scrape", reason: "not_configured", message: "Firecrawl is not configured \u2014 browser interaction is unavailable." };
  }
  const readCode = `JSON.stringify({
  title: await page.title(),
  url: page.url(),
  links: await page.evaluate(() => [...document.querySelectorAll('a[href^="/"], a[href^="' + location.origin + '"]')].slice(0, 100).map(a => ({ text: (a.textContent || '').trim().slice(0, 120), href: a.href }))),
  text: (await page.evaluate(() => document.body ? document.body.innerText.slice(0, 5000) : '')).slice(0, 5000)
})`;
  const headers = { "Content-Type": "application/json" };
  if (firecrawlKey()) headers.Authorization = `Bearer ${firecrawlKey()}`;
  const startedAt = Date.now();
  let finalState = null;
  let sessionTerminated = false;
  let navigationConfirmed = !clickPattern;
  try {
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
          "  await page.click('a[href='' + target.href + '']', { timeout: 10000 });",
          "  await page.waitForLoadState('domcontentloaded', { timeout: 10000 }).catch(() => {});",
          "  const after = page.url();",
          "  console.log(JSON.stringify({ clicked: true, before, after, changed: before !== after || after.includes('#') }));",
          "}"
        ].join("\n"),
        language: "node",
        timeout: INTERACT_TIMEOUT_S
      });
      const clickRes = await fetchFn(`${base}/v2/scrape/${encodeURIComponent(scrapeId)}/interact`, {
        method: "POST",
        headers,
        body: clickBody,
        signal: AbortSignal.timeout(INTERACT_TIMEOUT_S * 1e3 + 1e4)
      });
      if (!clickRes.ok && clickRes.status !== 200) {
        const reason = clickRes.status === 429 ? "rate_limited" : clickRes.status === 401 || clickRes.status === 403 ? "auth_failed" : "api_error";
        return { ok: false, tool: "interact_scrape", reason, message: `The browser interaction failed (HTTP ${clickRes.status}).` };
      }
      const clickPayload = await clickRes.json();
      if (clickPayload.error || clickPayload.exitCode !== null && clickPayload.exitCode !== 0 && clickPayload.exitCode !== void 0) {
        navigationConfirmed = false;
      } else {
        const out2 = clickPayload.stdout ?? "";
        try {
          const parsed = JSON.parse(out2.slice(out2.indexOf("{"), out2.lastIndexOf("}") + 1));
          navigationConfirmed = parsed.clicked === true && parsed.changed === true;
        } catch {
          navigationConfirmed = false;
        }
      }
    }
    const readRes = await fetchFn(`${base}/v2/scrape/${encodeURIComponent(scrapeId)}/interact`, {
      method: "POST",
      headers,
      body: JSON.stringify({ code: `console.log(${readCode});`, language: "node", timeout: INTERACT_TIMEOUT_S }),
      signal: AbortSignal.timeout(INTERACT_TIMEOUT_S * 1e3 + 1e4)
    });
    if (!readRes.ok) {
      const reason = readRes.status === 429 ? "rate_limited" : readRes.status === 401 || readRes.status === 403 ? "auth_failed" : "api_error";
      return { ok: false, tool: "interact_scrape", reason, message: `Reading the interaction result failed (HTTP ${readRes.status}).` };
    }
    const readPayload = await readRes.json();
    const out = readPayload.stdout ?? readPayload.result ?? "";
    const jsonStart = out.indexOf("{");
    const jsonEnd = out.lastIndexOf("}");
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      try {
        finalState = JSON.parse(out.slice(jsonStart, jsonEnd + 1));
      } catch {
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/timeout|abort/i.test(message)) {
      return { ok: false, tool: "interact_scrape", reason: "timeout", message: "The browser interaction exceeded its time budget and was stopped." };
    }
    return { ok: false, tool: "interact_scrape", reason: "network_error", message: "Could not reach the browser-interaction service." };
  } finally {
    try {
      const delRes = await fetchFn(`${base}/v2/scrape/${encodeURIComponent(scrapeId)}/interact`, {
        method: "DELETE",
        headers,
        signal: AbortSignal.timeout(1e4)
      });
      sessionTerminated = delRes.ok;
    } catch {
    }
  }
  if (Date.now() - startedAt > INTERACT_WALL_CLOCK_MS) {
    return { ok: false, tool: "interact_scrape", reason: "timeout", message: "The browser interaction exceeded its time budget." };
  }
  if (!finalState) {
    return { ok: false, tool: "interact_scrape", reason: "empty_content", message: "The interaction produced no readable page state." };
  }
  if (clickPattern && !navigationConfirmed) {
    return { ok: false, tool: "interact_scrape", reason: "empty_content", message: "syllabus_not_found: the requested link was not found or the navigation did not occur, so no syllabus was reached." };
  }
  const nav = validateResearchUrl(finalState.url);
  if (!nav.ok) {
    return { ok: false, tool: "interact_scrape", reason: "policy_restricted", message: "The interaction navigated to an address outside the permitted URL policy. No content was kept." };
  }
  if (providerBlocked(nav.url.hostname)) {
    return { ok: false, tool: "interact_scrape", reason: "policy_restricted", message: "The interaction landed on a provider that prohibits automated retrieval. No content was kept." };
  }
  if (!finalState.text.trim() && finalState.links.length === 0) {
    return { ok: false, tool: "interact_scrape", reason: "empty_content", message: "The interaction produced no readable content." };
  }
  return {
    ok: true,
    tool: "interact_scrape",
    data: {
      scrapeId,
      url: finalState.url,
      title: finalState.title || null,
      links: finalState.links.slice(0, 100),
      textPreview: finalState.text.slice(0, 5e3),
      navigationConfirmed,
      sessionTerminated,
      retrievedAt: (/* @__PURE__ */ new Date()).toISOString()
    }
  };
}
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}
async function handler(request, _context) {
  if (request.method !== "POST") {
    return json({ ok: false, reason: "invalid_request", message: "POST required." }, 405);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, reason: "invalid_request", message: "A JSON body is required." }, 400);
  }
  const tool = body.tool ?? "";
  const input = body.input ?? {};
  const caller = await verifyCaller(request);
  if ("error" in caller) {
    return json(caller.error, caller.error.reason === "appcheck_failed" ? 403 : 401);
  }
  if (!checkRateLimit(caller.uid)) {
    return json({ ok: false, reason: "rate_limited", message: "Too many research requests in the last hour. Try again later." }, 429);
  }
  switch (tool) {
    case "web_search":
      return json(await toolWebSearch(input));
    case "fetch_webpage":
      return json(await toolFetchWebpage(input));
    case "crawl_website":
      return json(await toolCrawlWebsite(input));
    case "interact_scrape":
      return json(await toolInteractScrape(input));
    default:
      return json({ ok: false, reason: "invalid_request", message: "Unknown tool. Use web_search, fetch_webpage, crawl_website or interact_scrape." }, 400);
  }
}
var web_research_default = handler;
export {
  RESEARCH_LIMITS,
  web_research_default as default,
  toolCrawlWebsite,
  toolFetchWebpage,
  toolInteractScrape,
  toolWebSearch,
  validateResearchUrl
};
