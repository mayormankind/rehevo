import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import OnboardingForm from "./onboarding-form";

export default async function OnboardingPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("primary_category")
    .eq("id", data.claims.sub)
    .single();

  if (profile?.primary_category) {
    redirect("/dashboard");
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-ink-950 text-sm text-foreground/45">
          Loading...
        </div>
      }
    >
      <OnboardingForm />
    </Suspense>
  );
}
