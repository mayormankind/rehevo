"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ArrowLeft, Sun } from "lucide-react";
import { cn } from "@/lib/utils";
import { AiModeLabel, MockAiBanner } from "@/components/rehevo/mock-ai-banner";
import { GenerateReportButton } from "@/components/product/generate-report-button";
import { SCORE_SCALE_NOTE } from "@/lib/reports/report";
import type { AiMode } from "@/lib/ai/ai-mode";

export interface ReflectionMoment {
  turnNumber: number;
  timestamp: string;
  prompt: string;
  response: string;
  /** Null until a report is saved: opening this page evaluates nothing. */
  score: number | null;
  observation: string | null;
  dimension: string | null;
}

interface ReflectionClientProps {
  sessionId: string;
  scenarioTitle: string;
  duration: string | null;
  status: string;
  summary: string;
  feedback: string | null;
  overallScore: number | null;
  dimensions: { label: string; value: number }[];
  moments: ReflectionMoment[];
  importantMoment: ReflectionMoment | null;
  hasReport: boolean;
  canGenerate: boolean;
  evaluatedAt: string | null;
  aiMode?: AiMode;
}

export function ReflectionClient({
  sessionId,
  scenarioTitle,
  duration,
  status,
  summary,
  feedback,
  overallScore,
  dimensions,
  moments,
  importantMoment,
  hasReport,
  canGenerate,
  evaluatedAt,
  aiMode,
}: ReflectionClientProps) {
  const weakestDim =
    dimensions.length > 0
      ? dimensions.reduce((a, b) => (b.value < a.value ? b : a)).label
      : null;
  const [activeDim, setActiveDim] = useState<string | null>(weakestDim);
  const activeDimension = dimensions.find((d) => d.label === activeDim);

  const drillHref = importantMoment
    ? `/rehearsal/${sessionId}/drill?moment=${importantMoment.turnNumber}`
    : `/rehearsal/${sessionId}/drill`;

  const evaluatedLabel = evaluatedAt
    ? new Date(evaluatedAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;

  return (
    <main className="relative min-h-screen text-[#241b10] antialiased overflow-hidden">
      {/* ── Warm reflection background ── */}
      <div className="absolute inset-0 z-0 hidden md:block">
        <Image
          src="/images/editorial/reflect-desktop.png"
          alt=""
          fill
          priority
          className="object-cover object-center"
          sizes="100vw"
        />
      </div>
      <div className="absolute inset-0 z-0 md:hidden">
        <Image
          src="/images/editorial/reflect-mobile.png"
          alt=""
          fill
          priority
          className="object-cover object-center"
          sizes="100vw"
        />
      </div>
      <div className="absolute inset-0 z-0 bg-[#f3ece2]/40" />

      {/* ── Minimal top bar (global nav is hidden for immersion) ── */}
      <header className="relative z-10 w-full border-b border-[#3d2b1a]/15">
        <div className="w-full max-w-[1440px] mx-auto px-6 md:px-12 lg:px-16 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/dashboard" aria-label="REHEVO — Dashboard">
              <Image
                src="/rehevo-logo.png"
                alt="REHEVO"
                width={120}
                height={28}
                className="h-5 w-auto"
                priority
              />
            </Link>
            <span className="h-3.5 w-px bg-[#3d2b1a]/30" />
            <span className="text-[10px] font-medium tracking-[0.22em] uppercase text-[#3d2b1a]/75">
              Reflection
            </span>
          </div>
          <Link
            href="/dashboard"
            className="text-xs text-[#3d2b1a]/75 hover:text-[#1a120a] transition-colors"
          >
            Back to desk
          </Link>
        </div>
      </header>

      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-6 md:px-12 lg:px-16 py-12 md:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-12 lg:gap-20">
          {/* ── Left rail ── */}
          <div className="flex flex-col">
            <div className="flex items-center gap-3 mb-5">
              <span className="h-px w-6 bg-rehevo-amber" />
              <p className="text-[10px] font-medium tracking-[0.22em] uppercase text-[#8a6830]">
                Reflection
              </p>
            </div>
            <h1 className="font-serif text-4xl md:text-5xl leading-[1.08] tracking-tight text-[#1a120a]">
              The useful part comes after.
            </h1>
            <p className="mt-4 text-sm text-[#3d2b1a]/80 leading-relaxed max-w-[240px]">
              This is where practice becomes progress. Look at what actually
              happened, not what you think happened.
            </p>
            <div className="mt-auto pt-10 hidden lg:block">
              <div className="w-6 h-px bg-[#3d2b1a]/40 mb-4" />
              <p className="font-serif text-sm leading-snug text-[#3d2b1a]/75 italic max-w-[200px]">
                Honest reflection is the shortest path to readiness.
              </p>
            </div>
          </div>

          {/* ── Main column ── */}
          <div className="min-w-0 flex flex-col gap-10">
            {/* Meta row */}
            <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#3d2b1a]/20 pb-3">
              <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-[#3d2b1a]/75">
                {moments.length} moment{moments.length === 1 ? "" : "s"}{" "}
                captured
                {overallScore !== null && ` · Overall ${overallScore}/100`}
              </p>
              <div className="flex flex-wrap items-baseline gap-4">
                {duration && (
                  <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-[#3d2b1a]/75">
                    {duration}
                  </p>
                )}
                <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-[#3d2b1a]/75">
                  {scenarioTitle}
                </p>
                {status !== "completed" && (
                  <p className="text-[11px] font-medium tracking-[0.16em] uppercase text-[#8a6830]">
                    Not finished yet
                  </p>
                )}
              </div>
            </div>

            {hasReport && (
              <div className="flex flex-col items-start gap-3">
                <AiModeLabel aiMode={aiMode} savedLabel={evaluatedLabel} tone="light" />
                <MockAiBanner aiMode={aiMode} tone="light" />
              </div>
            )}

            {/* Summary statement */}
            <div>
              <h2 className="font-serif text-3xl md:text-[2.75rem] leading-[1.12] tracking-tight text-[#1a120a] max-w-[560px]">
                {summary}
              </h2>
              {feedback && (
                <p className="mt-4 text-sm md:text-base text-[#3d2b1a]/85 leading-relaxed max-w-[560px]">
                  {feedback}
                </p>
              )}
              {hasReport && (
                <p className="mt-3 text-xs text-[#3d2b1a]/75 leading-relaxed max-w-[560px]">
                  {SCORE_SCALE_NOTE}
                </p>
              )}
              {!hasReport && moments.length > 0 && status === "completed" && (
                <p className="mt-3 text-sm text-[#3d2b1a]/80 leading-relaxed max-w-[560px]">
                  Your answers below are saved. There are no scores yet,
                  because no report has been generated for this rehearsal.
                </p>
              )}
              {canGenerate && (
                <div className="mt-6 max-w-[560px]">
                  <GenerateReportButton sessionId={sessionId} tone="light" />
                </div>
              )}
              {!hasReport && status !== "completed" && moments.length > 0 && (
                <Link
                  href={`/rehearsal/${sessionId}`}
                  className="mt-6 inline-flex items-center gap-2 rounded-full bg-rehevo-amber px-6 py-3 text-sm font-medium text-ink-950 hover:bg-rehevo-amber/90 transition-colors"
                >
                  Continue rehearsal
                  <ArrowRight className="w-4 h-4" />
                </Link>
              )}
            </div>

            {/* Performance */}
            <div data-tour="reflection-dimensions">
              <p className="text-[10px] font-medium tracking-[0.2em] uppercase text-[#3d2b1a]/75 mb-4">
                Your performance
              </p>
              {dimensions.length === 0 ? (
                <p className="text-sm text-[#3d2b1a]/80 leading-relaxed max-w-[480px]">
                  {hasReport
                    ? "This saved report has no dimension scores."
                    : "Dimension scores appear here once a report is saved. Nothing is estimated in the meantime."}
                </p>
              ) : (
                <>
                  <div
                    role="tablist"
                    aria-label="Performance dimensions"
                    className="flex gap-6 md:gap-10 overflow-x-auto border-b border-[#3d2b1a]/20"
                  >
                    {dimensions.map((d) => {
                      const active = d.label === activeDim;
                      return (
                        <button
                          key={d.label}
                          role="tab"
                          aria-selected={active}
                          onClick={() => setActiveDim(d.label)}
                          className="flex-shrink-0 pb-3 text-left group"
                        >
                          <span
                            className={cn(
                              "block text-[10px] font-medium tracking-[0.15em] uppercase transition-colors",
                              active
                                ? "text-[#1a120a]"
                                : "text-[#3d2b1a]/75 group-hover:text-[#1a120a]"
                            )}
                          >
                            {d.label}
                          </span>
                          <span
                            className={cn(
                              "block font-serif text-2xl leading-none mt-1.5 transition-colors",
                              active ? "text-[#1a120a]" : "text-[#3d2b1a]/80"
                            )}
                          >
                            {Math.round(d.value)}
                            <span className="text-sm">/100</span>
                          </span>
                          <span
                            className={cn(
                              "block h-[2px] w-8 mt-2 rounded-full transition-colors duration-200",
                              active ? "bg-rehevo-amber" : "bg-transparent"
                            )}
                          />
                        </button>
                      );
                    })}
                  </div>
                  {activeDimension && (
                    <p className="mt-4 text-sm text-[#3d2b1a]/80 leading-relaxed max-w-[480px]">
                      {activeDimension.label} scored{" "}
                      {Math.round(activeDimension.value)}/100 in this saved
                      report.
                      {importantMoment?.dimension === activeDimension.label &&
                        importantMoment.observation &&
                        ` ${importantMoment.observation}`}
                    </p>
                  )}
                </>
              )}
            </div>

            {/* Where you lost ground */}
            {importantMoment ? (
              <div data-tour="reflection-moment">
                <p className="text-[10px] font-medium tracking-[0.2em] uppercase text-[#3d2b1a]/75 mb-4">
                  Where you lost ground
                </p>

                <div
                  className="rounded-lg p-6 md:p-7"
                  style={{
                    background: "rgba(250, 246, 240, 0.85)",
                    backdropFilter: "blur(16px)",
                    WebkitBackdropFilter: "blur(16px)",
                    border: "1px solid rgba(61, 43, 26, 0.2)",
                  }}
                >
                  <div className="flex items-center justify-between mb-4">
                    <p className="text-[10px] font-medium tracking-[0.2em] uppercase text-[#8a6830]">
                      Most important moment
                      {importantMoment.score !== null &&
                        ` · ${importantMoment.score}/100`}
                    </p>
                    {importantMoment.timestamp && (
                      <p className="text-[11px] font-mono text-[#3d2b1a]/75 tabular-nums">
                        {importantMoment.timestamp}
                      </p>
                    )}
                  </div>

                  <p className="font-serif italic text-lg md:text-xl text-[#1a120a] leading-snug mb-5">
                    &ldquo;{importantMoment.prompt}&rdquo;
                  </p>

                  <div className="border-t border-[#3d2b1a]/15 pt-4 mb-5">
                    <p className="text-[9px] font-medium tracking-[0.2em] uppercase text-[#3d2b1a]/75 mb-2">
                      Your response
                    </p>
                    <p className="text-sm text-[#3d2b1a]/85 leading-relaxed line-clamp-4">
                      {importantMoment.response}
                    </p>
                  </div>

                  {importantMoment.observation && (
                    <div className="flex items-start gap-2.5 pt-4 border-t border-[#3d2b1a]/15">
                      <Sun className="w-3.5 h-3.5 text-rehevo-amber flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="text-[9px] font-medium tracking-[0.2em] uppercase text-[#3d2b1a]/75 mb-1">
                          Rehevo observation
                        </p>
                        <p className="text-sm text-[#3d2b1a]/85 leading-relaxed">
                          {importantMoment.observation}
                          {importantMoment.dimension && (
                            <>
                              {" "}
                              <span className="text-[#8a6830] font-medium">
                                {importantMoment.dimension.toLowerCase()}
                              </span>{" "}
                              is the dimension to work on.
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : moments.length === 0 ? (
              <div
                className="rounded-lg p-6"
                style={{
                  background: "rgba(250, 246, 240, 0.85)",
                  border: "1px solid rgba(61, 43, 26, 0.2)",
                }}
              >
                <p className="text-sm text-[#3d2b1a]/85">
                  No answers were recorded in this session, so there is
                  nothing to score. Start a new rehearsal when you are ready.
                </p>
                <Link
                  href="/scenarios"
                  className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-[#8a6830] hover:text-[#1a120a]"
                >
                  Choose a scenario <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            ) : null}

            {/* All moments / transcript */}
            {moments.length > 0 && (
              <div>
                <p className="text-[10px] font-medium tracking-[0.2em] uppercase text-[#3d2b1a]/75 mb-4">
                  {hasReport ? "All moments" : "Your answers"}
                </p>
                <div className="flex flex-col gap-3">
                  {moments.map((m) => (
                    <div
                      key={m.turnNumber}
                      className="rounded-lg p-5"
                      style={{
                        background: "rgba(250, 246, 240, 0.8)",
                        border: "1px solid rgba(61, 43, 26, 0.18)",
                      }}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                        <p className="font-serif italic text-base text-[#1a120a] leading-snug">
                          &ldquo;{m.prompt}&rdquo;
                        </p>
                        {m.score !== null && (
                          <p className="text-xs font-medium text-[#8a6830] tabular-nums">
                            {m.score}/100
                            {m.dimension ? ` · ${m.dimension}` : ""}
                          </p>
                        )}
                      </div>
                      <p className="text-sm text-[#3d2b1a]/85 leading-relaxed">
                        {m.response}
                      </p>
                      {m.observation && (
                        <p className="mt-2 text-sm text-[#3d2b1a]/80 leading-relaxed">
                          {m.observation}
                        </p>
                      )}
                      {hasReport && (
                        <Link
                          href={`/rehearsal/${sessionId}/drill?moment=${m.turnNumber}`}
                          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#8a6830] hover:text-[#1a120a]"
                        >
                          Drill this moment <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Footer actions */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <Link
                  href="/dashboard"
                  className="flex items-center gap-1.5 text-xs text-[#3d2b1a]/80 hover:text-[#1a120a] transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to desk
                </Link>
                <Link
                  href="/sessions"
                  className="text-xs text-[#3d2b1a]/80 hover:text-[#1a120a] transition-colors"
                >
                  Sessions
                </Link>
                <Link
                  href={`/reports/${sessionId}`}
                  className="text-xs text-[#3d2b1a]/80 hover:text-[#1a120a] transition-colors"
                >
                  Report
                </Link>
                <Link
                  href="/moments"
                  className="text-xs text-[#3d2b1a]/80 hover:text-[#1a120a] transition-colors"
                >
                  Moments
                </Link>
              </div>
              {hasReport && importantMoment && (
                <Link
                  href={drillHref}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-rehevo-amber text-ink-950 text-sm font-medium hover:bg-rehevo-amber/90 transition-colors flex-shrink-0"
                >
                  Drill this moment
                  <ArrowRight className="w-4 h-4" />
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
