/**
 * Syllabus discovery — scoring of candidate curriculum links/pages and
 * deterministic course-structure extraction from retrieved content.
 *
 * Directive §3: score candidate links (anchor text + URL path), exclude
 * unrelated destinations, prefer same-origin, budget ≤5 pages, never crawl
 * a whole domain automatically. Directive §4: extraction distinguishes a
 * real syllabus from generic page content — navigation menus, related
 * courses, ads, bios and footer content never become modules; nothing is
 * invented; absent durations stay unknown.
 */

import { COURSE_SYLLABUS_MARKERS } from './coursePageExtraction';

// ------------------------------------------------------------- link scoring

const SYLLABUS_TEXT_PATTERN =
  /\b(syllabus|curriculum|course content|course outline|modules?|lessons?|learning units?|course structure|what you.?ll (learn|study)|programme|study plan|weekly schedule|table of contents)\b/i;

const EXCLUDED_TEXT_PATTERN =
  /\b(instructor|teacher|lecturer|about (us|the)|biography|bio\b|pricing|price|fees|enrol|enroll|sign ?up|sign ?in|register|account|reviews?|testimonials?|faq|blog|podcast|careers|contact|privacy|terms|refund|certificate cost|related courses|recommended|similar courses|other courses|more courses|newsletter|scholarship|for business|gift)\b/i;

const EXCLUDED_PATH_PATTERN =
  /\/(pricing|signup|sign-up|register|login|account|cart|checkout|blog|about|instructor|teachers?|reviews?|faq|privacy|terms|contact|careers)(\/|$)/i;

export interface ScoredLink {
  url: string;
  anchorText: string;
  score: number;
  reasons: string[];
}

/**
 * Score candidate syllabus links. Positive signal from anchor text and URL
 * path; negative signal from unrelated-page vocabulary. Returns candidates
 * with score > 0, best first, capped.
 */
export function scoreSyllabusLinks(
  links: { text: string; href: string }[],
  pageUrl: string,
  cap = 3,
): ScoredLink[] {
  let baseOrigin = '';
  let basePath = '';
  try {
    const base = new URL(pageUrl);
    baseOrigin = base.origin;
    basePath = base.pathname;
  } catch {
    return [];
  }

  const scored: ScoredLink[] = [];
  for (const link of links) {
    const text = (link.text ?? '').trim();
    let url: URL;
    try {
      url = new URL(link.href, pageUrl);
    } catch {
      continue;
    }
    if (url.protocol !== 'https:' || url.origin !== baseOrigin) continue;

    const reasons: string[] = [];
    let score = 0;

    const combined = `${text} ${url.pathname}`;
    if (SYLLABUS_TEXT_PATTERN.test(text)) {
      score += 3;
      reasons.push('anchor text mentions curriculum vocabulary');
    } else if (SYLLABUS_TEXT_PATTERN.test(url.pathname)) {
      score += 2;
      reasons.push('URL path mentions curriculum vocabulary');
    }
    // An in-page anchor on the current course page (e.g. #section-syllabus)
    // is a strong positive: the syllabus is on the SAME page.
    if (url.hash && url.pathname === basePath && SYLLABUS_TEXT_PATTERN.test(`${text} ${url.hash}`)) {
      score += 3;
      reasons.push('same-page anchored section');
    }
    if (EXCLUDED_TEXT_PATTERN.test(text)) {
      score -= 4;
      reasons.push('anchor text matches excluded vocabulary');
    }
    if (EXCLUDED_PATH_PATTERN.test(url.pathname)) {
      score -= 4;
      reasons.push('URL path matches excluded vocabulary');
    }
    if (score > 0) {
      scored.push({ url: url.toString(), anchorText: text, score, reasons });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, cap);
}

// ------------------------------------------------------------- structure extraction

export interface ExtractedLesson {
  title: string;
  /** Explicit duration in minutes; null when absent (never invented). */
  durationMinutes: number | null;
}

export interface ExtractedModule {
  title: string;
  lessons: ExtractedLesson[];
}

export interface ExtractedStructure {
  modules: ExtractedModule[];
  /** Standalone lessons with no module heading above them. */
  orphanLessons: ExtractedLesson[];
  /** Ordered list of every syllabus line accepted, for evidence/debug. */
  acceptedLines: string[];
  /** Lines rejected as non-syllabus content (nav, marketing, footer). */
  rejectedCount: number;
}

const DURATION_PATTERN = /(\d{1,3})\s*(?:-|–|to)?\s*(min|mins|minutes|hrs?|hours?)\b/i;

/** Extract explicit duration in minutes; null when absent or out of range. */
export function parseExplicitDuration(line: string): number | null {
  const m = line.match(DURATION_PATTERN);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0 || n > 600) return null;
  return /min/i.test(m[2]) ? n : n * 60;
}

