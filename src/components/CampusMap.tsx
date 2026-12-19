import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Compass,
  HelpCircle,
  Maximize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { FLOOR_PLATES, MAP_VIEWBOX } from '../data/campusGraph';
import type {
  CampusEdge,
  CampusGraph,
  CampusNode,
  MapPoint,
  RouteOption,
} from '../types/campus';

type FloorView = 'all' | 0 | 1;

interface CampusMapProps {
  graph: CampusGraph;
  originId: string;
  destinationId: string;
  activeRoute: RouteOption | null;
  hasNoRoute: boolean;
  onSelectNodeFromMap: (nodeId: string, role: 'origin' | 'destination') => void;
  highlightedEdgeId?: string | null;
}

function buildPolylinePoints(
  edge: CampusEdge,
  nodeMap: Map<string, CampusNode>,
): MapPoint[] {
  const src = nodeMap.get(edge.source);
  const dst = nodeMap.get(edge.destination);
  if (!src || !dst) return [];
  return [src.position, ...(edge.waypoints ?? []), dst.position];
}

function pointsToRoundedPath(pts: MapPoint[], radius = 10): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i += 1) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];

    const v1x = curr.x - prev.x;
    const v1y = curr.y - prev.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;

    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    const r = Math.min(radius, len1 / 2.2, len2 / 2.2);

    if (len1 < 1 || len2 < 1) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }

    const p1x = curr.x - (v1x / len1) * r;
    const p1y = curr.y - (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;

    d += ` L ${p1x.toFixed(1)} ${p1y.toFixed(1)} Q ${curr.x} ${curr.y} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

function getEdgeMidpoint(pts: MapPoint[]): MapPoint {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return pts[0];
  let total = 0;
  const segs: number[] = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    segs.push(len);
    total += len;
  }
  let half = total / 2;
  for (let i = 0; i < segs.length; i += 1) {
    if (half <= segs[i] || i === segs.length - 1) {
      const ratio = segs[i] > 0 ? half / segs[i] : 0;
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * ratio,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * ratio,
      };
    }
    half -= segs[i];
  }
  return pts[0];
}

function getCategoryAccent(category: CampusNode['category']): {
  fill: string;
  stroke: string;
  badgeBg: string;
  badgeText: string;
  tag: string;
} {
  switch (category) {
    case 'entrance':
      return {
        fill: '#F1FBF7',
        stroke: '#6EE7B7',
        badgeBg: '#0D4A38',
        badgeText: '#FFFFFF',
        tag: 'ENTRY',
      };
    case 'lift':
      return {
        fill: '#F0F7FF',
        stroke: '#93C5FD',
        badgeBg: '#1D4ED8',
        badgeText: '#FFFFFF',
        tag: 'LIFT',
      };
    case 'library':
      return {
        fill: '#FEFBF3',
        stroke: '#FCD34D',
        badgeBg: '#92400E',
        badgeText: '#FFFFFF',
        tag: 'LIBRARY',
      };
    case 'auditorium':
      return {
        fill: '#F8F5FF',
        stroke: '#C4B5FD',
        badgeBg: '#5B21B6',
        badgeText: '#FFFFFF',
        tag: 'HALL',
      };
    case 'cafeteria':
      return {
        fill: '#FFF7ED',
        stroke: '#FDBA74',
        badgeBg: '#9A3412',
        badgeText: '#FFFFFF',
        tag: 'DINING',
      };
    case 'reception':
      return {
        fill: '#ECFDF5',
        stroke: '#6EE7B7',
        badgeBg: '#0F6B4D',
        badgeText: '#FFFFFF',
        tag: 'HELP',
      };
    case 'department':
      return {
        fill: '#F4F6FA',
        stroke: '#CBD5E1',
        badgeBg: '#334155',
        badgeText: '#FFFFFF',
        tag: 'DEPT',
      };
    case 'lounge':
      return {
        fill: '#F2F9F7',
        stroke: '#99D5C4',
        badgeBg: '#115E59',
        badgeText: '#FFFFFF',
        tag: 'QUIET',
      };
    default:
      return {
        fill: '#FFFFFF',
        stroke: '#D8D4CB',
        badgeBg: '#4A5550',
        badgeText: '#FFFFFF',
        tag: 'HUB',
      };
  }
}

export function CampusMap({
  graph,
  originId,
  destinationId,
  activeRoute,
  hasNoRoute,
  onSelectNodeFromMap,
  highlightedEdgeId,
}: CampusMapProps) {
  const [floorView, setFloorView] = useState<FloorView>('all');
  const [zoom, setZoom] = useState<number>(1);
  const [clickMode, setClickMode] = useState<'destination' | 'origin'>('destination');
  const [hoveredNode, setHoveredNode] = useState<CampusNode | null>(null);
  const [hoveredEdge, setHoveredEdge] = useState<CampusEdge | null>(null);

  const nodeMap = useMemo(
    () => new Map<string, CampusNode>(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  const activeEdgeIds = useMemo(
    () => new Set<string>(activeRoute?.edges.map((e) => e.id) ?? []),
    [activeRoute],
  );

  const activeNodeIds = useMemo(
    () => new Set<string>(activeRoute?.nodes.map((n) => n.id) ?? []),
    [activeRoute],
  );

  // Compute directional path geometry for the active route so animation flows origin -> destination
  const activeRouteSegments = useMemo(() => {
    if (!activeRoute) return [];
    const segs: Array<{ edge: CampusEdge; d: string; key: string }> = [];
    for (let i = 0; i < activeRoute.edges.length; i += 1) {
      const edge = activeRoute.edges[i];
      const fromNode = activeRoute.nodes[i];
      const toNode = activeRoute.nodes[i + 1];
      if (!fromNode || !toNode) continue;

      const isForward = edge.source === fromNode.id;
      const orderedWaypoints = edge.waypoints
        ? isForward
          ? edge.waypoints
          : [...edge.waypoints].reverse()
        : [];
      const pts = [fromNode.position, ...orderedWaypoints, toNode.position];
      segs.push({
        edge,
        d: pointsToRoundedPath(pts, edge.connectionType === 'lift' ? 18 : 12),
        key: `${edge.id}-${i}`,
      });
    }
    return segs;
  }, [activeRoute]);

  const baseViewBox = useMemo(() => {
    if (floorView === 0) {
      return { x: 10, y: 120, w: 572, h: 454 };
    }
    if (floorView === 1) {
      return { x: 618, y: 120, w: 572, h: 454 };
    }
    return { x: 0, y: 0, w: MAP_VIEWBOX.width, h: MAP_VIEWBOX.height };
  }, [floorView]);

  const zoomedViewBox = useMemo(() => {
    const cx = baseViewBox.x + baseViewBox.w / 2;
    const cy = baseViewBox.y + baseViewBox.h / 2;
    const w = baseViewBox.w / zoom;
    const h = baseViewBox.h / zoom;
    return `${(cx - w / 2).toFixed(1)} ${(cy - h / 2).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
  }, [baseViewBox, zoom]);

  const handleZoomIn = () => setZoom((z) => Math.min(1.65, Number((z + 0.2).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(0.85, Number((z - 0.2).toFixed(2))));
  const handleFit = () => {
    setZoom(1);
    setFloorView('all');
  };

  return (
    <section
      aria-label="Interactive Campus Accessibility Map"
      className="flex flex-col overflow-hidden rounded-2xl border border-[#E4E2DC] bg-white shadow-[0_2px_12px_rgba(13,74,56,0.04)]"
    >
      {/* Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE8E2] bg-[#FAF9F6] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-[#171D1A]">
            <Compass className="h-4 w-4 text-[#0D4A38]" aria-hidden="true" />
            <span>North & East Academic Precinct</span>
          </div>

          <span className="hidden text-[#D1CEC6] sm:inline" aria-hidden="true">
            •
          </span>

          {/* Click Selection Mode */}
          <div
            className="inline-flex items-center rounded-lg border border-[#E4E2DC] bg-white p-0.5 text-xs font-medium"
            role="group"
            aria-label="Map click selection mode"
          >
            <button
              type="button"
              onClick={() => setClickMode('origin')}
              className={`rounded-md px-2 py-1 transition ${
                clickMode === 'origin'
                  ? 'bg-[#0D4A38] text-white'
                  : 'text-[#4A5550] hover:bg-[#F3F1EC]'
              }`}
            >
              Click sets Origin
            </button>
            <button
              type="button"
              onClick={() => setClickMode('destination')}
              className={`rounded-md px-2 py-1 transition ${
                clickMode === 'destination'
                  ? 'bg-[#0D4A38] text-white'
                  : 'text-[#4A5550] hover:bg-[#F3F1EC]'
              }`}
            >
              Click sets Destination
            </button>
          </div>
        </div>

        {/* Floor Switcher + Zoom Controls */}
        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center rounded-lg border border-[#E4E2DC] bg-white p-0.5 text-xs font-semibold"
            role="group"
            aria-label="Floor view selector"
          >
            {(
              [
                { id: 'all', label: 'Both Floors' },
                { id: 0, label: 'Level G' },
                { id: 1, label: 'Level 1' },
              ] as const
            ).map((tab) => (
              <button
                key={String(tab.id)}
                type="button"
                onClick={() => {
                  setFloorView(tab.id);
                  setZoom(1);
                }}
                className={`rounded-md px-2.5 py-1 transition ${
                  floorView === tab.id
                    ? 'bg-[#E3F5EE] text-[#0D4A38]'
                    : 'text-[#69756F] hover:text-[#171D1A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-lg border border-[#E4E2DC] bg-white p-0.5">
            <button
              type="button"
              onClick={handleZoomOut}
              aria-label="Zoom out map"
              className="rounded-md p-1.5 text-[#4A5550] transition hover:bg-[#F3F1EC] hover:text-[#171D1A]"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleZoomIn}
              aria-label="Zoom in map"
              className="rounded-md p-1.5 text-[#4A5550] transition hover:bg-[#F3F1EC] hover:text-[#171D1A]"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleFit}
              aria-label="Fit entire campus map to view"
              title="Reset zoom and view both floors"
              className="rounded-md p-1.5 text-[#4A5550] transition hover:bg-[#F3F1EC] hover:text-[#171D1A]"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Architectural SVG Canvas */}
      <div className="relative bg-[#F5F4EF]">
        <svg
          viewBox={zoomedViewBox}
          className="h-auto w-full select-none"
          role="img"
          aria-label="Interactive two-floor campus floor plan displaying entrances, corridors, ramps, lifts, stairs, and accessible routes."
        >
          <defs>
            {/* Subtle architectural drafting grid */}
            <pattern
              id="blueprint-grid"
              width="24"
              height="24"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 24 0 L 0 0 0 24"
                fill="none"
                stroke="#E6E3DB"
                strokeWidth="0.6"
              />
            </pattern>

            {/* Drop shadow for floor plates and rooms */}
            <filter id="plate-shadow" x="-4%" y="-4%" width="108%" height="110%">
              <feDropShadow
                dx="0"
                dy="3"
                stdDeviation="5"
                floodColor="#0D4A38"
                floodOpacity="0.06"
              />
            </filter>

            <filter id="room-shadow" x="-6%" y="-6%" width="112%" height="116%">
              <feDropShadow
                dx="0"
                dy="1.5"
                stdDeviation="2"
                floodColor="#171D1A"
                floodOpacity="0.06"
              />
            </filter>

            <filter id="route-glow" x="-12%" y="-12%" width="124%" height="124%">
              <feDropShadow
                dx="0"
                dy="0"
                stdDeviation="3.5"
                floodColor="#10946D"
                floodOpacity="0.45"
              />
            </filter>
          </defs>

          {/* Background drafting field */}
          <rect
            x="0"
            y="0"
            width={MAP_VIEWBOX.width}
            height={MAP_VIEWBOX.height}
            fill="url(#blueprint-grid)"
          />

          {/* Subtle vertical divider between floors */}
          <line
            x1="600"
            y1="142"
            x2="600"
            y2="548"
            stroke="#D6D2C9"
            strokeWidth="1.2"
            strokeDasharray="4 6"
          />

          {/* Architectural Floor Plates */}
          {([0, 1] as const).map((floor) => {
            const plate = FLOOR_PLATES[floor];
            return (
              <g key={floor}>
                <rect
                  x={plate.x}
                  y={plate.y}
                  width={plate.width}
                  height={plate.height}
                  rx="20"
                  fill="#FDFCFA"
                  stroke="#DCD9D0"
                  strokeWidth="1.5"
                  filter="url(#plate-shadow)"
                />
                {/* Floor Header Badge (centered between lift shafts — zero crossing overlap) */}
                <rect
                  x={plate.x + plate.width / 2 - 96}
                  y={plate.y - 12}
                  width="192"
                  height="24"
                  rx="12"
                  fill="#0D4A38"
                />
                <text
                  x={plate.x + plate.width / 2}
                  y={plate.y + 4}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="600"
                  fill="#FFFFFF"
                >
                  <tspan
                    fill="#A7F3D0"
                    fontSize="10"
                    fontWeight="700"
                    letterSpacing="0.06em"
                  >
                    {plate.code}
                  </tspan>
                  <tspan dx="6" fill="#6EE7B7" opacity="0.7">
                    ·
                  </tspan>
                  <tspan dx="6" fill="#FFFFFF" fontWeight="600">
                    {plate.label}
                  </tspan>
                </text>
              </g>
            );
          })}

          {/* Baseline Graph Edges (Corridors, Ramps, Vertical Lifts, Stairs) */}
          <g aria-label="Campus pathways">
            {graph.edges.map((edge) => {
              const pts = buildPolylinePoints(edge, nodeMap);
              if (pts.length < 2) return null;
              const d = pointsToRoundedPath(pts, edge.connectionType === 'lift' ? 18 : 12);
              const mid = getEdgeMidpoint(pts);

              const isClosed = edge.availabilityStatus === 'closed';
              const isStairs =
                edge.connectionType === 'stairs' ||
                edge.accessibilityStatus === 'not-accessible';
              const isUnknown = !isStairs && !isClosed && edge.accessibilityStatus === 'unknown';
              const isOnRoute = activeEdgeIds.has(edge.id);
              const isHighlighted = highlightedEdgeId === edge.id;
              const isLift = edge.connectionType === 'lift';

              let stroke = '#D2CFC6';
              let strokeWidth = 10;
              let dash: string | undefined;
              let innerStroke: string | null = '#FFFFFF';

              if (isStairs) {
                stroke = '#64748B';
                strokeWidth = 3.5;
                dash = '4 5';
                innerStroke = null;
              } else if (isClosed) {
                stroke = '#DC2626';
                strokeWidth = isLift ? 5 : 4.5;
                dash = '7 6';
                innerStroke = null;
              } else if (isUnknown) {
                stroke = '#D97706';
                strokeWidth = 3.5;
                dash = '6 6';
                innerStroke = null;
              } else if (isLift) {
                stroke = '#93C5FD';
                strokeWidth = 6;
                dash = undefined;
                innerStroke = '#EFF6FF';
              } else if (edge.connectionType === 'ramp') {
                stroke = '#A7D7C5';
                strokeWidth = 10;
                innerStroke = '#F1FBF7';
              }

              return (
                <g
                  key={edge.id}
                  className="cursor-pointer transition-opacity"
                  onMouseEnter={() => setHoveredEdge(edge)}
                  onMouseLeave={() => setHoveredEdge(null)}
                  opacity={isOnRoute ? 0.35 : 1}
                >
                  {/* Base outer corridor casing */}
                  <path
                    d={d}
                    fill="none"
                    stroke={isHighlighted ? '#0D4A38' : stroke}
                    strokeWidth={isHighlighted ? strokeWidth + 3 : strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={dash}
                  />
                  {/* Inner smooth walkable deck */}
                  {innerStroke && (
                    <path
                      d={d}
                      fill="none"
                      stroke={innerStroke}
                      strokeWidth={Math.max(2, strokeWidth - 4)}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}

                  {/* Vertical Shaft / Special Status Callout Badges */}
                  {(isLift || isStairs || isClosed || isUnknown) && (
                    <g transform={`translate(${mid.x}, ${mid.y})`}>
                      {isClosed ? (
                        <>
                          <rect
                            x={isLift ? -84 : -48}
                            y="-13"
                            width={isLift ? 168 : 96}
                            height="26"
                            rx="13"
                            fill="#FEF2F2"
                            stroke="#DC2626"
                            strokeWidth="1.5"
                          />
                          <circle cx={isLift ? -69 : -33} cy="0" r="7" fill="#DC2626" />
                          <path
                            d={`M ${isLift ? -72 : -36} -3 L ${isLift ? -66 : -30} 3 M ${isLift ? -66 : -30} -3 L ${isLift ? -72 : -36} 3`}
                            stroke="#FFFFFF"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                          />
                          <text
                            x={isLift ? 6 : 8}
                            y="4"
                            textAnchor="middle"
                            fontSize="10"
                            fontWeight="800"
                            fill="#991B1B"
                            letterSpacing="0.03em"
                          >
                            {isLift ? `${edge.name.toUpperCase()} · CLOSED` : 'CLOSED'}
                          </text>
                        </>
                      ) : isStairs ? (
                        <>
                          <rect
                            x="-102"
                            y="-12"
                            width="204"
                            height="24"
                            rx="12"
                            fill="#F1F5F9"
                            stroke="#94A3B8"
                            strokeWidth="1.2"
                          />
                          <text
                            x="0"
                            y="3.5"
                            textAnchor="middle"
                            fontSize="9.8"
                            fontWeight="700"
                            fill="#475569"
                            letterSpacing="0.04em"
                          >
                            CENTRAL STAIRS · NOT STEP-FREE
                          </text>
                        </>
                      ) : isUnknown ? (
                        <>
                          <rect
                            x="-78"
                            y="-11"
                            width="156"
                            height="22"
                            rx="11"
                            fill="#FFFBEB"
                            stroke="#D97706"
                            strokeWidth="1.3"
                          />
                          <text
                            x="0"
                            y="3.5"
                            textAnchor="middle"
                            fontSize="9.4"
                            fontWeight="700"
                            fill="#92400E"
                            letterSpacing="0.03em"
                          >
                            UNVERIFIED · EXCLUDED
                          </text>
                        </>
                      ) : (
                        isLift && (
                          <>
                            <rect
                              x="-68"
                              y="-12"
                              width="136"
                              height="24"
                              rx="12"
                              fill="#EFF6FF"
                              stroke="#60A5FA"
                              strokeWidth="1.3"
                            />
                            <text
                              x="0"
                              y="3.5"
                              textAnchor="middle"
                              fontSize="10"
                              fontWeight="700"
                              fill="#1E40AF"
                              letterSpacing="0.04em"
                            >
                              {edge.name.toUpperCase()} · OPEN
                            </text>
                          </>
                        )
                      )}
                    </g>
                  )}

                  {/* Subtle ramp tag (auto-centered for vertical vs horizontal corridors) */}
                  {!isClosed && !isUnknown && !isStairs && edge.connectionType === 'ramp' && !isOnRoute && (() => {
                    const first = pts[0];
                    const last = pts[pts.length - 1];
                    const isMostlyVertical = Math.abs(last.y - first.y) > Math.abs(last.x - first.x);
                    const tagX = mid.x;
                    const tagY = isMostlyVertical ? mid.y + 10 : mid.y - 12;
                    return (
                      <g transform={`translate(${tagX}, ${tagY})`}>
                        <rect
                          x="-22"
                          y="-7.5"
                          width="44"
                          height="15"
                          rx="7.5"
                          fill="#ECFDF5"
                          stroke="#A7F3D0"
                          strokeWidth="1"
                        />
                        <text
                          x="0"
                          y="2.8"
                          textAnchor="middle"
                          fontSize="7.8"
                          fontWeight="700"
                          fill="#0F6B4D"
                          letterSpacing="0.04em"
                        >
                          RAMP
                        </text>
                      </g>
                    );
                  })()}
                </g>
              );
            })}
          </g>

          {/* Active Calculated Accessible Route Overlay */}
          {activeRouteSegments.length > 0 && (
            <g aria-label="Active calculated accessible route" filter="url(#route-glow)">
              {/* Outer dark-emerald casing */}
              {activeRouteSegments.map((seg) => (
                <path
                  key={`bg-${seg.key}`}
                  d={seg.d}
                  fill="none"
                  stroke="#0D4A38"
                  strokeWidth={seg.edge.connectionType === 'lift' ? 9 : 10}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity="0.92"
                />
              ))}
              {/* Luminous emerald inner route line */}
              {activeRouteSegments.map((seg) => (
                <path
                  key={`fg-${seg.key}`}
                  d={seg.d}
                  fill="none"
                  stroke="#34D399"
                  strokeWidth={seg.edge.connectionType === 'lift' ? 4.5 : 5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
              {/* Animated directional dashes */}
              {activeRouteSegments.map((seg) => (
                <path
                  key={`anim-${seg.key}`}
                  d={seg.d}
                  fill="none"
                  stroke="#FFFFFF"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeDasharray="6 12"
                  className="animate-route-flow"
                  opacity="0.9"
                />
              ))}
              {/* Active lift pill label */}
              {activeRouteSegments
                .filter((seg) => seg.edge.connectionType === 'lift')
                .map((seg) => {
                  const pts = buildPolylinePoints(seg.edge, nodeMap);
                  const mid = getEdgeMidpoint(pts);
                  return (
                    <g key={`pill-${seg.key}`} transform={`translate(${mid.x}, ${mid.y})`}>
                      <rect
                        x="-78"
                        y="-13"
                        width="156"
                        height="26"
                        rx="13"
                        fill="#0D4A38"
                        stroke="#6EE7B7"
                        strokeWidth="1.5"
                      />
                      <text
                        x="0"
                        y="4"
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="800"
                        fill="#FFFFFF"
                        letterSpacing="0.04em"
                      >
                        ✓ {seg.edge.name.toUpperCase()} · IN ROUTE
                      </text>
                    </g>
                  );
                })}
            </g>
          )}

          {/* Architectural Rooms & Selectable Campus Nodes */}
          <g aria-label="Campus rooms and destinations">
            {graph.nodes.map((node) => {
              const isOrigin = node.id === originId;
              const isDestination = node.id === destinationId;
              const isOnRoute = activeNodeIds.has(node.id);
              const isHovered = hoveredNode?.id === node.id;

              // Corridor junction dots (minimal visual noise)
              if (!node.roomShape) {
                return (
                  <g
                    key={node.id}
                    transform={`translate(${node.position.x}, ${node.position.y})`}
                    onMouseEnter={() => setHoveredNode(node)}
                    onMouseLeave={() => setHoveredNode(null)}
                  >
                    <circle
                      r={isOnRoute ? 6.5 : 4.5}
                      fill={isOnRoute ? '#0D4A38' : '#FFFFFF'}
                      stroke={isOnRoute ? '#34D399' : '#B8B4AA'}
                      strokeWidth={isOnRoute ? 2.5 : 1.8}
                    />
                  </g>
                );
              }

              const r = node.roomShape;
              const accent = getCategoryAccent(node.category);

              let rectFill = accent.fill;
              let rectStroke = accent.stroke;
              let strokeWidth = 1.5;

              if (isOrigin) {
                rectFill = '#E3F5EE';
                rectStroke = '#0D4A38';
                strokeWidth = 2.6;
              } else if (isDestination) {
                rectFill = hasNoRoute ? '#FEF2F2' : '#E3F5EE';
                rectStroke = hasNoRoute ? '#DC2626' : '#0D4A38';
                strokeWidth = 2.6;
              } else if (isOnRoute) {
                rectStroke = '#10946D';
                strokeWidth = 2.2;
              } else if (isHovered) {
                rectStroke = '#0D4A38';
                strokeWidth = 2;
              }

              const handleClick = () => {
                if (!node.isSelectableDestination) return;
                onSelectNodeFromMap(node.id, clickMode);
              };

              return (
                <g
                  key={node.id}
                  role={node.isSelectableDestination ? 'button' : undefined}
                  tabIndex={node.isSelectableDestination ? 0 : undefined}
                  aria-label={`${node.name} on ${node.floor === 0 ? 'Ground Floor' : 'Level 1'}. ${
                    isOrigin
                      ? 'Current origin.'
                      : isDestination
                        ? 'Current destination.'
                        : node.isSelectableDestination
                          ? `Press Enter to set as ${clickMode}.`
                          : ''
                  }`}
                  className={node.isSelectableDestination ? 'cursor-pointer outline-none' : ''}
                  onClick={handleClick}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleClick();
                    }
                  }}
                  onMouseEnter={() => setHoveredNode(node)}
                  onMouseLeave={() => setHoveredNode(null)}
                >
                  {/* Animated beacon ring for origin/destination */}
                  {(isOrigin || isDestination) && (
                    <rect
                      x={r.x - 4}
                      y={r.y - 4}
                      width={r.width + 8}
                      height={r.height + 8}
                      rx={(r.rx ?? 12) + 4}
                      fill="none"
                      stroke={hasNoRoute && isDestination ? '#DC2626' : '#10946D'}
                      strokeWidth="2"
                      className="animate-pulse-ring"
                    />
                  )}

                  {/* Room Card */}
                  <rect
                    x={r.x}
                    y={r.y}
                    width={r.width}
                    height={r.height}
                    rx={r.rx ?? 12}
                    fill={rectFill}
                    stroke={rectStroke}
                    strokeWidth={strokeWidth}
                    filter="url(#room-shadow)"
                  />

                  {/* Category / Origin / Destination Top Tag */}
                  <g transform={`translate(${r.x + r.width / 2}, ${r.y + 16})`}>
                    {isOrigin ? (
                      <>
                        <rect x="-28" y="-9" width="56" height="15" rx="7.5" fill="#0D4A38" />
                        <text
                          x="0"
                          y="1.5"
                          textAnchor="middle"
                          fontSize="8.2"
                          fontWeight="800"
                          fill="#FFFFFF"
                          letterSpacing="0.06em"
                        >
                          START
                        </text>
                      </>
                    ) : isDestination ? (
                      <>
                        <rect
                          x="-28"
                          y="-9"
                          width="56"
                          height="15"
                          rx="7.5"
                          fill={hasNoRoute ? '#DC2626' : '#147659'}
                        />
                        <text
                          x="0"
                          y="1.5"
                          textAnchor="middle"
                          fontSize="8.2"
                          fontWeight="800"
                          fill="#FFFFFF"
                          letterSpacing="0.06em"
                        >
                          {hasNoRoute ? 'BLOCKED' : 'GOAL'}
                        </text>
                      </>
                    ) : (
                      <>
                        <rect
                          x="-26"
                          y="-9"
                          width="52"
                          height="14"
                          rx="7"
                          fill={accent.badgeBg}
                          opacity="0.92"
                        />
                        <text
                          x="0"
                          y="1"
                          textAnchor="middle"
                          fontSize="7.6"
                          fontWeight="700"
                          fill={accent.badgeText}
                          letterSpacing="0.06em"
                        >
                          {accent.tag}
                        </text>
                      </>
                    )}
                  </g>

                  {/* Room Label */}
                  <text
                    x={r.x + r.width / 2}
                    y={r.y + r.height / 2 + 12}
                    textAnchor="middle"
                    fontSize={r.width < 115 ? '10.6' : '11.8'}
                    fontWeight="700"
                    fill="#171D1A"
                  >
                    {node.shortName}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>

        {/* Live Floating Hover Tooltip */}
        {(hoveredNode || hoveredEdge) && (
          <div
            className="pointer-events-none absolute top-3 right-3 max-w-xs rounded-xl border border-[#E4E2DC] bg-white/95 px-3.5 py-2.5 shadow-lg backdrop-blur-sm"
            role="tooltip"
          >
            {hoveredNode ? (
              <div>
                <div className="flex items-center justify-between gap-3">
                  <p className="font-display text-xs font-bold text-[#171D1A]">
                    {hoveredNode.name}
                  </p>
                  <span className="shrink-0 rounded-md bg-[#F3F1EC] px-1.5 py-0.5 text-[10px] font-semibold text-[#4A5550]">
                    {hoveredNode.floor === 0 ? 'Level G' : 'Level 1'}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#4A5550]">
                  {hoveredNode.description}
                </p>
                {hoveredNode.isSelectableDestination && (
                  <p className="mt-1.5 text-[10px] font-semibold text-[#0D4A38]">
                    Click to set as {clickMode}
                  </p>
                )}
              </div>
            ) : hoveredEdge ? (
              <div>
                <div className="flex items-center justify-between gap-3">
                  <p className="font-display text-xs font-bold text-[#171D1A]">
                    {hoveredEdge.name}
                  </p>
                  <span className="shrink-0 text-[10px] font-semibold text-[#69756F] tabular-nums">
                    {hoveredEdge.distance} m
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-[#4A5550]">
                  {hoveredEdge.availabilityStatus === 'closed'
                    ? `Closed — ${hoveredEdge.closureReason ?? 'Temporarily unavailable'}`
                    : hoveredEdge.connectionType === 'stairs'
                      ? 'Staircase — excluded from step-free routing'
                      : hoveredEdge.accessibilityStatus === 'unknown'
                        ? `Unverified — ${hoveredEdge.closureReason ?? 'Accessibility unknown'}`
                        : hoveredEdge.accessibilityNote ?? 'Verified step-free connection'}
                </p>
              </div>
            ) : null}
          </div>
        )}

      </div>

      {/* Dedicated No-Route Banner (never overlaps SVG stairs or room badges) */}
      {hasNoRoute && (
        <div className="flex items-center justify-center gap-2.5 border-t border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-900">
          <Ban className="h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
          <span>
            No verified step-free route shown — stairs, closed lifts, and unverified paths are strictly excluded.
          </span>
        </div>
      )}

      {/* Clear Accessible Map Legend */}
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-[#EAE8E2] bg-white px-4 py-3 text-xs text-[#4A5550]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-2.5 w-6 rounded-full bg-[#10946D] ring-2 ring-[#0D4A38]/20" aria-hidden="true" />
            Verified Route
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="h-3.5 w-3.5 text-[#0F6B4D]" aria-hidden="true" />
            Step-Free Open
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span className="inline-block h-0.5 w-6 border-t-2 border-dashed border-red-600" aria-hidden="true" />
            Closed / Out of Service
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <HelpCircle className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            Unknown (Excluded)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            Stairs (Excluded)
          </span>
        </div>

        <span className="text-[11px] text-[#69756F]">
          Click any room on the map to update origin or destination
        </span>
      </div>
    </section>
  );
}
