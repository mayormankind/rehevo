import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createAnonClient } from "@supabase/supabase-js";
import { sendVerificationEmail } from "@/lib/email/mailer";
import { checkRateLimit } from "@/lib/rate-limit";
import { env } from "@/env";

const bodySchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6),
});

async function issueVerification(email: string) {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: {
      redirectTo: `${env.NEXT_PUBLIC_SITE_URL}/auth/callback`,
    },
  });

  if (error) throw error;

  const props = data.properties;
  const actionUrl =
    `${env.NEXT_PUBLIC_SITE_URL}/auth/callback` +
    `?token_hash=${encodeURIComponent(props.hashed_token)}` +
    `&type=magiclink&next=/onboarding`;

  await sendVerificationEmail(email, {
    otp: props.email_otp,
    actionUrl,
  });
}

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await request.json());

    if (!checkRateLimit(`signup:${body.email.toLowerCase()}`)) {
      return NextResponse.json(
        { error: "Too many attempts. Try again in a few minutes." },
        { status: 429 }
      );
    }

    const admin = createAdminClient();

    const { data: created, error: createError } =
      await admin.auth.admin.createUser({
        email: body.email,
        password: body.password,
        email_confirm: false,
        user_metadata: { full_name: body.name },
      });

    if (createError) {
      // Already registered — either resend verification (unconfirmed)
      // or tell them to log in (confirmed).
      if (
        createError.message.toLowerCase().includes("already") ||
        createError.status === 422
      ) {
        const anon = createAnonClient(
          env.NEXT_PUBLIC_SUPABASE_URL!,
          env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
        );
        const { error: signInError } = await anon.auth.signInWithPassword({
          email: body.email,
          password: body.password,
        });

        if (signInError?.message.toLowerCase().includes("not confirmed")) {
          await issueVerification(body.email);
          return NextResponse.json({ status: "resent" });
        }

        return NextResponse.json(
          { error: "An account with this email already exists. Try logging in." },
          { status: 409 }
        );
      }
      throw createError;
    }

    if (!created.user) throw new Error("User creation failed");

    await issueVerification(body.email);
    return NextResponse.json({ status: "created" });
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? "Invalid request"
        : error instanceof Error
          ? error.message
          : "Something went wrong";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
