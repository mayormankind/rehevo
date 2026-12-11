import { createClient } from "@/lib/supabase/server";
import { getAIPromptWithMode } from "@/lib/ai/openai-engine";
import type { TurnMessage } from "@/lib/ai/openai-engine";
import {
  checkAiRateLimit,
  rateLimitResponse,
} from "@/lib/ai/rate-limit-server";

export async function POST(request: Request) {
  // Auth — only the session owner can generate prompts for their session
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

  // Session context is read from the DB — the client cannot spoof
  // scenario, context, goal, or difficulty for a session it doesn't own.
  const { data: session } = await supabase
    .from("rehearsal_sessions")
    .select("id, scenario_id, context, goal, difficulty, status")
    .eq("id", body.sessionId)
    .eq("user_id", data.claims.sub)
    .single();

  if (!session) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  // Per-user limit (60/hour): far above a normal 5-question rehearsal,
  // low enough to stop scripted abuse of the AI key.
  const rateLimit = await checkAiRateLimit(data.claims.sub, "turn");
  if (!rateLimit.allowed) return rateLimitResponse(rateLimit);

  // Conversation history is also read from the DB so the AI only ever
  // sees the persisted transcript of this user's own session.
  const { data: dbTurns } = await supabase
    .from("rehearsal_turns")
    .select("role, content")
    .eq("session_id", session.id)
    .order("turn_number", { ascending: true });

  const turns: TurnMessage[] = (dbTurns ?? [])
    .filter((t) => t.role === "user" || t.role === "ai")
    .map((t) => ({ role: t.role as "user" | "ai", content: t.content }));

  const isFirstQuestion = !turns.some((t) => t.role === "ai");

  const result = await getAIPromptWithMode(
    session.scenario_id,
    session.context ?? null,
    session.goal ?? null,
    session.difficulty ?? 3,
    turns,
    isFirstQuestion
  );

  return Response.json(result);
}
