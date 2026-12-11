/**
 * Pure definition of the Rehevo onboarding spotlight tour.
 *
 * No React, no driver.js, no DOM here, so the step list, routes,
 * selectors and copy can be unit tested on their own. The client
 * component in src/components/rehevo/onboarding-tour.tsx turns these
 * definitions into driver.js steps and handles cross-page resume.
 */

export const TOUR_SESSION_KEY = "rehevo:tour-step";
export const TOUR_SHOW_EVENT = "rehevo:show-tour";

export interface TourProgress {
  hasSessions: boolean;
  hasCompleted: boolean;
  hasReport: boolean;
}

export interface TourProgressIds {
  latestCompletedSessionId: string | null;
  latestReportSessionId: string | null;
}

export const EMPTY_TOUR_PROGRESS: TourProgress = {
  hasSessions: false,
  hasCompleted: false,
  hasReport: false,
};

export interface TourStepDef {
  id: string;
  route: string;
  selector: string;
  title: string;
  description: string;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  /** When this part is already done, the copy says so up front. */
  progressKey?: keyof TourProgress;
}

const ALREADY_DONE = "You have already done this part. ";

function baseSteps(): TourStepDef[] {
  return [
    {
      id: "welcome",
      route: "/dashboard",
      selector: '[data-tour="dashboard-hero"]',
      title: "Welcome to Rehevo",
      description:
        "This is your private room to practise hard conversations before they happen for real. Each rehearsal is 5 questions. You can speak or type, it takes about 10 to 15 minutes, and you get a report at the end. This tour just shows you around. Nothing starts yet.",
      side: "bottom",
    },
    {
      id: "next-rep",
      route: "/dashboard",
      selector: '[data-tour="next-rep"]',
      title: "Your next rep",
      description:
        "This is the scenario Rehevo suggests for you next. Have a look, but do not start it yet. The tour will walk you through setup first.",
      side: "bottom",
    },
    {
      id: "scenario-cards",
      route: "/dashboard",
      selector: '[data-tour="scenario-cards"]',
      title: "More scenarios",
      description:
        "These are other moments you can practise, like interviews, pitches and difficult conversations. Pick the one that feels closest to what is coming up for you.",
      side: "top",
    },
    {
      id: "scenario-search",
      route: "/scenarios",
      selector: '[data-tour="scenario-search"]',
      title: "Find your moment",
      description:
        "Search or browse here to choose the conversation you want to practise. Each card below is one kind of moment, with its own questions.",
      side: "bottom",
    },
    {
      id: "setup-context",
      route: "/scenarios/interview/setup",
      selector: '[data-tour="setup-context"]',
      title: "Add a little context",
      description:
        "Tell Rehevo what this conversation is about and what you want from it. Both boxes are optional, but a sentence or two makes the questions feel much more real. Opening this page does not start anything.",
      side: "top",
      align: "start",
    },
    {
      id: "setup-intensity",
      route: "/scenarios/interview/setup",
      selector: '[data-tour="setup-intensity"]',
      title: "Choose the intensity",
      description:
        "Supportive is gentle and encouraging. Hostile pushes back hardest, like the real thing on a bad day. Start where you feel comfortable. You can save a default intensity in Account settings.",
      side: "bottom",
      align: "start",
    },
    {
      id: "setup-how-it-works",
      route: "/scenarios/interview/setup",
      selector: '[data-tour="setup-how-it-works"]',
      title: "How the room works",
      description:
        "You can speak or type your answers. Your microphone is only used if you choose to speak, and there is no camera. You answer 5 questions from an AI counterpart. If AI is not connected, the sample questions are clearly labelled as samples.",
      side: "top",
    },
    {
      id: "enter-room",
      route: "/scenarios/interview/setup",
      selector: '[data-tour="enter-room"]',
      title: "Enter the room",
      description:
        "This button starts your rehearsal. The tour will not click it for you. Inside, you answer by voice or typing, follow up questions adapt to what you say, and you can pause or exit at any time. Finish all 5 questions to unlock your reflection and report.",
      side: "top",
      progressKey: "hasSessions",
    },
    {
      id: "sessions-list",
      route: "/sessions",
      selector: '[data-tour="sessions-list"]',
      title: "Your sessions",
      description:
        "Every rehearsal you start is saved here with its status. Completed sessions show a saved score out of 100. Older sessions without a saved report are labelled that way, so you know what is real. After you finish a rehearsal, this is also where you open your reflection and your report.",
      side: "top",
      align: "start",
      progressKey: "hasSessions",
    },
    {
      id: "sessions-stats",
      route: "/sessions",
      selector: '[data-tour="sessions-stats"]',
      title: "Your progress",
      description:
        "These numbers sum up your practice so far, including how many sessions you have finished and your average saved score. Watch them move as you do more reps.",
      side: "left",
      align: "start",
      progressKey: "hasCompleted",
    },
    {
      id: "moments-list",
      route: "/moments",
      selector: '[data-tour="moments-list"]',
      title: "Moments",
      description:
        "Moments are the individual answers that mattered most, especially your weakest ones. Revisit a moment to see what happened, then run a short drill to try that answer again.",
      side: "top",
      align: "start",
      progressKey: "hasCompleted",
    },
    {
      id: "settings-profile",
      route: "/settings",
      selector: '[data-tour="settings-profile"]',
      title: "Your account",
      description:
        "This is your account page, with your profile and your real rehearsal count. Nothing here is made up.",
      side: "bottom",
    },
    {
      id: "show-tour-again",
      route: "/settings",
      selector: '[data-tour="show-tour-again"]',
      title: "See this tour again",
      description:
        "Use this button any time you want to walk through Rehevo again. Help, the demo and pricing are linked nearby. In the Privacy tab you can export your data or delete your account, so read that part carefully before you touch anything there.",
      side: "top",
    },
  ];
}

