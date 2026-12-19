import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Compass, X } from "lucide-react";

// StrictMode-safe visit tracking (mutated only inside timer callbacks after mount stabilization)
let hasAutoShownInitial = false;
let hasAutoShownSeatedPlan = false;

const DEFAULT_STEPS = [
  {
    id: "welcome",
    selector: null,
    label: "Overview",
    title: "Welcome to SwayamVaram",
    description:
      "Arrange guests across your configured hall tables with warm seating for elders, accessible wheelchair spots, intact families, and keep-apart rules.",
  },
  {
    id: "tab-tables",
    selector: '[data-tour="tab-tables"]',
    label: "Seating Plan",
    title: "Table Grid & Mandap View",
    description:
      "Browse tables by Warm, Moderate, and Breeze sections below the Mandap, filter by zone, or search any guest, family, or table.",
  },
  {
    id: "tab-map",
    selector: '[data-tour="tab-map"]',
    label: "Floorplan Map",
    title: "2D Venue Layout",
    description:
      "Inspect physical proximity to the stage, indoor hall, heater canopy, and outdoor breeze zones.",
  },
  {
    id: "tab-rules",
    selector: '[data-tour="tab-rules"]',
    label: "Rules & Conflicts",
    title: "Conflict & Keep-Apart Audit",
    description:
      "Verify zero keep-apart violations and click any table badge to jump directly to those seated guests.",
  },
  {
    id: "table-grid",
    selector: '[data-tour="table-grid"]',
    requiresTab: "tables",
    label: "Table Directory",
    title: "Click Any Table Card",
    description:
      "Select any table card to preview seat allocation, open spots, wheelchair slots, and late-RSVP updates.",
  },
  {
    id: "table-inspector",
    selector: '[data-tour="table-inspector"]',
    requiresTab: "tables",
    label: "Guest Roster",
    title: "Inspect Table Members",
    description:
      "Review each seated guest, dietary notes, mobility flags, and clickable keep-apart references on the right.",
  },
  {
    id: "custom-rsvp",
    selector: '[data-tour="custom-rsvp-btn"]',
    label: "Custom RSVPs",
    title: "Add, Edit, or Remove Families",
    description:
      "Seat last-minute families with individual member details and avoid-family rules without scrambling the rest of the hall.",
  },
  {
    id: "late-rsvp",
    selector: '[data-tour="late-rsvp-btn"]',
    label: "Minimal Churn",
    title: "Simulate Surprise Arrival",
    description:
      "Test seating a 6-member family mid-event while keeping almost every existing guest in their original seat.",
  },
  {
    id: "share",
    selector: '[data-tour="share-btn"]',
    label: "Share Plan",
    title: "Copy Shareable Plan Link",
    description:
      "Share a persistent URL so collaborators or family coordinators can open the exact saved seating chart.",
  },
];

