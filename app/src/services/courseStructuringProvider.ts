/**
 * CourseStructuringProvider abstraction (Phase 5C Stage C).
 *
 * Central model configuration + provider health. Two Gemini models:
 *   - GeminiFlashProvider    (primary:  gemini-3.8-flash)
 *   - GeminiFlashLiteProvider (fallback: gemini-3.5-flash-lite)
 *
 * Selection: prefer Flash; fall back to Flash-Lite only when the primary is
 * unavailable/rate-limited AND the secondary has verified availability.
 * Both models stay in the free tier — no paid fallback, silent or otherwise.
 */

import type { AiErrorCategory } from '../services/aiErrors';

export const AI_MODEL_IDS = {
  primary: 'gemini-3.8-flash',
  fallback: 'gemini-3.5-flash-lite',
} as const;

export type ModelId = (typeof AI_MODEL_IDS)[keyof typeof AI_MODEL_IDS];

export type ProviderHealth =
  | 'configured' // SDK/model config present — NOT proof of serving
  | 'available' // verified by an actual successful request recently
  | 'rate_limited'
  | 'quota_exhausted'
  | 'temporarily_unavailable'
  | 'billing_required'
  | 'unknown';

export interface UsageMetadata {
  modelRequests: number;
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface StructureCourseInput {
  text: string;
  userConsent: boolean;
  sourceAiPermission?: { provider: string; aiProcessingPermitted: boolean };
  onSectionProgress?: (info: { section: number; total: number }) => void;
  onRetry?: () => void;
}

export interface CourseStructuringProvider {
  readonly id: string;
  readonly modelId: ModelId;
  checkAvailability(): Promise<ProviderHealth>;
  structureCourse(input: StructureCourseInput): Promise<unknown>; // CourseDraft from the caller's mapper
  getProviderStatus(): { health: ProviderHealth; lastCheckedAt: number | null };
  getUsageMetadata(): UsageMetadata;
}

// ---------------------------------------------------------------- health store

/** Short-lived health per provider (successful request → available for 5 min). */
const HEALTH_TTL_MS = 5 * 60 * 1000;

interface HealthEntry {
  health: Exclude<ProviderHealth, 'configured'>;
  at: number;
}

const healthStore = new Map<string, HealthEntry>();

export function recordProviderHealth(providerId: string, health: Exclude<ProviderHealth, 'configured'>): void {
  healthStore.set(providerId, { health, at: Date.now() });
}

export function getProviderHealth(providerId: string): ProviderHealth {
  const entry = healthStore.get(providerId);
  if (!entry) return 'unknown';
  // Fresh errors persist for their TTL; 'available' also expires so we re-verify.
  if (Date.now() - entry.at > HEALTH_TTL_MS) {
    healthStore.delete(providerId);
    return 'unknown';
  }
  return entry.health;
}

/** Map an AiErrorCategory to a provider health state. */
export function healthFromError(category: AiErrorCategory): Exclude<ProviderHealth, 'configured'> {
  switch (category) {
    case 'AI_DAILY_QUOTA_EXCEEDED':
    case 'AI_QUOTA_EXCEEDED':
      return 'quota_exhausted';
    case 'AI_RATE_LIMITED':
    case 'AI_TOKEN_LIMIT_EXCEEDED':
      return 'rate_limited';
    case 'AI_BILLING_REQUIRED':
      return 'billing_required';
    case 'AI_BUSY':
    case 'AI_PROVIDER_BUSY':
    case 'AI_SERVER_ERROR':
    case 'NETWORK_ERROR':
      return 'temporarily_unavailable';
    default:
      return 'unknown';
  }
}

// ---------------------------------------------------------------- selection

export interface SelectionDecision {
  provider: CourseStructuringProvider | null;
  reason: string;
  attemptedProviders: string[];
}

/**
 * Select a provider: Flash first; Flash-Lite only if Flash is unhealthy AND
 * Flash-Lite is verified available (or unknown — a real request will decide).
 * Never retries a provider recorded quota_exhausted.
 */
export async function selectProvider(
  primary: CourseStructuringProvider,
  fallback: CourseStructuringProvider,
): Promise<SelectionDecision> {
  const attempted: string[] = [];
  const primaryHealth = primary.getProviderStatus().health;
  const fallbackHealth = fallback.getProviderStatus().health;

  if (primaryHealth !== 'quota_exhausted' && primaryHealth !== 'billing_required') {
    attempted.push(primary.id);
    return { provider: primary, reason: `Primary model ${primary.modelId} selected (health: ${primaryHealth}).`, attemptedProviders: attempted };
  }

  if (fallbackHealth !== 'quota_exhausted' && fallbackHealth !== 'billing_required' && fallbackHealth !== 'temporarily_unavailable') {
    attempted.push(fallback.id);
    return {
      provider: fallback,
      reason: `Primary model ${primary.modelId} is ${primaryHealth}; falling back to ${fallback.modelId} (health: ${fallbackHealth}).`,
      attemptedProviders: attempted,
    };
  }

  return {
    provider: null,
    reason: `Both providers unavailable: ${primary.modelId}=${primaryHealth}, ${fallback.modelId}=${fallbackHealth}.`,
    attemptedProviders: attempted,
  };
}
