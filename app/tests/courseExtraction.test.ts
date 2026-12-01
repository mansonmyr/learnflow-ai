/**
 * AI extraction service tests. All model interaction is stubbed — no real
 * AI request is made here (a real request is a separate manual/console
 * verification step, never assumed in unit tests).
 */
import { describe, expect, it } from 'vitest';

import {
  AI_MAX_INPUT_CHARS,
  AI_MODEL_ID,
  ExtractionError,
  extractCourseDraft,
} from '../src/services/courseExtractionService';

const consent = { userConsent: true } as const;

describe('extractCourseDraft — pre-flight guards (no AI involved)', () => {
  it('refuses to send anything without explicit user consent', async () => {
    await expect(
      extractCourseDraft({ text: 'Syllabus text', userConsent: false }),
    ).rejects.toSatisfy((e: unknown) => {
      expect(e).toBeInstanceOf(ExtractionError);
      expect((e as ExtractionError).code).toBe('ai_request_failed');
      expect((e as ExtractionError).message).toContain('not sent');
      return true;
    });
  });

  it('rejects empty text', async () => {
    await expect(extractCourseDraft({ text: '   ', userConsent: true })).rejects.toSatisfy(
      (e: unknown) => (e as ExtractionError).code === 'ai_request_failed',
    );
  });

  it('rejects input above the character cap with a typed error', async () => {
    const tooLong = 'a'.repeat(AI_MAX_INPUT_CHARS + 1);
    await expect(extractCourseDraft({ text: tooLong, userConsent: true })).rejects.toSatisfy(
      (e: unknown) => {
        expect((e as ExtractionError).code).toBe('ai_input_too_long');
        return true;
      },
    );
  });

  it('keeps the model id in one configuration location', () => {
    expect(AI_MODEL_ID).toBe('gemini-3.8-flash');
  });
});
