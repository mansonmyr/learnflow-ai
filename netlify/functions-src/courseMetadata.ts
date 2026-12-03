/**
 * Course metadata extraction + normalisation (Phase 5E §4).
 *
 * Deterministic recognition of course metadata beyond title/description:
 * identity, academic, scheduling, assessment and financial fields, from
 * Firecrawl markdown + HTML metadata. Synonym labels are normalised into
 * canonical field names with per-field provenance (§4.1, §12). Anything the
 * current form cannot display is preserved in additionalMetadata (§4.2) —
 * nothing recognised is discarded.
 *
 * Rules: nothing is invented. A field is set only from explicit statement;
 * estimates are marked `derived`.
 */

import { extractMetaContent, extractJsonLdCourses, jsonLdText } from './coursePageExtraction';
import type { NormalisedTable } from './syllabusDiscovery';

export type Provenance = 'source_stated' | 'derived' | 'ai_proposed' | 'unknown' | 'user_entered';

export interface ProvenancedField<T> {
  value: T;
  provenance: Provenance;
  /** Source page URL where practical (§12). */
  sourceUrl?: string;
}

export interface CourseMetadataResult {
  // A. General identity
  subtitle: ProvenancedField<string | null>;
  courseCode: ProvenancedField<string | null>;
  institution: ProvenancedField<string | null>;
  department: ProvenancedField<string | null>;
  subject: ProvenancedField<string | null>;
  keywords: ProvenancedField<string[]>;
  canonicalUrl: ProvenancedField<string | null>;
  lastUpdated: ProvenancedField<string | null>;
  // B. Academic
  academicLevel: ProvenancedField<string | null>;
  difficulty: ProvenancedField<string | null>;
  prerequisites: ProvenancedField<string | null>;
  learningObjectives: ProvenancedField<string[]>;
  instructors: ProvenancedField<string[]>;
  requiredTextbooks: ProvenancedField<string[]>;
  // C. Duration & scheduling
  totalDuration: ProvenancedField<string | null>;
  weeksCount: ProvenancedField<number | null>;
  modulesCount: ProvenancedField<number | null>;
  lessonsCount: ProvenancedField<number | null>;
  weeklyWorkload: ProvenancedField<string | null>;
  startDate: ProvenancedField<string | null>;
  endDate: ProvenancedField<string | null>;
  // D. Delivery & enrolment
  deliveryMode: ProvenancedField<string | null>;
  pacing: ProvenancedField<string | null>;
  certificate: ProvenancedField<string | null>;
  credits: ProvenancedField<string | null>;
  // E. Assessment
  assessmentSummary: ProvenancedField<string | null>;
  gradingPolicy: ProvenancedField<string | null>;
  // F. Financial
  fee: ProvenancedField<string | null>;
  isFree: ProvenancedField<boolean | null>;
  // G. Preserved extra fields with no form input (§4.2)
  additionalMetadata: { label: string; value: string; provenance: Provenance; sourceUrl?: string }[];
  /** Which extraction channels contributed (for honest reporting). */
  channels: ('json_ld' | 'meta' | 'markdown_labels' | 'table')[];
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const LABEL_SYNONYMS: { field: keyof Mutable<CourseMetadataResult> | 'additional'; re: RegExp }[] = [
  // Duration & scheduling (before generic "hours" catches)
  { field: 'weeklyWorkload', re: /^(weekly workload|workload|study time|time commitment|effort|hours per week|weekly hours|contact hours|weekly schedule)\b/i },
  { field: 'totalDuration', re: /^(course length|length|duration|total duration|total study hours|estimated time|course duration)\b/i },
  { field: 'weeksCount', re: /^(weeks|number of weeks|weeks long)\b/i },
  { field: 'startDate', re: /^(start date|begins|start|enrollment starts|course start)\b/i },
  { field: 'endDate', re: /^(end date|ends|finish date)\b/i },
  // Academic
  { field: 'prerequisites', re: /^(prerequisites?|pre-?req|required (knowledge|background)|prerequisite knowledge|recommended (background|prior knowledge))\b/i },
  { field: 'learningObjectives', re: /^(learning (objectives|goals|outcomes)|what you.?ll learn|objectives)\b/i },
  { field: 'instructors', re: /^(instructors?|taught by|lecturers?|professors?|teacher)\b/i },
  { field: 'requiredTextbooks', re: /^(required (text|textbook|reading|materials)|textbooks?|recommended readings?)\b/i },
  { field: 'academicLevel', re: /^(level|academic level|course level)\b/i },
  { field: 'difficulty', re: /^(difficulty|beginner|intermediate|advanced)\b/i },
  { field: 'department', re: /^(department|faculty|school of)\b/i },
  { field: 'subject', re: /^(subject|discipline|category|topic area)\b/i },
  { field: 'courseCode', re: /^(course (code|number|id)|catalog (number|code))\b/i },
  // Delivery & enrolment
  { field: 'pacing', re: /^(pacing|self[- ]paced|schedule type|learning type)\b/i },
  { field: 'deliveryMode', re: /^(format|delivery|mode of study|online|in[- ]person)\b/i },
  { field: 'certificate', re: /^(certificate|certification)\b/i },
  { field: 'credits', re: /^(credits?|credit hours?|units? offered|ects)\b/i },
  // Assessment
  { field: 'assessmentSummary', re: /^(assessment|evaluation|assessments)\b/i },
  { field: 'gradingPolicy', re: /^(grading (policy|scheme)|grade breakdown|grading)\b/i },
  // Financial
  { field: 'fee', re: /^(fee|cost|price|tuition|course fee)\b/i },
  { field: 'isFree', re: /^(free|cost)\b/i },
];

interface LabelMatch {
  field: string;
  value: string;
  provenance: Provenance;
  /** 5E.2 P1B: the page this label was extracted from. */
  sourceUrl: string;
}

/** Scan markdown for "Label: value" / "### Label" / "**Label** value" patterns. */
function extractLabeledMarkdown(md: string, sourceUrl: string): LabelMatch[] {
  const matches: LabelMatch[] = [];
  const lines = md.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.length > 400) continue;
    // "**Label:** value" / "Label: value" / "| Label | value |" (two-col table rows)
    const patterns: RegExp[] = [
      /^\*\*([^*:]{3,40})\**\s*[:\-]\s*(.+)$/,
      /^#{2,4}\s+\**([^*]{3,40})\**\s*$/,
      /^\|?\s*\*?\*?([^*|:]{3,40})\*?\*?\s*\|\s*([^|]{2,300})\|?\s*$/,
    ];
    for (const re of patterns) {
      const m = line.match(re);
      if (!m || m[2] === undefined) continue;
      const label = m[1].trim();
      const value = m[2].replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
      if (!label || !value || value.length < 1 || value.length > 300) continue;
      // Reject navigation/junk labels
      if (/^(home|menu|search|log ?in|sign ?up|share|print|edit|history|donate)/i.test(label)) break;
      for (const syn of LABEL_SYNONYMS) {
        if (syn.re.test(label)) {
          matches.push({ field: syn.field, value, provenance: 'source_stated', sourceUrl });
          break;
        }
      }
      break; // first matching pattern per line
    }
  }
  return matches;
}

