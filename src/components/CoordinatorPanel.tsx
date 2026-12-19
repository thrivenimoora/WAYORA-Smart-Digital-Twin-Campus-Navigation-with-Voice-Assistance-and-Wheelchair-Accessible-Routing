import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Ban,
  CheckCircle2,
  Clock,
  DoorOpen,
  HelpCircle,
  Lock,
  RotateCcw,
  Route,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { FLOOR_META } from '../data/campusGraph';
import { formatExpiryRelative, getEdgeStatusMeta } from '../services/coordinator';
import type { EdgeUpdatePayload } from '../services/coordinator';
import type {
  AccessibilityStatus,
  AvailabilityStatus,
  CampusEdge,
  CampusGraph,
  CampusNode,
  ConnectionType,
} from '../types/campus';
import { ConfirmDialog } from './ConfirmDialog';

interface CoordinatorPanelProps {
  graph: CampusGraph;
  stats: {
    totalConnections: number;
    openStepFree: number;
    closed: number;
    unknown: number;
    operationalLifts: number;
    totalLifts: number;
    modifiedCount: number;
  };
  affected: { unreachable: CampusNode[]; rerouted: CampusNode[] };
  onUpdateEdge: (payload: EdgeUpdatePayload) => void;
  onRestoreEdge: (edgeId: string) => void;
  onResetAll: () => void;
  onViewMap: () => void;
}

interface EditModalState {
  edge: CampusEdge;
  availabilityStatus: AvailabilityStatus;
  accessibilityStatus: AccessibilityStatus;
  closureReason: string;
  expiryPreset: 'none' | '1m' | '15m' | '1h' | '2h' | 'custom';
  customExpiry: string;
}

function buildExpiryIso(
  preset: EditModalState['expiryPreset'],
  customExpiry: string,
): string | undefined {
  const now = Date.now();
  if (preset === 'none') return undefined;
  if (preset === '1m') return new Date(now + 60 * 1000).toISOString();
  if (preset === '15m') return new Date(now + 15 * 60 * 1000).toISOString();
  if (preset === '1h') return new Date(now + 60 * 60 * 1000).toISOString();
  if (preset === '2h') return new Date(now + 2 * 60 * 60 * 1000).toISOString();
  if (preset === 'custom' && customExpiry) {
    const parsed = Date.parse(customExpiry);
    return Number.isNaN(parsed) ? undefined : new Date(parsed).toISOString();
  }
  return undefined;
}

