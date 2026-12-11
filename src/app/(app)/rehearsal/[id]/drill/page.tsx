import { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import DrillClient from "@/components/rehevo/drill-client";
import { GenerateReportButton } from "@/components/product/generate-report-button";
import { getNextAIResponse } from "@/lib/ai/mock-engine";
import { getDrillPromptWithMode } from "@/lib/ai/openai-engine";
import { aiModeFields } from "@/lib/ai/ai-mode";
import { getPersistedReport } from "@/lib/reports/server";
import {
  weakestMoment,
  type PersistedReport,
} from "@/lib/reports/report";

export const metadata: Metadata = {
  title: "Drill — REHEVO",
};

function DrillEmptyState({
  sessionId,
  heading,
  body,
  canGenerate,
}: {
  sessionId: string;
  heading: string;
  body: string;
  canGenerate: boolean;
}) {
  return (
    <main className="min-h-screen bg-ink-950 text-surface-light antialiased">
      <div className="mx-auto w-full max-w-[760px] px-6 py-12 md:px-12 md:py-16">
        <div className="flex items-center gap-3 mb-5">
          <span className="h-px w-6 bg-rehevo-amber" />
          <p className="text-[10px] font-medium tracking-[0.22em] uppercase text-rehevo-amber">
            Drill
          </p>
        </div>
        <h1 className="font-serif text-4xl leading-[1.08] tracking-tight">
          {heading}
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-surface-light/80 max-w-[540px] mb-8">
          {body}
        </p>
        {canGenerate ? (
          <GenerateReportButton sessionId={sessionId} />
        ) : (
          <div className="flex flex-wrap gap-3">
            <Link
              href={`/rehearsal/${sessionId}/review`}
              className="inline-flex items-center gap-2 rounded-full bg-rehevo-amber px-6 py-3 text-sm font-medium text-ink-950 hover:bg-rehevo-amber/90 transition-colors"
            >
              Back to reflection <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/scenarios"
              className="inline-flex items-center gap-2 rounded-full border border-surface-light/30 px-6 py-3 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber transition-colors"
            >
              Choose a scenario
            </Link>
          </div>
        )}
        <Link
          href={`/rehearsal/${sessionId}/review`}
          className="mt-10 inline-flex items-center gap-1.5 text-xs text-surface-light/80 hover:text-surface-light transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Reflection
        </Link>
      </div>
    </main>
  );
}

export default async function DrillPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ moment?: string }>;
}) {
  const { id } = await params;
  const { moment } = await searchParams;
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

  const allTurns = turns ?? [];
  const userTurns = allTurns.filter((t) => t.role === "user");
  const completed = session.status === "completed";

  if (userTurns.length === 0) {
    return (
      <DrillEmptyState
        sessionId={id}
        heading="No answers recorded."
        body="This session has no answers to drill. Start a rehearsal, answer the questions, and the moments worth retrying will be ready here."
        canGenerate={false}
      />
    );
  }

  // The drill target and its original score come from the saved report
  // only. Opening this page never re-evaluates the transcript, so the
  // before score is the same one the reflection showed.
  let report: PersistedReport | null = null;
  try {
    report = await getPersistedReport(supabase, id, userId);
  } catch {
    report = null;
  }

  if (!report || report.moments.length === 0) {
    return (
      <DrillEmptyState
        sessionId={id}
        heading={
          completed ? "Generate a report first." : "Not finished yet."
        }
        body={
          completed
            ? "A drill retries one scored moment, so it needs your saved report first. Generate it once and the drill will use those same scores."
            : "Finish the rehearsal first. Once your report is saved, you can drill the moment that needs the most work."
        }
        canGenerate={completed}
      />
    );
  }

  const requested = Number(moment);
  const target =
    (Number.isInteger(requested)
      ? report.moments.find((m) => m.turnNumber === requested)
      : undefined) ?? weakestMoment(report.moments)!;

  // Retry prompt: one AI call, made because you explicitly opened the
  // drill. It re-asks the same moment, narrowed toward the dimension
  // that slipped. The sample prompt is the fallback and is labelled.
  const questionIndex = allTurns.filter(
    (t) => t.role === "ai" && t.turn_number < target.turnNumber
  ).length;
  const drillResult = await getDrillPromptWithMode(
    session.scenario_id,
    target.prompt,
    target.response,
    target.dimension
  );
  const retryPrompt =
    drillResult?.prompt ??
    getNextAIResponse(session.scenario_id, Math.min(questionIndex + 1, 4));
  const retryAiMode = drillResult?.aiMode ?? "mock";
  const retryFallbackReason =
    drillResult?.fallbackReason ?? aiModeFields("mock").fallbackReason;

  const originalDimensionValue =
    target.dimensions.find((d) => d.label === target.dimension)?.value ??
    target.score;

  const targetTurn = allTurns.find((t) => t.turn_number === target.turnNumber);
  const startedAt = session.started_at
    ? new Date(session.started_at).getTime()
    : null;
  let timestamp = target.timestamp ?? "";
  if (startedAt && targetTurn) {
    const secs = Math.max(
      0,
      Math.round((new Date(targetTurn.created_at).getTime() - startedAt) / 1000)
    );
    // Timestamps may include idle time; do not present a long span as a
    // position in a 10-15 minute rehearsal.
    timestamp =
      secs > 120 * 60
        ? ""
        : `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  }

  const otherMoments = report.moments
    .filter((m) => m.turnNumber !== target.turnNumber)
    .map((m) => ({ turnNumber: m.turnNumber, score: Math.round(m.score) }))
    .sort((a, b) => a.score - b.score);

  return (
    <DrillClient
      sessionId={id}
      scenarioId={session.scenario_id}
      momentTurnNumber={target.turnNumber}
      originalPrompt={target.prompt}
      retryPrompt={retryPrompt}
      originalResponse={target.response}
      originalScore={Math.round(target.score)}
      originalDimensionValue={Math.round(originalDimensionValue)}
      originalObservation={target.observation}
      dimension={target.dimension}
      timestamp={timestamp}
      otherMoments={otherMoments}
      originalAiMode={report.aiMode}
      retryAiMode={retryAiMode}
      fallbackReason={retryFallbackReason}
    />
  );
}
