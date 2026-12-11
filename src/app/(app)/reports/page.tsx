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
  title: "Reports — REHEVO",
};

export default async function ReportsPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) {
    redirect("/login");
  }
  const userId = data.claims.sub;

  const { data: sessions } = await supabase
    .from("rehearsal_sessions")
    .select("id, scenario_id, status, created_at")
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

  const saved = sessionList
    .filter((s) => reports.has(s.id))
    .map((s) => ({ session: s, report: reports.get(s.id)! }));

  return (
    <main className="min-h-screen bg-ink-950 text-surface-light antialiased">
      <div className="mx-auto w-full max-w-[960px] px-6 py-12 md:px-12 md:py-16">
        <div className="flex items-center gap-3 mb-5">
          <span className="h-px w-6 bg-rehevo-amber" />
          <p className="text-[10px] font-medium tracking-[0.22em] uppercase text-rehevo-amber">
            Reports
          </p>
        </div>
        <h1 className="font-serif text-4xl md:text-5xl leading-[1.08] tracking-tight">
          Your saved reports.
        </h1>
        <p className="mt-4 text-sm md:text-base leading-relaxed text-surface-light/75 max-w-[560px]">
          A report is saved once, when a rehearsal finishes or when you
          generate it from the reflection. The scores do not change between
          visits. {SCORE_SCALE_NOTE}
        </p>

        {saved.length === 0 ? (
          <div className="mt-10 rounded-lg border border-surface-light/15 bg-ink-900/50 p-6 md:p-8">
            <h2 className="font-serif text-2xl mb-3">No saved reports yet.</h2>
            <p className="text-sm leading-relaxed text-surface-light/80 mb-6 max-w-[520px]">
              Finish a rehearsal and its report will be saved here. If you
              have finished one already, open its reflection from Sessions
              and generate the report there.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/scenarios"
                className="inline-flex items-center gap-2 rounded-full bg-rehevo-amber px-6 py-3 text-sm font-medium text-ink-950 hover:bg-rehevo-amber/90 transition-colors"
              >
                Start rehearsing <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/sessions"
                className="inline-flex items-center gap-2 rounded-full border border-surface-light/30 px-6 py-3 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber transition-colors"
              >
                View sessions
              </Link>
              <Link
                href="/demo"
                className="inline-flex items-center gap-2 rounded-full border border-surface-light/30 px-6 py-3 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber transition-colors"
              >
                See the sample
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-10 flex flex-col gap-4">
            {saved.map(({ session, report }) => {
              const scenario = getScenario(session.scenario_id);
              const date = report.evaluatedAt
                ? new Date(report.evaluatedAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })
                : new Date(session.created_at).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  });
              return (
                <div
                  key={session.id}
                  className="rounded-lg border border-surface-light/15 bg-ink-900/50 p-5 md:p-6"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="font-serif text-xl">
                      {scenario?.title ?? session.scenario_id}
                    </h2>
                    <p className="text-xs font-medium text-rehevo-amber tabular-nums">
                      Overall {Math.round(report.overallScore)}/100
                      {report.aiMode === "mock"
                        ? " · Demo mode: sample estimates"
                        : " · Live AI evaluation"}
                    </p>
                  </div>
                  <p className="mt-1 text-xs text-surface-light/70">
                    {scenario?.label ?? session.scenario_id} · Saved {date} ·{" "}
                    {report.moments.length} moment
                    {report.moments.length === 1 ? "" : "s"}
                  </p>
                  {report.summary && (
                    <p className="mt-3 text-sm leading-relaxed text-surface-light/85">
                      {report.summary}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2">
                    <Link
                      href={`/reports/${session.id}`}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-rehevo-amber hover:text-rehevo-amber/80"
                    >
                      View report <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href={`/rehearsal/${session.id}/review`}
                      className="text-xs text-surface-light/80 hover:text-surface-light"
                    >
                      Reflection
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