export function CoordinatorPanel({
  graph,
  stats,
  affected,
  onUpdateEdge,
  onRestoreEdge,
  onResetAll,
  onViewMap,
}: CoordinatorPanelProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ConnectionType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'modified' | 'open' | 'closed' | 'unknown'>('all');
  const [editModal, setEditModal] = useState<EditModalState | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [pendingRestoreEdge, setPendingRestoreEdge] = useState<CampusEdge | null>(null);

  const nodeMap = useMemo(
    () => new Map(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  const formatEndpoint = (id: string) => {
    const node = nodeMap.get(id);
    if (!node) return id;
    return `${node.shortName} (${FLOOR_META[node.floor].label})`;
  };

  const liftEdges = useMemo(() => graph.edges.filter((e) => e.connectionType === 'lift'), [graph.edges]);
  const entranceEdges = useMemo(() => graph.edges.filter((e) => e.connectionType === 'entrance'), [graph.edges]);
  const corridorEdges = useMemo(
    () => graph.edges.filter((e) => e.connectionType === 'corridor' || e.connectionType === 'ramp'),
    [graph.edges],
  );

  const openEntrances = entranceEdges.filter((e) => e.availabilityStatus === 'open').length;
  const openCorridors = corridorEdges.filter(
    (e) => e.availabilityStatus === 'open' && e.accessibilityStatus === 'verified-step-free',
  ).length;

  const filteredEdges = useMemo(() => {
    const q = search.trim().toLowerCase();
    return graph.edges.filter((edge) => {
      if (typeFilter !== 'all' && edge.connectionType !== typeFilter) return false;
      if (statusFilter === 'modified' && !edge.isModified) return false;
      if (statusFilter === 'closed' && edge.availabilityStatus !== 'closed') return false;
      if (
        statusFilter === 'unknown' &&
        !(edge.availabilityStatus === 'open' && edge.accessibilityStatus === 'unknown')
      ) {
        return false;
      }
      if (
        statusFilter === 'open' &&
        !(edge.availabilityStatus === 'open' && edge.accessibilityStatus === 'verified-step-free')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        edge.name.toLowerCase().includes(q) ||
        edge.connectionType.toLowerCase().includes(q) ||
        formatEndpoint(edge.source).toLowerCase().includes(q) ||
        formatEndpoint(edge.destination).toLowerCase().includes(q) ||
        (edge.closureReason ?? '').toLowerCase().includes(q)
      );
    });
  }, [graph.edges, search, typeFilter, statusFilter, nodeMap]);

  const openEditModal = (
    edge: CampusEdge,
    availabilityStatus: AvailabilityStatus,
    accessibilityStatus: AccessibilityStatus,
  ) => {
    setEditModal({
      edge,
      availabilityStatus,
      accessibilityStatus,
      closureReason:
        edge.closureReason ??
        (availabilityStatus === 'closed'
          ? 'Scheduled maintenance'
          : accessibilityStatus === 'unknown'
            ? 'Pending accessibility inspection'
            : ''),
      expiryPreset: availabilityStatus === 'closed' ? '1h' : 'none',
      customExpiry: '',
    });
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editModal) return;
    onUpdateEdge({
      edgeId: editModal.edge.id,
      availabilityStatus: editModal.availabilityStatus,
      accessibilityStatus: editModal.accessibilityStatus,
      closureReason:
        editModal.availabilityStatus === 'open' &&
        editModal.accessibilityStatus === 'verified-step-free'
          ? undefined
          : editModal.closureReason,
      expiresAt: buildExpiryIso(editModal.expiryPreset, editModal.customExpiry),
    });
    setEditModal(null);
  };

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#22345E]/85 bg-gradient-to-br from-[#0F2147]/90 via-[#0A1226]/90 to-[#1B133A]/85 p-5 shadow-[0_14px_40px_rgba(2,6,23,0.65)] backdrop-blur-xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/12 px-2.5 py-0.5 font-mono text-[10px] font-bold text-cyan-200 uppercase">
              <SlidersHorizontal className="h-3 w-3" />
              Digital Twin Telemetry & Control
            </span>
            <h1 className="font-display mt-2 text-2xl font-extrabold text-white">
              Live Facility Status & Closures
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-[#A4B8DC]">
              Update lifts, ramps, entrances, or corridors. Changes modify the real Dijkstra graph, persist in LocalStorage, and recalculate active navigation immediately.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onViewMap}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-xs font-bold text-white shadow-[0_0_18px_rgba(34,211,238,0.28)]"
            >
              <Route className="h-4 w-4" />
              Back to Campus Twin
            </button>
            <button
              type="button"
              disabled={stats.modifiedCount === 0}
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2A3F73] bg-[#060B18]/80 px-4 py-2 text-xs font-semibold text-[#C7D4EC] hover:border-red-400/50 hover:bg-red-950/40 hover:text-red-200 disabled:opacity-40"
            >
              <RotateCcw className="h-4 w-4" />
              Reset Baseline
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-[#22345E] bg-[#060B18]/75 p-3.5">
            <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-cyan-300 uppercase">
              <ArrowUpDown className="h-3.5 w-3.5" /> Lifts Open
            </p>
            <p className="font-mono mt-1 text-2xl font-extrabold text-white tabular-nums">
              {stats.operationalLifts}/{stats.totalLifts}
            </p>
          </div>
          <div className="rounded-xl border border-[#22345E] bg-[#060B18]/75 p-3.5">
            <p className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-blue-300 uppercase">
              <DoorOpen className="h-3.5 w-3.5" /> Entrances
            </p>
            <p className="font-mono mt-1 text-2xl font-extrabold text-cyan-300 tabular-nums">
              {openEntrances}/{entranceEdges.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#22345E] bg-[#060B18]/75 p-3.5">
            <p className="font-mono text-[10px] font-bold text-violet-300 uppercase">Corridors & Ramps</p>
            <p className="font-mono mt-1 text-2xl font-extrabold text-white tabular-nums">
              {openCorridors}/{corridorEdges.length}
            </p>
          </div>
          <div className="rounded-xl border border-[#22345E] bg-[#060B18]/75 p-3.5">
            <p className="font-mono text-[10px] font-bold text-red-300 uppercase">Active Closures</p>
            <p className={`font-mono mt-1 text-2xl font-extrabold tabular-nums ${stats.closed > 0 ? 'text-red-400' : 'text-cyan-300'}`}>
              {stats.closed}
            </p>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {liftEdges.map((lift) => {
          const isOpen = lift.availabilityStatus === 'open';
          const expiry = formatExpiryRelative(lift.expiresAt);
          return (
            <div
              key={lift.id}
              className={`flex flex-col justify-between rounded-2xl border p-4 backdrop-blur-xl ${
                isOpen ? 'border-[#22345E] bg-[#0A1226]/82' : 'border-red-400/45 bg-red-950/35 shadow-[0_0_24px_rgba(239,68,68,0.14)]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold text-white">{lift.name}</span>
                  <span className={`rounded-full px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase ${isOpen ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/35' : 'bg-red-600 text-white'}`}>
                    {isOpen ? 'OPEN' : 'CLOSED'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#8FA3C9]">
                  {formatEndpoint(lift.source)} ↔ {formatEndpoint(lift.destination)}
                </p>
                {lift.closureReason && <p className="mt-1 text-xs text-red-200">{lift.closureReason}</p>}
                {expiry && (
                  <p className="mt-1 inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-amber-300">
                    <Clock className="h-3 w-3" /> {expiry}
                  </p>
                )}
              </div>
              <div className="mt-3">
                {isOpen ? (
                  <button
                    type="button"
                    onClick={() => openEditModal(lift, 'closed', 'verified-step-free')}
                    className="w-full rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-red-500/25"
                  >
                    Close Lift…
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateEdge({
                        edgeId: lift.id,
                        availabilityStatus: 'open',
                        accessibilityStatus: 'verified-step-free',
                        closureReason: undefined,
                        expiresAt: undefined,
                      })
                    }
                    className="w-full rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    Restore Open
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {(affected.unreachable.length > 0 || affected.rerouted.length > 0) && (
        <section className="rounded-2xl border border-amber-400/35 bg-amber-950/30 p-4 backdrop-blur-xl">
          <p className="flex items-center gap-2 text-xs font-bold text-amber-200 uppercase">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            Affected Destinations from Main Entrance
          </p>
          <div className="mt-2.5 grid grid-cols-1 gap-3 md:grid-cols-2">
            {affected.unreachable.length > 0 && (
              <div className="rounded-xl border border-red-400/30 bg-red-950/35 p-3">
                <p className="font-mono text-[10px] font-bold text-red-300 uppercase">
                  Unreachable ({affected.unreachable.length})
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {affected.unreachable.map((n) => (
                    <span key={n.id} className="rounded bg-red-500/20 px-2 py-0.5 text-[11px] font-semibold text-red-100">
                      {n.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {affected.rerouted.length > 0 && (
              <div className="rounded-xl border border-amber-400/30 bg-amber-950/30 p-3">
                <p className="font-mono text-[10px] font-bold text-amber-300 uppercase">
                  Rerouted via Detour ({affected.rerouted.length})
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {affected.rerouted.map((n) => (
                    <span key={n.id} className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-100">
                      {n.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-[#22345E]/85 bg-[#0A1226]/82 shadow-[0_14px_40px_rgba(2,6,23,0.65)] backdrop-blur-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#22345E] bg-[#080F22]/90 p-4">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-cyan-300" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search lifts, corridors, rooms, or reasons…"
              className="w-full rounded-xl border border-[#2A3F73] bg-[#060B18] py-2 pr-4 pl-10 text-sm text-white placeholder:text-[#6B7FA6] focus:border-cyan-400"
            />
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | ConnectionType)}
              className="rounded-xl border border-[#2A3F73] bg-[#060B18] px-3 py-2 text-xs font-semibold text-[#C7D4EC]"
            >
              <option value="all">All Types</option>
              <option value="lift">Lifts</option>
              <option value="ramp">Ramps</option>
              <option value="corridor">Corridors</option>
              <option value="entrance">Entrances</option>
              <option value="stairs">Stairs</option>
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'modified' | 'open' | 'closed' | 'unknown')}
              className="rounded-xl border border-[#2A3F73] bg-[#060B18] px-3 py-2 text-xs font-semibold text-[#C7D4EC]"
            >
              <option value="all">All Statuses</option>
              <option value="modified">Modified ({stats.modifiedCount})</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
              <option value="unknown">Unknown</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#22345E] bg-[#060B18] font-mono text-[10px] font-bold tracking-widest text-[#8FA3C9] uppercase">
                <th className="px-5 py-3">Connection</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Distance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Reason / Expiry</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#18284B]">
              {filteredEdges.map((edge) => {
                const statusMeta = getEdgeStatusMeta(edge);
                const isStairs = edge.connectionType === 'stairs';
                const expiry = formatExpiryRelative(edge.expiresAt);
                const badgeClass =
                  statusMeta.tone === 'emerald'
                    ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35'
                    : statusMeta.tone === 'crimson'
                      ? 'bg-red-500/20 text-red-200 border-red-400/40'
                      : statusMeta.tone === 'slate'
                        ? 'bg-slate-500/20 text-slate-200 border-slate-400/35'
                        : 'bg-amber-500/15 text-amber-200 border-amber-400/35';

                return (
                  <tr key={edge.id} className="hover:bg-[#101C3A]">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-display font-bold text-white">{edge.name}</span>
                        {edge.isModified && (
                          <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-amber-300 uppercase">
                            Modified
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#8FA3C9]">
                        {formatEndpoint(edge.source)} ↔ {formatEndpoint(edge.destination)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md border border-[#22345E] bg-[#060B18] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#C7D4EC] capitalize">
                        {edge.connectionType}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-[#C7D4EC] tabular-nums">
                      {edge.distance} m
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}>
                        {statusMeta.tone === 'emerald' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : statusMeta.tone === 'crimson' ? (
                          <Ban className="h-3.5 w-3.5" />
                        ) : statusMeta.tone === 'slate' ? (
                          <HelpCircle className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                        {statusMeta.label}
                      </span>
                    </td>
                    <td className="max-w-[230px] px-4 py-3 text-xs text-[#A4B8DC]">
                      {edge.closureReason || '—'}
                      {expiry && (
                        <span className="mt-0.5 block font-mono text-[10.5px] font-semibold text-amber-300">
                          {expiry}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {isStairs ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-950/35 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                          <Lock className="h-3 w-3" />
                          Safety-locked
                        </span>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateEdge({
                                edgeId: edge.id,
                                availabilityStatus: 'open',
                                accessibilityStatus: 'verified-step-free',
                                closureReason: undefined,
                                expiresAt: undefined,
                              })
                            }
                            disabled={
                              edge.availabilityStatus === 'open' &&
                              edge.accessibilityStatus === 'verified-step-free' &&
                              !edge.expiresAt
                            }
                            className="rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-xs font-semibold text-cyan-200 disabled:opacity-35"
                          >
                            Open
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(edge, 'closed', 'verified-step-free')}
                            className="rounded-lg border border-red-400/35 bg-red-500/15 px-2.5 py-1 text-xs font-semibold text-red-200"
                          >
                            Close…
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(edge, 'open', 'unknown')}
                            className="rounded-lg border border-slate-400/35 bg-slate-500/15 px-2.5 py-1 text-xs font-semibold text-slate-200"
                          >
                            Unknown…
                          </button>
                          {edge.isModified && (
                            <button
                              type="button"
                              onClick={() => setPendingRestoreEdge(edge)}
                              aria-label={`Restore ${edge.name}`}
                              className="rounded-lg border border-[#2A3F73] bg-[#060B18] p-1 text-[#C7D4EC] hover:bg-[#17284F]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {editModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#03060F]/72 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditModal(null);
          }}
        >
          <form onSubmit={handleSaveModal} className="animate-toast-in w-full max-w-md rounded-2xl border border-[#2A3F73] bg-[#0A1226] p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-[10px] font-bold text-cyan-300 uppercase">
                  {editModal.availabilityStatus === 'closed' ? 'Close Connection' : 'Mark Unknown'}
                </p>
                <h2 className="font-display mt-0.5 text-lg font-extrabold text-white">
                  {editModal.edge.name}
                </h2>
              </div>
              <button type="button" onClick={() => setEditModal(null)} className="rounded-lg p-1 text-[#8FA3C9] hover:bg-white/10">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3.5">
              <div>
                <label htmlFor="reason-input" className="mb-1 block text-xs font-bold text-[#E6EEFA]">Reason</label>
                <textarea
                  id="reason-input"
                  rows={2}
                  required
                  value={editModal.closureReason}
                  onChange={(e) => setEditModal({ ...editModal, closureReason: e.target.value })}
                  className="w-full rounded-xl border border-[#2A3F73] bg-[#060B18] px-3 py-2 text-sm text-white focus:border-cyan-400"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: '1m', label: '1 min (test)' },
                    { id: '15m', label: '15 min' },
                    { id: '1h', label: '1 hour' },
                    { id: '2h', label: '2 hours' },
                    { id: 'none', label: 'Until cleared' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setEditModal({ ...editModal, expiryPreset: opt.id })}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                      editModal.expiryPreset === opt.id
                        ? 'border-cyan-400/65 bg-cyan-500/20 text-cyan-200'
                        : 'border-[#2A3F73] bg-[#060B18] text-[#A4B8DC]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditModal(null)} className="rounded-xl border border-[#2A3F73] px-4 py-2 text-xs font-semibold text-[#C7D4EC]">
                Cancel
              </button>
              <button
                type="submit"
                className={`rounded-xl px-4 py-2 text-xs font-bold text-white ${
                  editModal.availabilityStatus === 'closed' ? 'bg-red-600 hover:bg-red-500' : 'bg-slate-600 hover:bg-slate-500'
                }`}
              >
                {editModal.availabilityStatus === 'closed' ? 'Confirm Closure' : 'Mark Unknown'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingRestoreEdge)}
        title={`Restore ${pendingRestoreEdge?.name ?? 'connection'}?`}
        description="Removes this override and returns the connection to its verified baseline state."
        confirmLabel="Restore Baseline"
        onCancel={() => setPendingRestoreEdge(null)}
        onConfirm={() => {
          if (pendingRestoreEdge) onRestoreEdge(pendingRestoreEdge.id);
          setPendingRestoreEdge(null);
        }}
      />
      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset all facility overrides?"
        description={`Clears all ${stats.modifiedCount} active update(s) from LocalStorage and restores the campus baseline.`}
        confirmLabel="Reset All"
        tone="danger"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          onResetAll();
          setConfirmResetOpen(false);
        }}
      />
    </div>
  );
}