const NAV_JUNK_PATTERN =
  /^(home|courses|all courses|categories|search|menu|log ?in|sign ?up|register|share|enroll now|start learning|browse|see all|view all|show more|load more|read more|learn more|apply now|back|next|previous|related|recommended for you|frequently bought|students also bought|what's included|description|overview$|who is this course for|instructors?|reviews|ratings?|about us|footer|copyright)/i;

const MARKETING_PATTERN =
  /\b(buy now|discount|coupon|bestseller|best seller|hot (and|&) new|money[- ]back guarantee|lifetime access|limited time|enroll? (now|today)|30-day guarantee|subtitles|language:|last updated \d|created by)\b/i;

/**
 * Deterministic course-structure extraction from Markdown.
 * Hierarchy rule: `#/##` headings matching syllabus vocabulary open a
 * module; list items / numbered items / ### lines are lessons under the
 * most recent module. Navigation junk, marketing lines and non-syllabus
 * headings are rejected (counted, never emitted). Order is preserved.
 */
export function extractStructureFromMarkdown(markdown: string): ExtractedStructure {
  const modules: ExtractedModule[] = [];
  const orphanLessons: ExtractedLesson[] = [];
  const acceptedLines: string[] = [];
  let rejectedCount = 0;
  const seen = new Set<string>();

  const isLessonLine = (line: string): boolean =>
    (
      /^(?:[-*+]\s+|\d+[.)]\s+)/.test(line) || // list / numbered item
      /^#{3,4}\s+/.test(line) || // h3/h4
      (LESSON_ITEM_PATTERN.test(line) && line.length < 160)
    );

  let currentModule: ExtractedModule | null = null;
  let sawAnyModuleHeading = false;
  let insideRejectedSection = false;

  for (const rawLine of markdown.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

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
      const duration = parseExplicitDuration(text);
      // A module heading: h1/h2 with syllabus vocabulary or any h2 inside a
      // syllabus region. A plain document h1 title is not a module.
      const isModuleHeading =
        (level >= 2 && COURSE_SYLLABUS_MARKERS.test(text)) ||
        (level === 2 && sawAnyModuleHeading);
      insideRejectedSection = false;
      if (isModuleHeading && !COURSE_TITLE_MARKER.test(text)) {
        currentModule = { title: text, lessons: [] };
        modules.push(currentModule);
        sawAnyModuleHeading = true;
        acceptedLines.push(text);
        seen.add(text.toLowerCase());
        continue;
      }
      // Non-module heading: closes module context only for top level.
      if (level === 1) currentModule = null;
      rejectedCount += 1;
      continue;
    }

    if (insideRejectedSection && !isLessonLine(line) === false) {
      // fallthrough handled below
    }
    if (isLessonLine(line)) {
      if (insideRejectedSection) {
        // list items under a rejected (nav/marketing/related) heading are
        // not course content.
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
      const duration = parseExplicitDuration(line); // raw line keeps "(30 min)" 
      const lesson: ExtractedLesson = { title: text, durationMinutes: duration };
      if (currentModule) {
        currentModule.lessons.push(lesson);
      } else {
        orphanLessons.push(lesson);
      }
      acceptedLines.push(text);
    }
  }

  // Dedup lessons that duplicate their module title.
  for (const mod of modules) {
    mod.lessons = mod.lessons.filter((l) => l.title.toLowerCase() !== mod.title.toLowerCase());
  }

  return { modules, orphanLessons, acceptedLines, rejectedCount };
}

