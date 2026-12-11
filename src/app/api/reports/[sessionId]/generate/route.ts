import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { aiModeFields } from "@/lib/ai/ai-mode";
import {
  checkAiRateLimit,
  rateLimitResponse,
} from "@/lib/ai/rate-limit-server";
import {
  findPersistedReport,
  generateAndPersistReport,
  ReportPersistenceError,
} from "@/lib/reports/server";

/**
 * Generate (once) and save the report for a finished rehearsal.
 *
 * Explicit and user-triggered: nothing is evaluated until this is
 * called. If a report is already saved it is returned as-is with
 * alreadySaved: true and no AI re-run, so scores never drift between
 * visits. Mock evaluation is disclosed via aiMode/fallbackReason.
 */
function revalidateReportPages(sessionId: string) {
  revalidatePath(`/rehearsal/${sessionId}/review`);
  revalidatePath(`/reports/${sessionId}`);
  revalidatePath("/reports");
  revalidatePath("/sessions");
  revalidatePath("/moments");
  revalidatePath("/dashboard");
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ sessionId: string }> }
) {
  const { sessionId } = await params;

  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    return Response.json(
      { error: "Please sign in and try again." },
      { status: 401 }
    );
  }
  const userId = data.claims.sub;

  const { data: session } = await supabase
    .from("rehearsal_sessions")
    .select("id, scenario_id, status, started_at, completed_at")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .single();

  if (!session) {
    return Response.json(
      { error: "That rehearsal could not be found." },
      { status: 403 }
    );
  }

  // Already saved? Return it untouched — no re-evaluation, no charge
  // against the rate limit. Also catches the migration not having been
  // run before any AI work is spent.
  const existing = await findPersistedReport(supabase, session.id, userId);
  if (existing.tableMissing) {
    return Response.json(
      {
        error:
          "Reports are not set up in the database yet. Run the P1 migration, then try again.",
      },
      { status: 503 }
    );
  }
  if (existing.report) {
    revalidateReportPages(session.id);
    return Response.json({
      report: existing.report,
      alreadySaved: true,
      ...aiModeFields(existing.report.aiMode),
    });
  }

  const { data: turns } = await supabase
    .from("rehearsal_turns")
    .select("turn_number, role, content, created_at")
    .eq("session_id", session.id)
    .order("turn_number", { ascending: true });

  const allTurns = turns ?? [];
  const userTurnCount = allTurns.filter((t) => t.role === "user").length;

  if (userTurnCount === 0) {
    return Response.json(
      {
        error:
          "Answer at least one question before generating a report.",
      },
      { status: 409 }
    );
  }

  const finished =
    session.status === "completed" || Boolean(session.completed_at);
  if (!finished && userTurnCount < 5) {
    return Response.json(
      {
        error:
          "Finish the rehearsal first, then generate your report. Your answers so far are saved.",
      },
      { status: 409 }
    );
  }

  // Per-user limit (10/hour): one report per session, so this only
  // bites on scripted repeat generation across many sessions.
  const rateLimit = await checkAiRateLimit(userId, "report");
  if (!rateLimit.allowed) return rateLimitResponse(rateLimit);

  try {
    const report = await generateAndPersistReport(
      supabase,
      session,
      allTurns,
      userId
    );
    revalidateReportPages(session.id);
    return Response.json({
      report,
      alreadySaved: false,
      ...aiModeFields(report.aiMode),
    });
  } catch (error) {
    if (
      error instanceof ReportPersistenceError &&
      error.code === "missing_table"
    ) {
      return Response.json({ error: error.message }, { status: 503 });
    }
    return Response.json(
      {
        error:
          "Your report could not be generated right now. Your answers are saved, so you can try again.",
      },
      { status: 500 }
    );
  }
}
