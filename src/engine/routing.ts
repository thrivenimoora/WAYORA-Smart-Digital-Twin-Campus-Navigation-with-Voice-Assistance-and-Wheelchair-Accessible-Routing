import type {
  BlockerInfo,
  CampusEdge,
  CampusGraph,
  CampusNode,
  DirectionIcon,
  RouteOption,
  RouteResult,
  RouteStep,
} from '../types/campus';
import {
  getEdgeExclusionReason,
  isEdgeAccessible,
  validateRouteEdges,
} from './accessibility';

interface AdjacencyEntry {
  edge: CampusEdge;
  neighborId: string;
}

interface ShortestPathResult {
  nodeIds: string[];
  edges: CampusEdge[];
  totalDistance: number;
}

/**
 * Conservative step-free wheelchair rolling speed (meters per minute).
 * ~1.0 m/s = 60 m/min accounts comfortably for doors, lifts, and turns.
 */
const WHEELCHAIR_SPEED_MPM = 58;
const LIFT_WAIT_MINUTES = 0.6;

/**
 * Builds an undirected adjacency map from the graph edges.
 */
function buildAdjacency(
  edges: CampusEdge[],
  predicate: (edge: CampusEdge) => boolean,
): Map<string, AdjacencyEntry[]> {
  const adj = new Map<string, AdjacencyEntry[]>();

  const push = (from: string, to: string, edge: CampusEdge) => {
    const list = adj.get(from) ?? [];
    list.push({ edge, neighborId: to });
    adj.set(from, list);
  };

  for (const edge of edges) {
    if (!predicate(edge)) continue;
    push(edge.source, edge.destination, edge);
    push(edge.destination, edge.source, edge);
  }

  return adj;
}

/**
 * Standard Dijkstra's shortest-path algorithm over a strictly filtered graph.
 */
function runDijkstra(
  adj: Map<string, AdjacencyEntry[]>,
  originId: string,
  destinationId: string,
  blockedEdgeIds?: Set<string>,
): ShortestPathResult | null {
  if (originId === destinationId) {
    return { nodeIds: [originId], edges: [], totalDistance: 0 };
  }

  const distances = new Map<string, number>();
  const previous = new Map<string, { nodeId: string; edge: CampusEdge }>();
  const visited = new Set<string>();
  const queue: Array<{ nodeId: string; dist: number }> = [{ nodeId: originId, dist: 0 }];
  distances.set(originId, 0);

  while (queue.length > 0) {
    // Select unvisited node with smallest tentative distance
    let bestIdx = 0;
    for (let i = 1; i < queue.length; i += 1) {
      if (queue[i].dist < queue[bestIdx].dist) {
        bestIdx = i;
      }
    }
    const current = queue.splice(bestIdx, 1)[0];

    if (visited.has(current.nodeId)) continue;
    visited.add(current.nodeId);

    if (current.nodeId === destinationId) {
      break;
    }

    const neighbors = adj.get(current.nodeId) ?? [];
    for (const { edge, neighborId } of neighbors) {
      if (visited.has(neighborId)) continue;
      if (blockedEdgeIds?.has(edge.id)) continue;

      const candidate = current.dist + edge.distance;
      const existing = distances.get(neighborId);
      if (existing === undefined || candidate < existing) {
        distances.set(neighborId, candidate);
        previous.set(neighborId, { nodeId: current.nodeId, edge });
        queue.push({ nodeId: neighborId, dist: candidate });
      }
    }
  }

  const finalDistance = distances.get(destinationId);
  if (finalDistance === undefined) return null;

  const nodeIds: string[] = [];
  const edges: CampusEdge[] = [];
  let cursor = destinationId;

  while (cursor !== originId) {
    nodeIds.unshift(cursor);
    const step = previous.get(cursor);
    if (!step) return null;
    edges.unshift(step.edge);
    cursor = step.nodeId;
  }
  nodeIds.unshift(originId);

  return {
    nodeIds,
    edges,
    totalDistance: finalDistance,
  };
}

