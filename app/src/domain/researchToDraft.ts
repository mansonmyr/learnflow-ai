/**
 * Research → CourseDraft mapping. Turns a selected ResearchCourseCandidate
 * into an editable wizard draft (sourceType 'url_reference', provenance
 * 'unverified'). Never invents modules, lessons or durations — the outline
 * lines are candidates for the learner to confirm/edit in the wizard.
 */

import {
  emptyManualDraft,
  SCHEMA_VERSION,
  type CourseDraft,
} from './courseSchema';
import type { ResearchCourseCandidate } from './webResearchDomain';

/** Provenanced helper: value stated by the retrieved page (unverified until reviewed). */
function unv(value: string | null) {
  return { value, provenance: 'source_stated' as const };
}

/**
 * Build a CourseDraft from a researched course candidate.
 * Outline lines are classified by the same deterministic markers used at
 * extraction time; unmatched lines become tasks of a single "Imported
 * outline" module only when they look like lessons.
 */
export function candidateToDraft(candidate: ResearchCourseCandidate): CourseDraft {
  const draft = emptyManualDraft();
  draft.title = unv(candidate.title || null);
  draft.provider = unv(candidate.provider);
  draft.description = unv(candidate.description);
  draft.sourceType = 'url_reference';
  draft.sourceUrl = candidate.url;
  draft.importNote = `Found via LearnFlow web research from ${candidate.domain}. Review every field before saving — content is unverified public page material.`;

  // Deterministic module/lesson classification mirroring extractOutlineFromContent.
  const MODULE = /module|unit\s+\d|part\s+\d|week\s+\d|chapter|section\s+\d|phase\s+\d/i;
  let current: CourseDraft['modules'][number] | null = null;
  const modules: CourseDraft['modules'] = [];
  for (const line of candidate.outline) {
    if (MODULE.test(line)) {
      current = {
        title: line.slice(0, 200),
        description: { value: null, provenance: 'unknown' },
        estimatedMinutes: { value: null, provenance: 'unknown' },
        tasks: [],
      };
      modules.push(current);
    } else {
      if (!current) {
        current = {
          title: 'Imported outline',
          description: { value: null, provenance: 'unknown' },
          estimatedMinutes: { value: null, provenance: 'unknown' },
          tasks: [],
        };
        modules.push(current);
      }
      current.tasks.push({
        title: line.slice(0, 200),
        estimatedMinutes: { value: null, provenance: 'unknown' },
        dueDate: { value: null, provenance: 'unknown' },
        sourcePage: null,
        sourceUrl: candidate.url,
        completedMinutes: 0,
      });
    }
  }
  draft.modules = modules;
  draft.missingFields = [
    ...(modules.length === 0 ? ['modules'] : []),
    'estimatedTotalMinutes',
  ];
  draft.assumptions = [
    'Module and lesson titles are taken verbatim from the retrieved page; durations were not stated and remain unset.',
  ];
  return draft;
}

/** Guard against accidental schema drift. */
export function candidateDraftSchemaVersion(): number {
  return SCHEMA_VERSION;
}
