var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});

// read-course-page.mts
import {
  initializeApp,
  cert,
  getApps
} from "firebase-admin/app";
import { getAppCheck } from "firebase-admin/app-check";
import { getAuth } from "firebase-admin/auth";

// coursePageExtraction.ts
var COURSE_SYLLABUS_MARKERS = /\b(module|lesson|week|unit|chapter|part \d|topic|session|assignment|lab \d|course outline|syllabus)\b/i;
function extractJsonLdCourses(html) {
  const courses = [];
  const scriptRe = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptRe.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const items = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" && "@graph" in parsed ? parsed["@graph"] : [parsed];
      for (const item of items) {
        if (item && typeof item === "object") {
          const obj = item;
          const type = obj["@type"];
          const types = Array.isArray(type) ? type : [type];
          if (types.some((t) => typeof t === "string" && /course/i.test(t))) {
            courses.push(obj);
          }
        }
      }
    } catch {
    }
  }
  return courses;
}
function jsonLdText(value) {
  if (typeof value === "string") return value.trim() || null;
  if (value && typeof value === "object") {
    const obj = value;
    if (typeof obj["name"] === "string") return obj["name"].trim() || null;
    if (typeof obj["@value"] === "string") return obj["@value"].trim() || null;
  }
  return null;
}
function extractMetaContent(html, property) {
  const re = new RegExp(
    `<meta[^>]*(?:property|name)=["']${property}["'][^>]*content=["']([^"']*)["']`,
    "i"
  );
  const alt = new RegExp(
    `<meta[^>]*content=["']([^"']*)["'][^>]*(?:property|name)=["']${property}["']`,
    "i"
  );
  const m = html.match(re) ?? html.match(alt);
  return m ? decodeHtmlEntities(m[1].trim()) || null : null;
}
function decodeHtmlEntities(text) {
  return text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ");
}
function extractTitle(html) {
  const og = extractMetaContent(html, "og:title");
  if (og) return og;
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (m) {
    const raw = decodeHtmlEntities(m[1].trim());
    return raw.split(/\s+[|–-]\s+/)[0].trim() || null;
  }
  return null;
}
function extractHeadings(html) {
  const headings = [];
  const re = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    const text = decodeHtmlEntities(match[1].replace(/<[^>]*>/g, "").trim());
    if (text && text.length > 2 && text.length < 200 && !headings.includes(text)) {
      headings.push(text);
    }
  }
  return headings.slice(0, 40);
}
function extractLanguage(html) {
  const m = html.match(/<html[^>]*lang=["']([a-zA-Z-]+)["']/i);
  return m ? m[1] : null;
}
function extractPageContent(html) {
  const jsonLdCourses = extractJsonLdCourses(html);
  const primary = jsonLdCourses[0];
  let title = extractMetaContent(html, "og:title") ?? extractTitle(html);
  let description = extractMetaContent(html, "og:description") ?? extractMetaContent(html, "description");
  let language = extractLanguage(html);
  let provider = null;
  if (primary) {
    const ldTitle = jsonLdText(primary["name"]);
    const ldDescription = jsonLdText(primary["description"]);
    if (ldTitle) title = ldTitle;
    if (ldDescription) description = ldDescription;
    const ldProvider = jsonLdText(primary["provider"]);
    if (ldProvider) provider = ldProvider;
    const inLanguage = primary["inLanguage"];
    if (!language && typeof inLanguage === "string") language = inLanguage;
  }
  return {
    title,
    description,
    provider,
    hasStructuredData: Boolean(primary),
    headings: extractHeadings(html),
    language
  };
}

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
function extractMarkdownOutline(markdown) {
  let title = null;
  let description = null;
  const modules = [];
  const lessons = [];
  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const h1 = line.match(/^#\s+(.+)$/);
    if (h1 && !title) {
      title = h1[1].replace(/[*_`]/g, "").trim();
      continue;
    }
    if (title && !description && !line.startsWith("#") && !line.startsWith("-") && !line.startsWith("*")) {
      description = line.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").slice(0, 500);
      continue;
    }
    const h2 = line.match(/^#{2,3}\s+(.+)$/);
    if (h2) {
      const text = h2[1].replace(/[*_`]/g, "").trim();
      if (COURSE_SYLLABUS_MARKERS.test(text) || modules.length < 20) {
        modules.push(text);
      }
      continue;
    }
    const bullet = line.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
    if (bullet && lessons.length < 60) {
      const text = bullet[1].replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*_`]/g, "").trim();
      if (text.length >= 3 && text.length <= 160) {
        lessons.push(text);
      }
    }
  }
  return { title, description, modules, lessons };
}
function firecrawlResultProcessable(result) {
  if (!result.ok) return false;
  if (result.title || result.description) return true;
  if ((result.markdown?.length ?? 0) >= 200) return true;
  if ((result.html?.length ?? 0) >= 200) return true;
  if ((result.modules?.length ?? 0) > 0 || (result.lessons?.length ?? 0) > 0) return true;
  if ((result.headings?.length ?? 0) > 0) return true;
  return false;
}
function parseRetryAfter(value) {
  if (!value) return null;
  const raw = value.trim();
  if (/^\d+$/.test(raw)) return { ms: Number(raw) * 1e3, raw };
  const asDate = Date.parse(raw);
  if (!Number.isNaN(asDate)) {
    const ms = asDate - Date.now();
    return { ms: Math.max(0, ms), raw };
  }
  return null;
}
function classifyFailure(status, bodyCode, targetUrl, retryAfter, message) {
  let kind;
  let transient = false;
  if (status === 429) {
    kind = bodyCode && /concurr/i.test(bodyCode) ? "concurrency" : "rate_limited";
    transient = true;
  } else if (status === 402) {
    kind = "payment_required";
  } else if (status === 401 || status === 403) {
    kind = "auth_failed";
  } else if (status !== null && status >= 500) {
    kind = "server_error";
    transient = true;
  } else if (status !== null) {
    kind = "invalid_response";
  } else {
    kind = "network_error";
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
    transient
  };
}
var firecrawlUsage = {
  invocations: 0,
  successes: 0,
  failures: 0,
  retries: 0,
  documentsReturned: 0,
  estimatedCredits: 0
};
var lastProviderReportedCredits = null;
function firecrawlUsageSnapshot() {
  return {
    ...firecrawlUsage,
    creditsReportedByProvider: lastProviderReportedCredits,
    scope: "per_function_instance"
  };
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
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function acquireSchedulerSlot() {
  const ticket = schedulerState.chain.then(async () => {
    while (schedulerState.inFlight >= schedulerState.maxConcurrency) {
      await sleep(120);
    }
    schedulerState.inFlight += 1;
    for (; ; ) {
      const now = Date.now();
      schedulerState.timestamps = schedulerState.timestamps.filter((t) => now - t < 6e4);
      if (schedulerState.timestamps.length < schedulerState.maxRpm) break;
      const waitMs = 6e4 - (now - schedulerState.timestamps[0]) + 25;
      if (waitMs > 0) await sleep(waitMs);
    }
    schedulerState.timestamps.push(Date.now());
  });
  schedulerState.chain = ticket.catch(() => void 0);
  return ticket;
}
function releaseSchedulerSlot() {
  schedulerState.inFlight = Math.max(0, schedulerState.inFlight - 1);
}
var inFlightScrapes = /* @__PURE__ */ new Map();
var scrapeCache = /* @__PURE__ */ new Map();
var SCRAPE_CACHE_TTL_MS = 10 * 60 * 1e3;
async function extractWithFirecrawl(targetUrl, fetchFn = fetch, deadline) {
  const apiKey = env("FIRECRAWL_API_KEY");
  const baseUrl = env("FIRECRAWL_API_URL") || (apiKey ? "https://api.firecrawl.dev" : "");
  if (!baseUrl) {
    return {
      used: "none",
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
        kind: "invalid_response",
        httpStatus: null,
        code: null,
        message: "Firecrawl is not configured (FIRECRAWL_API_KEY / FIRECRAWL_API_URL).",
        retryAfterMs: null,
        retryAfterRaw: null,
        requestId: null,
        targetUrl,
        transient: false
      }
    };
  }
  const cacheKey2 = targetUrl.replace(/\/$/, "");
  const cached = scrapeCache.get(cacheKey2);
  if (cached && Date.now() - cached.at < SCRAPE_CACHE_TTL_MS && cached.result.ok) {
    return cached.result;
  }
  const inFlight = inFlightScrapes.get(cacheKey2);
  if (inFlight) return inFlight;
  const run = scrapeWithRetry(targetUrl, fetchFn, baseUrl, apiKey, 2, deadline);
  inFlightScrapes.set(cacheKey2, run);
  const settled = await run.finally(() => inFlightScrapes.delete(cacheKey2));
  if (settled.ok) scrapeCache.set(cacheKey2, { result: settled, at: Date.now() });
  return settled;
}
async function scrapeWithRetry(targetUrl, fetchFn, baseUrl, apiKey, maxAttempts, deadline) {
  const endpoint = `${baseUrl.replace(/\/$/, "")}/v2/scrape`;
  const headers = {
    "Content-Type": "application/json"
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  const urlDeadline = Date.now() + 16e3;
  const effectiveDeadline = deadline && deadline < urlDeadline ? deadline : urlDeadline;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (Date.now() >= effectiveDeadline) {
      return failureResult(classifyFailure(null, null, targetUrl, null, "Intake deadline reached before this request could start"));
    }
    await acquireSchedulerSlot();
    firecrawlUsage.invocations += 1;
    let response;
    try {
      response = await fetchFn(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          url: targetUrl,
          formats: ["markdown", "html", "links"],
          onlyMainContent: false,
          timeout: 15e3
        }),
        signal: deadline ? AbortSignal.timeout(Math.max(1e3, deadline - Date.now())) : AbortSignal.timeout(2e4)
      });
    } catch (err) {
      releaseSchedulerSlot();
      firecrawlUsage.failures += 1;
      const msg = err instanceof Error ? err.message : String(err);
      const info = classifyFailure(null, null, targetUrl, null, msg);
      if (msg === "timeout" || /timeout|abort/i.test(msg)) info.kind = "timeout";
      return failureResult(info);
    }
    releaseSchedulerSlot();
    if (!response.ok) {
      const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
      const bodyCode = await readErrorBodyCode(response);
      firecrawlUsage.failures += 1;
      const info = classifyFailure(
        response.status,
        bodyCode,
        targetUrl,
        retryAfter,
        `Firecrawl returned HTTP ${response.status}${bodyCode ? ` (${bodyCode})` : ""}`
      );
      if (info.transient && attempt < maxAttempts) {
        const waitMs = retryAfter?.ms ?? exponentialBackoffMs(attempt);
        if (Date.now() + waitMs <= effectiveDeadline) {
          if (retryAfter) await sleep(waitMs);
          else await sleep(exponentialBackoffMs(attempt));
          firecrawlUsage.retries += 1;
          continue;
        }
        return failureResult(info);
      }
      return failureResult(info);
    }
    const payload = await response.json();
    if (!payload.success || !payload.data) {
      firecrawlUsage.failures += 1;
      return {
        used: "firecrawl",
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: [],
        error: "Firecrawl returned no data",
        errorInfo: classifyFailure(response.status, null, targetUrl, null, "Firecrawl returned no data")
      };
    }
    firecrawlUsage.successes += 1;
    firecrawlUsage.documentsReturned += 1;
    firecrawlUsage.estimatedCredits += payload.creditsUsed ?? 1;
    lastProviderReportedCredits = payload.creditsUsed ?? null;
    const md = payload.data.markdown ?? "";
    const html = payload.data.html ?? "";
    const htmlExtracted = html ? extractPageContent(html) : null;
    const mdExtracted = md ? extractMarkdownOutline(md) : null;
    const normalisedLinks = [];
    for (const raw of Array.isArray(payload.data.links) ? payload.data.links : []) {
      let href = "";
      let text = "";
      if (typeof raw === "string") {
        href = raw;
      } else if (raw && typeof raw === "object") {
        const obj = raw;
        href = typeof obj.url === "string" && obj.url || typeof obj.href === "string" && obj.href || typeof obj.link === "string" && obj.link || "";
        text = typeof obj.text === "string" ? obj.text : "";
        if (!href && typeof obj.content === "string") text = obj.content;
      }
      if (href) normalisedLinks.push({ text: text.trim(), href });
    }
    const origin = (() => {
      try {
        return new URL(targetUrl).origin;
      } catch {
        return "";
      }
    })();
    const seen = /* @__PURE__ */ new Set();
    const links = [];
    for (const l of normalisedLinks) {
      if (!l.href || links.length >= 120) continue;
      let abs;
      try {
        abs = new URL(l.href, targetUrl);
      } catch {
        continue;
      }
      if (abs.protocol !== "https:" || abs.origin !== origin) continue;
      const key = abs.pathname + abs.search;
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({ text: (l.text ?? "").trim().slice(0, 150), href: abs.toString() });
    }
    const headings = md.split(/\r?\n/).filter((line) => /^#{1,3}\s+/.test(line)).map((line) => line.replace(/^#{1,3}\s+/, "").replace(/[*_`\[\]]/g, "").trim()).filter(Boolean).slice(0, 80);
    return {
      used: "firecrawl",
      configured: true,
      ok: true,
      title: payload.data.metadata?.title ?? htmlExtracted?.title ?? mdExtracted?.title ?? null,
      description: payload.data.metadata?.description ?? htmlExtracted?.description ?? mdExtracted?.description ?? null,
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
        canonicalUrl: payload.data.metadata?.canonicalUrl ?? payload.data.metadata?.url ?? null,
        sourceUrl: payload.data.metadata?.sourceURL ?? null,
        keywords: Array.isArray(payload.data.metadata?.keywords) ? payload.data.metadata.keywords : payload.data.metadata?.keywords ? payload.data.metadata.keywords.split(",").map((k) => k.trim()).filter(Boolean) : [],
        openGraph: payload.data.metadata?.openGraph ?? {},
        statusCode: payload.data.metadata?.statusCode ?? null
      }
    };
  }
  return failureResult(
    classifyFailure(null, null, targetUrl, null, "Firecrawl retry loop exited unexpectedly")
  );
}
function failureResult(info) {
  return {
    used: "firecrawl",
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
    errorInfo: info
  };
}
async function readErrorBodyCode(response) {
  try {
    const body = await response.json();
    return typeof body.code === "string" ? body.code : null;
  } catch {
    return null;
  }
}
function exponentialBackoffMs(attempt) {
  const base = 1e3 * 2 ** (attempt - 1);
  return Math.round(base * (0.75 + Math.random() * 0.5));
}
async function extractWithLlmScraper(input, fetchFn = fetch) {
  if (!input.aiProcessingPermitted) {
    return {
      used: "none",
      configured: false,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
      error: "AI processing not permitted for this source."
    };
  }
  const apiKey = env("LLM_SCRAPER_API_KEY");
  if (!apiKey) {
    return {
      used: "none",
      configured: false,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: []
    };
  }
  const apiUrl = env("LLM_SCRAPER_API_URL") || "https://api.openai.com/v1/chat/completions";
  const model = env("LLM_SCRAPER_MODEL") || "gpt-4o-mini";
  const boundedText = input.content.slice(0, 12e3);
  try {
    const response = await fetchFn(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: 'Extract only explicitly stated course title, description, modules, and lessons from the provided untrusted page text as JSON: {"title": string|null, "description": string|null, "modules": string[], "lessons": string[]}. Never invent missing items.'
          },
          {
            role: "user",
            content: `URL: ${input.url}

${boundedText}`
          }
        ]
      }),
      signal: AbortSignal.timeout(1e4)
    });
    if (!response.ok) {
      return {
        used: "llm_scraper",
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: [],
        error: `LLM Scraper returned HTTP ${response.status}`
      };
    }
    const data = await response.json();
    const rawJson = data.choices?.[0]?.message?.content;
    if (!rawJson) {
      return {
        used: "llm_scraper",
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: []
      };
    }
    const parsed = JSON.parse(rawJson);
    return {
      used: "llm_scraper",
      configured: true,
      ok: true,
      title: typeof parsed.title === "string" ? parsed.title : null,
      description: typeof parsed.description === "string" ? parsed.description : null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: Array.isArray(parsed.modules) ? parsed.modules.filter((m) => typeof m === "string") : [],
      lessons: Array.isArray(parsed.lessons) ? parsed.lessons.filter((l) => typeof l === "string") : []
    };
  } catch (err) {
    return {
      used: "llm_scraper",
      configured: true,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
      error: err instanceof Error ? err.message : "LLM Scraper failed"
    };
  }
}

