/**
 * Service-level tests for extractCourseDraft() with a fully mocked model.
 * No Gemini quota is consumed — the firebase/ai module is stubbed before
 * the service imports it dynamically.
 *
 * Verifies: request counts per input size, per-section character caps,
 * partial-coverage warnings, the global input guard, and the accounting
 * invariant processed + omitted = original.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearExtractionCache } from '../src/services/courseExtractionService';

// The service reads the Firebase app + App Check state via getFirebaseServices.
// Stub the availability path by stubbing firebase/ai AND firebase/app-check.

type CapturedRequest = { text: string; config?: Record<string, unknown> };

const capturedRequests: CapturedRequest[] = [];
let modelResponseFactory: (sectionText: string, index: number) => unknown;

// Deterministic mock: one module per section, named after the section index.
function defaultResponseFactory(sectionText: string, index: number) {
  return {
    schemaVersion: 1,
    title:
      index === 0
        ? { value: `Course from ${sectionText.length} chars`, provenance: 'ai_proposed' }
        : { value: null, provenance: 'unknown' },
    provider: { value: null, provenance: 'unknown' },
    description: { value: null, provenance: 'unknown' },
    language: { value: null, provenance: 'unknown' },
    format: { value: null, provenance: 'unknown' },
    prerequisites: { value: null, provenance: 'unknown' },
    targetCompletionDate: { value: null, provenance: 'unknown' },
    startDate: { value: null, provenance: 'unknown' },
    endDate: { value: null, provenance: 'unknown' },
    assessmentDeadline: { value: null, provenance: 'unknown' },
    estimatedTotalMinutes: { value: null, provenance: 'unknown' },
    weeklyWorkloadMinutes: { value: null, provenance: 'unknown' },
    sourceType: 'ai_proposed',
    sourceUrl: null,
    sourceDocumentName: null,
    importNote: null,
    // Faithful raw model output: NO localId, NO sortOrder on modules or
    // tasks — exactly what the configured response schema asks Gemini for.
    modules: [
      {
        title: `Section ${index + 1} module`,
        description: { value: null, provenance: 'unknown' },
        estimatedMinutes: { value: 60, provenance: 'ai_proposed' },
        tasks: [
          {
            title: `Task from section ${index + 1}`,
            estimatedMinutes: { value: 30, provenance: 'ai_proposed' },
            dueDate: { value: null, provenance: 'unknown' },
            sourcePage: null,
          },
        ],
      },
    ],
    missingFields: [],
    assumptions: [],
    schemaVersion: 1,
  };
}

vi.mock('firebase/ai', () => ({
  getAI: () => ({}),
  getGenerativeModel: () => ({
    generateContent: async (request: {
      contents: { parts: { text: string }[] }[];
      generationConfig?: Record<string, unknown>;
    }) => {
      const text = request.contents[0].parts[0].text;
      // Extract the source section from the prefixed prompt (section > 1
      // carries a SECTION_PROMPT_PREFIX before the text; section 1 is bare).
      const marker = 'use null for the rest.\n\n';
      const sectionText = text.includes(marker)
        ? text.slice(text.indexOf(marker) + marker.length)
        : text;
      capturedRequests.push({ text: sectionText, config: request.generationConfig });
      const index = capturedRequests.length - 1;
      const response = modelResponseFactory(sectionText, index);
      return { response: { candidates: [{ content: { parts: [{ text: JSON.stringify(response) }] } }] } };
    },
  }),
}));

vi.mock('firebase/app-check', () => ({
  initializeAppCheck: vi.fn(),
  CustomProvider: class {},
  ReCaptchaEnterpriseProvider: class {},
}));

vi.mock('../src/lib/firebase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/firebase')>();
  return {
    ...actual,
    getFirebaseServices: () => ({
      app: {} as never,
      auth: {} as never,
      db: {} as never,
      appCheckEnabled: true,
    }),
  };
});

import {
  AI_MAX_INPUT_CHARS,
  AI_MAX_PROCESSED_CHARS,
  AI_MAX_CHARS_PER_REQUEST,
  AI_MAX_SECTION_REQUESTS,
  extractCourseDraft,
} from '../src/services/courseExtractionService';
import { validateCourseDraft, draftReadyToConfirm, emptyManualDraft } from '../src/domain/courseSchema';
import { recogniseCourseUrl } from '../src/domain/providerRecognition';

function paragraphText(paragraphs: number, size: number): string {
  return Array.from({ length: paragraphs }, (_, i) => `x`.repeat(size) + ` para ${i}`).join('\n\n');
}

/** Pad with trailing filler so the total length matches exactly. */
function exactLength(target: number): string {
  const base = paragraphText(Math.ceil(target / 8_000), 8_000);
  return base.slice(0, target).padEnd(target, 'y');
}

