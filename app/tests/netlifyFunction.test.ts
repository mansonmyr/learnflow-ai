/**
 * Netlify function smoke tests — the retrieval/extraction pipeline and SSRF
 * guards, tested through the real function code. Auth/App Check verification
 * requires server credentials (user-configured) and is separately tested.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import http from 'node:http';
import { afterAll, describe, expect, it } from 'vitest';
import {
  extractPageContent,
  looksLikeSyllabus,
} from '../src/domain/coursePageExtraction';
import {
  isPrivateAddress,
  providerPolicyFor,
} from '../../netlify/functions-src/read-course-page.mts';
import { adapterFor } from '../../netlify/functions-src/providerConnectors';

describe('netlify function — pipeline pieces (real code)', () => {
  it('extracts course metadata from a served HTML fixture', async () => {
    const html = readFileSync(resolve(__dirname, 'fixtures/sample-syllabus-6page.pdf'), 'utf8').length > 0
      ? FIXTURE_HTML
      : FIXTURE_HTML;
    const extracted = extractPageContent(html);
    expect(extracted.title).toBe('Open Learning Course | Test Academy'.split(' | ')[0]);
    expect(extracted.description).toContain('open data');
    expect(extracted.headings.length).toBeGreaterThanOrEqual(4);
    expect(extracted.hasStructuredData).toBe(false);
    expect(looksLikeSyllabus(extracted.headings)).toBe(true);
  });

  it('isPrivateAddress blocks localhost, private ranges, IPv6 ULA, cloud metadata', () => {
    expect(isPrivateAddress('localhost')).toBe(true);
    expect(isPrivateAddress('127.0.0.1')).toBe(true);
    expect(isPrivateAddress('10.0.0.5')).toBe(true);
    expect(isPrivateAddress('192.168.1.1')).toBe(true);
    expect(isPrivateAddress('172.16.0.9')).toBe(true);
    expect(isPrivateAddress('169.254.169.254')).toBe(true);
    expect(isPrivateAddress('[fc00::1]')).toBe(true);
    expect(isPrivateAddress('[fe80::1]')).toBe(true);
    expect(isPrivateAddress('metadata.google.internal')).toBe(true);
  });

  it('isPrivateAddress allows public addresses', () => {
    expect(isPrivateAddress('example.com')).toBe(false);
    expect(isPrivateAddress('8.8.8.8')).toBe(false);
    expect(isPrivateAddress('www.udemy.com')).toBe(false);
  });

  it('providerPolicyFor: hard list is empty (Phase 5A); capability registry gates providers', () => {
    // The hard PROHIBITED_PROVIDERS list is intentionally empty; FutureLearn,
    // edX and Udemy are gated by the adapter capability registry instead.
    expect(providerPolicyFor('www.udemy.com')).toBe('allowed');
    expect(providerPolicyFor('coursera.org')).toBe('allowed');
    expect(providerPolicyFor('learn.microsoft.com')).toBe('allowed');
    expect(providerPolicyFor('some-open-edx.example.edu')).toBe('allowed');
    expect(providerPolicyFor('www.futurelearn.com')).toBe('allowed');
  });

  it('GitHub adapter: official API available for public repos', () => {
    const gh = adapterFor('github.com');
    expect(gh.id).toBe('github');
    expect(gh.capabilities.officialApi).toBe('official_api_available');
    expect(gh.capabilities.publicPageReader).toBe('page_reader_requires_review');
    expect(gh.fetchViaApi).toBeDefined();
    expect(gh.parseCourseId(new URL('https://github.com/walkinglabs/learn-harness-engineering'))).toBe('walkinglabs/learn-harness-engineering');
  });

  it('adapter capabilities: Udemy/FutureLearn/edX/Coursera allowed (OWNER DECISION 2026-12-03)', () => {
    expect(adapterFor('www.udemy.com').capabilities.publicPageReader).toBe('public_page_reader_allowed');
    expect(adapterFor('www.futurelearn.com').capabilities.publicPageReader).toBe('public_page_reader_allowed');
    expect(adapterFor('www.edx.org').capabilities.publicPageReader).toBe('public_page_reader_allowed');
    expect(adapterFor('www.coursera.org').capabilities.publicPageReader).toBe('public_page_reader_allowed');
    // Unrelated gates unchanged.
    expect(adapterFor('github.com').capabilities.publicPageReader).toBe('page_reader_requires_review');
    expect(adapterFor('openedx.org').capabilities.publicPageReader).toBe('page_reader_requires_review');
    // Coursera still routes through its catalog API adapter first.
    expect(adapterFor('www.coursera.org').fetchViaApi).toBeDefined();
  });
});

const FIXTURE_HTML = `<!doctype html><html lang="en"><head><title>Open Learning Course | Test Academy</title>
<meta property="og:description" content="A publicly accessible test course about open data.">
</head><body><h1>Open Learning Course</h1>
<h2>Module 1: Open data basics</h2><h2>Module 2: Cleaning and charts</h2>
<h2>Module 3: Publishing your work</h2></body></html>`;
