import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendPasswordResetEmail } from "@/lib/email/mailer";
import { checkRateLimit } from "@/lib/rate-limit";
import { env } from "@/env";

const bodySchema = z.object({
  email: z.string().email(),
});

export async function POST(request: Request) {
  // Always respond ok — don't reveal whether the account exists.
  try {
    const body = bodySchema.parse(await request.json());

    if (!checkRateLimit(`reset:${body.email.toLowerCase()}`)) {
      return NextResponse.json(
        { error: "Too many attempts. Try again in a few minutes." },
        { status: 429 }
      );
    }

    const admin = createAdminClient();

    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email: body.email,
      options: {
        redirectTo: `${env.NEXT_PUBLIC_SITE_URL}/auth/callback`,
      },
    });

    if (!error) {
      const props = data.properties;
      const actionUrl =
        `${env.NEXT_PUBLIC_SITE_URL}/auth/callback` +
        `?token_hash=${encodeURIComponent(props.hashed_token)}` +
        `&type=recovery&next=/reset-password`;

      await sendPasswordResetEmail(body.email, {
        otp: props.email_otp,
        actionUrl,
      });
    } else {
      console.warn("send-reset generateLink failed:", error.message);
    }

    return NextResponse.json({ status: "sent" });
  } catch (error) {
    console.error("send-reset failed:", error);
    return NextResponse.json({ status: "sent" });
  }
}
