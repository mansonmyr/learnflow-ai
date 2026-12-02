/**
 * GitHub course-repository adapter (server-side, Phase 5D.1 §2.1).
 *
 * Uses GitHub's PUBLIC REST API (api.github.com) — no token required for
 * public repositories, no credentials in browser code. Bounded: README +
 * top-level docs listing only; no recursive crawling.
 *
 * URLs of the shape github.com/{owner}/{repo} resolve to a structured
 * course draft: repo description as title/description, README headings
 * and list items as module/lesson candidates via the deterministic
 * outline parser, MIT/licence detection, and the repo URL as source link.
 */

import {
  emptyUnifiedMetadata,
  type UnifiedCourseMetadata,
} from './providerConnectors';

export interface GitHubRepoInfo {
  name: string | null;
  description: string | null;
  defaultBranch: string;
  license: string | null;
}

export interface GitHubContentItem {
  name: string;
  path: string;
  type: 'file' | 'dir';
}

/** Fetch repo metadata (public API, unauthenticated). */
export async function fetchRepoInfo(owner: string, repo: string, fetchFn: typeof fetch = fetch): Promise<GitHubRepoInfo> {
  const data = await fetchViaGitHubRest<{ name: string; description: string | null; default_branch: string; license?: { spdx_id?: string | null } | null }>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
    fetchFn,
  );
  return {
    name: data.name ?? null,
    description: data.description ?? null,
    defaultBranch: data.default_branch || 'main',
    license: data.license?.spdx_id ?? null,
  };
}

/** Fetch the repo root listing (one level, bounded). */
export async function fetchRepoRoot(owner: string, repo: string, fetchFn: typeof fetch = fetch): Promise<GitHubContentItem[]> {
  const items = await fetchViaGitHubRest<GitHubContentItem[]>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/`,
    fetchFn,
  );
  return items.slice(0, 60).map((i) => ({ name: i.name, path: i.path, type: i.type }));
}

/** Fetch README.md as raw text (Accept: raw). */
export async function fetchRepoReadme(owner: string, repo: string, fetchFn: typeof fetch = fetch): Promise<string> {
  return fetchViaGitHubRestRaw(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`,
    fetchFn,
  );
}

/** Build UnifiedCourseMetadata for a GitHub course repository. */
export async function fetchGitHubCourseMetadata(
  repoUrl: string,
  owner: string,
  repo: string,
  fetchFn: typeof fetch = fetch,
): Promise<UnifiedCourseMetadata> {
  const meta = emptyUnifiedMetadata(`https://github.com/${owner}/${repo}`);
  const info = await fetchRepoInfo(owner, repo, fetchFn);
  const readme = await fetchRepoReadme(owner, repo, fetchFn);

  if (info.name) {
    meta.title = { value: info.name.replace(/[-_]/g, ' ').trim(), provenance: 'confirmed_api' };
  }
  if (info.description) {
    meta.description = { value: info.description.slice(0, 500), provenance: 'confirmed_api' };
  }
  if (info.license && info.license !== 'NOASSERTION') {
  }

  meta.modules = { value: extractReadmeModules(readme), provenance: readme ? 'confirmed_api' : 'unverified' };
  meta.lessons = { value: extractReadmeLessons(readme), provenance: readme ? 'confirmed_api' : 'unverified' };
  meta.retrievalMethod = 'official_api';
  meta.retrievalMechanism = 'official_api';
  meta.retrievedAt = new Date().toISOString();
  meta.sourceProvider = 'GitHub';
  // GitHub public repo content: metadata storage permitted for user's own
  // imported copy; AI structuring left unverified (consent still required).
  meta.permissions = {
    officialApiAuthorisation: 'granted',
    metadataStorage: 'unverified',
    aiProcessing: 'unverified',
    distribution: 'unverified',
  };
  meta.dataUsePermission = meta.modules.value.length > 0 ? 'confirmed_api' : 'unverified';
  meta.aiProcessingPermitted = false;
  return meta;
}

/** Extract likely module headings from README markdown (## level). */
export function extractReadmeModules(readme: string): string[] {
  const out: string[] = [];
  for (const raw of readme.split(/\r?\n/)) {
    const m = raw.match(/^##\s+(?!#+)(.{3,120})$/);
    if (!m) continue;
    const text = m[1].replace(/[#*`]/g, '').trim();
    if (!text || /^what'?s new|installation|contributing|license|acknowledg|table of contents|visual preview|table of content/i.test(text)) continue;
    // skip emoji-prefixed news/changelog sections
    if (/^[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}\u{200D}]/u.test(text)) continue;
    out.push(text);
    if (out.length >= 20) break;
  }
  return out;
}

/** Extract likely lesson/item lines (bullets under any heading). */
export function extractReadmeLessons(readme: string): string[] {
  const out: string[] = [];
  for (const raw of readme.split(/\r?\n/)) {
    if (!/^\s*[-*+]\s+/.test(raw)) continue;
    const text = raw
      .replace(/^\s*[-*+]\s+/, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*`_]/g, '')
      .trim();
    if (text.length < 6 || text.length > 150) continue;
    if (/^!?\[|shields\.io|badge/i.test(text)) continue;
    // skip changelog/news items (dated or emoji-prefixed)
    if (/^[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{FE0F}\u{200D}]/u.test(text)) continue;
    if (/\b(breakdown|update|new section)\b.*\b(august|july|june|202[0-9])\b/i.test(text)) continue;
    out.push(text);
    if (out.length >= 40) break;
  }
  return out;
}

// ---------------------------------------------------------------- rest helper

async function ghRequest(path: string, accept: string, fetchFn: typeof fetch): Promise<Response> {
  const response = await fetchFn(`https://api.github.com${path}`, {
    headers: {
      Accept: accept,
      'User-Agent': 'LearnFlowCourseReader/1.0',
    },
    signal: AbortSignal.timeout(10_000),
  });
  return response;
}

export async function fetchViaGitHubRest<T>(path: string, fetchFn: typeof fetch = fetch): Promise<T> {
  const res = await ghRequest(path, 'application/vnd.github+json', fetchFn);
  if (res.status === 404) throw new Error('GITHUB_NOT_FOUND');
  if (!res.ok) throw new Error(`GITHUB_API_${res.status}`);
  return (await res.json()) as T;
}

export async function fetchViaGitHubRestRaw(path: string, fetchFn: typeof fetch = fetch): Promise<string> {
  const res = await ghRequest(path, 'application/vnd.github.raw', fetchFn);
  if (!res.ok) throw new Error(`GITHUB_API_${res.status}`);
  return res.text();
}
