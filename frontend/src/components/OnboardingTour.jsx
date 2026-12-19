import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  LayoutGrid,
  Link2,
  ListChecks,
  Map,
  MousePointerClick,
  PanelRight,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  X,
} from "lucide-react";

const STORAGE_KEY = "shaadi_seating_tour_seen_v1";

const DEFAULT_STEPS = [
  {
    id: "welcome",
    selector: null,
    badge: "Quick Judge Walkthrough",
    title: "Welcome to Shaadi Seating Planner",
    description:
      "An AWS serverless constraint solver for chaotic Indian wedding seating—placing 400+ guests across 45 tables while respecting family clusters, elders, wheelchairs, thermal zones, and family feuds.",
    highlights: [
      "Zero split families & zero keep-apart conflicts",
      "Minimal-churn re-solving when surprise RSVPs arrive",
      "Shareable seating plans persisted in DynamoDB",
    ],
    Icon: Sparkles,
  },
  {
    id: "tab-tables",
    selector: '[data-tour="tab-tables"]',
    badge: "Tab 1 · Seating Plan",
    title: "Seating Plan Directory",
    description:
      "Your default command view—lists all 45 tables grouped by thermal zone (Warm, Moderate, Breeze) with live occupancy, wheelchair icons, and open seat indicators.",
    highlights: [
      "Use the zone filter chips below to isolate Warm or Wheelchair tables",
      "Search any guest, family, or table ID (like T01) from the summary bar",
    ],
    Icon: LayoutGrid,
  },
  {
    id: "tab-map",
    selector: '[data-tour="tab-map"]',
    badge: "Tab 2 · Floorplan Map",
    title: "2D Spatial Floorplan Map",
    description:
      "Switch here to see the physical hall layout relative to the Stage/Mandap, indoor heater canopy, and AC breeze zones—making it easy to verify why elders and wheelchairs sit where they do.",
    highlights: [
      "Color-coded thermal zones and stage proximity",
      "Highlights tables affected by late RSVPs or search queries",
    ],
    Icon: Map,
  },
  {
    id: "tab-rules",
    selector: '[data-tour="tab-rules"]',
    badge: "Tab 3 · Rules & Conflicts",
    title: "Rules & Conflict Audit",
    description:
      "Full transparency for planners and judges: inspect every hard keep-apart rule, verify 0 violations, and click any table badge to jump straight to that table.",
    highlights: [
      "Audits every family feud and keep-apart pair",
      "Confirms 0 split families and 0 hard constraint breaks",
    ],
    Icon: ListChecks,
  },
  {
    id: "table-grid",
    selector: '[data-tour="table-grid"]',
    badge: "Interactive · Left Panel",
    title: "Click Any Table to Inspect Its Seats",
    description:
      "Each card represents a table (T01–T45) with numbered seats, teal wheelchair badges, and open-seat highlights. Click any table card—like T01 or T04—to load its full guest roster on the right.",
    highlights: [
      "Teal wheelchair icons mark accessible seats in use",
      "Green 'open' tags show available capacity at a glance",
    ],
    Icon: MousePointerClick,
  },
  {
    id: "table-inspector",
    selector: '[data-tour="table-inspector"]',
    badge: "Interactive · Right Panel",
    title: "Live Table & Guest Inspector",
    description:
      "Shows every guest seated at your selected table—including family side, elder/wheelchair flags, dietary preference (VEG/Non-Veg), and clickable keep-apart links (e.g. 'Kept apart from Nikhil Joshi at T36').",
    highlights: [
      "Tracks exact seated count and wheelchair slot usage (e.g. 2 of 2)",
      "Click any blue table link inside a guest card to jump straight there",
    ],
    Icon: PanelRight,
  },
  {
    id: "late-rsvp",
    selector: '[data-tour="late-rsvp-btn"]',
    badge: "Minimal-Churn Engine",
    title: "Simulate a Last-Minute RSVP (+6 Chawla)",
    description:
      "Seats a surprise 6-member family (with elders & wheelchair needs) via AWS Step Functions without scrambling the hall—nearly all 400 original guests stay in their exact seats.",
    highlights: [
      "Displays an expandable churn diff showing who moved and where",
      "Automatically selects the table hosting the new family",
    ],
    Icon: UserPlus,
  },
  {
    id: "custom-rsvp",
    selector: '[data-tour="custom-rsvp-btn"]',
    badge: "Custom Constraints",
    title: "Add Any Custom Family & Feuds",
    description:
      "Create your own late-RSVP family with guest counts, wheelchair needs, warm-table preferences, and families to avoid—validated pre-flight before solving.",
    highlights: [
      "Supports chained late RSVPs without splitting prior families",
      "Catches seat or wheelchair overflows before running the solver",
    ],
    Icon: Users,
  },
  {
    id: "share",
    selector: '[data-tour="share-btn"]',
    badge: "Cloud Persistence",
    title: "Copy Shareable AWS Plan Link",
    description:
      "Every solve is saved to DynamoDB under a unique planId in the URL. Share this link so anyone can reload the exact seating chart and churn state instantly.",
    highlights: [
      "Powered by API Gateway, Step Functions, Lambda & DynamoDB",
      "Replay this walkthrough anytime via the bottom-right Quick Tour button",
    ],
    Icon: Link2,
  },
];

