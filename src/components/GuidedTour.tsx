import { useEffect, useLayoutEffect, useState } from 'react';
import {
  Accessibility,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Navigation,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';

export const TOUR_STORAGE_KEY = 'wayora_tour_completed_v1';

export type TourMode = 'closed' | 'welcome' | 'tour' | 'judge-demo';
export type JudgeDemoPhase = 'overview' | 'selecting' | 'routing' | 'navigating' | 'arrived';

interface TourStepDef {
  id: string;
  selector: string;
  title: string;
  text: string;
  preferredSide: 'left' | 'right' | 'top' | 'bottom';
  ctaLabel?: string;
}

export const TOUR_STEPS: TourStepDef[] = [
  {
    id: 'overview',
    selector: '[data-tour="campus-map"]',
    title: 'WAYORA overview',
    text: 'WAYORA is a campus navigation system for visitors. It plans indoor routes on a three-floor precinct and only offers paths the campus graph marks as open, verified, and step-free.',
    preferredSide: 'left',
  },
  {
    id: 'digital-twin',
    selector: '[data-tour="campus-map"]',
    title: 'Miniature digital twin',
    text: 'This is a cutaway model of the campus, not a flat diagram. It includes both entrances, reception, the atrium, cafeteria, auditorium, innovation lab, accessible restrooms, both lifts, corridors, and the central bridge. Select a room to read its name.',
    preferredSide: 'left',
  },
  {
    id: 'navigation',
    selector: '[data-tour="destination-card"]',
    title: 'Indoor navigation',
    text: 'Choose where you are and where you are going. WAYORA searches the corridor, ramp, and lift graph, then shows distance, estimated time, floor changes, and plain-language directions.',
    preferredSide: 'right',
    ctaLabel: 'Try cafeteria route',
  },
  {
    id: 'wheelchair',
    selector: '[data-tour="route-info"]',
    title: 'Step-free wheelchair routing',
    text: 'Wheelchair mode is the route calculator. Stairs, closed lifts, and unverified corridors are removed before the search runs. If no safe path remains, WAYORA says so instead of sending someone toward stairs.',
    preferredSide: 'right',
  },
  {
    id: 'lifts',
    selector: '[data-tour="floor-selector"]',
    title: 'Accessible lifts and floors',
    text: 'The West and East lifts connect Ground, First, and Second floors. Switch floors here. The scenarios under the model can close a lift so the route moves to the other shaft.',
    preferredSide: 'bottom',
  },
  {
    id: 'voice',
    selector: '[data-tour="voice-assistant"]',
    title: 'Voice assistant',
    text: 'Try “Take me to the cafeteria” or “wheelchair route to the auditorium”. Browsers that allow the microphone can listen. Typing the same request always works when speech recognition is unavailable.',
    preferredSide: 'top',
  },
  {
    id: 'live',
    selector: '[data-tour="mode-live-nav"]',
    title: 'Follow the highlighted path',
    text: 'Live Navigation moves a marker along the calculated route and reads the next instruction. Movement in this demo is simulated and labeled DEMO. It is not phone GPS.',
    preferredSide: 'bottom',
  },
  {
    id: 'impact',
    selector: '[data-tour="campus-impact"]',
    title: 'Where this helps',
    text: 'The same verified graph helps wheelchair users, people with strollers, and staff who need to close a lift. Lift status in this build is demonstration data, not a live building sensor.',
    preferredSide: 'top',
  },
  {
    id: 'finish',
    selector: '[data-tour="nav-controls"]',
    title: 'Explore on your own',
    text: 'Open Help any time to replay this tour or run the automatic judge demo from Main Entrance to the Innovation Lab. Previous, Next, and Skip stay available on every step.',
    preferredSide: 'right',
  },
];

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

interface GuidedTourProps {
  mode: TourMode;
  stepIndex: number;
  onStepChange: (nextIndex: number) => void;
  onStartTour: () => void;
  onStartJudgeDemo: () => void;
  onSkipOrFinish: () => void;
  onTryExampleRoute: () => void;
  judgePhase: JudgeDemoPhase;
  routeSummary?: {
    originName: string;
    destinationName: string;
    distance: number;
    minutes: number;
    liftChain: string;
  };
  onExitJudgeDemo: () => void;
  onReplayJudgeDemo: () => void;
}

const PAD = 6;
const CARD_W = 344;
const CARD_H_EST = 235;
const GAP = 26;

function computePlacement(
  rect: RectBox,
  preferred: TourStepDef['preferredSide'],
  vw: number,
  vh: number,
): { side: 'left' | 'right' | 'top' | 'bottom'; top: number; left: number; cardW: number } {
  const cardW = Math.min(CARD_W, vw - 24);
  const spaceRight = vw - rect.right;
  const spaceLeft = rect.left;
  const spaceBottom = vh - rect.bottom;
  const spaceTop = rect.top;

  const fits = (side: 'left' | 'right' | 'top' | 'bottom') => {
    if (side === 'right') return spaceRight >= cardW + GAP + 12;
    if (side === 'left') return spaceLeft >= cardW + GAP + 12;
    if (side === 'bottom') return spaceBottom >= CARD_H_EST + GAP + 12;
    return spaceTop >= CARD_H_EST + GAP + 12;
  };

  const candidates: Array<'left' | 'right' | 'top' | 'bottom'> = [
    preferred,
    'bottom',
    'top',
    'right',
    'left',
  ];
  const side = candidates.find(fits) ?? (vw < 720 ? 'bottom' : 'right');

  let top = 16;
  let left = 12;

  if (side === 'right') {
    left = Math.min(vw - cardW - 12, rect.right + GAP);
    top = Math.max(16, Math.min(vh - CARD_H_EST - 16, rect.top + rect.height / 2 - CARD_H_EST / 2));
  } else if (side === 'left') {
    left = Math.max(12, rect.left - cardW - GAP);
    top = Math.max(16, Math.min(vh - CARD_H_EST - 16, rect.top + rect.height / 2 - CARD_H_EST / 2));
  } else if (side === 'bottom') {
    left = Math.max(12, Math.min(vw - cardW - 12, rect.left + rect.width / 2 - cardW / 2));
    top = Math.min(vh - CARD_H_EST - 12, rect.bottom + GAP);
  } else {
    left = Math.max(12, Math.min(vw - cardW - 12, rect.left + rect.width / 2 - cardW / 2));
    top = Math.max(12, rect.top - CARD_H_EST - GAP);
  }

  return { side, top, left, cardW };
}

/** Animated pointer arrow pointing directly FROM tooltip edge TO highlighted component */
function PointerArrow({ side, rect }: { side: 'left' | 'right' | 'top' | 'bottom'; rect: RectBox }) {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  if (side === 'right') {
    return (
      <div
        aria-hidden="true"
        className="animate-tour-bob pointer-events-none fixed z-[102]"
        style={{
          left: rect.right + 4,
          top: cy - 12,
          ['--bob-x' as string]: '6px',
          ['--bob-y' as string]: '0px',
        }}
      >
        <svg width="26" height="24" viewBox="0 0 26 24" fill="none">
          <path d="M25 12H4M4 12L12 4M4 12L12 20" stroke="#22D3EE" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }
  if (side === 'left') {
    return (
      <div
        aria-hidden="true"
        className="animate-tour-bob pointer-events-none fixed z-[102]"
        style={{
          left: rect.left - 30,
          top: cy - 12,
          ['--bob-x' as string]: '-6px',
          ['--bob-y' as string]: '0px',
        }}
      >
        <svg width="26" height="24" viewBox="0 0 26 24" fill="none">
          <path d="M1 12H22M22 12L14 4M22 12L14 20" stroke="#22D3EE" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }
  if (side === 'bottom') {
    return (
      <div
        aria-hidden="true"
        className="animate-tour-bob pointer-events-none fixed z-[102]"
        style={{
          left: cx - 12,
          top: rect.bottom + 4,
          ['--bob-x' as string]: '0px',
          ['--bob-y' as string]: '6px',
        }}
      >
        <svg width="24" height="26" viewBox="0 0 24 26" fill="none">
          <path d="M12 25V4M12 4L4 12M12 4L20 12" stroke="#22D3EE" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }
  return (
    <div
      aria-hidden="true"
      className="animate-tour-bob pointer-events-none fixed z-[102]"
      style={{
        left: cx - 12,
        top: rect.top - 30,
        ['--bob-x' as string]: '0px',
        ['--bob-y' as string]: '-6px',
      }}
    >
      <svg width="24" height="26" viewBox="0 0 24 26" fill="none">
        <path d="M12 1V22M12 22L4 14M12 22L20 14" stroke="#22D3EE" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function GuidedTour({
  mode,
  stepIndex,
  onStepChange,
  onStartTour,
  onStartJudgeDemo,
  onSkipOrFinish,
  onTryExampleRoute,
  judgePhase,
  routeSummary,
  onExitJudgeDemo,
  onReplayJudgeDemo,
}: GuidedTourProps) {
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [viewport, setViewport] = useState({ w: 1280, h: 720 });
  const activeStep = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];

  // Track exact bounding box of the real DOM element for the active tour step
  useLayoutEffect(() => {
    if (mode !== 'tour') return;
    const measure = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      const el = document.querySelector(activeStep.selector) as HTMLElement | null;
      if (!el) {
        setTargetRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      setTargetRect({
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
        right: r.right,
        bottom: r.bottom,
      });
    };

    const el = document.querySelector(activeStep.selector) as HTMLElement | null;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
    measure();
    const timer = window.setTimeout(measure, 320);

    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [mode, stepIndex, activeStep.selector]);

  // Keyboard shortcuts during guided tour
  useEffect(() => {
    if (mode !== 'tour' && mode !== 'welcome') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onSkipOrFinish();
      } else if (mode === 'tour' && e.key === 'ArrowRight') {
        if (stepIndex < TOUR_STEPS.length - 1) onStepChange(stepIndex + 1);
      } else if (mode === 'tour' && e.key === 'ArrowLeft') {
        if (stepIndex > 0) onStepChange(stepIndex - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode, stepIndex, onStepChange, onSkipOrFinish]);

  if (mode === 'closed') return null;

  // ==================== 1. AUTOMATIC WELCOME INTRODUCTION ====================
  if (mode === 'welcome') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-wayora-title"
        className="fixed inset-0 z-[100] flex items-center justify-center bg-[#040814]/70 p-4 backdrop-blur-md"
      >
        <div className="animate-toast-in relative w-full max-w-xl overflow-hidden rounded-3xl border border-cyan-400/40 bg-[#0A1226]/92 shadow-[0_28px_90px_rgba(0,0,0,0.85)] backdrop-blur-2xl">
          {/* Subtle top ambient accent bar */}
          <div className="h-1 w-full bg-gradient-to-r from-cyan-400 via-blue-500 to-violet-500" />

          <button
            type="button"
            onClick={onSkipOrFinish}
            aria-label="Close welcome dialog"
            className="absolute top-4 right-4 rounded-xl p-2 text-[#8FA3C9] transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="p-7 sm:p-9">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/40 bg-cyan-500/12 px-3 py-1 font-mono text-[10.5px] font-bold tracking-widest text-cyan-200 uppercase">
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              Spatial Vision · First-Time Guide
            </div>

            <div className="mt-4 flex items-center gap-3.5">
              <span className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border border-cyan-300/45 bg-gradient-to-br from-cyan-500/30 via-blue-600/35 to-violet-600/30 shadow-[0_0_28px_rgba(34,211,238,0.3)]">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M12 2.5C8.1 2.5 5 5.6 5 9.5C5 14.8 12 21.5 12 21.5C12 21.5 19 14.8 19 9.5C19 5.6 15.9 2.5 12 2.5Z"
                    stroke="#67E8F9"
                    strokeWidth="2"
                    fill="rgba(34,211,238,0.25)"
                  />
                  <circle cx="12" cy="9.5" r="2.8" fill="#FFFFFF" />
                </svg>
              </span>
              <div>
                <h1
                  id="welcome-wayora-title"
                  className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl"
                >
                  Welcome to WAYORA
                </h1>
                <p className="text-sm font-semibold italic text-cyan-200">
                  Smart, accessible campus navigation.
                </p>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#C7D4EC]">
              “Explore the campus, select your destination, and follow verified step-free routes with real-time navigation assistance.”
            </p>

            {/* Quick 3-pillar visual preview */}
            <div className="mt-5 grid grid-cols-3 gap-2.5 text-left">
              <div className="rounded-xl border border-[#22345E] bg-[#060B18]/80 p-3">
                <ShieldCheck className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                <p className="mt-1.5 text-[11px] font-bold text-white">Verified Step-Free</p>
                <p className="text-[10px] text-[#8FA3C9]">Zero stairs or closed lifts</p>
              </div>
              <div className="rounded-xl border border-[#22345E] bg-[#060B18]/80 p-3">
                <Compass className="h-4 w-4 text-blue-300" aria-hidden="true" />
                <p className="mt-1.5 text-[11px] font-bold text-white">3-Floor Twin</p>
                <p className="text-[10px] text-[#8FA3C9]">Interactive cutaway map</p>
              </div>
              <div className="rounded-xl border border-[#22345E] bg-[#060B18]/80 p-3">
                <Navigation className="h-4 w-4 text-violet-300" aria-hidden="true" />
                <p className="mt-1.5 text-[11px] font-bold text-white">Live & Voice</p>
                <p className="text-[10px] text-[#8FA3C9]">Hands-free guidance</p>
              </div>
            </div>

            {/* Action buttons */}
            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={onStartTour}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3 text-sm font-extrabold text-white shadow-[0_0_24px_rgba(34,211,238,0.35)] transition hover:from-cyan-400 hover:to-blue-500"
              >
                <Compass className="h-4 w-4" aria-hidden="true" />
                Start Interactive Tour
              </button>
              <button
                type="button"
                onClick={onStartJudgeDemo}
                className="flex flex-1 items-center justify-center gap-2 rounded-2xl border border-violet-400/55 bg-violet-500/20 px-5 py-3 text-sm font-extrabold text-violet-100 transition hover:bg-violet-500/30"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                Judge Demo
              </button>
            </div>

            <button
              type="button"
              onClick={onSkipOrFinish}
              className="mt-3 w-full rounded-xl py-2 text-xs font-semibold text-[#9BB0D4] transition hover:bg-white/5 hover:text-white"
            >
              Skip Tour &amp; Explore
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== 2. AUTOMATED JUDGE DEMO HUD ====================
  if (mode === 'judge-demo') {
    const phases: Array<{ id: JudgeDemoPhase; label: string }> = [
      { id: 'overview', label: '1. Overview' },
      { id: 'selecting', label: '2. Select' },
      { id: 'routing', label: '3. Route' },
      { id: 'navigating', label: '4. Live Nav' },
      { id: 'arrived', label: '5. Arrived' },
    ];

    const phaseText: Record<JudgeDemoPhase, { title: string; body: string }> = {
      overview: {
        title: 'Judge Demo · Campus Overview',
        body: 'Problem: static maps hide closed lifts & stairs. WAYORA models 3 campus floors with live accessibility state.',
      },
      selecting: {
        title: 'Judge Demo · Selecting Start & Destination',
        body: 'Picking real graph nodes: Main Entrance (Ground Floor) → Innovation Lab (First Floor).',
      },
      routing: {
        title: 'Judge Demo · Verified Step-Free Calculation',
        body: `Dijkstra computed ${routeSummary?.distance ?? 124} m (~${routeSummary?.minutes ?? 2} min) via ${routeSummary?.liftChain ?? 'West Lift'}. Stairs & unknown edges strictly excluded.`,
      },
      navigating: {
        title: 'Judge Demo · Live Guidance & Floor Transition',
        body: 'Tracking the universal student avatar along the verified route (DEMO simulated tracking) with automatic floor lift transition.',
      },
      arrived: {
        title: 'Destination Reached!',
        body: `Arrived at ${routeSummary?.destinationName ?? 'Innovation Lab'} via a verified step-free multi-floor route with zero stair or closure violations.`,
      },
    };

    const currentInfo = phaseText[judgePhase];

    if (judgePhase === 'arrived') {
      return (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="judge-demo-arrived-title"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#040814]/65 p-4 backdrop-blur-sm"
        >
          <div className="animate-toast-in w-full max-w-md overflow-hidden rounded-3xl border border-emerald-400/50 bg-[#0A1226]/95 p-7 shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/45">
                <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
              </span>
              <div>
                <p className="font-mono text-[10px] font-bold tracking-widest text-emerald-300 uppercase">
                  Judge Demo Complete
                </p>
                <h2 id="judge-demo-arrived-title" className="font-display text-xl font-extrabold text-white">
                  Destination Reached!
                </h2>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-[#C7D4EC]">{currentInfo.body}</p>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-[#22345E] bg-[#060B18] p-3 text-center">
              <div>
                <p className="font-mono text-sm font-extrabold text-cyan-300 tabular-nums">
                  {routeSummary?.distance ?? 124} m
                </p>
                <p className="text-[9.5px] font-semibold text-[#8FA3C9] uppercase">Distance</p>
              </div>
              <div>
                <p className="font-mono text-sm font-extrabold text-blue-300 tabular-nums">
                  ~{routeSummary?.minutes ?? 2} min
                </p>
                <p className="text-[9.5px] font-semibold text-[#8FA3C9] uppercase">Est. Time</p>
              </div>
              <div>
                <p className="font-mono text-sm font-extrabold text-emerald-300">0</p>
                <p className="text-[9.5px] font-semibold text-[#8FA3C9] uppercase">Stairs Used</p>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={onExitJudgeDemo}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-xs font-extrabold text-white hover:from-cyan-400 hover:to-blue-500"
              >
                <Accessibility className="h-4 w-4" aria-hidden="true" />
                Explore Campus
              </button>
              <button
                type="button"
                onClick={onReplayJudgeDemo}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#2A3F73] bg-[#0D1730] px-4 py-2.5 text-xs font-bold text-cyan-200 hover:border-cyan-400"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Replay
              </button>
              <button
                type="button"
                onClick={onStartTour}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-violet-400/45 bg-violet-500/15 px-4 py-2.5 text-xs font-bold text-violet-200 hover:bg-violet-500/25"
              >
                Guided Tour
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        role="status"
        aria-live="polite"
        className="animate-toast-in fixed bottom-4 left-1/2 z-[90] w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 rounded-2xl border border-violet-400/50 bg-[#0A1226]/95 p-4 shadow-[0_18px_52px_rgba(0,0,0,0.8)] backdrop-blur-xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-violet-400 shadow-[0_0_10px_#a78bfa]" />
            <h2 className="font-display text-xs font-extrabold text-white">{currentInfo.title}</h2>
          </div>
          <button
            type="button"
            onClick={onExitJudgeDemo}
            className="inline-flex items-center gap-1 rounded-lg border border-[#2A3F73] px-2.5 py-1 text-[10.5px] font-bold text-[#B8C7E4] hover:border-cyan-400 hover:text-white"
          >
            <X className="h-3 w-3" /> Exit Demo
          </button>
        </div>
        <p className="mt-1.5 text-xs text-[#C7D4EC]">{currentInfo.body}</p>
        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {phases.map((ph, i) => {
            const curIdx = phases.findIndex((p) => p.id === judgePhase);
            const done = i < curIdx;
            const active = i === curIdx;
            return (
              <div
                key={ph.id}
                className={`rounded-lg px-2 py-1 text-center font-mono text-[9.5px] font-bold ${
                  active
                    ? 'bg-violet-500 text-white shadow-[0_0_12px_rgba(139,92,246,0.5)]'
                    : done
                      ? 'bg-cyan-500/20 text-cyan-200'
                      : 'bg-[#060B18] text-[#6B7FA6]'
                }`}
              >
                {ph.label}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // ==================== 3. ARROW-BASED 10-STEP GUIDED TOUR ====================
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;
  const placement = targetRect
    ? computePlacement(targetRect, activeStep.preferredSide, viewport.w, viewport.h)
    : { side: 'bottom' as const, top: Math.max(80, viewport.h / 2 - 120), left: Math.max(12, viewport.w / 2 - CARD_W / 2), cardW: Math.min(CARD_W, viewport.w - 24) };

  return (
    <>
      {/* Dimmed backdrop when target isn't yet measured */}
      {!targetRect && (
        <div className="fixed inset-0 z-[99] bg-[#040814]/72" onClick={onSkipOrFinish} aria-hidden="true" />
      )}

      {/* Spotlight glowing cutout around the ACTUAL DOM element */}
      {targetRect && (
        <div
          aria-hidden="true"
          className="animate-tour-glow pointer-events-none fixed z-[100] rounded-2xl transition-all duration-300 ease-out"
          style={{
            top: Math.max(0, targetRect.top - PAD),
            left: Math.max(0, targetRect.left - PAD),
            width: targetRect.width + PAD * 2,
            height: targetRect.height + PAD * 2,
          }}
        />
      )}

      {/* Animated pointer arrow directed RIGHT at the highlighted component */}
      {targetRect && <PointerArrow side={placement.side} rect={targetRect} />}

      {/* Floating Explanation Card */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-step-title"
        className="animate-toast-in fixed z-[103] overflow-hidden rounded-2xl border border-cyan-400/50 bg-[#0A1226]/96 p-4 shadow-[0_24px_64px_rgba(0,0,0,0.85)] backdrop-blur-2xl transition-all duration-300 ease-out"
        style={{
          top: placement.top,
          left: placement.left,
          width: placement.cardW,
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200 uppercase">
            Step {stepIndex + 1} of {TOUR_STEPS.length}
          </span>
          <button
            type="button"
            onClick={onSkipOrFinish}
            className="text-[11px] font-semibold text-[#8FA3C9] hover:text-white"
          >
            Skip Tour
          </button>
        </div>

        <h2 id="tour-step-title" className="font-display mt-2.5 text-base font-extrabold text-white">
          {activeStep.title}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[#C7D4EC]">{activeStep.text}</p>

        {/* Step 4 Real Example Route CTA */}
        {activeStep.ctaLabel && (
          <button
            type="button"
            onClick={onTryExampleRoute}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-3 py-2 text-xs font-extrabold text-emerald-100 transition hover:bg-emerald-500/30"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {activeStep.ctaLabel}
          </button>
        )}

        {/* Progress dots */}
        <div className="mt-3.5 flex items-center gap-1" aria-hidden="true">
          {TOUR_STEPS.map((st, idx) => (
            <span
              key={st.id}
              className={`h-1.5 rounded-full transition-all ${
                idx === stepIndex
                  ? 'w-5 bg-cyan-400'
                  : idx < stepIndex
                    ? 'w-2 bg-cyan-400/45'
                    : 'w-2 bg-[#22345E]'
              }`}
            />
          ))}
        </div>

        {/* Navigation controls */}
        <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#22345E] pt-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isFirst}
              onClick={() => onStepChange(Math.max(0, stepIndex - 1))}
              className="inline-flex items-center gap-1 rounded-xl border border-[#2A3F73] bg-[#0D1730] px-3 py-1.5 text-xs font-bold text-[#C7D4EC] transition hover:border-cyan-400 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Previous
            </button>
            <button
              type="button"
              onClick={() => onStepChange(0)}
              className="inline-flex items-center gap-1 rounded-xl border border-[#2A3F73] bg-[#0D1730] px-3 py-1.5 text-xs font-bold text-[#C7D4EC] transition hover:border-cyan-400 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Restart
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (isLast) {
                onSkipOrFinish();
              } else {
                onStepChange(stepIndex + 1);
              }
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-1.5 text-xs font-extrabold text-white shadow-[0_0_16px_rgba(34,211,238,0.3)] transition hover:from-cyan-400 hover:to-blue-500"
          >
            {isLast ? (
              <span>Start Exploring</span>
            ) : (
              <>
                <span>Next</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>
    </>
  );
}
