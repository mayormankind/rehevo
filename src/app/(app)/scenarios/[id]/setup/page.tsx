import { Metadata } from "next";
import Image from "next/image";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { Clock } from "lucide-react";
import { getScenario } from "@/lib/constants/scenarios";
import SetupForm from "./setup-form";

export const metadata: Metadata = {
  title: "Set the room — REHEVO",
};

export default async function ScenarioSetupPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data,
  } = await supabase.auth.getClaims();

  if (!data?.claims) {
    redirect("/login");
  }

  const scenario = getScenario(id);

  if (!scenario) {
    redirect("/scenarios");
  }

  // Saved default difficulty, read separately so a missing column (the
  // migration may not be applied yet) falls back to Challenging.
  let defaultDifficulty = 3;
  try {
    const { data: profile, error } = await supabase
      .from("profiles")
      .select("default_difficulty")
      .eq("id", data.claims.sub)
      .single();
    const saved = profile?.default_difficulty;
    if (!error && typeof saved === "number" && saved >= 1 && saved <= 5) {
      defaultDifficulty = Math.round(saved);
    }
  } catch {
    defaultDifficulty = 3;
  }

  return (
    <main className="relative bg-ink-950 text-surface-light antialiased">
      {/* Full-bleed background */}
      <div className="absolute inset-0 z-0">
        <Image
          src="/images/scenarios/scenario-setup-background.png"
          alt=""
          fill
          priority
          className="object-cover object-center"
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-ink-950/80" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/60 via-transparent to-ink-950/70" />
      </div>

      <div className="relative z-10 w-full max-w-[1280px] mx-auto px-6 md:px-12 lg:px-16 py-14 md:py-20 min-h-screen">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-0">
          {/* ── Left: scenario context ── */}
          <div className="lg:pr-12 xl:pr-16 flex flex-col">
            <div className="flex items-center gap-3 mb-5">
              <span className="h-px w-6 bg-rehevo-amber/80" />
              <p className="text-[10px] font-medium tracking-[0.22em] uppercase text-rehevo-amber">
                {scenario.label}
              </p>
            </div>

            <h1 className="font-serif text-4xl md:text-5xl leading-[1.08] tracking-tight mb-4">
              {scenario.title}
            </h1>

            <p className="flex items-center gap-2 text-xs text-surface-light/75 mb-5">
              <Clock className="w-3.5 h-3.5" />
              {scenario.duration}
            </p>

            <p className="text-sm text-surface-light/80 leading-relaxed max-w-md mb-8">
              {scenario.longDescription}
            </p>

            {/* How it works, in plain words */}
            <div
              data-tour="setup-how-it-works"
              className="rounded-lg border border-surface-light/15 bg-ink-950/70 p-5 mb-8 max-w-md"
            >
              <h2 className="text-sm font-medium text-surface-light mb-3">
                How this rehearsal works
              </h2>
              <ul className="flex flex-col gap-2 text-sm leading-relaxed text-surface-light/85 list-disc pl-5">
                <li>You can speak or type your answers.</li>
                <li>
                  Your microphone is only used if you choose to speak. No
                  camera is needed.
                </li>
                <li>
                  There are 5 questions, and it takes about 10-15 minutes.
                </li>
                <li>
                  Your AI counterpart asks follow-up questions based on what
                  you say.
                </li>
                <li>
                  If AI is not connected, sample questions and scores are
                  used and labelled demo mode.
                </li>
                <li>
                  When you finish, a report with your scores is saved to
                  your account.
                </li>
              </ul>
            </div>

            {/* Room image */}
            <div className="relative rounded-lg overflow-hidden border border-surface-light/10 aspect-[16/10] mt-auto">
              <Image
                src="/images/scenarios/scenario-setup.png"
                alt=""
                fill
                className="object-cover object-center"
                sizes="(max-width: 1024px) 100vw, 560px"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-ink-950/30 to-transparent" />
            </div>
          </div>

          {/* ── Right: setup form ── */}
          <div className="lg:border-l lg:border-surface-light/10 lg:pl-12 xl:pl-16 flex flex-col">
            <h2 className="font-serif text-3xl md:text-4xl leading-[1.1] tracking-tight mb-3">
              Set the room.
            </h2>
            <p className="text-sm text-surface-light/75 leading-relaxed mb-10 max-w-md">
              The more context you give, the better we can shape your rehearsal.
              Add the details of your situation, your goals, and how challenging
              you want it to be.
            </p>

            <SetupForm scenarioId={id} initialDifficulty={defaultDifficulty} />
          </div>
        </div>
      </div>
    </main>
  );
}