/**
 * Estimates total step-free journey duration in whole minutes (minimum 1).
 */
export function estimateTravelMinutes(distance: number, liftCount: number): number {
  if (distance <= 0) return 0;
  const raw = distance / WHEELCHAIR_SPEED_MPM + liftCount * LIFT_WAIT_MINUTES;
  return Math.max(1, Math.round(raw));
}

/**
 * Determines relative turn direction between two consecutive segments on the SVG plane.
 */
function getTurnDirection(
  prev: { x: number; y: number },
  curr: { x: number; y: number },
  next: { x: number; y: number },
): 'straight' | 'turn-left' | 'turn-right' {
  const v1x = curr.x - prev.x;
  const v1y = curr.y - prev.y;
  const v2x = next.x - curr.x;
  const v2y = next.y - curr.y;

  const mag1 = Math.hypot(v1x, v1y);
  const mag2 = Math.hypot(v2x, v2y);
  if (mag1 < 1 || mag2 < 1) return 'straight';

  const dot = (v1x * v2x + v1y * v2y) / (mag1 * mag2);
  if (dot > 0.72) return 'straight';

  // In SVG coordinates (y downward), positive cross product means turning right
  const cross = v1x * v2y - v1y * v2x;
  return cross >= 0 ? 'turn-right' : 'turn-left';
}

/**
 * Generates plain-language, step-by-step accessible directions for a verified path.
 */
function buildRouteSteps(
  nodes: CampusNode[],
  edges: CampusEdge[],
): { steps: RouteStep[]; turnCount: number; liftUsage: string[]; rampCount: number } {
  if (nodes.length === 0) {
    return { steps: [], turnCount: 0, liftUsage: [], rampCount: 0 };
  }

  const steps: RouteStep[] = [
    {
      id: `step-start-${nodes[0].id}`,
      fromNodeId: nodes[0].id,
      toNodeId: nodes[0].id,
      instruction: `Start at ${nodes[0].name}`,
      detail: `${nodes[0].floor === 2 ? 'Level 2' : nodes[0].floor === 1 ? 'Level 1' : 'Ground Floor'} · ${nodes[0].zone}`,
      distance: 0,
      icon: 'start',
      floor: nodes[0].floor,
    },
  ];

  let turnCount = 0;
  let rampCount = 0;
  const liftUsage: string[] = [];

  for (let i = 0; i < edges.length; i += 1) {
    const edge = edges[i];
    const fromNode = nodes[i];
    const toNode = nodes[i + 1];

    let icon: DirectionIcon = 'straight';
    let instruction = `Continue via ${edge.name} to ${toNode.name}`;
    let detail = edge.accessibilityNote ?? 'Verified step-free level connection';

    if (edge.connectionType === 'lift') {
      icon = 'lift';
      const targetFloorLabel =
        toNode.floor === 2
          ? 'Level 2 (Second Floor)'
          : toNode.floor === 1
            ? 'Level 1 (First Floor)'
            : 'Ground Floor';
      instruction = `Take ${edge.name} to ${targetFloorLabel}`;
      detail = `${edge.accessibilityNote ?? 'Wheelchair-accessible lift'} · Exit at ${toNode.name}`;
      if (!liftUsage.includes(edge.name)) {
        liftUsage.push(edge.name);
      }
    } else if (edge.connectionType === 'ramp') {
      icon = 'ramp';
      rampCount += 1;
      instruction = `Take the accessible ramp (${edge.name}) to ${toNode.name}`;
      detail = edge.accessibilityNote ?? 'Verified step-free ramp';
    } else if (edge.connectionType === 'entrance') {
      icon = 'door';
      instruction = `Pass through ${edge.name} to ${toNode.name}`;
      detail = edge.accessibilityNote ?? 'Step-free accessible doorway';
    } else if (i > 0 && edges[i - 1].connectionType !== 'lift' && fromNode.floor === toNode.floor) {
      const turn = getTurnDirection(
        nodes[i - 1].position,
        fromNode.position,
        toNode.position,
      );
      if (turn === 'turn-left') {
        icon = 'turn-left';
        turnCount += 1;
        instruction = `Turn left onto ${edge.name} toward ${toNode.name}`;
      } else if (turn === 'turn-right') {
        icon = 'turn-right';
        turnCount += 1;
        instruction = `Turn right onto ${edge.name} toward ${toNode.name}`;
      }
    }

    steps.push({
      id: `step-${i}-${edge.id}`,
      edgeId: edge.id,
      fromNodeId: fromNode.id,
      toNodeId: toNode.id,
      instruction,
      detail,
      distance: edge.distance,
      connectionType: edge.connectionType,
      icon,
      floor: fromNode.floor,
    });
  }

  const finalNode = nodes[nodes.length - 1];
  steps.push({
    id: `step-arrive-${finalNode.id}`,
    fromNodeId: finalNode.id,
    toNodeId: finalNode.id,
    instruction: `Arrive at ${finalNode.name}`,
    detail: `${finalNode.floor === 2 ? 'Level 2' : finalNode.floor === 1 ? 'Level 1' : 'Ground Floor'} · ${finalNode.description}`,
    distance: 0,
    icon: 'arrive',
    floor: finalNode.floor,
  });

  return { steps, turnCount, liftUsage, rampCount };
}

