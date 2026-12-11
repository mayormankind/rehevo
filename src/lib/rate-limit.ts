/**
 * Minimal in-memory rate limiter.
 *
 * Per-process only — resets on deploy/restart and is not shared between
 * instances. That is good enough to stop casual abuse of the public
 * auth endpoints and as a fallback for the AI endpoints; the AI routes
 * prefer the database-backed counter in ./ai/rate-limit-server.ts when
 * it is available and fall back to this limiter when it is not.
 */

export interface RateLimitWindow {
  count: number;
  resetAt: number;
}

export interface RateLimitOptions {
  limit: number;
  windowMs: number;
  /** Injectable clock for tests. Defaults to Date.now(). */
  now?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /** Requests left in the current window after this one. */
  remaining: number;
  /** Seconds until the window resets. 0 when allowed. */
  retryAfterSeconds: number;
  /** Epoch milliseconds when the current window resets. */
  resetAt: number;
}

/**
 * Pure fixed-window decision: given the current window (if any) and the
 * time, decide whether this request is allowed and what the window
 * becomes. Kept pure so the logic is unit-testable without timers.
 */
export function evaluateRateLimitWindow(
  current: RateLimitWindow | undefined,
  now: number,
  limit: number,
  windowMs: number
): { result: RateLimitResult; next: RateLimitWindow } {
  if (!current || current.resetAt <= now) {
    const next = { count: 1, resetAt: now + windowMs };
    return {
      result: {
        allowed: limit >= 1,
        remaining: Math.max(0, limit - 1),
        retryAfterSeconds: limit >= 1 ? 0 : Math.ceil(windowMs / 1000),
        resetAt: next.resetAt,
      },
      next,
    };
  }

  if (current.count >= limit) {
    return {
      result: {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((current.resetAt - now) / 1000)
        ),
        resetAt: current.resetAt,
      },
      next: current,
    };
  }

  const next = { count: current.count + 1, resetAt: current.resetAt };
  return {
    result: {
      allowed: true,
      remaining: Math.max(0, limit - next.count),
      retryAfterSeconds: 0,
      resetAt: next.resetAt,
    },
    next,
  };
}

const buckets = new Map<string, RateLimitWindow>();

function pruneExpired(now: number): void {
  // Only sweep occasionally so a hot path never pays for a full scan.
  if (buckets.size < 10_000) return;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

/**
 * Generalized in-memory check. Keys should already be namespaced by
 * the caller (e.g. "ai:turn:<userId>") so different limits never share
 * a counter by accident.
 */
export function checkRateLimitWithOptions(
  key: string,
  options: RateLimitOptions
): RateLimitResult {
  const now = options.now ?? Date.now();
  pruneExpired(now);
  const { result, next } = evaluateRateLimitWindow(
    buckets.get(key),
    now,
    options.limit,
    options.windowMs
  );
  buckets.set(key, next);
  return result;
}

/** Test helper: forget every in-memory counter. */
export function resetRateLimitsForTests(): void {
  buckets.clear();
}

// ---------------------------------------------------------------------------
// Auth endpoints — original behaviour, unchanged: 5 requests per key per
// 10 minutes, boolean answer. Kept on its own key space so the
// generalized limiter can never interfere with it.
// ---------------------------------------------------------------------------

const AUTH_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const AUTH_LIMIT = 5;

export function checkRateLimit(key: string): boolean {
  return checkRateLimitWithOptions(`auth:${key}`, {
    limit: AUTH_LIMIT,
    windowMs: AUTH_WINDOW_MS,
  }).allowed;
}
