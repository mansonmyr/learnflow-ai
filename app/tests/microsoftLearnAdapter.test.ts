/**
 * Microsoft Learn adapter tests.
 * - Live: the PUBLIC legacy catalog API still resolves slug->uid and returns
 *   full metadata (used for slug-verification only; the adapter itself uses
 *   the v1 Platform API server-side).
 * - Unit: the v1 adapter correctly reports missing Entra credentials.
 */
import { describe, expect, it, vi } from 'vitest';

import {
  PROVIDER_ADAPTERS,
  adapterFor,
  metadataCompleteness,
  emptyUnifiedMetadata,
} from '../src/domain/providerConnectors';

describe('Microsoft Learn adapter — public catalog (live, slug verification only)', () => {
  it('the public catalog API still resolves a Learn slug to a uid with metadata', { timeout: 90_000 }, async () => {
    const response = await fetch('https://learn.microsoft.com/api/catalog/?locale=en-us');
    expect(response.status).toBe(200);
    const catalog = (await response.json()) as {
      modules?: { uid: string; url?: string; title?: string; duration_in_minutes?: number; units?: string[] }[];
    };
    const match = (catalog.modules ?? []).find((m) =>
      (m.url ?? '').includes('/experiment-azure-machine-learning'),
    );
    expect(match).toBeTruthy();
    if (match) {
      console.log('uid:', match.uid, '| title:', match.title, '| units:', match.units?.length);
      expect(match.uid).toBe('learn.wwl.experiment-azure-machine-learning');
      expect(match.title).toBe('Experiment with Azure Machine Learning');
      expect(match.duration_in_minutes).toBe(66);
    }
  });
});

describe('Microsoft Learn v1 adapter — Entra credentials required (unit)', () => {
  it('throws MSLEARN_CREDENTIALS_MISSING when env vars are absent', async () => {
    const adapter = adapterFor('learn.microsoft.com');
    expect(adapter.id).toBe('microsoft_learn');
    expect(adapter.capabilities.officialApi).toBe('official_api_available');

    // Remove any MSLEARN_* values the process may carry, and block the token
    // endpoint so no accidental network auth attempt can occur.
    const proc = (globalThis as Record<string, unknown>).process as
      | { env?: Record<string, string | undefined> }
      | undefined;
    const saved: Record<string, string | undefined> = {};
    for (const key of ['MSLEARN_TENANT_ID', 'MSLEARN_CLIENT_ID', 'MSLEARN_CLIENT_SECRET']) {
      saved[key] = proc?.env?.[key];
      if (proc?.env) delete proc.env[key];
    }
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as { url: string }).url;
      throw new Error(`blocked network attempt: ${url}`);
    });
    try {
      await expect(
        adapter.fetchViaApi!(new URL('https://learn.microsoft.com/en-us/training/modules/x'), 'x'),
      ).rejects.toThrow('MSLEARN_CREDENTIALS_MISSING');
    } finally {
      fetchSpy.mockRestore();
      for (const [key, value] of Object.entries(saved)) {
        if (proc?.env && value !== undefined) proc.env[key] = value;
      }
    }
  });

  it('provenance and completeness helpers work with the structured schema', () => {
    const meta = emptyUnifiedMetadata('https://learn.microsoft.com/x');
    meta.title = { value: 'Test module', provenance: 'confirmed_api' };
    meta.durationMinutes = { value: 60, provenance: 'confirmed_api' };
    meta.institution = { value: 'Microsoft', provenance: 'confirmed_api' };
    const c = metadataCompleteness(meta);
    expect(c.metadataComplete).toBe(60); // 3/5 filled
    expect(c.syllabusComplete).toBe(0);
  });
});

describe('Coursera adapter — catalog API (live, publicly responding)', () => {
  it('retrieves course metadata by slug with per-field confirmed_api provenance', { timeout: 60_000 }, async () => {
    const adapter = PROVIDER_ADAPTERS.find((a) => a.id === 'coursera');
    expect(adapter?.fetchViaApi).toBeTruthy();
    const meta = await adapter!.fetchViaApi!(
      new URL('https://www.coursera.org/learn/machine-learning'),
      'machine-learning',
    );
    console.log('title:', meta.title.value);
    console.log('institution:', meta.institution.value, '| instructors:', meta.instructors.value.length);
    expect(meta.title.value).toContain('Machine Learning');
    expect(meta.title.provenance).toBe('confirmed_api');
    expect(meta.retrievalMethod).toBe('official_api');
    // AI processing is gated pending the Developer Program Agreement
    expect(meta.aiProcessingPermitted).toBe(false);
    expect(meta.sourceProvider).toBe('Coursera');
  });
});

describe('Udemy capability — corrected (affiliate API discontinued)', () => {
  it('documents the discontinued Affiliate API and requires approval', () => {
    const adapter = adapterFor('www.udemy.com');
    expect(adapter.id).toBe('udemy');
    expect(adapter.capabilities.officialApi).toBe('approval_required');
    expect(adapter.apiRequirements).toContain('discontinued');
    expect(adapter.apiRequirements).toContain('Udemy Business');
    expect(adapter.fetchViaApi).toBeUndefined(); // no unauthorised retrieval
  });
});

describe('Generic adapter — unknown providers are not presented as permitted', () => {
  it('uses page_reader_requires_review, not public_page_reader_allowed', () => {
    const adapter = adapterFor('www.random-learning-site.example');
    expect(adapter.id).toBe('unknown');
    expect(adapter.capabilities.publicPageReader).toBe('page_reader_requires_review');
    expect(adapter.dataUseRestrictions).toContain('not been reviewed');
  });
});

describe('Open edX adapter — scope limitation documented', () => {
  it('only matches openedx.org itself; other installations need explicit config', () => {
    expect(adapterFor('openedx.org').id).toBe('openedx');
    expect(adapterFor('courses.some-university.edu').id).toBe('unknown'); // not auto-detected
    const adapter = adapterFor('openedx.org');
    expect(adapter.apiRequirements).toContain('own domain');
  });
});
