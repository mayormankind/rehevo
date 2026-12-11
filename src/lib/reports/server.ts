/**
 * Server-only report persistence. Never import this from a client
 * component: it calls the AI evaluation engine and writes to the
 * database. The pure shapes and aggregation live in ./report.ts.
 *
 * A report is evaluated once, saved to public.rehearsal_reports, and
 * then read back as-is, so opening a reflection twice shows the same
 * scores instead of re-running (and re-paying for) the evaluation.
 *
 * Everything here tolerates the P1 migration not having been run yet:
 * reads come back as "no report", and a save attempt throws a
 * ReportPersistenceError with code "missing_table" so the route can
 * answer with a plain 503 instead of a raw database error.
 */

import { evaluateTurn } from "../ai/openai-engine";
import { getScenario } from "../constants/scenarios";
import {
  aggregateReport,
  persistedReportFromRow,
  type PersistedReport,
  type ReportMoment,
} from "./report";

/**
 * Structural minimum of the Supabase client these helpers need. The
 * app has no generated database types, so the query builders are
 * intentionally untyped past this point.
 */
export interface ReportSupabaseClient {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  from: (table: string) => any;
}

export interface ReportSessionInput {
  id: string;
  scenario_id: string;
  status?: string | null;
  started_at?: string | null;
}

export interface ReportTurnInput {
  turn_number: number;
  role: string;
  content: string;
  created_at?: string | null;
}

export type ReportPersistenceErrorCode = "missing_table" | "persist_failed";

export class ReportPersistenceError extends Error {
  readonly code: ReportPersistenceErrorCode;

  constructor(code: ReportPersistenceErrorCode, message: string) {
    super(message);
    this.name = "ReportPersistenceError";
    this.code = code;
  }
}

interface SupabaseErrorLike {
  code?: unknown;
  message?: unknown;
}

/**
 * True when a Supabase/Postgres error means "that table is not there
 * yet" — the P1 migration has not been run. Covers the Postgres
 * undefined-table code and PostgREST's schema-cache miss.
 */
export function isMissingTableError(
  error: unknown,
  table: string
): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as SupabaseErrorLike;
  if (code === "42P01" || code === "PGRST205") return true;
  const text = typeof message === "string" ? message.toLowerCase() : "";
  return (
    text.includes(table.toLowerCase()) &&
    (text.includes("does not exist") ||
      text.includes("schema cache") ||
      text.includes("could not find"))
  );
}

function logCategory(action: string, category: string): void {
  // Category only: never user text, prompts, or secrets.
  console.warn(`[rehevo] report ${action} category=${category}`);
}

export interface PersistedReportLookup {
  report: PersistedReport | null;
  /** True when rehearsal_reports does not exist yet (migration pending). */
  tableMissing: boolean;
}

/**
 * Look up the saved report for one session, distinguishing "no report
 * yet" from "reports table not set up". Scoped to the owner; row level
 * security enforces the same rule in the database.
 */
export async function findPersistedReport(
  supabase: ReportSupabaseClient,
  sessionId: string,
  userId: string
): Promise<PersistedReportLookup> {
  const { data, error } = await supabase
    .from("rehearsal_reports")
    .select("*")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error, "rehearsal_reports")) {
      return { report: null, tableMissing: true };
    }
    logCategory("read", "database_error");
    return { report: null, tableMissing: false };
  }

  return { report: persistedReportFromRow(data), tableMissing: false };
}

/**
 * The saved report for a session, or null when there is none — which
 * includes the migration not having been run yet.
 */
export async function getPersistedReport(
  supabase: ReportSupabaseClient,
  sessionId: string,
  userId: string
): Promise<PersistedReport | null> {
  const { report } = await findPersistedReport(supabase, sessionId, userId);
  return report;
}

/**
 * Saved reports for many sessions at once (e.g. the sessions list),
 * keyed by session id. Sessions without a report are simply absent
 * from the map; a missing table yields an empty map.
 */
export async function getPersistedReports(
  supabase: ReportSupabaseClient,
  sessionIds: string[],
  userId: string
): Promise<Map<string, PersistedReport>> {
  const reports = new Map<string, PersistedReport>();
  if (sessionIds.length === 0) return reports;

  const { data, error } = await supabase
    .from("rehearsal_reports")
    .select("*")
    .in("session_id", sessionIds)
    .eq("user_id", userId);

  if (error) {
    if (!isMissingTableError(error, "rehearsal_reports")) {
      logCategory("read_many", "database_error");
    }
    return reports;
  }

  for (const row of Array.isArray(data) ? data : []) {
    const report = persistedReportFromRow(row);
    if (report) reports.set(report.sessionId, report);
  }
  return reports;
}