/**
 * Build the full step list for a user.
 *
 * A first-time user has no finished rehearsal to look at, so the
 * reflection and report are explained from the Sessions page. When a
 * saved report already exists, real reflection and report steps for
 * that session are inserted after the Sessions steps instead.
 */
export function buildTourSteps(
  progress: TourProgress = EMPTY_TOUR_PROGRESS,
  ids: TourProgressIds = {
    latestCompletedSessionId: null,
    latestReportSessionId: null,
  }
): TourStepDef[] {
  const steps = baseSteps();

  if (progress.hasReport && ids.latestReportSessionId) {
    const reportId = ids.latestReportSessionId;
    const insertAt = steps.findIndex((s) => s.id === "moments-list");
    const dynamic: TourStepDef[] = [
      {
        id: "reflection-dimensions",
        route: `/rehearsal/${reportId}/review`,
        selector: '[data-tour="reflection-dimensions"]',
        title: "Your reflection",
        description:
          "This breaks your answers down by dimension, so you can see where you were clear and where you lost ground. The weakest moments are the best place to practise again.",
        side: "top",
        progressKey: "hasReport",
      },
      {
        id: "report-summary",
        route: `/reports/${reportId}`,
        selector: '[data-tour="report-summary"]',
        title: "Your report",
        description:
          "This is the saved report for a finished rehearsal, with your score and the main things to work on next. You can come back to it any time from Sessions.",
        side: "bottom",
        progressKey: "hasReport",
      },
    ];
    steps.splice(insertAt === -1 ? steps.length : insertAt, 0, ...dynamic);
  }

  return steps.map((step) =>
    step.progressKey && progress[step.progressKey]
      ? { ...step, description: ALREADY_DONE + step.description }
      : step
  );
}

/** Parse a stored step index, returning null for anything unusable. */
export function parseStoredTourStep(
  value: string | null,
  totalSteps: number
): number | null {
  if (value === null || totalSteps <= 0) return null;
  const index = Number.parseInt(value, 10);
  if (!Number.isInteger(index) || index < 0 || index >= totalSteps) {
    return null;
  }
  return index;
}
