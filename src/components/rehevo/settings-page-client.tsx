"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Settings2,
  Lock,
  Bell,
  User,
  Shield,
  ArrowRight,
  Download,
  Trash2,
} from "lucide-react";
import { SettingsSignOut } from "@/components/rehevo/settings-sign-out";
import { DELETE_CONFIRMATION } from "@/lib/account/account-data";

type TabId = "profile" | "preferences" | "privacy" | "notifications";

const TABS: { id: TabId; icon: typeof User; label: string }[] = [
  { id: "profile", icon: User, label: "Profile" },
  { id: "preferences", icon: Settings2, label: "Preferences" },
  { id: "privacy", icon: Lock, label: "Privacy & Security" },
  { id: "notifications", icon: Bell, label: "Notifications" },
];

interface SettingsPageClientProps {
  displayName: string;
  email: string;
  focusArea: string;
  joinedDate: string;
  initials: string;
  sessionCount: number;
}

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-surface-light/10 bg-ink-900/40 p-6 md:p-7">
      {children}
    </div>
  );
}

function ProfilePanel({
  displayName,
  email,
  focusArea,
  joinedDate,
  initials,
}: SettingsPageClientProps) {
  return (
    <Panel>
      <div className="flex items-start sm:items-center gap-4 sm:gap-5 mb-6">
        <div
          className="w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center flex-shrink-0"
          style={{ background: "linear-gradient(135deg, #F59E3B 0%, #B06A1A 100%)" }}
        >
          <span className="font-serif text-lg sm:text-xl text-ink-950 font-medium">
            {initials}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="font-serif text-xl text-surface-light leading-snug">{displayName}</h2>
          <p className="text-sm text-surface-light/60 mt-0.5 truncate">{email}</p>
        </div>
      </div>
      <div className="border-t border-surface-light/[0.07] mb-6" />
      <h3 className="text-sm font-medium text-surface-light mb-4">Personal Information</h3>
      <div className="flex flex-col gap-4">
        {[
          { label: "Full Name", value: displayName },
          { label: "Email Address", value: email },
          { label: "Practice Focus", value: focusArea },
          { label: "Joined", value: joinedDate },
        ].map(({ label, value }) => (
          <div key={label} className="flex items-start justify-between gap-4">
            <p className="text-[10px] font-medium tracking-[0.12em] uppercase text-surface-light/45 min-w-[110px] flex-shrink-0">
              {label}
            </p>
            <p className="text-sm text-surface-light/85 text-right">{value}</p>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 mt-6 pt-4 border-t border-surface-light/[0.07]">
        <Shield className="w-3.5 h-3.5 text-surface-light/40 flex-shrink-0" />
        <p className="text-[11px] text-surface-light/50">
          Your sessions are only visible to your account. Export or delete your data in Privacy &amp; Security.
        </p>
      </div>
    </Panel>
  );
}

function PreferencesPanel() {
  return (
    <Panel>
      <h3 className="text-sm font-medium text-surface-light mb-3">Practice Preferences</h3>
      <p className="text-sm leading-relaxed text-surface-light/75">
        Difficulty, context, and your goal are chosen when you set up each
        rehearsal, so there are no saved preference switches to manage here yet.
        Nothing on this page pretends to save a setting that is not stored.
      </p>
      <Link
        href="/scenarios"
        className="mt-6 inline-flex items-center gap-2 rounded-full bg-rehevo-amber px-5 py-2.5 text-sm font-medium text-ink-950 hover:bg-rehevo-amber/90"
      >
        Choose a scenario <ArrowRight className="h-4 w-4" />
      </Link>
    </Panel>
  );
}

function PrivacyPanel() {
  const [confirmation, setConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canDelete = confirmation === DELETE_CONFIRMATION && !deleting;

  async function handleDelete() {
    if (!canDelete) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Your account could not be deleted right now. Please try again.");
        setDeleting(false);
        return;
      }
      window.location.href = "/login";
    } catch {
      setError("Your account could not be deleted right now. Please try again.");
      setDeleting(false);
    }
  }

  return (
    <Panel>
      <h3 className="text-sm font-medium text-surface-light mb-3">Privacy &amp; Security</h3>
      <p className="text-sm leading-relaxed text-surface-light/75">
        Your rehearsal sessions and transcripts are stored in Supabase and are
        only visible to your account. When you rehearse, your answers are sent
        to OpenAI to generate questions and feedback. Rehevo does not sell your
        data, and your sessions are not used to train AI models. Data is kept
        until you delete it or delete your account.
      </p>

      <div className="mt-6 flex flex-col gap-3 border-t border-surface-light/[0.07] pt-6">
        <a
          href="/api/account/export"
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-surface-light/25 px-4 py-2.5 text-sm text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber"
        >
          <Download className="h-4 w-4" /> Download my data (JSON)
        </a>
        <Link
          href="/forgot-password"
          className="inline-flex items-center justify-center rounded-lg border border-surface-light/25 px-4 py-2.5 text-sm text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber"
        >
          Change password by email
        </Link>
        <SettingsSignOut />
      </div>

      <div className="mt-8 rounded-lg border border-error/30 bg-error/10 p-5">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-surface-light">
          <Trash2 className="h-4 w-4 text-error" /> Delete account
        </h4>
        <p className="mt-2 text-sm leading-relaxed text-surface-light/75">
          This permanently deletes your profile, rehearsal sessions, transcripts,
          and sign-in account. It cannot be undone. Download your data first if
          you want a copy.
        </p>
        <label className="mt-4 block text-xs font-medium uppercase tracking-wide text-surface-light/60" htmlFor="delete-confirmation">
          Type {DELETE_CONFIRMATION} to confirm
        </label>
        <input
          id="delete-confirmation"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          autoComplete="off"
          className="mt-2 w-full rounded-md border border-surface-light/25 bg-ink-950 px-3 py-2.5 text-sm text-surface-light placeholder:text-surface-light/40 outline-none focus:border-error"
          placeholder={DELETE_CONFIRMATION}
        />
        {error && <p className="mt-3 text-sm text-error" role="alert">{error}</p>}
        <button
          type="button"
          onClick={handleDelete}
          disabled={!canDelete}
          className="mt-4 w-full rounded-lg bg-error px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {deleting ? "Deleting account..." : "Permanently delete my account"}
        </button>
      </div>
    </Panel>
  );
}

function NotificationsPanel() {
  return (
    <Panel>
      <h3 className="text-sm font-medium text-surface-light mb-3">Notifications</h3>
      <p className="text-sm leading-relaxed text-surface-light/75">
        Rehevo does not send practice reminders or weekly reports yet, so there
        are no notification switches to turn on or off. Account emails, such as
        verification and password reset, are still sent when you ask for them.
      </p>
    </Panel>
  );
}

function ProgressCard({ sessionCount }: { sessionCount: number }) {
  return (
    <div className="relative rounded-lg overflow-hidden border border-surface-light/10">
      <div className="absolute inset-0 z-0">
        <Image
          src="/images/hero/final-cta.png"
          alt=""
          fill
          className="object-cover object-center"
          sizes="(max-width: 1024px) 100vw, 300px"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink-950 via-ink-950/80 to-ink-950/40" />
      </div>
      <div className="relative z-10 p-6 text-surface-light">
        <span className="h-px w-6 bg-rehevo-amber/80 block mb-4" />
        <h3 className="font-serif text-2xl leading-snug mb-2">
          Small steps.
          <br />
          Big progress.
        </h3>
        <p className="text-xs text-surface-light/70 leading-relaxed mb-6">
          Every rehearsal builds a more confident you.
        </p>
        <div className="mb-6">
          <p className="font-serif text-4xl leading-none mb-1">{sessionCount}</p>
          <p className="text-[11px] text-surface-light/65">
            {sessionCount === 1 ? "Rehearsal saved to your account" : "Rehearsals saved to your account"}
          </p>
        </div>
        <Link
          href="/sessions"
          className="w-full flex items-center justify-between px-4 py-3 rounded-lg border border-rehevo-amber/40 bg-ink-950/60 hover:bg-rehevo-amber/15 transition-colors duration-200"
        >
          <span className="text-sm text-surface-light">View your sessions</span>
          <ArrowRight className="w-4 h-4 text-rehevo-amber" />
        </Link>
      </div>
    </div>
  );
}

export function SettingsPageClient(props: SettingsPageClientProps) {
  const [activeTab, setActiveTab] = useState<TabId>("profile");

  return (
    <>
      <div className="lg:hidden -mx-6 px-6 mb-5">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5" style={{ scrollbarWidth: "none" }}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                aria-pressed={isActive}
                className={`flex-shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium transition-all duration-150 whitespace-nowrap min-h-[36px] border ${
                  isActive
                    ? "text-surface-light bg-surface-light/10 border-rehevo-amber/50"
                    : "text-surface-light/65 hover:text-surface-light bg-surface-light/[0.04] border-surface-light/15"
                }`}
              >
                <tab.icon className={`w-3.5 h-3.5 ${isActive ? "text-rehevo-amber" : "text-surface-light/45"}`} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr_300px] gap-8 xl:gap-10">
        <aside className="hidden lg:flex flex-col gap-6">
          <nav className="flex flex-col gap-0.5" aria-label="Account settings">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  aria-pressed={isActive}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-all duration-150 w-full text-left ${
                    isActive
                      ? "bg-rehevo-amber/10 text-surface-light font-medium border-l-2 border-rehevo-amber"
                      : "text-surface-light/65 hover:text-surface-light hover:bg-surface-light/[0.04] border-l-2 border-transparent"
                  }`}
                >
                  <tab.icon className={`w-4 h-4 flex-shrink-0 ${isActive ? "text-rehevo-amber" : "text-surface-light/45"}`} />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </aside>

        <main aria-live="polite" className="min-w-0">
          {activeTab === "profile" && <ProfilePanel {...props} />}
          {activeTab === "preferences" && <PreferencesPanel />}
          {activeTab === "privacy" && <PrivacyPanel />}
          {activeTab === "notifications" && <NotificationsPanel />}
        </main>

        <aside className="flex flex-col gap-4 min-w-0">
          <ProgressCard sessionCount={props.sessionCount} />
        </aside>
      </div>
    </>
  );
}
