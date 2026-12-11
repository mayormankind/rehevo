import { describe, expect, test } from "bun:test";
import { DEMO_LABEL, DEMO_PRICING_NOTE, DEMO_REPORT, DEMO_TURNS } from "./demo-data";

describe("public demo data", () => {
  test("is clearly labelled sample only", () => {
    expect(DEMO_LABEL).toContain("sample only");
  });
  test("has a sample conversation and report", () => {
    expect(DEMO_TURNS.length).toBeGreaterThanOrEqual(4);
    expect(DEMO_REPORT.dimensions).toHaveLength(5);
    for (const d of DEMO_REPORT.dimensions) {
      expect(d.value).toBeGreaterThanOrEqual(0);
      expect(d.value).toBeLessThanOrEqual(100);
    }
  });
  test("pricing note invents no price", () => {
    expect(DEMO_PRICING_NOTE).toContain("no paid plan live today");
    expect(DEMO_PRICING_NOTE).not.toMatch(/\$\d|NGN|per month/);
  });
});
