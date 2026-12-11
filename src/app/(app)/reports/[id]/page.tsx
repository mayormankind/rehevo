import { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { getScenario } from "@/lib/constants/scenarios";
import { getPersistedReport } from "@/lib/reports/server";
import type { PersistedReport } from "@/lib/reports/report";
import { ReportClient } from "@/components/product/report-client";

export const metadata: Metadata = {
  title: "Report — REHEVO",
};

export default async function ReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) {
    redirect("/login");
  }
  const userId = data.claims.sub;

  // Ownership: the report is only ever shown for your own session.
  const { data: session } = await supabase
    .from("rehearsal_sessions")
    .select("id, scenario_id, status")
    .eq("id", id)
    .eq("user_id", userId)
    .single();

  if (!session) {
    redirect("/sessions");
  }

  const { data: turns } = await supabase
    .from("rehearsal_turns")
    .select("turn_number, role, content")
    .eq("session_id", id)
    .order("turn_number", { ascending: true });

  let report: PersistedReport | null = null;
  try {
    report = await getPersistedReport(supabase, id, userId);
  } catch {
    report = null;
  }

  const scenario = getScenario(session.scenario_id);
  const transcript = (turns ?? []).map((t) => ({
    turnNumber: t.turn_number,
    role: t.role,
    content: t.content,
  }));

  return (
    <ReportClient
      sessionId={id}
      scenarioTitle={scenario?.title ?? session.scenario_id}
      status={session.status}
      answerCount={transcript.filter((t) => t.role === "user").length}
      report={report}
      transcript={transcript}
    />
  );
}
