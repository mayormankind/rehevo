"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";

/**
 * Explicit, user-triggered report generation. Nothing is evaluated until
 * this is clicked, and the demo-mode disclosure is shown before the click
 * so sample scores are never a surprise.
 */
export function GenerateReportButton({
  sessionId,
  tone = "dark",
  label = "Generate report",
}: {
  sessionId: string;
  tone?: "dark" | "light";
  label?: string;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [state, setState] = useState<"idle" | "loading" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    if (state === "loading") return;
    setState("loading");
    setError(null);
    try {
      const res = await fetch(`/api/reports/${sessionId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(60_000),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        report?: unknown;
      } | null;
      if (!res.ok || !data?.report) {
        throw new Error(
          data?.error ??
            "Your report could not be generated right now. Your answers are saved, so you can try again."
        );
      }
      setState("done");
      // Refresh the server-rendered reflection, report and sessions
      // data in place, so saved scores appear without a manual reload.
      // The generate route also revalidates those paths server side,
      // which clears the client router cache for them.
      startTransition(() => {
        router.refresh();
      });
    } catch (e) {
      setState("idle");
      setError(
        e instanceof Error && e.message
          ? e.message
          : "Your report could not be generated right now. Your answers are saved, so you can try again."
      );
    }
  };

  const noteClass =
    tone === "light"
      ? "text-sm leading-relaxed text-[#3d2b1a]/80"
      : "text-sm leading-relaxed text-surface-light/75";
  const errorClass =
    tone === "light" ? "text-sm text-red-800" : "text-sm text-red-300";

  return (
    <div className="flex flex-col items-start gap-3">
      <p className={noteClass}>
        Generating a report evaluates your saved answers and saves the scores,
        so they stay the same every time you open them. If AI is not
        connected, the scores are sample estimates and the report will be
        labelled demo mode.
      </p>
      <button
        type="button"
        onClick={() => void generate()}
        disabled={state !== "idle"}
        className="inline-flex items-center justify-center gap-2 rounded-full bg-rehevo-amber px-6 py-3 text-sm font-medium text-ink-950 transition-colors hover:bg-rehevo-amber/90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {state === "loading"
          ? "Generating report…"
          : state === "done"
            ? "Report saved"
            : label}
        <ArrowRight className="h-4 w-4" />
      </button>
      {error && (
        <p role="alert" className={errorClass}>
          {error}
        </p>
      )}
    </div>
  );
}
