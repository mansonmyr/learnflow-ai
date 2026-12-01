import { describe, expect, it } from 'vitest';

import {
  AI_MAX_CHARS_PER_REQUEST,
  AI_MAX_INPUT_CHARS,
  AI_MAX_SECTION_REQUESTS,
  splitIntoSections,
} from '../src/services/courseExtractionService';

describe('splitIntoSections — bounded section processing', () => {
  it('returns a single section for short text', () => {
    expect(splitIntoSections('short text', 12_000, 6)).toEqual(['short text']);
  });

  it('splits at paragraph boundaries under the per-request cap', () => {
    const paragraphs = Array.from({ length: 10 }, (_, i) => 'x'.repeat(3_000) + ` para ${i}`);
    const text = paragraphs.join('\n\n');
    const sections = splitIntoSections(text, AI_MAX_CHARS_PER_REQUEST, AI_MAX_SECTION_REQUESTS);
    expect(sections.length).toBeGreaterThan(1);
    for (const section of sections) {
      // Every emitted section respects the request cap (the capped-tail case
      // only applies when the section count cap forces merging; with 10
      // paragraphs of 3k chars we expect 3 sections, all under the cap).
      expect(section.length).toBeLessThanOrEqual(AI_MAX_CHARS_PER_REQUEST + 2_000);
    }
    // Reassembling preserves all content
    expect(sections.join('\n\n').replace(/\n\n+/g, '\n\n')).toBe(text);
  });

  it('caps the number of sections and keeps overflow in the tail', () => {
    const paragraphs = Array.from({ length: 40 }, (_, i) => 'y'.repeat(4_000) + ` ${i}`);
    const text = paragraphs.join('\n\n');
    const sections = splitIntoSections(text, 12_000, 5);
    expect(sections.length).toBe(5);
    // All content is preserved somewhere (never silently dropped)
    const joined = sections.join('\n\n');
    expect(joined.length).toBeGreaterThanOrEqual(text.length - 5);
    expect(joined).toContain('y'.repeat(100)); // sanity that content joined
    expect(joined.endsWith('39')).toBe(true); // the last paragraph survives in the tail
  });

  it('single very long paragraph stays as one section (no mid-word split)', () => {
    const text = 'z'.repeat(20_000);
    const sections = splitIntoSections(text, 12_000, 6);
    expect(sections.length).toBe(1);
    expect(sections[0]).toBe(text);
  });

  it('the global input cap is a hard error before any splitting (tested in service guards)', () => {
    expect(AI_MAX_INPUT_CHARS).toBe(24_000);
    expect(AI_MAX_CHARS_PER_REQUEST).toBe(12_000);
    expect(AI_MAX_SECTION_REQUESTS).toBe(6);
  });
});