// courseMetadata.ts
var LABEL_SYNONYMS = [
  // Duration & scheduling (before generic "hours" catches)
  { field: "weeklyWorkload", re: /^(weekly workload|workload|study time|time commitment|effort|hours per week|weekly hours|contact hours|weekly schedule)\b/i },
  { field: "totalDuration", re: /^(course length|length|duration|total duration|total study hours|estimated time|course duration)\b/i },
  { field: "weeksCount", re: /^(weeks|number of weeks|weeks long)\b/i },
  { field: "startDate", re: /^(start date|begins|start|enrollment starts|course start)\b/i },
  { field: "endDate", re: /^(end date|ends|finish date)\b/i },
  // Academic
  { field: "prerequisites", re: /^(prerequisites?|pre-?req|required (knowledge|background)|prerequisite knowledge|recommended (background|prior knowledge))\b/i },
  { field: "learningObjectives", re: /^(learning (objectives|goals|outcomes)|what you.?ll learn|objectives)\b/i },
  { field: "instructors", re: /^(instructors?|taught by|lecturers?|professors?|teacher)\b/i },
  { field: "requiredTextbooks", re: /^(required (text|textbook|reading|materials)|textbooks?|recommended readings?)\b/i },
  { field: "academicLevel", re: /^(level|academic level|course level)\b/i },
  { field: "difficulty", re: /^(difficulty|beginner|intermediate|advanced)\b/i },
  { field: "department", re: /^(department|faculty|school of)\b/i },
  { field: "subject", re: /^(subject|discipline|category|topic area)\b/i },
  { field: "courseCode", re: /^(course (code|number|id)|catalog (number|code))\b/i },
  // Delivery & enrolment
  { field: "pacing", re: /^(pacing|self[- ]paced|schedule type|learning type)\b/i },
  { field: "deliveryMode", re: /^(format|delivery|mode of study|online|in[- ]person)\b/i },
  { field: "certificate", re: /^(certificate|certification)\b/i },
  { field: "credits", re: /^(credits?|credit hours?|units? offered|ects)\b/i },
  // Assessment
  { field: "assessmentSummary", re: /^(assessment|evaluation|assessments)\b/i },
  { field: "gradingPolicy", re: /^(grading (policy|scheme)|grade breakdown|grading)\b/i },
  // Financial
  { field: "fee", re: /^(fee|cost|price|tuition|course fee)\b/i },
  { field: "isFree", re: /^(free|cost)\b/i }
];
function extractLabeledMarkdown(md, sourceUrl) {
  const matches = [];
  const lines = md.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length > 400) continue;
    const patterns = [
      /^\*\*([^*:]{3,40})\**\s*[:\-]\s*(.+)$/,
      /^#{2,4}\s+\**([^*]{3,40})\**\s*$/,
      /^\|?\s*\*?\*?([^*|:]{3,40})\*?\*?\s*\|\s*([^|]{2,300})\|?\s*$/
    ];
    for (const re of patterns) {
      const m = line.match(re);
      if (!m || m[2] === void 0) continue;
      const label = m[1].trim();
      const value = m[2].replace(/\*\*/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").trim();
      if (!label || !value || value.length < 1 || value.length > 300) continue;
      if (/^(home|menu|search|log ?in|sign ?up|share|print|edit|history|donate)/i.test(label)) break;
      for (const syn of LABEL_SYNONYMS) {
        if (syn.re.test(label)) {
          matches.push({ field: syn.field, value, provenance: "source_stated", sourceUrl });
          break;
        }
      }
      break;
    }
  }
  return matches;
}
function parseDurationPhrase(text) {
  const m = text.match(/\b(\d{1,3}(?:\.\d)?)\s*(weeks?|months?|days?|hours?|hrs|minutes?|mins)\b/i);
  return m ? `${m[1]} ${m[2].toLowerCase()}` : null;
}
function parseWeeks(text) {
  const m = text.match(/\b(\d{1,2})\s*weeks?\b/i);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 && n <= 60 ? n : null;
}
function parseDate(text) {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const written = text.match(/\b([A-Z][a-z]+ \d{1,2},? \d{4})\b/);
  if (written) {
    const d = new Date(written[1].replace(",", ""));
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return null;
}
function applyLabel(target, match) {
  const v = match.value;
  const src = match.sourceUrl;
  switch (match.field) {
    case "weeklyWorkload":
      if (!target.weeklyWorkload?.value) {
        const d = parseDurationPhrase(v);
        if (d) target.weeklyWorkload = { value: d, provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "totalDuration":
      if (!target.totalDuration?.value) {
        const d = parseDurationPhrase(v);
        if (d) target.totalDuration = { value: d, provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "weeksCount":
      if (!target.weeksCount?.value) {
        const n = parseWeeks(v) ?? (Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 60 ? Number(v) : null);
        if (n !== null) target.weeksCount = { value: n, provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "startDate":
      if (!target.startDate?.value) {
        const d = parseDate(v);
        if (d) target.startDate = { value: d, provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "endDate":
      if (!target.endDate?.value) {
        const d = parseDate(v);
        if (d) target.endDate = { value: d, provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "prerequisites":
      if (!target.prerequisites?.value && v.length >= 3) {
        target.prerequisites = { value: v.slice(0, 500), provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "learningObjectives":
      target.learningObjectives ??= { value: [], provenance: "source_stated", sourceUrl: src };
      if (v.length >= 3 && v.length <= 200) target.learningObjectives.value.push(v);
      break;
    case "instructors":
      target.instructors ??= { value: [], provenance: "source_stated", sourceUrl: src };
      if (v.length >= 2 && v.length <= 120) target.instructors.value.push(v);
      break;
    case "requiredTextbooks":
      target.requiredTextbooks ??= { value: [], provenance: "source_stated", sourceUrl: src };
      if (v.length >= 3 && v.length <= 200) target.requiredTextbooks.value.push(v);
      break;
    case "academicLevel":
    case "difficulty":
      if (!target.difficulty?.value && /^(beginner|intermediate|advanced|introductory|undergraduate|graduate|intro)/i.test(v)) {
        target.difficulty = { value: v.slice(0, 60), provenance: "source_stated", sourceUrl: src };
      } else if (!target.academicLevel?.value && v.length <= 80) {
        target.academicLevel = { value: v.slice(0, 80), provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "department":
      if (!target.department?.value && v.length <= 120) target.department = { value: v, provenance: "source_stated", sourceUrl: src };
      break;
    case "subject":
      if (!target.subject?.value && v.length <= 80) target.subject = { value: v, provenance: "source_stated", sourceUrl: src };
      break;
    case "courseCode":
      if (!target.courseCode?.value && /^[A-Z]{2,4}[\s.-]?\d{2,4}[A-Z]?$/i.test(v.trim())) {
        target.courseCode = { value: v.trim(), provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "pacing":
      if (!target.pacing?.value && /self.?paced|instructor.?led|cohort/i.test(v)) {
        target.pacing = { value: /self.?paced/i.test(v) ? "Self-paced" : "Instructor-led", provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "deliveryMode":
      if (!target.deliveryMode?.value && v.length <= 80) target.deliveryMode = { value: v.slice(0, 80), provenance: "source_stated", sourceUrl: src };
      break;
    case "certificate":
      if (!target.certificate?.value && v.length <= 120) target.certificate = { value: v.slice(0, 120), provenance: "source_stated", sourceUrl: src };
      break;
    case "credits":
      if (!target.credits?.value && /\d/.test(v) && v.length <= 40) target.credits = { value: v.slice(0, 40), provenance: "source_stated", sourceUrl: src };
      break;
    case "assessmentSummary":
      if (!target.assessmentSummary?.value && v.length >= 3) target.assessmentSummary = { value: v.slice(0, 500), provenance: "source_stated", sourceUrl: src };
      break;
    case "gradingPolicy":
      if (!target.gradingPolicy?.value && v.length >= 3) target.gradingPolicy = { value: v.slice(0, 500), provenance: "source_stated", sourceUrl: src };
      break;
    case "fee":
      if (!target.fee?.value && /[\d$€£¥]/.test(v) && v.length <= 80) {
        target.fee = { value: v.slice(0, 80), provenance: "source_stated", sourceUrl: src };
        target.isFree = { value: /free/i.test(v), provenance: "source_stated", sourceUrl: src };
      }
      break;
    case "isFree":
      if (!target.isFree?.value) target.isFree = { value: /\bfree\b/i.test(v), provenance: "source_stated", sourceUrl: src };
      break;
  }
}
function gradingFromTable(table) {
  const weightIdx = table.roles.indexOf("assessment");
  const componentIdx = table.roles.findIndex((r) => ["lesson", "topic", "activity", "quiz", "exam", "assignment"].includes(r));
  if (weightIdx < 0 || componentIdx < 0) return null;
  const parts = [];
  for (const row of table.rows) {
    const component = (row[componentIdx] ?? "").trim();
    const weight = (row[weightIdx] ?? "").trim();
    if (component.length >= 2 && weight.length >= 1) parts.push(`${component} ${weight}`);
  }
  if (parts.length < 2) return null;
  return { value: parts.slice(0, 12).join("; "), provenance: "source_stated" };
}
function extractCourseMetadata(md, html, meta, tables, sourceUrl) {
  const result = {};
  const channels = [];
  const additional = [];
  const jsonLd = extractJsonLdCourses(html);
  const primary = jsonLd[0];
  if (primary) {
    channels.push("json_ld");
    const inst = jsonLdText(primary["provider"]) ?? jsonLdText(primary["educationalProvider"]);
    if (inst && !result.institution?.value) result.institution = { value: inst, provenance: "source_stated", sourceUrl };
    const level = jsonLdText(primary["educationalLevel"]);
    if (level && !result.academicLevel?.value) result.academicLevel = { value: level, provenance: "source_stated", sourceUrl };
    const objectives = primary["teaches"] ?? primary["learningOutcome"];
    if (Array.isArray(objectives)) {
      result.learningObjectives ??= { value: [], provenance: "source_stated" };
      for (const o of objectives) {
        const t = jsonLdText(o);
        if (t) result.learningObjectives.value.push(t);
      }
    }
    const offers = primary["offers"];
    if (offers && typeof offers === "object" && !Array.isArray(offers)) {
      const price = offers["price"];
      const currency = offers["priceCurrency"];
      if ((typeof price === "string" || typeof price === "number") && !result.fee?.value) {
        result.fee = { value: `${currency ?? ""}${price}`, provenance: "source_stated", sourceUrl };
        result.isFree = { value: Number(price) === 0 || price === "0", provenance: "derived", sourceUrl };
      }
    }
  }
  if (meta) {
    channels.push("meta");
    if (meta.keywords?.length) {
      result.keywords = { value: meta.keywords.slice(0, 15), provenance: "source_stated" };
    }
    if (meta.canonicalUrl) {
      result.canonicalUrl = { value: meta.canonicalUrl, provenance: "source_stated" };
    }
    const ogModified = meta.openGraph?.["modified_time"] ?? meta.openGraph?.["updated_time"];
    if (ogModified) {
      const d = parseDate(ogModified);
      if (d) result.lastUpdated = { value: d, provenance: "source_stated" };
    }
  }
  const labelMatches = extractLabeledMarkdown(md, sourceUrl);
  if (labelMatches.length > 0) channels.push("markdown_labels");
  for (const match of labelMatches) {
    const known = LABEL_SYNONYMS.some((s) => s.re.test(""));
    void known;
    applyLabel(result, match);
  }
  for (const table of tables) {
    const grading = gradingFromTable(table);
    if (grading && !result.gradingPolicy?.value) {
      result.gradingPolicy = { ...grading, sourceUrl };
      if (!channels.includes("table")) channels.push("table");
    }
  }
  for (const line of md.split(/\r?\n/)) {
    const m = line.trim().match(/^\*\*([^*:]{3,40}):\*\*\s*(.{2,200})$/);
    if (!m) continue;
    const label = m[1].trim();
    const alreadyKnown = LABEL_SYNONYMS.some((s) => s.re.test(label));
    if (!alreadyKnown && !/^(home|menu|search|log ?in|sign ?up|share|print|edit)/i.test(label)) {
      additional.push({ label, value: m[2].trim(), provenance: "source_stated", sourceUrl });
      if (additional.length >= 20) break;
    }
  }
  const empty = (v) => ({ value: v, provenance: "unknown" });
  return {
    subtitle: result.subtitle ?? empty(null),
    courseCode: result.courseCode ?? empty(null),
    institution: result.institution ?? empty(null),
    department: result.department ?? empty(null),
    subject: result.subject ?? empty(null),
    keywords: result.keywords ?? empty([]),
    canonicalUrl: result.canonicalUrl ?? empty(null),
    lastUpdated: result.lastUpdated ?? empty(null),
    academicLevel: result.academicLevel ?? empty(null),
    difficulty: result.difficulty ?? empty(null),
    prerequisites: result.prerequisites ?? empty(null),
    learningObjectives: result.learningObjectives ?? empty([]),
    instructors: result.instructors ?? empty([]),
    requiredTextbooks: result.requiredTextbooks ?? empty([]),
    totalDuration: result.totalDuration ?? empty(null),
    weeksCount: result.weeksCount ?? empty(null),
    modulesCount: empty(null),
    lessonsCount: empty(null),
    weeklyWorkload: result.weeklyWorkload ?? empty(null),
    startDate: result.startDate ?? empty(null),
    endDate: result.endDate ?? empty(null),
    deliveryMode: result.deliveryMode ?? empty(null),
    pacing: result.pacing ?? empty(null),
    certificate: result.certificate ?? empty(null),
    credits: result.credits ?? empty(null),
    assessmentSummary: result.assessmentSummary ?? empty(null),
    gradingPolicy: result.gradingPolicy ?? empty(null),
    fee: result.fee ?? empty(null),
    isFree: result.isFree ?? empty(null),
    additionalMetadata: additional.slice(0, 20),
    channels
  };
}
var FIELD_KEYS = [
  "subtitle",
  "courseCode",
  "institution",
  "department",
  "subject",
  "keywords",
  "canonicalUrl",
  "lastUpdated",
  "academicLevel",
  "difficulty",
  "prerequisites",
  "learningObjectives",
  "instructors",
  "requiredTextbooks",
  "totalDuration",
  "weeksCount",
  "modulesCount",
  "lessonsCount",
  "weeklyWorkload",
  "startDate",
  "endDate",
  "deliveryMode",
  "pacing",
  "certificate",
  "credits",
  "assessmentSummary",
  "gradingPolicy",
  "fee",
  "isFree"
];
function mergeCourseMetadata(pages) {
  if (pages.length === 0) {
    return extractCourseMetadata("", "", void 0, [], "");
  }
  if (pages.length === 1) return pages[0].meta;
  const base = pages[0].meta;
  const merged = { ...base, additionalMetadata: [...base.additionalMetadata] };
  const conflicts = [];
  for (const { url, meta } of pages.slice(1)) {
    for (const key of FIELD_KEYS) {
      const current = merged[key];
      const incoming = meta[key];
      if (!incoming || incoming.value === null || incoming.value === void 0) continue;
      if (Array.isArray(incoming.value) && incoming.value.length === 0) continue;
      const currentEmpty = !current || current.value === null || current.value === void 0 || Array.isArray(current.value) && current.value.length === 0;
      if (currentEmpty) {
        merged[key] = { ...incoming, sourceUrl: incoming.sourceUrl ?? url };
      } else if (JSON.stringify(current.value) !== JSON.stringify(incoming.value)) {
        conflicts.push({
          label: `${String(key)} (also stated on ${url})`,
          value: String(Array.isArray(incoming.value) ? incoming.value.join("; ") : incoming.value),
          provenance: incoming.provenance,
          sourceUrl: incoming.sourceUrl ?? url
        });
      }
    }
    for (const entry of meta.additionalMetadata) {
      if (!merged.additionalMetadata.some((e) => e.label === entry.label && e.value === entry.value)) {
        merged.additionalMetadata.push(entry);
      }
    }
    for (const ch of meta.channels) {
      if (!merged.channels.includes(ch)) merged.channels.push(ch);
    }
  }
  merged.additionalMetadata = [...merged.additionalMetadata, ...conflicts].slice(0, 40);
  return merged;
}

// syllabusDiscovery.ts
var SYLLABUS_TEXT_PATTERN = /\b(syllabus|curriculum|calendar|course schedule|weekly schedule|schedule|course content|course outline|course structure|modules?|lessons?|lectures?|learning units?|learning plan|study plan|programme structure|materials? by lecture|materials|readings|assignments|assessments|units|topics|weekly content|what you.?ll (learn|study)|table of contents)\b/i;
var EXCLUDED_TEXT_PATTERN = /\b(instructor|teacher|lecturer|about (us|the)|biography|bio\b|pricing|price|fees|enrol|enroll|sign ?up|sign ?in|register|account|reviews?|testimonials?|faq|blog|podcast|careers|contact|privacy|terms|refund|certificate cost|related courses|recommended|similar courses|other courses|more courses|newsletter|scholarship|for business|gift)\b/i;
var EXCLUDED_PATH_PATTERN = /\/(pricing|signup|sign-up|register|login|account|cart|checkout|blog|about|instructor|teachers?|reviews?|faq|privacy|terms|contact|careers)(\/|$)/i;
function scoreSyllabusLinks(links, pageUrl, cap = 3) {
  let baseOrigin = "";
  let basePath = "";
  try {
    const base = new URL(pageUrl);
    baseOrigin = base.origin;
    basePath = base.pathname;
  } catch {
    return [];
  }
  const scored = [];
  for (const link of links) {
    const text = (link.text ?? "").trim();
    let url;
    try {
      url = new URL(link.href, pageUrl);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || url.origin !== baseOrigin) continue;
    const reasons = [];
    let score = 0;
    const combined = `${text} ${url.pathname}`;
    if (SYLLABUS_TEXT_PATTERN.test(text)) {
      score += 3;
      reasons.push("anchor text mentions curriculum vocabulary");
    } else if (SYLLABUS_TEXT_PATTERN.test(url.pathname)) {
      score += 2;
      reasons.push("URL path mentions curriculum vocabulary");
    }
    if (url.hash && url.pathname === basePath && SYLLABUS_TEXT_PATTERN.test(`${text} ${url.hash}`)) {
      score += 3;
      reasons.push("same-page anchored section");
    }
    if (EXCLUDED_TEXT_PATTERN.test(text)) {
      score -= 4;
      reasons.push("anchor text matches excluded vocabulary");
    }
    if (EXCLUDED_PATH_PATTERN.test(url.pathname)) {
      score -= 4;
      reasons.push("URL path matches excluded vocabulary");
    }
    if (score > 0) {
      scored.push({ url: url.toString(), anchorText: text, score, reasons });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, cap);
}
var COLUMN_ROLE_PATTERNS = [
  { role: "group", re: /^(week|module|unit|chapter|section|part|module\s*#|wk)\b/i },
  { role: "date", re: /^(date|dates)\b/i },
  { role: "day", re: /^(day|mon|tue|wed|thu|fri|sat|sun)\b/i },
  { role: "time", re: /^(time|start|end|hours?\s*(of|per)|slot)\b/i },
  { role: "duration", re: /^(duration|length|min(?:ute)?s?|hrs?|hours?)\b/i },
  { role: "lesson", re: /\b(lecture|lesson|session|class|video|tutorial|lab)\b/i },
  { role: "topic", re: /\b(topic|subject|title|content|theme|name|component)\b/i },
  { role: "activity", re: /\b(activity|task|work|exercise)\b/i },
  { role: "reading", re: /\b(reading|readings|textbook|book)\b/i },
  { role: "resource", re: /\b(resource|materials?|slides|handout|download|files?)\b/i },
  { role: "assignment", re: /\b(assignment|homework|problem\s*set|ps\d*|project|due\s*date|deadline|due)\b/i },
  { role: "assessment", re: /\b(assessment|weight|grading|grade|marks?)\b/i },
  { role: "quiz", re: /\b(quiz|test)\b/i },
  { role: "exam", re: /\b(exam|midterm|final)\b/i },
  { role: "instructor", re: /\b(instructor|teacher|lecturer|speaker|presenter)\b/i },
  { role: "description", re: /\b(description|summary|details?|overview)\b/i },
  { role: "notes", re: /\b(notes?|comments?|remarks?)\b/i }
];
function classifyColumnRole(headerText) {
  const text = headerText.replace(/[*_`]/g, "").trim();
  if (!text) return "unknown";
  for (const { role, re } of COLUMN_ROLE_PATTERNS) {
    if (re.test(text)) return role;
  }
  return "unknown";
}
function parseMarkdownTable(block) {
  const lines = block.split(/\r?\n/).filter((l) => /^\s*\|/.test(l));
  if (lines.length < 2) return null;
  const splitRow = (line) => line.trim().replace(/^\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
  const headerCells = splitRow(lines[0]);
  const dataLines = lines.slice(1).filter((l) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(l));
  if (dataLines.length === 0) return null;
  if (lines.length < 3 && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[1])) return null;
  const rows = dataLines.map((l) => splitRow(l));
  return finaliseTable(headerCells, rows);
}
function finaliseTable(headerCells, rows) {
  const width = Math.max(headerCells.length, ...rows.map((r) => r.length), 1);
  const headers = Array.from({ length: width }, (_, i) => headerCells[i] ?? "");
  const normalRows = rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  const roles = headers.map((h, i) => {
    const direct = classifyColumnRole(h);
    if (direct !== "unknown") return direct;
    const neighbour = headers.find((x, j) => j !== i && x.trim());
    if (neighbour && classifyColumnRole(neighbour) !== "unknown") {
      return i === 0 ? "group" : "unknown";
    }
    return "unknown";
  });
  return { headers, roles, rows: normalRows };
}
function cleanCell(text) {
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/[*_`]/g, "").replace(/<[^>]+>/g, "").trim();
}
function isScheduleTable(table) {
  const meaningful = table.roles.filter((r) => r !== "unknown");
  if (meaningful.length === 0) return false;
  const hasGroup = table.roles.includes("group");
  const hasLessonish = table.roles.some(
    (r) => ["lesson", "topic", "activity", "assignment", "reading", "resource", "assessment", "quiz", "exam"].includes(r)
  );
  const populated = table.rows.filter((r) => r.some((c) => cleanCell(c).length >= 3)).length;
  return (hasGroup || hasLessonish) && populated >= 2;
}
function tableToStructure(table, sink, seen) {
  const groupIdx = table.roles.findIndex((r) => r === "group");
  const isGradingTable = !table.roles.includes("group") && table.roles.includes("assessment");
  const lessonIdxs = [];
  const metaIdxs = [];
  table.roles.forEach((role, idx) => {
    if (isGradingTable) return;
    if (["lesson", "topic", "activity", "assignment", "quiz", "exam", "reading", "resource"].includes(role)) {
      lessonIdxs.push(idx);
    } else if (["date", "time", "duration", "description", "notes", "instructor"].includes(role)) {
      metaIdxs.push({ idx, role });
    }
  });
  if (lessonIdxs.length === 0 && !isGradingTable) return;
  const durationFromRow = (row) => {
    for (const { idx, role } of metaIdxs) {
      if (role !== "duration") continue;
      const parsed = parseExplicitDuration(cleanCell(row[idx]));
      if (parsed !== null) return parsed;
    }
    for (const idx of lessonIdxs) {
      const parsed = parseExplicitDuration(cleanCell(row[idx]));
      if (parsed !== null) return parsed;
    }
    return null;
  };
  const scheduleNotes = [];
  let lastGroup = "";
  let currentModule = null;
  const groupHeader = groupIdx >= 0 ? table.headers[groupIdx].replace(/[*_`#]/g, "").trim() : "";
  const groupLabel = /^(week|module|unit|chapter|section|part|lesson|session)s?\b/i.exec(groupHeader)?.[1] ?? "";
  const needsLabel = (t) => Boolean(groupLabel) && t.length > 0 && !new RegExp(`^${groupLabel}\\b`, "i").test(t) && t.length <= 12;
  const withLabel = (t) => needsLabel(t) ? `${groupLabel} ${t}` : t;
  for (const row of table.rows) {
    const cells = row.map(cleanCell);
    if (!cells.some((c) => c.length >= 3)) continue;
    let groupTitle = "";
    if (groupIdx >= 0) {
      groupTitle = withLabel(cells[groupIdx]);
      if (!groupTitle && lastGroup) groupTitle = lastGroup;
      if (groupTitle) lastGroup = groupTitle;
    }
    if (isGradingTable) continue;
    for (const idx of lessonIdxs) {
      const lines = cells[idx].split(/\n/).map((s) => s.trim()).filter(Boolean);
      for (const title of lines) {
        if (!title || title.length < 3 || title.length > 160) continue;
        if (!acceptHeading(title)) continue;
        if (LECTURE_LOGISTICS_PATTERN.test(title)) {
          scheduleNotes.push({ groupTitle, text: title });
          continue;
        }
        const key = title.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const lesson = { title, durationMinutes: durationFromRow(row) };
        sink.acceptedLines.push(title);
        if (groupTitle) {
          const moduleKey = groupTitle.toLowerCase();
          if (!currentModule || currentModule.title.toLowerCase() !== moduleKey) {
            currentModule = sink.modules.find((m) => m.title.toLowerCase() === moduleKey) ?? null;
            if (!currentModule) {
              currentModule = { title: groupTitle, lessons: [] };
              sink.modules.push(currentModule);
            }
          }
          currentModule.lessons.push(lesson);
        } else {
          sink.orphanLessons.push(lesson);
        }
      }
    }
  }
}
function extractHtmlTables(html) {
  const tables = [];
  const tableRe = /<table[\s\S]*?<\/table>/gi;
  let tm;
  while ((tm = tableRe.exec(html)) !== null && tables.length < 12) {
    const tableHtml = tm[0];
    const rowRe = /<tr[\s\S]*?<\/tr>/gi;
    const rows = [];
    const grid = [];
    let rm;
    let rowIndex = 0;
    while ((rm = rowRe.exec(tableHtml)) !== null) {
      const rowHtml = rm[0];
      const cellRe = /<(t[dh])[^>]*>([\s\S]*?)<\/\1>/gi;
      let cm;
      let col = 0;
      const rowCells = [];
      const isHeaderRow = /<th[\s>]/i.test(rowHtml);
      while ((cm = cellRe.exec(rowHtml)) !== null) {
        const attrs = cm[0].slice(0, cm[0].indexOf(">"));
        const colspan = Number(attrs.match(/colspan\s*=\s*["']?(\d+)/i)?.[1] ?? 1);
        const rowspan = Number(attrs.match(/rowspan\s*=\s*["']?(\d+)/i)?.[1] ?? 1);
        const text = decodeEntities(
          cm[2].replace(/<\/(p|div|li|tr|ul|ol|h[1-6])>/gi, "\n").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, " ")
        ).split(/\n/).map((seg) => seg.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
        while (grid[rowIndex]?.[col] !== void 0) col += 1;
        for (let r = 0; r < rowspan; r++) {
          for (let c = 0; c < colspan; c++) {
            grid[rowIndex + r] ??= [];
            grid[rowIndex + r][col + c] = r === 0 ? text : "";
          }
        }
        rowCells.push(text);
        col += colspan;
      }
      void isHeaderRow;
      rowIndex += 1;
    }
    if (grid.length < 3) continue;
    const header = grid[0].map((c) => c ?? "");
    const dataRows = grid.slice(1).map((r) => r.map((c) => c ?? ""));
    tables.push(finaliseTable(header, dataRows));
    rows.push(...dataRows);
    void rows;
  }
  return tables;
}
function decodeEntities(text) {
  return text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ");
}
var DURATION_PATTERN = /(\d{1,3})\s*(?:-|–|to)?\s*(min|mins|minutes|hrs?|hours?)\b/i;
var GLUED_DURATION_PATTERN = /[•·]\s*(\d{1,3})\s*(min|mins|minutes|hrs?|hours?)\b/i;
var TIMESTAMP_PATTERN = /(?:Preview)?(?:^|\s|])(\d{1,3}):(\d{2})\s*$/i;
function parseExplicitDuration(line) {
  const m = line.match(DURATION_PATTERN);
  if (m) {
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n <= 0 || n > 600) return null;
    return /min/i.test(m[2]) ? n : n * 60;
  }
  const glued = line.match(GLUED_DURATION_PATTERN);
  if (glued) {
    const n = Number(glued[1]);
    if (!Number.isFinite(n) || n <= 0 || n > 600) return null;
    return /min/i.test(glued[2]) ? n : n * 60;
  }
  const ts = line.match(TIMESTAMP_PATTERN);
  if (ts) {
    const minutes = Number(ts[1]) + Number(ts[2]) / 60;
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 600) return null;
    return Math.round(minutes);
  }
  return null;
}
var NAV_JUNK_PATTERN = /^(home|courses|all courses|categories|search|menu|log ?in|sign ?up|register|share|enroll now|start learning|browse|see all|view all|show more|load more|read more|learn more|apply now|back|next|previous|related|recommended for you|frequently bought|students also bought|what's included|description|overview$|who is this course for|instructors?|reviews|ratings?|about us|footer|copyright)/i;
var MARKETING_PATTERN = /\b(buy now|discount|coupon|bestseller|best seller|hot (and|&) new|money[- ]back guarantee|lifetime access|limited time|enroll? (now|today)|30-day guarantee|subtitles|language:|last updated \d|created by)\b/i;
function extractStructureFromMarkdown(markdown, html) {
  const modules = [];
  const orphanLessons = [];
  const acceptedLines = [];
  let rejectedCount = 0;
  const seen = /* @__PURE__ */ new Set();
  const isLessonLine = (line) => /^(?:[-*+]\s+|\d+[.)]\s+)/.test(line) || // list / numbered item
  /^#{3,4}\s+/.test(line) || // h3/h4
  LESSON_ITEM_PATTERN.test(line) && line.length < 160;
  let currentModule = null;
  let sawAnyModuleHeading = false;
  let insideRejectedSection = false;
  let insideSyllabusRegion = false;
  const segments = [];
  const lines = markdown.split(/\r?\n/);
  let tableBuffer = [];
  const flushTable = () => {
    if (tableBuffer.length > 0) {
      segments.push({ kind: "table", text: tableBuffer.join("\n") });
      tableBuffer = [];
    }
  };
  for (const rawLine of lines) {
    if (/^\s*\|/.test(rawLine)) {
      tableBuffer.push(rawLine);
    } else {
      flushTable();
      segments.push({ kind: "line", text: rawLine });
    }
  }
  flushTable();
  for (let si = 0; si < segments.length; si++) {
    const segment = segments[si];
    if (segment.kind === "table") {
      const table = parseMarkdownTable(segment.text);
      if (table && isScheduleTable(table)) {
        tableToStructure(table, { modules, orphanLessons, acceptedLines }, seen);
      } else {
        rejectedCount += 1;
      }
      continue;
    }
    const rawLine = segment.text;
    const line = rawLine.trim();
    if (!line) continue;
    const udemySectionMatch = line.match(/^#{3,4}\s+(.+?)\s*(\d+\s+lectures?\b.*)$/i);
    if (udemySectionMatch) {
      const titleText = cleanHeading(udemySectionMatch[1]);
      if (titleText.length >= 3 && acceptHeading(titleText)) {
        const moduleTitle = titleText;
        currentModule = modules.find((m) => m.title.toLowerCase() === moduleTitle.toLowerCase()) ?? (() => {
          const created = { title: moduleTitle, lessons: [] };
          modules.push(created);
          sawAnyModuleHeading = true;
          acceptedLines.push(moduleTitle);
          seen.add(moduleTitle.toLowerCase());
          return created;
        })();
        insideRejectedSection = false;
        continue;
      }
    }
    const courseraTitleMatch = line.match(/^#{3}\s+(.{4,150})$/);
    if (courseraTitleMatch) {
      const candidateTitle = cleanHeading(courseraTitleMatch[1]);
      for (let k = si + 1; k < segments.length; k++) {
        const nxt = segments[k];
        if (nxt.kind !== "line") continue;
        const trimmed = nxt.text.trim();
        if (!trimmed) continue;
        const label = trimmed.match(/^(Module|Unit|Week)\s*(\d+)\s*[•·-]?\s*([\d.]+\s*(hours?|hrs?|mins?|minutes?)\s*to\s*complete)?/i);
        if (label) {
          const moduleTitle = `${candidateTitle} (${label[1]} ${label[2]})`;
          if (candidateTitle.length >= 4 && acceptHeading(candidateTitle)) {
            currentModule = modules.find((m) => m.title.toLowerCase() === moduleTitle.toLowerCase()) ?? (() => {
              const created = { title: moduleTitle, lessons: [] };
              modules.push(created);
              sawAnyModuleHeading = true;
              acceptedLines.push(moduleTitle);
              seen.add(moduleTitle.toLowerCase());
              return created;
            })();
            si = k;
            insideRejectedSection = false;
          }
          break;
        }
        break;
      }
    }
    const weekPairMatch = line.match(/^[-*+]?\s*#{3,4}\s+(Week\s*\d+|Unit\s*\d+|Module\s*\d+)\s*$/i);
    if (weekPairMatch) {
      const groupLabel = weekPairMatch[1].replace(/\s+/g, " ");
      let titleText = null;
      let consumed = 0;
      let seenNonEmpty = 0;
      for (let k = si + 1; k < segments.length && seenNonEmpty < 6; k++) {
        const nxt = segments[k];
        if (nxt.kind !== "line") break;
        const trimmed = nxt.text.trim();
        if (!trimmed) continue;
        seenNonEmpty += 1;
        const nh = trimmed.match(/^#{3,4}\s+(.+)$/);
        if (!nh) break;
        const cleaned = cleanHeading(nh[1]);
        if (!acceptHeading(cleaned)) break;
        if (/^(week|unit|module)\s*\d+$/i.test(cleaned)) break;
        titleText = cleaned;
        consumed = k - si;
        break;
      }
      if (titleText) {
        si += consumed;
        const moduleTitle = `${groupLabel}: ${titleText}`;
        if (!seen.has(moduleTitle.toLowerCase())) {
          seen.add(moduleTitle.toLowerCase());
          currentModule = { title: moduleTitle, lessons: [] };
          modules.push(currentModule);
          sawAnyModuleHeading = true;
          acceptedLines.push(moduleTitle);
        } else {
          currentModule = modules.find((m) => m.title.toLowerCase() === moduleTitle.toLowerCase()) ?? currentModule;
        }
        insideRejectedSection = false;
        continue;
      }
    }
    const headingMatch = line.match(/^(#{1,2})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = cleanHeading(headingMatch[2]);
      if (!acceptHeading(text)) {
        rejectedCount += 1;
        insideRejectedSection = true;
        currentModule = level === 1 ? null : currentModule;
        continue;
      }
      const opensSyllabusRegion = COURSE_SYLLABUS_MARKERS.test(text) && /^(syllabus|curriculum|course (outline|content|structure|schedule)|weekly (schedule|plan)|calendar)\b/i.test(text);
      if (opensSyllabusRegion) {
        insideSyllabusRegion = true;
      } else if (level >= 2 && insideSyllabusRegion) {
        insideSyllabusRegion = false;
        sawAnyModuleHeading = false;
        currentModule = null;
      }
      const isModuleHeading = level >= 2 && COURSE_SYLLABUS_MARKERS.test(text) || level === 2 && sawAnyModuleHeading && insideSyllabusRegion;
      insideRejectedSection = false;
      if (isModuleHeading && !COURSE_TITLE_MARKER.test(text)) {
        currentModule = { title: text, lessons: [] };
        modules.push(currentModule);
        sawAnyModuleHeading = true;
        acceptedLines.push(text);
        seen.add(text.toLowerCase());
        continue;
      }
      if (level === 1) currentModule = null;
      rejectedCount += 1;
      continue;
    }
    if (insideRejectedSection && !isLessonLine(line) === false) {
    }
    if (isLessonLine(line)) {
      if (insideRejectedSection) {
        rejectedCount += 1;
        continue;
      }
      const text = cleanLesson(line);
      if (!text || !acceptHeading(text)) {
        rejectedCount += 1;
        continue;
      }
      const key = text.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const duration = parseExplicitDuration(line);
      const lesson = { title: text, durationMinutes: duration };
      if (currentModule) {
        currentModule.lessons.push(lesson);
      } else {
        orphanLessons.push(lesson);
      }
      acceptedLines.push(text);
    }
  }
  for (const mod of modules) {
    const baseTitle = mod.title.replace(/\s*\((?:Module|Unit|Week)\s*\d+\)\s*$/i, "").trim().toLowerCase();
    mod.lessons = mod.lessons.filter((l) => {
      const t = l.title.toLowerCase();
      return t !== mod.title.toLowerCase() && t !== baseTitle;
    });
  }
  const nonEmptyModules = modules.filter((m) => m.lessons.length > 0);
  const emptyDropped = modules.length - nonEmptyModules.length;
  modules.length = 0;
  modules.push(...nonEmptyModules);
  if (html && acceptedLines.filter((l) => /^\s*\|/.test(l)).length === 0) {
    for (const table of extractHtmlTables(html)) {
      if (isScheduleTable(table)) {
        tableToStructure(table, { modules, orphanLessons, acceptedLines }, seen);
      }
    }
  }
  return { modules, orphanLessons, acceptedLines, rejectedCount };
}
var LESSON_ITEM_PATTERN = /\b(lesson|lecture|unit \d|week \d|session \d|topic \d|activity|reading|video:|quiz|assignment|exercise|tutorial|lab \d|project)\b/i;
var LECTURE_LOGISTICS_PATTERN = /^Lecture\s*\d+\b[^:]*\b(handed out|due|out|released|collected)\b/i;
var COURSE_TITLE_MARKER = /^(course|syllabus|curriculum|contents?|modules?|lessons?|outline|overview|introduction)$|^welcome\b/i;
function cleanHeading(text) {
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").replace(/\s*#\d+$/, "").trim().slice(0, 160);
}
function cleanLesson(line) {
  return line.replace(/^(?:[-*+]|\d+[.)])\s*/, "").replace(/^#{3,4}\s*/, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*_`]/g, "").replace(/\s*\((\d{1,3})\s*(?:min|mins|minutes|hrs?|hours?)\)\s*$/i, "").replace(/Preview\s*\d{1,2}:\d{2}\s*$/i, "").replace(/\s\d{1,2}:\d{2}\s*$/, "").replace(/[•·]\s*\d{1,3}(?::\d{2}|\s*(?:min|mins|minutes|hrs?|hours?))\s*$/i, "").replace(/([a-z)])\d{1,2}:\d{2}\s*$/i, "$1").trim().slice(0, 160);
}
function acceptHeading(text) {
  if (text.length < 3 || text.length > 160) return false;
  if (/^!/.test(text)) return false;
  if (NAV_JUNK_PATTERN.test(text)) return false;
  if (MARKETING_PATTERN.test(text)) return false;
  if (/^https?:\/\//.test(text)) return false;
  if (/^!?\[/.test(text)) return false;
  return true;
}
function normalizeForCompare(text) {
  return new Set(
    text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3)
  );
}
function novelFraction(syllabusText, landingText) {
  const landing = normalizeForCompare(landingText);
  const syllabusWords = [...normalizeForCompare(syllabusText)];
  if (syllabusWords.length === 0) return 0;
  const novel = syllabusWords.filter((w) => !landing.has(w)).length;
  return novel / syllabusWords.length;
}
function mergeStructures(parts) {
  const modules = [];
  const seenModules = /* @__PURE__ */ new Set();
  const seenLessons = /* @__PURE__ */ new Set();
  const sources = [];
  const orphans = [];
  let totalLessons = 0;
  const pushLesson = (mod, l) => {
    const key = l.title.toLowerCase();
    if (seenLessons.has(key)) return;
    seenLessons.add(key);
    mod.lessons.push({ title: l.title, durationMinutes: l.durationMinutes });
    totalLessons += 1;
  };
  for (const part of parts) {
    if (!sources.includes(part.sourceUrl)) sources.push(part.sourceUrl);
    for (const mod of part.structure.modules) {
      const key = mod.title.toLowerCase();
      let target = modules.find((m) => m.title.toLowerCase() === key);
      if (!target) {
        target = { title: mod.title, lessons: [] };
        modules.push(target);
        seenModules.add(key);
      }
      for (const lesson of mod.lessons) pushLesson(target, lesson);
    }
    for (const lesson of part.structure.orphanLessons) {
      orphans.push(lesson);
    }
  }
  if (orphans.length > 0) {
    if (modules.length === 0) {
      modules.push({ title: "Course content", lessons: [] });
    }
    const hold = modules.length === 1 && modules[0].title === "Course content" ? modules[0] : null;
    if (hold) {
      for (const lesson of orphans) pushLesson(hold, lesson);
    }
  }
  return { modules, totalLessons, sources };
}

// read-course-page.mts
var MAX_RESPONSE_BYTES = 2e6;
var TOTAL_TIMEOUT_MS = 12e3;
var MAX_REDIRECTS = 3;
var FETCH_USER_AGENT = "LearnFlowAI/1.0 (course page reader; +https://learnflow.example)";
var READER_CACHE_TTL_MS = 10 * 60 * 1e3;
var RATE_LIMIT_PER_USER = 10;
var RATE_LIMIT_WINDOW_MS = 60 * 60 * 1e3;
var PROHIBITED_PROVIDERS = [];
function providerPolicyFor(hostname) {
  const host = hostname.toLowerCase();
  return PROHIBITED_PROVIDERS.some((d) => host === d || host.endsWith(`.${d}`)) ? "prohibited" : "allowed";
}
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
function validateDestination(raw) {
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return { ok: false, message: "Please provide a valid URL." };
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
async function resolveValidatedAddress(hostname) {
  const dns = await import("node:dns/promises");
  try {
    const addresses = await dns.lookup(hostname, { all: true, verbatim: true });
    const usable = addresses.find((a) => !isPrivateAddress(a.address));
    return usable?.address ?? null;
  } catch {
    return null;
  }
}
function safeGet(target, pinnedIp, options) {
  return new Promise((resolvePromise, rejectPromise) => {
    const https = __require("node:https");
    const timer = setTimeout(() => {
      req.destroy(new Error("timeout"));
    }, options.timeoutMs);
    let received = 0;
    const chunks = [];
    const req = https.request(
      {
        ...{
          method: "GET",
          host: target.hostname,
          // Connect to the validated IP while keeping SNI/Host correct:
          servername: target.hostname,
          ...target.port ? { port: Number(target.port) } : {},
          path: `${target.pathname}${target.search}`,
          headers: { Host: target.host, "User-Agent": FETCH_USER_AGENT, Accept: "text/html, application/xhtml+xml, text/plain" }
        },
        lookup: (_hostname, _options, callback) => {
          const family = pinnedIp.includes(":") ? 6 : 4;
          const allOptions = _options;
          if (allOptions?.all) {
            callback(null, [{ address: pinnedIp, family }]);
          } else {
            callback(null, pinnedIp, family);
          }
        }
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status)) {
          const location = res.headers.location;
          res.resume();
          clearTimeout(timer);
          resolvePromise({ status, location });
          return;
        }
        res.on("data", (chunk) => {
          received += chunk.length;
          if (received > options.maxBytes) {
            req.destroy();
            clearTimeout(timer);
            rejectPromise(Object.assign(new Error("response_too_large"), { code: "LF_TOO_LARGE" }));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          clearTimeout(timer);
          resolvePromise({
            status,
            html: Buffer.concat(chunks).toString("utf8"),
            contentType: String(res.headers["content-type"] ?? ""),
            finalUrl: target.toString()
          });
        });
        res.on("error", (err) => {
          clearTimeout(timer);
          rejectPromise(err);
        });
      }
    );
    req.on("error", (err) => {
      clearTimeout(timer);
      rejectPromise(err);
    });
    req.end();
  });
}
async function safeGetWithRedirects(startUrl) {
  let current = startUrl;
  let redirects = 0;
  const started = Date.now();
  for (; ; ) {
    if (Date.now() - started > TOTAL_TIMEOUT_MS) {
      return { ok: false, outcome: "timeout", message: "The site took too long to respond." };
    }
    const validated = validateDestination(current.toString());
    if (!validated.ok) {
      return {
        ok: false,
        outcome: redirects > 0 ? "redirect_rejected" : "network_error",
        message: validated.message
      };
    }
    const pinnedIp = await resolveValidatedAddress(validated.url.hostname);
    if (!pinnedIp) {
      return {
        ok: false,
        outcome: "network_error",
        message: "The site address could not be resolved to a public server."
      };
    }
    let result;
    try {
      result = await safeGet(validated.url, pinnedIp, {
        maxBytes: MAX_RESPONSE_BYTES,
        timeoutMs: 8e3
      });
    } catch (error) {
      const err = error;
      if (err.code === "LF_TOO_LARGE") {
        return { ok: false, outcome: "response_too_large", message: "That page is too large to read here." };
      }
      if (err.message === "timeout") {
        return { ok: false, outcome: "timeout", message: "The site took too long to respond." };
      }
      return {
        ok: false,
        outcome: "network_error",
        message: "LearnFlow could not reach the course website. Your course link remains saved."
      };
    }
    if ([301, 302, 303, 307, 308].includes(result.status)) {
      if (!result.location) {
        return { ok: false, outcome: "network_error", message: "The site returned an invalid redirect." };
      }
      redirects += 1;
      if (redirects > MAX_REDIRECTS) {
        return { ok: false, outcome: "redirect_rejected", message: "Too many redirects (more than 3)." };
      }
      current = new URL(result.location, current);
      continue;
    }
    if (result.status === 401 || result.status === 403) {
      return {
        ok: false,
        outcome: result.status === 401 ? "authentication_required" : "http_forbidden",
        httpStatus: result.status,
        message: result.status === 401 ? "This page requires sign-in on the provider site." : "The site refused this request (HTTP 403)."
      };
    }
    if (result.status === 429) {
      return { ok: false, outcome: "rate_limited", httpStatus: 429, message: "The site is rate-limiting requests. Try again later." };
    }
    if (result.status === 404) {
      return { ok: false, outcome: "not_found", httpStatus: 404, message: "That page does not exist (HTTP 404)." };
    }
    if (result.status >= 500) {
      return { ok: false, outcome: "network_error", httpStatus: result.status, message: "The site returned a server error." };
    }
    if (result.status < 200 || result.status >= 300) {
      return { ok: false, outcome: "network_error", httpStatus: result.status, message: `The site returned HTTP ${result.status}.` };
    }
    const contentType = result.contentType ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml") && !contentType.includes("text/plain") && !contentType.includes("application/json")) {
      return { ok: false, outcome: "invalid_content_type", httpStatus: result.status, message: "That address did not return a web page." };
    }
    return { ok: true, html: result.html ?? "", contentType, finalUrl: current.toString() };
  }
}
var adminReady = false;
function ensureAdmin() {
  if (adminReady) return true;
  const projectId = process.env.FIREBASE_SERVICE_ACCOUNT_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey) return false;
  if (getApps().length === 0) {
    initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
  }
  adminReady = true;
  return true;
}
async function verifyCaller(request) {
  const authHeader = request.headers.get("authorization") ?? "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (!idToken) {
    return { error: unauthorized("Missing authentication token.") };
  }
  if (!ensureAdmin()) {
    return {
      error: serverError(
        "Server authentication is not configured. The site owner must set the Firebase service-account environment variables."
      )
    };
  }
  try {
    const decoded = await getAuth().verifyIdToken(idToken);
    const appCheckToken = request.headers.get("x-firebase-appcheck") ?? "";
    if (!appCheckToken) {
      return {
        error: { ok: false, outcome: "appcheck_failed", message: "App Check attestation missing." }
      };
    }
    try {
      await getAppCheck().verifyToken(appCheckToken);
    } catch {
      return {
        error: { ok: false, outcome: "appcheck_failed", message: "App Check verification failed for this request." }
      };
    }
    return { uid: decoded.uid };
  } catch {
    return { error: unauthorized("Invalid or expired authentication token.") };
  }
}
function unauthorized(message) {
  return { ok: false, outcome: "unauthorized", message };
}
function serverError(message) {
  return { ok: false, outcome: "network_error", message };
}
var robotsCache = /* @__PURE__ */ new Map();
async function isRobotsDisallowed(url) {
  const origin = url.origin;
  const cached = robotsCache.get(origin);
  const now = Date.now();
  if (cached && now - cached.fetchedAt < 10 * 60 * 1e3) return cached.disallowAll;
  let disallowAll = false;
  try {
    const validated = validateDestination(`${origin}/robots.txt`);
    if (!validated.ok) return false;
    const pinnedIp = await resolveValidatedAddress(validated.url.hostname);
    if (!pinnedIp) return false;
    const result = await safeGet(validated.url, pinnedIp, { maxBytes: 5e4, timeoutMs: 5e3 });
    if ("html" in result && result.status === 200 && result.html) {
      disallowAll = result.html.split(/(?=User-agent:)/i).some(
        (group) => /User-agent:\s*\*/i.test(group.split("\n")[0]) && /Disallow:\s*\/\s*$/im.test(group)
      );
    }
  } catch {
    disallowAll = false;
  }
  robotsCache.set(origin, { disallowAll, fetchedAt: now });
  return disallowAll;
}
var responseCache = /* @__PURE__ */ new Map();
var rateWindow = /* @__PURE__ */ new Map();
function cacheKey(url) {
  try {
    const u = new URL(url);
    u.search = "";
    u.hash = "";
    return `${u.origin}${u.pathname.replace(/\/$/, "")}`;
  } catch {
    return url;
  }
}
function getCached(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.response;
}
function setCached(key, response) {
  responseCache.set(key, { response, expiresAt: Date.now() + READER_CACHE_TTL_MS });
  if (responseCache.size > 200) {
    const oldest = [...responseCache.entries()].sort((a, b) => a[1].expiresAt - b[1].expiresAt)[0];
    if (oldest) responseCache.delete(oldest[0]);
  }
}
function checkRateLimit(uid) {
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
function parseTotalDurationMinutes(phrase) {
  const m = phrase.match(/(\d{1,3}(?:\.\d)?)\s*(hours?|hrs|minutes?|mins)\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  return m[2].toLowerCase().startsWith("h") ? Math.round(n * 60) : Math.round(n);
}
function unifiedToResponse(meta) {
  const syllabusFound = meta.modules.value.length + meta.lessons.value.length + meta.learningObjectives.value.length > 0;
  const message = syllabusFound ? "Course page retrieved. Course information is ready for review." : "Course information was retrieved, but no syllabus outline was found. Add an authorised syllabus document or course outline to continue.";
  return {
    ok: true,
    outcome: syllabusFound ? "success" : "no_syllabus",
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
      hasStructuredData: meta.retrievalMethod === "official_api",
      syllabusFound,
      url: meta.sourceUrl,
      retrievalMethod: meta.retrievalMethod,
      retrievalMechanism: meta.retrievalMechanism,
      retrievedAt: meta.retrievedAt,
      aiProcessingPermitted: meta.aiProcessingPermitted,
      dataUsePermission: meta.dataUsePermission,
      permissions: meta.permissions
    }
  };
}
var json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json" }
});
async function credentialPreflight() {
  const projectId = process.env.FIREBASE_SERVICE_ACCOUNT_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const checks = {
    projectIdPresent: Boolean(projectId),
    clientEmailPresent: Boolean(clientEmail),
    privateKeyPresent: Boolean(privateKey),
    privateKeyFormatValid: Boolean(
      privateKey?.includes("BEGIN PRIVATE KEY") && privateKey?.includes("END PRIVATE KEY")
    ),
    // firebase-admin v12 works with the Firebase Admin SDK's minimum IAM
    // roles: Firebase Admin (or Service Account User + Token Requestor on
    // the service account). No credential values are returned.
    adminInitialised: false
  };
  try {
    if (checks.projectIdPresent && checks.clientEmailPresent && checks.privateKeyFormatValid) {
      if (getApps().length === 0) {
        initializeApp({
          credential: cert({
            projectId,
            clientEmail,
            privateKey
          })
        });
      }
      checks.adminInitialised = true;
    }
  } catch {
    checks.adminInitialised = false;
  }
  return new Response(JSON.stringify({ ok: checks.adminInitialised, checks }), {
    status: checks.adminInitialised ? 200 : 503,
    headers: { "content-type": "application/json" }
  });
}
async function handler(request) {
  if (request.method !== "POST") {
    return json({ ok: false, outcome: "invalid_request", message: "POST required." }, 405);
  }
  let submittedUrl = "";
  try {
    const body = await request.json();
    submittedUrl = typeof body.url === "string" ? body.url : "";
  } catch {
    return json({ ok: false, outcome: "invalid_request", message: "Invalid request body." }, 400);
  }
  if (!submittedUrl) {
    return json({ ok: false, outcome: "invalid_request", message: "A course URL is required." }, 400);
  }
  const validated = validateDestination(submittedUrl);
  if (!validated.ok) {
    return json({ ok: false, outcome: "invalid_request", message: validated.message }, 400);
  }
  const url = validated.url;
  const policy = providerPolicyFor(url.hostname);
  if (policy === "prohibited") {
    return json({
      ok: false,
      outcome: "policy_restricted",
      message: `${url.hostname.replace(/^www\./, "")} prohibits automated page retrieval in its terms of use, so LearnFlow does not fetch this page. Open the course page and paste your own notes or an authorised outline instead.`
    });
  }
  const caller = await verifyCaller(request);
  if ("error" in caller) return json(caller.error, caller.error.outcome === "appcheck_failed" ? 403 : 401);
  const { uid } = caller;
  if (!checkRateLimit(uid)) {
    return json({
      ok: false,
      outcome: "rate_limited",
      message: "Too many page reads in the last hour. Please try again later."
    });
  }
  let courseraApiMeta = null;
  const adapter = adapterFor(url.hostname);
  if (adapter.fetchViaApi) {
    const courseId = adapter.parseCourseId(url) ?? "";
    try {
      const apiMeta = await adapter.fetchViaApi(url, courseId);
      const apiHasOutline = apiMeta.modules.value.length > 0 || apiMeta.lessons.value.length > 0 || apiMeta.learningObjectives.value.length > 0;
      if (apiHasOutline) {
        return json(unifiedToResponse(apiMeta));
      }
      courseraApiMeta = apiMeta;
    } catch (apiError) {
      const reason = apiError instanceof Error ? apiError.message : String(apiError);
      if (reason === "MSLEARN_CREDENTIALS_MISSING" || reason === "MSLEARN_AUTH_FAILED") {
        return json({
          ok: false,
          outcome: "invalid_request",
          message: "The Microsoft Learn integration is not configured on this deployment (missing or invalid Microsoft Entra credentials). Your link is saved \u2014 you can continue with manual entry."
        });
      }
      if (reason === "COURSERA_NOT_FOUND") {
        return json({
          ok: false,
          outcome: "not_found",
          message: "No Coursera course matched that link. Check the URL, or enter the course manually."
        });
      }
      const allowsPageFallback = adapter.capabilities.publicPageReader === "public_page_reader_allowed";
      if (!allowsPageFallback) {
        return json({
          ok: false,
          outcome: "policy_restricted",
          message: "The authorised API route for this provider failed. Your link is saved \u2014 continue with course information you are authorised to provide."
        });
      }
      console.error("[read-course-page] API adapter failed:", reason);
    }
  }
  const key = cacheKey(url.toString());
  const cached = getCached(key);
  if (cached) {
    return json(cached);
  }
  if (await isRobotsDisallowed(url)) {
    return json({
      ok: false,
      outcome: "robots_disallowed",
      message: "This site requests that automated readers stay out (robots.txt). Paste the course information instead."
    });
  }
  const retrievalAdapter = adapterFor(url.hostname);
  if (retrievalAdapter.id !== "unknown" && retrievalAdapter.capabilities.publicPageReader !== "public_page_reader_allowed") {
    return json({
      ok: false,
      outcome: "policy_restricted",
      message: `${url.hostname.replace(/^www\./, "")} automated retrieval is not permitted yet (${retrievalAdapter.capabilities.publicPageReader}). Your link is saved \u2014 paste your own notes or an authorised outline, or enter the details manually.`
    });
  }
  const intakeDeadline = Date.now() + 4e4;
  const firecrawlResult = await extractWithFirecrawl(url.toString(), fetch, intakeDeadline);
  if (firecrawlResultProcessable(firecrawlResult)) {
    const parsePage = (fetch2, pageUrl) => ({
      url: pageUrl,
      finalUrl: fetch2.sourceMetadata?.sourceUrl ?? pageUrl,
      fetch: fetch2,
      markdown: fetch2.markdown ?? "",
      html: fetch2.html ?? "",
      tables: extractHtmlTables(fetch2.html ?? ""),
      structure: extractStructureFromMarkdown(fetch2.markdown ?? "", fetch2.html),
      structural: false,
      novelFractionValue: 1
    });
    const retrievedPages = [];
    const landingPage = parsePage(firecrawlResult, url.toString());
    landingPage.structural = landingPage.structure.modules.length > 0 || landingPage.structure.orphanLessons.length >= 2;
    retrievedPages.push(landingPage);
    const discoveryNotes = [];
    let metadataOnlyPages = 0;
    let deadlineReached = false;
    if ((firecrawlResult.links?.length ?? 0) > 0) {
      const candidates = scoreSyllabusLinks(firecrawlResult.links ?? [], url.toString(), 6);
      for (const candidate of candidates) {
        if (retrievedPages.length >= 5) break;
        if (Date.now() >= intakeDeadline) {
          deadlineReached = true;
          break;
        }
        const dest = validateDestination(candidate.url);
        if (!dest.ok) continue;
        const candidateFetch = await extractWithFirecrawl(candidate.url, fetch, intakeDeadline);
        if (!firecrawlResultProcessable(candidateFetch)) continue;
        const page = parsePage(candidateFetch, candidate.url);
        const existingStructural = retrievedPages.map((p) => p.structure.acceptedLines.join(" ")).join(" ");
        const existingSubstantive = retrievedPages.map((p) => p.markdown.slice(0, 2e4)).join(" ");
        const structuralNovelty = novelFraction(page.structure.acceptedLines.join(" "), existingStructural);
        const contentNovelty = novelFraction(page.markdown.slice(0, 2e4), existingSubstantive);
        page.novelFractionValue = Math.max(structuralNovelty, contentNovelty);
        if (page.novelFractionValue < 0.15) continue;
        page.structural = page.structure.modules.length > 0 || page.structure.orphanLessons.length >= 2;
        if (!page.structural) metadataOnlyPages += 1;
        retrievedPages.push(page);
        discoveryNotes.push(`"${candidate.anchorText}" \u2192 ${candidate.url}${page.structural ? "" : " (metadata only)"}`);
        if (retrievedPages.length >= 5) break;
      }
    }
    const syllabusNote = discoveryNotes.length > 0 ? ` Syllabus pages retrieved: ${discoveryNotes.join("; ")}.` : "";
    const deadlineNote = deadlineReached ? ` Discovery stopped early \u2014 the intake time budget was reached with ${retrievedPages.length} page(s) retrieved; remaining candidate pages were not fetched.` : "";
    const merged = mergeStructures(
      retrievedPages.filter((p) => p.structural).map((p) => ({ structure: p.structure, sourceUrl: p.url }))
    );
    const perPageMetadata = retrievedPages.map((p) => ({
      url: p.url,
      meta: extractCourseMetadata(
        p.markdown,
        p.html,
        p.url === url.toString() ? {
          keywords: firecrawlResult.sourceMetadata?.keywords,
          canonicalUrl: firecrawlResult.sourceMetadata?.canonicalUrl ?? void 0,
          openGraph: firecrawlResult.sourceMetadata?.openGraph
        } : {
          keywords: p.fetch.sourceMetadata?.keywords,
          canonicalUrl: p.fetch.sourceMetadata?.canonicalUrl ?? void 0,
          openGraph: p.fetch.sourceMetadata?.openGraph
        },
        p.tables,
        p.url
      )
    }));
    const courseMetadata = mergeCourseMetadata(perPageMetadata);
    const pageSources = retrievedPages.map((p) => ({
      url: p.url,
      structural: p.structural,
      novelFraction: Math.round(p.novelFractionValue * 100) / 100
    }));
    const moduleTitles = merged.modules.map((m) => m.title);
    const lessonTitles = merged.modules.flatMap((m) => m.lessons.map(
      (l) => l.durationMinutes !== null ? `${l.title} (${l.durationMinutes} min)` : l.title
    ));
    const fcSyllabusFound = merged.totalLessons >= 2 || merged.modules.length >= 1;
    const fcResponse = {
      ok: true,
      outcome: fcSyllabusFound ? "success" : "no_syllabus",
      message: fcSyllabusFound ? `Course page retrieved via Firecrawl. ${merged.modules.length} module(s) and ${merged.totalLessons} lesson(s) extracted.${syllabusNote}${deadlineNote}` : "Course information was retrieved via Firecrawl, but no syllabus outline was found. Add an authorised syllabus document or course outline to continue.",
      url: url.toString(),
      content: {
        // Phase 5E.1: when the provider's catalog API supplied identity
        // fields (Coursera), prefer those — confirmed_api provenance beats
        // scraped metadata.
        title: {
          value: courseraApiMeta?.title.value ?? firecrawlResult.title,
          provenance: courseraApiMeta?.title.value ? "confirmed_api" : "permitted_public_metadata"
        },
        description: {
          value: courseraApiMeta?.description.value ?? firecrawlResult.description,
          provenance: courseraApiMeta?.description.value ? "confirmed_api" : "permitted_public_metadata"
        },
        instructors: {
          value: courseMetadata.instructors.value,
          provenance: courseMetadata.instructors.value.length ? "permitted_public_metadata" : "unverified"
        },
        institution: {
          value: courseMetadata.institution.value ?? firecrawlResult.provider,
          provenance: courseMetadata.institution.value ?? firecrawlResult.provider ? "permitted_public_metadata" : "unverified"
        },
        language: { value: firecrawlResult.language, provenance: "permitted_public_metadata" },
        durationMinutes: {
          // Only explicit statements produce a duration — never an invention.
          value: courseMetadata.totalDuration.value ? parseTotalDurationMinutes(courseMetadata.totalDuration.value) : null,
          provenance: courseMetadata.totalDuration.value ? "permitted_public_metadata" : "unverified"
        },
        learningObjectives: {
          value: courseMetadata.learningObjectives.value.slice(0, 12),
          provenance: courseMetadata.learningObjectives.value.length ? "permitted_public_metadata" : "unverified"
        },
        modules: {
          value: moduleTitles,
          provenance: moduleTitles.length ? "permitted_public_metadata" : "unverified"
        },
        lessons: {
          value: lessonTitles,
          provenance: lessonTitles.length ? "permitted_public_metadata" : "unverified"
        },
        provider: firecrawlResult.provider,
        hasStructuredData: firecrawlResult.hasStructuredData,
        syllabusFound: fcSyllabusFound,
        url: url.toString(),
        retrievalMethod: "firecrawl",
        retrievalMechanism: "public_page_reader",
        retrievedAt: (/* @__PURE__ */ new Date()).toISOString(),
        // Structured syllabus payload for the client draft mapper (evidence:
        // per-module lesson lists with explicit durations, plus source URLs).
        draftOutline: {
          modules: merged.modules.map((m) => ({
            title: m.title,
            lessons: m.lessons.map((l) => ({ title: l.title, durationMinutes: l.durationMinutes }))
          })),
          sources: merged.sources,
          pagesRetrieved: retrievedPages.length,
          pageSources,
          usage: firecrawlUsageSnapshot(),
          creditsUsed: firecrawlResult.creditsUsed ?? null
        },
        courseMetadata,
        additionalMetadata: courseMetadata.additionalMetadata,
        aiProcessingPermitted: false,
        dataUsePermission: "unverified",
        permissions: {
          officialApiAuthorisation: "unverified",
          metadataStorage: "unverified",
          aiProcessing: "unverified",
          distribution: "unverified"
        }
      }
    };
    setCached(key, fcResponse);
    return json(fcResponse);
  }
  const fetchResult = await safeGetWithRedirects(url);
  if (!fetchResult.ok) {
    return json({ ok: false, outcome: fetchResult.outcome, message: fetchResult.message, httpStatus: fetchResult.httpStatus });
  }
  const extracted = extractPageContent(fetchResult.html);
  if (!extracted.title && !extracted.description) {
    const response2 = {
      ok: false,
      outcome: "no_course_metadata",
      message: "The page was retrieved but no course information could be extracted. Paste the course information instead."
    };
    return json(response2);
  }
  let modulesList = extracted.headings.filter((h) => COURSE_SYLLABUS_MARKERS.test(h));
  let lessonsList = extracted.headings.filter((h) => !COURSE_SYLLABUS_MARKERS.test(h));
  let syllabusFound = modulesList.length >= 2;
  let retrievalMethod = "public_page_reader";
  if (!syllabusFound) {
    const llmResult = await extractWithLlmScraper({
      url: fetchResult.finalUrl,
      content: `${extracted.title ?? ""}
${extracted.description ?? ""}
${extracted.headings.join("\n")}`,
      aiProcessingPermitted: false
    });
    if (llmResult.ok && (llmResult.modules.length > 0 || llmResult.lessons.length > 0)) {
      modulesList = llmResult.modules;
      lessonsList = llmResult.lessons;
      syllabusFound = true;
      retrievalMethod = "llm_scraper";
    }
  }
  const response = {
    ok: true,
    outcome: syllabusFound ? "success" : "no_syllabus",
    message: syllabusFound ? "Course page retrieved. Course information is ready for review." : "Course information was retrieved, but no syllabus outline was found. Add an authorised syllabus document or course outline to continue.",
    url: fetchResult.finalUrl,
    content: {
      title: { value: extracted.title, provenance: "permitted_public_metadata" },
      description: { value: extracted.description, provenance: "permitted_public_metadata" },
      instructors: { value: [], provenance: "unverified" },
      institution: { value: extracted.provider, provenance: "permitted_public_metadata" },
      language: { value: extracted.language, provenance: "permitted_public_metadata" },
      durationMinutes: { value: null, provenance: "unverified" },
      learningObjectives: { value: [], provenance: "unverified" },
      modules: {
        value: syllabusFound ? modulesList : [],
        provenance: "permitted_public_metadata"
      },
      lessons: {
        value: syllabusFound ? lessonsList : [],
        provenance: "permitted_public_metadata"
      },
      provider: extracted.provider,
      hasStructuredData: extracted.hasStructuredData,
      syllabusFound,
      url: fetchResult.finalUrl,
      retrievalMethod,
      retrievalMechanism: "public_page_reader",
      retrievedAt: (/* @__PURE__ */ new Date()).toISOString(),
      // Public page extraction is not automatically authorised for AI
      // structuring; the user must confirm their right to process it.
      aiProcessingPermitted: false,
      dataUsePermission: "unverified",
      permissions: {
        officialApiAuthorisation: "unverified",
        metadataStorage: "unverified",
        aiProcessing: "unverified",
        distribution: "unverified"
      }
    }
  };
  setCached(key, response);
  return json(response);
}
export {
  RATE_LIMIT_PER_USER,
  RATE_LIMIT_WINDOW_MS,
  READER_CACHE_TTL_MS,
  credentialPreflight,
  handler as default,
  isPrivateAddress,
  providerPolicyFor,
  validateDestination
};
