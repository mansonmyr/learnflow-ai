// netlify/functions-src/web-research.mts
import { getAppCheck as getAppCheck2 } from "firebase-admin/app-check";
import { getAuth as getAuth2 } from "firebase-admin/auth";
import { initializeApp as initializeApp2, cert as cert2, getApps as getApps2 } from "firebase-admin/app";

// netlify/functions-src/read-course-page.mts
import {
  initializeApp,
  cert,
  getApps
} from "firebase-admin/app";
import { getAppCheck } from "firebase-admin/app-check";
import { getAuth } from "firebase-admin/auth";

// netlify/functions-src/providerConnectors.ts
var LEARN_SLUG_TTL = 10 * 60 * 1e3;

// netlify/functions-src/read-course-page.mts
var READER_CACHE_TTL_MS = 10 * 60 * 1e3;
var RATE_LIMIT_WINDOW_MS = 60 * 60 * 1e3;
var PROHIBITED_PROVIDERS = ["udemy.com"];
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

// netlify/functions-src/web-research.mts
function env(name) {
  return process.env[name];
}
function firecrawlBaseUrl() {
  const key = env("FIRECRAWL_API_KEY");
  const url = env("FIRECRAWL_API_URL");
  if (url) return url.replace(/\/$/, "");
  if (key) return "https://api.firecrawl.dev";
  return null;
}
function firecrawlKey() {
  return env("FIRECRAWL_API_KEY");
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
  const projectId = env("FIREBASE_SERVICE_ACCOUNT_PROJECT_ID");
  const clientEmail = env("FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL");
  const privateKey = env("FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY");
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
  return providerPolicyFor(hostname) === "prohibited";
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
  return { ok: true, tool: "web_search", data: { sources, resultCount: sources.length } };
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
    scrapeOptions: { formats: [format], onlyMainContent: true }
  };
  const crawlOptions = { maxDepth };
  if (allowedPaths.length > 0) crawlOptions.includePaths = allowedPaths;
  if (excludedPaths.length > 0) crawlOptions.excludePaths = excludedPaths;
  body.crawlOptions = crawlOptions;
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
          retrievedAt: (/* @__PURE__ */ new Date()).toISOString()
        }
      };
    }
  }
  return { ok: false, tool: "crawl_website", reason: "timeout", message: "The crawl did not finish within the time budget." };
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
    default:
      return json({ ok: false, reason: "invalid_request", message: "Unknown tool. Use web_search, fetch_webpage or crawl_website." }, 400);
  }
}
var config = { path: "/.netlify/functions/web-research" };
var web_research_default = handler;
export {
  RESEARCH_LIMITS,
  config,
  web_research_default as default,
  toolCrawlWebsite,
  toolFetchWebpage,
  toolWebSearch,
  validateResearchUrl
};
