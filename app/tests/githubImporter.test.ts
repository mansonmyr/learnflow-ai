import { beforeEach, describe, expect, it } from 'vitest';

import {
  clearGitHubImportCache,
  GitHubImportError,
  importGitHubRepository,
  isGitHubRepoUrl,
  parseGitHubRepoUrl,
  parseJupyterNotebook,
  parseToctreeYaml,
} from '../src/domain/githubImporter';

function encodeB64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('GitHub course importer', () => {
  beforeEach(() => {
    clearGitHubImportCache();
  });

  it('parses valid GitHub repository URLs and rejects non-GitHub URLs', () => {
    expect(parseGitHubRepoUrl('https://github.com/huggingface/mcp-course')).toEqual({
      owner: 'huggingface',
      repo: 'mcp-course',
      branch: undefined,
      subpath: undefined,
      canonicalUrl: 'https://github.com/huggingface/mcp-course',
    });
    expect(parseGitHubRepoUrl('https://github.com/NVDLI/fundamentals-of-deep-learning/tree/main/course_content')).toEqual({
      owner: 'NVDLI',
      repo: 'fundamentals-of-deep-learning',
      branch: 'main',
      subpath: 'course_content',
      canonicalUrl: 'https://github.com/NVDLI/fundamentals-of-deep-learning',
    });
    expect(isGitHubRepoUrl('https://github.com/rohitg00/ai-engineering-from-scratch')).toBe(true);
    expect(isGitHubRepoUrl('https://udemy.com/course/something')).toBe(false);
    expect(isGitHubRepoUrl('not-a-url')).toBe(false);
  });

  it('parses Hugging Face _toctree.yml preserving unit and lesson hierarchy', () => {
    const yaml = `
- title: Unit 1. Introduction to MCP
  sections:
  - local: unit1/introduction
    title: What is Model Context Protocol?
  - local: unit1/architecture
    title: MCP Architecture (30 minutes)
- title: Unit 2. Building an MCP Server
  sections:
  - local: unit2/sdk
    title: Using the TypeScript SDK
`;
    const parsed = parseToctreeYaml(yaml);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].title).toBe('Unit 1. Introduction to MCP');
    expect(parsed[0].items).toEqual([
      { title: 'What is Model Context Protocol?', local: 'unit1/introduction' },
      { title: 'MCP Architecture (30 minutes)', local: 'unit1/architecture' },
    ]);
    expect(parsed[1].items[0].local).toBe('unit2/sdk');
  });

  it('extracts only Markdown headings from Jupyter notebooks without executing code', () => {
    const nb = JSON.stringify({
      cells: [
        { cell_type: 'code', source: ['import os; os.system("echo should never run")'] },
        { cell_type: 'markdown', source: ['# Neural Networks Basics\n', 'Estimated time: 45 minutes\n', '## Forward Pass'] },
      ],
    });
    const parsed = parseJupyterNotebook(nb);
    expect(parsed.title).toBe('Neural Networks Basics');
    expect(parsed.headings).toEqual(['Neural Networks Basics', 'Forward Pass']);
    expect(parsed.estimatedMinutes).toBe(45);
  });

  it('imports huggingface/mcp-course via _toctree.yml with commit SHA, licence, and MDX links', async () => {
    const toctree = `
- title: Unit 1. Welcome
  sections:
  - local: unit1/intro
    title: Welcome to the MCP Course
- title: Unit 2. Core Concepts
  sections:
  - local: unit2/tools
    title: Tools and Resources
`;
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/huggingface/mcp-course')) {
        return jsonResponse({
          name: 'mcp-course',
          description: 'Hugging Face MCP Course',
          default_branch: 'main',
          language: 'MDX',
          owner: { login: 'huggingface' },
          license: { spdx_id: 'Apache-2.0', name: 'Apache License 2.0' },
        });
      }
      if (url.includes('/branches/main')) {
        return jsonResponse({ name: 'main', commit: { sha: 'abc1234567890' } });
      }
      if (url.includes('/git/trees/abc1234567890')) {
        return jsonResponse({
          sha: 'abc1234567890',
          truncated: false,
          tree: [
            { path: 'units/en/_toctree.yml', type: 'blob' },
            { path: 'units/en/unit1/intro.mdx', type: 'blob' },
            { path: 'units/en/unit2/tools.mdx', type: 'blob' },
            { path: 'README.md', type: 'blob' },
          ],
        });
      }
      if (url.includes('/contents/units/en/_toctree.yml')) {
        return jsonResponse({ type: 'file', size: toctree.length, encoding: 'base64', content: encodeB64(toctree) });
      }
      if (url.includes('/contents/README.md')) {
        return jsonResponse({ type: 'file', size: 30, encoding: 'base64', content: encodeB64('# Hugging Face MCP Course\n') });
      }
      return jsonResponse({}, 404);
    };

    const draft = await importGitHubRepository('https://github.com/huggingface/mcp-course', {
      fetchFn: mockFetch,
    });
    expect(draft.sourceType).toBe('github');
    expect(draft.title.value).toBe('Hugging Face MCP Course');
    expect(draft.githubMetadata).toEqual({
      owner: 'huggingface',
      repo: 'mcp-course',
      branch: 'main',
      commitSha: 'abc1234567890',
      defaultBranch: 'main',
      treeTruncated: false,
    });
    expect(draft.sourceLicense).toContain('Apache-2.0');
    expect(draft.modules).toHaveLength(2);
    expect(draft.modules[0].tasks[0].sourceUrl).toBe(
      'https://github.com/huggingface/mcp-course/blob/main/units/en/unit1/intro.mdx',
    );
    expect(draft.modules[0].tasks[0].estimatedMinutes.value).toBeNull();
    expect(draft.missingFields).toContain('task_durations');
  });

  it('imports NVDLI/fundamentals-of-deep-learning with README modules and tutorial notebooks', async () => {
    const readme = `# Fundamentals of Deep Learning\n\n## Module 1: Getting Started\n- [01 Introduction](course_content/tutorials/01_intro.ipynb)\n`;
    const nb2 = JSON.stringify({
      cells: [{ cell_type: 'markdown', source: ['# Convolutional Neural Networks\n30 minutes'] }],
    });
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/NVDLI/fundamentals-of-deep-learning')) {
        return jsonResponse({
          name: 'fundamentals-of-deep-learning',
          description: 'NVIDIA DLI',
          default_branch: 'main',
          language: 'Jupyter Notebook',
          owner: { login: 'NVDLI' },
          license: { spdx_id: 'MIT', name: 'MIT License' },
        });
      }
      if (url.includes('/branches/main')) {
        return jsonResponse({ name: 'main', commit: { sha: 'deadbeef1234' } });
      }
      if (url.includes('/git/trees/deadbeef1234')) {
        return jsonResponse({
          sha: 'deadbeef1234',
          truncated: false,
          tree: [
            { path: 'README.md', type: 'blob' },
            { path: 'course_content/tutorials/01_intro.ipynb', type: 'blob' },
            { path: 'course_content/tutorials/02_cnn.ipynb', type: 'blob' },
          ],
        });
      }
      if (url.includes('/contents/README.md')) {
        return jsonResponse({ type: 'file', size: readme.length, encoding: 'base64', content: encodeB64(readme) });
      }
      if (url.includes('01_intro.ipynb')) {
        return jsonResponse({
          type: 'file',
          size: 50,
          encoding: 'base64',
          content: encodeB64(JSON.stringify({ cells: [{ cell_type: 'markdown', source: ['# Intro'] }] })),
        });
      }
      if (url.includes('02_cnn.ipynb')) {
        return jsonResponse({ type: 'file', size: nb2.length, encoding: 'base64', content: encodeB64(nb2) });
      }
      return jsonResponse({}, 404);
    };

    const draft = await importGitHubRepository('https://github.com/NVDLI/fundamentals-of-deep-learning', {
      fetchFn: mockFetch,
    });
    expect(draft.modules.length).toBeGreaterThanOrEqual(2);
    const cnnTask = draft.modules.flatMap((m) => m.tasks).find((t) => t.title === 'Convolutional Neural Networks');
    expect(cnnTask?.estimatedMinutes.value).toBe(30);
    expect(cnnTask?.sourceUrl).toContain('02_cnn.ipynb');
  });

  it('imports rohitg00/ai-engineering-from-scratch using README/ROADMAP and skips large binaries', async () => {
    const roadmap = `# AI Engineering From Scratch\n\n## Phase 1: Foundations\n- [Linear Algebra](phase1/math.md)\n## Phase 2: Transformers\n- [Self Attention](phase2/attention.md) (45 minutes)\n`;
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.endsWith('/repos/rohitg00/ai-engineering-from-scratch')) {
        return jsonResponse({
          name: 'ai-engineering-from-scratch',
          description: 'Learn AI engineering from scratch',
          default_branch: 'main',
          language: 'Python',
          owner: { login: 'rohitg00' },
          license: null,
        });
      }
      if (url.includes('/branches/main')) {
        return jsonResponse({ name: 'main', commit: { sha: '9999aaaabbbb' } });
      }
      if (url.includes('/git/trees/9999aaaabbbb')) {
        return jsonResponse({
          sha: '9999aaaabbbb',
          truncated: true,
          tree: [
            { path: 'README.md', type: 'blob' },
            { path: 'ROADMAP.md', type: 'blob' },
            { path: 'weights/model.bin', type: 'blob', size: 50_000_000 },
          ],
        });
      }
      if (url.includes('/contents/README.md')) {
        return jsonResponse({ type: 'file', size: 30, encoding: 'base64', content: encodeB64('# AI Engineering From Scratch\n') });
      }
      if (url.includes('/contents/ROADMAP.md')) {
        return jsonResponse({ type: 'file', size: roadmap.length, encoding: 'base64', content: encodeB64(roadmap) });
      }
      return jsonResponse({}, 404);
    };

    const draft = await importGitHubRepository('https://github.com/rohitg00/ai-engineering-from-scratch', {
      fetchFn: mockFetch,
    });
    expect(draft.modules).toHaveLength(2);
    expect(draft.modules[1].tasks[0].estimatedMinutes.value).toBe(45);
    expect(draft.githubMetadata?.treeTruncated).toBe(true);
    expect(draft.assumptions.some((a) => /truncated/i.test(a))).toBe(true);
  });

  it('handles 404 private/missing repo, 429 rate limit, and network errors cleanly', async () => {
    await expect(
      importGitHubRepository('https://github.com/private/missing-repo', {
        fetchFn: async () => jsonResponse({ message: 'Not Found' }, 404),
      }),
    ).rejects.toMatchObject({ code: 'REPO_NOT_FOUND_OR_PRIVATE' });

    await expect(
      importGitHubRepository('https://github.com/huggingface/mcp-course', {
        fetchFn: async () =>
          jsonResponse(
            { message: 'API rate limit exceeded' },
            403,
            { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000' },
          ),
      }),
    ).rejects.toMatchObject({ code: 'RATE_LIMITED' });

    await expect(
      importGitHubRepository('https://github.com/huggingface/mcp-course', {
        fetchFn: async () => {
          throw new Error('Failed to fetch');
        },
      }),
    ).rejects.toBeInstanceOf(GitHubImportError);
  });
});
