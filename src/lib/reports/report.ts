/**
 * Pure report helpers — no database, no AI, no imports from the mock
 * engine, so this file is safe on the client and unit-testable as-is.
 *
 * A report is evaluated once per session and then saved (see
 * ./server.ts). These helpers turn the per-answer evaluations
 * ("moments") into the session-level numbers the report shows, so the
 * same score is shown every time the report is opened instead of
 * drifting between visits.
 */

import type { AiMode } from "../ai/ai-mode";

/** Plain explanation of the score scale, for display next to a score. */
export const SCORE_SCALE_NOTE =
  "Scores are out of 100. Around 55 to 75 is typical, 80 or more is genuinely strong, and 90 or more is exceptional.";

/** The five dimensions every evaluation is scored on, in display order. */
export const REPORT_DIMENSIONS = [
  "Composure",
  "Clarity",
  "Specificity",
  "Reasoning",
  "Delivery",
] as const;

export type ReportDimensionLabel = (typeof REPORT_DIMENSIONS)[number];

export interface ReportDimension {
  label: string;
  value: number;
}

/** One scored answer inside a report. */
export interface ReportMoment {
  turnNumber: number;
  /** "mm:ss" offset into the session, when known. */
  timestamp?: string;
  prompt: string;
  response: string;
  score: number;
  observation: string;
  /** Weakest dimension for this answer — the drill focus. */
  dimension: string;
  dimensions: ReportDimension[];
}

/** A saved report, in the camelCase shape the app works with. */
export interface PersistedReport {
  id: string | null;
  sessionId: string;
  userId: string;
  overallScore: number;
  dimensions: ReportDimension[];
  summary: string;
  feedback: string;
  moments: ReportMoment[];
  aiMode: AiMode;
  /** "gpt-4o-mini" for live evaluation, "mock-heuristic" otherwise. */
  model: string;
  evaluatedAt: string;
  createdAt: string | null;
  updatedAt: string | null;
}

/** The rehearsal_reports row shape, as stored in Postgres. */
export interface ReportRow {
  id: string;
  session_id: string;
  user_id: string;
  overall_score: number;
  dimensions: unknown;
  summary: string;
  feedback: string;
  moments: unknown;
  ai_mode: string;
  model: string;
  evaluated_at: string;
  created_at: string;
  updated_at: string;
}

export interface ReportAggregate {
  overallScore: number;
  dimensions: ReportDimension[];
  summary: string;
  feedback: string;
  weakestMoment: ReportMoment | null;
}

