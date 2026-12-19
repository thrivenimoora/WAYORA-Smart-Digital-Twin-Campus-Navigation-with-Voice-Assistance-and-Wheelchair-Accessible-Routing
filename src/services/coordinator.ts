import { findAccessibleRoute } from '../engine/routing';
import type {
  AccessibilityStatus,
  AvailabilityStatus,
  CampusEdge,
  CampusGraph,
  CampusNode,
  EdgeOverride,
  OverrideMap,
} from '../types/campus';

export interface EdgeUpdatePayload {
  edgeId: string;
  availabilityStatus: AvailabilityStatus;
  accessibilityStatus: AccessibilityStatus;
  closureReason?: string;
  expiresAt?: string;
}

/**
 * Pure helper to update or create an override for a single edge.
 * If the resulting status matches baseline identically and has no reason/expiry,
 * the override is cleared cleanly.
 */
export function setEdgeOverride(
  baselineGraph: CampusGraph,
  currentOverrides: OverrideMap,
  payload: EdgeUpdatePayload,
  now: Date = new Date(),
): OverrideMap {
  const baseEdge = baselineGraph.edges.find((e) => e.id === payload.edgeId);
  if (!baseEdge) return currentOverrides;

  // Hard rule: never allow stairs to become step-free
  const safeAccessibility: AccessibilityStatus =
    baseEdge.connectionType === 'stairs'
      ? 'not-accessible'
      : payload.accessibilityStatus;

  const trimmedReason = payload.closureReason?.trim() || undefined;
  const trimmedExpiry =
    payload.expiresAt && !Number.isNaN(Date.parse(payload.expiresAt))
      ? new Date(Date.parse(payload.expiresAt)).toISOString()
      : undefined;

  const matchesBaseline =
    baseEdge.availabilityStatus === payload.availabilityStatus &&
    baseEdge.accessibilityStatus === safeAccessibility &&
    trimmedReason === baseEdge.closureReason &&
    !trimmedExpiry;

  const next = { ...currentOverrides };

  if (matchesBaseline) {
    delete next[payload.edgeId];
    return next;
  }

  const override: EdgeOverride = {
    edgeId: payload.edgeId,
    availabilityStatus: payload.availabilityStatus,
    accessibilityStatus: safeAccessibility,
    closureReason: trimmedReason,
    expiresAt: trimmedExpiry,
    updatedAt: now.toISOString(),
  };

  next[payload.edgeId] = override;
  return next;
}

export function restoreEdgeToBaseline(
  currentOverrides: OverrideMap,
  edgeId: string,
): OverrideMap {
  if (!(edgeId in currentOverrides)) return currentOverrides;
  const next = { ...currentOverrides };
  delete next[edgeId];
  return next;
}

export function resetAllOverrides(): OverrideMap {
  return {};
}

export function computeCampusStats(graph: CampusGraph) {
  const routableConnections = graph.edges.filter((e) => e.connectionType !== 'stairs');
  const openStepFree = routableConnections.filter(
    (e) => e.availabilityStatus === 'open' && e.accessibilityStatus === 'verified-step-free',
  );
  const closed = routableConnections.filter((e) => e.availabilityStatus === 'closed');
  const unknown = routableConnections.filter(
    (e) => e.availabilityStatus === 'open' && e.accessibilityStatus === 'unknown',
  );
  const lifts = graph.edges.filter((e) => e.connectionType === 'lift');
  const operationalLifts = lifts.filter(
    (e) => e.availabilityStatus === 'open' && e.accessibilityStatus === 'verified-step-free',
  );
  const stairs = graph.edges.filter((e) => e.connectionType === 'stairs');
  const modified = graph.edges.filter((e) => e.isModified);

  return {
    totalNodes: graph.nodes.length,
    totalConnections: graph.edges.length,
    routableConnections: routableConnections.length,
    openStepFree: openStepFree.length,
    closed: closed.length,
    unknown: unknown.length,
    totalLifts: lifts.length,
    operationalLifts: operationalLifts.length,
    stairsExcluded: stairs.length,
    modifiedCount: modified.length,
  };
}

export function formatExpiryRelative(expiresAt: string | undefined, now: Date = new Date()): string | null {
  if (!expiresAt) return null;
  const ms = Date.parse(expiresAt) - now.getTime();
  if (Number.isNaN(ms)) return null;
  if (ms <= 0) return 'Expired';
  const totalMinutes = Math.ceil(ms / 60000);
  if (totalMinutes < 60) return `Expires in ${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `Expires in ${hours}h ${mins}m` : `Expires in ${hours}h`;
}

export function getEdgeStatusMeta(edge: CampusEdge): {
  label: string;
  tone: 'emerald' | 'crimson' | 'slate' | 'amber';
} {
  if (edge.connectionType === 'stairs' || edge.accessibilityStatus === 'not-accessible') {
    return { label: 'Stairs · No Step-Free', tone: 'amber' };
  }
  if (edge.availabilityStatus === 'closed') {
    return { label: 'Closed', tone: 'crimson' };
  }
  if (edge.accessibilityStatus === 'unknown') {
    return { label: 'Unknown', tone: 'slate' };
  }
  return { label: 'Open', tone: 'emerald' };
}

/**
 * Computes which destinations from a given origin are newly unreachable
 * or forced onto a longer detour under the current graph vs baseline.
 */
export function computeAffectedDestinations(
  baselineGraph: CampusGraph,
  liveGraph: CampusGraph,
  originId = 'main-entrance',
): { unreachable: CampusNode[]; rerouted: CampusNode[] } {
  const unreachable: CampusNode[] = [];
  const rerouted: CampusNode[] = [];

  for (const node of liveGraph.nodes) {
    if (!node.isSelectableDestination || node.id === originId) continue;
    const baseRoute = findAccessibleRoute(baselineGraph, originId, node.id);
    const liveRoute = findAccessibleRoute(liveGraph, originId, node.id);
    if (baseRoute.accessibilityVerified && liveRoute.status === 'no-route') {
      unreachable.push(node);
    } else if (
      baseRoute.accessibilityVerified &&
      liveRoute.status === 'verified-with-closures' &&
      liveRoute.totalDistance > baseRoute.totalDistance
    ) {
      rerouted.push(node);
    }
  }

  return { unreachable, rerouted };
}

/**
 * Returns all selectable destinations on `origin.floor` that remain
 * verified step-free reachable from `originId`.
 */
export function getAccessibleDestinationsOnCurrentFloor(
  graph: CampusGraph,
  originId: string,
): CampusNode[] {
  const origin = graph.nodes.find((n) => n.id === originId);
  if (!origin) return [];
  return graph.nodes.filter((node) => {
    if (!node.isSelectableDestination || node.id === originId) return false;
    if (node.floor !== origin.floor) return false;
    const res = findAccessibleRoute(graph, originId, node.id);
    return res.status === 'verified' || res.status === 'verified-with-closures';
  });
}
