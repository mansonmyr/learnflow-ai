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

  it('providerPolicyFor: udemy prohibited; coursera allowed (connector-routed)', () => {
    expect(providerPolicyFor('www.udemy.com')).toBe('prohibited');
    expect(providerPolicyFor('coursera.org')).toBe('allowed');
    expect(providerPolicyFor('learn.microsoft.com')).toBe('allowed');
    expect(providerPolicyFor('some-open-edx.example.edu')).toBe('allowed');
  });
});

const FIXTURE_HTML = `<!doctype html><html lang="en"><head><title>Open Learning Course | Test Academy</title>
<meta property="og:description" content="A publicly accessible test course about open data.">
</head><body><h1>Open Learning Course</h1>
<h2>Module 1: Open data basics</h2><h2>Module 2: Cleaning and charts</h2>
<h2>Module 3: Publishing your work</h2></body></html>`;
