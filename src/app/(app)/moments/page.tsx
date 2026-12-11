import { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getScenario } from "@/lib/constants/scenarios";
import { getPersistedReports } from "@/lib/reports/server";
import {
  SCORE_SCALE_NOTE,
  type PersistedReport,
} from "@/lib/reports/report";

export const metadata: Metadata = {
  title: "Moments — REHEVO",
};

export default async function MomentsPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) {
    redirect("/login");
  }
  const userId = data.claims.sub;

  const { data: sessions } = await supabase
    .from("rehearsal_sessions")
    .select("id, scenario_id, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  const sessionList = sessions ?? [];

  let reports = new Map<string, PersistedReport>();
  try {
    reports = await getPersistedReports(
      supabase,
      sessionList.map((s) => s.id),
      userId
    );
  } catch {
    reports = new Map();
  }

  // Weakest first: the moments most worth another rep sit at the top.
  const moments = sessionList
    .flatMap((session) => {
      const report = reports.get(session.id);
      if (!report) return [];
      const scenario = getScenario(session.scenario_id);
      return report.moments.map((moment) => ({
        sessionId: session.id,
        scenarioTitle: scenario?.title ?? session.scenario_id,
        date: new Date(session.created_at).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
        aiMode: report.aiMode,
        moment,
      }));
    })
    .sort((a, b) => a.moment.score - b.moment.score);

  return (
    <main className="min-h-screen bg-ink-950 text-surface-light antialiased">
      <div className="mx-auto w-full max-w-[960px] px-6 py-12 md:px-12 md:py-16">
        <div className="flex items-center gap-3 mb-5">
          <span className="h-px w-6 bg-rehevo-amber" />
          <p className="text-[10px] font-medium tracking-[0.22em] uppercase text-rehevo-amber">
            Moments
          </p>
        </div>
        <h1 className="font-serif text-4xl md:text-5xl leading-[1.08] tracking-tight">
          The answers worth another rep.
        </h1>
        <p className="mt-4 text-sm md:text-base leading-relaxed text-surface-light/75 max-w-[600px]">
          A moment is one question and your answer to it, scored in your
          saved report. They are listed weakest first, so the answer that
          needs the most work is at the top. Open one to see it in full, or
          drill it to try that same moment again. {SCORE_SCALE_NOTE}
        </p>

        {moments.length === 0 ? (
          <div
            data-tour="moments-list"
            className="mt-10 rounded-lg border border-surface-light/15 bg-ink-900/50 p-6 md:p-8"
          >
            <h2 className="font-serif text-2xl mb-3">No moments yet.</h2>
            <p className="text-sm leading-relaxed text-surface-light/80 mb-6 max-w-[520px]">
              Moments come from saved reports. Finish a rehearsal, or
              generate a report from a finished rehearsal&apos;s reflection,
              and its moments will appear here.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/scenarios"
                className="inline-flex items-center gap-2 rounded-full bg-rehevo-amber px-6 py-3 text-sm font-medium text-ink-950 hover:bg-rehevo-amber/90 transition-colors"
              >
                Start rehearsing <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/demo"
                className="inline-flex items-center gap-2 rounded-full border border-surface-light/30 px-6 py-3 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber transition-colors"
              >
                See the sample
              </Link>
              <Link
                href="/sessions"
                className="inline-flex items-center gap-2 rounded-full border border-surface-light/30 px-6 py-3 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber transition-colors"
              >
                View sessions
              </Link>
            </div>
          </div>
        ) : (
          <div data-tour="moments-list" className="mt-10 flex flex-col gap-4">
            {moments.map(({ sessionId, scenarioTitle, date, aiMode, moment }) => (
              <div
                key={`${sessionId}:${moment.turnNumber}`}
                className="rounded-lg border border-surface-light/15 bg-ink-900/50 p-5 md:p-6"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-xs text-surface-light/70">
                    {scenarioTitle} · {date}
                    {aiMode === "mock"
                      ? " · Demo mode: sample estimates"
                      : " · Live AI evaluation"}
                  </p>
                  <p className="text-xs font-medium text-rehevo-amber tabular-nums">
                    {Math.round(moment.score)}/100
                    {moment.dimension ? ` · ${moment.dimension}` : ""}
                  </p>
                </div>
                <p className="mt-3 font-serif italic text-lg leading-snug">
                  &ldquo;{moment.prompt}&rdquo;
                </p>
                <p className="mt-2 text-sm leading-relaxed text-surface-light/85 line-clamp-3">
                  {moment.response}
                </p>
                {moment.observation && (
                  <p className="mt-2 text-sm leading-relaxed text-surface-light/75">
                    {moment.observation}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
                  <Link
                    href={`/moments/${encodeURIComponent(`${sessionId}:${moment.turnNumber}`)}`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-rehevo-amber hover:text-rehevo-amber/80"
                  >
                    Open moment <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href={`/rehearsal/${sessionId}/drill?moment=${moment.turnNumber}`}
                    className="text-xs text-surface-light/80 hover:text-surface-light"
                  >
                    Drill this moment
                  </Link>
                  <Link
                    href={`/rehearsal/${sessionId}/review`}
                    className="text-xs text-surface-light/80 hover:text-surface-light"
                  >
                    Reflection
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
