/**
 * Deterministic course-outline parser (Phase 5C Stage D3/D4).
 *
 * Parses raw syllabus/outline text (PDF text, OCR output, pasted text or
 * reader-extracted markdown) into a validated CourseDraft — NO LLM required.
 * Grammar is English-first: Module/Week/Unit/Chapter/Part/Lesson/Session
 * numbering, explicit durations, deadlines, prerequisites and metadata.
 *
 * Every extracted value carries provenance (source_stated / derived /
 * unknown). Nothing is invented: missing durations stay null, absent dates
 * stay null, and lines that match nothing are surfaced for learner triage.
 */

import {
  SCHEMA_VERSION,
  validateCourseDraft,
  type CourseDraft,
} from './courseSchema';

// ---------------------------------------------------------------- patterns

const MODULE_PATTERNS = [
  /^(?:module|week|unit|chapter|part|section|phase|topic)\s*[:\-–]?\s*(\d+)\s*[:\-–]?\s*(.*)$/i,
  /^(?:module|week|unit|chapter|part|section|phase)\s+(\d+)\s*[:\-–]?\s*(.*)$/i,
];

const LESSON_PREFIX = /^(?:[-*+•·]|\d+[.)]|[a-z][.)])\s+/;
const LESSON_KEYWORD =
  /\b(lesson|lecture|tutorial|lab|assignment|quiz|assessment|project|exercise|reading|activity|session|homework|workshop|practical|task)\b/i;

const DATE_RE =
  /\b(\d{4}-\d{2}-\d{2})\b|\b(\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\b|\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})\b/i;

const DEADLINE_KEYWORD =
  /\b(assessment|assignment|due|deadline|exam|final|submission|submit)\b/i;

const PREREQUISITE_KEYWORD =
  /\b(prerequisite|prerequisites|requirement|requirements|required|prior knowledge|assumed knowledge)\b/i;

const LANGUAGE_RE =
  /\b(english|malay|bahasa|m|chinese|mandarin|tamil|spanish|french|german|japanese|korean|arabic|thai|vietnamese|indonesian)\b/i;

const FORMAT_RE =
  /\b(self[- ]paced|online|cohort|in[- ]person|hybrid|blended|face[- ]to[- ]face)\b/i;

const TITLE_STOPWORDS = /^(syllabus|course outline|curriculum|content|table of contents|welcome|course overview|overview|introduction to the course)$/i;

const NAV_NOISE = /^(home|courses?|all courses|catalog|categories|search|log ?in|sign ?up|register|share|menu|enroll|enrol|start learning|browse|see all|view all|show more|load more|read more|learn more|apply now|back|next|previous|faq|about us|contact|privacy|terms|cookie)/i;

// ---------------------------------------------------------------- types

export interface ParsedLine {
  text: string;
  kind: 'module' | 'lesson' | 'ignored';
  moduleIndex: number; // index into modules, -1 for pre-module lessons
  durationMinutes: number | null;
  date: string | null;
}

export interface ParseReport {
  draft: CourseDraft | null;
  moduleCount: number;
  lessonCount: number;
  durationsFound: number;
  datesFound: number;
  unclassifiedLines: string[];
  totalDerivedMinutes: number | null;
}

// ---------------------------------------------------------------- helpers

/** Extract explicit minutes from a line ("45 min", "2 hours", "1h 30m"). */
export function parseDuration(text: string): number | null {
  let minutes = 0;
  let found = false;
  const re = /(\d+(?:\.\d+)?)\s*(hours?|hrs?|h\b|minutes?|mins?|m\b)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const n = Number(m[1]);
    if (!Number.isFinite(n)) continue;
    const unit = m[2].toLowerCase();
    if (unit.startsWith('h')) {
      minutes += n * 60;
    } else {
      minutes += n;
    }
    found = true;
  }
  if (!found) return null;
  const total = Math.round(minutes);
  return total > 0 && total <= 600 ? total : null;
}

