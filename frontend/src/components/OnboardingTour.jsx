import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Link2,
  Map,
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
    badge: "30-Second Judge Walkthrough",
    title: "Welcome to Shaadi Seating Planner",
    description:
      "An AWS serverless constraint solver built for chaotic Indian wedding seating—placing 400+ guests across 45 tables while respecting family clusters, elders, wheelchairs, thermal zones, and family feuds.",
    highlights: [
      "Zero split families & zero keep-apart conflicts",
      "Minimal-churn re-solving when surprise RSVPs arrive",
      "Shareable seating plans persisted in DynamoDB",
    ],
    Icon: Sparkles,
  },
  {
    id: "summary",
    selector: '[data-tour="summary-bar"]',
    badge: "Step 1 · Live Audit & Search",
    title: "Real-Time Metrics & Instant Lookup",
    description:
      "Track total seated guests, warm-table preferences satisfied, and hard rule conflicts at a glance—or search any guest, family name, table ID (like T01), or 'wheelchair' to highlight matches.",
    highlights: [
      "Verifies 0 hard violations on every cloud solve",
      "Tracks exact guests moved after any late RSVP",
    ],
    Icon: ShieldCheck,
  },
  {
    id: "floorplan",
    selector: '[data-tour="floorplan"]',
    badge: "Step 2 · Venue Intelligence",
    title: "Tables, Thermal Zones & Inspector",
    description:
      "Filter by Warm, Moderate, Breeze, or Wheelchair-accessible tables, or switch to Floorplan Map to inspect spatial zones. Click any table to view its seated families and active rules.",
    highlights: [
      "Elders & warm-preference guests stay out of AC breeze zones",
      "Wheelchair guests strictly stay within accessible table limits",
    ],
    Icon: Map,
  },
  {
    id: "late-rsvp",
    selector: '[data-tour="late-rsvp-btn"]',
    badge: "Step 3 · Minimal-Churn Engine",
    title: "Simulate a Last-Minute RSVP (+6 Chawla)",
    description:
      "Click here to seat a surprise 6-member family (including elders & wheelchair needs) via AWS Step Functions without scrambling the hall—nearly all 400 original guests stay in their exact seats.",
    highlights: [
      "Displays an expandable churn diff showing who moved and where",
      "Automatically jumps to the table hosting the new family",
    ],
    Icon: UserPlus,
  },
  {
    id: "custom-rsvp",
    selector: '[data-tour="custom-rsvp-btn"]',
    badge: "Step 4 · Custom Families & Constraints",
    title: "Add Any Custom Family & Feuds",
    description:
      "Create your own late-RSVP family with specific guest counts, wheelchair needs, warm-table preferences, and families to keep apart—all validated pre-flight before solving.",
    highlights: [
      "Supports chained late RSVPs without splitting prior families",
      "Pre-flight guards catch seat or wheelchair overflows early",
    ],
    Icon: Users,
  },
  {
    id: "rules-and-share",
    selector: '[data-tour="share-btn"]',
    badge: "Step 5 · Share & Audit",
    title: "Shareable AWS Links & Conflict Audit",
    description:
      "Every solve saves to DynamoDB with a unique planId in the URL. Copy the shareable link to reload the exact plan anywhere, or open the Rules & Conflicts tab to inspect every keep-apart pair.",
    highlights: [
      "Backed by API Gateway, Step Functions, Lambda & DynamoDB",
      "Replay this walkthrough anytime using the Quick Tour button",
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

  // Auto-launch once on first visit
  useEffect(() => {
    if (!autoStart) return;
    try {
      if (!window.localStorage.getItem(STORAGE_KEY)) {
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

  // Measure highlighted target element (gracefully falls back to centered card if absent)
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
      {/* Floating replay button matching the AWS header theme */}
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
          {/* Click-outside backdrop */}
          <div
            className="fixed inset-0 transition-opacity duration-200"
            style={{
              backgroundColor: targetRect ? "transparent" : "rgba(15, 23, 42, 0.68)",
              backdropFilter: targetRect ? "none" : "blur(2px)",
            }}
            onClick={() => closeTour(true)}
          />

          {/* Spotlight cutout ring when target element exists */}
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

          {/* Tour Card */}
          <div
            className="fixed z-50 w-[min(400px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-[#D5D9D9] bg-white text-[#0F1111] shadow-2xl transition-all duration-300"
            style={getCardStyle()}
          >
            {/* Top progress bar */}
            <div className="h-1.5 w-full bg-[#EAEDED]">
              <div
                className="h-full bg-[#FF9900] transition-all duration-300"
                style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }}
              />
            </div>

            <div className="p-5">
              {/* Header row */}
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

              {/* Title & Description */}
              <h3
                id="shaadi-tour-title"
                className="mt-3 text-base font-bold tracking-tight text-[#0F1111]"
              >
                {currentStep.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#565959]">
                {currentStep.description}
              </p>

              {/* Key Highlights */}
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

              {/* Footer Navigation */}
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