const LESSON_ITEM_PATTERN =
  /\b(lesson|lecture|unit \d|week \d|session \d|topic \d|activity|reading|video:|quiz|assignment|exercise|tutorial|lab \d|project)\b/i;

const COURSE_TITLE_MARKER = /^(course|syllabus|curriculum|contents?|modules?|lessons?|outline|overview|introduction)$|^welcome\b/i;

function cleanHeading(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/\s*#\d+$/, '')
    .trim()
    .slice(0, 160);
}

function cleanLesson(line: string): string {
  return line
    .replace(/^(?:[-*+]|\d+[.)])\s*/, '')
    .replace(/^#{3,4}\s*/, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/\s*\((\d{1,3})\s*(?:min|mins|minutes|hrs?|hours?)\)\s*$/i, '')
    .trim()
    .slice(0, 160);
}

/** Heading accept/reject: junk + marketing filters, min length. */
function acceptHeading(text: string): boolean {
  if (text.length < 3 || text.length > 160) return false;
  if (NAV_JUNK_PATTERN.test(text)) return false;
  if (MARKETING_PATTERN.test(text)) return false;
  if (/^https?:\/\//.test(text)) return false;
  if (/^!?\[/.test(text)) return false;
  return true;
}

// ------------------------------------------------------------- page comparison

/** Normalize text for near-duplicate comparison between pages. */
export function normalizeForCompare(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3),
  );
}

/**
 * Fraction of syllabus-page lines NOT already present on the landing page
 * (dedupe signal — directive §3.3 step 5). 0 = fully duplicated.
 */
export function novelFraction(syllabusText: string, landingText: string): number {
  const landing = normalizeForCompare(landingText);
  const syllabusWords = [...normalizeForCompare(syllabusText)];
  if (syllabusWords.length === 0) return 0;
  const novel = syllabusWords.filter((w) => !landing.has(w)).length;
  return novel / syllabusWords.length;
}

// ------------------------------------------------------------- merge

export interface MergedOutline {
  modules: { title: string; lessons: { title: string; durationMinutes: number | null }[] }[];
  totalLessons: number;
  sources: string[];
}

/**
 * Merge structures from multiple retrieved pages (landing + syllabus),
 * preserving original order and dropping duplicate entries.
 */
export function mergeStructures(
  parts: { structure: ExtractedStructure; sourceUrl: string }[],
): MergedOutline {
  const modules: MergedOutline['modules'] = [];
  const seenModules = new Set<string>();
  const seenLessons = new Set<string>();
  const sources: string[] = [];
  const orphans: ExtractedLesson[] = [];
  let totalLessons = 0;

  for (const part of parts) {
    if (!sources.includes(part.sourceUrl)) sources.push(part.sourceUrl);
    const pushLesson = (mod: MergedOutline['modules'][number], l: ExtractedLesson) => {
      const key = l.title.toLowerCase();
      if (seenLessons.has(key)) return;
      seenLessons.add(key);
      mod.lessons.push({ title: l.title, durationMinutes: l.durationMinutes });
      totalLessons += 1;
    };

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
    // Holding module only when the merged result has no real modules.
    if (modules.length === 0) {
      modules.push({ title: 'Course content', lessons: [] });
    }
    const hold = modules.length === 1 && modules[0].title === 'Course content'
      ? modules[0]
      : null;
    if (hold) {
      for (const lesson of orphans) pushLesson(hold, lesson);
    }
  }
  return { modules, totalLessons, sources };
}
