import { describe, expect, test } from "bun:test";
import {
  buildTourSteps,
  parseStoredTourStep,
  TOUR_SESSION_KEY,
  TOUR_SHOW_EVENT,
} from "./tour-steps";

const FIRST_TIME = { hasSessions: false, hasCompleted: false, hasReport: false };
const NO_IDS = { latestCompletedSessionId: null, latestReportSessionId: null };

describe("onboarding tour steps", () => {
  test("first-time user gets the base walkthrough in order", () => {
    const steps = buildTourSteps(FIRST_TIME, NO_IDS);
    expect(steps.map((s) => s.id)).toEqual([
      "welcome",
      "next-rep",
      "scenario-cards",
      "scenario-search",
      "setup-context",
      "setup-intensity",
      "setup-how-it-works",
      "enter-room",
      "sessions-list",
      "sessions-stats",
      "moments-list",
      "settings-profile",
      "show-tour-again",
    ]);
    expect(steps.map((s) => s.route)).toEqual([
      "/dashboard",
      "/dashboard",
      "/dashboard",
      "/scenarios",
      "/scenarios/interview/setup",
      "/scenarios/interview/setup",
      "/scenarios/interview/setup",
      "/scenarios/interview/setup",
      "/sessions",
      "/sessions",
      "/moments",
      "/settings",
      "/settings",
    ]);
  });

  test("every step has a data-tour selector, title and plain copy", () => {
    const steps = buildTourSteps(
      { hasSessions: true, hasCompleted: true, hasReport: true },
      { latestCompletedSessionId: "s1", latestReportSessionId: "s1" }
    );
    for (const step of steps) {
      expect(step.selector).toMatch(/^\[data-tour="[a-z-]+"\]$/);
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.description.length).toBeGreaterThan(40);
      expect(step.description).not.toContain("—");
      expect(step.title).not.toContain("—");
      expect(step.route.startsWith("/")).toBe(true);
    }
    const selectors = steps.map((s) => s.selector);
    expect(new Set(selectors).size).toBe(selectors.length);
  });

  test("welcome copy sets honest expectations", () => {
    const [welcome] = buildTourSteps(FIRST_TIME, NO_IDS);
    expect(welcome.description).toContain("5 questions");
    expect(welcome.description).toContain("speak or type");
    expect(welcome.description).toContain("10 to 15 minutes");
    expect(welcome.description).toContain("report");
  });

  test("no dynamic reflection or report steps without a saved report", () => {
    const completedNoReport = buildTourSteps(
      { hasSessions: true, hasCompleted: true, hasReport: false },
      { latestCompletedSessionId: "s1", latestReportSessionId: null }
    );
    expect(completedNoReport.some((s) => s.id === "report-summary")).toBe(false);
    expect(
      completedNoReport.some((s) => s.id === "reflection-dimensions")
    ).toBe(false);
    // The sessions step explains reflection and report instead.
    const sessions = completedNoReport.find((s) => s.id === "sessions-list");
    expect(sessions?.description).toContain("reflection");
    expect(sessions?.description).toContain("report");
  });

  test("saved report inserts real reflection and report steps", () => {
    const steps = buildTourSteps(
      { hasSessions: true, hasCompleted: true, hasReport: true },
      { latestCompletedSessionId: "abc", latestReportSessionId: "abc" }
    );
    const ids = steps.map((s) => s.id);
    expect(ids.indexOf("reflection-dimensions")).toBe(
      ids.indexOf("sessions-stats") + 1
    );
    expect(ids.indexOf("report-summary")).toBe(
      ids.indexOf("reflection-dimensions") + 1
    );
    expect(ids.indexOf("moments-list")).toBe(ids.indexOf("report-summary") + 1);

    const reflection = steps.find((s) => s.id === "reflection-dimensions");
    expect(reflection?.route).toBe("/rehearsal/abc/review");
    expect(reflection?.selector).toBe('[data-tour="reflection-dimensions"]');
    const report = steps.find((s) => s.id === "report-summary");
    expect(report?.route).toBe("/reports/abc");
    expect(report?.selector).toBe('[data-tour="report-summary"]');
  });

  test("already-done parts are labelled, first-time copy is not", () => {
    const returning = buildTourSteps(
      { hasSessions: true, hasCompleted: true, hasReport: true },
      { latestCompletedSessionId: "abc", latestReportSessionId: "abc" }
    );
    for (const id of [
      "enter-room",
      "sessions-list",
      "sessions-stats",
      "reflection-dimensions",
      "report-summary",
      "moments-list",
    ]) {
      const step = returning.find((s) => s.id === id);
      expect(step?.description.startsWith("You have already done this part.")).toBe(
        true
      );
    }
    const firstTime = buildTourSteps(FIRST_TIME, NO_IDS);
    for (const step of firstTime) {
      expect(step.description).not.toContain("already done");
    }
  });

  test("stored step parsing is strict", () => {
    expect(parseStoredTourStep("0", 13)).toBe(0);
    expect(parseStoredTourStep("12", 13)).toBe(12);
    expect(parseStoredTourStep("13", 13)).toBeNull();
    expect(parseStoredTourStep("-1", 13)).toBeNull();
    expect(parseStoredTourStep("nope", 13)).toBeNull();
    expect(parseStoredTourStep(null, 13)).toBeNull();
    expect(parseStoredTourStep("3", 0)).toBeNull();
  });

  test("shared keys are stable for other components", () => {
    expect(TOUR_SESSION_KEY).toBe("rehevo:tour-step");
    expect(TOUR_SHOW_EVENT).toBe("rehevo:show-tour");
  });
});
