import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sendWelcomeEmail } from "@/lib/email/mailer";

/**
 * Sends the welcome email to the currently signed-in user.
 * Idempotent via profiles.welcomed_at so it only ever sends once.
 */
export async function POST() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("welcomed_at")
      .eq("id", user.id)
      .single();

    if (profile?.welcomed_at) {
      return NextResponse.json({ status: "already-sent" });
    }

    const name =
      (user.user_metadata?.full_name as string | undefined) ?? undefined;

    await sendWelcomeEmail(user.email, { name });

    await supabase
      .from("profiles")
      .update({ welcomed_at: new Date().toISOString() })
      .eq("id", user.id);

    return NextResponse.json({ status: "sent" });
  } catch (error) {
    console.error("send-welcome failed:", error);
    return NextResponse.json({ error: "Failed to send" }, { status: 500 });
  }
}
