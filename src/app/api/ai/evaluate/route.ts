import { createClient } from "@/lib/supabase/server";
import { evaluateTurn } from "@/lib/ai/openai-engine";

/**
 * Evaluate a single response — used by the drill experience for second
 * attempts. Requires the caller to own the session the drill belongs to.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { sessionId?: string; prompt?: string; response?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { sessionId, prompt, response } = body;
  if (!sessionId || !prompt?.trim() || !response?.trim()) {
    return Response.json({ error: "Missing fields" }, { status: 400 });
  }

  const { data: session } = await supabase
    .from("rehearsal_sessions")
    .select("id, scenario_id")
    .eq("id", sessionId)
    .eq("user_id", data.claims.sub)
    .single();

  if (!session) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  // evaluation.aiMode is "mock" when heuristic estimates replaced live AI.
  const evaluation = await evaluateTurn(session.scenario_id, prompt, response);
  return Response.json(evaluation);
}
