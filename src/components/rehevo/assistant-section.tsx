"use client";

import { useEffect, useRef } from "react";

/**
 * The agent assistant section on the rehearsal page (Cognizant Open Agentic
 * Web Challenge). It renders the mount markup the browser runtime needs —
 * #assistant-status and #agent-app with its slots — then loads the runtime
 * mount module (public/site.js) and its stylesheet (public/assistant.css)
 * as plain files, not through the Next.js bundler.
 *
 * The room itself publishes window.__rehevoPage (see
 * rehearsal-room-client.tsx); the mount module reads it for its
 * confirmation dialogs. If the assistant fails to load, the page keeps
 * working: the status line says so and the room's own controls are
 * unaffected.
 */
export default function AssistantSection() {
  const loadedRef = useRef(false);

  useEffect(() => {
    if (loadedRef.current) return;
    loadedRef.current = true;

    if (!document.querySelector('link[href="/assistant.css"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "/assistant.css";
      document.head.appendChild(link);
    }
    if (!document.querySelector('script[src="/site.js"]')) {
      const script = document.createElement("script");
      script.type = "module";
      script.src = "/site.js";
      document.body.appendChild(script);
    }
  }, []);

  return (
    <section
      id="assistant"
      className="assistant relative z-10 w-full max-w-[720px] mx-auto px-6 pb-16"
      aria-labelledby="assistant-heading"
    >
      <h2
        id="assistant-heading"
        className="font-serif text-2xl tracking-tight text-surface-light"
      >
        Ask <span className="text-rehevo-amber">Rehevo</span>
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-surface-light/60">
        Start a rehearsal, get the next question, or ask for feedback on your
        last answer.
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-surface-light/40">
        Your messages and this page&rsquo;s data go to the LLM provider you
        choose in the settings below. You confirm anything that cannot be
        undone before it happens.
      </p>
      <p id="assistant-status" role="status" className="mt-3 text-xs text-rehevo-amber/80">
        Connecting the assistant… If this message stays, the assistant could
        not load. You can still use the page directly.
      </p>
      <div id="agent-app">
        <div data-ns-slot="header"></div>
        <div className="assistant-panels">
          <div data-ns-slot="chat"></div>
          <div data-ns-slot="agents"></div>
        </div>
        <div data-ns-slot="settings"></div>
      </div>
    </section>
  );
}