/**
 * Generates a concise human-readable label describing the signature feature of a route.
 */
function describeRoute(edges: CampusEdge[], liftUsage: string[]): string {
  const hasEastFoyerRamp = edges.some((e) => e.id === 'e-reception-east-ramp');
  const hasAtrium = edges.some((e) => e.id === 'e-reception-atrium');
  const hasSouthGarden = edges.some((e) => e.id === 'e-main-west-ramp');
  const hasBridgeLibrary = edges.some((e) => e.id === 'e-bridge-library-1');
  const hasLibraryWestRamp = edges.some((e) => e.id === 'e-lounge-library-1');

  if (liftUsage.length > 0) {
    const liftLabel = liftUsage.join(' & ');
    if (hasBridgeLibrary && hasEastFoyerRamp) return `Via ${liftLabel} & Central Bridge`;
    if (hasLibraryWestRamp) return `Via ${liftLabel} & Design Wing`;
    if (hasEastFoyerRamp) return `Via ${liftLabel} & East Foyer Ramp`;
    if (hasSouthGarden) return `Via ${liftLabel} & South Garden Ramp`;
    if (hasAtrium) return `Via ${liftLabel} & Central Atrium`;
    return `Via ${liftLabel}`;
  }

  if (hasEastFoyerRamp) return 'Via East Foyer Ramp';
  if (hasSouthGarden) return 'Via South Garden Ramp';
  if (hasBridgeLibrary) return 'Via Central Bridge';
  if (hasAtrium) return 'Via Central Atrium';
  return 'Step-free level corridor';
}

function buildRouteOption(
  id: string,
  label: string,
  path: ShortestPathResult,
  nodeMap: Map<string, CampusNode>,
  primaryDistance?: number,
): RouteOption | null {
  // Final hard invariant check — NEVER emit an option containing an inaccessible edge
  const validation = validateRouteEdges(path.edges);
  if (!validation.valid) return null;

  const nodes = path.nodeIds
    .map((nodeId) => nodeMap.get(nodeId))
    .filter((n): n is CampusNode => Boolean(n));

  if (nodes.length !== path.nodeIds.length) return null;

  const { steps, turnCount, liftUsage, rampCount } = buildRouteSteps(nodes, path.edges);
  const estimatedMinutes = estimateTravelMinutes(path.totalDistance, liftUsage.length);
  const summary = describeRoute(path.edges, liftUsage);

  let differenceNote: string | undefined;
  if (primaryDistance !== undefined) {
    const delta = path.totalDistance - primaryDistance;
    differenceNote =
      delta === 0
        ? 'Same distance as shortest route'
        : `+${delta} m longer than shortest verified route`;
  }

  return {
    id,
    label,
    summary,
    nodes,
    edges: path.edges,
    totalDistance: path.totalDistance,
    estimatedMinutes,
    turnCount,
    liftUsage,
    rampCount,
    steps,
    accessibilityVerified: true,
    differenceNote,
  };
}

