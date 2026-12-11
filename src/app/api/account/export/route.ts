import { createClient } from "@/lib/supabase/server";
import { buildAccountExport } from "@/lib/account/account-data";

/**
 * Download the signed-in user's own data as JSON.
 * Auth and row level security scope every query to this user.
 */
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [{ data: profile }, { data: sessions, error: sessionsError }] =
    await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("rehearsal_sessions")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true }),
    ]);

  if (sessionsError) {
    return Response.json(
      { error: "Your data could not be exported right now. Please try again." },
      { status: 500 }
    );
  }

  const sessionIds = (sessions ?? []).map((s) => s.id);
  const { data: turns, error: turnsError } = sessionIds.length
    ? await supabase
        .from("rehearsal_turns")
        .select("*")
        .in("session_id", sessionIds)
        .order("turn_number", { ascending: true })
    : { data: [], error: null };

  if (turnsError) {
    return Response.json(
      { error: "Your data could not be exported right now. Please try again." },
      { status: 500 }
    );
  }

  // Saved reports and drill attempts (P1 tables). Tolerate the tables not
  // existing yet, before the migration is applied, by omitting them.
  const [{ data: reports, error: reportsError }, { data: drillAttempts, error: drillError }] =
    await Promise.all([
      supabase
        .from("rehearsal_reports")
        .select("*")
        .eq("user_id", user.id)
        .order("evaluated_at", { ascending: true }),
      supabase
        .from("drill_attempts")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true }),
    ]);

  const payload = buildAccountExport({
    exportedAt: new Date().toISOString(),
    user: { id: user.id, email: user.email ?? null },
    profile: profile ?? null,
    sessions: sessions ?? [],
    turns: turns ?? [],
    ...(reportsError ? {} : { reports: reports ?? [] }),
    ...(drillError ? {} : { drillAttempts: drillAttempts ?? [] }),
  });

  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="rehevo-my-data.json"',
      "Cache-Control": "no-store",
    },
  });
}
