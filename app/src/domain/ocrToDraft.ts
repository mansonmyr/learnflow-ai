/**
 * OCR text → CourseDraft mapping for screenshot imports.
 *
 * Reconstructs the course hierarchy from recognised text in the learner's
 * chosen image order. Deterministic: only lines actually present in the
 * OCR output become modules/lessons; durations only when explicitly
 * written (e.g. "45 min"); nothing is invented. Low-confidence OCR is
 * surfaced via warnings for learner correction (directive §6).
 */

import { emptyManualDraft, type CourseDraft } from './courseSchema';

const MODULE_MARKERS = /\b(module|unit\s+\d|part\s+\d|week\s+\d|chapter|section\s+\d|phase\s+\d)\b/i;
const LESSON_MARKERS = /\b(lesson|lecture|tutorial|assignment|lab\b|quiz|assessment|project|exercise|topic|session\s+\d)\b/i;
const DURATION_PATTERN = /\((\d{1,3})\s*(?:min|minutes?)\)|(\d{1,3})\s*(?:min|minutes?)\b/i;

export interface OcrDraftMapping {
  draft: CourseDraft;
  /** Lines classified as modules. */
  moduleLines: string[];
  /** Lines classified as lessons, with their module index. */
  lessonLines: { text: string; moduleIndex: number }[];
  /** Lines that matched neither — shown for learner triage. */
  unclassifiedLines: string[];
  /** Uncertainty warnings from OCR confidence. */
  warnings: string[];
}

/** Title-case-clean an OCR line: strip bullets, numbering noise, excess spaces. */
export function cleanOcrLine(raw: string): string {
  return raw
    .replace(/^[\s•·—\-–*]+/, '')
    .replace(/^\d+[.)]\s*/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** Extract an explicit duration in minutes; null when none is stated. */
export function parseOcrDuration(line: string): number | null {
  const m = line.match(DURATION_PATTERN);
  if (!m) return null;
  const value = Number(m[1] ?? m[2]);
  if (!Number.isFinite(value) || value <= 0 || value > 600) return null;
  return value;
}

/**
 * Map recognised text (pages joined in learner order) to a draft.
 * OCR confidence feeds warnings only — it never blocks drafting.
 */
export function ocrTextToDraft(
  combinedText: string,
  options: { averageConfidence: number; lowConfidenceCount: number; fileNames: string[] },
): OcrDraftMapping {
  const draft = emptyManualDraft();
  draft.sourceType = 'pdf'; // document-derived intake (nearest existing source type)
  draft.sourceDocumentName = options.fileNames.join(', ').slice(0, 200) || null;
  draft.importNote =
    'Imported from screenshots via on-device OCR (Tesseract.js). Every field below came from recognised text — review and correct before saving.';

  const warnings: string[] = [];
  if (options.averageConfidence > 0 && options.averageConfidence < 70) {
    warnings.push(
      `Average OCR confidence was ${options.averageConfidence}% — check the recognised titles carefully.`,
    );
  }
  if (options.lowConfidenceCount > 0) {
    warnings.push(
      `${options.lowConfidenceCount} word(s) were recognised with low confidence and may be wrong.`,
    );
  }

  const moduleLines: string[] = [];
  const lessonLines: { text: string; moduleIndex: number }[] = [];
  const unclassifiedLines: string[] = [];
  const modules: CourseDraft['modules'] = [];
  let currentModule: CourseDraft['modules'][number] | null = null;

  for (const rawLine of combinedText.split(/\r?\n/)) {
    const line = cleanOcrLine(rawLine);
    if (line.length < 3 || line.length > 200) continue;

    const duration = parseOcrDuration(line);
    const title = line.replace(/\s*\((\d{1,3})\s*(?:min|minutes?)\)\s*/i, '').trim();

    if (MODULE_MARKERS.test(line)) {
      currentModule = {
        title: title.slice(0, 200),
        description: { value: null, provenance: 'unknown' },
        estimatedMinutes: { value: null, provenance: 'unknown' },
        tasks: [],
      };
      modules.push(currentModule);
      moduleLines.push(title);
    } else if (LESSON_MARKERS.test(line)) {
      const task = {
        title: title.slice(0, 200),
        estimatedMinutes: {
          value: duration,
          provenance: duration !== null ? ('source_stated' as const) : ('unknown' as const),
        },
        dueDate: { value: null, provenance: 'unknown' as const },
        sourcePage: null,
        sourceUrl: null,
        completedMinutes: 0,
      };
      if (currentModule) {
        currentModule.tasks.push(task);
        lessonLines.push({ text: title, moduleIndex: modules.length - 1 });
      } else {
        // Lessons before any module heading: hold in an explicit holding module.
        const holding: CourseDraft['modules'][number] = {
          title: 'Unsorted lessons',
          description: { value: null, provenance: 'unknown' },
          estimatedMinutes: { value: null, provenance: 'unknown' },
          tasks: [task],
        };
        currentModule = holding;
        modules.push(holding);
        lessonLines.push({ text: title, moduleIndex: 0 });
      }
    } else if (!draft.title.value && line.length >= 8 && line.length <= 120) {
      // First plausible standalone line becomes the title candidate.
      draft.title = { value: line, provenance: 'source_stated' };
    } else {
      unclassifiedLines.push(line);
    }
  }

  draft.modules = modules;
  draft.missingFields = [
    ...(modules.length === 0 ? ['modules'] : []),
    ...(draft.title.value ? [] : ['title']),
    'estimatedTotalMinutes',
  ];
  draft.assumptions = [
    'Module and lesson titles come verbatim from OCR output — check for recognition errors.',
    'Durations were kept only where explicitly written in the screenshots.',
    ...warnings,
  ];

  return { draft, moduleLines, lessonLines, unclassifiedLines, warnings };
}
