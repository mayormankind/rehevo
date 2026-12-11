import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Footer } from "@/components/marketing/footer";
import { DEMO_PRICING_NOTE } from "@/lib/demo/demo-data";

export const metadata: Metadata = {
  title: "Pricing — REHEVO",
  description: "Rehevo pricing in plain words. Early access, no paid plan live today.",
};

export default function PricingPage() {
  return (
    <main className="min-h-screen bg-ink-950 text-surface-light antialiased">
      <div className="mx-auto w-full max-w-[820px] px-6 py-12 md:px-12 md:py-20">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-surface-light/70 hover:text-surface-light">
          <ArrowLeft className="h-4 w-4" /> Back to Rehevo
        </Link>
        <p className="mt-12 text-[11px] font-semibold tracking-[0.22em] uppercase text-rehevo-amber">
          Pricing
        </p>
        <h1 className="mt-4 font-serif text-4xl leading-[1.08] tracking-tight text-surface-light md:text-6xl">
          Early access, in plain words.
        </h1>
        <p className="mt-6 text-base leading-relaxed text-surface-light/80 md:text-lg">
          {DEMO_PRICING_NOTE}
        </p>
        <div className="mt-10 rounded-lg border border-surface-light/12 bg-ink-900/60 p-6 md:p-8">
          <h2 className="font-serif text-2xl text-surface-light">What you can do today</h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-surface-light/80 md:text-base">
            <li>See a sample rehearsal and report on the demo page, no account needed.</li>
            <li>Create an account and practise with spoken or typed answers.</li>
            <li>Export your data or delete your account from Settings at any time.</li>
          </ul>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/demo" className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-rehevo-amber px-8 text-sm font-semibold text-ink-950 hover:bg-rehevo-amber/90">
              Try the demo <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/signup" className="inline-flex h-12 items-center justify-center rounded-full border border-surface-light/30 px-8 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber">
              Create a free account
            </Link>
          </div>
        </div>
      </div>
      <Footer />
    </main>
  );
}