beforeEach(async () => {
    clearExtractionCache();
  });
  beforeEach(() => {
  capturedRequests.length = 0;
  modelResponseFactory = defaultResponseFactory;
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('extractCourseDraft — service-level request behaviour (mocked model)', () => {
  it('PMM030-scale input (~15,133 chars) produces exactly two model calls', async () => {
    // Two sections under the 12k cap totalling exactly 15,133 chars
    const text = exactLength(15_133);
    expect(text.length).toBe(15_133);

    const draft = await extractCourseDraft({ text, userConsent: true });
    expect(capturedRequests).toHaveLength(2);
    expect(draft.title.value).toContain('Course from');
    // Not truncated: 2 sections fit the 6-request budget
    expect(draft.assumptions.join(' ')).not.toContain('were structured');
    expect(draft.missingFields).not.toContain('partial_coverage');
  });

  it('ENEB-scale input (~199,799 chars) reaches the splitter and produces at most six model calls', async () => {
    const text = paragraphText(1_400, 142); // ~199,700 chars of small paragraphs
    const draft = await extractCourseDraft({ text, userConsent: true });
    expect(capturedRequests.length).toBeLessThanOrEqual(AI_MAX_SECTION_REQUESTS);
    expect(capturedRequests.length).toBe(AI_MAX_SECTION_REQUESTS); // far exceeds budget
    // Partial coverage is explicit
    expect(draft.missingFields).toContain('partial_coverage');
    expect(draft.assumptions.join(' ')).toContain('were structured');
  });

  it('the model receives only permitted sections, each at most 12,000 characters', async () => {
    const text = paragraphText(50, 3_000); // ~152k chars
    await extractCourseDraft({ text, userConsent: true });
    expect(capturedRequests.length).toBe(AI_MAX_SECTION_REQUESTS);
    for (const request of capturedRequests) {
      expect(request.text.length).toBeLessThanOrEqual(AI_MAX_CHARS_PER_REQUEST);
    }
    // The submitted sections cannot cover the whole input — omitted is real
    const submitted = capturedRequests.reduce((sum, r) => sum + r.text.length, 0);
    expect(submitted).toBeLessThan(text.length);
  });

  it('the model request carries generationConfig with the response schema', async () => {
    await extractCourseDraft({ text: 'Course title: Test. Module 1: Intro.', userConsent: true });
    expect(capturedRequests).toHaveLength(1);
    expect(capturedRequests[0].config).toBeDefined();
    expect(capturedRequests[0].config?.responseMimeType).toBe('application/json');
  });

  it('inputs above the new global maximum are rejected before any model request', async () => {
    const tooLarge = 'a'.repeat(AI_MAX_INPUT_CHARS + 1);
    await expect(
      extractCourseDraft({ text: tooLarge, userConsent: true }),
    ).rejects.toSatisfy((e: unknown) => {
      expect((e as { category?: string }).category).toBe('INPUT_TOO_LARGE');
      expect((e as Error).message).toContain('250,000');
      return true;
    });
    expect(capturedRequests).toHaveLength(0);
  });

  it('documented caps hold: 250k global, 12k per request, 6 requests, 72k processed max', () => {
    expect(AI_MAX_INPUT_CHARS).toBe(250_000);
    expect(AI_MAX_CHARS_PER_REQUEST).toBe(12_000);
    expect(AI_MAX_SECTION_REQUESTS).toBe(6);
    expect(AI_MAX_PROCESSED_CHARS).toBe(72_000);
  });
});

describe('extractCourseDraft — accounting invariant', () => {
  it('short input: fully processed, nothing omitted', async () => {
    const draft = await extractCourseDraft({
      text: 'Course title: Short course. Module 1: Intro.',
      userConsent: true,
    });
    expect(capturedRequests).toHaveLength(1);
    expect(draft.missingFields).not.toContain('partial_coverage');
  });

  it('two-section input without truncation: no partial-coverage marker', async () => {
    const text = paragraphText(2, 5_000); // ~10k chars → 1 section? No: 2 paragraphs of 5k → 1 section of 10k... force 2:
    const twoSections = paragraphText(4, 3_200); // ~12.9k → 2 sections
    const draft = await extractCourseDraft({ text: twoSections, userConsent: true });
    expect(capturedRequests.length).toBe(2);
    expect(draft.missingFields).not.toContain('partial_coverage');
    void text;
  });

  it('input exceeding the six-section budget: partial_coverage with accurate proportion', async () => {
    const text = paragraphText(40, 4_000); // ~161k chars → needs 14 sections
    const draft = await extractCourseDraft({ text, userConsent: true });
    expect(capturedRequests.length).toBe(6);
    expect(draft.missingFields).toContain('partial_coverage');
    const assumption = draft.assumptions.join(' ');
    expect(assumption).toMatch(/\d{1,3}%/);
    // The proportion must reflect the submitted vs original sizes
    const submitted = capturedRequests.reduce((sum, r) => sum + r.text.length, 0);
    const expectedPct = Math.round((submitted / text.length) * 100);
    expect(assumption).toContain(`${expectedPct}%`);
  });

  it('paragraph separators across section boundaries: no content duplication', async () => {
    // 6 x 6,008-char paragraphs: each packs alone (2 would exceed 12k),
    // so 6 sections — one paragraph each, no duplication across boundaries
    const text = paragraphText(6, 6_000);
    const draft = await extractCourseDraft({ text, userConsent: true });
    expect(capturedRequests.length).toBe(6);
    const seen = new Set<string>();
    for (const request of capturedRequests) {
      for (const para of request.text.split('\n\n')) {
        expect(seen.has(para)).toBe(false);
        seen.add(para);
      }
    }
    expect(draft.modules.length).toBe(6); // one per section, no dupes
  });

  it('oversized paragraphs and hard-cut sentences are handled within the cap', async () => {
    // One 20k single paragraph (no sentence boundaries) → hard-cut into 2
    const text = 'z'.repeat(20_000);
    const draft = await extractCourseDraft({ text, userConsent: true });
    expect(capturedRequests.length).toBe(2);
    for (const request of capturedRequests) {
      expect(request.text.length).toBeLessThanOrEqual(AI_MAX_CHARS_PER_REQUEST);
    }
    // Fully processed (2 sections within budget)
    expect(draft.missingFields).not.toContain('partial_coverage');
  });
});

describe('raw model response without localId/sortOrder — regression', () => {
  /**
   * The configured response schema asks Gemini for modules/tasks WITHOUT
   * localId or sortOrder. This regression proves the service accepts that
   * raw shape, assigns unique ids and sequential ordering itself, and that
   * the resulting draft passes full validation and Firestore persistence
   * shaping.
   */
  it('accepts ids-less raw output, assigns unique ids and sequential order', async () => {
    // 3 sections → 3 modules, 1 task each, all without ids/order from the model
    const text = paragraphText(6, 6_000); // 6 sections (one paragraph each)
    const draft = await extractCourseDraft({ text, userConsent: true });

    // 1–2: accepted and schema-valid
    const validated = validateCourseDraft(draft);
    expect(validated.schemaVersion).toBe(1);

    // 3: unique ids generated for every module and task
    const moduleIds = validated.modules.map((m) => m.localId);
    expect(moduleIds.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
    expect(new Set(moduleIds).size).toBe(moduleIds.length);
    const taskIds = validated.modules.flatMap((m) => m.tasks.map((t) => t.localId!));
    expect(taskIds.every((id) => typeof id === 'string' && id.length > 0)).toBe(true);
    expect(new Set(taskIds).size).toBe(taskIds.length);
    // No overlap between module and task id namespaces
    for (const moduleId of moduleIds) {
      expect(taskIds).not.toContain(moduleId);
    }

    // 4: sequential module and task ordering
    validated.modules.forEach((m, i) => expect(m.sortOrder).toBe(i));
    validated.modules.forEach((m) =>
      m.tasks.forEach((t, j) => expect(t.sortOrder).toBe(j)),
    );

    // 5: the raw sections carried no ids — the service invented all of them
    expect(capturedRequests.length).toBe(6);
    for (const request of capturedRequests) {
      expect(request.text.includes('localId')).toBe(false);
    }
  });

  it('remains compatible with Firestore save and subsequent editing', async () => {
    const text = paragraphText(6, 6_000);
    const draft = await extractCourseDraft({ text, userConsent: true });

    // Simulate what saveCourse consumes: every module/task must have a
    // usable localId (existing ids are reused, missing ones generate ids)
    const { validateCourseDraft: _v } = await import('../src/domain/courseSchema');
    const ready = draftReadyToConfirm(validateCourseDraft(draft));
    expect(ready.ready).toBe(true);

    // Repository id-generation logic: any falsy or 'new-'-prefixed localId
    // gets a Firestore-generated id; service-assigned ids are reused as-is.
    for (const mod of draft.modules) {
      expect(mod.localId).toBeTruthy();
      expect(mod.localId!.startsWith('new-')).toBe(false);
      for (const task of mod.tasks) {
        expect(task.localId).toBeTruthy();
        expect(task.localId!.startsWith('new-')).toBe(false);
      }
    }

    // Editing flow: rebuild an edited draft reusing the service-assigned ids
    // (as courseFromStored does) — ids stay unique and stable.
    const editedModules = draft.modules.map((m, i) => ({
      ...m,
      title: i === 0 ? 'Edited module title' : m.title,
      tasks: m.tasks.map((t) => ({ ...t, title: t.title })),
    }));
    const revalidated = validateCourseDraft({ ...draft, modules: editedModules });
    const ids = revalidated.modules.map((m) => m.localId!);
    expect(new Set(ids).size).toBe(ids.length);
    expect(revalidated.modules[0].title).toBe('Edited module title');
  });
});

describe('URL-assisted import workflow (recognition → user text → AI draft)', () => {
  it('a recognised Coursera URL plus user-authored text produces an AI draft carrying the URL reference', async () => {
    const { recogniseCourseUrl } = await import('../src/domain/providerRecognition');

    // Step 1: user pastes a Coursera URL — recognised locally, never fetched
    const recognition = recogniseCourseUrl(
      'https://www.coursera.org/learn/machine-learning?utm_source=news',
    );
    expect(recognition.ok).toBe(true);
    if (!recognition.ok) return;
    expect(recognition.courseId).toBe('machine-learning');

    // Step 2: the user supplies their own authorised outline text
    const userText = `Course: Machine Learning fundamentals (my study notes)
Module 1: Supervised learning basics
- Lesson: regression and classification (45 minutes)
Module 2: Model evaluation
- Lesson: train/test splits (30 minutes)
Assessment: my practice project, target 2026-12-30`;

    // Step 3: structure the user-authored text (mocked model)
    const draft = await extractCourseDraft({ text: userText, userConsent: true });
    expect(capturedRequests.length).toBe(1);

    // Step 4: attach the URL reference + provider as the real wizard does
    const draftWithUrl = {
      ...draft,
      sourceType: 'url_reference' as const,
      sourceUrl: recognition.url,
      provider: { value: recognition.provider, provenance: 'derived' as const },
      title:
        draft.title.value === null
          ? { value: recognition.suggestedTitle, provenance: 'ai_proposed' as const }
          : draft.title,
    };
    const validated = validateCourseDraft(draftWithUrl);

    // The original URL is preserved as the source reference
    expect(validated.sourceUrl).toBe(
      'https://www.coursera.org/learn/machine-learning',
    ); // tracking stripped
    expect(validated.sourceType).toBe('url_reference');
    expect(validated.provider.value).toBe('coursera');
    // The user's course structure survived
    expect(validated.modules.length).toBeGreaterThan(0);
    expect(validated.modules.every((m) => m.tasks.length > 0)).toBe(true);
  });

  it('an unsupported-provider URL still saves as a reference (no dead end)', async () => {
    const recognition = recogniseCourseUrl('https://example.com/course/great/');
    expect(recognition.ok).toBe(false);
    // The UI path saves the raw URL as reference (user continues manually);
    // prove the schema accepts a plain URL reference without a provider:
    const draft = validateCourseDraft({
      ...emptyManualDraft(),
      title: { value: 'Manually entered course', provenance: 'user_entered' },
      sourceType: 'url_reference',
      sourceUrl: 'https://example.com/course/great/',
    });
    expect(draft.sourceUrl).toBe('https://example.com/course/great/');
    expect(draft.provider.value).toBeNull(); // no provider claimed
  });
});
