import {
  Accessibility,
  HelpCircle,
  Map as MapIcon,
  Mic,
  Radar,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';

export type ActiveView = 'navigator' | 'voice' | 'coordinator';

interface HeaderProps {
  activeView: ActiveView;
  onChangeView: (view: ActiveView) => void;
  onOpenTour: () => void;
  operationalLifts: number;
  totalLifts: number;
  closedCount: number;
  unknownCount: number;
  modifiedCount: number;
}

export function Header({
  activeView,
  onChangeView,
  onOpenTour,
  operationalLifts,
  totalLifts,
  closedCount,
  unknownCount,
  modifiedCount,
}: HeaderProps) {
  const allLiftsUp = operationalLifts === totalLifts;
  const statusTone =
    operationalLifts === 0
      ? 'border-red-400/40 bg-red-950/60 text-red-200'
      : closedCount > 0 || !allLiftsUp
        ? 'border-amber-400/40 bg-amber-950/55 text-amber-200'
        : 'border-cyan-400/35 bg-cyan-950/55 text-cyan-200';

  const dotColor =
    operationalLifts === 0
      ? 'bg-red-400 shadow-[0_0_8px_#f87171]'
      : closedCount > 0 || !allLiftsUp
        ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]'
        : 'bg-cyan-300 shadow-[0_0_10px_#22d3ee]';

  const statusLabel =
    operationalLifts === 0
      ? 'All lifts closed'
      : closedCount > 0
        ? `${closedCount} closure${closedCount > 1 ? 's' : ''} active`
        : unknownCount > 0
          ? `Lifts open · ${unknownCount} unverified`
          : 'All systems nominal';

  return (
    <header className="sticky top-0 z-40 border-b border-[#22345E]/80 bg-[#060B18]/85 backdrop-blur-xl">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <div className="mx-auto flex max-w-[1540px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        {/* WAYORA Digital Twin Brand */}
        <button
          type="button"
          onClick={() => onChangeView('navigator')}
          className="group flex items-center gap-2.5 rounded-xl text-left transition"
          aria-label="WAYORA Digital Twin Campus home"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/40 bg-gradient-to-br from-[#0EA5E9]/30 via-[#1D4ED8]/40 to-[#7C3AED]/30 text-white shadow-[0_0_20px_rgba(34,211,238,0.28)] transition group-hover:border-cyan-300">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 2.5C8.1 2.5 5 5.6 5 9.5C5 14.8 12 21.5 12 21.5C12 21.5 19 14.8 19 9.5C19 5.6 15.9 2.5 12 2.5Z"
                stroke="#67E8F9"
                strokeWidth="1.9"
                fill="rgba(34,211,238,0.2)"
              />
              <circle cx="12" cy="9.5" r="2.7" fill="#FFFFFF" />
            </svg>
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-display text-[17px] font-extrabold tracking-tight text-white">
                WAY<span className="bg-gradient-to-r from-cyan-300 to-blue-400 bg-clip-text text-transparent">ORA</span>
              </span>
              <span className="hidden rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[9.5px] font-semibold tracking-widest text-cyan-200 uppercase sm:inline-flex">
                Digital Twin
              </span>
            </div>
            <p className="hidden text-[11px] text-[#8FA3C9] sm:block">
              Accessible Indoor & Outdoor Campus Replica
            </p>
          </div>
        </button>

        {/* Primary View Tabs */}
        <nav
          aria-label="Primary navigation"
          className="order-3 flex w-full items-center gap-1 rounded-full border border-[#22345E] bg-[#0A1226]/90 p-1 sm:order-2 sm:w-auto"
        >
          <button
            type="button"
            onClick={() => onChangeView('navigator')}
            aria-current={activeView === 'navigator' ? 'page' : undefined}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition sm:flex-none ${
              activeView === 'navigator'
                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_16px_rgba(34,211,238,0.35)]'
                : 'text-[#8FA3C9] hover:text-white'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Campus Twin</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeView('voice')}
            aria-current={activeView === 'voice' ? 'page' : undefined}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition sm:flex-none ${
              activeView === 'voice'
                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_16px_rgba(34,211,238,0.35)]'
                : 'text-[#8FA3C9] hover:text-white'
            }`}
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Voice Mode</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeView('coordinator')}
            aria-current={activeView === 'coordinator' ? 'page' : undefined}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition sm:flex-none ${
              activeView === 'coordinator'
                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_16px_rgba(34,211,238,0.35)]'
                : 'text-[#8FA3C9] hover:text-white'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Facility Status</span>
            {modifiedCount > 0 && (
              <span className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-amber-400/20 px-1.5 font-mono text-[10px] font-bold text-amber-200 ring-1 ring-amber-400/40 tabular-nums">
                {modifiedCount}
              </span>
            )}
          </button>
        </nav>

        {/* Live Telemetry Status + Persistent Help / Replay Tour */}
        <div className="order-2 flex shrink-0 items-center gap-2 sm:order-3">
          <button
            type="button"
            onClick={onOpenTour}
            title="Take the interactive guided tour or launch Judge Demo"
            aria-label="Help and replay guided tour"
            className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1 text-xs font-bold text-violet-100 transition hover:border-violet-300 hover:bg-violet-500/25"
          >
            <HelpCircle className="h-3.5 w-3.5 text-violet-300" aria-hidden="true" />
            <span className="hidden sm:inline">Help · Tour</span>
          </button>

          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${statusTone}`}
            role="status"
            aria-live="polite"
          >
            <span className={`h-2 w-2 rounded-full ${dotColor}`} aria-hidden="true" />
            <span className="hidden md:inline">{statusLabel}</span>
            <span className="font-mono tabular-nums md:hidden">
              {operationalLifts}/{totalLifts}
            </span>
          </div>

          <div
            className="hidden items-center gap-1.5 rounded-full border border-[#22345E] bg-[#0A1226]/90 px-3 py-1 text-xs font-medium text-[#B8C7E4] lg:inline-flex"
            title="Live accessibility telemetry synced locally"
          >
            {closedCount > 0 ? (
              <ShieldAlert className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
            ) : (
              <Accessibility className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            )}
            <span className="font-mono tabular-nums">
              Lifts {operationalLifts}/{totalLifts}
            </span>
            <span className="text-[#2D4475]">|</span>
            <Radar className="h-3 w-3 text-cyan-300" aria-hidden="true" />
            <span className="text-cyan-200">Live</span>
          </div>
        </div>
      </div>
    </header>
  );
}
