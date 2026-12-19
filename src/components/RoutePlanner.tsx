import { useState } from 'react';
import {
  ArrowLeftRight,
  MapPin,
  Navigation,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { CampusGraph, CampusNode } from '../types/campus';
import { CampusAvatar, FacilityIllustration } from './FacilityIllustration';
import { VisualLocationPickerModal } from './VisualLocationPickerModal';

interface RoutePlannerProps {
  graph: CampusGraph;
  nodes: CampusNode[];
  originId: string;
  destinationId: string;
  onOriginChange: (id: string) => void;
  onDestinationChange: (id: string) => void;
  onSwap: () => void;
  onSubmit: () => void;
  onStartLiveDemo: () => void;
  isCalculating: boolean;
  hasVerifiedRoute: boolean;
  stats: {
    openStepFree: number;
    routableConnections: number;
    operationalLifts: number;
    totalLifts: number;
    closed: number;
  };
}

const QUICK_DESTINATIONS: Array<{ label: string; origin: string; destination: string }> = [
  { label: 'Innovation Lab', origin: 'main-entrance', destination: 'innovation-lab' },
  { label: 'Restroom', origin: 'main-entrance', destination: 'restroom-g' },
  { label: 'Main Library', origin: 'main-entrance', destination: 'library' },
  { label: 'Engineering Dept', origin: 'main-entrance', destination: 'engineering-dept' },
  { label: 'Auditorium', origin: 'main-entrance', destination: 'auditorium' },
  { label: 'Classroom 102', origin: 'main-entrance', destination: 'cs-dept' },
];

function floorCode(floor: 0 | 1 | 2): string {
  return floor === 0 ? 'G' : floor === 1 ? 'L1' : 'L2';
}

export function RoutePlanner({
  graph,
  nodes,
  originId,
  destinationId,
  onOriginChange,
  onDestinationChange,
  onSwap,
  onSubmit,
  onStartLiveDemo,
  isCalculating,
  hasVerifiedRoute,
  stats,
}: RoutePlannerProps) {
  const [pickerRole, setPickerRole] = useState<'origin' | 'destination' | null>(null);
  const [swapRotation, setSwapRotation] = useState(0);
  const [cardPulse, setCardPulse] = useState<'origin' | 'destination' | 'both' | null>(null);

  const originNode = nodes.find((n) => n.id === originId) ?? nodes[0];
  const destNode = nodes.find((n) => n.id === destinationId) ?? nodes[1];

  const isLiftClosed = (node: CampusNode | undefined) => {
    if (!node || node.category !== 'lift') return false;
    const isEast = node.id.startsWith('east');
    return graph.edges.some(
      (e) =>
        e.connectionType === 'lift' &&
        e.availabilityStatus === 'closed' &&
        (isEast ? e.id.includes('east') : e.id.includes('west')) &&
        (e.source === node.id || e.destination === node.id),
    );
  };

  const triggerPulse = (target: 'origin' | 'destination' | 'both') => {
    setCardPulse(target);
    window.setTimeout(() => setCardPulse(null), 400);
  };

  const handleSwapClick = () => {
    setSwapRotation((r) => r + 180);
    triggerPulse('both');
    onSwap();
  };

  const handlePicked = (nodeId: string) => {
    if (pickerRole === 'origin') {
      onOriginChange(nodeId);
      triggerPulse('origin');
    } else if (pickerRole === 'destination') {
      onDestinationChange(nodeId);
      triggerPulse('destination');
    }
  };

  return (
    <section
      data-tour="nav-controls"
      aria-label="Visual Accessible Route Planner"
      className="overflow-hidden rounded-2xl border border-[#22345E]/85 bg-[#0A1226]/82 shadow-[0_14px_38px_rgba(2,6,23,0.65)] backdrop-blur-xl"
    >
      <div className="border-b border-[#22345E]/80 bg-gradient-to-br from-[#0F244D]/90 via-[#111E3E]/90 to-[#1E1442]/80 px-4 py-3.5 text-white">
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-widest text-cyan-300 uppercase">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Verified Step-Free Routing</span>
        </div>
        <h1 className="font-display mt-0.5 text-[17px] font-extrabold tracking-tight text-white">
          Where are you heading today?
        </h1>
        <p className="mt-0.5 text-[11px] text-[#A4B8DC]">
          Step-free mode stays on. Stairs, closed lifts, and unverified links are excluded from every route.
        </p>
      </div>

      <form
        className="space-y-3.5 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <div className="relative grid grid-cols-2 gap-3">
          {/* STARTING LOCATION CARD */}
          <button
            id="origin-select"
            data-tour="origin-card"
            type="button"
            title="Select where your journey begins"
            onClick={() => setPickerRole('origin')}
            aria-label={`Starting location: ${originNode?.name}. Click to change start.`}
            className={`group flex flex-col overflow-hidden rounded-2xl border border-cyan-400/40 bg-[#0D1833]/95 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-cyan-300 hover:shadow-[0_0_24px_rgba(34,211,238,0.2)] ${
              cardPulse === 'origin' || cardPulse === 'both' ? 'scale-[0.97] ring-2 ring-cyan-400/60' : ''
            }`}
          >
            <div className="relative h-24 w-full overflow-hidden border-b border-[#22345E]">
              <FacilityIllustration
                category={originNode?.category ?? 'entrance'}
                isLiftClosed={isLiftClosed(originNode)}
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060B18]/45 via-transparent to-cyan-500/10" />
              <span className="absolute top-2 left-2 rounded-full bg-cyan-500 px-2 py-0.5 font-mono text-[9.5px] font-extrabold text-[#060B18] shadow-sm">
                {floorCode(originNode?.floor ?? 0)}
              </span>
              <span className="absolute bottom-2 left-2.5 flex h-4 w-4 items-center justify-center" aria-hidden="true">
                <span className="absolute h-4 w-4 animate-ping rounded-full bg-cyan-400 opacity-65" />
                <span className="relative h-2.5 w-2.5 rounded-full border-2 border-white bg-cyan-400 shadow-[0_0_8px_#22d3ee]" />
              </span>
              <div className="pointer-events-none absolute right-2 -bottom-0.5 drop-shadow-[0_4px_6px_rgba(0,0,0,0.45)] transition-transform duration-300 group-hover:scale-105">
                <CampusAvatar facing="right" size={44} />
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between p-2.5">
              <div>
                <span className="font-mono text-[9px] font-bold tracking-widest text-cyan-300 uppercase">
                  Start
                </span>
                <p className="font-display mt-0.5 line-clamp-1 text-xs font-extrabold text-white">
                  {originNode?.shortName}
                </p>
              </div>
              <span className="mt-1.5 inline-flex items-center text-[10px] font-bold text-cyan-300 group-hover:underline">
                Change Start
              </span>
            </div>
          </button>

          {/* Animated Swap Button */}
          <button
            type="button"
            onClick={handleSwapClick}
            aria-label="Swap starting location and destination"
            title="Swap Start and Destination"
            className="absolute top-[42%] left-1/2 z-10 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-cyan-300/60 bg-[#0A142B] text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.35)] transition hover:scale-110 hover:bg-cyan-500 hover:text-[#060B18] active:scale-95"
          >
            <ArrowLeftRight
              className="h-3.5 w-3.5 transition-transform duration-300"
              style={{ transform: `rotate(${swapRotation}deg)` }}
              aria-hidden="true"
            />
          </button>

          {/* DESTINATION CARD */}
          <button
            id="destination-select"
            data-tour="destination-card"
            type="button"
            title="Select your campus destination"
            onClick={() => setPickerRole('destination')}
            aria-label={`Destination: ${destNode?.name}. Click to choose destination.`}
            className={`group flex flex-col overflow-hidden rounded-2xl border border-violet-400/40 bg-[#0D1833]/95 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-[0_0_24px_rgba(139,92,246,0.22)] ${
              cardPulse === 'destination' || cardPulse === 'both' ? 'scale-[0.97] ring-2 ring-violet-400/60' : ''
            }`}
          >
            <div className="relative h-24 w-full overflow-hidden border-b border-[#22345E]">
              <FacilityIllustration
                category={destNode?.category ?? 'lab'}
                isLiftClosed={isLiftClosed(destNode)}
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060B18]/45 via-transparent to-violet-500/10" />
              <span className="absolute top-2 left-2 rounded-full bg-violet-500 px-2 py-0.5 font-mono text-[9.5px] font-extrabold text-white shadow-sm">
                {floorCode(destNode?.floor ?? 1)}
              </span>
              <span
                className="absolute right-2 bottom-2 flex h-7 w-7 items-center justify-center rounded-full border border-white/60 bg-violet-500 text-white shadow-[0_0_12px_rgba(139,92,246,0.65)] transition-transform duration-300 group-hover:-translate-y-0.5"
                aria-hidden="true"
              >
                <MapPin className="h-3.5 w-3.5" />
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between p-2.5">
              <div>
                <span className="font-mono text-[9px] font-bold tracking-widest text-violet-300 uppercase">
                  Destination
                </span>
                <p className="font-display mt-0.5 line-clamp-1 text-xs font-extrabold text-white">
                  {destNode?.shortName}
                </p>
              </div>
              <span className="mt-1.5 inline-flex items-center text-[10px] font-bold text-violet-300 group-hover:underline">
                Choose Destination
              </span>
            </div>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="submit"
            disabled={isCalculating}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-3 py-2.5 text-xs font-bold text-white shadow-[0_0_20px_rgba(34,211,238,0.28)] transition hover:from-cyan-400 hover:to-blue-500 disabled:opacity-70"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isCalculating ? 'Checking…' : 'Find Route'}</span>
          </button>
          <button
            type="button"
            data-tour="example-route"
            title="Start animated live navigation along the verified accessible route (DEMO simulated tracking)"
            disabled={!hasVerifiedRoute}
            onClick={onStartLiveDemo}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/12 px-3 py-2.5 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/22 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Live Demo</span>
          </button>
        </div>

        <div>
          <p className="mb-1.5 flex items-center gap-1 font-mono text-[9.5px] font-bold tracking-widest text-[#8FA3C9] uppercase">
            <Sparkles className="h-3 w-3 text-cyan-300" aria-hidden="true" />
            Quick destinations
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_DESTINATIONS.map((q) => {
              const active = originId === q.origin && destinationId === q.destination;
              return (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => {
                    onOriginChange(q.origin);
                    onDestinationChange(q.destination);
                    triggerPulse('both');
                  }}
                  className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition ${
                    active
                      ? 'border-cyan-400/70 bg-cyan-500/18 text-cyan-200'
                      : 'border-[#22345E] bg-[#0D1833] text-[#B8C7E4] hover:border-cyan-400/40 hover:text-white'
                  }`}
                >
                  {q.label}
                </button>
              );
            })}
          </div>
        </div>
      </form>

      <div className="grid grid-cols-3 divide-x divide-[#22345E] border-t border-[#22345E] bg-[#070D1D]/90 text-center">
        <div className="px-2 py-2.5">
          <p className="font-mono text-sm font-extrabold text-cyan-300 tabular-nums">
            {stats.operationalLifts}/{stats.totalLifts}
          </p>
          <p className="text-[9.5px] font-semibold text-[#8FA3C9] uppercase">Lifts Open</p>
        </div>
        <div className="px-2 py-2.5">
          <p className="font-mono text-sm font-extrabold text-blue-300 tabular-nums">
            {stats.openStepFree}/{stats.routableConnections}
          </p>
          <p className="text-[9.5px] font-semibold text-[#8FA3C9] uppercase">Paths Clear</p>
        </div>
        <div className="px-2 py-2.5">
          <p
            className={`font-mono text-sm font-extrabold tabular-nums ${
              stats.closed > 0 ? 'text-red-400' : 'text-cyan-300'
            }`}
          >
            {stats.closed}
          </p>
          <p className="text-[9.5px] font-semibold text-[#8FA3C9] uppercase">
            {stats.closed === 1 ? 'Closure' : 'Closures'}
          </p>
        </div>
      </div>

      <VisualLocationPickerModal
        open={pickerRole !== null}
        role={pickerRole ?? 'destination'}
        graph={graph}
        selectedNodeId={pickerRole === 'origin' ? originId : destinationId}
        onSelect={handlePicked}
        onClose={() => setPickerRole(null)}
      />
    </section>
  );
}
