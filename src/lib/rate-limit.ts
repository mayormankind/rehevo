/**
 * Minimal in-memory rate limiter for public auth endpoints.
 * Per-process only — resets on deploy/restart. Good enough to stop casual
 * email-spam abuse; replace with a shared store (e.g. Upstash) if you ever
 * run multiple instances.
 */

const buckets = new Map<string, { count: number; resetAt: number }>();

const WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const LIMIT = 5;

export function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  if (bucket.count >= LIMIT) return false;
  bucket.count += 1;
  return true;
}