function timestampFor(
  session: ReportSessionInput,
  turn: ReportTurnInput,
  index: number
): string {
  const startedAt = session.started_at
    ? new Date(session.started_at).getTime()
    : NaN;
  const createdAt = turn.created_at
    ? new Date(turn.created_at).getTime()
    : NaN;
  const secs =
    Number.isFinite(startedAt) && Number.isFinite(createdAt)
      ? Math.max(0, Math.round((createdAt - startedAt) / 1000))
      : index * 45;
  return `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
}

/**
 * Evaluate every user turn once, aggregate, and save the report
 * (upsert on session_id, so regenerating replaces rather than
 * duplicates). Returns the saved report.
 *
 * aiMode is "mock" if any turn fell back to the heuristic estimate —
 * a partly-estimated report is never presented as fully live.
 *
 * Throws ReportPersistenceError with code "missing_table" when the P1
 * migration has not been run, or "persist_failed" for other save
 * errors. The caller is responsible for auth, ownership, the
 * already-saved check, and rate limiting before calling this.
 */
export async function generateAndPersistReport(
  supabase: ReportSupabaseClient,
  session: ReportSessionInput,
  turns: ReportTurnInput[],
  userId: string
): Promise<PersistedReport> {
  const ordered = [...turns].sort((a, b) => a.turn_number - b.turn_number);
  const userTurns = ordered.filter((t) => t.role === "user");
  const scenario = getScenario(session.scenario_id);

  const evaluated = await Promise.all(
    userTurns.map(async (turn, index) => {
      const promptTurn = [...ordered]
        .reverse()
        .find((t) => t.role === "ai" && t.turn_number < turn.turn_number);
      const prompt = promptTurn?.content ?? scenario?.question ?? "";
      const evaluation = await evaluateTurn(
        session.scenario_id,
        prompt,
        turn.content
      );
      const moment: ReportMoment = {
        turnNumber: turn.turn_number,
        timestamp: timestampFor(session, turn, index),
        prompt,
        response: turn.content,
        score: evaluation.score,
        observation: evaluation.observation,
        dimension: evaluation.dimension,
        dimensions: evaluation.dimensions,
      };
      return { moment, aiMode: evaluation.aiMode };
    })
  );

  const moments = evaluated.map((e) => e.moment);
  const aggregate = aggregateReport(moments);
  const aiMode = evaluated.some((e) => e.aiMode === "mock") ? "mock" : "live";
  const evaluatedAt = new Date().toISOString();

  const row = {
    session_id: session.id,
    user_id: userId,
    overall_score: aggregate.overallScore,
    dimensions: aggregate.dimensions,
    summary: aggregate.summary,
    feedback: aggregate.feedback,
    moments,
    ai_mode: aiMode,
    model: aiMode === "live" ? "gpt-4o-mini" : "mock-heuristic",
    evaluated_at: evaluatedAt,
  };

  const { data, error } = await supabase
    .from("rehearsal_reports")
    .upsert(row, { onConflict: "session_id" })
    .select("*")
    .single();

  if (error) {
    if (isMissingTableError(error, "rehearsal_reports")) {
      throw new ReportPersistenceError(
        "missing_table",
        "Reports are not set up in the database yet. Run the P1 migration, then try again."
      );
    }
    logCategory("save", "database_error");
    throw new ReportPersistenceError(
      "persist_failed",
      "Your report could not be saved right now. Please try again."
    );
  }

  const saved = persistedReportFromRow(data);
  if (saved) return saved;

  // The upsert succeeded but the returned row was not usable; hand back
  // exactly what was evaluated rather than failing the request.
  return {
    id: null,
    sessionId: session.id,
    userId,
    overallScore: aggregate.overallScore,
    dimensions: aggregate.dimensions,
    summary: aggregate.summary,
    feedback: aggregate.feedback,
    moments,
    aiMode,
    model: row.model,
    evaluatedAt,
    createdAt: null,
    updatedAt: null,
  };
}
