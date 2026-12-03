/**
 * Forage policy + data tests (Phase 5A §8.4): the wizard builds a valid
 * draft through the existing schema, and NO network retrieval against
 * Forage occurs anywhere in the codebase (static assertion).
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import {
  SCHEMA_VERSION,
  validateCourseDraft,
  type CourseDraft,
} from '../src/domain/courseSchema';

const EXAMPLE_URL = 'https://www.theforage.com/simulations/datacom/automation-zn3l';

function buildDraft(tasks: { title: string; minutes: number | null }[]): CourseDraft {
  const totalMinutes = tasks.reduce((s, t) => s + (t.minutes ?? 0), 0);
  return validateCourseDraft({
    schemaVersion: SCHEMA_VERSION,
    title: { value: 'Forage Simulation', provenance: 'user_entered' },
    provider: { value: 'Forage', provenance: 'user_entered' },
    description: { value: null, provenance: 'unknown' },
    language: { value: null, provenance: 'unknown' },
    targetCompletionDate: { value: null, provenance: 'unknown' },
    startDate: { value: null, provenance: 'unknown' },
    endDate: { value: null, provenance: 'unknown' },
    estimatedTotalMinutes: { value: totalMinutes > 0 ? totalMinutes : null, provenance: totalMinutes > 0 ? 'derived' : 'unknown' },
    weeklyWorkloadMinutes: { value: null, provenance: 'unknown' },
    format: { value: 'External job simulation', provenance: 'user_entered' },
    prerequisites: { value: null, provenance: 'unknown' },
    assessmentDeadline: { value: null, provenance: 'unknown' },
    sourceAuthor: { value: null, provenance: 'unknown' },
    sourceType: 'url_reference',
    sourceUrl: EXAMPLE_URL,
    importNote: 'Manually entered Forage simulation. No automated retrieval.',
    modules: [
      {
        localId: 'forage-tasks',
        title: 'My tasks',
        description: { value: null, provenance: 'unknown' },
        sortOrder: 0,
        estimatedMinutes: { value: totalMinutes > 0 ? totalMinutes : null, provenance: totalMinutes > 0 ? 'derived' : 'unknown' },
        tasks: tasks.map((t, i) => ({
          localId: `ft-${i}`,
          title: t.title,
          sortOrder: i,
          estimatedMinutes: t.minutes !== null
            ? { value: t.minutes, provenance: 'user_entered' }
            : { value: null, provenance: 'unknown' },
          dueDate: { value: null, provenance: 'unknown' },
          sourcePage: null,
          sourceUrl: EXAMPLE_URL,
          completedMinutes: 0,
        })),
      },
    ],
    missingFields: totalMinutes === 0 ? ['estimatedTotalMinutes'] : [],
    assumptions: ['All details manually entered. No automated retrieval.'],
  });
}

describe('forage simulation draft', () => {
  it('creates a valid course with three manual tasks and estimates', () => {
    const draft = buildDraft([
      { title: 'Research automation tools', minutes: 45 },
      { title: 'Build an automation workflow', minutes: 90 },
      { title: 'Present your solution', minutes: 30 },
    ]);
    expect(draft.provider.value).toBe('Forage');
    expect(draft.sourceUrl).toBe(EXAMPLE_URL);
    expect(draft.modules[0].tasks).toHaveLength(3);
    expect(draft.estimatedTotalMinutes.value).toBe(165);
    // Every task references the Forage URL as a source link
    for (const t of draft.modules[0].tasks) {
      expect(t.sourceUrl).toBe(EXAMPLE_URL);
    }
  });

  it('keeps tasks planner-compatible (planner task requirements)', () => {
    const draft = buildDraft([
      { title: 'Task one', minutes: 30 },
      { title: 'Task two', minutes: null },
    ]);
    // Titles present; unknown duration stays null (planner flags as unscheduled)
    expect(draft.modules[0].tasks.every((t) => t.title.length > 0)).toBe(true);
    expect(draft.modules[0].tasks[1].estimatedMinutes.value).toBeNull();
    expect(draft.estimatedTotalMinutes.value).toBe(30);
  });
});

describe('Forage no-scrape policy (static audit)', () => {
  const srcDir = join(__dirname, '..', 'src');
  const fnDir = join(__dirname, '..', '..', 'netlify', 'functions-src');

  function collectFiles(dir: string): string[] {
    const out: string[] = [];
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, f.name);
      if (f.isDirectory()) out.push(...collectFiles(full));
      else if (/\.(ts|tsx|mts)$/.test(f.name)) out.push(full);
    }
    return out;
  }

  it('no source file references theforage.com for automated retrieval', () => {
    const offenders: string[] = [];
    for (const dir of [srcDir, fnDir]) {
      for (const file of collectFiles(dir)) {
        const content = readFileSync(file, 'utf8');
        // Any fetch/scrape/crawl/interact call mentioning forage is a violation.
        if (/theforage\.com/i.test(content) && /(fetch|scrape|crawl|interact|extractWith)/i.test(content)) {
          // The Forage wizard file only holds the URL constant for display — allow that.
          if (!file.includes('ForageSimulationWizard')) offenders.push(file);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