export default function OnboardingTour({
  steps = DEFAULT_STEPS,
  autoStart = true,
  seatedCount = 0,
  showFloatingTrigger = true,
  onEnsureTab,
  onComplete,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState(null);
  const [glideEnabled, setGlideEnabled] = useState(false);
  const [cardPos, setCardPos] = useState(null);

  const cardRef = useRef(null);
  const rafRef = useRef(null);
  const scrollSettleTimerRef = useRef(null);

  // Filter out optional steps whose target buttons are not currently rendered
  const activeSteps = useMemo(() => {
    if (!isOpen) return steps;
    return steps.filter((step) => {
      if (!step.selector || step.requiresTab) return true;
      return Boolean(document.querySelector(step.selector));
    });
  }, [isOpen, steps]);

  const safeIndex = Math.min(stepIndex, Math.max(0, activeSteps.length - 1));
  const currentStep = activeSteps[safeIndex] || activeSteps[0];
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === activeSteps.length - 1;

  // Always auto-pop on first entry into the plan (and on first newly allocated seated plan)
  // Flag mutation happens inside setTimeout so React StrictMode double-mounts never swallow it.
  useEffect(() => {
    if (!autoStart) return;
    let forceTour = false;
    try {
      forceTour = new URLSearchParams(window.location.search).get("tour") === "1";
    } catch {
      forceTour = false;
    }

    const shouldPopInitial = !hasAutoShownInitial;
    const shouldPopNewlyAllocated = seatedCount > 0 && !hasAutoShownSeatedPlan;

    if (forceTour || shouldPopInitial || shouldPopNewlyAllocated) {
      const timer = window.setTimeout(() => {
        hasAutoShownInitial = true;
        if (seatedCount > 0) hasAutoShownSeatedPlan = true;
        setStepIndex(0);
        setCardPos(null);
        setGlideEnabled(false);
        setIsOpen(true);
      }, 260);
      return () => window.clearTimeout(timer);
    }
  }, [autoStart, seatedCount]);

  const closeTour = useCallback(() => {
    setIsOpen(false);
    setTargetRect(null);
    setCardPos(null);
    setGlideEnabled(false);
    if (typeof onComplete === "function") onComplete();
  }, [onComplete]);

  const startTour = useCallback(() => {
    setStepIndex(0);
    setCardPos(null);
    setGlideEnabled(false);
    setIsOpen(true);
  }, []);

  const nextStep = useCallback(() => {
    if (isLast) {
      closeTour();
    } else {
      setStepIndex((i) => Math.min(i + 1, activeSteps.length - 1));
    }
  }, [isLast, closeTour, activeSteps.length]);

  const prevStep = useCallback(() => {
    setStepIndex((i) => Math.max(i - 1, 0));
  }, []);

  // Ensure required tab is visible before targeting its panels
  useEffect(() => {
    if (!isOpen || !currentStep?.requiresTab || typeof onEnsureTab !== "function") return;
    onEnsureTab(currentStep.requiresTab);
  }, [isOpen, currentStep, onEnsureTab]);

  // Measure target bounds clamped to the viewport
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

    const visibleTop = Math.max(8, rect.top);
    const visibleBottom = Math.min(window.innerHeight - 8, rect.bottom);
    const visibleHeight = Math.max(0, visibleBottom - visibleTop);

    setTargetRect({
      top: visibleTop,
      left: rect.left,
      width: rect.width,
      height: visibleHeight > 24 ? visibleHeight : rect.height,
      bottom: visibleTop + (visibleHeight > 24 ? visibleHeight : rect.height),
      right: rect.right,
    });
  }, [isOpen, currentStep]);

  // Smooth step transition + scroll alignment without transition fighting
  useEffect(() => {
    if (!isOpen) return;

    const alignAndMeasure = () => {
      if (currentStep?.selector) {
        const el = document.querySelector(currentStep.selector);
        if (el) {
          const rect = el.getBoundingClientRect();
          const isTall = rect.height > window.innerHeight * 0.6;
          const outOfView =
            rect.top < 76 ||
            (isTall ? rect.top > window.innerHeight * 0.52 : rect.bottom > window.innerHeight - 24);

          if (outOfView) {
            setGlideEnabled(false);
            const targetScrollTop = isTall
              ? Math.max(0, window.scrollY + rect.top - 96)
              : Math.max(0, window.scrollY + rect.top - Math.max(96, (window.innerHeight - rect.height) / 2));
            window.scrollTo({ top: targetScrollTop, behavior: "smooth" });
            if (scrollSettleTimerRef.current) window.clearTimeout(scrollSettleTimerRef.current);
            scrollSettleTimerRef.current = window.setTimeout(() => setGlideEnabled(true), 340);
          } else {
            setGlideEnabled(true);
          }
        }
      } else {
        setGlideEnabled(true);
      }
      measureTarget();
    };

    const initTimer = window.setTimeout(alignAndMeasure, 35);

    const onScrollOrResize = () => {
      setGlideEnabled(false);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      rafRef.current = window.requestAnimationFrame(measureTarget);
      if (scrollSettleTimerRef.current) window.clearTimeout(scrollSettleTimerRef.current);
      scrollSettleTimerRef.current = window.setTimeout(() => setGlideEnabled(true), 160);
    };

    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, { passive: true, capture: true });

    return () => {
      window.clearTimeout(initTimer);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
      if (scrollSettleTimerRef.current) window.clearTimeout(scrollSettleTimerRef.current);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [isOpen, safeIndex, currentStep, measureTarget]);

  // Compute exact card coordinates synchronously before paint so height never jumps
  useLayoutEffect(() => {
    if (!isOpen) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardWidth = Math.min(340, vw - 32);
    const estH = cardRef.current?.offsetHeight || 205;
    const gap = 14;

    if (!targetRect) {
      setCardPos({
        top: Math.max(16, Math.round((vh - estH) / 2)),
        left: Math.max(16, Math.round((vw - cardWidth) / 2)),
        width: cardWidth,
      });
      return;
    }

    const spaceBelow = vh - targetRect.bottom;
    const spaceAbove = targetRect.top;
    const spaceLeft = targetRect.left;
    const spaceRight = vw - targetRect.right;

    if (targetRect.height > vh * 0.48) {
      if (spaceRight >= cardWidth + gap + 16) {
        setCardPos({
          top: Math.max(20, Math.min(Math.round(targetRect.top + 16), vh - estH - 16)),
          left: Math.round(targetRect.right + gap),
          width: cardWidth,
        });
        return;
      }
      if (spaceLeft >= cardWidth + gap + 16) {
        setCardPos({
          top: Math.max(20, Math.min(Math.round(targetRect.top + 16), vh - estH - 16)),
          left: Math.round(targetRect.left - cardWidth - gap),
          width: cardWidth,
        });
        return;
      }
    }

    let top;
    if (spaceBelow >= estH + gap + 12) {
      top = targetRect.bottom + gap;
    } else if (spaceAbove >= estH + gap + 12) {
      top = targetRect.top - estH - gap;
    } else {
      top = Math.max(16, Math.min(Math.round((vh - estH) / 2), vh - estH - 16));
    }

    let left = targetRect.left + targetRect.width / 2 - cardWidth / 2;
    left = Math.max(16, Math.min(left, vw - cardWidth - 16));

    setCardPos({
      top: Math.round(top),
      left: Math.round(left),
      width: cardWidth,
    });
  }, [isOpen, targetRect, safeIndex]);

  // Enable smooth CSS transitions only after initial card & spotlight coordinates have been placed cleanly
  useEffect(() => {
    if (!isOpen) return;
    const raf = window.requestAnimationFrame(() => setGlideEnabled(true));
    return () => window.cancelAnimationFrame(raf);
  }, [isOpen]);

  // Keyboard navigation
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        closeTour();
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

  const vw = typeof window !== "undefined" ? window.innerWidth : 1200;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;

  const glideStyle = glideEnabled
    ? {
        transitionProperty: "top, left, width, height, border-color",
        transitionDuration: "300ms",
        transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
      }
    : { transition: "none" };

  // Single continuous spotlight box smoothly expands from viewport center on Step 0 -> Step 1 with zero flash
  const spotlightBoxStyle = targetRect
    ? {
        top: `${Math.max(4, targetRect.top - 5)}px`,
        left: `${Math.max(4, targetRect.left - 5)}px`,
        width: `${targetRect.width + 10}px`,
        height: `${targetRect.height + 10}px`,
        borderColor: "#C8A355",
        borderWidth: "2px",
        boxShadow: "0 0 0 9999px rgba(14, 26, 48, 0.56)",
        ...glideStyle,
      }
    : {
        top: `${Math.round(vh / 2)}px`,
        left: `${Math.round(vw / 2)}px`,
        width: "0px",
        height: "0px",
        borderColor: "transparent",
        borderWidth: "0px",
        boxShadow: "0 0 0 9999px rgba(14, 26, 48, 0.56)",
        ...glideStyle,
      };

  return (
    <>
      {showFloatingTrigger && !isOpen && (
        <button
          type="button"
          onClick={startTour}
          aria-label="Open quick walkthrough"
          className="fixed right-5 bottom-5 z-40 inline-flex items-center gap-2 rounded-sm border border-[#C8A355]/55 bg-[#0E1A30] px-3.5 py-2 text-xs font-medium tracking-wide text-[#FAF3E8] shadow-md transition hover:border-[#C8A355] hover:bg-[#162744] focus:ring-2 focus:ring-[#C8A355] focus:outline-none"
        >
          <Compass className="h-3.5 w-3.5 text-[#C8A355]" />
          <span>Quick Tour</span>
        </button>
      )}

      {isOpen && currentStep && (
        <div
          className="tour-backdrop-in fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shaadi-tour-title"
          onMouseDown={(e) => {
            if (cardRef.current && !cardRef.current.contains(e.target)) {
              closeTour();
            }
          }}
        >
          {/* Single persistent spotlight ring + smooth dimmed scrim */}
          <div
            className="pointer-events-none fixed rounded-md"
            style={spotlightBoxStyle}
            aria-hidden="true"
          />

          {/* White Walkthrough Card with Crisp Navy Border */}
          <div
            ref={cardRef}
            className="tour-card-enter fixed z-50 overflow-hidden rounded-md border-2 border-[#0E1A30] bg-white text-[#1B2230] shadow-[0_20px_46px_-12px_rgba(14,26,48,0.38)]"
            style={{
              top: `${cardPos ? cardPos.top : Math.max(16, Math.round((vh - 205) / 2))}px`,
              left: `${cardPos ? cardPos.left : Math.max(16, Math.round((vw - Math.min(340, vw - 32)) / 2))}px`,
              width: `${cardPos ? cardPos.width : Math.min(340, vw - 32)}px`,
              visibility: cardPos ? "visible" : "hidden",
              transition: glideEnabled
                ? "top 300ms cubic-bezier(0.22, 1, 0.36, 1), left 300ms cubic-bezier(0.22, 1, 0.36, 1)"
                : "none",
            }}
          >
            <div className="px-4 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wide text-[#0E1A30]">
                  {String(safeIndex + 1).padStart(2, "0")} / {String(activeSteps.length).padStart(2, "0")} ·{" "}
                  <span className="text-[#6B5344]">{currentStep.label}</span>
                </span>
                <button
                  type="button"
                  onClick={closeTour}
                  aria-label="Close walkthrough"
                  className="rounded-sm p-1 text-[#6B5344] transition hover:bg-slate-100 hover:text-[#0E1A30]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div key={currentStep.id} className="tour-step-in">
                <h3
                  id="shaadi-tour-title"
                  className="mt-1.5 font-serif text-base font-bold leading-snug text-[#0E1A30]"
                >
                  {currentStep.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
                  {currentStep.description}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
                <div className="flex items-center gap-1" aria-label="Walkthrough progress">
                  {activeSteps.map((step, idx) => (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => setStepIndex(idx)}
                      aria-label={`Step ${idx + 1}: ${step.label}`}
                      className={`h-1.5 rounded-full transition-all duration-200 ${
                        idx === safeIndex
                          ? "w-4 bg-[#0E1A30]"
                          : "w-1.5 bg-slate-300 hover:bg-slate-400"
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  {!isFirst ? (
                    <button
                      type="button"
                      onClick={prevStep}
                      className="inline-flex items-center gap-0.5 rounded-sm border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-[#0E1A30] transition hover:bg-slate-50"
                    >
                      <ChevronLeft className="h-3 w-3" />
                      Back
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={closeTour}
                      className="rounded-sm px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:text-[#0E1A30]"
                    >
                      Skip
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={nextStep}
                    className="inline-flex items-center gap-0.5 rounded-sm bg-[#0E1A30] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#192B4D]"
                  >
                    <span>{isLast ? "Done" : "Next"}</span>
                    {!isLast && <ChevronRight className="h-3 w-3 text-[#C8A355]" />}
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