export default function OnboardingTour({
  steps = DEFAULT_STEPS,
  autoStart = true,
  showFloatingTrigger = true,
  onComplete,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);

  const currentStep = steps[stepIndex] || steps[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;

  // Auto-launch once on first visit (or always on localhost / ?tour=1)
  useEffect(() => {
    if (!autoStart) return;
    try {
      const isLocalhost =
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1";
      const forceTour =
        new URLSearchParams(window.location.search).get("tour") === "1";

      if (isLocalhost || forceTour || !window.localStorage.getItem(STORAGE_KEY)) {
        const timer = window.setTimeout(() => setIsOpen(true), 500);
        return () => window.clearTimeout(timer);
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [autoStart]);

  const closeTour = useCallback(
    (markSeen = true) => {
      setIsOpen(false);
      setTargetRect(null);
      if (markSeen) {
        try {
          window.localStorage.setItem(STORAGE_KEY, "1");
        } catch {
          // Ignore storage restrictions
        }
      }
      if (typeof onComplete === "function") onComplete();
    },
    [onComplete]
  );

  const startTour = useCallback(() => {
    setStepIndex(0);
    setIsOpen(true);
  }, []);

  const nextStep = useCallback(() => {
    if (isLast) {
      closeTour(true);
    } else {
      setStepIndex((i) => Math.min(i + 1, steps.length - 1));
    }
  }, [isLast, closeTour, steps.length]);

  const prevStep = useCallback(() => {
    setStepIndex((i) => Math.max(i - 1, 0));
  }, []);

  // Measure highlighted target element (falls back to centered card if not visible)
  const measureTarget = useCallback(() => {
    if (!isOpen || !currentStep?.selector) {
      setTargetRect(null);
      return;
    }
    const el = document.querySelector(currentStep.selector);
    if (!el) {
      setTargetRect(null);
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setTargetRect(null);
      return;
    }
    setTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      bottom: rect.bottom,
      right: rect.right,
    });
  }, [isOpen, currentStep]);

  useEffect(() => {
    if (!isOpen) return;
    if (currentStep?.selector) {
      const el = document.querySelector(currentStep.selector);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
      }
    }
    const raf = window.requestAnimationFrame(measureTarget);
    const settleTimer = window.setTimeout(measureTarget, 280);
    window.addEventListener("resize", measureTarget);
    window.addEventListener("scroll", measureTarget, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(settleTimer);
      window.removeEventListener("resize", measureTarget);
      window.removeEventListener("scroll", measureTarget, true);
    };
  }, [isOpen, stepIndex, currentStep, measureTarget]);

  // Keyboard navigation: Right/Enter -> Next, Left -> Back, Escape -> Close
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        closeTour(true);
      } else if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        nextStep();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        prevStep();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, closeTour, nextStep, prevStep]);

  // Compute safe viewport position for the tooltip card
  const getCardStyle = () => {
    if (!targetRect) {
      return {
        top: "50%",
        left: "50%",
        transform: "translate(-50%, -50%)",
      };
    }

    const cardWidth = Math.min(400, window.innerWidth - 32);
    const estCardHeight = 310;
    const gap = 16;

    const spaceBelow = window.innerHeight - targetRect.bottom;
    const spaceAbove = targetRect.top;
    const spaceLeft = targetRect.left;
    const spaceRight = window.innerWidth - targetRect.right;

    // For tall side panels (like the left grid or right inspector), dock beside them if possible
    if (targetRect.height > window.innerHeight * 0.55) {
      if (spaceLeft >= cardWidth + gap + 16) {
        return {
          top: `${Math.max(24, Math.min(targetRect.top + 24, window.innerHeight - estCardHeight - 24))}px`,
          left: `${targetRect.left - cardWidth - gap}px`,
          width: `${cardWidth}px`,
        };
      }
      if (spaceRight >= cardWidth + gap + 16) {
        return {
          top: `${Math.max(24, Math.min(targetRect.top + 24, window.innerHeight - estCardHeight - 24))}px`,
          left: `${targetRect.right + gap}px`,
          width: `${cardWidth}px`,
        };
      }
    }

    let top;
    if (spaceBelow >= estCardHeight + gap) {
      top = targetRect.bottom + gap;
    } else if (spaceAbove >= estCardHeight + gap) {
      top = targetRect.top - estCardHeight - gap;
    } else {
      top = Math.max(16, (window.innerHeight - estCardHeight) / 2);
    }

    let left = targetRect.left + targetRect.width / 2 - cardWidth / 2;
    left = Math.max(16, Math.min(left, window.innerWidth - cardWidth - 16));

    return { top: `${top}px`, left: `${left}px`, width: `${cardWidth}px` };
  };

  const StepIcon = currentStep?.Icon || Sparkles;

  return (
    <>
      {showFloatingTrigger && !isOpen && (
        <button
          type="button"
          onClick={startTour}
          aria-label="Open interactive tour"
          className="fixed right-5 bottom-5 z-40 inline-flex items-center gap-2 rounded-full border border-[#FF9900]/50 bg-[#232F3E] px-4 py-2.5 text-xs font-bold text-white shadow-lg transition hover:-translate-y-0.5 hover:bg-[#37475A] hover:shadow-xl focus:ring-2 focus:ring-[#FF9900] focus:outline-none"
        >
          <Compass className="h-4 w-4 text-[#FF9900]" />
          <span>Quick Tour</span>
        </button>
      )}

      {isOpen && currentStep && (
        <div
          className="fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shaadi-tour-title"
        >
          <div
            className="fixed inset-0 transition-opacity duration-200"
            style={{
              backgroundColor: targetRect ? "transparent" : "rgba(15, 23, 42, 0.68)",
              backdropFilter: targetRect ? "none" : "blur(2px)",
            }}
            onClick={() => closeTour(true)}
          />

          {targetRect && (
            <div
              className="pointer-events-none fixed rounded-lg ring-2 ring-[#FF9900] transition-all duration-300 ease-out"
              style={{
                top: `${Math.max(4, targetRect.top - 6)}px`,
                left: `${Math.max(4, targetRect.left - 6)}px`,
                width: `${targetRect.width + 12}px`,
                height: `${targetRect.height + 12}px`,
                boxShadow: "0 0 0 9999px rgba(15, 23, 42, 0.68)",
              }}
            />
          )}

          <div
            className="fixed z-50 w-[min(400px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-[#D5D9D9] bg-white text-[#0F1111] shadow-2xl transition-all duration-300"
            style={getCardStyle()}
          >
            <div className="h-1.5 w-full bg-[#EAEDED]">
              <div
                className="h-full bg-[#FF9900] transition-all duration-300"
                style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }}
              />
            </div>

            <div className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#FF9900]/40 bg-[#FFF8F3] px-3 py-1 text-[11px] font-semibold text-[#C45500]">
                  <StepIcon className="h-3.5 w-3.5 text-[#FF9900]" />
                  <span>{currentStep.badge}</span>
                </div>
                <button
                  type="button"
                  onClick={() => closeTour(true)}
                  aria-label="Close tour"
                  className="rounded-md p-1 text-[#565959] transition hover:bg-[#F3F4F6] hover:text-[#0F1111]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <h3
                id="shaadi-tour-title"
                className="mt-3 text-base font-bold tracking-tight text-[#0F1111]"
              >
                {currentStep.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#565959]">
                {currentStep.description}
              </p>

              {Array.isArray(currentStep.highlights) && currentStep.highlights.length > 0 && (
                <ul className="mt-3 space-y-1.5 rounded-lg border border-[#D5D9D9] bg-[#F7FAFA] p-3 text-xs text-[#0F1111]">
                  {currentStep.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#007185]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5" aria-label="Tour progress">
                  {steps.map((step, idx) => (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => setStepIndex(idx)}
                      aria-label={`Go to step ${idx + 1}`}
                      className={`h-2 rounded-full transition-all ${
                        idx === stepIndex
                          ? "w-5 bg-[#232F3E]"
                          : "w-2 bg-[#D5D9D9] hover:bg-[#888C8C]"
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {!isFirst ? (
                    <button
                      type="button"
                      onClick={prevStep}
                      className="inline-flex items-center gap-1 rounded-md border border-[#D5D9D9] bg-white px-3 py-1.5 text-xs font-semibold text-[#0F1111] transition hover:bg-[#F7FAFA]"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Back
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => closeTour(true)}
                      className="rounded-md px-2.5 py-1.5 text-xs font-medium text-[#565959] transition hover:text-[#0F1111]"
                    >
                      Skip
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={nextStep}
                    className="inline-flex items-center gap-1 rounded-md bg-[#FF9900] px-3.5 py-1.5 text-xs font-bold text-[#0F1111] shadow-sm transition hover:bg-[#F3A847]"
                  >
                    <span>{isLast ? "Start Exploring" : "Next"}</span>
                    {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}