/** Parse a stated duration phrase ("8 weeks", "3 hours", "45 minutes") — explicit only. */
function parseDurationPhrase(text: string): string | null {
  const m = text.match(/\b(\d{1,3}(?:\.\d)?)\s*(weeks?|months?|days?|hours?|hrs|minutes?|mins)\b/i);
  return m ? `${m[1]} ${m[2].toLowerCase()}` : null;
}

function parseWeeks(text: string): number | null {
  const m = text.match(/\b(\d{1,2})\s*weeks?\b/i);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 && n <= 60 ? n : null;
}

function parseDate(text: string): string | null {
  const iso = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const written = text.match(/\b([A-Z][a-z]+ \d{1,2},? \d{4})\b/);
  if (written) {
    const d = new Date(written[1].replace(',', ''));
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  }
  return null;
}

/** Map extracted label values onto the canonical typed result. */
function applyLabel(target: Partial<Mutable<CourseMetadataResult>>, match: LabelMatch): void {
  const v = match.value;
  // 5E.2 P1B: every field set from a labelled line carries the actual
  // source page URL for provenance attribution.
  const src = match.sourceUrl;
  switch (match.field) {
    case 'weeklyWorkload':
      if (!target.weeklyWorkload?.value) {
        const d = parseDurationPhrase(v);
        if (d) target.weeklyWorkload = { value: d, provenance: 'source_stated', sourceUrl: src };
      }
      break;
    case 'totalDuration':
      if (!target.totalDuration?.value) {
        const d = parseDurationPhrase(v);
        if (d) target.totalDuration = { value: d, provenance: 'source_stated', sourceUrl: src };
      }
      break;
    case 'weeksCount':
      if (!target.weeksCount?.value) {
        const n = parseWeeks(v) ?? (Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 60 ? Number(v) : null);
        if (n !== null) target.weeksCount = { value: n, provenance: 'source_stated', sourceUrl: src };
      }
      break;
    case 'startDate':
      if (!target.startDate?.value) {
        const d = parseDate(v);
        if (d) target.startDate = { value: d, provenance: 'source_stated', sourceUrl: src };
      }
      break;
    case 'endDate':
      if (!target.endDate?.value) {
        const d = parseDate(v);
        if (d) target.endDate = { value: d, provenance: 'source_stated', sourceUrl: src };
      }
      break;
    case 'prerequisites':
      if (!target.prerequisites?.value && v.length >= 3) {
        target.prerequisites = { value: v.slice(0, 500), provenance: 'source_stated', sourceUrl: src };
      }
      break;
    case 'learningObjectives':
      target.learningObjectives ??= { value: [], provenance: 'source_stated', sourceUrl: src };
      if (v.length >= 3 && v.length <= 200) target.learningObjectives.value.push(v);
      break;
    case 'instructors':
      target.instructors ??= { value: [], provenance: 'source_stated', sourceUrl: src };
      if (v.length >= 2 && v.length <= 120) target.instructors.value.push(v);
      break;
    case 'requiredTextbooks':
      target.requiredTextbooks ??= { value: [], provenance: 'source_stated', sourceUrl: src };
      if (v.length >= 3 && v.length <= 200) target.requiredTextbooks.value.push(v);
      break;
    case 'academicLevel':
    case 'difficulty':
      if (!target.difficulty?.value && /^(beginner|intermediate|advanced|introductory|undergraduate|graduate|intro)/i.test(v)) {
        target.difficulty = { value: v.slice(0, 60), provenance: 'source_stated', sourceUrl: src };
      } else if (!target.academicLevel?.value && v.length <= 80) {
        target.academicLevel = { value: v.slice(0, 80), provenance: 'source_stated', sourceUrl: src };
      }
      break;
    case 'department':
      if (!target.department?.value && v.length <= 120) target.department = { value: v, provenance: 'source_stated', sourceUrl: src };
      break;
    case 'subject':
      if (!target.subject?.value && v.length <= 80) target.subject = { value: v, provenance: 'source_stated', sourceUrl: src };
      break;
    case 'courseCode':
      if (!target.courseCode?.value && /^[A-Z]{2,4}[\s.-]?\d{2,4}[A-Z]?$/i.test(v.trim())) {
        target.courseCode = { value: v.trim(), provenance: 'source_stated', sourceUrl: src };
      }
      break;
    case 'pacing':
      if (!target.pacing?.value && /self.?paced|instructor.?led|cohort/i.test(v)) {
        target.pacing = { value: /self.?paced/i.test(v) ? 'Self-paced' : 'Instructor-led', provenance: 'source_stated', sourceUrl: src };
      }
      break;
    case 'deliveryMode':
      if (!target.deliveryMode?.value && v.length <= 80) target.deliveryMode = { value: v.slice(0, 80), provenance: 'source_stated', sourceUrl: src };
      break;
    case 'certificate':
      if (!target.certificate?.value && v.length <= 120) target.certificate = { value: v.slice(0, 120), provenance: 'source_stated', sourceUrl: src };
      break;
    case 'credits':
      if (!target.credits?.value && /\d/.test(v) && v.length <= 40) target.credits = { value: v.slice(0, 40), provenance: 'source_stated', sourceUrl: src };
      break;
    case 'assessmentSummary':
      if (!target.assessmentSummary?.value && v.length >= 3) target.assessmentSummary = { value: v.slice(0, 500), provenance: 'source_stated', sourceUrl: src };
      break;
    case 'gradingPolicy':
      if (!target.gradingPolicy?.value && v.length >= 3) target.gradingPolicy = { value: v.slice(0, 500), provenance: 'source_stated', sourceUrl: src };
      break;
    case 'fee':
      if (!target.fee?.value && /[\d$€£¥]/.test(v) && v.length <= 80) {
        target.fee = { value: v.slice(0, 80), provenance: 'source_stated', sourceUrl: src };
        target.isFree = { value: /free/i.test(v), provenance: 'source_stated', sourceUrl: src };
      }
      break;
    case 'isFree':
      if (!target.isFree?.value) target.isFree = { value: /\bfree\b/i.test(v), provenance: 'source_stated', sourceUrl: src };
      break;
  }
}

