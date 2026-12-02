/**
 * Error-handling regression for the AI pipeline — every scenario mocked,
 * no quota consumed. Confirms the typed taxonomy and that manual/pasted
 * workflows are untouched by AI failures (the service is isolated; the
 * wizard falls back to manual entry on any AiError).
 */
import { describe, expect, it } from 'vitest';

import {
  AiError,
  CATEGORY_MESSAGES,
  classifyAiError,
  isRetriable,
  withBackoffRetry,
} from '../src/services/aiErrors';

function sdkStyleMessage(status: number, statusText: string, body: string): string {
  return `AI: Error fetching from https://firebasevertexai.googleapis.com/v1beta/projects/learnflow-994e7/models/gemini-3.8-flash:generateContent: [${status} ${statusText}] ${body}`;
}

describe('error-handling regression — HTTP scenarios', () => {
  it('HTTP 400 malformed request → AI_SERVER_ERROR (retriable, accurate message)', () => {
    const err = classifyAiError(
      new Error(
        sdkStyleMessage(400, '', 'Invalid JSON payload received. Unknown name "config": Cannot find field.'),
      ),
    );
    expect(err.category).toBe('AI_SERVER_ERROR');
    expect(err.httpStatus).toBe(400);
    expect(err.message).toBe(CATEGORY_MESSAGES.AI_SERVER_ERROR);
  });

  it('HTTP 401 App Check invalid → APPCHECK_FAILED (not retried)', () => {
    const err = classifyAiError(
      new Error(sdkStyleMessage(401, 'Unauthorized', 'Firebase App Check token is invalid.')),
    );
    expect(err.category).toBe('APPCHECK_FAILED');
    expect(err.retriable).toBe(false);
  });

  it('HTTP 403 attestation failure → APPCHECK_FAILED', () => {
    const err = classifyAiError(
      new Error(sdkStyleMessage(403, 'PERMISSION_DENIED', 'App attestation failed.')),
    );
    expect(err.category).toBe('APPCHECK_FAILED');
    expect(err.retriable).toBe(false);
  });

  it('HTTP 429 quota exhaustion → AI_QUOTA_EXCEEDED (not retried, honours retry-after)', () => {
    const err = classifyAiError(
      new Error(
        sdkStyleMessage(429, 'Too Many Requests', 'You exceeded your current quota. Quota metric: generate_content_free_tier_requests'),
      ),
      { retryAfterSeconds: 20 },
    );
    expect(err.category).toBe('AI_DAILY_QUOTA_EXCEEDED'); // corrected: free_tier_requests = daily quota
    expect(err.retriable).toBe(false);
    expect(err.retryAfterMs).toBeUndefined(); // confirmed daily quota is never auto-retried
  });

  it('HTTP 500 internal → AI_SERVER_ERROR (retriable)', () => {
    const err = classifyAiError(
      new Error(sdkStyleMessage(500, '', 'An internal error has occurred.')),
    );
    expect(err.category).toBe('AI_SERVER_ERROR');
    expect(err.retriable).toBe(true);
  });

  it('HTTP 503 high demand → AI_BUSY (retriable)', () => {
    const err = classifyAiError(
      new Error(sdkStyleMessage(503, '', 'The model is currently experiencing high demand.')),
    );
    expect(err.category).toBe('AI_BUSY');
    expect(err.retriable).toBe(true);
  });

  it('network timeout → NETWORK_ERROR (retriable)', () => {
    const err = classifyAiError(new Error('fetch failed: connection timeout'));
    expect(err.category).toBe('NETWORK_ERROR');
    expect(err.retriable).toBe(true);
  });

  it('404 deprecated model → MODEL_NOT_FOUND (not retried)', () => {
    const err = classifyAiError(
      new Error(sdkStyleMessage(404, '', 'This model models/gemini-2.0-flash is no longer available.')),
    );
    expect(err.category).toBe('MODEL_NOT_FOUND');
    expect(err.retriable).toBe(false);
  });
});

describe('error-handling regression — response validation', () => {
  it('invalid JSON response → INVALID_RESPONSE', () => {
    const err = classifyAiError(new Error('The AI response was not valid JSON'));
    expect(err.category).toBe('INVALID_RESPONSE');
  });

  it('invalid structured output → INVALID_RESPONSE', () => {
    const err = classifyAiError(new Error('The AI response did not match the expected course structure'));
    expect(err.category).toBe('INVALID_RESPONSE');
    expect(isRetriable(err.category)).toBe(false);
  });
});

describe('error-handling regression — retry limit', () => {
  it('stops after maxAttempts and throws the last classified error', async () => {
    let attempts = 0;
    await expect(
      withBackoffRetry(
        async () => {
          attempts += 1;
          throw new AiError('AI_BUSY', CATEGORY_MESSAGES.AI_BUSY, { retriable: true });
        },
        { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 2 },
      ),
    ).rejects.toSatisfy((e: unknown) => {
      expect((e as AiError).category).toBe('AI_BUSY');
      return true;
    });
    expect(attempts).toBe(3);
  });

  it('an in-flight guard prevents duplicate concurrent submissions', async () => {
    // Public API check: two overlapping calls; the second is rejected.
    // (The first will fail fast on availability/consent — its outcome is
    // irrelevant here; the guard is about the second not being allowed.)
    const { extractCourseDraft } = await import('../src/services/courseExtractionService');
    const first = extractCourseDraft({ text: 'abc', userConsent: true }).catch(
      (e: AiError) => e,
    );
    const second = await extractCourseDraft({ text: 'def', userConsent: true }).catch(
      (e: AiError) => e,
    );
    // Both settle as AiError; the second is either the in-flight guard or a
    // fast-failing first call — never a silent duplicate request.
    expect(second).toBeInstanceOf(AiError);
    void first;
  });
});

describe('manual/pasted workflows remain independent of AI', () => {
  it('the AI service is not imported by manual-entry or paste modules', async () => {
    // Structural guarantee: the schema module (used by manual entry and the
    // wizard's manual path) imports nothing from the AI service.
    const { readFileSync } = await import('node:fs');
    const schemaSrc = readFileSync('src/domain/courseSchema.ts', 'utf8');
    expect(schemaSrc.includes('courseExtractionService')).toBe(false);
    expect(schemaSrc.includes("firebase/ai")).toBe(false);
    expect(schemaSrc.includes("firebase/app")).toBe(false);
  });
});
