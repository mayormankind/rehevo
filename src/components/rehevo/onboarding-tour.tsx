"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { driver } from "driver.js";
import "driver.js/dist/driver.css";
import {
  buildTourSteps,
  parseStoredTourStep,
  TOUR_SESSION_KEY,
  TOUR_SHOW_EVENT,
  type TourProgress,
  type TourStepDef,
} from "@/lib/tour/tour-steps";

/**
 * Interactive onboarding spotlight tour (driver.js).
 *
 * Mounted once in the app shell, so it survives client navigation.
 * It fetches its own state from /api/tour/state, auto-opens once on
 * /dashboard for a signed-in user who has not dismissed it, and fails
 * closed: any fetch error or a pre-migration database means no
 * auto-open. Manual reopen always works, via the "rehevo:show-tour"
 * window event or a ?tour=1 query, even before the migration lands.
 *
 * Cross-page steps: advancing to a step on another route stores the
 * step index in sessionStorage, destroys the driver without marking
 * dismissal, and routes there. On the new page the tour resumes at
 * that index after polling up to 8s for the target selector. If the
 * target never appears, the step shows as a centred popover instead
 * of breaking. Highlighted controls are look-but-do-not-touch
 * (disableActiveInteraction), so the tour never starts a rehearsal.
 */

interface TourState {
  dismissed: boolean;
  unavailable: boolean;
  progress: TourProgress;
  latestCompletedSessionId: string | null;
  latestReportSessionId: string | null;
}

type DriverInstance = ReturnType<typeof driver>;

/** Ask the mounted tour to start again from step 0. */
export function showRehevoTour() {
  window.dispatchEvent(new Event(TOUR_SHOW_EVENT));
}

async function fetchTourState(): Promise<TourState | null> {
  try {
    const res = await fetch("/api/tour/state", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<TourState>;
    return {
      dismissed: data.dismissed !== false,
      unavailable: data.unavailable === true,
      progress: {
        hasSessions: data.progress?.hasSessions === true,
        hasCompleted: data.progress?.hasCompleted === true,
        hasReport: data.progress?.hasReport === true,
      },
      latestCompletedSessionId: data.latestCompletedSessionId ?? null,
      latestReportSessionId: data.latestReportSessionId ?? null,
    };
  } catch {
    return null;
  }
}

async function postTourState(
  action: "dismiss" | "complete" | "reset"
): Promise<void> {
  try {
    await fetch("/api/tour/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
      keepalive: true,
    });
  } catch {
    // Best effort only. A failed dismissal write must never break
    // the page the user is standing on.
  }
}

function storeStep(index: number) {
  try {
    window.sessionStorage.setItem(TOUR_SESSION_KEY, String(index));
  } catch {
    // Private mode and similar: tour still works within one page.
  }
}

function readStoredStep(): string | null {
  try {
    return window.sessionStorage.getItem(TOUR_SESSION_KEY);
  } catch {
    return null;
  }
}

