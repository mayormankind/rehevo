import { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getScenario } from "@/lib/constants/scenarios";
import { getPersistedReport } from "@/lib/reports/server";
import {
  SCORE_SCALE_NOTE,
  weakestMoment,
  type PersistedReport,
} from "@/lib/reports/report";
import { MockAiBanner } from "@/components/rehevo/mock-ai-banner";

export const metadata: Metadata = {
  title: "Moment — REHEVO",
};

function NotFound() {
  return (
    <main className="min-h-screen bg-ink-950 text-surface-light antialiased">
      <div className="mx-auto w-full max-w-[760px] px-6 py-12 md:px-12 md:py-16">
        <div className="flex items-center gap-3 mb-5">
          <span className="h-px w-6 bg-rehevo-amber" />
          <p className="text-[10px] font-medium tracking-[0.22em] uppercase text-rehevo-amber">
            Moment
          </p>
        </div>
        <h1 className="font-serif text-4xl leading-[1.08] tracking-tight">
          That moment could not be found.
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-surface-light/80 max-w-[520px]">
          It may belong to a rehearsal without a saved report yet, or the
          link may be incomplete. Your saved moments are all listed in one
          place.
        </p>
        <Link
          href="/moments"
          className="mt-8 inline-flex items-center gap-2 rounded-full bg-rehevo-amber px-6 py-3 text-sm font-medium text-ink-950 hover:bg-rehevo-amber/90 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" /> All moments
        </Link>
      </div>
    </main>
  );
}

export default async function MomentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: rawId } = await params;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) {
    redirect("/login");
  }
  const userId = data.claims.sub;

  // Id is "sessionId:turnNumber", or a bare session id for its weakest
  // moment. Session ids contain no colon, so the last colon splits safely.
  let decoded = rawId;
  try {
    decoded = decodeURIComponent(rawId);
  } catch {
    decoded = rawId;
  }
  const colon = decoded.lastIndexOf(":");
  const sessionId = colon > 0 ? decoded.slice(0, colon) : decoded;
  const turnNumber =
    colon > 0 ? Number(decoded.slice(colon + 1)) : Number.NaN;
  if (!sessionId || (colon > 0 && !Number.isInteger(turnNumber))) {
    return <NotFound />;
  }

  const { data: session } = await supabase
    .from("rehearsal_sessions")
    .select("id, scenario_id, created_at")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .single();

  if (!session) {
    return <NotFound />;
  }

  let report: PersistedReport | null = null;
  try {
    report = await getPersistedReport(supabase, sessionId, userId);
  } catch {
    report = null;
  }
  if (!report || report.moments.length === 0) {
    return <NotFound />;
  }

  const moment = Number.isInteger(turnNumber)
    ? report.moments.find((m) => m.turnNumber === turnNumber)
    : weakestMoment(report.moments);
  if (!moment) {
    return <NotFound />;
  }

  const scenario = getScenario(session.scenario_id);
  const date = new Date(session.created_at).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <main className="min-h-screen bg-ink-950 text-surface-light antialiased">
      <div className="mx-auto w-full max-w-[760px] px-6 py-12 md:px-12 md:py-16">
        <div className="flex items-center gap-3 mb-5">
          <span className="h-px w-6 bg-rehevo-amber" />
          <p className="text-[10px] font-medium tracking-[0.22em] uppercase text-rehevo-amber">
            Moment
          </p>
        </div>
        <p className="text-xs text-surface-light/70">
          {scenario?.title ?? session.scenario_id} · {date}
        </p>
        <h1 className="mt-3 font-serif italic text-3xl md:text-4xl leading-[1.15] tracking-tight">
          &ldquo;{moment.prompt}&rdquo;
        </h1>

        <div className="mt-6">
          <MockAiBanner aiMode={report.aiMode} />
        </div>

        <div className="mt-8 rounded-lg border border-surface-light/15 bg-ink-900/50 p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <p className="text-[10px] font-medium tracking-[0.2em] uppercase text-surface-light/70">
              Your answer
            </p>
            <p className="text-sm font-medium text-rehevo-amber tabular-nums">
              {Math.round(moment.score)}/100
              {moment.dimension ? ` · ${moment.dimension}` : ""}
            </p>
          </div>
          <p className="text-sm md:text-base leading-relaxed text-surface-light/90">
            {moment.response}
          </p>
          {moment.observation && (
            <div className="mt-5 border-t border-surface-light/15 pt-4">
              <p className="text-[10px] font-medium tracking-[0.2em] uppercase text-surface-light/70 mb-1.5">
                Rehevo observation
              </p>
              <p className="text-sm leading-relaxed text-surface-light/85">
                {moment.observation}
              </p>
            </div>
          )}
          {moment.dimensions.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-t border-surface-light/15 pt-4">
              {moment.dimensions.map((d) => (
                <p key={d.label} className="text-xs text-surface-light/80">
                  {d.label}{" "}
                  <span className="font-medium text-surface-light tabular-nums">
                    {Math.round(d.value)}/100
                  </span>
                </p>
              ))}
            </div>
          )}
        </div>

        <p className="mt-4 text-xs leading-relaxed text-surface-light/70">
          {SCORE_SCALE_NOTE}
        </p>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href={`/rehearsal/${sessionId}/drill?moment=${moment.turnNumber}`}
            className="inline-flex items-center gap-2 rounded-full bg-rehevo-amber px-6 py-3 text-sm font-medium text-ink-950 hover:bg-rehevo-amber/90 transition-colors"
          >
            Drill this moment <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href={`/rehearsal/${sessionId}/review`}
            className="inline-flex items-center gap-2 rounded-full border border-surface-light/30 px-6 py-3 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber transition-colors"
          >
            Reflection
          </Link>
          <Link
            href={`/reports/${sessionId}`}
            className="inline-flex items-center gap-2 rounded-full border border-surface-light/30 px-6 py-3 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber transition-colors"
          >
            Report
          </Link>
          <Link
            href="/moments"
            className="inline-flex items-center gap-2 rounded-full border border-surface-light/30 px-6 py-3 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber transition-colors"
          >
            All moments
          </Link>
        </div>
      </div>
    </main>
  );
}
