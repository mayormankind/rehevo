import { createClient } from "@/lib/supabase/server";
import { aiModeFields, type AiMode } from "@/lib/ai/ai-mode";
import {
  checkAiRateLimit,
  rateLimitResponse,
} from "@/lib/ai/rate-limit-server";
import { isMissingTableError } from "@/lib/reports/server";
import { clampScore, normalizeDimensions } from "@/lib/reports/report";

/**
 * Save one drill attempt: the user's second try at a moment.
 *
 * Scoring itself happens in /api/ai/evaluate; this route only persists
 * the result the client already has, so a drill attempt is a record,
 * not another AI call. The caller must own the session.
 *
 * If the P1 migration has not been run yet this returns 503 with
 * saved: false and a plain message, so the UI can say the attempt was
 * scored but not saved instead of pretending it was stored.
 */

const MAX_TEXT_LENGTH = 10_000;

interface DrillAttemptBody {
  sessionId?: unknown;
  momentTurnNumber?: unknown;
  prompt?: unknown;
  response?: unknown;
  score?: unknown;
  dimensions?: unknown;
  observation?: unknown;
  dimension?: unknown;
  aiMode?: unknown;
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_TEXT_LENGTH) return null;
  return trimmed;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    return Response.json(
      { error: "Please sign in and try again.", saved: false },
      { status: 401 }
    );
  }
  const userId = data.claims.sub;

  let body: DrillAttemptBody;
  try {
    body = (await request.json()) as DrillAttemptBody;
  } catch {
    return Response.json(
      { error: "That drill attempt could not be read.", saved: false },
      { status: 400 }
    );
  }

  const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
  const momentTurnNumber = Number(body.momentTurnNumber);
  const prompt = cleanText(body.prompt);
  const response = cleanText(body.response);
  const score = Number(body.score);
  const aiMode: AiMode | null =
    body.aiMode === "live" || body.aiMode === "mock" ? body.aiMode : null;

  if (
    !sessionId ||
    !Number.isInteger(momentTurnNumber) ||
    momentTurnNumber < 0 ||
    !prompt ||
    !response ||
    !Number.isFinite(score) ||
    score < 0 ||
    score > 100 ||
    !aiMode
  ) {
    return Response.json(
      {
        error:
          "That drill attempt is missing some details, so it was not saved.",
        saved: false,
      },
      { status: 400 }
    );
  }

  const observation =
    typeof body.observation === "string"
      ? body.observation.trim().slice(0, MAX_TEXT_LENGTH)
      : "";
  const dimensions = normalizeDimensions(body.dimensions).slice(0, 10);
  const dimension =
    typeof body.dimension === "string" && body.dimension.trim()
      ? body.dimension.trim().slice(0, 100)
      : (dimensions.reduce<{ label: string; value: number } | null>(
          (weakest, d) => (!weakest || d.value < weakest.value ? d : weakest),
          null
        )?.label ?? "");

  const { data: session } = await supabase
    .from("rehearsal_sessions")
    .select("id")
    .eq("id", sessionId)
    .eq("user_id", userId)
    .single();

  if (!session) {
    return Response.json(
      { error: "That rehearsal could not be found.", saved: false },
      { status: 403 }
    );
  }

  // Per-user limit (30/hour), matching the evaluate bucket that scored it.
  const rateLimit = await checkAiRateLimit(userId, "drill-attempt");
  if (!rateLimit.allowed) return rateLimitResponse(rateLimit);

  const { data: attempt, error } = await supabase
    .from("drill_attempts")
    .insert({
      session_id: session.id,
      user_id: userId,
      moment_turn_number: momentTurnNumber,
      prompt,
      response,
      score: clampScore(score),
      dimensions,
      observation,
      dimension,
      ai_mode: aiMode,
    })
    .select("id, created_at")
    .single();

  if (error) {
    if (isMissingTableError(error, "drill_attempts")) {
      return Response.json(
        {
          error:
            "Drill attempts are not set up in the database yet. Run the P1 migration, then try again.",
          saved: false,
        },
        { status: 503 }
      );
    }
    console.warn("[rehevo] drill attempt save category=database_error");
    return Response.json(
      {
        error: "Your drill attempt could not be saved right now.",
        saved: false,
      },
      { status: 500 }
    );
  }

  return Response.json(
    {
      saved: true,
      attempt: {
        id: attempt?.id ?? null,
        sessionId: session.id,
        momentTurnNumber,
        score: clampScore(score),
        dimension,
        aiMode,
        createdAt: attempt?.created_at ?? null,
      },
      ...aiModeFields(aiMode),
    },
    { status: 201 }
  );
}
