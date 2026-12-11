"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { motion, AnimatePresence } from "motion/react";
import { Mic, MicOff, Keyboard, LogOut, Lock, Send, Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getScenario } from "@/lib/constants/scenarios";
import { getNextAIResponse } from "@/lib/ai/mock-engine"; // text-mode fallback only
import { aiModeFields, type AiMode } from "@/lib/ai/ai-mode";
import { MockAiBanner } from "@/components/rehevo/mock-ai-banner";
import type { RehearsalSession, RehearsalTurn } from "@/types/rehearsal";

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
/*  Text-mode fallback — /api/ai/turn, used when realtime is down      */
/* ------------------------------------------------------------------ */

interface AiPromptResult {
  prompt: string;
  aiMode: AiMode;
  fallbackReason: string | null;
}

async function fetchAIPrompt(
  sessionId: string,
  scenarioId: string,
  aiTurnCount: number
): Promise<AiPromptResult> {
  try {
    const res = await fetch("/api/ai/turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId }),
      signal: AbortSignal.timeout(AI_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`AI API ${res.status}`);
    const data = (await res.json()) as Partial<AiPromptResult>;
    if (!data.prompt) throw new Error("Empty prompt");
    return {
      prompt: data.prompt,
      aiMode: data.aiMode === "mock" ? "mock" : "live",
      fallbackReason: data.fallbackReason ?? null,
    };
  } catch {
    // Client fallback is sample mode too, and the banner must say so.
    return {
      prompt: getNextAIResponse(scenarioId, aiTurnCount),
      ...aiModeFields("mock"),
    };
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
  const [aiMode, setAiMode] = useState<AiMode>("live");
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);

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

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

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

  const completeRehearsal = async () => {
    if (completedRef.current) return;
    completedRef.current = true;
    teardownVoice();
    await supabase
      .from("rehearsal_sessions")
      .update({ status: "completed", completed_at: new Date().toISOString() })
      .eq("id", sessionId);
    setState("completed");

    // Best-effort: save the report now so the reflection opens with the
    // same scores every time. If this fails, say so plainly and let the
    // reflection's Generate report button do it instead. The rehearsal
    // itself is already complete either way.
    setNotice("Rehearsal complete. Saving your report…");
    let reportSaved = false;
    try {
      const res = await fetch(`/api/reports/${sessionId}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(60_000),
      });
      reportSaved = res.ok;
    } catch {
      reportSaved = false;
    }
    if (!reportSaved) {
      setNotice(
        "Your report could not be saved yet. Your answers are saved, and you can generate the report from your reflection."
      );
      // Give the notice a moment to be read before moving on.
      await new Promise((resolve) => setTimeout(resolve, 1800));
    }
    router.push(`/rehearsal/${sessionId}/review`);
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
          setNotice("The voice connection hit a problem. You can keep typing, and sample mode will be labelled if AI is unavailable.");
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
    const tokenData = (await tokenRes.json().catch(() => ({}))) as {
      clientSecret?: string;
      aiMode?: AiMode;
      fallbackReason?: string | null;
      error?: string;
    };
    if (tokenData.aiMode) {
      setAiMode(tokenData.aiMode);
      setFallbackReason(tokenData.fallbackReason ?? null);
    }
    if (!tokenRes.ok) throw new Error(tokenData.error ?? `Token ${tokenRes.status}`);
    const { clientSecret } = tokenData;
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
          "The voice connection dropped. This rehearsal continues as typed turns."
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
        "Live voice is not available right now. This rehearsal will run as typed turns."
      );
    }

    // ── Text fallback path ──
    setState("processing");
    const result = await fetchAIPrompt(sessionId, initialSession.scenario_id, 0);
    setAiMode(result.aiMode);
    setFallbackReason(result.fallbackReason);
    await insertTurn("ai", result.prompt);
    setQuestionIndex(1);
    setCurrentPrompt(result.prompt);
    setTypedOpen(true);
    setState("listening");
  };

  const resumeVoice = async () => {
    setState("connecting");
    setNotice(null);
    try {
      await connectVoice();
    } catch {
      teardownVoice();
      setNotice(
        "Live voice is not available right now. This rehearsal will run as typed turns."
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
    setState("processing");
    await insertTurn("user", response);
    userTurnsRef.current += 1;
    if (userTurnsRef.current >= TOTAL_QUESTIONS) {
      await completeRehearsal();
      return;
    }
    const next = await fetchAIPrompt(
      sessionId,
      initialSession.scenario_id,
      questionIndex
    );
    setAiMode(next.aiMode);
    setFallbackReason(next.fallbackReason);
    await insertTurn("ai", next.prompt);
    setQuestionIndex((i) => i + 1);
    setCurrentPrompt(next.prompt);
    setTypedOpen(true);
    setState("listening");
  };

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

        <MockAiBanner
          aiMode={aiMode}
          fallbackReason={fallbackReason}
          className="mt-4 max-w-[520px] text-left"
        />

        {/* Notice — voice/mic/connectivity issues, honest not silent */}
        {notice && (
          <p role="status" className="mt-3 text-xs text-rehevo-amber max-w-[360px] leading-relaxed">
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
                Voice unavailable. Typed rehearsal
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