/** Normalise a date found in text to YYYY-MM-DD; null if unresolvable. */
export function parseDate(text: string): string | null {
  const m = text.match(DATE_RE);
  if (!m) return null;
  const iso = m[1];
  if (iso) return iso;
  const raw = m[2] ?? m[3];
  if (!raw) return null;
  const d = new Date(raw.replace(/(\d{1,2})(st|nd|rd|th)/i, '$1'));
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

function cleanLine(raw: string): string {
  return raw
    .replace(/^#+\s*/, '')
    .replace(LESSON_PREFIX, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNoise(text: string): boolean {
  if (text.length < 3 || text.length > 200) return true;
  if (NAV_NOISE.test(text)) return true;
  if (/^https?:\/\//i.test(text)) return true;
  if (/[|•]{3,}/.test(text)) return true;
  return false;
}

// ---------------------------------------------------------------- parser

/**
 * Parse outline text into a CourseDraft. Deterministic: only lines actually
 * present become modules/lessons. Order is preserved.
 */
export function parseOutlineText(
  text: string,
  context: {
    sourceUrl?: string | null;
    sourceDocumentName?: string | null;
    sourceType: CourseDraft['sourceType'];
    provider?: string | null;
    language?: string | null;
    pageRefs?: Record<number, number>; // line index -> page number (PDF)
  } = { sourceType: 'pasted_text' },
): ParseReport {
  const lines = text.split(/\r?\n/);
  const modules: { title: string; lessons: { title: string; minutes: number | null; dueDate: string | null }[] }[] = [];
  const preModuleLessons: { title: string; minutes: number | null; dueDate: string | null }[] = [];
  const unclassified: string[] = [];
  let titleCandidate: string | null = null;
  let descriptionCandidate: string | null = null;
  let assessmentDeadline: string | null = null;
  let prerequisites: string | null = null;
  let languageFound: string | null = context.language ?? null;
  let formatFound: string | null = null;
  let datesFound = 0;
  let durationsFound = 0;

  let currentModule: number | null = null;

  for (const raw of lines) {
    const line = cleanLine(raw);
    if (!line) continue;

    // Prerequisites section
    if (PREREQUISITE_KEYWORD.test(line) && line.length < 300) {
      prerequisites = line.replace(/^[^:]*:\s*/, '').slice(0, 500) || line.slice(0, 500);
      continue;
    }

    // Assessment deadline lines
    if (DEADLINE_KEYWORD.test(line) && DATE_RE.test(line)) {
      const date = parseDate(line);
      if (date) {
        assessmentDeadline = assessmentDeadline ?? date;
        datesFound += 1;
      }
    }

    // Language + format (only once each)
    if (!languageFound) {
      const lang = line.match(LANGUAGE_RE);
      if (lang && line.length < 120) languageFound = lang[0];
    }
    if (!formatFound) {
      const fmt = line.match(FORMAT_RE);
      if (fmt && line.length < 160) formatFound = fmt[0];
    }

    // Module headings
    let matchedModule = false;
    for (const p of MODULE_PATTERNS) {
      const m = line.match(p);
      if (m) {
        const rest = (m[2] ?? '').replace(/^[:\-–]\s*/, '').trim();
        // Keep the FULL heading (e.g. "Module 1: Foundations") — the
        // vocabulary prefix is meaningful to the learner and preserves the
        // source's own ordering labels.
        const title = rest.length >= 2 ? line : line;
        if (!isNoise(title) && !TITLE_STOPWORDS.test(title)) {
          modules.push({ title: title.slice(0, 200), lessons: [] });
          currentModule = modules.length - 1;
          matchedModule = true;
          break;
        }
      }
    }
    if (matchedModule) continue;

    // Duration-only context for lesson lines
    const minutes = parseDuration(line);
    const dueDate = parseDate(line);
    if (dueDate) datesFound += 1;

    // Lesson lines: bullet/numbered items OR short lines with lesson keywords
    const isBullet = LESSON_PREFIX.test(raw.trim());
    const hasKeyword = LESSON_KEYWORD.test(line);
    // A "Label: value" metadata line (Provider/Instructor/Course/Level/…) is
    // never a lesson, even when the value contains a keyword word like "Lab"
    // (Phase 5E.1: 'Provider: LearnFlow Test Lab' became a stray lesson).
    const isMetadataLabel = /^[A-Z][A-Za-z ]{2,30}:\s+\S/.test(line) && !LESSON_KEYWORD.test(line.split(':')[0]);
    if ((isBullet || (hasKeyword && !isMetadataLabel)) && !isNoise(line) && line.length <= 160) {
      const lessonTitle = line
        .replace(/\s*\((\d+(?:\.\d+)?\s*(?:hours?|hrs?|h\b|minutes?|mins?|m\b)[^)]*)\)\s*/i, '')
        .replace(/\s*,?\s*\d+(?:\.\d+)?\s*(?:hours?|hrs?|h\b|minutes?|mins?|m\b)\s*$/i, '')
        .replace(/\s*[,;]?\s*(?:due|by)\s+\d{4}-\d{2}-\d{2}\s*$/i, '')
        .replace(/\s*[,;]?\s*(?:due|by)\s+\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}\s*$/i, '')
        .replace(/\s*[,;]?\s*(?:due|by)\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\s*$/i, '')
        .replace(/\s*[,;]?\s*(?:due|by)\s+\d{1,2}(?:st|nd|rd|th)?\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}\s*$/i, '')
        .trim();
      const entry = {
        title: lessonTitle.slice(0, 200),
        minutes,
        dueDate,
      };
      if (minutes !== null) durationsFound += 1;
      if (currentModule !== null) {
        modules[currentModule].lessons.push(entry);
      } else {
        preModuleLessons.push(entry);
      }
      continue;
    }

    // Title candidate: first plausible standalone line before any module.
    // A "Label: value" line (e.g. "Course: X", "Title: X") contributes its
    // VALUE as the title — the bare label alone is navigation noise.
    if (titleCandidate === null && modules.length === 0 && !hasKeyword) {
      const labelMatch = line.match(/^(?:course(?: name| title)?|title|course title)\s*:\s*(.{4,120})$/i);
      if (labelMatch) {
        titleCandidate = labelMatch[1].trim();
        continue;
      }
      if (!isNoise(line) && line.length >= 8 && line.length <= 120) {
        titleCandidate = line;
        continue;
      }
    }

    // Description candidate: second standalone line before modules
    if (descriptionCandidate === null && modules.length === 0 && line.length > 40 && line.length <= 400 && !hasKeyword) {
      descriptionCandidate = line;
      continue;
    }

    unclassified.push(line.slice(0, 160));
  }

  // Pre-module lessons → a holding module (only when real lessons exist)
  const allModules = [...modules];
  if (preModuleLessons.length > 0) {
    allModules.push({
      title: 'Course content',
      lessons: preModuleLessons,
    });
  }

  // Derived total from stated lesson durations
  const known = allModules.flatMap((m) => m.lessons).filter((l) => l.minutes !== null);
  const totalDerived = known.length > 0 ? known.reduce((s, l) => s + (l.minutes ?? 0), 0) : null;

  const draftInput = {
    schemaVersion: SCHEMA_VERSION,
    title: titleCandidate
      ? { value: titleCandidate, provenance: 'source_stated' as const }
      : { value: null, provenance: 'unknown' as const },
    provider: context.provider
      ? { value: context.provider, provenance: 'derived' as const }
      : { value: null, provenance: 'unknown' as const },
    description: descriptionCandidate
      ? { value: descriptionCandidate.slice(0, 2000), provenance: 'source_stated' as const }
      : { value: null, provenance: 'unknown' as const },
    language: languageFound
      ? { value: languageFound, provenance: 'source_stated' as const }
      : { value: null, provenance: 'unknown' as const },
    targetCompletionDate: { value: null, provenance: 'unknown' as const },
    startDate: { value: null, provenance: 'unknown' as const },
    endDate: { value: null, provenance: 'unknown' as const },
    estimatedTotalMinutes: totalDerived !== null
      ? { value: Math.min(totalDerived, 60 * 2000), provenance: 'derived' as const }
      : { value: null, provenance: 'unknown' as const },
    weeklyWorkloadMinutes: { value: null, provenance: 'unknown' as const },
    format: formatFound
      ? { value: formatFound, provenance: 'source_stated' as const }
      : { value: null, provenance: 'unknown' as const },
    prerequisites: prerequisites
      ? { value: prerequisites, provenance: 'source_stated' as const }
      : { value: null, provenance: 'unknown' as const },
    assessmentDeadline: assessmentDeadline
      ? { value: assessmentDeadline, provenance: 'source_stated' as const }
      : { value: null, provenance: 'unknown' as const },
    sourceAuthor: { value: null, provenance: 'unknown' as const },
    sourceType: context.sourceType,
    sourceUrl: context.sourceUrl ?? null,
    sourceDocumentName: context.sourceDocumentName ?? null,
    importNote: 'Auto-structured from the source without AI. Every field comes from the source text — review and correct anything unclear before saving.',
    modules: allModules.map((m, i) => ({
      localId: `pm-${i}`,
      title: m.title,
      description: { value: null, provenance: 'unknown' as const },
      sortOrder: i,
      estimatedMinutes: { value: null, provenance: 'unknown' as const },
      tasks: m.lessons.map((l, j) => ({
        localId: `pt-${i}-${j}`,
        title: l.title,
        sortOrder: j,
        estimatedMinutes: l.minutes !== null
          ? { value: l.minutes, provenance: 'source_stated' as const }
          : { value: null, provenance: 'unknown' as const },
        dueDate: l.dueDate
          ? { value: l.dueDate, provenance: 'source_stated' as const }
          : { value: null, provenance: 'unknown' as const },
        sourcePage: null,
        sourceUrl: context.sourceUrl ?? null,
        completedMinutes: 0,
      })),
    })),
    missingFields: [
      ...(titleCandidate ? [] : ['title']),
      ...(allModules.length === 0 ? ['modules'] : []),
      ...(totalDerived === null ? ['estimatedTotalMinutes'] : []),
    ],
    assumptions: [
      'Structured deterministically from source text — no AI involved.',
      'Durations are kept only where the source stated them; everything else stays unknown.',
    ],
  };

  let draft: CourseDraft | null = null;
  try {
    draft = validateCourseDraft(draftInput);
  } catch {
    draft = null;
  }

  return {
    draft,
    moduleCount: allModules.length,
    lessonCount: allModules.reduce((s, m) => s + m.lessons.length, 0),
    durationsFound,
    datesFound,
    unclassifiedLines: unclassified.slice(0, 30),
    totalDerivedMinutes: totalDerived,
  };
}