/**
 * Computes up to `maxAlternatives` genuinely distinct verified step-free routes
 * using single-edge blocking diversification (Yen-inspired, fast on campus graphs).
 */
function findAlternativeRoutes(
  adj: Map<string, AdjacencyEntry[]>,
  primary: ShortestPathResult,
  originId: string,
  destinationId: string,
  nodeMap: Map<string, CampusNode>,
  maxTotal = 3,
): RouteOption[] {
  const seenSignatures = new Set<string>([primary.nodeIds.join('->')]);
  const candidates: ShortestPathResult[] = [];

  for (const edge of primary.edges) {
    const blocked = new Set<string>([edge.id]);
    const alt = runDijkstra(adj, originId, destinationId, blocked);
    if (!alt) continue;

    const sig = alt.nodeIds.join('->');
    if (seenSignatures.has(sig)) continue;

    seenSignatures.add(sig);
    candidates.push(alt);
  }

  // Sort strictly by shortest distance, deduplicate very similar lift routes cleanly
  candidates.sort((a, b) => a.totalDistance - b.totalDistance);

  const options: RouteOption[] = [];
  const primaryOption = buildRouteOption('route-primary', 'Recommended Route', primary, nodeMap);
  if (primaryOption) {
    options.push(primaryOption);
  }

  for (const cand of candidates) {
    if (options.length >= maxTotal) break;
    const built = buildRouteOption(
      `route-alt-${options.length}`,
      `Alternative ${options.length}`,
      cand,
      nodeMap,
      primary.totalDistance,
    );
    if (built) {
      options.push(built);
    }
  }

  return options;
}

/**
 * Analyzes which excluded edges explain why a destination is currently unreachable.
 * Flags critical blockers (especially closed lifts/entrances and unverified paths)
 * and explicitly notes stairs that were excluded for wheelchair safety.
 */
function analyzeBlockers(
  graph: CampusGraph,
  origin: CampusNode,
  destination: CampusNode,
): BlockerInfo[] {
  const crossFloor = origin.floor !== destination.floor;

  // Check reachability if we allowed closed or unknown edges (still never recommending them!)
  const relaxedAdj = buildAdjacency(
    graph.edges,
    (edge) => edge.connectionType !== 'stairs' && edge.accessibilityStatus !== 'not-accessible',
  );
  const relaxedPath = runDijkstra(relaxedAdj, origin.id, destination.id);
  const relaxedEdgeIds = new Set(relaxedPath?.edges.map((e) => e.id) ?? []);

  const blockers: BlockerInfo[] = [];

  for (const edge of graph.edges) {
    const exclusion = getEdgeExclusionReason(edge);
    if (!exclusion) continue;

    const isCritical =
      relaxedEdgeIds.has(edge.id) ||
      (crossFloor && edge.connectionType === 'lift') ||
      edge.source === origin.id ||
      edge.destination === origin.id ||
      edge.source === destination.id ||
      edge.destination === destination.id;

    // Keep list focused and meaningful for users
    if (!isCritical && exclusion.reason === 'stairs' && !crossFloor) {
      continue;
    }

    blockers.push({
      edgeId: edge.id,
      edgeName: edge.name,
      connectionType: edge.connectionType,
      reason: exclusion.reason,
      explanation: exclusion.explanation,
      closureReason: edge.closureReason,
      expiresAt: edge.expiresAt,
      isCritical,
    });
  }

  // Sort: critical closed lifts/entrances first, then unknown, then stairs
  const rank = (b: BlockerInfo) => {
    const crit = b.isCritical ? 0 : 10;
    const typeScore = b.reason === 'closed' ? 0 : b.reason === 'unknown' ? 1 : 2;
    const liftScore = b.connectionType === 'lift' ? 0 : 1;
    return crit + typeScore * 2 + liftScore;
  };

  return blockers.sort((a, b) => rank(a) - rank(b));
}

