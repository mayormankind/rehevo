import { createClient } from "@/lib/supabase/server";
import { buildRealtimeInstructions } from "@/lib/ai/openai-engine";
import { aiModeFields, logAiFallback } from "@/lib/ai/ai-mode";
import {
  checkAiRateLimit,
  rateLimitResponse,
} from "@/lib/ai/rate-limit-server";

const REALTIME_MODEL = "gpt-realtime";
// Marin is OpenAI's calm, professional GA voice — fits the counterpart persona
const REALTIME_VOICE = "marin";

/**
 * Mint an ephemeral client secret for a browser WebRTC realtime session.
 * The full session config (persona, difficulty, VAD, transcription) is
 * baked in server-side — the browser only receives the short-lived key.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { sessionId?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.sessionId) {
    return Response.json({ error: "sessionId is required" }, { status: 400 });
  }

  const { data: session } = await supabase
    .from("rehearsal_sessions")
    .select("id, scenario_id, context, goal, difficulty, status")
    .eq("id", body.sessionId)
    .eq("user_id", data.claims.sub)
    .single();

  if (!session) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  // Per-user limit (10/hour): each mint can become a full voice session,
  // so this bucket is the tightest of the AI limits.
  const rateLimit = await checkAiRateLimit(data.claims.sub, "realtime");
  if (!rateLimit.allowed) return rateLimitResponse(rateLimit);

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    logAiFallback("realtime", "missing_key");
    return Response.json(
      {
        error: "Live voice is not connected right now. You can continue by typing, with sample questions clearly labelled.",
        ...aiModeFields("mock"),
      },
      { status: 503 }
    );
  }

  const instructions = buildRealtimeInstructions({
    scenarioId: session.scenario_id,
    context: session.context ?? null,
    goal: session.goal ?? null,
    difficulty: session.difficulty ?? 3,
  });

  const res = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      session: {
        type: "realtime",
        model: REALTIME_MODEL,
        instructions,
        output_modalities: ["audio", "text"],
        audio: {
          input: {
            transcription: { model: "gpt-4o-mini-transcribe" },
            noise_reduction: { type: "near_field" },
            turn_detection: {
              // Semantic VAD — judges turn completion from meaning, not
              // silence, so natural thinking pauses don't cut the user off.
              type: "semantic_vad",
              eagerness: "low",
              create_response: true,
              interrupt_response: true,
            },
          },
          output: {
            voice: REALTIME_VOICE,
          },
        },
        max_response_output_tokens: 220,
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!res.ok) {
    logAiFallback("realtime", "openai_error");
    return Response.json(
      {
        error: "Live voice could not start right now. You can continue by typing, with sample questions clearly labelled if AI is unavailable.",
        ...aiModeFields("mock"),
      },
      { status: 502 }
    );
  }

  const payload = (await res.json()) as { value?: string };
  if (!payload.value) {
    return Response.json(
      { error: "No client secret returned" },
      { status: 502 }
    );
  }

  return Response.json({ clientSecret: payload.value, ...aiModeFields("live") });
}
