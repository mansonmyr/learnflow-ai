/**
 * Public GitHub repository course importer.
 *
 * Uses the official GitHub REST API without requiring a Personal Access Token.
 * Extracts structured curriculum hierarchies from README.md, ROADMAP.md,
 * SUMMARY.md, _toctree.yml (data-only), Markdown/MDX lesson files, and
 * Jupyter notebooks (Markdown cells & headings only — never executes code).
 *
 * Produces a standard LearnFlow CourseDraft (sourceType: 'github') with
 * branch, commit SHA, licence, attribution, source links, and explicit
 * missing-duration markers.
 */
import {
  SCHEMA_VERSION,
  emptyManualDraft,
  validateCourseDraft,
  type CourseDraft,
  type ModuleDraft,
  type TaskDraft,
} from './courseSchema';

const GITHUB_API_BASE = 'https://api.github.com';
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_FILE_BYTES = 512_000; // 512 KB cap for text curriculum files
const MAX_EXTRA_FILES_FETCH = 12; // bounded file fetches per import

export type ParsedGitHubUrl = {
  owner: string;
  repo: string;
  branch?: string;
  subpath?: string;
  canonicalUrl: string;
};

export type GitHubImportErrorCode =
  | 'INVALID_GITHUB_URL'
  | 'REPO_NOT_FOUND_OR_PRIVATE'
  | 'BRANCH_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'NO_CURRICULUM_FOUND'
  | 'NETWORK_ERROR'
  | 'TIMEOUT';

export class GitHubImportError extends Error {
  readonly code: GitHubImportErrorCode;
  readonly httpStatus?: number;
  readonly resetAtIso?: string;

  constructor(
    code: GitHubImportErrorCode,
    message: string,
    options: { httpStatus?: number; resetAtIso?: string } = {},
  ) {
    super(message);
    this.name = 'GitHubImportError';
    this.code = code;
    this.httpStatus = options.httpStatus;
    this.resetAtIso = options.resetAtIso;
  }
}

export type GitHubImportOptions = {
  /** Optional branch override; defaults to repository's default_branch or URL branch. */
  branch?: string;
  /** Optional custom fetch for deterministic testing. */
  fetchFn?: typeof fetch;
  /** Progress callback for UI feedback. */
  onStage?: (stage: string) => void;
};

type CachedEntry = {
  etag?: string;
  data: unknown;
};

const apiCache = new Map<string, CachedEntry>();

export function clearGitHubImportCache(): void {
  apiCache.clear();
}

/**
 * Parse a GitHub repository URL into owner, repo, and optional branch.
 * Performs zero network activity.
 */
export function parseGitHubRepoUrl(rawUrl: string): ParsedGitHubUrl | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (parsed.username || parsed.password) return null;

  const host = parsed.hostname.toLowerCase();
  if (host !== 'github.com' && host !== 'www.github.com') return null;

  const segments = parsed.pathname
    .replace(/\.git$/i, '')
    .split('/')
    .filter(Boolean);

  if (segments.length < 2) return null;
  const [owner, repo, kind, ...rest] = segments;
  if (!/^[a-z0-9._-]+$/i.test(owner) || !/^[a-z0-9._-]+$/i.test(repo)) {
    return null;
  }

  let branch: string | undefined;
  let subpath: string | undefined;
  if ((kind === 'tree' || kind === 'blob') && rest.length > 0) {
    branch = decodeURIComponent(rest[0]);
    if (rest.length > 1) {
      subpath = rest.slice(1).map(decodeURIComponent).join('/');
    }
  }

  return {
    owner,
    repo,
    branch,
    subpath,
    canonicalUrl: `https://github.com/${owner}/${repo}`,
  };
}

export function isGitHubRepoUrl(rawUrl: string): boolean {
  return parseGitHubRepoUrl(rawUrl) !== null;
}

// ------------------------------------------------------------------ REST API

