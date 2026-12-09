// Mount checks for the agentified Rehevo site: the network, manifest and
// discovery files copied into public/, plus the production site actions and
// assistant mount that talk to the real rehearsal room through
// window.__rehevoPage. Run: node --test "tests/*.test.mjs"
// These tests use the mounted files in public/ with a stub room bridge. They
// do not call an LLM provider, Supabase, or any real route.
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../public/runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../public/runtime/kernel.js";
import { registerActions } from "../public/site-actions.js";
import { AssistantMount } from "../public/site.js";

const PUBLIC = new URL("../public/", import.meta.url);
const BASE = "http://localhost:3000/";
const NETWORK_NAME = "rehevo";
const ACTION_NAMES = [
  "get_rehevo_state",
  "start_session",
  "get_next_question",
  "submit_answer",
  "evaluate_answer",
  "end_session",
];
const ACTION_EFFECTS = {
  get_rehevo_state: "read",
  start_session: "write",
  get_next_question: "read",
  submit_answer: "write",
  evaluate_answer: "read",
  end_session: "irreversible",
};

async function readJson(path) {
  return JSON.parse(await readFile(new URL(path, PUBLIC), "utf8"));
}

async function exists(path) {
  try {
    await access(new URL(path, PUBLIC));
    return true;
  } catch {
    return false;
  }
}

// A stand-in for the rehearsal room's window.__rehevoPage bridge. It records
// every call and answers with fixed values, so the tests check that the
// mounted actions delegate to the bridge instead of doing the work themselves.
function stubBridge() {
  const calls = [];
  return {
    calls,
    getState: async () => ({
      ok: true,
      scenarios: ["interview", "presentation", "pitch", "defense", "difficult"],
      session: { scenarioId: "interview", status: "active" },
      currentQuestion: "Walk me through a decision you made that didn't work out.",
      asked: 1,
      answered: 0,
      totalQuestions: 5,
      turns: [],
      evaluations: [],
      summary: null,
      version: 1,
    }),
    startSession: async (args) => {
      calls.push(["startSession", args]);
      return {
        ok: true,
        session: { scenarioId: args.scenarioId, status: "active" },
        question: "Walk me through a decision you made that didn't work out.",
      };
    },
    getNextQuestion: async () => {
      calls.push(["getNextQuestion"]);
      return {
        ok: true,
        question: "Walk me through a decision you made that didn't work out.",
        number: 1,
        total: 5,
      };
    },
    submitAnswer: async (args) => {
      calls.push(["submitAnswer", args]);
      return { ok: true, nextQuestion: "How did you communicate that decision to your team?" };
    },
    evaluateAnswer: async (args) => {
      calls.push(["evaluateAnswer", args]);
      return {
        ok: true,
        score: 82,
        dimensions: { Composure: 80, Clarity: 85, Specificity: 78, Reasoning: 84, Delivery: 83 },
        observation: "Clear structure, add one concrete example.",
        weakest: "Specificity",
      };
    },
    endSession: async (args) => {
      calls.push(["endSession", args]);
      return { ok: true, summary: { averageScore: 82, weakestMoment: "Question 1" } };
    },
    checkEndSession: async (args) => {
      calls.push(["checkEndSession", args]);
      if (args.expectedVersion === 999) {
        return { ok: false, reason: "This rehearsal has moved on. Read its latest state first." };
      }
      return {
        ok: true,
        scenarioTitle: "Interview",
        answersGiven: 2,
        totalQuestions: 5,
        status: "active",
      };
    },
  };
}

function mountBridge(bridge) {
  globalThis.window = bridge ? { __rehevoPage: bridge } : undefined;
}

async function mountedRegistry(bridge) {
  mountBridge(bridge);
  const registry = new ActionRegistry();
  await registerActions({
    register: registry.register.bind(registry, { base: BASE, network: NETWORK_NAME }),
  });
  return registry;
}

test("manifest, network and discovery files are present and parse", async () => {
  const manifest = await readJson("agent-manifest.json");
  assert.equal(manifest.actions.module, "./site-actions.js");
  assert.equal(manifest.networks[0].hocon, "./rehevo.network.json");
  assert.equal(manifest.actions.bridge, "./bridge/action-bridge.html");
  assert.deepEqual(manifest.actions.agentTools, ACTION_NAMES);

  const config = await readJson("rehevo.network.json");
  const toolNames = (config.tools || []).map((t) => t.name);
  for (const agent of ["rehevo_coach", "question_generator", "answer_evaluator"]) {
    assert.ok(toolNames.includes(agent), `network is missing agent ${agent}`);
  }

  // Every file the manifest points at exists in public/.
  for (const path of [
    "site-actions.js",
    "site.js",
    "assistant.css",
    "rehevo.network.json",
    "bridge/action-bridge.html",
    "bridge/agent-manifest.json",
    "runtime/index.js",
    "runtime/kernel.js",
    "runtime/actions.js",
    "runtime/runner.js",
    ".well-known/nsdeploy.json",
    ".well-known/nsdeploy-agent.json",
  ]) {
    assert.ok(await exists(path), `public/${path} is missing`);
  }

  // Discovery files parse as JSON.
  await readJson(".well-known/nsdeploy.json");
  await readJson(".well-known/nsdeploy-agent.json");
  await readJson("bridge/agent-manifest.json");

  // The assistant stylesheet is present and non-trivial.
  const css = await readFile(new URL("assistant.css", PUBLIC), "utf8");
  assert.ok(css.length > 1000, "assistant.css looks empty");
  assert.ok(css.includes("assistant"), "assistant.css has no assistant styles");
});

test("the demo shell's test doubles were not copied into the app", async () => {
  assert.equal(await exists("index.html"), false, "demo shell index.html must not be in public/");
  assert.equal(await exists("script.js"), false, "demo shell script.js must not be in public/");
});

