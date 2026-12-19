import {
  Accessibility,
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Ban,
  CheckCircle2,
  Clock,
  CornerUpLeft,
  CornerUpRight,
  DoorOpen,
  Flag,
  HelpCircle,
  LifeBuoy,
  MapPin,
  MoveRight,
  Phone,
  Route,
  Ruler,
  Search,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { FLOOR_META } from '../data/campusGraph';
import { formatExpiryRelative } from '../services/coordinator';
import type { CampusNode, DirectionIcon, RouteOption, RouteResult } from '../types/campus';

interface RouteResultPanelProps {
  result: RouteResult | null;
  selectedOptionId: string;
  onSelectOption: (optionId: string) => void;
  onHighlightEdge: (edgeId: string | null) => void;
  isCalculating: boolean;
  onOpenCoordinator: () => void;
  sameFloorDestinations: CampusNode[];
  onSelectDestination: (nodeId: string) => void;
  onFocusDestinationSelect: () => void;
}

function StepIcon({ icon }: { icon: DirectionIcon }) {
  switch (icon) {
    case 'start':
      return <MapPin className="h-4 w-4 text-cyan-300" aria-hidden="true" />;
    case 'arrive':
      return <Flag className="h-4 w-4 text-violet-300" aria-hidden="true" />;
    case 'lift':
      return <ArrowUpDown className="h-4 w-4 text-sky-300" aria-hidden="true" />;
    case 'ramp':
      return <TrendingUp className="h-4 w-4 text-cyan-300" aria-hidden="true" />;
    case 'turn-left':
      return <CornerUpLeft className="h-4 w-4 text-blue-300" aria-hidden="true" />;
    case 'turn-right':
      return <CornerUpRight className="h-4 w-4 text-blue-300" aria-hidden="true" />;
    case 'door':
      return <DoorOpen className="h-4 w-4 text-cyan-300" aria-hidden="true" />;
    default:
      return <MoveRight className="h-4 w-4 text-cyan-300" aria-hidden="true" />;
  }
}

export function RouteResultPanel({
  result,
  selectedOptionId,
  onSelectOption,
  onHighlightEdge,
  isCalculating,
  onOpenCoordinator,
  sameFloorDestinations,
  onSelectDestination,
  onFocusDestinationSelect,
}: RouteResultPanelProps) {
  if (isCalculating) {
    return (
      <section aria-live="polite" className="rounded-2xl border border-[#22345E]/85 bg-[#0A1226]/82 p-5 backdrop-blur-xl">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#22345E] border-t-cyan-400" />
          <div>
            <p className="font-display text-sm font-bold text-white">
              Computing step-free route…
            </p>
            <p className="text-xs text-[#8FA3C9]">Excluding stairs, closed lifts, and unverified corridors.</p>
          </div>
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section className="rounded-2xl border border-dashed border-[#2A3F73] bg-[#0A1226]/70 p-6 text-center backdrop-blur-xl">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-cyan-400/30 bg-cyan-500/12 text-cyan-300">
          <Route className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="font-display mt-3 text-sm font-bold text-white">Choose a destination</h2>
        <p className="mt-1 text-xs text-[#8FA3C9]">
          Tap Start or Destination cards above or click any facility on the digital twin.
        </p>
      </section>
    );
  }

  if (result.status === 'same-origin-destination') {
    return (
      <section aria-live="polite" className="rounded-2xl border border-cyan-400/40 bg-cyan-950/40 p-4 backdrop-blur-xl">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-cyan-300" />
          <div>
            <h2 className="font-display text-sm font-bold text-cyan-200">{result.reliabilityLabel}</h2>
            <p className="mt-0.5 text-xs text-[#C7D4EC]">{result.summaryMessage}</p>
          </div>
        </div>
      </section>
    );
  }

  if (result.status === 'invalid-location') {
    return (
      <section role="alert" className="rounded-2xl border border-amber-400/40 bg-amber-950/40 p-4 backdrop-blur-xl">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <h2 className="font-display text-sm font-bold text-amber-200">{result.reliabilityLabel}</h2>
            <p className="mt-0.5 text-xs text-amber-100/90">{result.summaryMessage}</p>
          </div>
        </div>
      </section>
    );
  }

  // ==================== NO VERIFIED ROUTE AVAILABLE ====================
  if (result.status === 'no-route') {
    const currentFloorLabel = result.origin ? FLOOR_META[result.origin.floor].label : 'Unknown';
    const destFloorLabel = result.destination ? FLOOR_META[result.destination.floor].label : 'Unknown';
    const accessibleNonLiftSameFloor = sameFloorDestinations.filter((n) => n.category !== 'lift');

    return (
      <section
        data-tour="route-info"
        role="alert"
        aria-live="assertive"
        className="overflow-hidden rounded-2xl border border-red-400/45 bg-[#150A12]/90 shadow-[0_12px_36px_rgba(220,38,38,0.2)] backdrop-blur-xl"
      >
        <div className="border-b border-red-400/30 bg-red-950/70 px-4 py-3.5">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-400/40 bg-red-600/30 text-red-200">
              <Ban className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-sm font-extrabold text-white">
                No verified accessible route is currently available.
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-red-100/90">
                {result.summaryMessage}
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-lg border border-red-400/20 bg-black/35 px-2.5 py-1.5">
              <span className="block font-mono text-[9.5px] text-red-300/90 uppercase">Current Floor</span>
              <span className="font-bold text-white">{currentFloorLabel}</span>
            </div>
            <div className="rounded-lg border border-red-400/20 bg-black/35 px-2.5 py-1.5">
              <span className="block font-mono text-[9.5px] text-red-300/90 uppercase">Destination Floor</span>
              <span className="font-bold text-white">{destFloorLabel}</span>
            </div>
          </div>
        </div>

        <div className="space-y-3.5 p-4">
          <div className="flex items-start gap-2 rounded-xl border border-[#22345E] bg-[#0A1226]/90 px-3 py-2 text-xs text-[#C7D4EC]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
            <span>
              <strong className="text-white">Safety enforced:</strong> Stairs and closed or unverified connections are never suggested as alternatives.
            </span>
          </div>

          <ul className="space-y-1.5">
            {result.blockers.map((blocker) => {
              const expiry = formatExpiryRelative(blocker.expiresAt);
              const isClosed = blocker.reason === 'closed';
              const isUnknown = blocker.reason === 'unknown';
              return (
                <li
                  key={blocker.edgeId}
                  onMouseEnter={() => onHighlightEdge(blocker.edgeId)}
                  onMouseLeave={() => onHighlightEdge(null)}
                  className={`rounded-xl border px-3 py-2 text-xs ${
                    isClosed
                      ? 'border-red-400/35 bg-red-950/35'
                      : isUnknown
                        ? 'border-slate-500/35 bg-slate-900/50'
                        : 'border-amber-400/30 bg-amber-950/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-bold text-white">
                      {isClosed ? (
                        <Ban className="h-3.5 w-3.5 text-red-400" />
                      ) : isUnknown ? (
                        <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                      )}
                      {blocker.edgeName}
                    </span>
                    <span className="font-mono text-[9.5px] font-bold text-[#A4B8DC] uppercase">
                      {isClosed ? 'CLOSED' : isUnknown ? 'UNKNOWN' : 'STAIRS'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#C7D4EC]">{blocker.explanation}</p>
                  {expiry && <p className="mt-0.5 font-mono text-[10px] font-semibold text-amber-300">{expiry}</p>}
                </li>
              );
            })}
          </ul>

          {accessibleNonLiftSameFloor.length > 0 && (
            <div>
              <p className="mb-1.5 font-mono text-[10px] font-bold text-cyan-300 uppercase">
                Accessible on {currentFloorLabel}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {accessibleNonLiftSameFloor.map((node) => (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => onSelectDestination(node.id)}
                    className="rounded-full border border-cyan-400/35 bg-cyan-500/12 px-2.5 py-1 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-500/22"
                  >
                    {node.shortName}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-[#22345E] bg-[#0A1226]/90 p-3 text-[11px]">
            <div className="flex items-start gap-2 text-white">
              <LifeBuoy className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
              <div>
                <p className="font-bold">Campus Accessibility Support (Demo)</p>
                <p className="flex items-center gap-1 text-[#A4B8DC]">
                  <Phone className="h-3 w-3 text-cyan-300" />
                  Reception Help Desk · Ext. 2400
                </p>
              </div>
            </div>
            <p className="flex items-start gap-1.5 border-t border-[#22345E] pt-2 text-amber-200/95">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>Ordinary navigation only — do not use lifts during fire or emergency evacuation.</span>
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onFocusDestinationSelect}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-3 py-2 text-xs font-bold text-white"
            >
              <Search className="h-3.5 w-3.5" />
              Other Destination
            </button>
            <button
              type="button"
              onClick={onOpenCoordinator}
              className="flex items-center justify-center gap-1 rounded-xl border border-[#2A3F73] bg-[#0D1730] px-3 py-2 text-xs font-semibold text-white hover:bg-[#17284F]"
            >
              Facility Status
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </section>
    );
  }

  // ==================== VERIFIED ROUTE ====================
  const activeOption: RouteOption =
    result.alternatives.find((opt) => opt.id === selectedOptionId) ?? result.alternatives[0];
  const isDetour = result.status === 'verified-with-closures';

  return (
    <section
      data-tour="route-info"
      aria-live="polite"
      className="overflow-hidden rounded-2xl border border-[#22345E]/85 bg-[#0A1226]/82 shadow-[0_12px_36px_rgba(2,6,23,0.6)] backdrop-blur-xl"
    >
      <div
        className={`border-b px-4 py-3.5 ${
          isDetour
            ? 'border-amber-400/35 bg-amber-950/40'
            : 'border-cyan-400/30 bg-gradient-to-br from-[#0F274F]/80 to-[#141A3B]/80'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${
              isDetour ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/40' : 'bg-cyan-500 text-[#060B18]'
            }`}
          >
            {isDetour ? <AlertTriangle className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
            <span>{result.reliabilityLabel}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-cyan-200">
            <Accessibility className="h-3.5 w-3.5" />
            Step-free
          </span>
        </div>

        <p className={`mt-2 text-xs leading-relaxed font-medium ${isDetour ? 'text-amber-100' : 'text-[#C7D4EC]'}`}>
          {result.summaryMessage}
        </p>

        {isDetour && result.blockers.length > 0 && (
          <div className="mt-2 space-y-1">
            {result.blockers.map((b) => (
              <div key={b.edgeId} className="flex items-start gap-1.5 rounded-lg border border-red-400/30 bg-black/35 px-2.5 py-1 text-[11px] text-red-100">
                <Ban className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                <span>
                  <strong className="text-red-300">Closed:</strong> {b.explanation}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3.5 p-4">
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-[#22345E] bg-[#060B18]/80 px-3 py-2">
            <div className="flex items-center gap-1 font-mono text-[9.5px] font-bold text-[#8FA3C9] uppercase">
              <Ruler className="h-3 w-3 text-cyan-300" /> Distance
            </div>
            <p className="font-mono text-base font-extrabold text-white tabular-nums">
              {activeOption.totalDistance} m
            </p>
          </div>
          <div className="rounded-xl border border-[#22345E] bg-[#060B18]/80 px-3 py-2">
            <div className="flex items-center gap-1 font-mono text-[9.5px] font-bold text-[#8FA3C9] uppercase">
              <Clock className="h-3 w-3 text-cyan-300" /> Est. Time
            </div>
            <p className="font-mono text-base font-extrabold text-white tabular-nums">
              ~{activeOption.estimatedMinutes} min
            </p>
          </div>
          <div className="rounded-xl border border-[#22345E] bg-[#060B18]/80 px-3 py-2">
            <div className="flex items-center gap-1 font-mono text-[9.5px] font-bold text-[#8FA3C9] uppercase">
              <CornerUpRight className="h-3 w-3 text-cyan-300" /> Turns
            </div>
            <p className="font-mono text-base font-extrabold text-white tabular-nums">
              {activeOption.turnCount}
            </p>
          </div>
          <div className="rounded-xl border border-[#22345E] bg-[#060B18]/80 px-3 py-2">
            <div className="flex items-center gap-1 font-mono text-[9.5px] font-bold text-[#8FA3C9] uppercase">
              <ArrowUpDown className="h-3 w-3 text-sky-300" /> Lift Used
            </div>
            <p className="font-display mt-0.5 text-xs font-extrabold text-cyan-200">
              {activeOption.liftUsage.length > 0 ? activeOption.liftUsage.join(', ') : 'None'}
            </p>
          </div>
        </div>

        {result.alternatives.length > 1 && (
          <div>
            <p className="mb-1.5 font-mono text-[10px] font-bold tracking-widest text-[#8FA3C9] uppercase">
              Route Options ({result.alternatives.length})
            </p>
            <div className="space-y-1.5" role="radiogroup" aria-label="Verified route options">
              {result.alternatives.map((option, idx) => {
                const isSelected = option.id === activeOption.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => onSelectOption(option.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition ${
                      isSelected
                        ? 'border-cyan-400/65 bg-cyan-500/12 ring-1 ring-cyan-400/25'
                        : 'border-[#22345E] bg-[#060B18]/75 hover:border-cyan-400/35'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-xs font-bold text-white">
                          {idx === 0 ? 'Recommended' : option.label}
                        </span>
                        {idx === 0 && (
                          <span className="rounded bg-cyan-500 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-[#060B18] uppercase">
                            Shortest
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-[#8FA3C9]">{option.summary}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-xs font-extrabold text-cyan-300 tabular-nums">
                        {option.totalDistance} m
                      </p>
                      <p className="font-mono text-[10px] text-[#8FA3C9] tabular-nums">~{option.estimatedMinutes} min</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <p className="mb-2 font-mono text-[10px] font-bold tracking-widest text-[#8FA3C9] uppercase">
            Turn-by-Turn Directions
          </p>
          <ol className="max-h-[260px] space-y-1.5 overflow-y-auto pr-1">
            {activeOption.steps.map((step, index) => (
              <li
                key={step.id}
                onMouseEnter={() => onHighlightEdge(step.edgeId ?? null)}
                onMouseLeave={() => onHighlightEdge(null)}
                className="flex items-start gap-2.5 rounded-xl border border-transparent bg-[#060B18]/80 px-2.5 py-2 transition hover:border-cyan-400/35 hover:bg-[#0D1A35]"
              >
                <span className="mt-0.5 flex h-6.5 w-6.5 shrink-0 items-center justify-center rounded-lg border border-[#22345E] bg-[#0D1730]">
                  <StepIcon icon={step.icon} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-white">
                      <span className="mr-1 font-mono text-cyan-300 tabular-nums">{index + 1}.</span>
                      {step.instruction}
                    </p>
                    {step.distance > 0 && (
                      <span className="shrink-0 rounded border border-[#22345E] bg-[#0D1730] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-200 tabular-nums">
                        {step.distance} m
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-[#8FA3C9]">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <p className="flex items-center gap-1.5 border-t border-[#22345E] pt-2.5 text-[10.5px] text-[#8FA3C9]">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          Ordinary navigation only — never use lifts during fire or emergency evacuation.
        </p>
      </div>
    </section>
  );
}
