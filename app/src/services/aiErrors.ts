/**
 * Typed AI error taxonomy + bounded retry with exponential backoff.
 *
 * Every provider failure maps to exactly one category with an accurate
 * user-facing message. Transient categories (busy / rate limit) are retried
 * with exponential backoff and jitter, honouring provider retry-after when
 * present. Invalid requests, auth and quota failures are never retried
 * automatically.
 */

export type AiErrorCategory =
  | 'AI_BUSY'
  | 'AI_QUOTA_EXCEEDED'
  | 'APPCHECK_FAILED'
  | 'NETWORK_ERROR'
  | 'INPUT_TOO_LARGE'
  | 'MODEL_NOT_FOUND'
  | 'INVALID_RESPONSE'
  | 'AI_SERVER_ERROR';

export class AiError extends Error {
  readonly category: AiErrorCategory;
  readonly retriable: boolean;
  readonly retryAfterMs?: number;
  readonly httpStatus?: number;

  constructor(
    category: AiErrorCategory,
    message: string,
    options: { retriable?: boolean; retryAfterMs?: number; httpStatus?: number } = {},
  ) {
    super(message);
    this.name = 'AiError';
    this.category = category;
    this.retriable = options.retriable ?? false;
    this.retryAfterMs = options.retryAfterMs;
    this.httpStatus = options.httpStatus;
  }
}

export const CATEGORY_MESSAGES: Record<AiErrorCategory, string> = {
  AI_BUSY:
    'The AI service is busy right now. Retrying automatically — your text has not been lost, and you can continue manually at any time.',
  AI_QUOTA_EXCEEDED:
    'The AI free-tier quota for today has been used up. You can continue entering the course manually — nothing was sent further.',
  APPCHECK_FAILED:
    'AI is unavailable because App Check did not verify this app in the current environment. Manual entry still works.',
  NETWORK_ERROR:
    'The AI service could not be reached. Check your connection, or continue manually.',
  INPUT_TOO_LARGE:
    'The source text is too large for AI structuring. Paste a shorter excerpt or continue manually.',
  MODEL_NOT_FOUND:
    'The configured AI model is unavailable. The app owner needs to update the model setting. Manual entry still works.',
  INVALID_RESPONSE:
    'The AI response did not match the expected course structure. Try again, or continue manually.',
  AI_SERVER_ERROR:
    'The AI service reported an error. Retrying automatically — you can continue manually at any time.',
};

/** Which categories are eligible for automatic retry. */
export function isRetriable(category: AiErrorCategory): boolean {
  return category === 'AI_BUSY' || category === 'AI_SERVER_ERROR' || category === 'NETWORK_ERROR';
}

/**
 * Parse a provider/SDK failure into the typed taxonomy.
 * `httpStatus` and `bodyMessage` come from the traced request when available.
 */
