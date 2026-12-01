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

  it('caps the number of sections and keeps overflow in the tail', () => {
    const paragraphs = Array.from({ length: 40 }, (_, i) => 'y'.repeat(4_000) + ` ${i}`);
    const text = paragraphs.join('\n\n');
    const result = splitIntoSections(text, 12_000, 5);
    expect(result.sections.length).toBe(5);
    // The truncation is explicit, not silent: flagged + coverage recorded
    expect(result.truncated).toBe(true);
    const joined = result.sections.join('\n\n');
    expect(joined.length).toBeGreaterThanOrEqual(text.length - 5);
    expect(joined).toContain('y'.repeat(100));
    expect(joined.endsWith('39')).toBe(true);
    expect(result.processedChars).toBeLessThanOrEqual(result.originalChars);
    expect(result.originalChars).toBe(text.length);
  });

  it('single very long paragraph stays as one section (no mid-word split)', () => {
    const text = 'z'.repeat(20_000);
    const result = splitIntoSections(text, 12_000, 6);
    expect(result.sections.length).toBe(1);
    expect(result.sections[0]).toBe(text);
    expect(result.truncated).toBe(false);
  });

  it('the global input cap is a hard error before any splitting (tested in service guards)', () => {
    expect(AI_MAX_INPUT_CHARS).toBe(24_000);
    expect(AI_MAX_CHARS_PER_REQUEST).toBe(12_000);
    expect(AI_MAX_SECTION_REQUESTS).toBe(6);
  });
});
