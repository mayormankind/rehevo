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
import { ShowTourButton } from "@/components/product/show-tour-button";
import { createClient } from "@/lib/supabase/client";
import { DELETE_CONFIRMATION } from "@/lib/account/account-data";

const DIFFICULTY_OPTIONS = [
  { value: 1, label: "Supportive", description: "Gentle questions and plenty of room to think." },
  { value: 2, label: "Steady", description: "Fair questions, with mild follow-ups." },
  { value: 3, label: "Challenging", description: "Direct questions that press on weak points." },
  { value: 4, label: "Pressured", description: "Hard follow-ups and little room to dodge." },
  { value: 5, label: "Hostile", description: "The toughest room: sceptical, blunt and relentless." },
];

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
  userId: string;
  defaultDifficulty: number;
}

function Panel({
  children,
  dataTour,
}: {
  children: React.ReactNode;
  dataTour?: string;
}) {
  return (
    <div
      data-tour={dataTour}
      className="rounded-lg border border-surface-light/15 bg-ink-900/40 p-6 md:p-7"
    >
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
    <Panel dataTour="settings-profile">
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
            <p className="text-[10px] font-medium tracking-[0.12em] uppercase text-surface-light/70 min-w-[110px] flex-shrink-0">
              {label}
            </p>
            <p className="text-sm text-surface-light/85 text-right">{value}</p>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 mt-6 pt-4 border-t border-surface-light/15">
        <Shield className="w-3.5 h-3.5 text-surface-light/65 flex-shrink-0" />
        <p className="text-[11px] text-surface-light/75">
          Your sessions are only visible to your account. Export or delete your data in Privacy &amp; Security.
        </p>
      </div>
      <div className="mt-6 border-t border-surface-light/15 pt-5">
        <h3 className="text-sm font-medium text-surface-light mb-2">
          New here, or want a refresher?
        </h3>
        <p className="text-sm leading-relaxed text-surface-light/75 mb-4">
          The short tour walks through scenarios, setup, sessions, moments
          and reports.
        </p>
        <ShowTourButton dataTour="show-tour-again" />
      </div>
    </Panel>
  );
}

function PreferencesPanel({
  userId,
  defaultDifficulty,
}: {
  userId: string;
  defaultDifficulty: number;
}) {
  const [difficulty, setDifficulty] = useState(
    Math.min(5, Math.max(1, Math.round(defaultDifficulty) || 3))
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const selected = DIFFICULTY_OPTIONS[difficulty - 1];

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const supabase = createClient();
      const { error: saveError } = await supabase
        .from("profiles")
        .update({ default_difficulty: difficulty })
        .eq("id", userId);
      if (saveError) {
        setError(
          "Your default difficulty could not be saved. This setting may not be available on your account yet, so please try again later. You can still choose the intensity on each setup page."
        );
        return;
      }
      setMessage(
        `Saved. New rehearsal setups will start at ${selected.label}. You can still change it each time.`
      );
    } catch {
      setError(
        "Your default difficulty could not be saved right now. Please try again. You can still choose the intensity on each setup page."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel>
      <h3 className="text-sm font-medium text-surface-light mb-3">Practice Preferences</h3>
      <p className="text-sm leading-relaxed text-surface-light/80">
        Choose how hard the room should be by default. This applies to new
        rehearsal setups, and you can still change it for any single
        rehearsal. Every rehearsal is fixed at 5 questions, about 10-15
        minutes, so there is no length setting to change.
      </p>

      <div
        role="radiogroup"
        aria-label="Default difficulty"
        className="mt-6 flex flex-col gap-2"
      >
        {DIFFICULTY_OPTIONS.map((option) => {
          const isSelected = difficulty === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => {
                setDifficulty(option.value);
                setMessage(null);
                setError(null);
              }}
              className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${
                isSelected
                  ? "border-rehevo-amber/70 bg-rehevo-amber/10"
                  : "border-surface-light/20 hover:border-surface-light/40"
              }`}
            >
              <span
                className={`mt-1.5 h-2.5 w-2.5 flex-shrink-0 rounded-full ${
                  isSelected ? "bg-rehevo-amber" : "bg-surface-light/40"
                }`}
              />
              <span>
                <span className="block text-sm font-medium text-surface-light">
                  {option.value}. {option.label}
                </span>
                <span className="block text-xs leading-relaxed text-surface-light/75 mt-0.5">
                  {option.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {message && (
        <p role="status" className="mt-4 text-sm leading-relaxed text-surface-light/90">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm leading-relaxed text-red-300">
          {error}
        </p>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-full bg-rehevo-amber px-5 py-2.5 text-sm font-medium text-ink-950 hover:bg-rehevo-amber/90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {saving ? "Saving…" : "Save default difficulty"}
        </button>
        <ShowTourButton />
        <Link
          href="/scenarios"
          className="inline-flex items-center gap-2 rounded-full border border-surface-light/30 px-5 py-2.5 text-sm font-medium text-surface-light hover:border-rehevo-amber hover:text-rehevo-amber"
        >
          Choose a scenario <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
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
          {activeTab === "preferences" && (
            <PreferencesPanel
              userId={props.userId}
              defaultDifficulty={props.defaultDifficulty}
            />
          )}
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
