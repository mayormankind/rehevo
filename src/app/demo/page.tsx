import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Footer } from "@/components/marketing/footer";
import {
  DEMO_LABEL,
  DEMO_PRICING_NOTE,
  DEMO_REPORT,
  DEMO_SCENARIO,
  DEMO_TURNS,
} from "@/lib/demo/demo-data";

export const metadata: Metadata = {
  title: "Sample rehearsal — REHEVO",
  description:
    "See a sample Rehevo rehearsal and report. Fictional demo data, no account needed.",
};

function SampleBadge() {
  return (
    <p className="inline-flex rounded-full border border-rehevo-amber/50 bg-rehevo-amber/15 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] uppercase text-rehevo-amber">
      {DEMO_LABEL}
    </p>
  );
}

export default function DemoPage() {
  return (
    <main className="min-h-screen bg-ink-950 text-surface-light antialiased">
      <div className="mx-auto w-full max-w-[1100px] px-6 py-10 md:px-12 md:py-16">
        <div className="mb-10 flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="inline-flex items-center gap-2 text-sm text-surface-light/70 hover:text-surface-light">
            <ArrowLeft className="h-4 w-4" /> Back to Rehevo
          </Link>
          <Image src="/rehevo-logo.png" alt="REHEVO" width={140} height={32} className="h-6 w-auto" />
        </div>

        <SampleBadge />
        <h1 className="mt-5 font-serif text-4xl leading-[1.08] tracking-tight text-surface-light md:text-6xl">
          See a sample rehearsal.
        </h1>
        <p className="mt-5 max-w-2xl text-base leading-relaxed text-surface-light/75 md:text-lg">
          {DEMO_SCENARIO.plainSummary} This page is a fictional example so
          you can see what it feels like before you sign up. Nothing here is
          recorded, and no AI is running on this page.
        </p>

        <section aria-label="How Rehevo works" className="mt-12 grid gap-4 md:grid-cols-3">
          {DEMO_SCENARIO.howItWorks.map((step, i) => (
            <div key={step} className="rounded-lg border border-surface-light/12 bg-ink-900/60 p-5">
              <p className="text-[11px] font-semibold tracking-[0.18em] uppercase text-rehevo-amber">
                Step {i + 1}
              </p>
              <p className="mt-3 text-sm leading-relaxed text-surface-light/80">{step}</p>
            </div>
          ))}
        </section>
        <p className="mt-4 text-sm text-surface-light/65">{DEMO_SCENARIO.sessionLength}</p>

        <section aria-label="Sample conversation" className="mt-14">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-serif text-3xl tracking-tight text-surface-light">
              {DEMO_SCENARIO.title}
            </h2>
            <SampleBadge />
          </div>
          <div className="mt-6 flex flex-col gap-4">
            {DEMO_TURNS.map((turn, i) => (
              <div
                key={i}
                className={
                  turn.role === "ai"
                    ? "max-w-2xl rounded-lg border border-rehevo-amber/30 bg-rehevo-amber/10 p-5"
                    : "ml-auto max-w-2xl rounded-lg border border-surface-light/12 bg-ink-900/70 p-5"
                }
              >
                <p className="text-[11px] font-semibold tracking-[0.16em] uppercase text-rehevo-amber">
                  {turn.label}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-surface-light/90 md:text-base">
                  {turn.text}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Sample report" className="mt-14 rounded-lg border border-surface-light/12 bg-ink-900/60 p-6 md:p-8">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-serif text-3xl tracking-tight text-surface-light">
              Sample report
            </h2>
            <SampleBadge />
          </div>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-surface-light/85">
            {DEMO_REPORT.summary}
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {DEMO_REPORT.dimensions.map((d) => (
              <div key={d.label} className="rounded-md border border-surface-light/10 bg-ink-950/60 p-4">
                <p className="text-[11px] font-semibold tracking-[0.14em] uppercase text-surface-light/60">
                  {d.label}
                </p>
                <p className="mt-2 font-serif text-3xl text-surface-light">{d.value}</p>
                <p className="mt-2 text-xs leading-relaxed text-surface-light/65">{d.note}</p>
              </div>
            ))}
          </div>
          <div className="mt-8 border-t border-surface-light/10 pt-6">
            <p className="text-[11px] font-semibold tracking-[0.16em] uppercase text-rehevo-amber">
              Moment to revisit, sample score {DEMO_REPORT.momentToRevisit.score}
            </p>
            <p className="mt-2 text-sm text-surface-light/80">
              {DEMO_REPORT.momentToRevisit.question}
            </p>
            <p className="mt-2 text-sm leading-relaxed text-surface-light/70">
              {DEMO_REPORT.momentToRevisit.observation}
            </p>
          </div>
        </section>

        <section aria-label="Pricing" className="mt-12 rounded-lg border border-surface-light/12 bg-ink-900/60 p-6 md:p-8">
          <h2 className="font-serif text-2xl tracking-tight text-surface-light">What it costs</h2>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-surface-light/80 md:text-base">
            {DEMO_PRICING_NOTE}
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-rehevo-amber px-8 text-sm font-semibold text-ink-950 hover:bg-rehevo-amber/90"
            >
              Create a free account <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/pricing"
              className="inline-flex h-12 items-center justify-center rounded-full border border-surface-light/30 px-8 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber"
            >
              Pricing, in plain words
            </Link>
          </div>
        </section>
      </div>
      <Footer />
    </main>
  );
}
