import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

const SECTIONS = [
  {
    title: "Information we collect",
    body: "Rehevo stores your account details (name and email), your profile focus, and your rehearsal sessions and transcripts in Supabase. If you rehearse by voice, your speech is sent to OpenAI for transcription and responses. Rehevo does not store a voice recording in its database. We do not sell your data.",
  },
  {
    title: "How we use your information",
    body: "Your data is used to run your rehearsal, generate questions and feedback, and show your reflection afterwards. Your sessions are not shared or published, and they are not used to train AI models. When AI is not connected, Rehevo labels sample questions and estimated scores as demo mode instead of presenting them as a real AI evaluation.",
  },
  {
    title: "Data storage and security",
    body: "Sessions and transcripts are stored in Supabase with row level security, so your account can only read its own sessions. Data is sent over encrypted connections. We keep rehearsal data until you delete it or delete your account.",
  },
  {
    title: "Your rights",
    body: "You can download your profile, sessions, and transcripts as JSON from Settings, in Privacy and Security. You can also permanently delete your account and associated data from the same place. Deletion cannot be undone, so download a copy first if you want one.",
  },
  {
    title: "Third-party services",
    body: "Rehevo uses Supabase for accounts and storage, OpenAI for AI questions, voice, transcription, and feedback, and Vercel for hosting. Those providers process data only to provide the service.",
  },
];

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-ink-950 text-foreground antialiased">
      <div className="absolute inset-0 z-0">
        <Image
          src="/images/hero/the-reflection-bg.png"
          alt=""
          fill
          className="object-cover object-center opacity-30"
          sizes="(max-width: 767px) 100vw"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/80 via-ink-950/60 to-ink-950/90" />
      </div>

      <div className="relative z-10 w-full max-w-[720px] mx-auto px-6 md:px-12 lg:px-16 py-24 md:py-32">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-xs text-foreground/55 hover:text-foreground transition-colors mb-10"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Rehevo
        </Link>

        <p className="text-[11px] font-medium tracking-[0.22em] uppercase text-rehevo-amber mb-4">
          Legal
        </p>
        <h1 className="font-serif text-4xl md:text-5xl lg:text-[3.25rem] leading-[1.08] tracking-tight text-foreground mb-6">
          Privacy Policy
        </h1>
        <p className="text-sm text-foreground/50 leading-relaxed mb-12">
          Last updated: December 2026
        </p>

        <div className="flex flex-col gap-10">
          {SECTIONS.map((section) => (
            <div key={section.title} className="flex flex-col gap-3">
              <h2 className="font-serif text-xl md:text-2xl text-foreground tracking-tight">
                {section.title}
              </h2>
              <p className="text-sm md:text-base text-foreground/60 leading-relaxed">
                {section.body}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-16 pt-8 border-t border-foreground/[0.07]">
          <p className="text-xs text-foreground/40">
            Questions about your privacy? Email us at <a href="mailto:rehevolve@gmail.com" className="text-rehevo-amber hover:text-rehevo-amber/80 transition-colors">rehevolve@gmail.com</a>, start with the{" "}
            <Link href="/help" className="text-rehevo-amber hover:text-rehevo-amber/80 transition-colors">
              Help page
            </Link>
            , or export and delete your data yourself in Settings.
          </p>
        </div>
      </div>
    </main>
  );
}
