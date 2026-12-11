import { MOCK_AI_BANNER, reportAiLabel, type AiMode } from "@/lib/ai/ai-mode";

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

/**
 * Small saved-report label. Live reports say so plainly, demo reports
 * keep the sample-estimate wording, so the two are never confused.
 */
export function AiModeLabel({
  aiMode,
  savedLabel,
  tone = "dark",
  className = "",
}: {
  aiMode?: AiMode | null;
  savedLabel?: string | null;
  tone?: "dark" | "light";
  className?: string;
}) {
  if (!aiMode) return null;
  const mock = aiMode === "mock";
  const colours = mock
    ? tone === "light"
      ? "border-amber-700/50 bg-amber-100/90 text-amber-950"
      : "border-rehevo-amber/60 bg-rehevo-amber/15 text-surface-light"
    : tone === "light"
      ? "border-[#3d2b1a]/35 bg-white/70 text-[#3d2b1a]"
      : "border-surface-light/30 bg-surface-light/10 text-surface-light";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium ${colours} ${className}`}
    >
      {reportAiLabel(aiMode)}
      {savedLabel ? ` · Saved ${savedLabel}` : ""}
    </span>
  );
}
