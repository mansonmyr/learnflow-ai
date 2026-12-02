/**
 * Web research domain model — evidence-linked research answers.
 *
 * Every claim derived from an external page must carry the source index it
 * came from; the model's own interpretation is labelled as such. Search
 * snippets are distinguished from retrieved page content. The deterministic
 * scheduler is never touched by research — importing a researched course
 * goes through the normal wizard preview + saveCourse flow.
 */

import type { ResearchSource } from '../services/webResearch';

export type SourceKind = 'retrieved_page' | 'search_snippet';

export interface ResearchSourceRecord {
  index: number;
  url: string;
  title: string | null;
  domain: string;
  publisher: string | null;
  retrievedAt: string | null;
  kind: SourceKind;
  /** Warning when a source could not be fully retrieved or verified. */
  warning: string | null;
}

export interface KeyFinding {
  /** The finding text. */
  text: string;
  /** Indexes into sources[] supporting this finding (empty = model interpretation). */
  sourceIndexes: number[];
  /** True when this finding is the model's own synthesis, not directly stated. */
  interpretation: boolean;
}

export interface ResearchAnswer {
  question: string;
  answer: string;
  findings: KeyFinding[];
  sources: ResearchSourceRecord[];
  answeredAt: string;
}

export interface ResearchCourseCandidate {
  title: string;
  url: string;
  domain: string;
  description: string | null;
  provider: string | null;
  /** Outline lines extracted from the retrieved page (module/lesson candidates). */
  outline: string[];
  sourceIndex: number;
}

// -------------------------------------------------------------- source records

export function toSourceRecords(
  sources: ResearchSource[],
  kind: SourceKind,
  retrievedAt: string | null,
  warning: string | null = null,
): ResearchSourceRecord[] {
  return sources.map((s, i) => ({
    index: i,
    url: s.url,
    title: s.title,
    domain: s.domain,
    publisher: s.domain,
    retrievedAt,
    kind,
    warning,
  }));
}

// -------------------------------------------------------------- outline extraction

const MODULE_MARKERS = /module|unit\s+\d|part\s+\d|week\s+\d|chapter|section\s+\d|phase\s+\d/i;
const LESSON_MARKERS = /lesson|lecture|tutorial|assignment|lab\b|quiz|assessment|project|exercise|session\s+\d|topic/i;

/**
 * Extract candidate module/lesson outline lines from retrieved page content
 * (Markdown). Deterministic — no invention: only lines actually present.
 */
export function extractOutlineFromContent(content: string): { modules: string[]; lessons: string[] } {
  const modules: string[] = [];
  const lessons: string[] = [];
  const seen = new Set<string>();

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine
      .replace(/^#{1,6}\s*/, '')
      .replace(/^[-*+]\s*/, '')
      .replace(/^\d+[.)]\s*/, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[*_`]/g, '')
      .trim();
    if (line.length < 3 || line.length > 160) continue;
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (MODULE_MARKERS.test(line) && modules.length < 20) {
      modules.push(line);
    } else if (LESSON_MARKERS.test(line) && lessons.length < 40) {
      lessons.push(line);
    }
  }
  return { modules, lessons };
}

/** Build course candidates from a search + fetch research pass. */
export function buildCourseCandidates(
  sources: ResearchSourceRecord[],
  fetchedPages: { url: string; title: string | null; content: string; retrievedAt: string }[],
): ResearchCourseCandidate[] {
  const candidates: ResearchCourseCandidate[] = [];
  for (const page of fetchedPages) {
    const record = sources.find((s) => s.url === page.url);
    const { modules, lessons } = extractOutlineFromContent(page.content);
    const descriptionLine = page.content
      .split(/\r?\n/)
      .map((l) => l.replace(/^#{1,6}\s*/, '').replace(/[*_`>-]/g, '').trim())
      .find((l) => l.length >= 60 && l.length <= 400);
    candidates.push({
      title: page.title ?? 'Untitled page',
      url: page.url,
      domain: record?.domain ?? new URL(page.url).hostname.replace(/^www\./, ''),
      description: descriptionLine ?? null,
      provider: record?.domain ?? null,
      outline: [...modules, ...lessons].slice(0, 40),
      sourceIndex: record?.index ?? -1,
    });
  }
  return candidates;
}

// -------------------------------------------------------------- validation

export function isResearchAnswerValid(answer: unknown): answer is ResearchAnswer {
  if (typeof answer !== 'object' || answer === null) return false;
  const a = answer as Partial<ResearchAnswer>;
  return (
    typeof a.question === 'string' &&
    typeof a.answer === 'string' &&
    Array.isArray(a.sources) &&
    a.sources.every(
      (s) =>
        typeof s.url === 'string' &&
        (s.kind === 'retrieved_page' || s.kind === 'search_snippet'),
    ) &&
    Array.isArray(a.findings) &&
    a.findings.every((f) => typeof f.text === 'string' && Array.isArray(f.sourceIndexes))
  );
}
