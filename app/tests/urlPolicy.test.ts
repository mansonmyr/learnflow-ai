/**
 * URL policy gate tests. Proves:
 * - restricted providers (Udemy/Coursera + subdomains) are never fetched
 * - unknown domains are never fetched
 * - no network activity of any kind is created by the policy check
 */
import { describe, expect, it, vi } from 'vitest';

import {
  APPROVED_DOMAINS,
  RESTRICTED_DOMAINS,
  checkUrlPolicy,
} from '../src/domain/urlPolicy';

describe('checkUrlPolicy — restricted providers', () => {
  it('Phase 5B: registry is empty — udemy.com passes the client pre-check (server capability gate decides)', () => {
    const result = checkUrlPolicy('https://www.udemy.com/course/some-course/');
    expect(result.status).not.toBe('policy_restricted');
    expect(result.domain).toBe('www.udemy.com');
    expect(result.normalizedUrl).toBeTruthy();
  });

  it('Phase 5B: udemy subdomains also pass the empty client registry', () => {
    expect(checkUrlPolicy('https://udemy affiliate subdomain.example.udemy.com/').status).not.toBe('policy_restricted');
  });

  it('coursera.org is NOT policy-restricted (routes through the connector registry)', () => {
    for (const url of [
      'https://www.coursera.org/learn/machine-learning',
      'https://coursera.org',
      'https://learner.coursera.org',
    ]) {
      const result = checkUrlPolicy(url);
      // Unknown-domain handling (no fetch) but NOT a policy restriction —
      // the provider connector registry handles Coursera retrieval.
      expect(result.status).toBe('unknown_domain');
      expect(result.fetchPerformed).toBe(false);
    }
  });

  it('does not restrict lookalike domains that merely contain the string', () => {
    // e.g. "notudemy.com" must not suffix-match "udemy.com"
    const result = checkUrlPolicy('https://notudemy.com/course/x');
    expect(result.status).toBe('unknown_domain');
    const result2 = checkUrlPolicy('https://coursera.org.example.com');
    expect(result2.status).toBe('unknown_domain');
  });
});

describe('checkUrlPolicy — unknown domains default to no fetch', () => {
  it('marks arbitrary domains as unknown / not approved', () => {
    for (const url of [
      'https://example.com/course',
      'https://edx.org/course',
      'https://some-random-learning-site.net/syllabus',
    ]) {
      const result = checkUrlPolicy(url);
      expect(result.status).toBe('unknown_domain');
      expect(result.fetchPerformed).toBe(false);
      expect(result.messageCode).toBe('DOMAIN_NOT_APPROVED_FOR_RETRIEVAL');
    }
  });

  it('the MVP fetch allowlist is empty', () => {
    expect(APPROVED_DOMAINS).toHaveLength(0);
  });
});

describe('checkUrlPolicy — zero network activity', () => {
  it('performs no fetch, XHR, robots.txt, or DNS-adjacent request for restricted/unknown URLs', () => {
    const fetchSpy = vi.fn();
    const xhrOpenSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    const OrigXHR = globalThis.XMLHttpRequest;
    class XHRStub {
      open = xhrOpenSpy;
      send = vi.fn();
    }
    // biome-ignore lint: test stub
    globalThis.XMLHttpRequest = XHRStub as unknown as typeof XMLHttpRequest;

    try {
      for (const url of [
        'https://www.udemy.com/course/x',
        'https://coursera.org/learn/y',
        'https://unknown-domain.io/course',
        'https://www.udemy.com/robots.txt',
      ]) {
        checkUrlPolicy(url);
      }
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(xhrOpenSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.XMLHttpRequest = OrigXHR;
    }
  });
});

describe('checkUrlPolicy — URL hygiene', () => {
  it('rejects invalid URLs', () => {
    const result = checkUrlPolicy('not a url');
    expect(result.status).toBe('invalid_url');
    expect(result.messageCode).toBe('INVALID_URL');
  });

  it('rejects non-http(s) schemes', () => {
    expect(checkUrlPolicy('ftp://udemy.com').status).toBe('invalid_url');
    expect(checkUrlPolicy('javascript:alert(1)').status).toBe('invalid_url');
  });

  it('rejects URLs with embedded credentials', () => {
    const result = checkUrlPolicy('https://user:pass@udemy.com/course');
    expect(result.status).toBe('invalid_url');
    expect(result.normalizedUrl).toBeNull();
  });

  it('canonicalises stored URLs by stripping tracking params', () => {
    const result = checkUrlPolicy(
      'https://www.udemy.com/course/x?utm_source=newsletter&couponCode=SAVE50&keep=1',
    );
    expect(result.normalizedUrl).toBe('https://www.udemy.com/course/x?keep=1');
  });

  it('strips the query entirely when only tracking params remain', () => {
    const result = checkUrlPolicy('https://example.com/page?utm_campaign=launch');
    expect(result.normalizedUrl).toBe('https://example.com/page');
  });

  it('Phase 5B: the restricted registry is empty; gating lives in the server capability registry', () => {
    expect(RESTRICTED_DOMAINS).toHaveLength(0);
    expect(RESTRICTED_DOMAINS).not.toContain('coursera.org');
  });
});