export function classifyAiError(
  error: unknown,
  detail?: { httpStatus?: number; bodyMessage?: string; retryAfterSeconds?: number },
): AiError {
  const message = error instanceof Error ? error.message : String(error);
  const bodyMessage = detail?.bodyMessage ?? '';
  const combined = `${message} ${bodyMessage}`;
  // Extract HTTP detail from SDK-wrapped messages like
  // "AI: Error fetching from <url>: [429 Too Many Requests] body…".
  const statusMatch = message.match(/\[(\d{3})[^\]]*\]/);
  const httpStatus = detail?.httpStatus ?? (statusMatch ? Number(statusMatch[1]) : undefined);
  const retryMatch = combined.match(/retry.?after[^0-9]*(\d+)/i);
  const retryAfterSeconds =
    detail?.retryAfterSeconds ?? (retryMatch ? Number(retryMatch[1]) : undefined);

  // Provider body messages are the most authoritative signal.
  if (/quota exceeded|RESOURCE_EXHAUSTED|free_tier|billing details/i.test(combined) || httpStatus === 429) {
    return new AiError('AI_QUOTA_EXCEEDED', CATEGORY_MESSAGES.AI_QUOTA_EXCEEDED, {
      httpStatus,
      retryAfterMs: retryAfterSeconds ? retryAfterSeconds * 1000 : undefined,
    });
  }

  if (/app.?check|attestation|unauthorized|401|403/i.test(combined)) {
    return new AiError('APPCHECK_FAILED', CATEGORY_MESSAGES.APPCHECK_FAILED, { httpStatus });
  }

  if (/no longer available|model.*not (found|supported)|NOT_FOUND|404/i.test(combined) || httpStatus === 404) {
    return new AiError('MODEL_NOT_FOUND', CATEGORY_MESSAGES.MODEL_NOT_FOUND, { httpStatus });
  }

  if (/too large|input too long|payload.*large|413|REQUEST_ENTITY_TOO_LARGE/i.test(combined) || httpStatus === 413) {
    return new AiError('INPUT_TOO_LARGE', CATEGORY_MESSAGES.INPUT_TOO_LARGE, { httpStatus });
  }

  if (/high demand|overloaded|UNAVAILABLE|503|deadline/i.test(combined) || httpStatus === 503) {
    return new AiError('AI_BUSY', CATEGORY_MESSAGES.AI_BUSY, {
      retriable: true,
      httpStatus,
      retryAfterMs: retryAfterSeconds ? retryAfterSeconds * 1000 : undefined,
    });
  }

  if (/internal|server error|500/i.test(combined) || httpStatus === 500) {
    return new AiError('AI_SERVER_ERROR', CATEGORY_MESSAGES.AI_SERVER_ERROR, {
      retriable: true,
      httpStatus,
    });
  }

  // Genuinely network-level failures. NOTE: every SDK error message contains
  // the phrase "Error fetching from <url>" — that alone must not classify as
  // a network failure. Network errors are failures with no HTTP status at
  // all, or explicit low-level network indicators.
  const hasHttpStatus = /\[\d{3}\s|HTTP \d{3}/.test(combined) || httpStatus !== undefined;
  const lowLevelNetwork = /offline|timeout|ENOTFOUND|ECONNREFUSED|Failed to fetch|network error|ERR_/i.test(combined);
  if (!hasHttpStatus && lowLevelNetwork) {
    return new AiError('NETWORK_ERROR', CATEGORY_MESSAGES.NETWORK_ERROR, {
      retriable: true,
    });
  }
  if (lowLevelNetwork) {
    return new AiError('NETWORK_ERROR', CATEGORY_MESSAGES.NETWORK_ERROR, {
      retriable: true,
    });
  }

  // Malformed request construction (our bug): 400 with Invalid payload.
  if (httpStatus === 400 || /Invalid JSON payload/i.test(combined)) {
    return new AiError('AI_SERVER_ERROR', CATEGORY_MESSAGES.AI_SERVER_ERROR, {
      retriable: false,
      httpStatus,
    });
  }

  // JSON/validation failures raised by our own pipeline.
  if (/not valid JSON|did not match the expected|malformed|schema/i.test(combined)) {
    return new AiError('INVALID_RESPONSE', CATEGORY_MESSAGES.INVALID_RESPONSE);
  }

  return new AiError('AI_SERVER_ERROR', CATEGORY_MESSAGES.AI_SERVER_ERROR, {
    retriable: true,
    httpStatus,
  });
}

/**
 * Bounded retry with exponential backoff and jitter.
 * Retries only while `attemptError` is retriable and the attempt budget
 * allows. Honours retryAfterMs when the provider supplied one.
 */
export async function withBackoffRetry<T>(
  operation: () => Promise<T>,
  options: {
    maxAttempts?: number;
    baseDelayMs?: number;
    maxDelayMs?: number;
    onRetry?: (attempt: number, error: AiError, delayMs: number) => void;
  } = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 800;
  const maxDelayMs = options.maxDelayMs ?? 8000;

  let lastError: AiError | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const aiError =
        error instanceof AiError
          ? error
          : classifyAiError(error);
      lastError = aiError;
      if (!aiError.retriable || attempt === maxAttempts) {
        throw aiError;
      }
      const exponential = Math.min(baseDelayMs * 2 ** (attempt - 1), maxDelayMs);
      const jitter = Math.random() * exponential * 0.3;
      const delay = Math.max(
        100,
        aiError.retryAfterMs ? Math.min(aiError.retryAfterMs + jitter, maxDelayMs * 2) : exponential + jitter,
      );
      options.onRetry?.(attempt, aiError, delay);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastError ?? new AiError('AI_SERVER_ERROR', CATEGORY_MESSAGES.AI_SERVER_ERROR);
}
