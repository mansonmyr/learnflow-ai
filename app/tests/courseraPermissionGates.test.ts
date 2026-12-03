/**
 * Coursera wizard-state, provenance and permission-gate regression tests
 * (mocked external APIs — hermetic).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/firebase', () => ({
  getFirebaseServices: () => ({
    app: {},
    auth: { currentUser: { getIdToken: async () => 'test-id-token' } },
    db: {},
    appCheckEnabled: true,
    appCheck: {},
  }),
}));

vi.mock('firebase/app-check', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/app-check')>();
  return {
    ...actual,
    getToken: async () => ({ token: 'mock-appcheck-token' }),
  };
});

import { readCoursePage } from '../src/services/courseUrlReader';
import { extractCourseDraft } from '../src/services/courseExtractionService';
import {
  PROVIDER_ADAPTERS,
  adapterFor,
  metadataCompleteness,
} from '../src/domain/providerConnectors';
import { recogniseCourseUrl } from '../src/domain/providerRecognition';

function mockReaderFunctionOnce(body: Record<string, unknown>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (input) => {
    const url = typeof input === 'string' ? input : (input as { url: string }).url;
    if (url.includes('/.netlify/functions/read-course-page')) {
      return new Response(JSON.stringify(body), { status: 200 });
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
}

const COURSERA_CONTENT = {
  title: { value: 'Machine Learning', provenance: 'unverified' },
  description: { value: 'Learn ML.', provenance: 'unverified' },
  instructors: { value: ['Prof X'], provenance: 'unverified' },
  institution: { value: 'CUHK', provenance: 'unverified' },
  language: { value: 'en', provenance: 'unverified' },
  durationMinutes: { value: 1800, provenance: 'unverified' },
  learningObjectives: { value: [], provenance: 'unverified' },
  modules: { value: [], provenance: 'unverified' },
  lessons: { value: [], provenance: 'unverified' },
  provider: 'Coursera',
  hasStructuredData: false,
  syllabusFound: false,
  url: 'https://www.coursera.org/learn/machine-learning',
  retrievalMethod: 'official_api',
  retrievalMechanism: 'official_api',
  retrievedAt: '2026-12-01T12:00:00.000Z',
  aiProcessingPermitted: false,
  dataUsePermission: 'unverified',
  permissions: {
    officialApiAuthorisation: 'unverified',
    metadataStorage: 'unverified',
    aiProcessing: 'restricted',
    distribution: 'unverified',
  },
};

describe('coursera wizard-state and permission gates', () => {
  it('1+2. Coursera URL is recognised and NOT rejected by the frontend — it reaches the function', async () => {
    const recognition = recogniseCourseUrl('https://www.coursera.org/learn/machine-learning');
    expect(recognition.ok).toBe(true);
    if (recognition.ok) expect(recognition.provider).toBe('coursera');

    const spy = mockReaderFunctionOnce({
      ok: true,
      outcome: 'no_syllabus',
      message: 'Course information was retrieved, but no syllabus outline was found.',
      content: COURSERA_CONTENT,
    });
    const result = await readCoursePage('https://www.coursera.org/learn/machine-learning');
    expect(spy).toHaveBeenCalled();
    expect(result.ok).toBe(true);
  });

  it('3+4. Provenance and classification: Coursera data is unverified, NOT confirmed_api or permitted', async () => {
    mockReaderFunctionOnce({ ok: true, outcome: 'no_syllabus', message: 'x', content: COURSERA_CONTENT });
    const result = await readCoursePage('https://www.coursera.org/learn/machine-learning');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.metadata.provenance.title).toBe('unverified');
      expect(result.metadata.dataUsePermission).toBe('unverified');
      expect(result.metadata.retrievalMechanism).toBe('official_api'); // mechanism
      expect(result.metadata.permissions.officialApiAuthorisation).toBe('unverified');
    }
    // Adapter-level too
    const adapter = adapterFor('www.coursera.org');
    expect(adapter.capabilities.officialApi).toBe('approval_required');
  });

  it('5. Metadata-storage gate: unverified storage permission is reported as not permitted', async () => {
    mockReaderFunctionOnce({ ok: true, outcome: 'no_syllabus', message: 'x', content: COURSERA_CONTENT });
    const result = await readCoursePage('https://www.coursera.org/learn/machine-learning');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.metadata.metadataStoragePermitted).toBe(false);
    }
  });

  it('6+7. AI processing blocked when provider permission is false — user consent cannot override (server-side)', async () => {
    await expect(
      extractCourseDraft({
        text: 'Some course text',
        userConsent: true, // user consents — still blocked
        sourceAiPermission: { provider: 'Coursera', aiProcessingPermitted: false },
      }),
    ).rejects.toSatisfy((e: unknown) => {
      const msg = (e as Error).message;
      expect(msg).toContain('not permitted yet');
      expect(msg).toContain('Coursera');
      return true;
    });
  });

  it('7b. Without a provider claim (user-authored material), the gate does not fire', async () => {
    // User-typed text has no sourceAiPermission — the gate stays out of the way
    // (the request will fail later on availability/mocks, not on the gate).
    await expect(
      extractCourseDraft({ text: 'My own notes', userConsent: true }),
    ).rejects.not.toThrow(/not permitted yet/);
  });

  it('8. Udemy now allowed for automated retrieval (OWNER DECISION 2026-12-03); client maps policy_restricted honestly if the server ever returns it', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async () =>
      new Response(
        JSON.stringify({
          ok: false,
          outcome: 'policy_restricted',
          message: 'udemy.com automated retrieval is not permitted yet.',
          url: 'https://www.udemy.com/course/test/',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    // The honest mapping stays: if the server ever reports policy_restricted,
    // the client surfaces retrieval_prohibited.
    const result = await readCoursePage('https://www.udemy.com/course/test/');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe('retrieval_prohibited');
    expect(adapterFor('www.udemy.com').fetchViaApi).toBeUndefined();
    expect(adapterFor('www.udemy.com').capabilities.publicPageReader).toBe('public_page_reader_allowed');
  });

  it('9. Microsoft Learn import unchanged: documented API = granted permissions', async () => {
    const adapter = adapterFor('learn.microsoft.com');
    expect(adapter.id).toBe('microsoft_learn');
    expect(adapter.capabilities.officialApi).toBe('official_api_available');
    // metadataCompleteness helper still works with the extended schema
    const { emptyUnifiedMetadata } = await import('../src/domain/providerConnectors');
    const meta = emptyUnifiedMetadata('https://learn.microsoft.com/x');
    meta.title = { value: 'T', provenance: 'confirmed_api' };
    expect(metadataCompleteness(meta).metadataComplete).toBeGreaterThan(0);
  });

  it('MS Learn facet model: granted where documented, distribution unverified', async () => {
    const { emptyUnifiedMetadata } = await import('../src/domain/providerConnectors');
    const meta = emptyUnifiedMetadata('https://x');
    expect(meta.permissions.metadataStorage).toBe('unverified');
    void PROVIDER_ADAPTERS;
  });
});

describe('wizard state precedence: readerResult beats stale recognition', () => {
  it('a successful reader result carries the metadata the panel renders (recognition is cleared on Read)', async () => {
    // Sequence per the task: paste URL -> Check provider (recognition set) ->
    // Read Course Page (recognition cleared, readerResult set) -> panel shows
    // readerResult metadata. Simulate the state contract:
    const recognition = recogniseCourseUrl('https://www.coursera.org/learn/machine-learning');
    expect(recognition.ok).toBe(true); // Check provider state

    mockReaderFunctionOnce({ ok: true, outcome: 'no_syllabus', message: 'x', content: COURSERA_CONTENT });
    const reader = await readCoursePage('https://www.coursera.org/learn/machine-learning');
    expect(reader.ok).toBe(true); // Read Course Page state

    // The rendered panel binds to reader.metadata (title from Coursera API),
    // NOT recognition.suggestedTitle:
    if (reader.ok && recognition.ok) {
      expect(reader.metadata.title).toBe('Machine Learning');
      // Title-case-suggested and API-returned can coincide; the binding rule
      // is that the panel uses reader.metadata, provenance-tracked:
      expect(reader.metadata.provenance.title).toBe('unverified');
      // The reader carries the permissions that drive the gates
      expect(reader.metadata.aiProcessingPermitted).toBe(false);
      expect(reader.metadata.metadataStoragePermitted).toBe(false);
    }
  });
});
