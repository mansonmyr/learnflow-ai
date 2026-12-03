/**
 * Course draft schema (SPECIFICATION.md v1.5 §6.6).
 *
 * A versioned, Zod-validated structure for proposed courses from any
 * source (manual, pasted text, PDF, AI). Every field carries a provenance
 * classification; unknown values stay null and are never fabricated.
 */
import { z } from 'zod';

export const SCHEMA_VERSION = 1;

export const PROVENANCE_VALUES = [
  'user_entered',
  'source_stated',
  'derived',
  'ai_proposed',
  'unknown',
] as const;

export const provenanceSchema = z.enum(PROVENANCE_VALUES);
export type Provenance = z.infer<typeof provenanceSchema>;

/** A null-able value plus its provenance classification. */
export function provenanced<T extends z.ZodTypeAny>(value: T) {
  return z.object({
    value: value.nullable(),
    provenance: provenanceSchema.default('unknown'),
  });
}

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

// localId is assigned by the service (normaliseFromAi / editor) — the raw
// model output has no ids, so the schema treats it as optional. Save-time
// completeness is enforced separately (draftReadyToConfirm / saveCourse).
export const taskDraftSchema = z.object({
  localId: z.string().min(1).optional(),
  // Empty titles are tolerated while editing; draftReadyToConfirm and
  // saveCourse enforce completeness at save time.
  title: z.string().trim().max(200),
  sortOrder: z.number().int().min(0).optional(),
  estimatedMinutes: provenanced(z.number().int().min(0).max(60 * 200)),
  dueDate: provenanced(isoDate),
  sourcePage: z.number().int().min(1).nullable(),
  sourceUrl: z.string().url().nullable().optional(),
  completedMinutes: z.number().int().min(0).default(0),
});
export type TaskDraft = z.infer<typeof taskDraftSchema>;

export const moduleDraftSchema = z.object({
  localId: z.string().min(1).optional(),
  title: z.string().trim().max(200),
  description: provenanced(z.string().max(2000)),
  // Assigned by the service/editor; raw model output has no ordering fields.
  sortOrder: z.number().int().min(0).optional(),
  estimatedMinutes: provenanced(z.number().int().min(0).max(60 * 500)),
  tasks: z.array(taskDraftSchema).default([]),
});
export type ModuleDraft = z.infer<typeof moduleDraftSchema>;

export const sourceTypeSchema = z.enum([
  'manual',
  'pasted_text',
  'pdf',
  'url_reference',
  'ai_proposed',
  'github',
]);

export const githubImportMetadataSchema = z.object({
  owner: z.string().min(1),
  repo: z.string().min(1),
  branch: z.string().min(1),
  commitSha: z.string().min(1),
  defaultBranch: z.string().optional(),
  treeTruncated: z.boolean().default(false),
});
export type GitHubImportMetadata = z.infer<typeof githubImportMetadataSchema>;

/**
 * Phase 5E §4.2: recognised metadata with no dedicated form input.
 * Preserved verbatim and shown in Review's "Additional detected information"
 * panel — never discarded at the schema boundary. Typed and optional so the
 * mapping stays backward-compatible.
 */
export const additionalDetectedEntrySchema = z.object({
  label: z.string().min(1).max(80),
  value: z.string().max(600),
  provenance: z.enum(['source_stated', 'derived', 'ai_proposed', 'unknown', 'user_entered']),
  sourceUrl: z.string().url().optional(),
});
export type AdditionalDetectedEntry = z.infer<typeof additionalDetectedEntrySchema>;

