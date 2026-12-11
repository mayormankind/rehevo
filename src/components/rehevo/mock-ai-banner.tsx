import { MOCK_AI_BANNER, type AiMode } from "@/lib/ai/ai-mode";

/**
 * Visible disclosure whenever sample questions or heuristic scores are
 * standing in for the real AI. Render nothing in live mode.
 */
export function MockAiBanner({
  aiMode,
  fallbackReason,
  tone = "dark",
  className = "",
}: {
  aiMode?: AiMode | null;
  fallbackReason?: string | null;
  tone?: "dark" | "light";
  className?: string;
}) {
  if (aiMode !== "mock") return null;
  const colours =
    tone === "light"
      ? "border-amber-700/40 bg-amber-100/80 text-amber-950"
      : "border-rehevo-amber/50 bg-rehevo-amber/15 text-surface-light";
  return (
    <div
      role="status"
      className={`rounded-lg border px-4 py-3 text-sm leading-relaxed ${colours} ${className}`}
    >
      <strong className="font-semibold">Demo mode. </strong>
      {fallbackReason
        ? `${fallbackReason} These are sample estimates, not a real AI evaluation.`
        : MOCK_AI_BANNER.replace(/^Demo mode: /, "")}
    </div>
  );
}
