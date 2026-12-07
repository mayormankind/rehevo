"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 5.04c1.62 0 3.06.56 4.2 1.64l3.12-3.12C17.46 1.8 14.96.72 12 .72 7.44.72 3.56 3.34 1.66 7.28l3.66 2.84C6.24 7.14 8.86 5.04 12 5.04z"
      />
      <path
        fill="#4285F4"
        d="M23.28 12.26c0-.79-.07-1.54-.2-2.26H12v4.52h6.34c-.27 1.47-1.1 2.72-2.36 3.56l3.62 2.81c2.12-1.96 3.68-4.85 3.68-8.63z"
      />
      <path
        fill="#FBBC05"
        d="M5.34 14.6a7.06 7.06 0 0 1 0-4.46L1.68 7.3a11.27 11.27 0 0 0 0 10.14l3.66-2.84z"
      />
      <path
        fill="#34A853"
        d="M12 23.28c3.04 0 5.6-1 7.46-2.72l-3.62-2.8c-1 .68-2.3 1.08-3.84 1.08-3.14 0-5.76-2.1-6.7-4.94l-3.64 2.82c1.9 3.94 5.78 6.56 10.34 6.56z"
      />
    </svg>
  );
}

export function GoogleAuthButton({ label = "Continue with Google" }: { label?: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) {
      setError(error.message);
      setLoading(false);
    }
    // On success the browser navigates away — no need to unset loading.
  };

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={handleGoogle}
        disabled={loading}
        className="
          w-full h-[46px] px-4 flex items-center justify-center gap-3
          bg-ink-800/50 border border-foreground/12
          text-sm text-foreground
          hover:border-foreground/25 hover:bg-ink-800/70
          disabled:opacity-50 disabled:cursor-not-allowed
          transition-all duration-200 cursor-pointer
        "
        style={{ borderRadius: "3px" }}
      >
        <GoogleIcon />
        {loading ? "Redirecting..." : label}
      </button>
      {error && <p className="text-sm text-error">{error}</p>}
    </div>
  );
}

export function AuthDivider() {
  return (
    <div className="flex items-center gap-4 my-1">
      <span className="flex-1 h-px bg-foreground/10" />
      <span className="text-[10px] tracking-[0.18em] uppercase text-foreground/30">
        or
      </span>
      <span className="flex-1 h-px bg-foreground/10" />
    </div>
  );
}