/** Grading tables (weight + component columns) become grading metadata, not modules (§6.4). */
function gradingFromTable(table: NormalisedTable): { value: string; provenance: Provenance } | null {
  const weightIdx = table.roles.indexOf('assessment');
  const componentIdx = table.roles.findIndex((r) => ['lesson', 'topic', 'activity', 'quiz', 'exam', 'assignment'].includes(r));
  if (weightIdx < 0 || componentIdx < 0) return null;
  const parts: string[] = [];
  for (const row of table.rows) {
    const component = (row[componentIdx] ?? '').trim();
    const weight = (row[weightIdx] ?? '').trim();
    if (component.length >= 2 && weight.length >= 1) parts.push(`${component} ${weight}`);
  }
  if (parts.length < 2) return null;
  return { value: parts.slice(0, 12).join('; '), provenance: 'source_stated' };
}

export function extractCourseMetadata(
  md: string,
  html: string,
  meta: {
    title?: string;
    description?: string;
    keywords?: string[];
    canonicalUrl?: string | null;
    openGraph?: Record<string, string>;
  } | undefined,
  tables: NormalisedTable[],
  sourceUrl: string,
): CourseMetadataResult {
  const result: Partial<Mutable<CourseMetadataResult>> = {};
  const channels: CourseMetadataResult['channels'] = [];
  const additional: CourseMetadataResult['additionalMetadata'] = [];

  // ---- Channel 1: JSON-LD structured data
  const jsonLd = extractJsonLdCourses(html);
  const primary = jsonLd[0];
  if (primary) {
    channels.push('json_ld');
    const inst = jsonLdText(primary['provider']) ?? jsonLdText(primary['educationalProvider']);
    if (inst && !result.institution?.value) result.institution = { value: inst, provenance: 'source_stated', sourceUrl };
    const level = jsonLdText(primary['educationalLevel']);
    if (level && !result.academicLevel?.value) result.academicLevel = { value: level, provenance: 'source_stated', sourceUrl };
    const objectives = primary['teaches'] ?? primary['learningOutcome'];
    if (Array.isArray(objectives)) {
      result.learningObjectives ??= { value: [], provenance: 'source_stated' };
      for (const o of objectives) {
        const t = jsonLdText(o);
        if (t) result.learningObjectives.value.push(t);
      }
    }
    const offers = primary['offers'];
    if (offers && typeof offers === 'object' && !Array.isArray(offers)) {
      const price = (offers as Record<string, unknown>)['price'];
      const currency = (offers as Record<string, unknown>)['priceCurrency'];
      if ((typeof price === 'string' || typeof price === 'number') && !result.fee?.value) {
        result.fee = { value: `${currency ?? ''}${price}`, provenance: 'source_stated', sourceUrl };
        result.isFree = { value: Number(price) === 0 || price === '0', provenance: 'derived', sourceUrl };
      }
    }
  }

  // ---- Channel 2: meta / Firecrawl metadata
  if (meta) {
    channels.push('meta');
    if (meta.keywords?.length) {
      result.keywords = { value: meta.keywords.slice(0, 15), provenance: 'source_stated' };
    }
    if (meta.canonicalUrl) {
      result.canonicalUrl = { value: meta.canonicalUrl, provenance: 'source_stated' };
    }
    const ogModified = meta.openGraph?.['modified_time'] ?? meta.openGraph?.['updated_time'];
    if (ogModified) {
      const d = parseDate(ogModified);
      if (d) result.lastUpdated = { value: d, provenance: 'source_stated' };
    }
  }

  // ---- Channel 3: labelled markdown patterns
  const labelMatches = extractLabeledMarkdown(md, sourceUrl);
  if (labelMatches.length > 0) channels.push('markdown_labels');
  for (const match of labelMatches) {
    const known = LABEL_SYNONYMS.some((s) => s.re.test('')); // placeholder to keep shape
    void known;
    applyLabel(result, match);
  }

  // ---- Channel 4: grading tables (§6.4: assessment tables populate metadata, not modules)
  for (const table of tables) {
    const grading = gradingFromTable(table);
    if (grading && !result.gradingPolicy?.value) {
      result.gradingPolicy = { ...grading, sourceUrl };
      if (!channels.includes('table')) channels.push('table');
    }
  }

  // ---- unknown labels with "Label: value" shape go to additionalMetadata (§4.2)
  for (const line of md.split(/\r?\n/)) {
    const m = line.trim().match(/^\*\*([^*:]{3,40}):\*\*\s*(.{2,200})$/);
    if (!m) continue;
    const label = m[1].trim();
    const alreadyKnown = LABEL_SYNONYMS.some((s) => s.re.test(label));
    if (!alreadyKnown && !/^(home|menu|search|log ?in|sign ?up|share|print|edit)/i.test(label)) {
      additional.push({ label, value: m[2].trim(), provenance: 'source_stated', sourceUrl });
      if (additional.length >= 20) break;
    }
  }

  const empty = <T,>(v: T): ProvenancedField<T> => ({ value: v, provenance: 'unknown' });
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
    channels,
  };
}


