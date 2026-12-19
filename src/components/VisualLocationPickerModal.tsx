import { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, CheckCircle2, MapPin, Search, X } from 'lucide-react';
import { FLOOR_FOOTPRINT, FLOOR_META } from '../data/campusGraph';
import type { CampusGraph, CampusNode, FloorLevel } from '../types/campus';
import { FacilityIllustration } from './FacilityIllustration';

interface VisualLocationPickerModalProps {
  open: boolean;
  role: 'origin' | 'destination';
  graph: CampusGraph;
  selectedNodeId: string;
  onSelect: (nodeId: string) => void;
  onClose: () => void;
}

export function VisualLocationPickerModal({
  open,
  role,
  graph,
  selectedNodeId,
  onSelect,
  onClose,
}: VisualLocationPickerModalProps) {
  const [floorTab, setFloorTab] = useState<'all' | FloorLevel>('all');
  const [search, setSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    const node = graph.nodes.find((n) => n.id === selectedNodeId);
    if (node) setFloorTab(node.floor);
    window.setTimeout(() => searchRef.current?.focus(), 60);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, selectedNodeId, graph.nodes, onClose]);

  const isLiftClosed = (node: CampusNode) => {
    if (node.category !== 'lift') return false;
    const isEast = node.id.startsWith('east');
    return graph.edges.some(
      (e) =>
        e.connectionType === 'lift' &&
        e.availabilityStatus === 'closed' &&
        (isEast ? e.id.includes('east') : e.id.includes('west')) &&
        (e.source === node.id || e.destination === node.id),
    );
  };

  const selectableNodes = useMemo(
    () => graph.nodes.filter((n) => n.isSelectableDestination),
    [graph.nodes],
  );

  const filteredNodes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return selectableNodes.filter((n) => {
      if (!q && floorTab !== 'all' && n.floor !== floorTab) return false;
      if (!q) return true;
      return (
        n.name.toLowerCase().includes(q) ||
        n.shortName.toLowerCase().includes(q) ||
        n.zone.toLowerCase().includes(q) ||
        n.category.toLowerCase().includes(q) ||
        n.amenities.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [selectableNodes, floorTab, search]);

  const miniMapFloor: FloorLevel = floorTab === 'all' ? 0 : floorTab;
  const miniMapNodes = selectableNodes.filter((n) => n.floor === miniMapFloor);

  if (!open) return null;

  const isStart = role === 'origin';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#03060F]/72 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="visual-picker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-toast-in flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#2A3F73] bg-[#0A1226]/96 shadow-[0_24px_64px_rgba(0,0,0,0.75)] backdrop-blur-xl">
        {/* Header */}
        <div className="border-b border-[#22345E] bg-gradient-to-r from-[#0F224B] via-[#0D1A38] to-[#1D1540] px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider uppercase ${
                  isStart ? 'bg-cyan-500 text-[#060B18]' : 'bg-violet-500 text-white'
                }`}
              >
                <MapPin className="h-3 w-3" />
                {isStart ? 'Starting Location' : 'Destination'}
              </span>
              <h2 id="visual-picker-title" className="font-display mt-1 text-lg font-extrabold text-white">
                {isStart ? 'Select starting location' : 'Select destination'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close location picker"
              className="rounded-full p-1.5 text-[#8FA3C9] hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-cyan-300" />
              <input
                ref={searchRef}
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Innovation Lab, Restroom, Library…"
                className="w-full rounded-full border border-[#2A3F73] bg-[#060B18]/80 py-2 pr-4 pl-10 text-xs font-medium text-white placeholder:text-[#6B7FA6] focus:border-cyan-400"
              />
            </div>

            <div className="inline-flex rounded-full border border-[#2A3F73] bg-[#060B18]/80 p-0.5 text-[11px] font-semibold">
              {(
                [
                  { id: 0, label: 'Ground Floor' },
                  { id: 1, label: 'First Floor' },
                  { id: 2, label: 'Second Floor' },
                  { id: 'all', label: 'All' },
                ] as const
              ).map((t) => (
                <button
                  key={String(t.id)}
                  type="button"
                  onClick={() => setFloorTab(t.id)}
                  className={`rounded-full px-3 py-1 transition ${
                    floorTab === t.id
                      ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white'
                      : 'text-[#8FA3C9] hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {!search.trim() && (
            <div className="overflow-hidden rounded-2xl border border-[#22345E] bg-[#060B18]">
              <div className="flex items-center justify-between border-b border-[#22345E] bg-[#0D1730] px-4 py-2 text-[11px]">
                <span className="font-bold text-cyan-200">
                  Digital Layer Preview — {FLOOR_META[miniMapFloor].label}
                </span>
                <span className="text-[#8FA3C9]">Click a node or tile below</span>
              </div>
              <svg
                viewBox={`0 0 ${FLOOR_FOOTPRINT.width} ${FLOOR_FOOTPRINT.height}`}
                preserveAspectRatio="xMidYMid slice"
                className="h-44 w-full select-none sm:h-52"
                role="img"
                aria-label={`Interactive miniature selector for ${FLOOR_META[miniMapFloor].label}`}
              >
                <defs>
                  <pattern id="picker-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                    <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#182A52" strokeWidth="0.7" />
                  </pattern>
                </defs>
                <rect width={FLOOR_FOOTPRINT.width} height={FLOOR_FOOTPRINT.height} fill="#081024" />
                <rect width={FLOOR_FOOTPRINT.width} height={FLOOR_FOOTPRINT.height} fill="url(#picker-grid)" />
                <rect x="20" y="20" width={FLOOR_FOOTPRINT.width - 40} height={FLOOR_FOOTPRINT.height - 40} rx="16" fill="#0F1B3A" fillOpacity="0.65" stroke="#2B4882" strokeWidth="1.5" />

                {miniMapNodes.map((n) => {
                  const closed = isLiftClosed(n);
                  const active = n.id === selectedNodeId;
                  return (
                    <g
                      key={n.id}
                      role="button"
                      tabIndex={0}
                      className="cursor-pointer"
                      onClick={() => {
                        onSelect(n.id);
                        onClose();
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelect(n.id);
                          onClose();
                        }
                      }}
                    >
                      <circle
                        cx={n.localPos.x}
                        cy={n.localPos.y}
                        r={active ? 16 : 11}
                        fill={closed ? '#EF4444' : active ? (isStart ? '#22D3EE' : '#8B5CF6') : '#1E3A8A'}
                        stroke={closed ? '#FCA5A5' : '#FFFFFF'}
                        strokeWidth={active ? 2.5 : 1.5}
                      />
                      <text
                        x={n.localPos.x}
                        y={n.localPos.y + 26}
                        textAnchor="middle"
                        fontSize="12"
                        fontWeight="700"
                        fill="#E6EEFA"
                      >
                        {n.shortName}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}

          {filteredNodes.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#8FA3C9]">
              No locations match &ldquo;{search}&rdquo;.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {filteredNodes.map((node) => {
                const closed = isLiftClosed(node);
                const selected = node.id === selectedNodeId;
                const floorBadge = node.floor === 0 ? 'G' : node.floor === 1 ? 'L1' : 'L2';

                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => {
                      onSelect(node.id);
                      onClose();
                    }}
                    className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition hover:-translate-y-0.5 hover:shadow-[0_0_22px_rgba(34,211,238,0.18)] ${
                      selected
                        ? isStart
                          ? 'border-cyan-400 ring-2 ring-cyan-400/35'
                          : 'border-violet-400 ring-2 ring-violet-400/35'
                        : 'border-[#22345E] bg-[#0D1730] hover:border-cyan-400/50'
                    }`}
                  >
                    <div className="relative h-20 w-full overflow-hidden border-b border-[#22345E]">
                      <FacilityIllustration category={node.category} isLiftClosed={closed} />
                      <div className="pointer-events-none absolute inset-0 bg-[#060B18]/18" />
                      <span className="absolute top-1.5 left-1.5 rounded-full bg-[#060B18]/90 px-2 py-0.5 font-mono text-[9.5px] font-extrabold text-cyan-200 ring-1 ring-cyan-400/30">
                        {floorBadge}
                      </span>
                      <span
                        className={`absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                          closed
                            ? 'bg-red-600 text-white'
                            : 'bg-cyan-500/90 text-[#060B18]'
                        }`}
                      >
                        {closed ? <Ban className="h-2.5 w-2.5" /> : <CheckCircle2 className="h-2.5 w-2.5" />}
                        {closed ? 'CLOSED' : 'OPEN'}
                      </span>
                    </div>

                    <div className="p-2.5">
                      <p className="font-display truncate text-xs font-bold text-white">
                        {node.shortName}
                      </p>
                      <p className="mt-0.5 truncate text-[10px] text-[#8FA3C9]">
                        {FLOOR_META[node.floor].label} · {node.zone}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
