import { describe, expect, test } from "bun:test";
import { aiModeFields, isMockAi, MOCK_AI_BANNER, reportAiLabel } from "./ai-mode";

describe("ai mode disclosure", () => {
  test("live mode has no fallback reason", () => {
    expect(aiModeFields("live")).toEqual({ aiMode: "live", fallbackReason: null });
  });
  test("mock mode explains itself in plain words", () => {
    const fields = aiModeFields("mock");
    expect(fields.aiMode).toBe("mock");
    expect(fields.fallbackReason).toContain("sample");
    expect(MOCK_AI_BANNER).toContain("not a real AI evaluation");
  });
  test("saved report label says live or demo in plain words", () => {
    expect(reportAiLabel("live")).toBe("Live AI evaluation");
    expect(reportAiLabel("mock")).toContain("sample estimates");
    expect(reportAiLabel("mock")).toContain("not a real AI evaluation");
  });
  test("only the exact mock value counts as mock", () => {
    expect(isMockAi("mock")).toBe(true);
    expect(isMockAi("live")).toBe(false);
    expect(isMockAi(undefined)).toBe(false);
  });
});
