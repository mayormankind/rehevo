import { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getScenario } from "@/lib/constants/scenarios";
import { getPersistedReports } from "@/lib/reports/server";
import type { PersistedReport } from "@/lib/reports/report";
import { SessionsClient, SessionRow } from "@/components/product/sessions-client";

export const metadata: Metadata = {
  title: "Sessions — REHEVO",
};

type StatusGroup = "completed" | "in-progress" | "paused";

function statusGroup(status: string): StatusGroup {
  if (status === "completed") return "completed";
  if (status === "paused") return "paused";
  return "in-progress";
}

/**
 * Honest duration label. Started/completed timestamps can include time
 * the room sat idle, so a very long span is never shown as practice time.
 */
function durationLabel(
  startedAt: string | null,
  endAt: string | null
): string | null {
  if (!startedAt || !endAt) return null;
  const mins = Math.round(
    (new Date(endAt).getTime() - new Date(startedAt).getTime()) / 60000
  );
  if (mins <= 0) return null;
  if (mins > 120) return "Long session (includes idle time)";
  return `${mins} min`;
}

export default async function SessionsPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) {
    redirect("/login");
  }
  const userId = data.claims.sub;

  const { data: sessions } = await supabase
    .from("rehearsal_sessions")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  const sessionList = sessions ?? [];
  const sessionIds = sessionList.map((s) => s.id);

  const { data: turns } = sessionIds.length
    ? await supabase
        .from("rehearsal_turns")
        .select("session_id, role, created_at")
        .in("session_id", sessionIds)
        .order("turn_number", { ascending: true })
    : { data: [] };

  type TurnRow = { session_id: string; role: string; created_at: string };
  const turnRows = (turns ?? []) as TurnRow[];
  const turnsBySession = new Map<string, TurnRow[]>();
  for (const t of turnRows) {
    const list = turnsBySession.get(t.session_id) ?? [];
    list.push(t);
    turnsBySession.set(t.session_id, list);
  }

  // Scores come only from saved reports. If the reports table is not
  // there yet, every session simply has no saved report.
  let reports = new Map<string, PersistedReport>();
  try {
    reports = await getPersistedReports(supabase, sessionIds, userId);
  } catch {
    reports = new Map();
  }

  const rows: SessionRow[] = sessionList.map((s) => {
    const sessionTurns = turnsBySession.get(s.id) ?? [];
    const userTurnCount = sessionTurns.filter((t) => t.role === "user").length;
    const scenario = getScenario(s.scenario_id);
    const group = statusGroup(s.status);
    const report = reports.get(s.id) ?? null;

    const score = report ? Math.round(report.overallScore) : null;
    const scoreNote = report
      ? null
      : group === "completed"
        ? userTurnCount === 0
          ? "No answers recorded"
          : "No saved report yet"
        : "Not finished yet";

    const endAt =
      s.completed_at ??
      (sessionTurns.length ? sessionTurns.at(-1)!.created_at : null);

    return {
      id: s.id,
      scenarioId: s.scenario_id,
      scenarioTitle: scenario?.title ?? s.scenario_id,
      scenarioLabel: scenario?.label ?? s.scenario_id,
      scenarioImage: scenario?.image ?? "/images/hero/enter-the-room.png",
      description: s.context || scenario?.longDescription || "",
      status: s.status,
      statusGroup: group,
      date: new Date(s.created_at).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      durationLabel: durationLabel(s.started_at, endAt),
      score,
      scoreNote,
      hasReport: Boolean(report),
      aiMode: report ? (report.aiMode === "mock" ? "mock" : "live") : null,
      dimensions: report ? report.dimensions : [],
      momentCount: report ? report.moments.length : 0,
    };
  });

  const completedCount = rows.filter((r) => r.statusGroup === "completed").length;
  const scoredRows = rows.filter((r) => r.score !== null);
  const avgScore = scoredRows.length
    ? Math.round(
        scoredRows.reduce((sum, r) => sum + (r.score ?? 0), 0) /
          scoredRows.length
      )
    : null;
  const totalMoments = rows.reduce((sum, r) => sum + r.momentCount, 0);

  return (
    <SessionsClient
      rows={rows}
      stats={{
        total: rows.length,
        completed: completedCount,
        moments: totalMoments,
        avgScore,
      }}
    />
  );
}
