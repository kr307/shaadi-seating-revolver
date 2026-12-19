import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Cpu,
  FileSpreadsheet,
  Map,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from "lucide-react";

const STORAGE_KEY = "shaadi_seating_tour_seen_v1";

const DEFAULT_STEPS = [
  {
    id: "welcome",
    selector: null,
    badge: "30-Second Judge Walkthrough",
    title: "Welcome to Shaadi Seating Revolver",
    description:
      "An AWS serverless constraint solver built for chaotic Indian wedding seating—balancing 400+ guests, family clusters, elders, wheelchairs, warm tables, and family feuds with zero hard violations.",
    highlights: [
      "Zero split families & zero keep-apart conflicts",
      "Minimal-churn re-solving when surprise RSVPs arrive",
      "Persistent shareable plans stored in DynamoDB",
    ],
    Icon: Sparkles,
  },
  {
    id: "floorplan",
    selector: '[data-tour="floorplan"]',
    badge: "Step 1 · Venue Intelligence",
    title: "Thermal Zones & Accessibility Map",
    description:
      "Every table encodes real venue physics: warm vs. AC-draught zones, wheelchair capacity limits, and distance to the stage. Click any table to inspect seated families and active rules.",
    highlights: [
      "Elders & warm-preference guests avoid AC draught zones",
      "Wheelchair guests only go to accessible tables within limits",
    ],
    Icon: Map,
  },
  {
    id: "generate",
    selector: '[data-tour="generate-btn"]',
    badge: "Step 2 · Serverless Orchestration",
    title: "One-Click Cloud Constraint Solve",
    description:
      "Triggers API Gateway → ShaadiTriggerLambda → AWS Step Functions → ShaadiSolverLambda, then persists the verified floorplan to DynamoDB with instant audit metrics.",
    highlights: [
      "Pre-flight capacity & wheelchair guards before solving",
      "Supports full 400-guest demos or starting from an Empty Hall",
    ],
    Icon: Cpu,
  },
  {
    id: "late-rsvp",
    selector: '[data-tour="late-rsvp-btn"]',
    badge: "Step 3 · Minimal-Churn Engine",
    title: "Handle Last-Minute RSVPs Without Chaos",
    description:
      "Add a surprise family with named members, wheelchair/elder flags, preferred table, and keep-apart rules. The solver anchors existing guests so barely anyone has to move seats.",
    highlights: [
      "Shows exact churn diff (who moved and why)",
      "Supports chained late RSVPs without splitting earlier families",
    ],
    Icon: UserPlus,
  },
  {
    id: "scan",
    selector: '[data-tour="scan-btn"]',
    badge: "Step 4 · Multi-Format Ingestion",
    title: "Import CSV, Excel (.xlsx) & Printed Photos",
    description:
      "Upload any wedding spreadsheet—or snap a photo of a printed guest list via browser OCR. ShaadiScanLambda auto-maps columns, builds family groups, and extracts keep-apart rules.",
    highlights: [
      "Includes a 1-click sample 18-guest wedding CSV",
      "Preview summary & warnings before solving",
    ],
    Icon: FileSpreadsheet,
  },
  {
    id: "rules",
    selector: '[data-tour="rules-tab"]',
    badge: "Step 5 · Audit & Share",
    title: "Transparent Constraints & Shareable Links",
    description:
      "Inspect every keep-together group, keep-apart conflict, and table assignment. Every generated plan gets a persistent planId you can reload or share directly with co-planners.",
    highlights: [
      "0 hard violations verified on every solve",
      "Ready to explore—replay this tour anytime from the bottom-right button",
    ],
    Icon: ShieldCheck,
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
        const timer = window.setTimeout(() => setIsOpen(true), 450);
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
      {/* Compact floating replay button for judges */}
      {showFloatingTrigger && !isOpen && (
        <button
          type="button"
          onClick={startTour}
          aria-label="Open interactive tour"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2.5 text-sm font-semibold text-amber-300 shadow-lg ring-1 ring-amber-400/40 transition hover:-translate-y-0.5 hover:bg-slate-800 hover:shadow-xl focus:outline-none focus:ring-2 focus:ring-amber-400"
        >
          <Compass className="h-4 w-4" />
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
              className="pointer-events-none fixed rounded-xl ring-2 ring-amber-400 transition-all duration-300 ease-out"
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
            className="fixed z-50 w-[min(400px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-amber-200/80 bg-white text-slate-900 shadow-2xl transition-all duration-300"
            style={getCardStyle()}
          >
            {/* Top progress bar */}
            <div className="h-1.5 w-full bg-amber-100">
              <div
                className="h-full bg-gradient-to-r from-rose-600 via-amber-500 to-amber-400 transition-all duration-300"
                style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }}
              />
            </div>

            <div className="p-5">
              {/* Header row */}
              <div className="flex items-start justify-between gap-3">
                <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
                  <StepIcon className="h-3.5 w-3.5 text-rose-600" />
                  <span>{currentStep.badge}</span>
                </div>
                <button
                  type="button"
                  onClick={() => closeTour(true)}
                  aria-label="Close tour"
                  className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Title & Description */}
              <h3
                id="shaadi-tour-title"
                className="mt-3 text-lg font-bold tracking-tight text-slate-900"
              >
                {currentStep.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                {currentStep.description}
              </p>

              {/* Key Highlights */}
              {Array.isArray(currentStep.highlights) && currentStep.highlights.length > 0 && (
                <ul className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-700 ring-1 ring-slate-200/70">
                  {currentStep.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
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
                          ? "w-5 bg-rose-600"
                          : "w-2 bg-slate-300 hover:bg-slate-400"
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {!isFirst ? (
                    <button
                      type="button"
                      onClick={prevStep}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Back
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => closeTour(true)}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 transition hover:text-slate-800"
                    >
                      Skip
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={nextStep}
                    className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-rose-600 to-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-105"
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