async function githubGetJson<T>(
  path: string,
  fetchFn: typeof fetch,
): Promise<T> {
  const url = `${GITHUB_API_BASE}${path}`;
  const cached = apiCache.get(url);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (cached?.etag) {
    headers['If-None-Match'] = cached.etag;
  }

  let response: Response;
  try {
    response = await fetchFn(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/timeout|abort/i.test(msg)) {
      throw new GitHubImportError(
        'TIMEOUT',
        'GitHub took too long to respond. Check your connection and try again.',
      );
    }
    throw new GitHubImportError(
      'NETWORK_ERROR',
      'Could not reach GitHub. Check your internet connection and try again.',
    );
  }

  if (response.status === 304 && cached) {
    return cached.data as T;
  }

  if (response.status === 404) {
    throw new GitHubImportError(
      'REPO_NOT_FOUND_OR_PRIVATE',
      'This GitHub repository could not be found or is private. Public repositories do not require a token, while private repositories are not supported in this importer.',
      { httpStatus: 404 },
    );
  }

  if (response.status === 403 || response.status === 429) {
    const remaining = response.headers.get('x-ratelimit-remaining');
    const resetHeader = response.headers.get('x-ratelimit-reset');
    const resetAtIso = resetHeader
      ? new Date(Number(resetHeader) * 1000).toISOString()
      : undefined;
    if (remaining === '0' || response.status === 429) {
      throw new GitHubImportError(
        'RATE_LIMITED',
        resetAtIso
          ? `GitHub API rate limit reached for unauthenticated requests. Try again after ${new Date(resetAtIso).toLocaleTimeString()}.`
          : 'GitHub API rate limit reached for unauthenticated requests. Please wait a few minutes and try again.',
        { httpStatus: response.status, resetAtIso },
      );
    }
    throw new GitHubImportError(
      'REPO_NOT_FOUND_OR_PRIVATE',
      'GitHub denied access to this resource (HTTP 403).',
      { httpStatus: 403 },
    );
  }

  if (!response.ok) {
    throw new GitHubImportError(
      'NETWORK_ERROR',
      `GitHub API returned HTTP ${response.status}.`,
      { httpStatus: response.status },
    );
  }

  const data = (await response.json()) as T;
  const etag = response.headers.get('etag') ?? undefined;
  apiCache.set(url, { etag, data });
  return data;
}

