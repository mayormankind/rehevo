import { describe, expect, test } from "bun:test";
import {
  aggregateReport,
  clampScore,
  isPersistedReport,
  normalizeDimensions,
  persistedReportFromRow,
  REPORT_DIMENSIONS,
  SCORE_SCALE_NOTE,
  weakestMoment,
  type ReportMoment,
} from "./report";

function moment(overrides: Partial<ReportMoment> = {}): ReportMoment {
  return {
    turnNumber: 1,
    prompt: "Walk me through a decision that did not work out.",
    response: "I shipped early and learned from the feedback.",
    score: 60,
    observation: "Good direction, add a concrete example.",
    dimension: "Specificity",
    dimensions: REPORT_DIMENSIONS.map((label) => ({ label, value: 60 })),
    ...overrides,
  };
}

describe("clampScore", () => {
  test("clamps and rounds into 0..100", () => {
    expect(clampScore(150)).toBe(100);
    expect(clampScore(-5)).toBe(0);
    expect(clampScore(62.6)).toBe(63);
    expect(clampScore("not a number")).toBe(0);
    expect(clampScore(undefined)).toBe(0);
  });
});

describe("aggregateReport", () => {
  test("empty input scores zero with plain wording", () => {
    const out = aggregateReport([]);
    expect(out.overallScore).toBe(0);
    expect(out.dimensions).toEqual(
      REPORT_DIMENSIONS.map((label) => ({ label, value: 0 }))
    );
    expect(out.summary).toContain("No answers");
    expect(out.weakestMoment).toBeNull();
  });

  test("averages moment scores and each canonical dimension", () => {
    const out = aggregateReport([
      moment({
        score: 80,
        dimensions: REPORT_DIMENSIONS.map((label) => ({
          label,
          value: label === "Specificity" ? 40 : 80,
        })),
      }),
      moment({
        turnNumber: 3,
        score: 60,
        dimensions: REPORT_DIMENSIONS.map((label) => ({
          label,
          value: label === "Specificity" ? 60 : 60,
        })),
      }),
    ]);
    expect(out.overallScore).toBe(70);
    expect(out.dimensions.map((d) => d.label)).toEqual([
      ...REPORT_DIMENSIONS,
    ]);
    expect(
      out.dimensions.find((d) => d.label === "Specificity")?.value
    ).toBe(50);
    expect(out.dimensions.find((d) => d.label === "Clarity")?.value).toBe(70);
    expect(out.feedback).toContain("specificity");
    expect(out.feedback).toContain("50/100");
  });

  test("clamps out-of-range moment scores", () => {
    const out = aggregateReport([
      moment({ score: 250 }),
      moment({ turnNumber: 3, score: -50 }),
    ]);
    expect(out.overallScore).toBe(50);
  });

  test("a dimension no moment carries falls back to the overall score", () => {
    const out = aggregateReport([
      moment({
        score: 66,
        dimensions: [{ label: "Clarity", value: 90 }],
      }),
    ]);
    expect(out.dimensions.find((d) => d.label === "Clarity")?.value).toBe(90);
    expect(out.dimensions.find((d) => d.label === "Delivery")?.value).toBe(66);
  });

  test("summary thresholds are plain and score-based", () => {
    expect(aggregateReport([moment({ score: 90 })]).summary).toContain(
      "composed"
    );
    expect(aggregateReport([moment({ score: 30 })]).summary).toContain(
      "survival"
    );
  });
});

describe("weakestMoment", () => {
  test("picks the lowest score, earliest on a tie", () => {
    const a = moment({ turnNumber: 1, score: 50 });
    const b = moment({ turnNumber: 3, score: 40 });
    const c = moment({ turnNumber: 5, score: 40 });
    expect(weakestMoment([a, b, c])?.turnNumber).toBe(3);
    expect(weakestMoment([])).toBeNull();
  });
});

describe("normalizeDimensions", () => {
  test("keeps well-formed pairs and clamps values", () => {
    expect(
      normalizeDimensions([
        { label: "Clarity", value: 130 },
        { label: "", value: 10 },
        { value: 10 },
        "nope",
        null,
      ])
    ).toEqual([{ label: "Clarity", value: 100 }]);
    expect(normalizeDimensions(undefined)).toEqual([]);
    expect(normalizeDimensions("Clarity")).toEqual([]);
  });
});

describe("persistedReportFromRow / isPersistedReport", () => {
  const row = {
    id: "r1",
    session_id: "s1",
    user_id: "u1",
    overall_score: 70,
    dimensions: [{ label: "Clarity", value: 70 }],
    summary: "You found your footing as the questions got harder.",
    feedback: "Your weakest area was specificity (50/100).",
    moments: [
      {
        turnNumber: 1,
        timestamp: "00:45",
        prompt: "Q?",
        response: "A.",
        score: 70,
        observation: "Solid.",
        dimension: "Specificity",
        dimensions: [{ label: "Clarity", value: 70 }],
      },
      { bogus: true },
    ],
    ai_mode: "mock",
    model: "mock-heuristic",
    evaluated_at: "2026-12-11T12:00:00.000Z",
    created_at: "2026-12-11T12:00:00.000Z",
    updated_at: "2026-12-11T12:00:00.000Z",
  };

  test("maps a database row to the camelCase report shape", () => {
    const report = persistedReportFromRow(row);
    expect(report).not.toBeNull();
    expect(report?.sessionId).toBe("s1");
    expect(report?.overallScore).toBe(70);
    expect(report?.aiMode).toBe("mock");
    expect(report?.model).toBe("mock-heuristic");
    expect(report?.moments).toHaveLength(1);
    expect(report?.moments[0].timestamp).toBe("00:45");
    expect(isPersistedReport(report)).toBe(true);
  });

  test("unknown ai_mode is treated as mock, never live", () => {
    const report = persistedReportFromRow({ ...row, ai_mode: "surprise" });
    expect(report?.aiMode).toBe("mock");
  });

  test("rejects rows that are not usable reports", () => {
    expect(persistedReportFromRow(null)).toBeNull();
    expect(persistedReportFromRow({})).toBeNull();
    expect(persistedReportFromRow({ ...row, session_id: "" })).toBeNull();
    expect(isPersistedReport(row)).toBe(false);
    expect(isPersistedReport(null)).toBe(false);
  });
});

describe("SCORE_SCALE_NOTE", () => {
  test("explains the /100 scale in plain words", () => {
    expect(SCORE_SCALE_NOTE).toContain("out of 100");
    expect(SCORE_SCALE_NOTE).toContain("55 to 75");
  });
});