/** Clamp any number-like value to a whole score in 0..100. */
export function clampScore(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Keep only well-formed {label, value} pairs, clamped to 0..100.
 * Accepts unknown input (e.g. a jsonb column or a request body).
 */
export function normalizeDimensions(value: unknown): ReportDimension[] {
  if (!Array.isArray(value)) return [];
  const out: ReportDimension[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const label = typeof entry.label === "string" ? entry.label.trim() : "";
    if (!label) continue;
    out.push({ label, value: clampScore(entry.value) });
  }
  return out;
}

/** Keep only well-formed moments. Accepts unknown input (jsonb). */
export function normalizeMoments(value: unknown): ReportMoment[] {
  if (!Array.isArray(value)) return [];
  const out: ReportMoment[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const turnNumber = Number(entry.turnNumber);
    if (!Number.isFinite(turnNumber)) continue;
    out.push({
      turnNumber: Math.round(turnNumber),
      ...(typeof entry.timestamp === "string" && entry.timestamp
        ? { timestamp: entry.timestamp }
        : {}),
      prompt: typeof entry.prompt === "string" ? entry.prompt : "",
      response: typeof entry.response === "string" ? entry.response : "",
      score: clampScore(entry.score),
      observation:
        typeof entry.observation === "string" ? entry.observation : "",
      dimension: typeof entry.dimension === "string" ? entry.dimension : "",
      dimensions: normalizeDimensions(entry.dimensions),
    });
  }
  return out;
}

/** One-line summary of how the session went, from the overall score. */
export function reportSummaryForScore(overallScore: number): string {
  const score = clampScore(overallScore);
  if (score >= 80) return "You stayed composed even when pressed.";
  if (score >= 65) return "You found your footing as the questions got harder.";
  if (score >= 50)
    return "You had moments of clarity, but the pressure showed.";
  return "This rep was about survival. The next one builds.";
}

const DIMENSION_ADVICE: Record<string, string> = {
  Composure:
    "Slow down before answering. A short pause reads as confidence, not hesitation.",
  Clarity:
    "Lead with your main point in one sentence, then add the detail underneath it.",
  Specificity:
    "Swap general claims for one concrete example: what happened, what you did, and how it ended.",
  Reasoning:
    "Show your working. Say why you chose that approach and what you ruled out.",
  Delivery:
    "Keep answers tighter. Shorter sentences land better than long, winding ones.",
};

/**
 * Plain next-step feedback naming the weakest dimension. Falls back to
 * a general line when there is nothing scored yet.
 */
export function reportFeedbackFor(
  dimensions: ReportDimension[],
  weakest: ReportMoment | null
): string {
  if (dimensions.length === 0 || !weakest) {
    return "Answer at least one question and your report will point to the one thing worth practising next.";
  }
  const weakestDimension = dimensions.reduce((a, b) =>
    b.value < a.value ? b : a
  );
  const advice =
    DIMENSION_ADVICE[weakestDimension.label] ??
    "Pick the weakest answer below and drill it once more.";
  return `Your weakest area was ${weakestDimension.label.toLowerCase()} (${weakestDimension.value}/100). ${advice}`;
}

/** The lowest-scoring moment, earliest first on a tie. Null when empty. */
export function weakestMoment(
  moments: ReportMoment[]
): ReportMoment | null {
  if (moments.length === 0) return null;
  return moments.reduce((a, b) => (b.score < a.score ? b : a));
}

/**
 * Average the moments into session-level numbers.
 *
 * - overallScore is the mean of the moment scores, clamped to 0..100.
 * - dimensions always come back as the five canonical labels in order,
 *   each the mean of that label across moments. A label no moment
 *   carries falls back to the overall score rather than a misleading 0.
 * - Empty input scores 0 with all-zero dimensions and plain
 *   "nothing scored yet" wording.
 */
export function aggregateReport(moments: ReportMoment[]): ReportAggregate {
  const clean = moments.map((m) => ({
    ...m,
    score: clampScore(m.score),
    dimensions: normalizeDimensions(m.dimensions),
  }));

  if (clean.length === 0) {
    const dimensions = REPORT_DIMENSIONS.map((label) => ({ label, value: 0 }));
    return {
      overallScore: 0,
      dimensions,
      summary: "No answers were scored yet.",
      feedback: reportFeedbackFor([], null),
      weakestMoment: null,
    };
  }

  const overallScore = clampScore(
    clean.reduce((sum, m) => sum + m.score, 0) / clean.length
  );

  const dimensions = REPORT_DIMENSIONS.map((label) => {
    const values = clean.flatMap((m) =>
      m.dimensions.filter((d) => d.label === label).map((d) => d.value)
    );
    return {
      label,
      value:
        values.length > 0
          ? clampScore(values.reduce((a, b) => a + b, 0) / values.length)
          : overallScore,
    };
  });

  const weakest = weakestMoment(clean);

  return {
    overallScore,
    dimensions,
    summary: reportSummaryForScore(overallScore),
    feedback: reportFeedbackFor(dimensions, weakest),
    weakestMoment: weakest,
  };
}

/** Shape guard for a PersistedReport (e.g. from an API response). */
export function isPersistedReport(value: unknown): value is PersistedReport {
  if (!isRecord(value)) return false;
  return (
    typeof value.sessionId === "string" &&
    value.sessionId.length > 0 &&
    typeof value.userId === "string" &&
    typeof value.overallScore === "number" &&
    Number.isFinite(value.overallScore) &&
    Array.isArray(value.dimensions) &&
    typeof value.summary === "string" &&
    typeof value.feedback === "string" &&
    Array.isArray(value.moments) &&
    (value.aiMode === "live" || value.aiMode === "mock") &&
    typeof value.model === "string" &&
    typeof value.evaluatedAt === "string"
  );
}

/**
 * Map a rehearsal_reports row (snake_case, jsonb columns) to a
 * PersistedReport. Returns null for anything that is not a usable row,
 * so callers can treat a malformed row the same as no report.
 */
export function persistedReportFromRow(row: unknown): PersistedReport | null {
  if (!isRecord(row)) return null;
  if (typeof row.session_id !== "string" || !row.session_id) return null;
  if (typeof row.user_id !== "string" || !row.user_id) return null;

  const moments = normalizeMoments(row.moments);
  const storedDimensions = normalizeDimensions(row.dimensions);
  // Prefer the stored aggregate; recompute only if the row has none.
  const dimensions =
    storedDimensions.length > 0
      ? storedDimensions
      : aggregateReport(moments).dimensions;

  const report: PersistedReport = {
    id: typeof row.id === "string" ? row.id : null,
    sessionId: row.session_id,
    userId: row.user_id,
    overallScore: clampScore(row.overall_score),
    dimensions,
    summary: typeof row.summary === "string" ? row.summary : "",
    feedback: typeof row.feedback === "string" ? row.feedback : "",
    moments,
    aiMode: row.ai_mode === "live" ? "live" : "mock",
    model: typeof row.model === "string" && row.model ? row.model : "mock-heuristic",
    evaluatedAt:
      typeof row.evaluated_at === "string" ? row.evaluated_at : "",
    createdAt: typeof row.created_at === "string" ? row.created_at : null,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : null,
  };

  return isPersistedReport(report) ? report : null;
}
