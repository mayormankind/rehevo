"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { Mic, MicOff, Keyboard, LogOut, Lock, Send, Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getScenario, SCENARIOS } from "@/lib/constants/scenarios";
import { getNextAIResponse } from "@/lib/ai/mock-engine"; // text-mode fallback only
import type { RehearsalSession, RehearsalTurn } from "@/types/rehearsal";
import AssistantSection from "@/components/rehevo/assistant-section";

const TOTAL_QUESTIONS = 5;
const REALTIME_CALLS_URL = "https://api.openai.com/v1/realtime/calls";
const AI_TIMEOUT_MS = 15_000;

/*
 * Voice-first state machine:
 *   ready → connecting → ai_thinking → ai_speaking → listening
 *     → user_speaking → ai_thinking → … → completed
 * `processing` is only used by the typed/text fallback path.
 */
type RoomState =
  | "ready"
  | "connecting"
  | "ai_thinking"
  | "ai_speaking"
  | "listening"
  | "user_speaking"
  | "processing"
  | "completed";

const STATE_LABEL: Record<RoomState, string> = {
  ready: "Ready",
  connecting: "Connecting",
  ai_thinking: "Thinking",
  ai_speaking: "Speaking",
  listening: "Listening",
  user_speaking: "You're speaking",
  processing: "Thinking",
  completed: "Complete",
};

/* ------------------------------------------------------------------ */
/*  Rehearsal signal — tapered amber bars                             */
/* ------------------------------------------------------------------ */

const WAVE_BARS = Array.from({ length: 37 }, (_, i) => {
  const t = i / 36;
  const taper = Math.sin(t * Math.PI);
  const jitter = 0.55 + 0.45 * Math.abs(Math.sin(i * 2.7));
  return 2 + taper * 14 * jitter;
});

