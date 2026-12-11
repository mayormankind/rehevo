"use client";

import { useRouter } from "next/navigation";

/**
 * Reopens the onboarding tour. On the dashboard it fires the event the
 * tour listens for; anywhere else it goes to the dashboard with ?tour=1.
 */
export function ShowTourButton({
  onDashboard = false,
  className = "",
  dataTour,
  label = "Show tour again",
}: {
  onDashboard?: boolean;
  className?: string;
  dataTour?: string;
  label?: string;
}) {
  const router = useRouter();
  return (
    <button
      type="button"
      data-tour={dataTour}
      onClick={() => {
        if (onDashboard) {
          window.dispatchEvent(new Event("rehevo:show-tour"));
        } else {
          router.push("/dashboard?tour=1");
        }
      }}
      className={
        className ||
        "inline-flex items-center justify-center gap-2 rounded-full border border-surface-light/30 px-5 py-2.5 text-sm font-medium text-surface-light transition-colors hover:border-rehevo-amber hover:text-rehevo-amber"
      }
    >
      {label}
    </button>
  );
}
