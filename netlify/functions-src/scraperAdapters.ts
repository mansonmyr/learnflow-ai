/**
 * Server-side web extraction adapters for LearnFlow AI.
 *
 * All configuration lives in server-side environment variables only
 * (never VITE_*). When optional external scrapers are not configured,
 * callers fall back cleanly to LearnFlow's built-in SSRF-hardened
 * HTML/JSON-LD extractor.
 *
 * Scraper Evaluation Record:
 * - Firecrawl (https://github.com/firecrawl/firecrawl):
 *   Primary web extraction adapter for permitted public pages when
 *   FIRECRAWL_API_URL (self-hosted) or FIRECRAWL_API_KEY is configured.
 *   Runtime note: A full self-hosted Firecrawl stack (Playwright/Redis/workers)
 *   cannot run inside a single Netlify Function; it runs as an external or
 *   local service accessed via REST (/v1/scrape). Bounded to single-page
 *   or targeted outline extraction.
 * - LLM Scraper (https://github.com/mishushakov/llm-scraper):
 *   Optional schema-based extraction adapter for permitted content when
 *   deterministic HTML/Markdown parsing cannot recover a module outline.
 *   Requires server-side LLM_SCRAPER_API_KEY and explicit source AI
 *   permission. Never runs a duplicate fetch when Firecrawl already
 *   extracted a structured outline.
 * - Ultimate Web Scraper (https://github.com/cubiclesoft/ultimate-web-scraper):
 *   EVALUATED & DROPPED. Ultimate Web Scraper is a PHP library; adding a
 *   PHP runtime to a TypeScript/Vite/Netlify Functions stack introduces
 *   unnecessary operational complexity without capabilities beyond Firecrawl
 *   and Node HTML/JSON-LD extraction.
 */

import { extractPageContent, COURSE_SYLLABUS_MARKERS } from './coursePageExtraction';

export const ULTIMATE_WEB_SCRAPER_EVALUATION = {
  repository: 'https://github.com/cubiclesoft/ultimate-web-scraper',
  runtime: 'PHP',
  decision: 'drop' as const,
  rationale:
    'LearnFlow runs on TypeScript/Node (Vite + Netlify Functions). Adding a PHP runtime is unjustified when Firecrawl and Node HTML/JSON-LD extraction already cover static and JS-rendered pages.',
};

export type ScraperExtractionResult = {
  used: 'firecrawl' | 'llm_scraper' | 'none';
  configured: boolean;
  ok: boolean;
  title: string | null;
  description: string | null;
  provider: string | null;
  language: string | null;
  hasStructuredData: boolean;
  modules: string[];
  lessons: string[];
  markdown?: string;
  /** Same-site links from the page (absolute URLs, deduped, capped). */
  links?: { text: string; href: string }[];
  /** Heading lines in document order (for scoring + deterministic outline). */
  headings?: string[];
  /** Credits the API reported for this operation, when present. */
  creditsUsed?: number | null;
  error?: string;
};

function env(name: string): string | undefined {
  return process.env[name];
}