function RoomSignal({ level }: { level: "idle" | "low" | "high" }) {
  const amp = level === "high" ? 2.1 : level === "low" ? 1.35 : 1;
  return (
    <div
      className="flex items-center justify-center gap-[3px] h-10"
      aria-hidden="true"
    >
      {WAVE_BARS.map((h, i) => (
        <motion.span
          key={i}
          className="block w-[2px] rounded-full bg-rehevo-amber"
          style={{ height: `${h}px`, transformOrigin: "center" }}
          animate={
            level === "idle"
              ? { scaleY: 1 }
              : { scaleY: [1, amp, 0.75, amp * 0.85, 1] }
          }
          transition={
            level === "idle"
              ? { duration: 0 }
              : {
                  duration: 1.5,
                  repeat: Infinity,
                  ease: "easeInOut",
                  delay: i * 0.045,
                }
          }
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function formatElapsed(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

// Realtime server events we care about (subset — the channel emits many more)
interface RealtimeEvent {
  type: string;
  response_id?: string;
  item_id?: string;
  transcript?: string;
  delta?: string;
  response?: { status?: string };
}

/* ------------------------------------------------------------------ */
/*  Agent assistant bridge — window.__rehevoPage                      */
/* ------------------------------------------------------------------ */
// The Cognizant agent network's site actions (public/site-actions.js) call
// these methods through window.__rehevoPage, so the assistant and the page's
// own buttons follow one set of rules. The bridge is published by an effect
// below that re-runs after every render, so the closures always see fresh
// state. Nothing here runs on the live site's main branch — this file is on
// the improvement/agentify-rehevo branch only.
//
// Evaluation shape mirrors the server's TurnEvaluation (src/lib/ai/openai-engine.ts,
// server-only — never imported here): score 0-100, five dimensions, one
// observation, weakest dimension.
interface BridgeEvaluation {
  score: number;
  dimensions: { label: string; value: number }[];
  observation: string;
  dimension: string;
  questionNumber: number;
  question: string;
  answer: string;
}

interface BridgeSummary {
  ok: boolean;
  scenarioTitle: string;
  answersGiven: number;
  totalQuestions: number;
  averageScore: number;
  dimensions: { label: string; value: number }[];
  summaryText: string;
  weakestMoment: {
    questionNumber: number;
    score: number;
    observation: string;
    dimension: string;
  } | null;
  evaluations: BridgeEvaluation[];
  reviewUrl: string;
}

interface BridgeState {
  scenarios: {
    id: string;
    label: string;
    title: string;
    description: string;
    duration: string;
    focus: string;
  }[];
  session: {
    id: string;
    scenarioId: string;
    scenarioTitle: string;
    context: string | null;
    goal: string | null;
    difficulty: number;
    status: string;
    startedAt: string | null;
    completedAt: string | null;
  } | null;
  questionIndex: number;
  totalQuestions: number;
  currentQuestion: string | null;
  answersGiven: number;
  turns: { turnNumber: number; role: "user" | "ai"; content: string }[];
  evaluations: BridgeEvaluation[];
  summary: BridgeSummary | null;
  version: number;
  notice: string | null;
}

interface RehevoPageBridge {
  catalogIds: () => string[];
  getState: () => Promise<BridgeState>;
  startSession: (args: {
    scenarioId: string;
    context?: string;
    goal?: string;
    difficulty?: number;
  }) => Promise<
    | (BridgeState & { navigatedToSession?: string; message?: string })
    | { ok: false; reason: string; field?: string }
  >;
  getNextQuestion: () => Promise<
    | { question: string; questionNumber: number; totalQuestions: number; scenarioId: string }
    | { ok: false; reason: string }
  >;
  submitAnswer: (args: { answer: string }) => Promise<
    | (BridgeState & { completed?: boolean; message?: string })
    | { ok: false; reason: string; field?: string }
  >;
  evaluateAnswer: (args: { question: string; answer: string }) => Promise<
    BridgeEvaluation | { ok: false; reason: string; field?: string }
  >;
  checkEndSession: (args: { expectedVersion?: number }) => Promise<
    | {
        ok: true;
        scenarioTitle: string;
        answersGiven: number;
        totalQuestions: number;
        status: string;
      }
    | { ok: false; reason: string; field?: string }
  >;
  endSession: (args: { expectedVersion?: number }) => Promise<
    BridgeSummary | { ok: false; reason: string; field?: string }
  >;
}

declare global {
  interface Window {
    __rehevoPage?: RehevoPageBridge;
  }
}

const MAX_ANSWER_TEXT = 2000;
const MAX_SETUP_TEXT = 500;

function sessionSummaryText(avgScore: number) {
  if (avgScore >= 80) return "You stayed composed even when pressed.";
  if (avgScore >= 65) return "You found your footing as the questions got harder.";
  if (avgScore >= 50) return "You had moments of clarity, but the pressure showed.";
  return "This rep was about survival. The next one builds.";
}

/* ------------------------------------------------------------------ */
/*  Text-mode fallback — /api/ai/turn, used when realtime is down      */
/* ------------------------------------------------------------------ */

async function fetchAIPrompt(
  sessionId: string,
  scenarioId: string,
  aiTurnCount: number
): Promise<string> {
  try {
    const res = await fetch("/api/ai/turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`AI API ${res.status}`);
    const data = (await res.json()) as { prompt?: string };
    if (!data.prompt) throw new Error("Empty prompt");
    return data.prompt;
  } catch {
    return getNextAIResponse(scenarioId, aiTurnCount);
  }
}

/* ------------------------------------------------------------------ */
/*  Rehearsal room                                                     */
/* ------------------------------------------------------------------ */

interface RehearsalRoomClientProps {
  sessionId: string;
  initialSession: RehearsalSession;
  initialTurns: RehearsalTurn[];
}

export default function RehearsalRoomClient({
  sessionId,
  initialSession,
  initialTurns,
}: RehearsalRoomClientProps) {
  const router = useRouter();
  const supabase = createClient();
  const scenario = getScenario(initialSession.scenario_id);

  const initialAiTurns = initialTurns.filter((t) => t.role === "ai");
  const initialUserTurns = initialTurns.filter((t) => t.role === "user");
  const isCompleted = initialSession.status === "completed";
  const answeredAll = !isCompleted && initialUserTurns.length >= TOTAL_QUESTIONS;
  const pendingAI =
    !isCompleted && !answeredAll && initialTurns.at(-1)?.role === "user";
  const resumable =
    !isCompleted && !answeredAll && !pendingAI && initialAiTurns.length > 0;

  const [state, setState] = useState<RoomState>(
    isCompleted
      ? "completed"
      : answeredAll
        ? "processing"
        : "ready" // resumable/pendingAI land on ready — reconnect needs a user gesture for audio
  );
  const [questionIndex, setQuestionIndex] = useState(initialAiTurns.length);
  const [currentPrompt, setCurrentPrompt] = useState(
    initialAiTurns.at(-1)?.content ?? ""
  );

  // Voice mode — realtime WebRTC session is live
  const [voiceMode, setVoiceMode] = useState(false);
  const [muted, setMuted] = useState(false);
  // Interim (unstable) vs finalized transcript tiers
  const [interimUserText, setInterimUserText] = useState("");
  const [interimAiText, setInterimAiText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);

  // Text fallback controls
  const [typedOpen, setTypedOpen] = useState(false);
  const [userResponse, setUserResponse] = useState("");

  const [elapsed, setElapsed] = useState(0);
  const [exiting, setExiting] = useState(false);

  // ── Refs — WebRTC + counters that async handlers must read fresh ────
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const micTrackRef = useRef<MediaStreamTrack | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const stateRef = useRef<RoomState>(state);
  const turnCountRef = useRef(initialTurns.length);
  const userTurnsRef = useRef(initialUserTurns.length);
  const aiTranscriptRef = useRef(""); // accumulates current AI response text
  const completedRef = useRef(false);
  const recoveredRef = useRef(false);

  // ── Refs for the assistant bridge — same fresh-read rule ────────────
  const promptRef = useRef(currentPrompt);
  const questionIndexRef = useRef(questionIndex);
  // Monotonic version for the bridge's end_session check: starts at the
  // recorded turn count, +1 on every turn insert and on completion.
  const versionRef = useRef(initialTurns.length);
  const evaluationsRef = useRef<BridgeEvaluation[]>([]);
  const summaryRef = useRef<BridgeSummary | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    promptRef.current = currentPrompt;
  }, [currentPrompt]);

  useEffect(() => {
    questionIndexRef.current = questionIndex;
  }, [questionIndex]);

  // ── Redirect completed sessions ────────────────────────────────────
  useEffect(() => {
    if (initialSession.status === "completed") {
      router.replace(`/rehearsal/${sessionId}/review`);
    }
  }, [initialSession.status, router, sessionId]);

  // ── Elapsed timer ──────────────────────────────────────────────────
  useEffect(() => {
    if (!initialSession.started_at && state === "ready") return;
    const start = initialSession.started_at
      ? new Date(initialSession.started_at).getTime()
      : Date.now();
    const tick = () => setElapsed(Math.floor((Date.now() - start) / 1000));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSession.started_at]);

  // ── DB helpers ─────────────────────────────────────────────────────
  const insertTurn = async (role: "user" | "ai", content: string) => {
    const num = turnCountRef.current;
    turnCountRef.current += 1;
    // Every recorded turn moves the bridge version, so the assistant's
    // end_session check refuses a stale read after the visitor answers.
    versionRef.current += 1;
    await supabase.from("rehearsal_turns").insert({
      session_id: sessionId,
      turn_number: num,
      role,
      content,
    });
  };

  // ── Teardown ───────────────────────────────────────────────────────
  const teardownVoice = () => {
    try {
      dcRef.current?.close();
    } catch {}
    try {
      pcRef.current?.close();
    } catch {}
    try {
      micTrackRef.current?.stop();
    } catch {}
    if (audioElRef.current) {
      audioElRef.current.srcObject = null;
    }
    dcRef.current = null;
    pcRef.current = null;
    micTrackRef.current = null;
    setVoiceMode(false);
  };

  // Unmount cleanup — inline teardown on refs only, so the effect can
  // run once and never re-fire when plain functions are recreated.
  useEffect(
    () => () => {
      try {
        dcRef.current?.close();
      } catch {}
      try {
        pcRef.current?.close();
      } catch {}
      try {
        micTrackRef.current?.stop();
      } catch {}
    },
    []
  );

  const completeRehearsal = async (opts?: { stayOnPage?: boolean }) => {
    if (completedRef.current) return;
    completedRef.current = true;
    teardownVoice();
    await supabase
      .from("rehearsal_sessions")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", sessionId);
    versionRef.current += 1;
    setState("completed");
    // The assistant's stayOnPage path keeps the visitor on the room page so
    // end_session can hand the summary back in the chat. Otherwise the room
    // moves to the review page, as before.
    if (!opts?.stayOnPage) {
      router.push(`/rehearsal/${sessionId}/review`);
    }
  };

  // ── Realtime event handling ────────────────────────────────────────
  const handleRealtimeEvent = (e: RealtimeEvent) => {
      switch (e.type) {
        // ── User speech (VAD) ──
        case "input_audio_buffer.speech_started":
          setInterimUserText("");
          if (stateRef.current !== "completed") setState("user_speaking");
          break;

        case "input_audio_buffer.speech_stopped":
          // Turn committed — transcript.completed arrives next, then the
          // AI's response. Show "thinking" unless a transcript lands first.
          if (stateRef.current === "user_speaking") setState("ai_thinking");
          break;

        // ── User transcript tiers ──
        case "conversation.item.input_audio_transcription.delta":
          setInterimUserText((t) => t + (e.delta ?? ""));
          break;

        case "conversation.item.input_audio_transcription.completed": {
          const text = (e.transcript ?? "").trim();
          setInterimUserText("");
          if (!text) break;
          userTurnsRef.current += 1;
          void insertTurn("user", text);
          if (userTurnsRef.current >= TOTAL_QUESTIONS) {
            // Final answer committed — no follow-up wanted. Cancel any
            // response the server already started, then wrap up.
            dcRef.current?.send(JSON.stringify({ type: "response.cancel" }));
            void completeRehearsal();
          }
          break;
        }

        // ── AI response lifecycle ──
        case "response.created":
          aiTranscriptRef.current = "";
          setInterimAiText("");
          if (stateRef.current !== "completed") setState("ai_thinking");
          break;

        case "response.output_audio_transcript.delta":
          aiTranscriptRef.current += e.delta ?? "";
          setInterimAiText(aiTranscriptRef.current);
          if (stateRef.current !== "completed") setState("ai_speaking");
          break;

        case "response.output_audio_transcript.done":
          if (e.transcript) aiTranscriptRef.current = e.transcript;
          break;

        case "response.done": {
          const text = aiTranscriptRef.current.trim();
          const cancelled = e.response?.status === "cancelled";
          setInterimAiText("");
          // Skip persist if the session already completed — response.cancel
          // races with the server's auto-response on the final answer.
          if (text && !cancelled && !completedRef.current) {
            setCurrentPrompt(text);
            void insertTurn("ai", text);
            setQuestionIndex((i) => i + 1);
          }
          if (stateRef.current !== "completed") setState("listening");
          break;
        }

        case "error":
          setNotice("The voice connection hit a problem — you can keep typing.");
          break;
      }
  };

  // ── Connect realtime voice ─────────────────────────────────────────
  const connectVoice = async () => {
    // 1. Ephemeral token — session config baked server-side
    const tokenRes = await fetch("/api/realtime/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
    });
    if (!tokenRes.ok) throw new Error(`Token ${tokenRes.status}`);
    const { clientSecret } = (await tokenRes.json()) as {
      clientSecret?: string;
    };
    if (!clientSecret) throw new Error("No client secret");

    // 2. Microphone
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    micTrackRef.current = stream.getAudioTracks()[0];

    // 3. Peer connection
    const pc = new RTCPeerConnection();
    pcRef.current = pc;
    pc.addTrack(micTrackRef.current);

    // 4. AI audio out → hidden <audio> element
    const audioEl = document.createElement("audio");
    audioEl.autoplay = true;
    audioElRef.current = audioEl;
    pc.ontrack = (ev) => {
      audioEl.srcObject = ev.streams[0];
    };

    // Mid-session drop — surface it and keep the room usable typed
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        teardownVoice();
        setNotice(
          "The voice connection dropped — this rehearsal continues as typed turns."
        );
        setTypedOpen(true);
        if (stateRef.current !== "completed" && stateRef.current !== "ready") {
          setState("listening");
        }
      }
    };

    // 5. Event channel
    const dc = pc.createDataChannel("oai-events");
    dcRef.current = dc;
    dc.onmessage = (msg) => {
      try {
        handleRealtimeEvent(JSON.parse(msg.data) as RealtimeEvent);
      } catch {}
    };
    dc.onopen = () => {
      // Seed prior turns so a resumed/refreshed session keeps its memory
      for (const t of initialTurns) {
        dc.send(
          JSON.stringify({
            type: "conversation.item.create",
            item: {
              type: "message",
              role: t.role === "ai" ? "assistant" : "user",
              content: [
                {
                  type: t.role === "ai" ? "text" : "input_text",
                  text: t.content,
                },
              ],
            },
          })
        );
      }
      setVoiceMode(true);
      // Only trigger a response when the AI owes one — a fresh session
      // (open with a question) or a user turn with no reply yet. If the
      // last turn was the AI's question, just arm VAD and let them answer.
      const aiOwesResponse = initialTurns.at(-1)?.role !== "ai";
      if (aiOwesResponse) {
        dc.send(JSON.stringify({ type: "response.create" }));
        setState("ai_thinking");
      } else {
        setState("listening");
      }
    };

    // 6. SDP handshake
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const sdpRes = await fetch(REALTIME_CALLS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${clientSecret}`,
        "Content-Type": "application/sdp",
      },
      body: offer.sdp,
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    });
    if (!sdpRes.ok) throw new Error(`SDP ${sdpRes.status}`);
    await pc.setRemoteDescription({
      type: "answer",
      sdp: await sdpRes.text(),
    });
  };

  // ── Typed turn inside a live voice session ─────────────────────────
  // Typing is an accessibility path, not a mode switch — the typed text
  // joins the same conversation and the AI still answers out loud.
  const sendTypedTurn = async (text: string) => {
      const dc = dcRef.current;
      userTurnsRef.current += 1;
      await insertTurn("user", text);
      if (userTurnsRef.current >= TOTAL_QUESTIONS) {
        await completeRehearsal();
        return;
      }
      setState("ai_thinking");
      if (dc?.readyState === "open") {
        dc.send(
          JSON.stringify({
            type: "conversation.item.create",
            item: {
              type: "message",
              role: "user",
              content: [{ type: "input_text", text }],
            },
          })
        );
        dc.send(JSON.stringify({ type: "response.create" }));
      }
  };

  // ── Rehearsal lifecycle ────────────────────────────────────────────
  // Text rehearsal path — shared by the Begin button's voice fallback and
  // the assistant bridge. The assistant is text-only, so it never attempts
  // voice (which would prompt for the microphone).
  const beginTextRehearsal = async () => {
    setState("processing");
    const prompt = await fetchAIPrompt(sessionId, initialSession.scenario_id, 0);
    await insertTurn("ai", prompt);
    setQuestionIndex(1);
    setCurrentPrompt(prompt);
    setTypedOpen(true);
    setState("listening");
  };

  const startRehearsal = async () => {
    setState("connecting");
    setNotice(null);

    await supabase
      .from("rehearsal_sessions")
      .update({ status: "listening", started_at: new Date().toISOString() })
      .eq("id", sessionId);

    try {
      await connectVoice();
      return; // voice mode drives itself from here
    } catch {
      // Realtime unavailable (no key, no mic, network) — honest fallback:
      // the room stays fully usable as a typed rehearsal.
      teardownVoice();
      setNotice(
        "Live voice isn't available right now — this rehearsal will run as typed turns."
      );
    }

    // ── Text fallback path ──
    await beginTextRehearsal();
  };

  const resumeVoice = async () => {
    setState("connecting");
    setNotice(null);
    try {
      await connectVoice();
    } catch {
      teardownVoice();
      setNotice(
        "Live voice isn't available right now — this rehearsal will run as typed turns."
      );
      setTypedOpen(true);
      setState("listening");
    }
  };

  // ── Recover the completion edge case on mount ──────────────────────
  // A refresh during the completion write leaves all answers recorded
  // with the session still live — finish it. (Resumable/pendingAI stay
  // on the ready screen: voice reconnect needs a click for audio.)
  useEffect(() => {
    if (recoveredRef.current || isCompleted) return;
    if (answeredAll) {
      recoveredRef.current = true;
      void completeRehearsal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Text-mode submit (fallback path only) ──────────────────────────
  // One typed answer through the text loop, shared by the room's own Send
  // button and the assistant bridge. With stayOnPage the fifth answer
  // completes the session in the DB but stays on the room page, so the
  // assistant can still run end_session and return the summary.
  const submitTextAnswer = async (answer: string, opts?: { stayOnPage?: boolean }) => {
    setState("processing");
    await insertTurn("user", answer);
    userTurnsRef.current += 1;
    if (userTurnsRef.current >= TOTAL_QUESTIONS) {
      await completeRehearsal({ stayOnPage: opts?.stayOnPage });
      return { completed: true };
    }
    const next = await fetchAIPrompt(
      sessionId,
      initialSession.scenario_id,
      questionIndexRef.current
    );
    await insertTurn("ai", next);
    setQuestionIndex((i) => i + 1);
    setCurrentPrompt(next);
    setTypedOpen(true);
    setState("listening");
    return { completed: false };
  };

  const submitResponse = async () => {
    const response = userResponse.trim();
    if (!response || state !== "listening") return;

    setUserResponse("");
    setTypedOpen(false);

    if (voiceMode) {
      await sendTypedTurn(response);
      return;
    }

    // ── Pure text fallback loop ──
    await submitTextAnswer(response);
  };

  // ── Assistant bridge (window.__rehevoPage) ────────────────────────
  // Same shapes as the demo shell's RehevoPage, backed by the real session
  // rows, turns, and API routes. The room's own buttons and the assistant
  // share these paths, so the page and the chat never disagree.
  const readSessionRow = async () => {
    const { data } = await supabase
      .from("rehearsal_sessions")
      .select("*")
      .eq("id", sessionId)
      .single();
    return (data ?? null) as RehearsalSession | null;
  };

  const readTurns = async () => {
    const { data } = await supabase
      .from("rehearsal_turns")
      .select("*")
      .eq("session_id", sessionId)
      .order("turn_number", { ascending: true });
    return ((data ?? []) as RehearsalTurn[]).filter(
      (t) => t.role === "user" || t.role === "ai"
    );
  };

  const bridgeGetState = async (): Promise<BridgeState> => {
    const [session, turns] = await Promise.all([readSessionRow(), readTurns()]);
    const aiTurns = turns.filter((t) => t.role === "ai");
    const userTurns = turns.filter((t) => t.role === "user");
    const sc = session ? getScenario(session.scenario_id) : undefined;
    return {
      scenarios: SCENARIOS.map((s) => ({
        id: s.id,
        label: s.label,
        title: s.title,
        description: s.description,
        duration: s.duration,
        focus: s.focus,
      })),
      session: session
        ? {
            id: session.id,
            scenarioId: session.scenario_id,
            scenarioTitle: sc?.title ?? session.scenario_id,
            context: session.context ?? null,
            goal: session.goal ?? null,
            difficulty: session.difficulty,
            status: session.status,
            startedAt: session.started_at ?? null,
            completedAt: session.completed_at ?? null,
          }
        : null,
      questionIndex: aiTurns.length,
      totalQuestions: TOTAL_QUESTIONS,
      currentQuestion:
        aiTurns.length > 0 ? aiTurns[aiTurns.length - 1].content : null,
      answersGiven: userTurns.length,
      turns: turns.map((t) => ({
        turnNumber: t.turn_number,
        role: t.role,
        content: t.content,
      })),
      evaluations: evaluationsRef.current.map((e) => ({ ...e })),
      summary: summaryRef.current ? { ...summaryRef.current } : null,
      version: versionRef.current,
      notice,
    };
  };

  const bridgeStartSession: RehevoPageBridge["startSession"] = async (args) => {
    const scenarioId = typeof args?.scenarioId === "string" ? args.scenarioId : "";
    const context = typeof args?.context === "string" ? args.context : "";
    const goal = typeof args?.goal === "string" ? args.goal : "";
    const difficulty = args?.difficulty === undefined ? 3 : args.difficulty;
    const scenario = getScenario(scenarioId);
    if (!scenario) {
      return {
        ok: false,
        reason: `Rehevo does not offer a scenario called "${scenarioId}". It offers: ${SCENARIOS.map((s) => s.id).join(", ")}.`,
        field: "scenarioId",
      };
    }
    if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5) {
      return {
        ok: false,
        reason: "Difficulty must be a whole number from 1 to 5.",
        field: "difficulty",
      };
    }
    if (context.length > MAX_SETUP_TEXT) {
      return {
        ok: false,
        reason: `Context must be ${MAX_SETUP_TEXT} characters or fewer.`,
        field: "context",
      };
    }
    if (goal.length > MAX_SETUP_TEXT) {
      return {
        ok: false,
        reason: `Goal must be ${MAX_SETUP_TEXT} characters or fewer.`,
        field: "goal",
      };
    }

    const session = await readSessionRow();
    // Same scenario, session not started yet: begin it here, in the text
    // path, using the context and difficulty the visitor just gave.
    if (session && session.status === "ready" && session.scenario_id === scenarioId) {
      await supabase
        .from("rehearsal_sessions")
        .update({
          context: context || null,
          goal: goal || null,
          difficulty,
          status: "listening",
          started_at: new Date().toISOString(),
        })
        .eq("id", sessionId);
      await beginTextRehearsal();
      return bridgeGetState();
    }
    // Different scenario, or the current session already ran: create a new
    // session and move the visitor to its room.
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return {
        ok: false,
        reason: "You are not signed in. Sign in first, then start a rehearsal.",
      };
    }
    const { data: created, error } = await supabase
      .from("rehearsal_sessions")
      .insert({
        user_id: user.id,
        scenario_id: scenarioId,
        context: context || null,
        goal: goal || null,
        difficulty,
        status: "ready",
      })
      .select("id")
      .single();
    if (error || !created) {
      return {
        ok: false,
        reason: "The new session could not be created. Try again from the scenario page.",
      };
    }
    router.push(`/rehearsal/${created.id}`);
    return {
      ...(await bridgeGetState()),
      navigatedToSession: created.id,
      message: "Starting a new rehearsal in a fresh room.",
    };
  };

  const bridgeGetNextQuestion: RehevoPageBridge["getNextQuestion"] = async () => {
    const [session, turns] = await Promise.all([readSessionRow(), readTurns()]);
    if (!session) {
      return {
        ok: false,
        reason: "No rehearsal has started yet. Start a session first, choosing one of the five scenarios.",
      };
    }
    if (session.status === "completed") {
      return {
        ok: false,
        reason: "This rehearsal is finished. Start a new session to rehearse again.",
      };
    }
    const aiTurns = turns.filter((t) => t.role === "ai");
    if (aiTurns.length === 0) {
      return {
        ok: false,
        reason: "No question has been asked yet. Start the rehearsal first.",
      };
    }
    const current = aiTurns[aiTurns.length - 1];
    return {
      question: current.content,
      questionNumber: aiTurns.length,
      totalQuestions: TOTAL_QUESTIONS,
      scenarioId: session.scenario_id,
    };
  };

  const bridgeSubmitAnswer: RehevoPageBridge["submitAnswer"] = async (args) => {
    const answer = typeof args?.answer === "string" ? args.answer : "";
    const session = await readSessionRow();
    if (!session) {
      return {
        ok: false,
        reason: "No rehearsal has started yet. Start a session first.",
        field: "answer",
      };
    }
    if (session.status === "completed") {
      return {
        ok: false,
        reason: "This rehearsal is finished. Start a new session to rehearse again.",
        field: "answer",
      };
    }
    if (!answer.trim()) {
      return {
        ok: false,
        reason: "The answer is empty. Type an answer first.",
        field: "answer",
      };
    }
    if (answer.length > MAX_ANSWER_TEXT) {
      return {
        ok: false,
        reason: `Answers must be ${MAX_ANSWER_TEXT} characters or fewer.`,
        field: "answer",
      };
    }
    // Live voice and the text loop would fight over the same turn, so the
    // assistant answers in text: voice is torn down first, and the visitor
    // can resume it with the room's own button.
    if (voiceMode) {
      teardownVoice();
    }
    const result = await submitTextAnswer(answer, { stayOnPage: true });
    const state = await bridgeGetState();
    if (result.completed) {
      return {
        ...state,
        completed: true,
        message:
          "That was the fifth answer. The rehearsal is complete — end the session to see the summary.",
      };
    }
    return state;
  };

  const bridgeEvaluateAnswer: RehevoPageBridge["evaluateAnswer"] = async (args) => {
    const question = typeof args?.question === "string" ? args.question : "";
    const answer = typeof args?.answer === "string" ? args.answer : "";
    const session = await readSessionRow();
    if (!session) {
      return {
        ok: false,
        reason: "No rehearsal has started yet. Start a session first.",
      };
    }
    const turns = await readTurns();
    const userTurns = turns.filter((t) => t.role === "user");
    if (userTurns.length === 0) {
      return {
        ok: false,
        reason: "There is no answer to evaluate yet. Answer the current question first.",
      };
    }
    // The answer belongs to the question asked just before it, not to the
    // latest question on the page: submitting an answer already appends the
    // next one.
    const lastUserTurn = userTurns[userTurns.length - 1];
    const precedingAi = turns.filter(
      (t) => t.role === "ai" && t.turn_number < lastUserTurn.turn_number
    );
    const lastQuestion =
      precedingAi.length > 0 ? precedingAi[precedingAi.length - 1].content : "";
    const lastAnswer = lastUserTurn.content;
    if (question.trim() !== lastQuestion) {
      return {
        ok: false,
        reason: "That is not the question this answer was given to. Evaluate the answer against the question that came just before it.",
        field: "question",
      };
    }
    if (answer.trim() !== lastAnswer.trim()) {
      return {
        ok: false,
        reason: "That is not the answer on record for this question. Evaluate the answer the visitor actually gave.",
        field: "answer",
      };
    }
    const res = await fetch("/api/ai/evaluate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, prompt: lastQuestion, response: lastAnswer }),
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    });
    if (!res.ok) {
      return {
        ok: false,
        reason: "The evaluation could not run. Try again, or finish the rehearsal and see the review.",
      };
    }
    const data = (await res.json()) as {
      score: number;
      dimensions: { label: string; value: number }[];
      observation: string;
      dimension: string;
    };
    const evaluation: BridgeEvaluation = {
      score: data.score,
      dimensions: data.dimensions,
      observation: data.observation,
      dimension: data.dimension,
      questionNumber: precedingAi.length,
      question: lastQuestion,
      answer: lastAnswer,
    };
    const existing = evaluationsRef.current.findIndex(
      (e) => e.questionNumber === evaluation.questionNumber
    );
    if (existing >= 0) evaluationsRef.current[existing] = evaluation;
    else evaluationsRef.current.push(evaluation);
    return evaluation;
  };

  const bridgeCheckEndSession: RehevoPageBridge["checkEndSession"] = async (args) => {
    const session = await readSessionRow();
    if (!session) {
      return {
        ok: false,
        reason: "No rehearsal has started yet. Start a session first.",
      };
    }
    if (summaryRef.current) {
      return {
        ok: false,
        reason: "This rehearsal already ended and its summary is shown below.",
      };
    }
    const expectedVersion = args?.expectedVersion;
    if (expectedVersion !== undefined && expectedVersion !== versionRef.current) {
      return {
        ok: false,
        reason: "The rehearsal changed since you last looked. Read the current state again and confirm with the latest version.",
        field: "expectedVersion",
      };
    }
    const turns = await readTurns();
    const userTurns = turns.filter((t) => t.role === "user");
    const sc = getScenario(session.scenario_id);
    return {
      ok: true,
      scenarioTitle: sc?.title ?? session.scenario_id,
      answersGiven: userTurns.length,
      totalQuestions: TOTAL_QUESTIONS,
      status: session.status,
    };
  };

  const bridgeEndSession: RehevoPageBridge["endSession"] = async (args) => {
    const check = await bridgeCheckEndSession(args);
    if (!check.ok) return check;
    const session = await readSessionRow();
    const turns = await readTurns();
    const userTurns = turns.filter((t) => t.role === "user");
    // Score any answers not evaluated yet, as the review page does.
    for (const turn of userTurns) {
      const aiBefore = turns.filter(
        (t) => t.role === "ai" && t.turn_number < turn.turn_number
      );
      const qNum = aiBefore.length;
      if (evaluationsRef.current.some((e) => e.questionNumber === qNum)) continue;
      const prompt = aiBefore.length > 0 ? aiBefore[aiBefore.length - 1].content : "";
      if (!prompt) continue;
      try {
        const res = await fetch("/api/ai/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, prompt, response: turn.content }),
          signal: AbortSignal.timeout(AI_TIMEOUT_MS),
        });
        if (!res.ok) continue;
        const data = (await res.json()) as {
          score: number;
          dimensions: { label: string; value: number }[];
          observation: string;
          dimension: string;
        };
        evaluationsRef.current.push({
          score: data.score,
          dimensions: data.dimensions,
          observation: data.observation,
          dimension: data.dimension,
          questionNumber: qNum,
          question: prompt,
          answer: turn.content,
        });
      } catch {
        // Keep going — the summary covers whatever scored.
      }
    }
    const evals = evaluationsRef.current;
    const avg =
      evals.length > 0
        ? evals.reduce((s, e) => s + e.score, 0) / evals.length
        : 0;
    const labels = ["Composure", "Clarity", "Specificity", "Reasoning", "Delivery"];
    const dimensions = labels.map((label) => {
      const values = evals.flatMap((e) =>
        e.dimensions.filter((d) => d.label === label).map((d) => d.value)
      );
      return {
        label,
        value:
          values.length > 0
            ? Math.round(values.reduce((a, b) => a + b, 0) / values.length)
            : 0,
      };
    });
    const lowest =
      evals.length > 0
        ? evals.reduce((a, b) => (b.score < a.score ? b : a))
        : null;
    const sc = session ? getScenario(session.scenario_id) : undefined;
    const summary: BridgeSummary = {
      ok: true,
      scenarioTitle: sc?.title ?? session?.scenario_id ?? "",
      answersGiven: userTurns.length,
      totalQuestions: TOTAL_QUESTIONS,
      averageScore: Math.round(avg),
      dimensions,
      summaryText: sessionSummaryText(avg),
      weakestMoment: lowest
        ? {
            questionNumber: lowest.questionNumber,
            score: lowest.score,
            observation: lowest.observation,
            dimension: lowest.dimension,
          }
        : null,
      evaluations: evals.map((e) => ({ ...e })),
      reviewUrl: `/rehearsal/${sessionId}/review`,
    };
    summaryRef.current = summary;
    // Complete in the DB but stay on the room page, so the assistant can hand
    // the summary back in the chat. The visitor reaches the full review from
    // the summary's reviewUrl, or by reloading (completed sessions redirect
    // to review).
    teardownVoice();
    await supabase
      .from("rehearsal_sessions")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", sessionId);
    versionRef.current += 1;
    setState("completed");
    setNotice(
      "Rehearsal complete — your summary is in the chat. The full review is on the review page."
    );
    return summary;
  };

  // ── Publish the assistant bridge ──────────────────────────────────────
  // No dependency array on purpose: the closures above read the latest
  // render's state, so re-publish after every render. The assignment is
  // cheap, and the assistant always talks to the live room.
  useEffect(() => {
    window.__rehevoPage = {
      catalogIds: () => SCENARIOS.map((s) => s.id),
      getState: bridgeGetState,
      startSession: bridgeStartSession,
      getNextQuestion: bridgeGetNextQuestion,
      submitAnswer: bridgeSubmitAnswer,
      evaluateAnswer: bridgeEvaluateAnswer,
      checkEndSession: bridgeCheckEndSession,
      endSession: bridgeEndSession,
    };
    return () => {
      delete window.__rehevoPage;
    };
  });

  const exitRoom = async () => {
    if (exiting) return;
    setExiting(true);
    teardownVoice();
    if (state !== "ready" && state !== "completed") {
      await supabase
        .from("rehearsal_sessions")
        .update({ status: "paused" })
        .eq("id", sessionId);
    }
    router.push("/dashboard");
  };

  // ── Voice controls ─────────────────────────────────────────────────
  const toggleMute = () => {
    const track = micTrackRef.current;
    if (!track) return;
    track.enabled = !track.enabled;
    setMuted(!track.enabled);
  };

  const finishAnswer = () => {
    // Manual turn end — commits buffered audio and asks the AI to respond.
    // For when semantic VAD is being generous and the user is done.
    const dc = dcRef.current;
    if (dc?.readyState !== "open") return;
    dc.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
    dc.send(JSON.stringify({ type: "response.create" }));
  };

  // ── Derived display state ──────────────────────────────────────────
  const inRoom = state !== "ready" && state !== "completed";
  const aiBusy =
    state === "connecting" || state === "ai_thinking" || state === "processing";
  const signalLevel =
    state === "user_speaking" || state === "ai_speaking"
      ? "high"
      : state === "listening"
        ? "low"
        : "idle";

  return (
    <main className="relative min-h-screen bg-ink-950 text-surface-light antialiased overflow-hidden flex flex-col">
      {/* ── Room background ── */}
      <div className="absolute inset-0 z-0">
        <Image
          src="/images/scenarios/scenario-setup-background.png"
          alt=""
          fill
          priority
          className="object-cover object-center"
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-ink-950/75" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/70 via-ink-950/40 to-ink-950/80" />
      </div>

      {/* ── Top bar ── */}
      <header className="relative z-10 w-full border-b border-surface-light/[0.07]">
        <div className="w-full max-w-[1440px] mx-auto px-6 md:px-12 lg:px-16 h-14 flex items-center justify-between">
          <Link href="/dashboard" aria-label="REHEVO — Dashboard">
            <Image
              src="/rehevo-logo.png"
              alt="REHEVO"
              width={120}
              height={28}
              className="h-5 w-auto"
              priority
            />
          </Link>
          <button onClick={exitRoom}
            disabled={exiting}
            className="flex items-center gap-2 text-xs text-surface-light/50 hover:text-surface-light/85 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            {exiting ? "Leaving..." : "Exit room"}
          </button>
        </div>
      </header>

      {/* ── Center stage ── */}
      <div className="relative z-10 flex-1 w-full max-w-[720px] mx-auto px-6 flex flex-col items-center justify-center text-center py-10">
        {/* Eyebrow */}
        <div className="flex items-center gap-3 mb-6">
          <span className="h-px w-5 bg-rehevo-amber/80" />
          <p className="text-[10px] font-medium tracking-[0.22em] uppercase text-rehevo-amber">
            Rehearse
          </p>
          <span className="h-3 w-px bg-surface-light/20" />
          <p className="text-[10px] font-medium tracking-[0.22em] uppercase text-surface-light/55">
            {scenario?.label ?? initialSession.scenario_id}
          </p>
        </div>

        {/* Scenario title */}
        <h1 className="font-serif text-3xl md:text-[2.75rem] leading-[1.12] tracking-tight mb-5">
          {scenario?.title ?? initialSession.scenario_id}
        </h1>

        {/* State + timer */}
        <div className="flex items-center gap-3 mb-10">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              state === "ready"
                ? "bg-surface-light/40"
                : "bg-rehevo-amber animate-pulse"
            }`}
          />
          <p
            className={`text-[10px] font-medium tracking-[0.22em] uppercase ${
              state === "ready" ? "text-surface-light/40" : "text-rehevo-amber"
            }`}
          >
            {STATE_LABEL[state]}
          </p>
          <span className="h-3 w-px bg-surface-light/20" />
          <p className="text-xs font-mono text-surface-light/50 tabular-nums">
            {formatElapsed(elapsed)}
          </p>
        </div>

        {/* Prompt area — AI voice transcript, interim or final */}
        <div className="min-h-[120px] md:min-h-[140px] flex items-center">
          <AnimatePresence mode="wait">
            {state === "ready" ? (
              <motion.p
                key="ready"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.4 }}
                className="font-serif text-xl md:text-2xl leading-snug text-surface-light/80"
              >
                Your counterpart is ready.
                <br />
                Take a breath.
              </motion.p>
            ) : (
              <motion.p
                key={currentPrompt || "thinking"}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className={`font-serif text-2xl md:text-[2rem] leading-[1.25] tracking-tight max-w-[560px] ${
                  aiBusy && !interimAiText
                    ? "text-surface-light/50"
                    : interimAiText
                      ? "text-surface-light/70 italic"
                      : "text-surface-light"
                }`}
              >
                {interimAiText
                  ? interimAiText
                  : aiBusy
                    ? "Thinking…"
                    : currentPrompt}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* Live user transcript — secondary subtitle tier, clearly interim */}
        <div className="min-h-[28px] mt-1 max-w-[480px]">
          {interimUserText && (
            <p className="text-sm italic text-surface-light/45 leading-relaxed">
              {interimUserText}
            </p>
          )}
        </div>

        {/* Signal */}
        <div className="mt-4">
          <RoomSignal level={signalLevel} />
        </div>
        <p className="mt-2 text-[10px] font-medium tracking-[0.28em] uppercase text-surface-light/35">
          {state === "user_speaking"
            ? "You're speaking"
            : state === "ai_speaking"
              ? "Counterpart speaking"
              : state === "listening"
                ? voiceMode
                  ? "Speak when ready"
                  : "Listening"
                : aiBusy
                  ? "Thinking"
                  : ""}
        </p>

        {/* Notice — voice/mic/connectivity issues, honest not silent */}
        {notice && (
          <p className="mt-3 text-[11px] text-rehevo-amber/80 max-w-[300px] leading-relaxed">
            {notice}
          </p>
        )}

        {/* Primary control */}
        <div className="mt-8 flex flex-col items-center gap-3">
          {state === "ready" ? (
            <button
              onClick={resumable || pendingAI ? resumeVoice : startRehearsal}
              className="flex items-center gap-2 px-7 py-3 rounded-full bg-rehevo-amber text-ink-950 text-sm font-medium hover:bg-rehevo-amber/90 transition-colors"
            >
              {resumable || pendingAI ? "Resume rehearsal" : "Begin rehearsal"}
            </button>
          ) : voiceMode ? (
            <>
              {/* Voice-mode controls: mute / finish / type — no Send button */}
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? "Unmute microphone" : "Mute microphone"}
                  className={`w-16 h-16 md:w-[72px] md:h-[72px] rounded-full border flex items-center justify-center transition-all duration-200 ${
                    muted
                      ? "border-surface-light/25 bg-surface-light/[0.04]"
                      : state === "user_speaking"
                        ? "border-rehevo-amber bg-rehevo-amber/15 scale-105"
                        : "border-rehevo-amber/50 hover:border-rehevo-amber hover:bg-rehevo-amber/[0.07]"
                  }`}
                >
                  {muted ? (
                    <MicOff className="w-6 h-6 text-surface-light/45" />
                  ) : (
                    <Mic
                      className={`w-6 h-6 transition-colors ${
                        state === "user_speaking"
                          ? "text-rehevo-amber"
                          : "text-rehevo-amber/80"
                      }`}
                    />
                  )}
                </button>
                <button
                  type="button"
                  onClick={finishAnswer}
                  disabled={state !== "user_speaking" && state !== "listening"}
                  aria-label="Finish my answer"
                  title="End your turn now"
                  className="w-11 h-11 rounded-full border border-surface-light/20 flex items-center justify-center text-surface-light/50 hover:border-rehevo-amber/60 hover:text-rehevo-amber transition-colors disabled:opacity-30 disabled:pointer-events-none"
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-col items-center">
                <p className="text-sm text-surface-light/80">
                  {state === "user_speaking"
                    ? "Keep going — we'll pick up the pause"
                    : state === "listening"
                      ? "Your turn"
                      : state === "ai_speaking"
                        ? "Listening to your counterpart"
                        : "One moment"}
                </p>
                <p className="text-[11px] text-surface-light/35 mt-0.5">
                  {muted ? "Muted" : "Speak naturally — no button needed"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTypedOpen((o) => !o)}
                className="flex items-center gap-1.5 text-[11px] text-surface-light/40 hover:text-surface-light/70 transition-colors mt-1"
              >
                <Keyboard className="w-3.5 h-3.5" />
                {typedOpen ? "Hide keyboard" : "Type instead"}
              </button>
            </>
          ) : (
            <>
              {/* Text-fallback controls */}
              <button
                type="button"
                onClick={() => setTypedOpen((o) => !o)}
                className="flex items-center gap-2 px-6 py-3 rounded-full border border-rehevo-amber/50 text-sm text-surface-light/85 hover:border-rehevo-amber hover:bg-rehevo-amber/[0.07] transition-colors"
              >
                <Keyboard className="w-4 h-4 text-rehevo-amber" />
                Type your response
              </button>
              <p className="text-[11px] text-surface-light/35">
                Voice unavailable — typed rehearsal
              </p>
            </>
          )}
        </div>

        {/* Typed panel — accessibility path in voice mode, primary in fallback */}
        <AnimatePresence>
          {typedOpen && inRoom && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.25 }}
              className="mt-6 w-full max-w-[520px]"
            >
              <div className="flex items-end gap-2 rounded-lg border border-surface-light/15 bg-ink-900/70 backdrop-blur-sm p-3">
                <textarea
                  autoFocus
                  value={userResponse}
                  onChange={(e) => setUserResponse(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      submitResponse();
                    }
                  }}
                  placeholder="Type your response… (⌘↵ to send)"
                  rows={3}
                  aria-label="Your response"
                  className="flex-1 bg-transparent text-sm text-surface-light placeholder:text-surface-light/30 outline-none resize-none px-1"
                />
                <button
                  type="button"
                  onClick={submitResponse}
                  disabled={!userResponse.trim() || state !== "listening"}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-rehevo-amber text-ink-950 text-xs font-medium hover:bg-rehevo-amber/90 transition-colors disabled:opacity-40 disabled:pointer-events-none flex-shrink-0"
                >
                  Send
                  <Send className="w-3 h-3" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ── Agent assistant (Cognizant agentic web) ── */}
      <AssistantSection />

      {/* ── Bottom: progress + privacy ── */}
      <footer className="relative z-10 w-full max-w-[1440px] mx-auto px-6 md:px-12 lg:px-16 pb-6">
        <div className="relative flex items-center justify-center">
          <div className="w-full max-w-[340px] flex items-center gap-4">
            <div className="relative flex-1 h-px bg-surface-light/15">
              <div
                className="absolute left-0 top-1/2 -translate-y-1/2 h-[2px] bg-rehevo-amber transition-all duration-500"
                style={{
                  width: `${(questionIndex / TOTAL_QUESTIONS) * 100}%`,
                }}
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-rehevo-amber transition-all duration-500"
                style={{
                  left: `${(questionIndex / TOTAL_QUESTIONS) * 100}%`,
                }}
              />
            </div>
            <p className="text-[11px] font-mono text-surface-light/40 tabular-nums flex-shrink-0">
              {questionIndex} / {TOTAL_QUESTIONS}
            </p>
          </div>
        </div>
        <p className="sm:hidden mt-4 flex items-center justify-center gap-1.5 text-[10px] text-surface-light/30">
          <Lock className="w-3 h-3" />
          Your rehearsal stays private.
        </p>
      </footer>
    </main>
  );
}
