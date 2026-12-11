"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, Download, Printer } from "lucide-react";
import { AiModeLabel, MockAiBanner } from "@/components/rehevo/mock-ai-banner";
import { GenerateReportButton } from "@/components/product/generate-report-button";
import { SCORE_SCALE_NOTE, type PersistedReport } from "@/lib/reports/report";

export interface ReportTranscriptTurn {
  turnNumber: number;
  role: string;
  content: string;
}

interface ReportClientProps {
  sessionId: string;
  scenarioTitle: string;
  status: string;
  answerCount: number;
  report: PersistedReport | null;
  transcript: ReportTranscriptTurn[];
}

export function ReportClient({
  sessionId,
  scenarioTitle,
  status,
  answerCount,
  report,
  transcript,
}: ReportClientProps) {
  const downloadJson = () => {
    if (!report) return;
    const blob = new Blob(
      [
        JSON.stringify(
          { scenario: scenarioTitle, sessionId, report, transcript },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rehevo-report-${sessionId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const weakest =
    report && report.moments.length > 0
      ? report.moments.reduce((a, b) => (b.score < a.score ? b : a))
      : null;
  const evaluatedLabel = report?.evaluatedAt
    ? new Date(report.evaluatedAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;

  return (
    <main className="rehevo-report-print min-h-screen bg-ink-950 text-surface-light antialiased">
      <div className="mx-auto w-full max-w-[960px] px-6 py-12 md:px-12 md:py-16">
        <div className="flex items-center gap-3 mb-5">
          <span className="h-px w-6 bg-rehevo-amber" />
          <p className="text-[10px] font-medium tracking-[0.22em] uppercase text-rehevo-amber">
            Report
          </p>
        </div>
        <h1 className="font-serif text-4xl md:text-5xl leading-[1.08] tracking-tight">
          {scenarioTitle}
        </h1>

        {!report ? (
          <div className="mt-10 rounded-lg border border-surface-light/15 bg-ink-900/50 p-6 md:p-8">
            {status !== "completed" ? (
              <>
                <h2 className="font-serif text-2xl mb-3">Not finished yet.</h2>
                <p className="text-sm leading-relaxed text-surface-light/80 mb-6 max-w-[520px]">
                  A report is saved after you finish the rehearsal. Continue
                  where you left off and your report will appear here.
                </p>
                <Link
                  href={`/rehearsal/${sessionId}`}
                  className="inline-flex items-center gap-2 rounded-full bg-rehevo-amber px-6 py-3 text-sm font-medium text-ink-950 hover:bg-rehevo-amber/90 transition-colors"
                >
                  Continue rehearsal <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            ) : answerCount === 0 ? (
              <>
                <h2 className="font-serif text-2xl mb-3">
                  No answers recorded.
                </h2>
                <p className="text-sm leading-relaxed text-surface-light/80 mb-6 max-w-[520px]">
                  This session finished without any answers, so there is
                  nothing to score and no report to generate.
                </p>
                <Link
                  href="/scenarios"
                  className="inline-flex items-center gap-2 rounded-full bg-rehevo-amber px-6 py-3 text-sm font-medium text-ink-950 hover:bg-rehevo-amber/90 transition-colors"
                >
                  Choose a scenario <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            ) : (
              <>
                <h2 className="font-serif text-2xl mb-3">
                  No saved report yet.
                </h2>
                <p className="text-sm leading-relaxed text-surface-light/80 mb-6 max-w-[520px]">
                  Your answers are saved. Generate the report once and the
                  scores will stay the same every time you open them.
                </p>
                <GenerateReportButton sessionId={sessionId} />
              </>
            )}
          </div>
        ) : (
          <>
            <div className="mt-6 flex flex-col items-start gap-3">
              <AiModeLabel
                aiMode={report.aiMode === "mock" ? "mock" : "live"}
                savedLabel={evaluatedLabel}
              />
              <MockAiBanner
                aiMode={report.aiMode === "mock" ? "mock" : "live"}
              />
            </div>

            <section data-tour="report-summary" className="mt-10">
              <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-surface-light/70">
                Overall {Math.round(report.overallScore)}/100
              </p>
              <h2 className="mt-3 font-serif text-3xl leading-[1.15] tracking-tight max-w-[640px]">
                {report.summary}
              </h2>
              {report.feedback && (
                <p className="mt-4 text-sm md:text-base leading-relaxed text-surface-light/85 max-w-[640px]">
                  {report.feedback}
                </p>
              )}
              <p className="mt-3 text-xs leading-relaxed text-surface-light/70 max-w-[640px]">
                {SCORE_SCALE_NOTE}
              </p>

              {report.dimensions.length > 0 && (
                <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
                  {report.dimensions.map((d) => (
                    <div
                      key={d.label}
                      className="rounded-lg border border-surface-light/15 bg-ink-900/50 p-4"
                    >
                      <p className="text-[10px] font-medium tracking-[0.15em] uppercase text-surface-light/75">
                        {d.label}
                      </p>
                      <p className="mt-1.5 font-serif text-2xl">
                        {Math.round(d.value)}
                        <span className="text-sm text-surface-light/70">
                          /100
                        </span>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div
              data-tour="report-actions"
              className="mt-10 flex flex-wrap items-center gap-3 print:hidden"
            >
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-full bg-rehevo-amber px-5 py-2.5 text-sm font-medium text-ink-950 hover:bg-rehevo-amber/90 transition-colors"
              >
                <Printer className="h-4 w-4" /> Print report
              </button>
              <button
                type="button"
                onClick={downloadJson}
                className="inline-flex items-center gap-2 rounded-full border border-surface-light/30 px-5 py-2.5 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber transition-colors"
              >
                <Download className="h-4 w-4" /> Download JSON
              </button>
              {weakest && (
                <Link
                  href={`/rehearsal/${sessionId}/drill?moment=${weakest.turnNumber}`}
                  className="inline-flex items-center gap-2 rounded-full border border-surface-light/30 px-5 py-2.5 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber transition-colors"
                >
                  Drill weakest moment <ArrowRight className="h-4 w-4" />
                </Link>
              )}
            </div>

            {report.moments.length > 0 && (
              <section className="mt-12">
                <h3 className="text-[10px] font-medium tracking-[0.2em] uppercase text-surface-light/70 mb-4">
                  Moments
                </h3>
                <div className="flex flex-col gap-3">
                  {[...report.moments]
                    .sort((a, b) => a.turnNumber - b.turnNumber)
                    .map((m) => (
                      <div
                        key={m.turnNumber}
                        className="rounded-lg border border-surface-light/15 bg-ink-900/50 p-5"
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                          <p className="font-serif italic text-base leading-snug">
                            &ldquo;{m.prompt}&rdquo;
                          </p>
                          <p className="text-xs font-medium text-rehevo-amber tabular-nums">
                            {Math.round(m.score)}/100
                            {m.dimension ? ` · ${m.dimension}` : ""}
                          </p>
                        </div>
                        <p className="text-sm leading-relaxed text-surface-light/85">
                          {m.response}
                        </p>
                        {m.observation && (
                          <p className="mt-2 text-sm leading-relaxed text-surface-light/75">
                            {m.observation}
                          </p>
                        )}
                        <Link
                          href={`/rehearsal/${sessionId}/drill?moment=${m.turnNumber}`}
                          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-rehevo-amber hover:text-rehevo-amber/80 print:hidden"
                        >
                          Drill this moment <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    ))}
                </div>
              </section>
            )}

            {transcript.length > 0 && (
              <section className="mt-12">
                <h3 className="text-[10px] font-medium tracking-[0.2em] uppercase text-surface-light/70 mb-4">
                  Transcript
                </h3>
                <div className="flex flex-col gap-4 rounded-lg border border-surface-light/15 bg-ink-900/50 p-5 md:p-6">
                  {transcript.map((t) => (
                    <div key={t.turnNumber}>
                      <p className="text-[9px] font-medium tracking-[0.2em] uppercase text-surface-light/65 mb-1">
                        {t.role === "user" ? "You" : "Counterpart"}
                      </p>
                      <p className="text-sm leading-relaxed text-surface-light/85">
                        {t.content}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        <nav className="mt-12 flex flex-wrap items-center gap-x-6 gap-y-2 print:hidden">
          <Link
            href={`/rehearsal/${sessionId}/review`}
            className="inline-flex items-center gap-1.5 text-xs text-surface-light/80 hover:text-surface-light transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Reflection
          </Link>
          <Link
            href="/sessions"
            className="text-xs text-surface-light/80 hover:text-surface-light transition-colors"
          >
            Sessions
          </Link>
          <Link
            href="/reports"
            className="text-xs text-surface-light/80 hover:text-surface-light transition-colors"
          >
            All reports
          </Link>
          <Link
            href="/moments"
            className="text-xs text-surface-light/80 hover:text-surface-light transition-colors"
          >
            Moments
          </Link>
        </nav>
      </div>
    </main>
  );
}
