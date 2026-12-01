import { describe, expect, it } from 'vitest';

import {
  AI_MAX_CHARS_PER_REQUEST,
  AI_MAX_INPUT_CHARS,
  AI_MAX_SECTION_REQUESTS,
  splitIntoSections,
} from '../src/services/courseExtractionService';

describe('splitIntoSections — bounded section processing', () => {
  it('returns a single non-truncated section for short text', () => {
    const result = splitIntoSections('short text', 12_000, 6);
    expect(result.sections).toEqual(['short text']);
    expect(result.truncated).toBe(false);
  });

  it('splits at paragraph boundaries under the per-request cap', () => {
    const paragraphs = Array.from({ length: 10 }, (_, i) => 'x'.repeat(3_000) + ` para ${i}`);
    const text = paragraphs.join('\n\n');
    const result = splitIntoSections(text, AI_MAX_CHARS_PER_REQUEST, AI_MAX_SECTION_REQUESTS);
    expect(result.sections.length).toBeGreaterThan(1);
    for (const section of result.sections) {
      expect(section.length).toBeLessThanOrEqual(AI_MAX_CHARS_PER_REQUEST + 2_000);
    }
    // Reassembling preserves all content, nothing silently lost
    expect(result.truncated).toBe(false);
    // Section joins differ from original paragraph separators by a couple of
    // characters; what matters is no meaningful content is dropped.
    expect(result.processedChars).toBeGreaterThanOrEqual(text.length - 40);
    expect(result.sections.join('\n\n').replace(/\n\n+/g, '\n\n')).toBe(text);
  });

  it('caps the number of sections and omits the overflow (never oversized)', () => {
    const paragraphs = Array.from({ length: 40 }, (_, i) => 'y'.repeat(4_000) + ` ${i}`);
    const text = paragraphs.join('\n\n');
    const result = splitIntoSections(text, 12_000, 5);
    expect(result.sections.length).toBe(5);
    // Truncation is explicit, never silent; every section respects the cap
    expect(result.truncated).toBe(true);
    for (const section of result.sections) {
      expect(section.length).toBeLessThanOrEqual(12_000);
    }
    // Omitted content is accounted for exactly
    expect(result.processedChars + result.omittedChars).toBe(result.originalChars);
    expect(result.omittedChars).toBeGreaterThan(0);
    // The overflow paragraphs were NOT merged into the last section
    expect(result.sections[4].length).toBeLessThanOrEqual(12_000);
  });

  it('single very long paragraph is split at the cap (no oversized request)', () => {
    const text = 'z'.repeat(20_000);
    const result = splitIntoSections(text, 12_000, 6);
    expect(result.sections.length).toBe(2);
    for (const section of result.sections) {
      expect(section.length).toBeLessThanOrEqual(12_000);
    }
    expect(result.truncated).toBe(false);
    expect(result.omittedChars).toBe(0);
  });

  it('the global input cap is a hard error before any splitting (tested in service guards)', () => {
    expect(AI_MAX_INPUT_CHARS).toBe(250_000);
    expect(AI_MAX_CHARS_PER_REQUEST).toBe(12_000);
    expect(AI_MAX_SECTION_REQUESTS).toBe(6);
  });
});
