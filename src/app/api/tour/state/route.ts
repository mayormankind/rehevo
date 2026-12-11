import { createClient } from "@/lib/supabase/server";

/**
 * Onboarding tour state for the signed-in user.
 *
 * GET  -> { dismissed, unavailable, progress, latestCompletedSessionId,
 *           latestReportSessionId }
 * POST -> { action: "dismiss" | "complete" | "reset" }
 *
 * Everything fails closed and plain. If the profiles column or the
 * rehearsal_reports table has not been migrated yet, GET reports
 * dismissed: true with unavailable: true so the tour never auto-opens
 * against a database that cannot remember the dismissal, and POST
 * returns { ok: false, unavailable: true } instead of throwing.
 * A manually reopened tour still works in that state, it just cannot
 * persist dismissal until the migration lands.
 */

type TourAction = "dismiss" | "complete" | "reset";

const EMPTY_PROGRESS = {
  hasSessions: false,
  hasCompleted: false,
  hasReport: false,
};

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

export async function GET() {
  const { supabase, user } = await requireUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [profileResult, sessionsResult, reportsResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("onboarding_tour_dismissed_at")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("rehearsal_sessions")
      .select("id, status, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("rehearsal_reports")
      .select("session_id, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  // Missing column (pre-migration) or any profile read failure:
  // fail closed so the tour does not auto-open.
  const unavailable = Boolean(profileResult.error);
  const dismissedAt = unavailable
    ? null
    : (profileResult.data?.onboarding_tour_dismissed_at ?? null);

  const sessions = sessionsResult.error ? [] : (sessionsResult.data ?? []);
  const latestCompleted = sessions.find((s) => s.status === "completed");

  // Missing reports table reads as "no saved report yet".
  const latestReport = reportsResult.error
    ? null
    : (reportsResult.data?.[0] ?? null);

  return Response.json(
    {
      dismissed: unavailable ? true : dismissedAt !== null,
      unavailable,
      progress: {
        ...EMPTY_PROGRESS,
        hasSessions: sessions.length > 0,
        hasCompleted: Boolean(latestCompleted),
        hasReport: Boolean(latestReport),
      },
      latestCompletedSessionId: latestCompleted?.id ?? null,
      latestReportSessionId: latestReport?.session_id ?? null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const { supabase, user } = await requireUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let action: TourAction | null = null;
  try {
    const body = (await request.json()) as { action?: unknown };
    if (
      body.action === "dismiss" ||
      body.action === "complete" ||
      body.action === "reset"
    ) {
      action = body.action;
    }
  } catch {
    action = null;
  }
  if (!action) {
    return Response.json(
      { ok: false, error: "Unknown tour action." },
      { status: 400 }
    );
  }

  const dismissedAt = action === "reset" ? null : new Date().toISOString();

  const { data: updated, error } = await supabase
    .from("profiles")
    .update({ onboarding_tour_dismissed_at: dismissedAt })
    .eq("id", user.id)
    .select("id");

  if (error) {
    // Most likely the column is not migrated yet. Plain ok: false,
    // no throw, so dismissing the tour never breaks the page.
    return Response.json({ ok: false, unavailable: true });
  }

  if (!updated || updated.length === 0) {
    // No profile row yet. Create one carrying just the tour state.
    const { error: insertError } = await supabase.from("profiles").insert({
      id: user.id,
      onboarding_tour_dismissed_at: dismissedAt,
    });
    if (insertError) {
      return Response.json({ ok: false, unavailable: true });
    }
  }

  return Response.json({ ok: true, dismissed: action !== "reset" });
}
