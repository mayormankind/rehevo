"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { motion } from "motion/react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { RehevoButton } from "@/components/rehevo/rehevo-button";
import { createClient } from "@/lib/supabase/client";

function RehevoLogo() {
  return (
    <Image src="/rehevo-logo.png" alt="Rehevo Logo" width={1000} height={1000} className="w-24 h-auto" />
  );
}

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sessionState, setSessionState] = useState<"checking" | "ready" | "expired">("checking");

  // updateUser needs the recovery session minted by the emailed link/code.
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSessionState(session ? "ready" : "expired");
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });

    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      window.location.href = "/dashboard";
    }
  };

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
              Choose a new password.
            </h1>
            <p className="text-sm md:text-base text-foreground/55 leading-relaxed max-w-md">
              Almost back in. Pick something you won&apos;t forget this time.
            </p>
          </motion.div>

          <motion.div
            className="flex flex-col gap-4 flex-1"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
          >
            {sessionState === "checking" ? (
              <p className="text-sm text-foreground/45">Checking your reset link...</p>
            ) : sessionState === "expired" ? (
              <div className="flex flex-col gap-4 max-w-sm">
                <p className="text-sm text-foreground/55 leading-relaxed">
                  This reset link is invalid or has expired. Request a fresh
                  code to continue.
                </p>
                <RehevoButton
                  variant="default"
                  size="lg"
                  className="w-full"
                  onClick={() => (window.location.href = "/forgot-password")}
                >
                  Request a new code
                </RehevoButton>
              </div>
            ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4 max-w-sm">
              {error && <p className="text-sm text-error">{error}</p>}
              {(["New password", "Confirm password"] as const).map((label, i) => {
                const isFirst = i === 0;
                return (
                  <div key={label} className="flex flex-col gap-1.5">
                    <label className="text-[11px] font-medium tracking-wide text-foreground/55 uppercase">
                      {label}
                    </label>
                    <div className="relative">
                      <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-[15px] w-[15px] text-foreground/35 pointer-events-none" />
                      <input
                        type={showPw ? "text" : "password"}
                        placeholder={isFirst ? "New password" : "Repeat it"}
                        value={isFirst ? password : confirm}
                        onChange={(e) =>
                          isFirst ? setPassword(e.target.value) : setConfirm(e.target.value)
                        }
                        required
                        minLength={6}
                        className="
                          w-full h-[46px] pl-10 pr-10
                          bg-ink-800/50 border border-foreground/12
                          text-sm text-foreground placeholder:text-foreground/25
                          outline-none
                          focus:border-rehevo-amber/40 focus:ring-1 focus:ring-rehevo-amber/15
                          transition-all duration-200
                        "
                        style={{ borderRadius: "3px" }}
                      />
                      {isFirst && (
                        <button
                          type="button"
                          aria-label={showPw ? "Hide password" : "Show password"}
                          onClick={() => setShowPw((p) => !p)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-foreground/35 hover:text-foreground/65 transition-colors"
                        >
                          {showPw ? <EyeOff className="h-[15px] w-[15px]" /> : <Eye className="h-[15px] w-[15px]" />}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              <RehevoButton type="submit" variant="default" size="lg" className="w-full mt-2" disabled={loading}>
                {loading ? "Updating..." : "Update password"}
              </RehevoButton>
            </form>
            )}
          </motion.div>

          <motion.div
            className="h-px bg-rehevo-amber/25"
            initial={{ scaleX: 0, originX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: 0.8, duration: 1, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      </div>
    </div>
  );
}