function decodeBase64Utf8(base64: string): string {
  const cleaned = base64.replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

type GitHubContentResponse = {
  type?: string;
  size?: number;
  encoding?: string;
  content?: string;
};

async function fetchRepoFileText(
  owner: string,
  repo: string,
  path: string,
  ref: string,
  fetchFn: typeof fetch,
): Promise<string | null> {
  try {
    const encodedPath = path
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const data = await githubGetJson<GitHubContentResponse>(
      `/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
      fetchFn,
    );
    if (data.type !== 'file') return null;
    if (typeof data.size === 'number' && data.size > MAX_FILE_BYTES) return null;
    if (data.encoding === 'base64' && typeof data.content === 'string') {
      return decodeBase64Utf8(data.content);
    }
    return null;
  } catch (err) {
    if (err instanceof GitHubImportError && err.code === 'RATE_LIMITED') {
      throw err;
    }
    return null;
  }
}

// ------------------------------------------------------------------ Parsers

export type ToctreeSection = {
  title: string;
  items: { title: string; local?: string }[];
};

/**
 * Safe data-only YAML parser for Hugging Face `_toctree.yml` files.
 * Never evaluates YAML tags or executes code.
 */
export function parseToctreeYaml(yamlText: string): ToctreeSection[] {
  const sections: ToctreeSection[] = [];
  let currentSection: ToctreeSection | null = null;
  let inSectionsList = false;
  let pendingItem: { title?: string; local?: string } | null = null;

  const stripQuotes = (raw: string): string => {
    const trimmed = raw.trim();
    if (
      (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
      return trimmed.slice(1, -1);
    }
    return trimmed;
  };

  const flushPendingItem = () => {
    if (currentSection && pendingItem?.title) {
      currentSection.items.push({
        title: pendingItem.title,
        local: pendingItem.local,
      });
    }
    pendingItem = null;
  };

  for (const rawLine of yamlText.split(/\r?\n/)) {
    const line = rawLine.replace(/\t/g, '  ');
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    // Top-level `- sections:` or `- title:`
    const topTitleMatch = line.match(/^-\s+title:\s*(.+)$/);
    if (topTitleMatch) {
      flushPendingItem();
      currentSection = { title: stripQuotes(topTitleMatch[1]), items: [] };
      sections.push(currentSection);
      inSectionsList = false;
      continue;
    }

    if (/^\s*sections:\s*$/.test(line)) {
      inSectionsList = true;
      continue;
    }

    if (inSectionsList && currentSection) {
      const itemLocalMatch = line.match(/^\s+-\s+local:\s*(.+)$/);
      if (itemLocalMatch) {
        flushPendingItem();
        pendingItem = { local: stripQuotes(itemLocalMatch[1]) };
        continue;
      }
      const itemTitleBulletMatch = line.match(/^\s+-\s+title:\s*(.+)$/);
      if (itemTitleBulletMatch) {
        flushPendingItem();
        pendingItem = { title: stripQuotes(itemTitleBulletMatch[1]) };
        continue;
      }
      const keyValMatch = line.match(/^\s+(title|local):\s*(.+)$/);
      if (keyValMatch && pendingItem) {
        pendingItem[keyValMatch[1] as 'title' | 'local'] = stripQuotes(keyValMatch[2]);
      }
    }
  }
  flushPendingItem();
  return sections.filter((s) => s.title.length > 0);
}

/**
 * Extract Markdown headings & title from a Jupyter Notebook (.ipynb).
 * Reads Markdown cells only — never executes notebook code.
 */
export function parseJupyterNotebook(jsonText: string): {
  title: string | null;
  headings: string[];
  estimatedMinutes: number | null;
} {
  try {
    const parsed = JSON.parse(jsonText) as {
      cells?: { cell_type?: string; source?: string | string[] }[];
    };
    const headings: string[] = [];
    let firstTitle: string | null = null;
    let estimatedMinutes: number | null = null;

    for (const cell of parsed.cells ?? []) {
      if (cell.cell_type !== 'markdown') continue;
      const text = Array.isArray(cell.source)
        ? cell.source.join('')
        : typeof cell.source === 'string'
          ? cell.source
          : '';
      for (const line of text.split(/\r?\n/)) {
        const heading = line.match(/^(#{1,3})\s+(.+)$/);
        if (heading) {
          const clean = heading[2].replace(/[*_`]/g, '').trim();
          if (clean) {
            if (!firstTitle && heading[1].length === 1) firstTitle = clean;
            headings.push(clean);
          }
        }
        if (estimatedMinutes === null) {
          estimatedMinutes = extractExplicitMinutes(line);
        }
      }
    }

    return {
      title: firstTitle ?? headings[0] ?? null,
      headings,
      estimatedMinutes,
    };
  } catch {
    return { title: null, headings: [], estimatedMinutes: null };
  }
}

/** Extract explicitly stated duration in minutes from a line, else null. */
export function extractExplicitMinutes(text: string): number | null {
  const hrMin = text.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?)\s*(?:(\d+)\s*(?:minutes?|mins?))?/i);
  if (hrMin) {
    const hrs = parseFloat(hrMin[1]);
    const mins = hrMin[2] ? parseInt(hrMin[2], 10) : 0;
    const total = Math.round(hrs * 60 + mins);
    return total > 0 ? total : null;
  }
  const minOnly = text.match(/(\d+)\s*(?:minutes?|mins?)\b/i);
  if (minOnly) {
    const val = parseInt(minOnly[1], 10);
    return val > 0 ? val : null;
  }
  return null;
}

function cleanMarkdownLabel(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMarkdownLinkTarget(raw: string): string | null {
  const match = raw.match(/\[[^\]]+\]\(([^)\s]+)\)/);
  return match ? match[1] : null;
}

