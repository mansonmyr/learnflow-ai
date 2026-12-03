/**
 * Hard-limit section splitting tests: every emitted section is <= the
 * per-request cap, the request budget is respected, oversized paragraphs
 * cannot bypass the limit, and omitted content is accounted for exactly.
 */
import { describe, expect, it } from 'vitest';

import {
  AI_MAX_CHARS_PER_REQUEST,
  AI_MAX_SECTION_REQUESTS,
  splitIntoSections,
} from '../src/services/courseExtractionService';

const CAP = AI_MAX_CHARS_PER_REQUEST; // 12,000
const MAX_REQUESTS = AI_MAX_SECTION_REQUESTS; // 6

describe('splitIntoSections — hard 12,000-character request limit', () => {
  it('every emitted section is at most 12,000 characters', () => {
    const paragraphs = Array.from({ length: 30 }, (_, i) => 'a'.repeat(3_000) + ` (${i})`);
    const text = paragraphs.join('\n\n');
    const result = splitIntoSections(text, CAP, MAX_REQUESTS);
    for (const section of result.sections) {
      expect(section.length).toBeLessThanOrEqual(CAP);
    }
  });

  it('returns at most six sections', () => {
    const paragraphs = Array.from({ length: 60 }, (_, i) => 'b'.repeat(4_000) + ` (${i})`);
    const text = paragraphs.join('\n\n');
    const result = splitIntoSections(text, CAP, MAX_REQUESTS);
    expect(result.sections.length).toBeLessThanOrEqual(MAX_REQUESTS);
    expect(result.sections.length).toBe(MAX_REQUESTS); // input needs 15 sections
  });

  it('a 20,000-character single paragraph cannot bypass the limit (sentence split)', () => {
    // One huge paragraph with sentences
    const text =
      'This is a sample sentence about course content. '.repeat(500); // ~24,500 chars
    const result = splitIntoSections(text, CAP, MAX_REQUESTS);
    for (const section of result.sections) {
      expect(section.length).toBeLessThanOrEqual(CAP);
    }
    expect(result.sections.length).toBeGreaterThanOrEqual(2);
    // All sentence-split content is within budget (2 sections) — no omission
    expect(result.omittedChars).toBe(0);
    expect(result.truncated).toBe(false);
  });

  it('a single sentence longer than the cap is hard-cut, never oversized', () => {
    const text = 'z'.repeat(20_000); // one paragraph, no sentence boundaries
    const result = splitIntoSections(text, CAP, MAX_REQUESTS);
    for (const section of result.sections) {
      expect(section.length).toBeLessThanOrEqual(CAP);
    }
    expect(result.sections.reduce((s, x) => s + x.length, 0)).toBe(20_000);
  });

  it('the ENEB-scale input (187,859 chars) produces no oversized sixth request', () => {
    // Reproduce the ENEB profile: ~188k chars, mostly small paragraphs
    const paragraphs = Array.from({ length: 1400 }, (_, i) =>
      `Module topic ${i}: course content description with some details. `.repeat(2),
    );
    const text = paragraphs.join('\n\n');
    expect(text.length).toBeGreaterThan(150_000);

    const result = splitIntoSections(text, CAP, MAX_REQUESTS);
    expect(result.sections.length).toBe(MAX_REQUESTS);
    for (const section of result.sections) {
      expect(section.length).toBeLessThanOrEqual(CAP);
    }
    // Truncation is explicit and counts reconcile exactly
    expect(result.truncated).toBe(true);
    expect(result.originalChars).toBe(text.length);
    expect(result.processedChars + result.omittedChars).toBe(text.length);
    expect(result.omittedChars).toBeGreaterThan(0);
  });

  it('processed + omitted counts reconcile exactly for paragraph text', () => {
    const paragraphs = Array.from({ length: 20 }, (_, i) => 'c'.repeat(5_000) + ` (${i})`);
    const text = paragraphs.join('\n\n');
    const result = splitIntoSections(text, CAP, MAX_REQUESTS);
    // join('\n\n') of sections vs original: separators differ, so compare
    // against the emitted sections themselves
    expect(result.processedChars).toBe(result.sections.join('').length);
    expect(result.originalChars - result.processedChars).toBe(result.omittedChars);
    expect(result.omittedChars).toBeGreaterThan(0); // 20x5k = 100k > 6x12k
  });

  it('short inputs are never truncated', () => {
    const result = splitIntoSections('short syllabus text', CAP, MAX_REQUESTS);
    expect(result.truncated).toBe(false);
    expect(result.omittedChars).toBe(0);
    expect(result.processedChars).toBe(19);
  });
});

describe('partial-coverage warning accuracy (documented contract)', () => {
  it('the wizard-facing message reports the analysed proportion', () => {
    // Mirror of the runExtraction warning construction, verified here so the
    // user-facing numbers always derive from the split result.
    const paragraphs = Array.from({ length: 60 }, (_, i) => 'd'.repeat(4_000) + ` (${i})`);
    const text = paragraphs.join('\n\n');
    const result = splitIntoSections(text, CAP, MAX_REQUESTS);
    const pct = Math.round((result.processedChars / result.originalChars) * 100);
    const message =
      `Only ${result.processedChars.toLocaleString()} of ${result.originalChars.toLocaleString()} source characters (${pct}%) were structured — ` +
      `${result.omittedChars.toLocaleString()} characters exceeded the ${MAX_REQUESTS}-request processing limit and were not analysed.`;
    expect(message).toContain(`${pct}%`);
    expect(pct).toBeLessThan(100);
    expect(result.omittedChars).toBe(text.length - result.processedChars);
  });
});