/**
 * Main UI-independent accessible routing engine.
 *
 * Uses Dijkstra's algorithm strictly over edges that are:
 *  - open
 *  - verified-step-free
 *  - NOT stairs
 */
export function findAccessibleRoute(
  graph: CampusGraph,
  originId: string,
  destinationId: string,
): RouteResult {
  const nodeMap = new Map<string, CampusNode>(graph.nodes.map((n) => [n.id, n]));
  const origin = nodeMap.get(originId) ?? null;
  const destination = nodeMap.get(destinationId) ?? null;

  const activeClosures = graph.edges.filter(
    (edge) =>
      edge.availabilityStatus !== 'open' &&
      edge.connectionType !== 'stairs',
  );

  // Guard: invalid origin or destination
  if (!origin || !destination) {
    const missing = !origin && !destination
      ? 'Both origin and destination are invalid.'
      : !origin
        ? 'The selected starting location was not found on the campus map.'
        : 'The selected destination was not found on the campus map.';
    return {
      status: 'invalid-location',
      origin,
      destination,
      nodes: [],
      edges: [],
      totalDistance: 0,
      estimatedMinutes: 0,
      turnCount: 0,
      liftUsage: [],
      rampCount: 0,
      steps: [],
      accessibilityVerified: false,
      reliabilityLabel: 'Invalid location selected',
      summaryMessage: missing,
      blockers: [],
      activeClosures,
      alternatives: [],
    };
  }

  // Guard: origin equals destination
  if (origin.id === destination.id) {
    return {
      status: 'same-origin-destination',
      origin,
      destination,
      nodes: [origin],
      edges: [],
      totalDistance: 0,
      estimatedMinutes: 0,
      turnCount: 0,
      liftUsage: [],
      rampCount: 0,
      steps: [
        {
          id: `step-here-${origin.id}`,
          fromNodeId: origin.id,
          toNodeId: origin.id,
          instruction: `You are already at ${origin.name}`,
          detail: 'Select a different destination to plan a step-free journey.',
          distance: 0,
          icon: 'arrive',
          floor: origin.floor,
        },
      ],
      accessibilityVerified: true,
      reliabilityLabel: 'Already at destination',
      summaryMessage: `Origin and destination are both set to ${origin.name}. No travel is needed.`,
      blockers: [],
      activeClosures,
      alternatives: [],
    };
  }

  // Build strictly accessible adjacency list (zero stairs, zero closed, zero unknown)
  const accessibleAdj = buildAdjacency(graph.edges, isEdgeAccessible);
  const shortest = runDijkstra(accessibleAdj, origin.id, destination.id);

  // Unreachable destination
  if (!shortest) {
    const blockers = analyzeBlockers(graph, origin, destination);
    const closedLifts = blockers.filter(
      (b) => b.reason === 'closed' && b.connectionType === 'lift',
    );
    const closedOthers = blockers.filter(
      (b) => b.reason === 'closed' && b.connectionType !== 'lift',
    );

    const formatList = (names: string[]) =>
      names.length <= 1
        ? names[0] ?? ''
        : names.length === 2
          ? `${names[0]} and ${names[1]}`
          : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;

    let summaryMessage = `No verified step-free route exists between ${origin.name} and ${destination.name} under current campus conditions.`;
    if (origin.floor !== destination.floor && closedLifts.length >= 2) {
      summaryMessage = `No verified step-free route is available from ${origin.name} to ${destination.name} because both accessible lifts (${formatList(closedLifts.map((l) => l.edgeName))}) are currently closed. Stairs are strictly excluded from accessible routing.`;
    } else if (closedLifts.length > 0) {
      summaryMessage = `No verified step-free route is available because ${formatList(closedLifts.map((l) => l.edgeName))} ${closedLifts.length === 1 ? 'is' : 'are'} currently closed. Stairs are excluded.`;
    } else if (closedOthers.length > 0) {
      summaryMessage = `No verified step-free route is available because ${formatList(closedOthers.map((c) => c.edgeName))} ${closedOthers.length === 1 ? 'is' : 'are'} closed.`;
    }

    return {
      status: 'no-route',
      origin,
      destination,
      nodes: [],
      edges: [],
      totalDistance: 0,
      estimatedMinutes: 0,
      turnCount: 0,
      liftUsage: [],
      rampCount: 0,
      steps: [],
      accessibilityVerified: false,
      reliabilityLabel: 'No verified route available',
      summaryMessage,
      blockers,
      activeClosures,
      alternatives: [],
    };
  }

  // Build primary + verified alternatives
  const options = findAlternativeRoutes(
    accessibleAdj,
    shortest,
    origin.id,
    destination.id,
    nodeMap,
    3,
  );
  const primary = options[0];

  if (!primary) {
    return {
      status: 'no-route',
      origin,
      destination,
      nodes: [],
      edges: [],
      totalDistance: 0,
      estimatedMinutes: 0,
      turnCount: 0,
      liftUsage: [],
      rampCount: 0,
      steps: [],
      accessibilityVerified: false,
      reliabilityLabel: 'No verified route available',
      summaryMessage: 'Route failed final accessibility verification.',
      blockers: [],
      activeClosures,
      alternatives: [],
    };
  }

  // Check if a shorter route *would* have existed if closures hadn't occurred (closure awareness!)
  const hasAffectedClosures = activeClosures.length > 0;
  let routeAffectedByClosure = false;
  if (hasAffectedClosures) {
    const preClosureAdj = buildAdjacency(
      graph.edges,
      (edge) =>
        edge.connectionType !== 'stairs' &&
        edge.accessibilityStatus === 'verified-step-free',
    );
    const idealPath = runDijkstra(preClosureAdj, origin.id, destination.id);
    if (idealPath && idealPath.totalDistance < primary.totalDistance) {
      routeAffectedByClosure = true;
    } else if (
      idealPath &&
      idealPath.nodeIds.join('->') !== primary.nodes.map((n) => n.id).join('->')
    ) {
      routeAffectedByClosure = true;
    }
  }

  const relevantClosures = activeClosures.filter((closure) => {
    const touchesCrossFloor =
      origin.floor !== destination.floor && closure.connectionType === 'lift';
    return routeAffectedByClosure || touchesCrossFloor;
  });

  const status = routeAffectedByClosure ? 'verified-with-closures' : 'verified';
  const reliabilityLabel = routeAffectedByClosure
    ? 'Verified detour — affected by temporary closure'
    : 'Verified with current campus data';

  const summaryMessage = routeAffectedByClosure
    ? `Rerouted around ${relevantClosures.map((c) => c.name).join(', ') || 'an active closure'}. This verified alternative is ${primary.totalDistance} m (~${primary.estimatedMinutes} min) and completely step-free.`
    : `Shortest verified step-free route: ${primary.totalDistance} m (~${primary.estimatedMinutes} min) ${primary.summary.toLowerCase()}.`;

  // Collect nearby non-blocking warnings (e.g., unknown paths bypassed or closed lifts avoided)
  const bypassedBlockers: BlockerInfo[] = [];
  if (routeAffectedByClosure) {
    for (const closure of relevantClosures) {
      bypassedBlockers.push({
        edgeId: closure.id,
        edgeName: closure.name,
        connectionType: closure.connectionType,
        reason: 'closed',
        explanation: `${closure.name} is temporarily closed${closure.closureReason ? ` (${closure.closureReason})` : ''}.`,
        closureReason: closure.closureReason,
        expiresAt: closure.expiresAt,
        isCritical: true,
      });
    }
  }

  return {
    status,
    origin,
    destination,
    nodes: primary.nodes,
    edges: primary.edges,
    totalDistance: primary.totalDistance,
    estimatedMinutes: primary.estimatedMinutes,
    turnCount: primary.turnCount,
    liftUsage: primary.liftUsage,
    rampCount: primary.rampCount,
    steps: primary.steps,
    accessibilityVerified: true,
    reliabilityLabel,
    summaryMessage,
    blockers: bypassedBlockers,
    activeClosures,
    alternatives: options,
  };
}
