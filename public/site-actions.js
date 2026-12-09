// Registers Rehevo's operations with the agent runtime — production mount.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Each action calls a method on the rehearsal room, published by the room itself as
// window.__rehevoPage (see src/components/rehevo/rehearsal-room-client.tsx), so the
// assistant and the page's own buttons follow one set of rules. The bridge is read
// at call time, so this module also imports cleanly in Node tests, where the
// bridge is a stub on globalThis.window.
//
// Operations return {ok: false, reason, field} when they refuse input, before
// changing anything, and throw only on unexpected failures. A throw is reported
// as "unknown".
//
// Production wiring (same origin once mounted):
// - start_session inserts into rehearsal_sessions, or starts the current session
//   when its scenario matches; questions come from POST /api/ai/turn and
//   evaluation from POST /api/ai/evaluate. Both routes already exist and enforce
//   Supabase auth and session ownership.
const SCENARIO_IDS = ["interview", "presentation", "pitch", "defense", "difficult"];

function page() {
  return globalThis.window?.__rehevoPage ?? null;
}

function noBridge() {
  return {
    ok: false,
    reason: "The rehearsal room is not ready yet. Use the page directly, or reload it.",
  };
}

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getRehevoStateAction());
    actions.register(SiteActions.startSessionAction());
    actions.register(SiteActions.getNextQuestionAction());
    actions.register(SiteActions.submitAnswerAction());
    actions.register(SiteActions.evaluateAnswerAction());
    actions.register(SiteActions.endSessionAction());
  }

  static getRehevoStateAction() {
    return {
      name: "get_rehevo_state",
      description:
        "Read the rehearsal page: the five scenarios Rehevo offers, the current session (scenario, context, goal, difficulty, status), the current question, how many of the 5 questions are asked and answered, all turns so far, any evaluations, and the summary when the session ended. Call it before answering about scenarios, sessions, questions or scores, and again in each turn that needs it: the visitor can also use the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: async () => {
        const bridge = page();
        if (!bridge) return noBridge();
        return bridge.getState();
      },
    };
  }

  static startSessionAction() {
    return {
      name: "start_session",
      description:
        "Start a new rehearsal session for one of the five scenarios. Call it only when the visitor asks, with a scenario id from website_get_rehevo_state, the context they gave (what is happening), an optional goal, and difficulty 1 to 5 (1 Calm, 5 Intense). Returns the new session with its first question. Starting again replaces the session on this page.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["scenarioId"],
        properties: {
          scenarioId: {
            type: "string",
            enum: SCENARIO_IDS,
            description: "Scenario id from website_get_rehevo_state: interview, presentation, pitch, defense, or difficult.",
          },
          context: {
            type: "string",
            maxLength: 500,
            description: "What is happening, in the visitor's own words. Empty when they gave none.",
          },
          goal: {
            type: "string",
            maxLength: 500,
            description: "What the visitor wants to accomplish. Optional; empty when they gave none.",
          },
          difficulty: {
            type: "integer",
            minimum: 1,
            maximum: 5,
            default: 3,
            description: "Intensity from 1 (Calm) to 5 (Intense). Default 3 when the visitor did not say.",
          },
        },
      },
      execute: async (args) => {
        const bridge = page();
        if (!bridge) return noBridge();
        return bridge.startSession(args);
      },
    };
  }

  static getNextQuestionAction() {
    return {
      name: "get_next_question",
      description:
        "Read the current question of the active rehearsal, with its number out of 5. Call it when the visitor asks what they are being asked, or before evaluating an answer. Refuses when no session has started or when the session is finished.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: async () => {
        const bridge = page();
        if (!bridge) return noBridge();
        return bridge.getNextQuestion();
      },
    };
  }

  static submitAnswerAction() {
    return {
      name: "submit_answer",
      description:
        "Save the visitor's typed answer to the current question and move to the next one. Call it only when the visitor asks, with their exact answer. After the fifth answer the rehearsal completes. Returns the updated state with the next question, or ok false with a reason when the answer is empty or too long.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["answer"],
        properties: {
          answer: {
            type: "string",
            minLength: 1,
            maxLength: 2000,
            description: "The visitor's answer to the current question, exactly as they gave it.",
          },
        },
      },
      execute: async (args) => {
        const bridge = page();
        if (!bridge) return noBridge();
        return bridge.submitAnswer(args);
      },
    };
  }

  static evaluateAnswerAction() {
    return {
      name: "evaluate_answer",
      description:
        "Score one answer the visitor already gave: overall score 0 to 100, the five dimensions (Composure, Clarity, Specificity, Reasoning, Delivery), the one most important observation, and the weakest dimension. Call it with the exact question and the visitor's exact answer, both from the page's own turns — never invent either. Scores are practice feedback, not a hiring assessment. The site scores with its own evaluation route.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["question", "answer"],
        properties: {
          question: {
            type: "string",
            minLength: 1,
            maxLength: 500,
            description: "The exact question from the page, from website_get_rehevo_state or website_get_next_question.",
          },
          answer: {
            type: "string",
            minLength: 1,
            maxLength: 2000,
            description: "The visitor's exact answer to that question, from website_get_rehevo_state.",
          },
        },
      },
      execute: async (args) => {
        const bridge = page();
        if (!bridge) return noBridge();
        return bridge.evaluateAnswer(args);
      },
    };
  }

  static endSessionAction() {
    return {
      name: "end_session",
      description:
        "End the current rehearsal and show its summary: average score, the five dimension averages, the one-line summary, and the weakest moment. In the turn you call it, first call website_get_rehevo_state and wait for its result: this needs its current version, and results from earlier turns are not kept. The browser asks the visitor to confirm. The site refuses a stale expectedVersion. Returns the summary.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["expectedVersion"],
        properties: {
          expectedVersion: {
            type: "integer",
            minimum: 0,
            description: "The latest version in this turn, from website_get_rehevo_state, or from a session change made after that read.",
          },
        },
      },
      execute: async (args) => {
        const bridge = page();
        if (!bridge) return noBridge();
        return bridge.endSession(args);
      },
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
