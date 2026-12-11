export type AiMode = "live" | "mock";

export const MOCK_AI_BANNER =
  "Demo mode: AI is not connected, so these questions and scores are sample estimates, not a real AI evaluation.";

export const MOCK_FALLBACK_REASON =
  "AI is not connected right now, so sample questions and estimated scores are being used.";

export function aiModeFields(aiMode: AiMode): {
  aiMode: AiMode;
  fallbackReason: string | null;
} {
  return {
    aiMode,
    fallbackReason: aiMode === "mock" ? MOCK_FALLBACK_REASON : null,
  };
}

/** Plain label for a saved report, so live and demo scores are never confused. */
export function reportAiLabel(aiMode: AiMode | null | undefined): string {
  return aiMode === "mock"
    ? "Demo mode: sample estimates, not a real AI evaluation"
    : "Live AI evaluation";
}

export function isMockAi(value: unknown): boolean {
  return value === "mock";
}

/** Server log line. Category only: never user text, prompts, or secrets. */
export function logAiFallback(surface: string, category: string): void {
  console.warn(`[rehevo] ai fallback surface=${surface} category=${category}`);
}