test("the mounted network validates with no errors", async () => {
  const config = await readJson("rehevo.network.json");
  const network = new AgentNetwork(config, NETWORK_NAME);
  const { errors } = validateNetwork(network);
  assert.deepEqual(errors, []);
});

test("the mounted actions register all six tools with the right effects", async () => {
  const registry = await mountedRegistry(stubBridge());
  const catalog = registry.catalog({ base: BASE, network: NETWORK_NAME });
  assert.deepEqual(
    catalog.map((entry) => entry.name),
    ACTION_NAMES,
  );
  for (const entry of catalog) {
    assert.equal(entry.effect, ACTION_EFFECTS[entry.name], `${entry.name} has the wrong effect`);
    assert.equal(entry.inputSchema.type, "object", `${entry.name} input is not an object`);
  }
});

test("each mounted action delegates to the room bridge", async () => {
  const bridge = stubBridge();
  const registry = await mountedRegistry(bridge);
  // catalog() drops execute, so take the full entries for calling them.
  const entries = new Map(
    [...registry.entries.values()]
      .filter((entry) => entry.base === BASE && entry.network === NETWORK_NAME)
      .map((entry) => [entry.name, entry]),
  );

  const state = await entries.get("get_rehevo_state").execute({});
  assert.equal(state.ok, true);
  assert.equal(state.currentQuestion, "Walk me through a decision you made that didn't work out.");

  const started = await entries.get("start_session").execute({
    scenarioId: "interview",
    context: "Junior frontend interview",
    goal: "Stay composed under pressure",
    difficulty: 3,
  });
  assert.equal(started.ok, true);
  assert.deepEqual(bridge.calls[0], [
    "startSession",
    {
      scenarioId: "interview",
      context: "Junior frontend interview",
      goal: "Stay composed under pressure",
      difficulty: 3,
    },
  ]);

  const next = await entries.get("get_next_question").execute({});
  assert.equal(next.ok, true);
  assert.equal(next.number, 1);

  const submitted = await entries.get("submit_answer").execute({ answer: "My answer." });
  assert.equal(submitted.ok, true);
  assert.deepEqual(bridge.calls[2], ["submitAnswer", { answer: "My answer." }]);

  const scored = await entries.get("evaluate_answer").execute({
    question: "Walk me through a decision you made that didn't work out.",
    answer: "My answer.",
  });
  assert.equal(scored.ok, true);
  assert.equal(scored.score, 82);
  assert.equal(scored.weakest, "Specificity");
  assert.deepEqual(Object.keys(scored.dimensions), [
    "Composure",
    "Clarity",
    "Specificity",
    "Reasoning",
    "Delivery",
  ]);

  const ended = await entries.get("end_session").execute({ expectedVersion: 3 });
  assert.equal(ended.ok, true);
  assert.deepEqual(bridge.calls[4], ["endSession", { expectedVersion: 3 }]);
});

test("mounted actions refuse when the room bridge is not ready", async () => {
  const registry = await mountedRegistry(null);
  const entries = [...registry.entries.values()].filter(
    (entry) => entry.base === BASE && entry.network === NETWORK_NAME,
  );
  for (const entry of entries) {
    const args =
      entry.name === "start_session"
        ? { scenarioId: "interview" }
        : entry.name === "submit_answer"
          ? { answer: "x" }
          : entry.name === "evaluate_answer"
            ? { question: "q", answer: "a" }
            : entry.name === "end_session"
              ? { expectedVersion: 0 }
              : {};
    const result = await entry.execute(args);
    assert.equal(result.ok, false, `${entry.name} did not refuse without a bridge`);
    assert.ok(result.reason, `${entry.name} refused without a reason`);
  }
});

test("the mounted assistant's greeting and dialog words are filled in", () => {
  assert.ok(AssistantMount.GREETING.length > 20, "GREETING is empty");
  assert.ok(!AssistantMount.GREETING.includes("TODO"), "GREETING still has a TODO");
  const dialog = AssistantMount.DIALOGS.end_session;
  assert.ok(dialog, "site.js has no DIALOGS entry for end_session");
  for (const field of ["title", "sentence", "confirm", "decline"]) {
    assert.ok(dialog[field] && !dialog[field].includes("TODO"), `end_session ${field} is missing`);
  }
  assert.notEqual(dialog.confirm, dialog.decline, "confirm and decline must differ");
});

test("dialogContent shows the rehearsal details and refuses a stale version", async () => {
  const bridge = stubBridge();
  mountBridge(bridge);
  const item = {
    action: "end_session",
    origin: "http://localhost:3000",
    effect: "irreversible",
    arguments: { expectedVersion: 3 },
  };
  const content = await AssistantMount.dialogContent(item);
  assert.equal(content.title, "End this rehearsal?");
  assert.equal(content.details.Scenario, "Interview");
  assert.equal(content.details["Answers given"], "2 of 5");
  assert.equal(content.details.Status, "active");
  assert.equal(content.refusal, undefined);
  assert.ok(content.exact.includes("end_session"), "dialog does not show the exact call");

  const stale = await AssistantMount.dialogContent({
    ...item,
    arguments: { expectedVersion: 999 },
  });
  assert.ok(stale.refusal, "dialogContent did not refuse a stale version");
  assert.match(stale.refusal, /moved on/);
});

test("reviewDetails returns nothing for unknown actions or no bridge", async () => {
  mountBridge(stubBridge());
  assert.deepEqual(await AssistantMount.reviewDetails("start_session", {}), {});
  mountBridge(null);
  assert.deepEqual(await AssistantMount.reviewDetails("end_session", { expectedVersion: 0 }), {});
});
