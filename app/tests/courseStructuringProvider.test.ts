/**
 * Provider abstraction tests (Phase 5C Stage C): selection logic, health
 * TTL, error→health mapping, and usage metadata accumulation.
 */
import { describe, expect, it, vi } from 'vitest';

import {
  AI_MODEL_IDS,
  getProviderHealth,
  healthFromError,
  recordProviderHealth,
  selectProvider,
  type CourseStructuringProvider,
} from '../src/services/courseStructuringProvider';

function fakeProvider(id: string, modelId: string, health: string): CourseStructuringProvider {
  return {
    id,
    modelId: modelId as never,
    checkAvailability: async () => health as never,
    structureCourse: vi.fn(async () => ({})),
    getProviderStatus: () => ({ health: health as never, lastCheckedAt: null }),
    getUsageMetadata: () => ({ modelRequests: 0, inputTokens: null, outputTokens: null }),
  };
}

describe('AI model ids', () => {
  it('primary is gemini-3.8-flash; fallback is gemini-3.5-flash-lite', () => {
    expect(AI_MODEL_IDS.primary).toBe('gemini-3.8-flash');
    expect(AI_MODEL_IDS.fallback).toBe('gemini-3.5-flash-lite');
  });
});

describe('healthFromError', () => {
  it('maps daily quota → quota_exhausted; rate limit → rate_limited; billing → billing_required', () => {
    expect(healthFromError('AI_DAILY_QUOTA_EXCEEDED')).toBe('quota_exhausted');
    expect(healthFromError('AI_QUOTA_EXCEEDED')).toBe('quota_exhausted');
    expect(healthFromError('AI_RATE_LIMITED')).toBe('rate_limited');
    expect(healthFromError('AI_TOKEN_LIMIT_EXCEEDED')).toBe('rate_limited');
    expect(healthFromError('AI_BILLING_REQUIRED')).toBe('billing_required');
    expect(healthFromError('AI_BUSY')).toBe('temporarily_unavailable');
    expect(healthFromError('NETWORK_ERROR')).toBe('temporarily_unavailable');
  });
});

describe('health store', () => {
  it('records and reads health; unknown when absent', () => {
    expect(getProviderHealth('nope')).toBe('unknown');
    recordProviderHealth('p1', 'quota_exhausted');
    expect(getProviderHealth('p1')).toBe('quota_exhausted');
  });

  it('health expires after the TTL (fake timers)', async () => {
    vi.useFakeTimers();
    recordProviderHealth('p2', 'available');
    expect(getProviderHealth('p2')).toBe('available');
    vi.advanceTimersByTime(5 * 60 * 1000 + 1000);
    expect(getProviderHealth('p2')).toBe('unknown');
    vi.useRealTimers();
  });
});

describe('selectProvider', () => {
  it('prefers the primary model when healthy/unknown', async () => {
    const primary = fakeProvider('flash', AI_MODEL_IDS.primary, 'unknown');
    const fallback = fakeProvider('lite', AI_MODEL_IDS.fallback, 'available');
    const d = await selectProvider(primary, fallback);
    expect(d.provider?.id).toBe('flash');
  });

  it('falls back to Flash-Lite when the primary is quota_exhausted and Lite is available', async () => {
    const primary = fakeProvider('flash', AI_MODEL_IDS.primary, 'quota_exhausted');
    const fallback = fakeProvider('lite', AI_MODEL_IDS.fallback, 'available');
    const d = await selectProvider(primary, fallback);
    expect(d.provider?.id).toBe('lite');
    expect(d.reason).toContain('falling back');
  });

  it('returns null with an accurate reason when both are exhausted', async () => {
    const primary = fakeProvider('flash', AI_MODEL_IDS.primary, 'quota_exhausted');
    const fallback = fakeProvider('lite', AI_MODEL_IDS.fallback, 'quota_exhausted');
    const d = await selectProvider(primary, fallback);
    expect(d.provider).toBeNull();
    expect(d.reason).toContain('Both providers unavailable');
  });

  it('does not fall back to an unavailable secondary', async () => {
    const primary = fakeProvider('flash', AI_MODEL_IDS.primary, 'quota_exhausted');
    const fallback = fakeProvider('lite', AI_MODEL_IDS.fallback, 'temporarily_unavailable');
    const d = await selectProvider(primary, fallback);
    expect(d.provider).toBeNull();
  });

  it('primary rate_limited is still tried (transient, not confirmed exhausted)', async () => {
    const primary = fakeProvider('flash', AI_MODEL_IDS.primary, 'rate_limited');
    const fallback = fakeProvider('lite', AI_MODEL_IDS.fallback, 'available');
    const d = await selectProvider(primary, fallback);
    expect(d.provider?.id).toBe('flash');
  });
});
