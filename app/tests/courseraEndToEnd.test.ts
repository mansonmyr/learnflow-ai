/**
 * Handler-level end-to-end: invokes the REAL exported handler function with
 * auth mocked, driving a live Coursera URL through the actual routing
 * (policy → auth → adapter → normalisation → response contract).
 * Not part of the default suite (network); run via `npm run test:live`.
 */
import { describe, expect, it, vi } from 'vitest';

// Mock firebase-admin so verifyCaller passes without real credentials.
vi.mock('firebase-admin/app', () => ({
  initializeApp: vi.fn(),
  getApps: () => [{}],
}));
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ verifyIdToken: async () => ({ uid: 'e2e-test-user' }) }),
}));
vi.mock('firebase-admin/app-check', () => ({
  getAppCheck: () => ({ verifyToken: async () => ({}) }),
}));

import handler from '../../netlify/functions/read-course-page.mts';

// ensureAdmin() checks env vars before initialising (mocked) firebase-admin.
// Dummy values: the mocks above mean no real credentials are contacted.
process.env.FIREBASE_SERVICE_ACCOUNT_PROJECT_ID = 'test-project';
process.env.FIREBASE_SERVICE_ACCOUNT_CLIENT_EMAIL = 'test@example.com';
process.env.FIREBASE_SERVICE_ACCOUNT_PRIVATE_KEY = 'test-key';

function makeRequest(body: unknown): Request {
  return new Request('http://localhost:8888/.netlify/functions/read-course-page', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer e2e-test-id-token',
      'X-Firebase-AppCheck': 'e2e-test-appcheck-token',
    },
    body: JSON.stringify(body),
  });
}

describe('Coursera E2E through the actual handler (live API)', () => {
  it('routes a Coursera URL through policy→auth→adapter and returns structured metadata', { timeout: 60_000 }, async () => {
    const { adapterFor } = await import('../src/domain/providerConnectors');
    const a = adapterFor('www.coursera.org');
    console.log('adapter id:', a.id, '| has fetchViaApi:', typeof a.fetchViaApi);
    const response = await handler(
      makeRequest({ url: 'https://www.coursera.org/learn/machine-learning' }),
    );
    const body = (await response.json()) as {
      ok: boolean;
      outcome: string;
      message: string;
      content?: Record<string, { value: unknown; provenance: string } | unknown>;
    };

    console.log('outcome:', body.outcome, '| ok:', body.ok, '| msg:', body.message);
    console.log('title:', (body.content?.title as { value: string })?.value);
    console.log('institution:', (body.content?.institution as { value: string })?.value);
    console.log('aiProcessingPermitted:', body.content?.aiProcessingPermitted);

    // The URL reached the adapter (NOT policy_restricted, NOT unauthorized)
    expect(body.outcome).not.toBe('policy_restricted');
    expect(body.outcome).not.toBe('unauthorized');
    expect(body.ok).toBe(true);
    expect(body.content).toBeDefined();
    const title = (body.content?.title as { value: string | null })?.value;
    expect(title).toBeTruthy();
    // Per-field provenance survives
    expect((body.content?.title as { provenance: string })?.provenance).toBe(
      'permitted_public_metadata',
    );
    // AI gate independently enforced
    expect(body.content?.aiProcessingPermitted).toBe(false);
    expect(body.content?.provider).toBe('Coursera');
  }, 90_000);

  it('Udemy is no longer policy-restricted (OWNER DECISION 2026-12-03): retrieval proceeds', async () => {
    const response = await handler(
      makeRequest({ url: 'https://www.udemy.com/course/anything/' }),
    );
    const body = (await response.json()) as { ok: boolean; outcome: string };
    // The capability gate no longer blocks Udemy — the request proceeds to
    // retrieval (which may succeed or fail on its own merits).
    expect(body.outcome).not.toBe('policy_restricted');
  });

  it('invalid URL is rejected with invalid_request', async () => {
    const response = await handler(makeRequest({ url: 'not a url' }));
    const body = (await response.json()) as { ok: boolean; outcome: string };
    expect(body.ok).toBe(false);
    expect(body.outcome).toBe('invalid_request');
  });
});
