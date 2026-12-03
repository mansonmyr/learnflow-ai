/**
 * AI error classifier tests (Phase 5C Stage A2): daily-quota vs rate-limit
 * vs token-limit vs billing vs provider-busy — with the legacy alias kept.
 */
import { describe, expect, it } from 'vitest';

import { classifyAiError, isRetriable, AiError } from '../src/services/aiErrors';

function categoryOf(error: unknown, detail?: Parameters<typeof classifyAiError>[1]): string {
  return classifyAiError(error, detail).category;
}

describe('classifyAiError — quota vs rate limit distinction', () => {
  it('HTTP 429 with daily-quota phrasing → AI_DAILY_QUOTA_EXCEEDED (not retriable)', () => {
    const cat = categoryOf(
      new Error('AI: Error fetching from endpoint: [429 Too Many Requests] Resource has been exhausted (e.g. check quota). Daily quota exceeded for free tier.'),
    );
    expect(cat).toBe('AI_DAILY_QUOTA_EXCEEDED');
    expect(isRetriable(cat as never)).toBe(false);
  });

  it('plain HTTP 429 (no daily phrasing) → AI_RATE_LIMITED (retriable, Retry-After honored)', () => {
    const err = classifyAiError(
      new Error('AI: Error fetching from endpoint: [429 Too Many Requests] rate limit exceeded'),
      { retryAfterSeconds: 37 },
    );
    expect(err.category).toBe('AI_RATE_LIMITED');
    expect(isRetriable(err.category)).toBe(true);
    expect(err.retryAfterMs).toBe(37_000);
  });

  it('token-limit phrasing → AI_TOKEN_LIMIT_EXCEEDED', () => {
    const cat = categoryOf(
      new Error('AI: Error fetching from endpoint: [429] Input tokens per minute limit exceeded'),
    );
    expect(cat).toBe('AI_TOKEN_LIMIT_EXCEEDED');
  });

  it('billing phrasing → AI_BILLING_REQUIRED (never retried)', () => {
    const cat = categoryOf(
      new Error('AI: Error fetching from endpoint: [403] Billing required for this model'),
    );
    expect(cat).toBe('AI_BILLING_REQUIRED');
    expect(isRetriable(cat as never)).toBe(false);
  });

  it('503/overloaded → AI_BUSY (retriable)', () => {
    const cat = categoryOf(new Error('AI: Error fetching from endpoint: [503 Service Unavailable] overloaded'));
    expect(cat).toBe('AI_BUSY');
    expect(isRetriable(cat as never)).toBe(true);
  });

  it('legacy alias: RESOURCE_EXHAUSTED without daily phrasing is rate-limited, not quota', () => {
    const cat = categoryOf(new Error('AI: RESOURCE_EXHAUSTED'));
    expect(cat).toBe('AI_RATE_LIMITED');
  });

  it('daily-quota phrasing WITHOUT HTTP 429 still classifies as daily quota', () => {
    const cat = categoryOf(new Error('Quota exceeded for the day, please try again tomorrow'));
    expect(cat).toBe('AI_DAILY_QUOTA_EXCEEDED');
  });

  it('App Check failure → APPCHECK_FAILED', () => {
    const cat = categoryOf(new Error('App Check attestation rejected'));
    expect(cat).toBe('APPCHECK_FAILED');
  });

  it('model not found → MODEL_NOT_FOUND', () => {
    const cat = categoryOf(new Error('AI: [404] model no longer available'));
    expect(cat).toBe('MODEL_NOT_FOUND');
  });

  it('network fetch failure (without status) → NETWORK_ERROR', () => {
    const cat = categoryOf(new Error('AI: Error fetching from endpoint: TypeError: Failed to fetch'));
    expect(cat).toBe('NETWORK_ERROR');
  });
});