// ------------------------------------------------- per-page merge (5E.2 P1B)

type AnyMeta = Record<string, unknown>;

const FIELD_KEYS: (keyof CourseMetadataResult)[] = [
  'subtitle', 'courseCode', 'institution', 'department', 'subject', 'keywords',
  'canonicalUrl', 'lastUpdated', 'academicLevel', 'difficulty', 'prerequisites',
  'learningObjectives', 'instructors', 'requiredTextbooks', 'totalDuration',
  'weeksCount', 'modulesCount', 'lessonsCount', 'weeklyWorkload', 'startDate',
  'endDate', 'deliveryMode', 'pacing', 'certificate', 'credits',
  'assessmentSummary', 'gradingPolicy', 'fee', 'isFree',
];

/**
 * Merge per-page metadata results. First-wins per field: the earliest page
 * (in retrieval order) that supplied a value keeps it, and the field's
 * sourceUrl identifies that page. Later pages contribute only fields the
 * earlier ones left unknown — conflicting values are NOT silently
 * overwritten; they surface as additional entries instead.
 */
export function mergeCourseMetadata(
  pages: { url: string; meta: CourseMetadataResult }[],
): CourseMetadataResult {
  if (pages.length === 0) {
    return extractCourseMetadata('', '', undefined, [], '');
  }
  if (pages.length === 1) return pages[0].meta;

  const base = pages[0].meta;
  const merged: Mutable<CourseMetadataResult> = { ...base, additionalMetadata: [...base.additionalMetadata] };
  const conflicts: CourseMetadataResult['additionalMetadata'] = [];

  for (const { url, meta } of pages.slice(1)) {
    for (const key of FIELD_KEYS) {
      const current = merged[key] as ProvenancedField<unknown> | undefined;
      const incoming = meta[key] as ProvenancedField<unknown> | undefined;
      if (!incoming || incoming.value === null || incoming.value === undefined) continue;
      if (Array.isArray(incoming.value) && incoming.value.length === 0) continue;
      const currentEmpty =
        !current || current.value === null || current.value === undefined ||
        (Array.isArray(current.value) && current.value.length === 0);
      if (currentEmpty) {
        (merged[key] as unknown) = { ...incoming, sourceUrl: incoming.sourceUrl ?? url };
      } else if (JSON.stringify(current.value) !== JSON.stringify(incoming.value)) {
        // Conflict: keep the earlier value; record the later one for review.
        conflicts.push({
          label: `${String(key)} (also stated on ${url})`,
          value: String(Array.isArray(incoming.value) ? incoming.value.join('; ') : incoming.value),
          provenance: incoming.provenance,
          sourceUrl: incoming.sourceUrl ?? url,
        });
      }
    }
    // Merge additionalMetadata without label+value duplication.
    for (const entry of meta.additionalMetadata) {
      if (!merged.additionalMetadata.some((e) => e.label === entry.label && e.value === entry.value)) {
        merged.additionalMetadata.push(entry);
      }
    }
    // Union extraction channels.
    for (const ch of meta.channels) {
      if (!merged.channels.includes(ch)) merged.channels.push(ch);
    }
  }
  merged.additionalMetadata = [...merged.additionalMetadata, ...conflicts].slice(0, 40);
  return merged;
}
