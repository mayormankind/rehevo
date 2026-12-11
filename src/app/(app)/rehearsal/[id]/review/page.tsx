import { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getScenario } from "@/lib/constants/scenarios";
import { getPersistedReport } from "@/lib/reports/server";
import type { PersistedReport } from "@/lib/reports/report";
import {
  ReflectionClient,
  ReflectionMoment,
} from "@/components/product/reflection-client";

export const metadata: Metadata = {
  title: "Reflection — REHEVO",
};

export default async function ReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) {
    redirect("/login");
  }
  const userId = data.claims.sub;

  const { data: session } = await supabase
    .from("rehearsal_sessions")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .single();

  if (!session) {
    redirect("/dashboard");
  }

  const { data: turns } = await supabase
    .from("rehearsal_turns")
    .select("*")
    .eq("session_id", id)
    .order("turn_number", { ascending: true });

  const scenario = getScenario(session.scenario_id);
  const allTurns = turns ?? [];
  const userTurns = allTurns.filter((t) => t.role === "user");

  const startedAt = session.started_at
    ? new Date(session.started_at).getTime()
    : null;

  const timestampFor = (turnNumber: number) => {
    const turn = allTurns.find((t) => t.turn_number === turnNumber);
    if (!turn || !startedAt) return "";
    const secs = Math.max(
      0,
      Math.round((new Date(turn.created_at).getTime() - startedAt) / 1000)
    );
    // Timestamps can include idle time; past two hours a clock reading
    // would mislead, so show nothing rather than a false practice time.
    if (secs > 120 * 60) return "";
    return `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  };

  // Scores come only from the saved report. Opening this page never
  // evaluates anything; generation is an explicit button click.
  let report: PersistedReport | null = null;
  try {
    report = await getPersistedReport(supabase, id, userId);
  } catch {
    report = null;
  }

  const moments: ReflectionMoment[] = report
    ? [...report.moments]
        .sort((a, b) => a.turnNumber - b.turnNumber)
        .map((m) => ({
          turnNumber: m.turnNumber,
          timestamp: timestampFor(m.turnNumber),
          prompt: m.prompt,
          response: m.response,
          score: Math.round(m.score),
          observation: m.observation,
          dimension: m.dimension,
        }))
    : userTurns.map((turn) => {
        const promptTurn = [...allTurns]
          .reverse()
          .find((t) => t.role === "ai" && t.turn_number < turn.turn_number);
        return {
          turnNumber: turn.turn_number,
          timestamp: timestampFor(turn.turn_number),
          prompt: promptTurn?.content ?? scenario?.question ?? "",
          response: turn.content,
          score: null,
          observation: null,
          dimension: null,
        };
      });

  const important =
    report && moments.length > 0
      ? moments.reduce((a, b) => ((b.score ?? 0) < (a.score ?? 0) ? b : a))
      : null;

  // Session span, honestly labelled: timestamps may include idle time.
  let duration: string | null = null;
  const endAt = session.completed_at
    ? new Date(session.completed_at).getTime()
    : allTurns.length > 0
      ? new Date(allTurns.at(-1)!.created_at).getTime()
      : null;
  if (startedAt && endAt) {
    const mins = Math.round((endAt - startedAt) / 60000);
    if (mins > 120) duration = "Long session (includes idle time)";
    else if (mins > 0) duration = `${mins} min`;
  }

  const completed = session.status === "completed";
  const summary = report
    ? report.summary
    : userTurns.length === 0
      ? "No answers recorded."
      : completed
        ? "No saved report yet."
        : "Not finished yet.";

  return (
    <ReflectionClient
      sessionId={id}
      scenarioTitle={scenario?.title ?? session.scenario_id}
      duration={duration}
      status={session.status}
      summary={summary}
      feedback={report?.feedback ?? null}
      overallScore={report ? Math.round(report.overallScore) : null}
      dimensions={report ? report.dimensions : []}
      moments={moments}
      importantMoment={important}
      hasReport={Boolean(report)}
      canGenerate={completed && userTurns.length > 0 && !report}
      evaluatedAt={report?.evaluatedAt ?? null}
      aiMode={report?.aiMode === "mock" ? "mock" : report ? "live" : undefined}
    />
  );
}
