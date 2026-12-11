import { beforeEach, describe, expect, test } from "bun:test";
import {
  checkRateLimit,
  checkRateLimitWithOptions,
  evaluateRateLimitWindow,
  resetRateLimitsForTests,
} from "./rate-limit";
import {
  AI_RATE_LIMITS,
  aiRateLimitWindowStart,
} from "./ai/rate-limit-server";

const HOUR = 60 * 60 * 1000;

beforeEach(() => {
  resetRateLimitsForTests();
});

describe("evaluateRateLimitWindow (pure)", () => {
  test("first request opens a window and is allowed", () => {
    const { result, next } = evaluateRateLimitWindow(undefined, 1_000, 5, HOUR);
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(4);
    expect(result.retryAfterSeconds).toBe(0);
    expect(next).toEqual({ count: 1, resetAt: 1_000 + HOUR });
  });

  test("requests at the limit are denied with a retry delay", () => {
    const { result, next } = evaluateRateLimitWindow(
      { count: 5, resetAt: 1_000 + HOUR },
      1_000 + 30 * 60 * 1000,
      5,
      HOUR
    );
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.retryAfterSeconds).toBe(30 * 60);
    // A denied request does not extend or increment the window.
    expect(next.count).toBe(5);
  });

  test("an expired window starts fresh", () => {
    const { result, next } = evaluateRateLimitWindow(
      { count: 99, resetAt: 1_000 },
      1_000,
      5,
      HOUR
    );
    expect(result.allowed).toBe(true);
    expect(next.count).toBe(1);
  });
});

describe("checkRateLimitWithOptions", () => {
  test("a normal 5-question session passes every AI bucket", () => {
    for (const bucket of Object.keys(AI_RATE_LIMITS) as Array<
      keyof typeof AI_RATE_LIMITS
    >) {
      const { limit, windowMs } = AI_RATE_LIMITS[bucket];
      for (let i = 0; i < 5; i++) {
        const result = checkRateLimitWithOptions(`test:${bucket}:user-1`, {
          limit,
          windowMs,
          now: 1_000 + i,
        });
        expect(result.allowed).toBe(true);
      }
    }
  });

  test("the request past the limit is denied, other keys unaffected", () => {
    const options = { limit: 3, windowMs: HOUR, now: 1_000 };
    expect(checkRateLimitWithOptions("a", options).allowed).toBe(true);
    expect(checkRateLimitWithOptions("a", options).allowed).toBe(true);
    expect(checkRateLimitWithOptions("a", options).allowed).toBe(true);
    const denied = checkRateLimitWithOptions("a", options);
    expect(denied.allowed).toBe(false);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
    expect(checkRateLimitWithOptions("b", options).allowed).toBe(true);
  });
});

describe("checkRateLimit (auth behaviour, unchanged)", () => {
  test("allows 5 then denies, per key", () => {
    for (let i = 0; i < 5; i++) {
      expect(checkRateLimit("signup:a@example.com")).toBe(true);
    }
    expect(checkRateLimit("signup:a@example.com")).toBe(false);
    expect(checkRateLimit("signup:b@example.com")).toBe(true);
  });
});

describe("AI rate limit configuration", () => {
  test("matches the agreed per-hour limits", () => {
    expect(AI_RATE_LIMITS.turn.limit).toBe(60);
    expect(AI_RATE_LIMITS.evaluate.limit).toBe(30);
    expect(AI_RATE_LIMITS.realtime.limit).toBe(10);
    expect(AI_RATE_LIMITS.report.limit).toBe(10);
    expect(AI_RATE_LIMITS["drill-attempt"].limit).toBe(30);
    for (const { windowMs } of Object.values(AI_RATE_LIMITS)) {
      expect(windowMs).toBe(HOUR);
    }
  });

  test("window start aligns to the fixed window", () => {
    expect(aiRateLimitWindowStart(HOUR + 123, HOUR)).toBe(HOUR);
    expect(aiRateLimitWindowStart(0, HOUR)).toBe(0);
  });
});