export const courseDraftSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  title: provenanced(z.string().trim().min(1, 'Course title is required')),
  provider: provenanced(z.string().max(200)),
  description: provenanced(z.string().max(5000)),
  language: provenanced(z.string().max(40)),
  targetCompletionDate: provenanced(isoDate),
  startDate: provenanced(isoDate),
  endDate: provenanced(isoDate),
  estimatedTotalMinutes: provenanced(z.number().int().min(0).max(60 * 2000)),
  weeklyWorkloadMinutes: provenanced(z.number().int().min(0).max(60 * 100)),
  format: provenanced(z.string().max(100)),
  prerequisites: provenanced(z.string().max(1000)),
  assessmentDeadline: provenanced(isoDate),
  sourceType: sourceTypeSchema,
  sourceUrl: z.string().url().nullable().default(null),
  sourceDocumentName: z.string().max(200).nullable().default(null),
  sourceAuthor: provenanced(z.string().max(200)).optional(),
  sourceLicense: z.string().max(200).nullable().optional(),
  sourceAttribution: z.string().max(500).nullable().optional(),
  githubMetadata: githubImportMetadataSchema.nullable().optional(),
  additionalDetected: z.array(additionalDetectedEntrySchema).max(40).optional(),
  modules: z.array(moduleDraftSchema).default([]),
  missingFields: z.array(z.string()).default([]),
  assumptions: z.array(z.string()).default([]),
  importNote: z.string().max(1000).nullable().default(null),
});
export type CourseDraft = z.infer<typeof courseDraftSchema>;

export class CourseDraftValidationError extends Error {
  readonly issues: z.ZodIssue[];

  constructor(message: string, issues: z.ZodIssue[]) {
    super(message);
    this.name = 'CourseDraftValidationError';
    this.issues = issues;
  }
}

/**
 * Validate a course draft at a trust boundary (AI output, import, or
 * before persistence). Throws CourseDraftValidationError with the full
 * issue list on malformed input.
 */
export function validateCourseDraft(input: unknown): CourseDraft {
  const result = courseDraftSchema.safeParse(input);
  if (!result.success) {
    throw new CourseDraftValidationError(
      'The course draft is not valid. Check the highlighted fields.',
      result.error.issues,
    );
  }
  return result.data;
}

/**
 * Structural (non-throwing) check used by the AI response path.
 */
export function isCourseDraftValid(input: unknown): input is CourseDraft {
  return courseDraftSchema.safeParse(input).success;
}

/**
 * Save-time readiness: a draft can only be confirmed as a course when it
 * has a title and at least one module or task (spec §6.7 — required only
 * when the learner intends to generate a plan).
 */
export function draftReadyToConfirm(draft: CourseDraft): {
  ready: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (!draft.title.value || draft.title.value.trim().length === 0) {
    reasons.push('Course title is required before saving.');
  }
  const taskCount = draft.modules.reduce((sum, m) => sum + m.tasks.length, 0);
  if (draft.modules.length === 0 && taskCount === 0) {
    reasons.push('Add at least one module or task before saving.');
  }
  draft.modules.forEach((mod, index) => {
    if (mod.title.trim().length === 0) {
      reasons.push(`Module ${index + 1} needs a title.`);
    }
    mod.tasks.forEach((task, taskIndex) => {
      if (task.title.trim().length === 0) {
        reasons.push(
          `Task ${taskIndex + 1} in "${mod.title || `Module ${index + 1}`}" needs a title.`,
        );
      }
    });
  });
  return { ready: reasons.length === 0, reasons };
}

/** A blank manual-entry draft: everything optional stays null. */
export function emptyManualDraft(): CourseDraft {
  return {
    schemaVersion: SCHEMA_VERSION,
    title: { value: null, provenance: 'unknown' },
    provider: { value: null, provenance: 'unknown' },
    description: { value: null, provenance: 'unknown' },
    language: { value: null, provenance: 'unknown' },
    targetCompletionDate: { value: null, provenance: 'unknown' },
    startDate: { value: null, provenance: 'unknown' },
    endDate: { value: null, provenance: 'unknown' },
    estimatedTotalMinutes: { value: null, provenance: 'unknown' },
    weeklyWorkloadMinutes: { value: null, provenance: 'unknown' },
    format: { value: null, provenance: 'unknown' },
    prerequisites: { value: null, provenance: 'unknown' },
    assessmentDeadline: { value: null, provenance: 'unknown' },
    sourceType: 'manual',
    sourceUrl: null,
    sourceDocumentName: null,
    sourceAuthor: { value: null, provenance: 'unknown' },
    sourceLicense: null,
    sourceAttribution: null,
    githubMetadata: null,
    modules: [],
    missingFields: [],
    assumptions: [],
    importNote: null,
  };
}
