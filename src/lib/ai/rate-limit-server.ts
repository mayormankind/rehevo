/**
 * Per-user rate limits for the AI-backed routes. Server-only — never
 * import this from a client component.
 *
 * Best effort, in this order:
 * 1. Database counter (public.ai_rate_limits, service role only) so the
 *    limit holds across instances. The increment is a read followed by
 *    an upsert, so two requests landing at the exact same moment can
 *    both pass on the same count — acceptable for abuse control, and
 *    the reason this is "best effort" rather than a hard quota.
 * 2. In-memory fixed window (../rate-limit.ts) when the service role
 *    key or the table is not available yet, e.g. before the P1
 *    migration has been run.
 *
 * Limits are set so a normal 5-question rehearsal never trips them:
 * one turn request per question, one evaluation per drill attempt,
 * one realtime session per voice rehearsal, one report per session.
 *
 * Logs carry the bucket and a failure category only — never user ids,
 * prompts, responses, or secrets.
 */

import {
  checkRateLimitWithOptions,
  type RateLimitResult,
} from "../rate-limit";

const HOUR_MS = 60 * 60 * 1000;

export const AI_RATE_LIMITS = {
  turn: { limit: 60, windowMs: HOUR_MS },
  evaluate: { limit: 30, windowMs: HOUR_MS },
  realtime: { limit: 10, windowMs: HOUR_MS },
  report: { limit: 10, windowMs: HOUR_MS },
  "drill-attempt": { limit: 30, windowMs: HOUR_MS },
} as const;

export type AiRateLimitBucket = keyof typeof AI_RATE_LIMITS;

export type AiRateLimitResult = RateLimitResult & {
  bucket: AiRateLimitBucket;
  /** Which counter decided: the shared database one, or local memory. */
  source: "database" | "memory";
};

const BUCKET_NOUN: Record<AiRateLimitBucket, string> = {
  turn: "question",
  evaluate: "scoring",
  realtime: "live voice session",
  report: "report",
  "drill-attempt": "drill attempt",
};

/** Start of the fixed window containing `now`, in epoch milliseconds. */
export function aiRateLimitWindowStart(now: number, windowMs: number): number {
  return Math.floor(now / windowMs) * windowMs;
}

function logFallback(bucket: AiRateLimitBucket, category: string): void {
  console.warn(
    `[rehevo] rate limit fallback bucket=${bucket} category=${category}`
  );
}

function memoryResult(
  userId: string,
  bucket: AiRateLimitBucket,
  now: number
): AiRateLimitResult {
  const { limit, windowMs } = AI_RATE_LIMITS[bucket];
  const result = checkRateLimitWithOptions(`ai:${bucket}:${userId}`, {
    limit,
    windowMs,
    now,
  });
  return { ...result, bucket, source: "memory" };
}

/**
 * Count one request for this user in this bucket and say whether it is
 * allowed. Call after auth (and ownership checks) and before doing the
 * expensive AI work.
 */
export async function checkAiRateLimit(
  userId: string,
  bucket: AiRateLimitBucket,
  now: number = Date.now()
): Promise<AiRateLimitResult> {
  const { limit, windowMs } = AI_RATE_LIMITS[bucket];

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    logFallback(bucket, "missing_service_role");
    return memoryResult(userId, bucket, now);
  }

  try {
    // Dynamic import so a missing/invalid server env degrades to the
    // memory limiter instead of failing the request outright.
    const { createAdminClient } = await import("../supabase/admin");
    const admin = createAdminClient();

    const windowStart = aiRateLimitWindowStart(now, windowMs);
    const windowStartIso = new Date(windowStart).toISOString();
    const resetAt = windowStart + windowMs;

    const { data: row, error: readError } = await admin
      .from("ai_rate_limits")
      .select("count")
      .eq("user_id", userId)
      .eq("bucket", bucket)
      .eq("window_start", windowStartIso)
      .maybeSingle();

    if (readError) {
      logFallback(bucket, "database_read_failed");
      return memoryResult(userId, bucket, now);
    }

    const count = typeof row?.count === "number" ? row.count : 0;

    if (count >= limit) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)),
        resetAt,
        bucket,
        source: "database",
      };
    }

    const { error: writeError } = await admin.from("ai_rate_limits").upsert(
      {
        user_id: userId,
        bucket,
        window_start: windowStartIso,
        count: count + 1,
      },
      { onConflict: "user_id,bucket,window_start" }
    );

    if (writeError) {
      logFallback(bucket, "database_write_failed");
      return memoryResult(userId, bucket, now);
    }

    return {
      allowed: true,
      remaining: Math.max(0, limit - (count + 1)),
      retryAfterSeconds: 0,
      resetAt,
      bucket,
      source: "database",
    };
  } catch {
    logFallback(bucket, "database_unavailable");
    return memoryResult(userId, bucket, now);
  }
}

/** Plain-language 429 for a denied check, with a Retry-After header. */
export function rateLimitResponse(result: AiRateLimitResult): Response {
  const minutes = Math.max(1, Math.ceil(result.retryAfterSeconds / 60));
  const noun = BUCKET_NOUN[result.bucket];
  return Response.json(
    {
      error: `You have made too many ${noun} requests in the last hour. Please wait about ${minutes} minute${minutes === 1 ? "" : "s"} and try again.`,
      retryAfterSeconds: result.retryAfterSeconds,
    },
    {
      status: 429,
      headers: { "Retry-After": String(result.retryAfterSeconds) },
    }
  );
}