function resolveRepoBlobUrl(
  owner: string,
  repo: string,
  branch: string,
  path: string,
): string {
  const cleaned = path.replace(/^\.?\//, '');
  return `https://github.com/${owner}/${repo}/blob/${encodeURIComponent(branch)}/${cleaned}`;
}

export type ExtractedModuleSpec = {
  title: string;
  description: string | null;
  tasks: {
    title: string;
    sourceUrl: string | null;
    estimatedMinutes: number | null;
  }[];
};

/**
 * Parse curriculum modules and lessons from Markdown (README / ROADMAP / SUMMARY).
 * Preserves module -> lesson hierarchy without inventing durations or titles.
 */
export function parseMarkdownCurriculum(
  markdown: string,
  ctx: { owner: string; repo: string; branch: string },
): { title: string | null; description: string | null; modules: ExtractedModuleSpec[] } {
  const lines = markdown.split(/\r?\n/);
  let courseTitle: string | null = null;
  let description: string | null = null;
  const modules: ExtractedModuleSpec[] = [];
  let currentModule: ExtractedModuleSpec | null = null;

  const ignoredHeadingPattern = /^(table of contents|license|licence|contributing|acknowledgements|references|citation|prerequisites|installation|setup|faq|support)$/i;

  for (const line of lines) {
    const h1 = line.match(/^#\s+(.+)$/);
    if (h1 && !courseTitle) {
      courseTitle = cleanMarkdownLabel(h1[1]);
      continue;
    }

    if (courseTitle && !description && !currentModule && line.trim() && !line.startsWith('#') && !line.startsWith('!') && !line.startsWith('[')) {
      description = cleanMarkdownLabel(line.trim()).slice(0, 500);
      continue;
    }

    const heading = line.match(/^(#{2,3})\s+(.+)$/);
    if (heading) {
      const headingText = cleanMarkdownLabel(heading[2]);
      if (!headingText || ignoredHeadingPattern.test(headingText)) {
        currentModule = null;
        continue;
      }
      // Treat Module / Unit / Phase / Week / Chapter / Part / Section headings as modules
      if (
        heading[1] === '##' ||
        /^(module|unit|phase|week|chapter|part|section|lesson)\b/i.test(headingText)
      ) {
        currentModule = { title: headingText, description: null, tasks: [] };
        modules.push(currentModule);
      }
      continue;
    }

    const bullet = line.match(/^\s*(?:[-*+]|\d+\.)\s+(.+)$/);
    if (bullet) {
      const rawItem = bullet[1].trim();
      const label = cleanMarkdownLabel(rawItem);
      if (!label || label.length < 2) continue;

      const linkTarget = extractMarkdownLinkTarget(rawItem);
      let sourceUrl: string | null = null;
      if (linkTarget) {
        if (/^https?:\/\//i.test(linkTarget)) {
          sourceUrl = linkTarget;
        } else if (!linkTarget.startsWith('#')) {
          sourceUrl = resolveRepoBlobUrl(ctx.owner, ctx.repo, ctx.branch, linkTarget);
        }
      }

      if (!currentModule) {
        currentModule = { title: 'Course Outline', description: null, tasks: [] };
        modules.push(currentModule);
      }
      currentModule.tasks.push({
        title: label.slice(0, 200),
        sourceUrl,
        estimatedMinutes: extractExplicitMinutes(rawItem),
      });
    }
  }

  // Filter out empty modules that had no tasks (unless all modules are empty)
  const nonEmpty = modules.filter((m) => m.tasks.length > 0);
  return {
    title: courseTitle,
    description,
    modules: nonEmpty.length > 0 ? nonEmpty : modules,
  };
}

function buildFileDisplayTitle(filePath: string): string {
  const base = filePath.split('/').pop() ?? filePath;
  return base
    .replace(/\.(mdx?|ipynb)$/i, '')
    .replace(/^\d+[-_.]\s*/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
}

// ------------------------------------------------------------------ Main Importer

type GitHubRepoMeta = {
  name: string;
  full_name: string;
  description: string | null;
  default_branch: string;
  html_url: string;
  language: string | null;
  owner?: { login?: string };
  license?: { spdx_id?: string; name?: string } | null;
};

type GitHubBranchMeta = {
  name: string;
  commit: { sha: string };
};

type GitHubTreeResponse = {
  sha: string;
  truncated?: boolean;
  tree: { path: string; type: 'blob' | 'tree'; size?: number }[];
};

export async function importGitHubRepository(
  rawUrl: string,
  options: GitHubImportOptions = {},
): Promise<CourseDraft> {
  const fetchFn = options.fetchFn ?? fetch;
  const parsed = parseGitHubRepoUrl(rawUrl);
  if (!parsed) {
    throw new GitHubImportError(
      'INVALID_GITHUB_URL',
      'Please enter a valid public GitHub repository URL (for example, https://github.com/owner/repo).',
    );
  }

  const { owner, repo, canonicalUrl } = parsed;
  options.onStage?.('Fetching GitHub repository metadata…');

  const repoMeta = await githubGetJson<GitHubRepoMeta>(
    `/repos/${owner}/${repo}`,
    fetchFn,
  );
  const selectedBranch = options.branch ?? parsed.branch ?? repoMeta.default_branch;

  options.onStage?.(`Resolving branch "${selectedBranch}" and commit…`);
  let branchMeta: GitHubBranchMeta;
  try {
    branchMeta = await githubGetJson<GitHubBranchMeta>(
      `/repos/${owner}/${repo}/branches/${encodeURIComponent(selectedBranch)}`,
      fetchFn,
    );
  } catch (err) {
    if (err instanceof GitHubImportError && err.code === 'REPO_NOT_FOUND_OR_PRIVATE') {
      throw new GitHubImportError(
        'BRANCH_NOT_FOUND',
        `Branch "${selectedBranch}" was not found in ${owner}/${repo}.`,
        { httpStatus: 404 },
      );
    }
    throw err;
  }

  const commitSha = branchMeta.commit.sha;

  options.onStage?.('Reading repository curriculum structure…');
  const treeResp = await githubGetJson<GitHubTreeResponse>(
    `/repos/${owner}/${repo}/git/trees/${commitSha}?recursive=1`,
    fetchFn,
  );

  const blobPaths = treeResp.tree
    .filter((entry) => entry.type === 'blob')
    .map((entry) => entry.path);
  const blobSet = new Set(blobPaths);

  const warnings: string[] = [];
  if (treeResp.truncated) {
    warnings.push(
      'The repository file tree was truncated by GitHub because of its size; curriculum extraction used top-level and targeted files.',
    );
  }

  let modulesSpec: ExtractedModuleSpec[] = [];
  let extractedTitle: string | null = null;
  let extractedDescription: string | null = repoMeta.description ?? null;

  // 1. Hugging Face MCP Course & general `_toctree.yml` repositories
  const toctreePath =
    blobPaths.find((p) => p === 'units/en/_toctree.yml') ??
    blobPaths.find((p) => p.endsWith('_toctree.yml'));

  if (toctreePath) {
    const toctreeText = await fetchRepoFileText(
      owner,
      repo,
      toctreePath,
      commitSha,
      fetchFn,
    );
    if (toctreeText) {
      const baseDir = toctreePath.includes('/')
        ? toctreePath.slice(0, toctreePath.lastIndexOf('/'))
        : '';
      const sections = parseToctreeYaml(toctreeText);
      modulesSpec = sections.map((sec) => ({
        title: sec.title,
        description: null,
        tasks: sec.items.map((item) => {
          const candidateMdx = baseDir ? `${baseDir}/${item.local}.mdx` : `${item.local}.mdx`;
          const candidateMd = baseDir ? `${baseDir}/${item.local}.md` : `${item.local}.md`;
          const matchedFile = item.local
            ? blobSet.has(candidateMdx)
              ? candidateMdx
              : blobSet.has(candidateMd)
                ? candidateMd
                : candidateMdx
            : null;
          return {
            title: item.title,
            sourceUrl: matchedFile
              ? resolveRepoBlobUrl(owner, repo, selectedBranch, matchedFile)
              : null,
            estimatedMinutes: null,
          };
        }),
      }));
    }
  }

  // 2. README.md / ROADMAP.md / SUMMARY.md extraction
  const readmePath = blobPaths.find((p) => /^readme\.md$/i.test(p)) ?? 'README.md';
  const roadmapPath = blobPaths.find((p) => /^roadmap\.md$/i.test(p));
  const summaryPath = blobPaths.find((p) => /^summary\.md$/i.test(p));

  const readmeText = await fetchRepoFileText(owner, repo, readmePath, commitSha, fetchFn);
  if (readmeText) {
    const parsedReadme = parseMarkdownCurriculum(readmeText, {
      owner,
      repo,
      branch: selectedBranch,
    });
    if (parsedReadme.title) extractedTitle = parsedReadme.title;
    if (!extractedDescription && parsedReadme.description) {
      extractedDescription = parsedReadme.description;
    }
    if (modulesSpec.length === 0 && parsedReadme.modules.length > 0) {
      modulesSpec = parsedReadme.modules;
    }
  }

  if (roadmapPath) {
    const roadmapText = await fetchRepoFileText(owner, repo, roadmapPath, commitSha, fetchFn);
    if (roadmapText) {
      const parsedRoadmap = parseMarkdownCurriculum(roadmapText, {
        owner,
        repo,
        branch: selectedBranch,
      });
      if (parsedRoadmap.modules.length > 0) {
        // Prefer dedicated ROADMAP.md if README had only generic sections or no tasks
        const currentTaskCount = modulesSpec.reduce((s, m) => s + m.tasks.length, 0);
        const roadmapTaskCount = parsedRoadmap.modules.reduce((s, m) => s + m.tasks.length, 0);
        if (roadmapTaskCount > currentTaskCount) {
          modulesSpec = parsedRoadmap.modules;
        }
      }
    }
  }

  if (modulesSpec.length === 0 && summaryPath) {
    const summaryText = await fetchRepoFileText(owner, repo, summaryPath, commitSha, fetchFn);
    if (summaryText) {
      const parsedSummary = parseMarkdownCurriculum(summaryText, {
        owner,
        repo,
        branch: selectedBranch,
      });
      if (parsedSummary.modules.length > 0) {
        modulesSpec = parsedSummary.modules;
      }
    }
  }

  // 3. Jupyter notebooks (e.g., NVIDIA Fundamentals of Deep Learning under course_content/tutorials/)
  const notebookPaths = blobPaths
    .filter((p) => /\.ipynb$/i.test(p) && !p.includes('.ipynb_checkpoints'))
    .sort();

  if (notebookPaths.length > 0) {
    const tutorialNotebooks = notebookPaths.filter((p) =>
      p.toLowerCase().includes('course_content/tutorials/'),
    );
    const targetNotebooks = (tutorialNotebooks.length > 0 ? tutorialNotebooks : notebookPaths)
      .slice(0, MAX_EXTRA_FILES_FETCH);

    const notebookTasks: { title: string; sourceUrl: string; estimatedMinutes: number | null }[] = [];
    for (const nbPath of targetNotebooks) {
      const nbText = await fetchRepoFileText(owner, repo, nbPath, commitSha, fetchFn);
      const nbParsed = nbText ? parseJupyterNotebook(nbText) : null;
      notebookTasks.push({
        title: nbParsed?.title ?? buildFileDisplayTitle(nbPath),
        sourceUrl: resolveRepoBlobUrl(owner, repo, selectedBranch, nbPath),
        estimatedMinutes: nbParsed?.estimatedMinutes ?? null,
      });
    }

    const existingTaskCount = modulesSpec.reduce((s, m) => s + m.tasks.length, 0);
    if (existingTaskCount === 0 && notebookTasks.length > 0) {
      modulesSpec = [
        {
          title: tutorialNotebooks.length > 0 ? 'Course Tutorials (Notebooks)' : 'Notebooks',
          description: null,
          tasks: notebookTasks,
        },
      ];
    } else if (tutorialNotebooks.length > 0 && notebookTasks.length > 0) {
      // Associate tutorial notebooks that are not already linked in README modules
      const linkedUrls = new Set(
        modulesSpec.flatMap((m) => m.tasks.map((t) => t.sourceUrl).filter(Boolean)),
      );
      const unlinked = notebookTasks.filter((nt) => !linkedUrls.has(nt.sourceUrl));
      if (unlinked.length > 0) {
        modulesSpec.push({
          title: 'Tutorial Notebooks',
          description: 'Extracted from course_content/tutorials/',
          tasks: unlinked,
        });
      }
    }
  }

  // 4. Fallback: directory-grouped Markdown/MDX lesson files
  if (modulesSpec.length === 0) {
    const docPaths = blobPaths
      .filter((p) => /\.(md|mdx)$/i.test(p) && !/^license/i.test(p))
      .sort()
      .slice(0, 40);
    if (docPaths.length > 0) {
      const byFolder = new Map<string, typeof docPaths>();
      for (const p of docPaths) {
        const folder = p.includes('/') ? p.slice(0, p.indexOf('/')) : 'Overview';
        const list = byFolder.get(folder) ?? [];
        list.push(p);
        byFolder.set(folder, list);
      }
      modulesSpec = Array.from(byFolder.entries()).map(([folder, files]) => ({
        title: buildFileDisplayTitle(folder) || folder,
        description: null,
        tasks: files.map((f) => ({
          title: buildFileDisplayTitle(f),
          sourceUrl: resolveRepoBlobUrl(owner, repo, selectedBranch, f),
          estimatedMinutes: null,
        })),
      }));
    }
  }

  const totalTasks = modulesSpec.reduce((sum, m) => sum + m.tasks.length, 0);
  if (modulesSpec.length === 0 || totalTasks === 0) {
    throw new GitHubImportError(
      'NO_CURRICULUM_FOUND',
      `No structured curriculum files (README, ROADMAP, _toctree.yml, Markdown, or notebooks) were found in ${owner}/${repo}.`,
    );
  }

  // Build normalised CourseDraft
  const base = emptyManualDraft();
  const licenseLabel =
    repoMeta.license?.spdx_id && repoMeta.license.spdx_id !== 'NOASSERTION'
      ? `${repoMeta.license.spdx_id}${repoMeta.license.name ? ` (${repoMeta.license.name})` : ''}`
      : repoMeta.license?.name ?? null;

  if (!licenseLabel) {
    warnings.push('No repository licence was detected; verify reuse terms before redistributing.');
  }

  let missingDurationCount = 0;
  const modules: ModuleDraft[] = modulesSpec.map((mod, mIdx) => {
    const tasks: TaskDraft[] = mod.tasks.map((task, tIdx) => {
      if (task.estimatedMinutes === null) missingDurationCount += 1;
      return {
        localId: `gh-task-${mIdx}-${tIdx}`,
        title: task.title.slice(0, 200),
        sortOrder: tIdx,
        estimatedMinutes: {
          value: task.estimatedMinutes,
          provenance: task.estimatedMinutes !== null ? 'source_stated' : 'unknown',
        },
        dueDate: { value: null, provenance: 'unknown' },
        sourcePage: null,
        sourceUrl: task.sourceUrl,
        completedMinutes: 0,
      };
    });

    return {
      localId: `gh-mod-${mIdx}`,
      title: mod.title.slice(0, 200),
      description: {
        value: mod.description,
        provenance: mod.description ? 'source_stated' : 'unknown',
      },
      sortOrder: mIdx,
      estimatedMinutes: { value: null, provenance: 'unknown' },
      tasks,
    };
  });

  const missingFields: string[] = [];
  if (missingDurationCount > 0) {
    missingFields.push('task_durations');
    warnings.push(
      `${missingDurationCount} of ${totalTasks} imported lessons have no stated duration estimate and will remain unscheduled until you enter an estimate.`,
    );
  }

  const draft: CourseDraft = {
    ...base,
    schemaVersion: SCHEMA_VERSION,
    sourceType: 'github',
    title: {
      value: (extractedTitle ?? repoMeta.name).slice(0, 200),
      provenance: 'source_stated',
    },
    provider: { value: 'GitHub', provenance: 'derived' },
    description: {
      value: extractedDescription ? extractedDescription.slice(0, 5000) : null,
      provenance: extractedDescription ? 'source_stated' : 'unknown',
    },
    language: {
      value: repoMeta.language ? repoMeta.language.slice(0, 40) : null,
      provenance: repoMeta.language ? 'source_stated' : 'unknown',
    },
    sourceUrl: canonicalUrl,
    sourceAuthor: {
      value: repoMeta.owner?.login ?? owner,
      provenance: 'source_stated',
    },
    sourceLicense: licenseLabel,
    sourceAttribution: `Imported from ${owner}/${repo} (branch: ${selectedBranch}, commit: ${commitSha.slice(0, 7)})`,
    githubMetadata: {
      owner,
      repo,
      branch: selectedBranch,
      commitSha,
      defaultBranch: repoMeta.default_branch,
      treeTruncated: Boolean(treeResp.truncated),
    },
    modules,
    missingFields,
    assumptions: warnings,
    importNote: `Imported from GitHub (${owner}/${repo} @ ${commitSha.slice(0, 7)}). Review modules, source links, and enter missing lesson durations before scheduling.`,
  };

  return validateCourseDraft(draft);
}
