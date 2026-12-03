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
  /\b(syllabus|curriculum|calendar|course schedule|weekly schedule|schedule|course content|course outline|course structure|modules?|lessons?|lectures?|learning units?|learning plan|study plan|programme structure|materials? by lecture|materials|readings|assignments|assessments|units|topics|weekly content|what you.?ll (learn|study)|table of contents)\b/i;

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

// ------------------------------------------------------------- table parsing
// Phase 5E §6: Firecrawl renders web tables as GFM Markdown tables. The
// heading/list parser above never sees their content. This layer converts
// Markdown tables AND HTML tables into a shared row model, classifies
// column roles, and converts schedule-like tables into the same
// ExtractedStructure the heading parser produces.

export type ColumnRole =
  | 'group' // week / module / unit / chapter / section
  | 'date'
  | 'day'
  | 'time'
  | 'duration'
  | 'lesson'
  | 'topic'
  | 'activity'
  | 'reading'
  | 'resource'
  | 'assignment'
  | 'assessment'
  | 'quiz'
  | 'exam'
  | 'instructor'
  | 'description'
  | 'notes'
  | 'unknown';

const COLUMN_ROLE_PATTERNS: { role: ColumnRole; re: RegExp }[] = [
  { role: 'group', re: /^(week|module|unit|chapter|section|part|module\s*#|wk)\b/i },
  { role: 'date', re: /^(date|dates)\b/i },
  { role: 'day', re: /^(day|mon|tue|wed|thu|fri|sat|sun)\b/i },
  { role: 'time', re: /^(time|start|end|hours?\s*(of|per)|slot)\b/i },
  { role: 'duration', re: /^(duration|length|min(?:ute)?s?|hrs?|hours?)\b/i },
  { role: 'lesson', re: /\b(lecture|lesson|session|class|video|tutorial|lab)\b/i },
  { role: 'topic', re: /\b(topic|subject|title|content|theme|name|component)\b/i },
  { role: 'activity', re: /\b(activity|task|work|exercise)\b/i },
  { role: 'reading', re: /\b(reading|readings|textbook|book)\b/i },
  { role: 'resource', re: /\b(resource|materials?|slides|handout|download|files?)\b/i },
  { role: 'assignment', re: /\b(assignment|homework|problem\s*set|ps\d*|project|due\s*date|deadline|due)\b/i },
  { role: 'assessment', re: /\b(assessment|weight|grading|grade|marks?)\b/i },
  { role: 'quiz', re: /\b(quiz|test)\b/i },
  { role: 'exam', re: /\b(exam|midterm|final)\b/i },
  { role: 'instructor', re: /\b(instructor|teacher|lecturer|speaker|presenter)\b/i },
  { role: 'description', re: /\b(description|summary|details?|overview)\b/i },
  { role: 'notes', re: /\b(notes?|comments?|remarks?)\b/i },
];

/** Classify one header cell text into a column role. */
export function classifyColumnRole(headerText: string): ColumnRole {
  const text = headerText.replace(/[*_`]/g, '').trim();
  if (!text) return 'unknown';
  for (const { role, re } of COLUMN_ROLE_PATTERNS) {
    if (re.test(text)) return role;
  }
  return 'unknown';
}

export interface NormalisedTable {
  headers: string[];
  /** Role per column, classified from the full header row. */
  roles: ColumnRole[];
  rows: string[][];
}

/** Parse one GFM markdown table block (pipe rows) into a NormalisedTable. */
export function parseMarkdownTable(block: string): NormalisedTable | null {
  const lines = block.split(/\r?\n/).filter((l) => /^\s*\|/.test(l));
  if (lines.length < 2) return null;

  const splitRow = (line: string): string[] =>
    line.trim().replace(/^\|/, '').replace(/\|\s*$/, '').split('|').map((c) => c.trim());

  const headerCells = splitRow(lines[0]);
  // The separator row (---|:--:|---) is not data.
  const dataLines = lines.slice(1).filter((l) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(l));
  if (dataLines.length === 0) return null;
  // A separator-only table (header + dashes, no data rows) is not content.
  if (lines.length < 3 && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[1])) return null;

  const rows = dataLines.map((l) => splitRow(l));
  return finaliseTable(headerCells, rows);
}

function finaliseTable(headerCells: string[], rows: string[][]): NormalisedTable {
  const width = Math.max(headerCells.length, ...rows.map((r) => r.length), 1);
  const headers = Array.from({ length: width }, (_, i) => headerCells[i] ?? '');
  const normalRows = rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''));
  // Column-role recognition considers the ENTIRE header row: when several
  // headers are unrecognised, look for compound headers ("Week 1 — Topic").
  const roles = headers.map((h, i) => {
    const direct = classifyColumnRole(h);
    if (direct !== 'unknown') return direct;
    // Multi-row / compound headers: try the neighbouring header for context.
    const neighbour = headers.find((x, j) => j !== i && x.trim());
    if (neighbour && classifyColumnRole(neighbour) !== 'unknown') {
      // Column 0 of a table whose other headers are roles is a group column.
      return i === 0 ? 'group' : 'unknown';
    }
    // Single-column or fully-unrecognised headers: heuristic by content.
    return 'unknown';
  });
  return { headers, roles, rows: normalRows };
}

/** Strip inline markdown from a table cell for clean lesson/module titles. */
function cleanCell(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/<[^>]+>/g, '')
    .trim();
}

/** Decide whether a normalised table is a course schedule vs. noise. */
function isScheduleTable(table: NormalisedTable): boolean {
  const meaningful = table.roles.filter((r) => r !== 'unknown');
  if (meaningful.length === 0) return false;
  // A schedule-like table has a group or lesson/topic column, and at least
  // two data rows that carry text.
  const hasGroup = table.roles.includes('group');
  const hasLessonish = table.roles.some((r) =>
    ['lesson', 'topic', 'activity', 'assignment', 'reading', 'resource', 'assessment', 'quiz', 'exam'].includes(r),
  );
  const populated = table.rows.filter((r) => r.some((c) => cleanCell(c).length >= 3)).length;
  return (hasGroup || hasLessonish) && populated >= 2;
}

/** Convert a schedule table into modules/lessons on the canonical structure. */
function tableToStructure(
  table: NormalisedTable,
  sink: { modules: ExtractedModule[]; orphanLessons: ExtractedLesson[]; acceptedLines: string[] },
  seen: Set<string>,
): void {
  const groupIdx = table.roles.findIndex((r) => r === 'group');
  // Grading/assessment tables populate grading metadata, not modules (§6.4):
  // an assessment/weight column with no group column and no other schedule
  // signal is a grading breakdown.
  const isGradingTable = !table.roles.includes('group') && table.roles.includes('assessment');
  const lessonIdxs: number[] = [];
  const metaIdxs: { idx: number; role: ColumnRole }[] = [];
  table.roles.forEach((role, idx) => {
    if (isGradingTable) return; // nothing in a grading table becomes a lesson
    if (['lesson', 'topic', 'activity', 'assignment', 'quiz', 'exam', 'reading', 'resource'].includes(role)) {
      lessonIdxs.push(idx);
    } else if (['date', 'time', 'duration', 'description', 'notes', 'instructor'].includes(role)) {
      metaIdxs.push({ idx, role });
    }
  });
  if (lessonIdxs.length === 0 && !isGradingTable) return;

  const durationFromRow = (row: string[]): number | null => {
    for (const { idx, role } of metaIdxs) {
      if (role !== 'duration') continue;
      const parsed = parseExplicitDuration(cleanCell(row[idx]));
      if (parsed !== null) return parsed;
    }
    // Also look for inline durations inside lesson cells.
    for (const idx of lessonIdxs) {
      const parsed = parseExplicitDuration(cleanCell(row[idx]));
      if (parsed !== null) return parsed;
    }
    return null;
  };

  // §8: administrative schedule notes captured separately (not lessons).
  const scheduleNotes: { groupTitle: string; text: string }[] = [];
  // If it uses dates without an explicit week column, lessons stay orphans —
  // grouping is never invented (§6.3).
  let lastGroup = '';
  let currentModule: ExtractedModule | null = null;

  // Group header context: when the group column holds bare numbers or
  // short codes ("1", "A"), prefix the column header so the module reads
  // "Week 1", "Unit A" — preserving the source's own label.
  const groupHeader = groupIdx >= 0 ? table.headers[groupIdx].replace(/[*_`#]/g, '').trim() : '';
  const groupLabel = /^(week|module|unit|chapter|section|part|lesson|session)s?\b/i.exec(groupHeader)?.[1] ?? '';
  const needsLabel = (t: string) =>
    Boolean(groupLabel) && t.length > 0 && !new RegExp(`^${groupLabel}\\b`, 'i').test(t) && t.length <= 12;
  const withLabel = (t: string) => (needsLabel(t) ? `${groupLabel} ${t}` : t);

  for (const row of table.rows) {
    const cells = row.map(cleanCell);
    if (!cells.some((c) => c.length >= 3)) continue;

    // Group cell: use it; when blank, inherit the previous group ONLY when
    // the table has a group column (continuation rows).
    let groupTitle = '';
    if (groupIdx >= 0) {
      groupTitle = withLabel(cells[groupIdx]);
      if (!groupTitle && lastGroup) groupTitle = lastGroup;
      if (groupTitle) lastGroup = groupTitle;
    }

    if (isGradingTable) continue; // handled by the metadata layer, not structure

    for (const idx of lessonIdxs) {
      // A cell may hold several lines (a whole day of lecture + readings +
      // handouts); each line becomes its own lesson candidate.
      const lines = cells[idx].split(/\n/).map((s) => s.trim()).filter(Boolean);
      for (const title of lines) {
        if (!title || title.length < 3 || title.length > 160) continue;
        if (!acceptHeading(title)) continue;
        // §8: administrative fragments about an existing lecture
        // ("Lecture 1 Finger Ex. handed out") are schedule metadata, not
        // separate lecture entries.
        if (LECTURE_LOGISTICS_PATTERN.test(title)) {
          scheduleNotes.push({ groupTitle, text: title });
          continue;
        }
        const key = title.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const lesson: ExtractedLesson = { title, durationMinutes: durationFromRow(row) };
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

/** Extract HTML <table> blocks (rowspan/colspan-aware) as a fallback when
 *  Firecrawl's markdown conversion loses table structure. */
export function extractHtmlTables(html: string): NormalisedTable[] {
  const tables: NormalisedTable[] = [];
  const tableRe = /<table[\s\S]*?<\/table>/gi;
  let tm: RegExpExecArray | null;
  while ((tm = tableRe.exec(html)) !== null && tables.length < 12) {
    const tableHtml = tm[0];
    const rowRe = /<tr[\s\S]*?<\/tr>/gi;
    const rows: string[][] = [];
    const grid: (string | null)[][] = [];
    let rm: RegExpExecArray | null;
    let rowIndex = 0;
    while ((rm = rowRe.exec(tableHtml)) !== null) {
      const rowHtml = rm[0];
      const cellRe = /<(t[dh])[^>]*>([\s\S]*?)<\/\1>/gi;
      let cm: RegExpExecArray | null;
      let col = 0;
      const rowCells: string[] = [];
      const isHeaderRow = /<th[\s>]/i.test(rowHtml);
      while ((cm = cellRe.exec(rowHtml)) !== null) {
        const attrs = cm[0].slice(0, cm[0].indexOf('>'));
        const colspan = Number(attrs.match(/colspan\s*=\s*["']?(\d+)/i)?.[1] ?? 1);
        const rowspan = Number(attrs.match(/rowspan\s*=\s*["']?(\d+)/i)?.[1] ?? 1);
        // Block-level elements become line breaks so one <td> holding a
        // whole day (lecture + readings + handouts) keeps its internal
        // structure and can be split into separate lessons downstream.
        const text = decodeEntities(
          cm[2]
            .replace(/<\/(p|div|li|tr|ul|ol|h[1-6])>/gi, '\n')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<[^>]*>/g, ' '),
        )
          .split(/\n/)
          .map((seg) => seg.replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .join('\n');
        while (grid[rowIndex]?.[col] !== undefined) col += 1; // skip occupied + rowspan continuations
        for (let r = 0; r < rowspan; r++) {
          for (let c = 0; c < colspan; c++) {
            grid[rowIndex + r] ??= [];
            // The originating cell gets the text; continuation cells below
            // (rowspan) become occupied-but-empty so later cells skip them.
            grid[rowIndex + r][col + c] = r === 0 ? text : '';
          }
        }
        rowCells.push(text);
        col += colspan;
      }
      void isHeaderRow;
      rowIndex += 1;
    }
    if (grid.length < 3) continue; // need header + >=2 data rows
    const header = grid[0].map((c) => c ?? '');
    const dataRows = grid.slice(1).map((r) => r.map((c) => c ?? ''));
    tables.push(finaliseTable(header, dataRows));
    rows.push(...dataRows);
    void rows;
  }
  return tables;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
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
/** Coursera/Udemy glued forms: "•4 minutes", "•4:30" (mm:ss), "Preview8:54". */
const GLUED_DURATION_PATTERN = /[•·]\s*(\d{1,3})\s*(min|mins|minutes|hrs?|hours?)\b/i;
const TIMESTAMP_PATTERN = /(?:Preview)?(?:^|\s|])(\d{1,3}):(\d{2})\s*$/i;

/** Extract explicit duration in minutes; null when absent or out of range. */
export function parseExplicitDuration(line: string): number | null {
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

const NAV_JUNK_PATTERN =
  /^(home|courses|all courses|categories|search|menu|log ?in|sign ?up|register|share|enroll now|start learning|browse|see all|view all|show more|load more|read more|learn more|apply now|back|next|previous|related|recommended for you|frequently bought|students also bought|what's included|description|overview$|who is this course for|instructors?|reviews|ratings?|about us|footer|copyright)/i;

const MARKETING_PATTERN =
  /\b(buy now|discount|coupon|bestseller|best seller|hot (and|&) new|money[- ]back guarantee|lifetime access|limited time|enroll? (now|today)|30-day guarantee|subtitles|language:|last updated \d|created by)\b/i;

/**
 * Deterministic course-structure extraction from Markdown.
 * Hierarchy rule: `#/##` headings matching syllabus vocabulary open a
 * module; list items / numbered items / ### lines are lessons under the
 * most recent module. Markdown tables (GFM) are parsed through the shared
 * table layer and merged into the same canonical structure; HTML tables are
 * recovered from the raw HTML when provided. Navigation junk, marketing
 * lines and non-syllabus headings are rejected (counted, never emitted).
 * Order is preserved: tables enter the structure at their position in the
 * document flow.
 */
export function extractStructureFromMarkdown(
  markdown: string,
  html?: string,
): ExtractedStructure {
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
  let insideSyllabusRegion = false;

  // Split into segments: consecutive table lines stay together so each
  // markdown table reaches the table parser as one block.
  const segments: { kind: 'table' | 'line'; text: string }[] = [];
  const lines = markdown.split(/\r?\n/);
  let tableBuffer: string[] = [];
  const flushTable = () => {
    if (tableBuffer.length > 0) {
      segments.push({ kind: 'table', text: tableBuffer.join('\n') });
      tableBuffer = [];
    }
  };
  for (const rawLine of lines) {
    if (/^\s*\|/.test(rawLine)) {
      tableBuffer.push(rawLine);
    } else {
      flushTable();
      segments.push({ kind: 'line', text: rawLine });
    }
  }
  flushTable();

  for (let si = 0; si < segments.length; si++) {
    const segment = segments[si];
    if (segment.kind === 'table') {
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

    // Udemy pattern (§6.1): "### Section Title4 lectures • 19min" — the
    // section's lecture/length stats are GLUED onto the heading text. The
    // presence of a 'N lectures' stat identifies the heading as a course-
    // content SECTION heading → a module with the stats stripped.
    const udemySectionMatch = line.match(/^#{3,4}\s+(.+?)\s*(\d+\s+lectures?\b.*)$/i);
    if (udemySectionMatch) {
      const titleText = cleanHeading(udemySectionMatch[1]);
      if (titleText.length >= 3 && acceptHeading(titleText)) {
        const moduleTitle = titleText;
        currentModule = modules.find((m) => m.title.toLowerCase() === moduleTitle.toLowerCase())
          ?? (() => {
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

    // h3/h4 heading lines are handled AFTER this block (lesson candidates)
    // EXCEPT the FutureLearn pattern (§6.1): "### Week N" (optionally
    // bullet-prefixed) immediately followed by another h3 carrying the
    // week's real title. That pair is ONE module: "Week N: <title>".
    //
    // §6.5: when a syllabus REGION is active (an h1/h2 heading matched the
    // syllabus vocabulary, e.g. "## Syllabus"), the NEXT h1/h2 heading
    // CLOSES it. Later h2 sections on the same page ("Prove you're job
    // ready", "Learning on FutureLearn", "Other courses in …") are page
    // scaffolding, never modules.
    // Coursera pattern (§6.1): "### Module Title" followed by a
    // "Module N•X hours to complete" line — the group label comes AFTER the
    // title (inverse of FutureLearn). Merge into "Title (Module N)".
    const courseraTitleMatch = line.match(/^#{3}\s+(.{4,150})$/);
    if (courseraTitleMatch) {
      const candidateTitle = cleanHeading(courseraTitleMatch[1]);
      for (let k = si + 1; k < segments.length; k++) {
        const nxt = segments[k];
        if (nxt.kind !== 'line') continue;
        const trimmed = nxt.text.trim();
        if (!trimmed) continue;
        const label = trimmed.match(/^(Module|Unit|Week)\s*(\d+)\s*[•·-]?\s*([\d.]+\s*(hours?|hrs?|mins?|minutes?)\s*to\s*complete)?/i);
        if (label) {
          const moduleTitle = `${candidateTitle} (${label[1]} ${label[2]})`;
          if (candidateTitle.length >= 4 && acceptHeading(candidateTitle)) {
            currentModule = modules.find((m) => m.title.toLowerCase() === moduleTitle.toLowerCase())
              ?? (() => {
                const created = { title: moduleTitle, lessons: [] };
                modules.push(created);
                sawAnyModuleHeading = true;
                acceptedLines.push(moduleTitle);
                seen.add(moduleTitle.toLowerCase());
                return created;
              })();
            si = k; // consume the label line
            insideRejectedSection = false;
          }
          break;
        }
        // Any other content before a module label → not the Coursera pattern.
        break;
      }
    }

    const weekPairMatch = line.match(/^[-*+]?\s*#{3,4}\s+(Week\s*\d+|Unit\s*\d+|Module\s*\d+)\s*$/i);
    if (weekPairMatch) {
      const groupLabel = weekPairMatch[1].replace(/\s+/g, ' ');
      // Look ahead: next non-empty segment that is also an h3/h4 heading
      // and NOT another group label → the week's title. Blank lines are
      // skipped (Firecrawl leaves runs of them between the pair — up to 14
      // observed on FutureLearn), so the window counts NON-EMPTY segments.
      let titleText: string | null = null;
      let consumed = 0;
      let seenNonEmpty = 0;
      for (let k = si + 1; k < segments.length && seenNonEmpty < 6; k++) {
        const nxt = segments[k];
        if (nxt.kind !== 'line') break;
        const trimmed = nxt.text.trim();
        if (!trimmed) continue;
        seenNonEmpty += 1;
        const nh = trimmed.match(/^#{3,4}\s+(.+)$/);
        if (!nh) break;
        const cleaned = cleanHeading(nh[1]);
        if (!acceptHeading(cleaned)) break;
        if (/^(week|unit|module)\s*\d+$/i.test(cleaned)) break; // another group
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
      // No title heading follows: fall through to normal handling (the
      // group label becomes a lesson-candidate h3, as before).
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
      // A module heading: h1/h2 with syllabus vocabulary or any h2 inside a
      // syllabus region. A plain document h1 title is not a module.
      // Syllabus-region tracking: an h1/h2 whose text matches the syllabus
      // vocabulary opens the region; the next h1/h2 closes it.
      const opensSyllabusRegion =
        COURSE_SYLLABUS_MARKERS.test(text) &&
        /^(syllabus|curriculum|course (outline|content|structure|schedule)|weekly (schedule|plan)|calendar)\b/i.test(text);
      if (opensSyllabusRegion) {
        insideSyllabusRegion = true;
      } else if (level >= 2 && insideSyllabusRegion) {
        // The syllabus section ended. Stop treating later h2s as modules.
        insideSyllabusRegion = false;
        sawAnyModuleHeading = false;
        currentModule = null;
      }
      const isModuleHeading =
        (level >= 2 && COURSE_SYLLABUS_MARKERS.test(text)) ||
        (level === 2 && sawAnyModuleHeading && insideSyllabusRegion);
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

  // Dedup lessons that duplicate their module title — including the
  // Coursera pattern where "Title (Module N)" derives from an h3 that the
  // lesson pass also captured as "Title".
  for (const mod of modules) {
    const baseTitle = mod.title.replace(/\s*\((?:Module|Unit|Week)\s*\d+\)\s*$/i, '').trim().toLowerCase();
    mod.lessons = mod.lessons.filter((l) => {
      const t = l.title.toLowerCase();
      return t !== mod.title.toLowerCase() && t !== baseTitle;
    });
  }

  // §6.5: a module heading with NO accepted lessons under it is page
  // scaffolding ("Who is the course for?", "Other courses in …"), not
  // course structure. Drop empty modules — but never drop the week-pair
  // modules just because Firecrawl collapsed their lessons (they keep
  // lessons; this only removes truly empty groups).
  const nonEmptyModules = modules.filter((m) => m.lessons.length > 0);
  const emptyDropped = modules.length - nonEmptyModules.length;
  modules.length = 0;
  modules.push(...nonEmptyModules);

  // HTML recovery (§6.1): when Firecrawl's markdown conversion lost the
  // tables (no markdown tables were found) but the page HTML has real
  // tables, run the same table layer over the HTML.
  if (html && acceptedLines.filter((l) => /^\s*\|/.test(l)).length === 0) {
    for (const table of extractHtmlTables(html)) {
      if (isScheduleTable(table)) {
        tableToStructure(table, { modules, orphanLessons, acceptedLines }, seen);
      }
    }
  }

  return { modules, orphanLessons, acceptedLines, rejectedCount };
}

const LESSON_ITEM_PATTERN =
  /\b(lesson|lecture|unit \d|week \d|session \d|topic \d|activity|reading|video:|quiz|assignment|exercise|tutorial|lab \d|project)\b/i;

/**
 * §8 MIT reconciliation finding: "Lecture 1 Finger Ex. handed out" and
 * similar administrative fragments about an EXISTING lecture (no topic
 * colon) are course logistics, not separate lectures. Used to classify
 * such lines as schedule metadata, never as lecture entries.
 */
export const LECTURE_LOGISTICS_PATTERN =
  /^Lecture\s*\d+\b[^:]*\b(handed out|due|out|released|collected)\b/i;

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
    // Udemy: "TitlePreview8:54" — glued [Pp]review flag + mm:ss timestamp.
    .replace(/Preview\s*\d{1,2}:\d{2}\s*$/i, '')
    // Udemy: bare glued timestamp "Title8:54".
    .replace(/\s\d{1,2}:\d{2}\s*$/, '')
    // Coursera: "Title•4 minutes" bullet separator + duration.
    .replace(/[•·]\s*\d{1,3}(?::\d{2}|\s*(?:min|mins|minutes|hrs?|hours?))\s*$/i, '')
    // Udemy: trailing glued word+digits already handled; strip any trailing
    // run of digits:minutes without whitespace directly after a word.
    .replace(/([a-z)])\d{1,2}:\d{2}\s*$/i, '$1')
    .trim()
    .slice(0, 160);
}

/** Heading accept/reject: junk + marketing filters, min length. */
function acceptHeading(text: string): boolean {
  if (text.length < 3 || text.length > 160) return false;
  // Image fragments: '![alt](...)' remnants or '!(alt)' after Base64 removal.
  if (/^!/.test(text)) return false;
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

  const pushLesson = (mod: MergedOutline['modules'][number], l: ExtractedLesson) => {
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