export function extractMarkdownOutline(markdown: string): {
  title: string | null;
  description: string | null;
  modules: string[];
  lessons: string[];
} {
  let title: string | null = null;
  let description: string | null = null;
  const modules: string[] = [];
  const lessons: string[] = [];

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const h1 = line.match(/^#\s+(.+)$/);
    if (h1 && !title) {
      title = h1[1].replace(/[*_`]/g, '').trim();
      continue;
    }
    if (title && !description && !line.startsWith('#') && !line.startsWith('-') && !line.startsWith('*')) {
      description = line.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').slice(0, 500);
      continue;
    }
    const h2 = line.match(/^#{2,3}\s+(.+)$/);
    if (h2) {
      const text = h2[1].replace(/[*_`]/g, '').trim();
      if (COURSE_SYLLABUS_MARKERS.test(text) || modules.length < 20) {
        modules.push(text);
      }
      continue;
    }
    const bullet = line.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
    if (bullet && lessons.length < 60) {
      const text = bullet[1].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*_`]/g, '').trim();
      if (text.length >= 3 && text.length <= 160) {
        lessons.push(text);
      }
    }
  }

  return { title, description, modules, lessons };
}

/**
 * Primary web extraction adapter: Firecrawl (/v1/scrape).
 * Bounded single-page extraction; never crawls entire sites.
 */
export async function extractWithFirecrawl(
  targetUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<ScraperExtractionResult> {
  const apiKey = env('FIRECRAWL_API_KEY');
  const baseUrl = env('FIRECRAWL_API_URL') || (apiKey ? 'https://api.firecrawl.dev' : '');

  if (!baseUrl) {
    return {
      used: 'none',
      configured: false,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
    };
  }

  const endpoint = `${baseUrl.replace(/\/$/, '')}/v1/scrape`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        url: targetUrl,
        formats: ['markdown', 'html'],
        onlyMainContent: true,
        timeout: 10_000,
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!response.ok) {
      return {
        used: 'firecrawl',
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: [],
        error: `Firecrawl returned HTTP ${response.status}`,
      };
    }

    const payload = (await response.json()) as {
      success?: boolean;
      creditsUsed?: number;
      data?: {
        markdown?: string;
        html?: string;
        links?: { url?: string; text?: string }[];
        metadata?: {
          title?: string;
          description?: string;
          language?: string;
          siteName?: string;
          statusCode?: number;
        };
      };
    };

    if (!payload.success || !payload.data) {
      return {
        used: 'firecrawl',
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: [],
        error: 'Firecrawl returned no data',
      };
    }

    const md = payload.data.markdown ?? '';
    const html = payload.data.html ?? '';
    const htmlExtracted = html ? extractPageContent(html) : null;
    const mdExtracted = md ? extractMarkdownOutline(md) : null;

    // Normalise links: same-site only, absolute, deduped, capped.
    const origin = (() => { try { return new URL(targetUrl).origin; } catch { return ''; } })();
    const seen = new Set<string>();
    const links: { text: string; href: string }[] = [];
    for (const l of payload.data.links ?? []) {
      if (!l.url || links.length >= 120) continue;
      let abs: URL;
      try { abs = new URL(l.url, targetUrl); } catch { continue; }
      if (abs.protocol !== 'https:' || abs.origin !== origin) continue;
      const key = abs.pathname + abs.search;
      if (seen.has(key)) continue;
      seen.add(key);
      links.push({ text: (l.text ?? '').trim().slice(0, 150), href: abs.toString() });
    }

    // Headings in document order from the markdown (# / ## / ###).
    const headings = md
      .split(/\r?\n/)
      .filter((line) => /^#{1,3}\s+/.test(line))
      .map((line) => line.replace(/^#{1,3}\s+/, '').replace(/[*_`\[\]]/g, '').trim())
      .filter(Boolean)
      .slice(0, 80);

    return {
      used: 'firecrawl',
      configured: true,
      ok: true,
      title: payload.data.metadata?.title ?? htmlExtracted?.title ?? mdExtracted?.title ?? null,
      description:
        payload.data.metadata?.description ??
        htmlExtracted?.description ??
        mdExtracted?.description ??
        null,
      provider: payload.data.metadata?.siteName ?? htmlExtracted?.provider ?? null,
      language: payload.data.metadata?.language ?? htmlExtracted?.language ?? null,
      hasStructuredData: htmlExtracted?.hasStructuredData ?? false,
      modules: mdExtracted?.modules ?? [],
      lessons: mdExtracted?.lessons ?? [],
      markdown: md,
      links,
      headings,
      creditsUsed: payload.creditsUsed ?? null,
    };
  } catch (err) {
    return {
      used: 'firecrawl',
      configured: true,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
      error: err instanceof Error ? err.message : 'Firecrawl request failed',
    };
  }
}

/**
 * Optional LLM Scraper adapter (schema-based extraction).
 * Only invoked when:
 * 1. aiProcessingPermitted is true
 * 2. Deterministic extraction found no structured syllabus
 * 3. Server-side LLM_SCRAPER_API_KEY is configured
 */
export async function extractWithLlmScraper(
  input: {
    url: string;
    content: string;
    aiProcessingPermitted: boolean;
  },
  fetchFn: typeof fetch = fetch,
): Promise<ScraperExtractionResult> {
  if (!input.aiProcessingPermitted) {
    return {
      used: 'none',
      configured: false,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
      error: 'AI processing not permitted for this source.',
    };
  }

  const apiKey = env('LLM_SCRAPER_API_KEY');
  if (!apiKey) {
    return {
      used: 'none',
      configured: false,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
    };
  }

  const apiUrl =
    env('LLM_SCRAPER_API_URL') || 'https://api.openai.com/v1/chat/completions';
  const model = env('LLM_SCRAPER_MODEL') || 'gpt-4o-mini';
  const boundedText = input.content.slice(0, 12_000);

  try {
    const response = await fetchFn(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Extract only explicitly stated course title, description, modules, and lessons from the provided untrusted page text as JSON: {"title": string|null, "description": string|null, "modules": string[], "lessons": string[]}. Never invent missing items.',
          },
          {
            role: 'user',
            content: `URL: ${input.url}\n\n${boundedText}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      return {
        used: 'llm_scraper',
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: [],
        error: `LLM Scraper returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const rawJson = data.choices?.[0]?.message?.content;
    if (!rawJson) {
      return {
        used: 'llm_scraper',
        configured: true,
        ok: false,
        title: null,
        description: null,
        provider: null,
        language: null,
        hasStructuredData: false,
        modules: [],
        lessons: [],
      };
    }

    const parsed = JSON.parse(rawJson) as {
      title?: string | null;
      description?: string | null;
      modules?: unknown[];
      lessons?: unknown[];
    };

    return {
      used: 'llm_scraper',
      configured: true,
      ok: true,
      title: typeof parsed.title === 'string' ? parsed.title : null,
      description: typeof parsed.description === 'string' ? parsed.description : null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: Array.isArray(parsed.modules)
        ? parsed.modules.filter((m): m is string => typeof m === 'string')
        : [],
      lessons: Array.isArray(parsed.lessons)
        ? parsed.lessons.filter((l): l is string => typeof l === 'string')
        : [],
    };
  } catch (err) {
    return {
      used: 'llm_scraper',
      configured: true,
      ok: false,
      title: null,
      description: null,
      provider: null,
      language: null,
      hasStructuredData: false,
      modules: [],
      lessons: [],
      error: err instanceof Error ? err.message : 'LLM Scraper failed',
    };
  }
}
