"use client";

import { Suspense, useState } from "react";
import Image from "next/image";
import { motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound } from "lucide-react";
import { RehevoButton } from "@/components/rehevo/rehevo-button";
import { createClient } from "@/lib/supabase/client";

function RehevoLogo() {
  return (
    <Image src="/rehevo-logo.png" alt="Rehevo Logo" width={1000} height={1000} className="w-24 h-auto" />
  );
}

function VerifyForm() {
  const router = useRouter();
  const params = useSearchParams();
  const email = params.get("email") ?? "";
  const type = params.get("type") === "recovery" ? "recovery" : "signup";

  const [code, setCode] = useState("");
  const [showResend, setShowResend] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || code.length !== 6) return;
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const { error } = await supabase.auth.verifyOtp({
      email,
      token: code,
      type: type === "recovery" ? "recovery" : "magiclink",
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    if (type === "recovery") {
      window.location.href = "/reset-password";
    } else {
      // Fire and forget — welcome email should not block the flow.
      fetch("/api/auth/send-welcome", { method: "POST" }).catch(() => {});
      window.location.href = "/onboarding";
    }
  };

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);

    const res = await fetch(
      type === "recovery" ? "/api/auth/send-reset" : "/api/auth/send-verification",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      }
    );
    const json = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(json.error ?? "Could not resend the code.");
    } else {
      setNotice("A new code is on its way.");
    }
  };

  return (
    <div className="relative z-10 flex flex-col flex-1">
      <div className="w-full max-w-[720px] mx-auto px-6 md:px-12 lg:px-16 py-16 md:py-24 flex flex-col gap-12 flex-1">
        <motion.div
          className="flex flex-col gap-6"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <RehevoLogo />
          <h1 className="font-serif text-3xl md:text-4xl lg:text-5xl text-foreground leading-[1.08] tracking-tight">
            Check your inbox.
          </h1>
          <p className="text-sm md:text-base text-foreground/55 leading-relaxed max-w-md">
            We sent a verification code{email ? ` to ${email}` : " to your email"}.
            Enter it below to continue.
          </p>
        </motion.div>

        <motion.div
          className="flex flex-col gap-4 flex-1"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
        >
          <form onSubmit={handleVerify} className="flex flex-col gap-4 max-w-sm">
            {error && <p className="text-sm text-error">{error}</p>}
            {notice && <p className="text-sm text-success">{notice}</p>}
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-medium tracking-wide text-foreground/55 uppercase">
                Verification code
              </label>
              <div className="relative">
                <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 h-[15px] w-[15px] text-foreground/35 pointer-events-none" />
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="00000000"
                  maxLength={8}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  required
                  className="
                    w-full h-[52px] pl-11 pr-4
                    bg-ink-800/50 border border-foreground/12
                    text-lg tracking-[0.4em] text-foreground placeholder:text-foreground/25
                    font-mono text-center
                    outline-none
                    focus:border-rehevo-amber/40 focus:ring-1 focus:ring-rehevo-amber/15
                    transition-all duration-200
                  "
                  style={{ borderRadius: "3px" }}
                />
              </div>
            </div>
            <p className="text-[11px] text-foreground/35 text-right">
              Wrong email?{" "}
              <button
                type="button"
                onClick={() => router.push(type === "recovery" ? "/forgot-password" : "/signup")}
                className="text-rehevo-amber hover:text-rehevo-amber/75 transition-colors cursor-pointer"
              >
                Go back
              </button>
            </p>

            <RehevoButton
              type="submit"
              variant="default"
              size="lg"
              className="w-full mt-2"
              disabled={loading || code.length < 6}
            >
              {loading ? "Verifying..." : "Verify"}
            </RehevoButton>
          </form>

          <div className="max-w-sm">
            {!showResend ? (
              <p className="text-[11px] text-foreground/35">
                Didn&apos;t get a code?{" "}
                <button
                  onClick={() => setShowResend(true)}
                  className="text-rehevo-amber hover:text-rehevo-amber/75 transition-colors cursor-pointer"
                >
                  Resend it
                </button>
              </p>
            ) : (
              <form onSubmit={handleResend} className="flex flex-col gap-3 mt-2">
                <p className="text-[11px] text-foreground/45 leading-relaxed">
                  We can send a fresh code to your email.
                </p>
                <button
                  type="submit"
                  disabled={loading}
                  className="self-start text-xs text-rehevo-amber hover:text-rehevo-amber/75 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {loading ? "Sending..." : "Send a new code"}
                </button>
              </form>
            )}
          </div>
        </motion.div>

        <motion.div
          className="h-px bg-rehevo-amber/25"
          initial={{ scaleX: 0, originX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ delay: 0.8, duration: 1, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
    </div>
  );
}

export default function VerifyPage() {
  return (
    <div className="relative min-h-screen flex flex-col overflow-hidden bg-ink-950">
      <div className="absolute inset-0 z-0">
        <Image
          src="/images/onboarding/onboarding-desktop.png"
          alt=""
          fill
          priority
          className="hidden md:block object-cover object-center"
          style={{ opacity: 0.3 }}
          sizes="(max-width: 767px) 100vw"
        />
        <Image
          src="/images/onboarding/onboarding-mobile.png"
          alt=""
          fill
          priority
          className="block md:hidden object-cover object-center"
          style={{ opacity: 0.2 }}
          sizes="(max-width: 767px) 100vw"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/60 via-ink-950/40 to-ink-950/70" />
        <div className="absolute inset-0 bg-gradient-to-r from-ink-950/30 via-transparent to-ink-950/20" />
      </div>

      <Suspense fallback={null}>
        <VerifyForm />
      </Suspense>
    </div>
  );
}