function clearStoredStep() {
  try {
    window.sessionStorage.removeItem(TOUR_SESSION_KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}

function isVisible(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

async function waitForSelector(
  selector: string,
  timeoutMs: number
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const el = document.querySelector(selector);
    if (el && isVisible(el)) return true;
    if (Date.now() >= deadline) return false;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

export function OnboardingTour() {
  const pathname = usePathname();
  const router = useRouter();

  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const driverRef = useRef<DriverInstance | null>(null);
  const stepsRef = useRef<TourStepDef[]>([]);
  const indexRef = useRef(0);
  const activeRef = useRef(false);
  const busyRef = useRef(false);
  const suppressDismissRef = useRef(false);
  const autoCheckedRef = useRef(false);
  const startTokenRef = useRef(0);

  const destroyDriver = useCallback((suppressDismiss: boolean) => {
    const instance = driverRef.current;
    if (!instance) return;
    suppressDismissRef.current = suppressDismiss;
    driverRef.current = null;
    activeRef.current = false;
    instance.destroy();
  }, []);

  const startTour = useCallback(
    async (fromIndex: number, state: TourState | null) => {
      const token = ++startTokenRef.current;
      const steps = buildTourSteps(state?.progress, {
        latestCompletedSessionId: state?.latestCompletedSessionId ?? null,
        latestReportSessionId: state?.latestReportSessionId ?? null,
      });
      if (fromIndex < 0 || fromIndex >= steps.length) return;
      stepsRef.current = steps;
      indexRef.current = fromIndex;

      const step = steps[fromIndex];
      if (step.route !== pathnameRef.current) {
        // Resume on the step's own page once we land there.
        storeStep(fromIndex);
        router.push(step.route);
        return;
      }

      const found = await waitForSelector(step.selector, 8000);
      if (token !== startTokenRef.current) return;
      if (pathnameRef.current !== step.route || activeRef.current) return;

      let instance: DriverInstance | null = null;

      const activeIndex = () => {
        const fromDriver = (
          instance as unknown as {
            getActiveIndex?: () => number | undefined;
          } | null
        )?.getActiveIndex?.();
        return typeof fromDriver === "number" ? fromDriver : indexRef.current;
      };

      const goToStep = async (target: number) => {
        if (busyRef.current || !instance) return;
        if (target < 0 || target === activeIndex()) return;
        busyRef.current = true;
        try {
          if (target >= steps.length) {
            clearStoredStep();
            suppressDismissRef.current = true;
            void postTourState("complete");
            destroyDriver(true);
            return;
          }
          const next = steps[target];
          if (next.route !== pathnameRef.current) {
            storeStep(target);
            destroyDriver(true);
            router.push(next.route);
            return;
          }
          await waitForSelector(next.selector, 1500);
          if (!instance || driverRef.current !== instance) return;
          indexRef.current = target;
          if (target > activeIndex()) instance.moveNext();
          else instance.movePrevious();
        } finally {
          busyRef.current = false;
        }
      };

      instance = driver({
        showProgress: true,
        progressText: "{{current}} of {{total}}",
        nextBtnText: "Next",
        prevBtnText: "Back",
        doneBtnText: "Done",
        showButtons: ["next", "previous", "close"],
        allowClose: true,
        overlayClickBehavior: "close",
        allowKeyboardControl: true,
        disableActiveInteraction: true,
        animate: !window.matchMedia("(prefers-reduced-motion: reduce)")
          .matches,
        smoothScroll: true,
        overlayColor: "#05080b",
        overlayOpacity: 0.8,
        popoverOffset: 16,
        stagePadding: 10,
        stageRadius: 12,
        popoverClass: "rehevo-tour-popover",
        steps: steps.map((s, i) => ({
          // Only the step we resume on can be missing after polling;
          // it then renders as a centred popover with no element.
          element: i === fromIndex && !found ? undefined : s.selector,
          disableActiveInteraction: true,
          popover: {
            title: s.title,
            description: s.description,
            side: s.side ?? "bottom",
            align: s.align ?? ("center" as const),
          },
        })),
        onNextClick: () => {
          void goToStep(activeIndex() + 1);
        },
        onPrevClick: () => {
          void goToStep(activeIndex() - 1);
        },
        onHighlighted: (_element, _step, opts) => {
          const index = (
            opts as unknown as { state?: { activeIndex?: number } }
          )?.state?.activeIndex;
          if (typeof index !== "number" || !steps[index]) return;
          if (steps[index].route !== pathnameRef.current) {
            // Keyboard advance can bypass onNextClick. Treat landing
            // on another route's step as a cross-page move.
            storeStep(index);
            destroyDriver(true);
            router.push(steps[index].route);
            return;
          }
          indexRef.current = index;
          storeStep(index);
        },
        onPopoverRender: (popover, opts) => {
          const dom = popover as unknown as {
            footer?: HTMLElement;
            footerButtons?: HTMLElement;
            nextButton?: HTMLElement;
          };
          const container = dom.footerButtons ?? dom.footer;
          if (!container) return;
          const index =
            (opts as unknown as { state?: { activeIndex?: number } })?.state
              ?.activeIndex ?? indexRef.current;
          let skip = container.querySelector<HTMLButtonElement>(
            ".rehevo-tour-skip"
          );
          if (!skip) {
            skip = document.createElement("button");
            skip.type = "button";
            skip.className = "rehevo-tour-skip";
            skip.textContent = "Skip";
            skip.setAttribute("aria-label", "Skip tour");
            skip.addEventListener("click", () => {
              // Not suppressed: onDestroyed records the dismissal.
              instance?.destroy();
            });
            if (dom.nextButton?.parentElement === container) {
              container.insertBefore(skip, dom.nextButton);
            } else {
              container.appendChild(skip);
            }
          }
          skip.style.display = index >= steps.length - 1 ? "none" : "";
        },
        onDestroyed: () => {
          if (driverRef.current === instance) driverRef.current = null;
          activeRef.current = false;
          if (suppressDismissRef.current) return;
          // Close button, Escape, overlay click or Skip.
          clearStoredStep();
          void postTourState("dismiss");
        },
      });

      driverRef.current = instance;
      activeRef.current = true;
      suppressDismissRef.current = false;
      storeStep(fromIndex);
      instance.drive(fromIndex);
    },
    [destroyDriver, router]
  );

  // Resume, ?tour=1 and one-time auto-open, re-evaluated per route.
  useEffect(() => {
    if (activeRef.current) {
      const current = stepsRef.current[indexRef.current];
      if (current && current.route !== pathname) {
        // Our own cross-page moves destroy the driver before routing,
        // so still being active on a new route means the user
        // navigated away themselves. End the tour as a dismissal.
        startTokenRef.current += 1;
        clearStoredStep();
        destroyDriver(false);
      }
      return;
    }

    let cancelled = false;
    void (async () => {
      const stored = readStoredStep();
      if (stored !== null) {
        const state = await fetchTourState();
        if (cancelled || activeRef.current) return;
        const steps = buildTourSteps(state?.progress, {
          latestCompletedSessionId: state?.latestCompletedSessionId ?? null,
          latestReportSessionId: state?.latestReportSessionId ?? null,
        });
        const index = parseStoredTourStep(stored, steps.length);
        if (index === null) {
          clearStoredStep();
          return;
        }
        await startTour(index, state);
        return;
      }

      const params = new URLSearchParams(window.location.search);
      if (params.get("tour") === "1") {
        params.delete("tour");
        const query = params.toString();
        window.history.replaceState(
          null,
          "",
          window.location.pathname + (query ? `?${query}` : "")
        );
        await postTourState("reset");
        const state = await fetchTourState();
        if (cancelled || activeRef.current) return;
        await startTour(0, state);
        return;
      }

      if (pathname === "/dashboard" && !autoCheckedRef.current) {
        const state = await fetchTourState();
        if (cancelled || activeRef.current) return;
        // Fail closed: no state, already dismissed, or the database
        // cannot remember dismissal yet means no auto-open. A failed
        // fetch is not marked checked, so returning to the dashboard
        // can retry; a definite answer is only acted on once.
        if (!state) return;
        autoCheckedRef.current = true;
        if (state.dismissed || state.unavailable) return;
        if (pathnameRef.current !== "/dashboard") return;
        await startTour(0, state);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pathname, startTour, destroyDriver]);

  // "Show tour again" buttons dispatch this event. They may navigate
  // to /dashboard first; if not, startTour routes there itself.
  useEffect(() => {
    const onShowTour = () => {
      void (async () => {
        clearStoredStep();
        destroyDriver(true);
        await postTourState("reset");
        const state = await fetchTourState();
        await startTour(0, state);
      })();
    };
    window.addEventListener(TOUR_SHOW_EVENT, onShowTour);
    return () => window.removeEventListener(TOUR_SHOW_EVENT, onShowTour);
  }, [startTour, destroyDriver]);

  // Leaving the app shell entirely ends the tour quietly, without
  // recording a dismissal the user never chose.
  useEffect(() => {
    return () => {
      startTokenRef.current += 1;
      destroyDriver(true);
    };
  }, [destroyDriver]);

  return null;
}
