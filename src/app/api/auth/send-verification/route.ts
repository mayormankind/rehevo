import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendVerificationEmail } from "@/lib/email/mailer";
import { checkRateLimit } from "@/lib/rate-limit";
import { env } from "@/env";

const bodySchema = z.object({
  email: z.string().email(),
});

export async function POST(request: Request) {
  try {
    const { email } = bodySchema.parse(await request.json());

    if (!checkRateLimit(`verify:${email.toLowerCase()}`)) {
      return NextResponse.json(
        { error: "Too many attempts. Try again in a few minutes." },
        { status: 429 }
      );
    }

    const admin = createAdminClient();

    // magiclink works for unconfirmed users without a password —
    // verifying it confirms the email and creates a session.
    const { data, error } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: {
        redirectTo: `${env.NEXT_PUBLIC_SITE_URL}/auth/callback`,
      },
    });

    if (!error) {
      const props = data.properties;
      const actionUrl =
        `${env.NEXT_PUBLIC_SITE_URL}/auth/callback` +
        `?token_hash=${encodeURIComponent(props.hashed_token)}` +
        `&type=magiclink&next=/onboarding`;

      await sendVerificationEmail(email, {
        otp: props.email_otp,
        actionUrl,
      });
    } else {
      console.warn("send-verification generateLink failed:", error.message);
    }

    // Always ok — don't reveal whether the account exists.
    return NextResponse.json({ status: "sent" });
  } catch (error) {
    console.error("send-verification failed:", error);
    return NextResponse.json({ status: "sent" });
  }
}
