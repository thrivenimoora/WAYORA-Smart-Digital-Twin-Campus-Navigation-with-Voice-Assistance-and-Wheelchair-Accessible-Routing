import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Ban,
  CheckCircle2,
  Compass,
  HelpCircle,
  Layers,
  MapPin,
  Maximize2,
  Navigation,
  Pause,
  Play,
  TrendingUp,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { FLOOR_FOOTPRINT, FLOOR_META } from '../data/campusGraph';
import type {
  CampusEdge,
  CampusGraph,
  CampusNode,
  FloorFilter,
  FloorLevel,
  MapPoint,
  RouteOption,
} from '../types/campus';

interface IsometricCampusMapProps {
  graph: CampusGraph;
  originId: string;
  destinationId: string;
  activeRoute: RouteOption | null;
  hasNoRoute: boolean;
  floorFilter: FloorFilter;
  onChangeFloor: (floor: FloorFilter) => void;
  onSelectNode: (nodeId: string, role: 'origin' | 'destination') => void;
  onInspectNode: (node: CampusNode) => void;
  visitedNodeIds: string[];
  highlightedEdgeId?: string | null;
  recentlyClosedEdgeId?: string | null;
}

interface IsoConfig {
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
  floorGap: number;
  viewW: number;
  viewH: number;
}

function getIsoConfig(floorFilter: FloorFilter): IsoConfig {
  if (floorFilter === 'all') {
    return {
      originX: 486,
      originY: 462,
      scaleX: 0.72,
      scaleY: 0.36,
      floorGap: 162,
      viewW: 1120,
      viewH: 820,
    };
  }
  return {
    originX: 488,
    originY: 146,
    scaleX: 0.94,
    scaleY: 0.47,
    floorGap: 0,
    viewW: 1120,
    viewH: 640,
  };
}

function project(
  lx: number,
  ly: number,
  floorIdx: number,
  zExtra: number,
  cfg: IsoConfig,
  floorFilter: FloorFilter,
): MapPoint {
  const effectiveFloor = floorFilter === 'all' ? floorIdx : 0;
  const z = effectiveFloor * cfg.floorGap + zExtra;
  return {
    x: cfg.originX + (lx - ly) * cfg.scaleX,
    y: cfg.originY + (lx + ly) * cfg.scaleY - z,
  };
}

function toPointsStr(pts: MapPoint[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

function getBuildingPalette(category: CampusNode['category']) {
  switch (category) {
    case 'library':
      return { top: '#1B4B3E', left: '#12362C', right: '#0B231D', stroke: '#34D399', accent: '#6EE7B7', tag: 'LIBRARY' };
    case 'department':
      return { top: '#1E3A5F', left: '#152A46', right: '#0E1C30', stroke: '#60A5FA', accent: '#93C5FD', tag: 'DEPT' };
    case 'lab':
      return { top: '#2A3359', left: '#1D2440', right: '#13182B', stroke: '#818CF8', accent: '#C7D2FE', tag: 'LAB' };
    case 'auditorium':
      return { top: '#3B285C', left: '#291B42', right: '#1B112C', stroke: '#C084FC', accent: '#E9D5FF', tag: 'HALL' };
    case 'cafeteria':
      return { top: '#4D3219', left: '#382311', right: '#25170B', stroke: '#FBBF24', accent: '#FDE68A', tag: 'DINING' };
    case 'lift':
      return { top: '#104954', left: '#0B353E', right: '#07242A', stroke: '#38BDF8', accent: '#7DD3FC', tag: 'LIFT' };
    case 'entrance':
      return { top: '#144D3A', left: '#0D3829', right: '#08261C', stroke: '#34D399', accent: '#A7F3D0', tag: 'ENTRY' };
    case 'reception':
      return { top: '#164E43', left: '#0F3830', right: '#092620', stroke: '#2DD4BF', accent: '#99F6E4', tag: 'HELP' };
    case 'lounge':
      return { top: '#1B4640', left: '#12332E', right: '#0B211E', stroke: '#5EEAD4', accent: '#CCFBF1', tag: 'LOUNGE' };
    default:
      return { top: '#1C312B', left: '#13231E', right: '#0C1714', stroke: '#4B7B6B', accent: '#A7F3D0', tag: 'HUB' };
  }
}

/** Decorative isometric trees rendered strictly in empty Ground Floor courtyard zones */
const GROUND_TREES: Array<{ x: number; y: number; size: number }> = [
  { x: 30, y: 120, size: 1 },
  { x: 36, y: 158, size: 0.8 },
  { x: 205, y: 52, size: 0.9 },
  { x: 295, y: 46, size: 1.05 },
  { x: 486, y: 146, size: 0.85 },
  { x: 482, y: 290, size: 1 },
  { x: 356, y: 318, size: 0.8 },
  { x: 148, y: 342, size: 0.85 },
];

function getFloorPlateColor(floor: FloorLevel) {
  if (floor === 0) return { deck: '#0D1F18', edgeL: '#081510', edgeR: '#06100C', stroke: '#244A3C' };
  if (floor === 1) return { deck: '#0E1C22', edgeL: '#081318', edgeR: '#060E12', stroke: '#24424E' };
  return { deck: '#131D24', edgeL: '#0B1318', edgeR: '#080E12', stroke: '#2C4352' };
}

function getEdgeStyle(edge: CampusEdge) {
  const isStairs =
    edge.connectionType === 'stairs' || edge.accessibilityStatus === 'not-accessible';
  const isClosed = edge.availabilityStatus === 'closed';
  const isUnknown = !isStairs && !isClosed && edge.accessibilityStatus === 'unknown';
  return { isStairs, isClosed, isUnknown };
}

function samplePolyline(pts: MapPoint[], t: number): MapPoint {
  if (pts.length === 0) return { x: 0, y: 0 };
  if (pts.length === 1) return pts[0];

  const lengths: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const len = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    lengths.push(len);
    total += len;
  }
  if (total <= 0) return pts[0];

  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < lengths.length; i += 1) {
    if (target <= lengths[i] || i === lengths.length - 1) {
      const ratio = lengths[i] > 0 ? target / lengths[i] : 0;
      return {
        x: pts[i].x + (pts[i + 1].x - pts[i].x) * ratio,
        y: pts[i].y + (pts[i + 1].y - pts[i].y) * ratio,
      };
    }
    target -= lengths[i];
  }
  return pts[pts.length - 1];
}

function buildEdgeScreenPoints(
  edge: CampusEdge,
  fromNode: CampusNode,
  toNode: CampusNode,
  cfg: IsoConfig,
  floorFilter: FloorFilter,
): MapPoint[] {
  const isForward = edge.source === fromNode.id;
  const waypoints = edge.waypoints
    ? isForward
      ? edge.waypoints
      : [...edge.waypoints].reverse()
    : [];

  if (fromNode.floor !== toNode.floor) {
    const p1 = project(fromNode.localPos.x, fromNode.localPos.y, fromNode.floor, 10, cfg, floorFilter);
    const p2 = project(toNode.localPos.x, toNode.localPos.y, toNode.floor, 10, cfg, floorFilter);
    return [p1, p2];
  }

  return [
    project(fromNode.localPos.x, fromNode.localPos.y, fromNode.floor, 2, cfg, floorFilter),
    ...waypoints.map((wp) => project(wp.x, wp.y, fromNode.floor, 2, cfg, floorFilter)),
    project(toNode.localPos.x, toNode.localPos.y, toNode.floor, 2, cfg, floorFilter),
  ];
}

export function IsometricCampusMap({
  graph,
  originId,
  destinationId,
  activeRoute,
  hasNoRoute,
  floorFilter,
  onChangeFloor,
  onSelectNode,
  onInspectNode,
  visitedNodeIds,
  highlightedEdgeId,
  recentlyClosedEdgeId,
}: IsometricCampusMapProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<MapPoint>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ clientX: number; clientY: number; panX: number; panY: number } | null>(null);
  const [clickMode, setClickMode] = useState<'destination' | 'origin'>('destination');
  const [inspectedNode, setInspectedNode] = useState<CampusNode | null>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [progress, setProgress] = useState(0);

  const cfg = useMemo(() => getIsoConfig(floorFilter), [floorFilter]);
  const visitedSet = useMemo(() => new Set(visitedNodeIds), [visitedNodeIds]);

  const nodeMap = useMemo(
    () => new Map<string, CampusNode>(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  // Reset pan/zoom smoothly when switching floor view
  useEffect(() => {
    setPan({ x: 0, y: 0 });
    setZoom(1);
  }, [floorFilter]);

  // Build projected route polyline across the active view for glowing path & animated orb
  const projectedRoute = useMemo(() => {
    if (!activeRoute || activeRoute.edges.length === 0) return null;
    const segments: Array<{
      edge: CampusEdge;
      pts: MapPoint[];
      onCurrentFloor: boolean;
      stepIndex: number;
    }> = [];
    const allPts: MapPoint[] = [];

    for (let i = 0; i < activeRoute.edges.length; i += 1) {
      const edge = activeRoute.edges[i];
      const fromNode = activeRoute.nodes[i];
      const toNode = activeRoute.nodes[i + 1];
      if (!fromNode || !toNode) continue;

      const onCurrentFloor =
        floorFilter === 'all' ||
        fromNode.floor === floorFilter ||
        toNode.floor === floorFilter;

      if (floorFilter !== 'all' && !onCurrentFloor) continue;

      const pts = buildEdgeScreenPoints(edge, fromNode, toNode, cfg, floorFilter);
      segments.push({ edge, pts, onCurrentFloor, stepIndex: i + 1 });

      for (const p of pts) {
        const last = allPts[allPts.length - 1];
        if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 0.5) {
          allPts.push(p);
        }
      }
    }

    return { segments, allPts };
  }, [activeRoute, cfg, floorFilter]);

  // Animate navigation orb along the real calculated route (respects reduced motion)
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || !isPlaying || !projectedRoute || projectedRoute.allPts.length < 2) {
      if (prefersReduced) setProgress(0);
      return;
    }

    let frameId = 0;
    let lastTime = performance.now();
    const speed = 0.14; // full journey ~7 seconds

    const tick = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      setProgress((prev) => {
        const next = prev + dt * speed;
        return next >= 1 ? 0 : next;
      });
      frameId = window.requestAnimationFrame(tick);
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [isPlaying, projectedRoute]);

  // Reset orb to start when active route changes
  useEffect(() => {
    setProgress(0);
  }, [activeRoute?.id, originId, destinationId]);

  const orbPosition = useMemo(() => {
    if (!projectedRoute || projectedRoute.allPts.length < 2) return null;
    return samplePolyline(projectedRoute.allPts, progress);
  }, [projectedRoute, progress]);

  // Active next direction derived from orb progress
  const currentStep = useMemo(() => {
    if (!activeRoute || activeRoute.steps.length === 0) return null;
    const idx = Math.min(
      activeRoute.steps.length - 1,
      Math.max(0, Math.floor(progress * activeRoute.steps.length)),
    );
    return { step: activeRoute.steps[idx], index: idx };
  }, [activeRoute, progress]);

  const visibleFloors: FloorLevel[] = useMemo(() => {
    if (floorFilter === 'all') return [0, 1, 2]; // bottom -> top painter order
    return [floorFilter];
  }, [floorFilter]);

  const verticalConnectors = useMemo(
    () =>
      graph.edges.filter((e) => {
        const s = nodeMap.get(e.source);
        const d = nodeMap.get(e.destination);
        return s && d && s.floor !== d.floor;
      }),
    [graph.edges, nodeMap],
  );

  const activeEdgeIds = useMemo(
    () => new Set(activeRoute?.edges.map((e) => e.id) ?? []),
    [activeRoute],
  );

  const activeNodeIds = useMemo(
    () => new Set(activeRoute?.nodes.map((n) => n.id) ?? []),
    [activeRoute],
  );

  const viewBox = useMemo(() => {
    const w = cfg.viewW / zoom;
    const h = cfg.viewH / zoom;
    const cx = cfg.viewW / 2 - pan.x;
    const cy = cfg.viewH / 2 - pan.y;
    return `${(cx - w / 2).toFixed(1)} ${(cy - h / 2).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
  }, [cfg, zoom, pan]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-node-interactive="true"]')) return;
    setIsDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = (e.clientX - dragStartRef.current.clientX) / zoom;
    const dy = (e.clientY - dragStartRef.current.clientY) / zoom;
    setPan({
      x: Math.max(-280, Math.min(280, dragStartRef.current.panX + dx * 1.1)),
      y: Math.max(-240, Math.min(240, dragStartRef.current.panY + dy * 1.1)),
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.14 : -0.14;
    setZoom((z) => Math.max(0.85, Math.min(2.1, Number((z + delta).toFixed(2)))));
  };

  const handleNodeActivate = (node: CampusNode) => {
    setInspectedNode(node);
    onInspectNode(node);
    if (node.isSelectableDestination) {
      onSelectNode(node.id, clickMode);
    }
  };

  /** Renders an extruded 3D isometric building with depth shading & windows */
  const renderIsoBuilding = (node: CampusNode, floor: FloorLevel) => {
    const isOrigin = node.id === originId;
    const isDest = node.id === destinationId;
    const isOnRoute = activeNodeIds.has(node.id);
    const isVisited = visitedSet.has(node.id);
    const isInspected = inspectedNode?.id === node.id;

    const palette = getBuildingPalette(node.category);
    const halfW = node.category === 'library' || node.category === 'reception' ? 38 : node.category === 'lift' ? 25 : 32;
    const halfH = node.category === 'entrance' || node.category === 'lounge' ? 20 : 25;
    const elev =
      (node.roomShape?.elevation ?? 22) * (floorFilter === 'all' ? 0.72 : 1.05);

    const cx = node.localPos.x;
    const cy = node.localPos.y;

    // 4 base corners
    const b0 = project(cx - halfW, cy - halfH, floor, 0, cfg, floorFilter);
    const b1 = project(cx + halfW, cy - halfH, floor, 0, cfg, floorFilter);
    const b2 = project(cx + halfW, cy + halfH, floor, 0, cfg, floorFilter);
    const b3 = project(cx - halfW, cy + halfH, floor, 0, cfg, floorFilter);

    // 4 roof corners
    const t0 = project(cx - halfW, cy - halfH, floor, elev, cfg, floorFilter);
    const t1 = project(cx + halfW, cy - halfH, floor, elev, cfg, floorFilter);
    const t2 = project(cx + halfW, cy + halfH, floor, elev, cfg, floorFilter);
    const t3 = project(cx - halfW, cy + halfH, floor, elev, cfg, floorFilter);

    const roofCenter = project(cx, cy, floor, elev, cfg, floorFilter);

    // Check lift operational status directly on lift towers
    let liftClosed = false;
    if (node.category === 'lift') {
      const touchesEast = node.id.startsWith('east');
      liftClosed = graph.edges.some(
        (e) =>
          e.connectionType === 'lift' &&
          e.availabilityStatus === 'closed' &&
          (touchesEast ? e.id.includes('east') : e.id.includes('west')) &&
          (e.source === node.id || e.destination === node.id),
      );
    }

    let strokeColor = isOrigin
      ? '#34D399'
      : isDest
        ? hasNoRoute
          ? '#F87171'
          : '#34D399'
        : liftClosed
          ? '#F87171'
          : isOnRoute
            ? '#34D399'
            : isInspected
              ? '#A7F3D0'
              : palette.stroke;

    const topFill = liftClosed
      ? '#451414'
      : isOrigin || (isDest && !hasNoRoute)
        ? '#114A38'
        : palette.top;

    // Ground contact shadow shifted slightly down-right
    const shadowPts = toPointsStr([
      { x: b0.x + 8, y: b0.y + 6 },
      { x: b1.x + 12, y: b1.y + 6 },
      { x: b2.x + 12, y: b2.y + 10 },
      { x: b3.x + 6, y: b3.y + 10 },
    ]);

    return (
      <g
        key={node.id}
        data-node-interactive="true"
        role={node.isSelectableDestination ? 'button' : undefined}
        tabIndex={node.isSelectableDestination ? 0 : undefined}
        aria-label={`${node.name} on ${FLOOR_META[floor].label}. ${
          liftClosed
            ? 'Lift currently closed.'
            : isOrigin
              ? 'Current starting location.'
              : isDest
                ? 'Current destination.'
                : node.isSelectableDestination
                  ? `Press Enter to set as ${clickMode}.`
                  : ''
        }`}
        className="cursor-pointer outline-none"
        onClick={() => handleNodeActivate(node)}
        onMouseEnter={() => setInspectedNode(node)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleNodeActivate(node);
          }
        }}
      >
        {/* Soft architectural ambient shadow */}
        <polygon points={shadowPts} fill="#020705" opacity="0.52" />

        {/* Pulsing glow beacon under origin / destination / closed lift */}
        {(isOrigin || isDest || liftClosed) && (
          <ellipse
            cx={roofCenter.x}
            cy={roofCenter.y + elev * 0.65}
            rx={floorFilter === 'all' ? 36 : 48}
            ry={floorFilter === 'all' ? 18 : 24}
            fill="none"
            stroke={liftClosed || (isDest && hasNoRoute) ? '#F87171' : '#34D399'}
            strokeWidth="2"
            className="animate-beacon-pulse"
          />
        )}

        {/* Left isometric wall */}
        <polygon
          points={toPointsStr([b3, b2, t2, t3])}
          fill={liftClosed ? '#2B0D0D' : palette.left}
          stroke={strokeColor}
          strokeWidth={isOrigin || isDest ? 1.4 : 0.7}
          strokeOpacity="0.85"
        />

        {/* Right isometric wall (darker shaded side) */}
        <polygon
          points={toPointsStr([b2, b1, t1, t2])}
          fill={liftClosed ? '#1F0808' : palette.right}
          stroke={strokeColor}
          strokeWidth={isOrigin || isDest ? 1.4 : 0.7}
          strokeOpacity="0.85"
        />

        {/* Subtle glowing window bands on building facade */}
        {elev >= 16 && (
          <>
            <line
              x1={(b3.x + t3.x) / 2 + 4}
              y1={(b3.y + t3.y) / 2 + 2}
              x2={(b2.x + t2.x) / 2 - 4}
              y2={(b2.y + t2.y) / 2 - 2}
              stroke={liftClosed ? '#F87171' : palette.accent}
              strokeWidth="2"
              strokeDasharray="4 4"
              opacity="0.45"
            />
            <line
              x1={(b2.x + t2.x) / 2 + 4}
              y1={(b2.y + t2.y) / 2 - 2}
              x2={(b1.x + t1.x) / 2 - 4}
              y2={(b1.y + t1.y) / 2 + 2}
              stroke={liftClosed ? '#F87171' : palette.accent}
              strokeWidth="2"
              strokeDasharray="4 4"
              opacity="0.28"
            />
          </>
        )}

        {/* Top lit roof deck */}
        <polygon
          points={toPointsStr([t0, t1, t2, t3])}
          fill={topFill}
          stroke={strokeColor}
          strokeWidth={isOrigin || isDest || isOnRoute ? 1.8 : 1.1}
          filter={isOrigin || isDest || isOnRoute ? 'url(#emerald-glow-soft)' : undefined}
        />

        {/* Inner rooftop architectural accent frame */}
        {(() => {
          const r0 = project(cx - halfW * 0.62, cy - halfH * 0.62, floor, elev + 0.5, cfg, floorFilter);
          const r1 = project(cx + halfW * 0.62, cy - halfH * 0.62, floor, elev + 0.5, cfg, floorFilter);
          const r2 = project(cx + halfW * 0.62, cy + halfH * 0.62, floor, elev + 0.5, cfg, floorFilter);
          const r3 = project(cx - halfW * 0.62, cy + halfH * 0.62, floor, elev + 0.5, cfg, floorFilter);
          return (
            <polygon
              points={toPointsStr([r0, r1, r2, r3])}
              fill={liftClosed ? '#7F1D1D' : palette.accent}
              opacity={isOrigin || isDest ? 0.24 : 0.14}
            />
          );
        })()}

        {/* Rooftop Label Pill */}
        <g transform={`translate(${roofCenter.x}, ${roofCenter.y - (isOrigin || isDest ? 24 : 10)})`}>
          <rect
            x={floorFilter === 'all' ? -46 : -54}
            y="-10"
            width={floorFilter === 'all' ? 92 : 108}
            height="19"
            rx="9.5"
            fill={liftClosed ? '#450A0A' : '#06110D'}
            fillOpacity="0.92"
            stroke={liftClosed ? '#F87171' : isOrigin || isDest ? '#34D399' : palette.stroke}
            strokeWidth={isOrigin || isDest || liftClosed ? 1.2 : 0.8}
          />
          <text
            x="0"
            y="3"
            textAnchor="middle"
            fontSize={floorFilter === 'all' ? '8.2' : '9.2'}
            fontWeight="700"
            fill={liftClosed ? '#FECACA' : '#F2F8F5'}
          >
            {node.shortName}
          </text>
          {/* Small visited dot indicator */}
          {isVisited && !liftClosed && (
            <circle
              cx={floorFilter === 'all' ? 37 : 44}
              cy="0"
              r="3"
              fill="#34D399"
            />
          )}
        </g>

        {/* Floating Start / Goal / Closed Lift Pin */}
        {isOrigin && (
          <g transform={`translate(${roofCenter.x}, ${roofCenter.y - 44})`} className="animate-pin-float">
            <rect x="-24" y="-9" width="48" height="16" rx="8" fill="#10B981" />
            <text x="0" y="2.5" textAnchor="middle" fontSize="8" fontWeight="800" fill="#050B09" letterSpacing="0.06em">
              START
            </text>
          </g>
        )}
        {isDest && (
          <g transform={`translate(${roofCenter.x}, ${roofCenter.y - 44})`} className="animate-pin-float">
            <rect
              x={hasNoRoute ? -30 : -22}
              y="-9"
              width={hasNoRoute ? 60 : 44}
              height="16"
              rx="8"
              fill={hasNoRoute ? '#EF4444' : '#34D399'}
            />
            <text x="0" y="2.5" textAnchor="middle" fontSize="8" fontWeight="800" fill={hasNoRoute ? '#FFFFFF' : '#050B09'} letterSpacing="0.06em">
              {hasNoRoute ? 'BLOCKED' : 'GOAL'}
            </text>
          </g>
        )}
        {liftClosed && !isOrigin && !isDest && (
          <g transform={`translate(${roofCenter.x}, ${roofCenter.y - 30})`}>
            <rect x="-25" y="-8" width="50" height="15" rx="7.5" fill="#DC2626" />
            <text x="0" y="2.5" textAnchor="middle" fontSize="7.4" fontWeight="800" fill="#FFFFFF" letterSpacing="0.05em">
              CLOSED
            </text>
          </g>
        )}
      </g>
    );
  };

  /** Renders miniature emerald isometric campus trees on Ground Floor */
  const renderIsoTree = (x: number, y: number, size: number, idx: number) => {
    const base = project(x, y, 0, 0, cfg, floorFilter);
    const trunkTop = project(x, y, 0, 8 * size, cfg, floorFilter);
    const r = (floorFilter === 'all' ? 8 : 11) * size;
    return (
      <g key={`tree-${idx}`} opacity="0.88">
        <ellipse cx={base.x + 2} cy={base.y + 2} rx={r * 0.9} ry={r * 0.45} fill="#020705" opacity="0.45" />
        <line x1={base.x} y1={base.y} x2={trunkTop.x} y2={trunkTop.y} stroke="#3B2F26" strokeWidth="2.2" />
        <circle cx={trunkTop.x} cy={trunkTop.y - r * 0.4} r={r} fill="#0F4D37" />
        <circle cx={trunkTop.x - r * 0.25} cy={trunkTop.y - r * 0.65} r={r * 0.7} fill="#177855" />
        <circle cx={trunkTop.x - r * 0.3} cy={trunkTop.y - r * 0.75} r={r * 0.35} fill="#34D399" opacity="0.55" />
      </g>
    );
  };

  return (
    <section
      aria-label="Interactive Isometric 3D Campus Explorer Map"
      className="flex flex-col overflow-hidden rounded-2xl border border-[#1C352B] bg-[#0A1511] shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
    >
      {/* Top Futuristic Map HUD Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#1C352B] bg-[#0B1713]/95 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-white uppercase">
            <Compass className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <span>Isometric Campus Explorer</span>
          </div>

          {/* Click mode selector */}
          <div
            className="inline-flex items-center rounded-lg border border-[#1C352B] bg-[#07100D] p-0.5 text-[11px] font-semibold"
            role="group"
            aria-label="Map click mode"
          >
            <button
              type="button"
              onClick={() => setClickMode('origin')}
              className={`rounded-md px-2 py-1 transition ${
                clickMode === 'origin'
                  ? 'bg-emerald-500 text-[#050B09]'
                  : 'text-[#9FB4AC] hover:text-white'
              }`}
            >
              Set Start
            </button>
            <button
              type="button"
              onClick={() => setClickMode('destination')}
              className={`rounded-md px-2 py-1 transition ${
                clickMode === 'destination'
                  ? 'bg-emerald-500 text-[#050B09]'
                  : 'text-[#9FB4AC] hover:text-white'
              }`}
            >
              Set Goal
            </button>
          </div>
        </div>

        {/* Floor Exploration Switcher + Camera Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center gap-0.5 rounded-lg border border-[#1C352B] bg-[#07100D] p-0.5 text-[11px] font-bold"
            role="group"
            aria-label="Floor selector"
          >
            <button
              type="button"
              onClick={() => onChangeFloor('all')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 uppercase transition ${
                floorFilter === 'all'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                  : 'text-[#92ACA2] hover:text-white'
              }`}
            >
              <Layers className="h-3 w-3" aria-hidden="true" />
              All Floors
            </button>
            {([0, 1, 2] as const).map((fl) => (
              <button
                key={fl}
                type="button"
                onClick={() => onChangeFloor(fl)}
                className={`rounded-md px-2.5 py-1 uppercase transition ${
                  floorFilter === fl
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40'
                    : 'text-[#92ACA2] hover:text-white'
                }`}
              >
                {FLOOR_META[fl].shortLabel}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-lg border border-[#1C352B] bg-[#07100D] p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.18).toFixed(2))))}
              aria-label="Zoom out"
              className="rounded-md p-1.5 text-[#9FB4AC] transition hover:bg-[#142720] hover:text-white"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.1, Number((z + 0.18).toFixed(2))))}
              aria-label="Zoom in"
              className="rounded-md p-1.5 text-[#9FB4AC] transition hover:bg-[#142720] hover:text-white"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              aria-label="Reset camera view"
              title="Reset camera view"
              className="rounded-md p-1.5 text-[#9FB4AC] transition hover:bg-[#142720] hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Isometric 3D Canvas */}
      <div className="relative overflow-hidden bg-[#060E0B]">
        {/* Subtle holographic ambient grid backdrop */}
        <svg
          viewBox={viewBox}
          className={`h-auto w-full touch-none select-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          role="img"
          aria-label="Isometric three-floor campus explorer showing buildings, lifts, ramps, stairs, and accessible routes."
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onWheel={handleWheel}
        >
          <defs>
            <radialGradient id="holo-bg" cx="50%" cy="48%" r="60%">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.11" />
              <stop offset="55%" stopColor="#081611" stopOpacity="0.05" />
              <stop offset="100%" stopColor="#050B09" stopOpacity="0" />
            </radialGradient>

            <pattern id="iso-dot-grid" width="28" height="28" patternUnits="userSpaceOnUse">
              <circle cx="14" cy="14" r="0.9" fill="#1F3D32" opacity="0.65" />
            </pattern>

            <filter id="emerald-glow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <filter id="emerald-glow-soft" x="-15%" y="-15%" width="130%" height="130%">
              <feGaussianBlur stdDeviation="2.2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <filter id="red-glow" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <rect x="-400" y="-400" width={cfg.viewW + 800} height={cfg.viewH + 800} fill="url(#iso-dot-grid)" />
          <rect x="0" y="0" width={cfg.viewW} height={cfg.viewH} fill="url(#holo-bg)" />

          {/* Stacked 3D Isometric Floors */}
          {visibleFloors.map((floor) => {
            const p0 = project(0, 0, floor, 0, cfg, floorFilter);
            const p1 = project(FLOOR_FOOTPRINT.width, 0, floor, 0, cfg, floorFilter);
            const p2 = project(FLOOR_FOOTPRINT.width, FLOOR_FOOTPRINT.height, floor, 0, cfg, floorFilter);
            const p3 = project(0, FLOOR_FOOTPRINT.height, floor, 0, cfg, floorFilter);

            const slabThickness = floorFilter === 'all' ? 11 : 18;
            const d1 = { x: p1.x, y: p1.y + slabThickness };
            const d2 = { x: p2.x, y: p2.y + slabThickness };
            const d3 = { x: p3.x, y: p3.y + slabThickness };

            const plate = getFloorPlateColor(floor);
            const floorNodes = graph.nodes.filter((n) => n.floor === floor && n.roomShape);
            const sortedBuildings = [...floorNodes].sort(
              (a, b) => a.localPos.x + a.localPos.y - (b.localPos.x + b.localPos.y),
            );
            const floorEdges = graph.edges.filter((e) => {
              const s = nodeMap.get(e.source);
              const d = nodeMap.get(e.destination);
              return s && d && s.floor === floor && d.floor === floor;
            });

            const floorLabelAnchor = project(-16, 178, floor, 8, cfg, floorFilter);

            return (
              <g key={`floor-${floor}`} className="iso-floor-transition">
                {/* Floor ambient shadow */}
                <polygon
                  points={toPointsStr([
                    { x: p0.x, y: p0.y + 22 },
                    { x: p1.x, y: p1.y + 22 },
                    { x: p2.x, y: p2.y + 26 },
                    { x: p3.x, y: p3.y + 22 },
                  ])}
                  fill="#010403"
                  opacity="0.58"
                />

                {/* 3D Slab Side Edges */}
                <polygon points={toPointsStr([p3, p2, d2, d3])} fill={plate.edgeL} stroke={plate.stroke} strokeWidth="0.7" />
                <polygon points={toPointsStr([p2, p1, d1, d2])} fill={plate.edgeR} stroke={plate.stroke} strokeWidth="0.7" />

                {/* Main Floor Deck */}
                <polygon
                  points={toPointsStr([p0, p1, p2, p3])}
                  fill={plate.deck}
                  fillOpacity={floorFilter === 'all' ? 0.9 : 0.96}
                  stroke={plate.stroke}
                  strokeWidth="1.4"
                />

                {/* Subtle inner architectural grid lines on deck */}
                {[130, 260, 390].map((gx) => {
                  const a = project(gx, 0, floor, 0.5, cfg, floorFilter);
                  const b = project(gx, FLOOR_FOOTPRINT.height, floor, 0.5, cfg, floorFilter);
                  return <line key={`gx-${gx}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#1B3A2F" strokeWidth="0.7" opacity="0.55" />;
                })}
                {[90, 180, 270].map((gy) => {
                  const a = project(0, gy, floor, 0.5, cfg, floorFilter);
                  const b = project(FLOOR_FOOTPRINT.width, gy, floor, 0.5, cfg, floorFilter);
                  return <line key={`gy-${gy}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#1B3A2F" strokeWidth="0.7" opacity="0.55" />;
                })}

                {/* Lush emerald landscape lawn strips on Ground Floor */}
                {floor === 0 && (
                  <g opacity="0.75">
                    {(() => {
                      const g0 = project(16, 108, 0, 0.4, cfg, floorFilter);
                      const g1 = project(52, 108, 0, 0.4, cfg, floorFilter);
                      const g2 = project(52, 178, 0, 0.4, cfg, floorFilter);
                      const g3 = project(16, 178, 0, 0.4, cfg, floorFilter);
                      return <polygon points={toPointsStr([g0, g1, g2, g3])} fill="#0F3526" stroke="#1F6A4C" strokeWidth="0.8" />;
                    })()}
                    {(() => {
                      const g0 = project(178, 22, 0, 0.4, cfg, floorFilter);
                      const g1 = project(342, 22, 0, 0.4, cfg, floorFilter);
                      const g2 = project(342, 74, 0, 0.4, cfg, floorFilter);
                      const g3 = project(178, 74, 0, 0.4, cfg, floorFilter);
                      return <polygon points={toPointsStr([g0, g1, g2, g3])} fill="#0F3526" stroke="#1F6A4C" strokeWidth="0.8" />;
                    })()}
                  </g>
                )}

                {/* Floor Level Floating Tag */}
                <g transform={`translate(${floorLabelAnchor.x - 16}, ${floorLabelAnchor.y})`}>
                  <rect x="-52" y="-11" width="104" height="22" rx="11" fill="#0B1914" stroke="#34D399" strokeWidth="1" strokeOpacity="0.65" />
                  <text x="0" y="3.5" textAnchor="middle" fontSize="9.2" fontWeight="800" fill="#6EE7B7" letterSpacing="0.06em">
                    {FLOOR_META[floor].code} · {FLOOR_META[floor].shortLabel}
                  </text>
                </g>

                {/* Ground Pathways / Corridors / Ramps / Closed / Unknown */}
                <g>
                  {floorEdges.map((edge) => {
                    const s = nodeMap.get(edge.source);
                    const d = nodeMap.get(edge.destination);
                    if (!s || !d) return null;
                    const pts = buildEdgeScreenPoints(edge, s, d, cfg, floorFilter);
                    const pathStr = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
                    const { isStairs, isClosed, isUnknown } = getEdgeStyle(edge);
                    const isOnRoute = activeEdgeIds.has(edge.id);
                    const isHighlighted = highlightedEdgeId === edge.id;
                    const isRecentlyClosed = recentlyClosedEdgeId === edge.id;
                    const mid = samplePolyline(pts, 0.5);

                    let stroke = '#2A5545';
                    let width = floorFilter === 'all' ? 5 : 7;
                    let dash: string | undefined;

                    if (isStairs) {
                      stroke = '#F59E0B';
                      width = 2.6;
                      dash = '4 4';
                    } else if (isClosed) {
                      stroke = '#EF4444';
                      width = 3.8;
                      dash = '6 5';
                    } else if (isUnknown) {
                      stroke = '#94A3B8';
                      width = 3;
                      dash = '5 5';
                    } else if (edge.connectionType === 'ramp') {
                      stroke = '#10B981';
                      width = floorFilter === 'all' ? 4.5 : 6;
                    }

                    return (
                      <g key={edge.id} opacity={isOnRoute ? 0.35 : 0.95}>
                        <path
                          d={pathStr}
                          fill="none"
                          stroke={isHighlighted ? '#A7F3D0' : stroke}
                          strokeWidth={isHighlighted ? width + 3 : width}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeDasharray={dash}
                          filter={isClosed ? 'url(#red-glow)' : undefined}
                        />
                        {isRecentlyClosed && (
                          <circle cx={mid.x} cy={mid.y} r="18" fill="none" stroke="#EF4444" strokeWidth="2.5" className="animate-closure-shockwave" />
                        )}
                        {(isClosed || isUnknown || (edge.connectionType === 'ramp' && floorFilter !== 'all')) && (
                          <g transform={`translate(${mid.x}, ${mid.y - 6})`}>
                            <rect
                              x={isClosed ? -24 : isUnknown ? -30 : -19}
                              y="-7"
                              width={isClosed ? 48 : isUnknown ? 60 : 38}
                              height="14"
                              rx="7"
                              fill={isClosed ? '#450A0A' : isUnknown ? '#1E293B' : '#063326'}
                              stroke={isClosed ? '#F87171' : isUnknown ? '#94A3B8' : '#34D399'}
                              strokeWidth="0.9"
                            />
                            <text
                              x="0"
                              y="2.5"
                              textAnchor="middle"
                              fontSize="6.8"
                              fontWeight="800"
                              fill={isClosed ? '#FECACA' : isUnknown ? '#E2E8F0' : '#A7F3D0'}
                              letterSpacing="0.04em"
                            >
                              {isClosed ? 'CLOSED' : isUnknown ? 'UNKNOWN' : 'RAMP'}
                            </text>
                          </g>
                        )}
                      </g>
                    );
                  })}
                </g>

                {/* Active Route Glow on this floor (under buildings lightly + above) */}
                {projectedRoute &&
                  projectedRoute.segments
                    .filter((seg) => {
                      const s = nodeMap.get(seg.edge.source);
                      const d = nodeMap.get(seg.edge.destination);
                      return s && d && s.floor === floor && d.floor === floor;
                    })
                    .map((seg) => {
                      const dStr = seg.pts
                        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
                        .join(' ');
                      return (
                        <g key={`route-floor-${seg.edge.id}`} filter="url(#emerald-glow)">
                          <path d={dStr} fill="none" stroke="#10B981" strokeWidth={floorFilter === 'all' ? 5.5 : 8} strokeLinecap="round" strokeLinejoin="round" />
                          <path d={dStr} fill="none" stroke="#A7F3D0" strokeWidth={floorFilter === 'all' ? 2.4 : 3.4} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="6 10" className="animate-route-flow" />
                        </g>
                      );
                    })}

                {/* Lush Trees on Ground Floor */}
                {floor === 0 && GROUND_TREES.map((t, i) => renderIsoTree(t.x, t.y, t.size, i))}

                {/* Painter-sorted 3D Miniature Buildings */}
                {sortedBuildings.map((node) => renderIsoBuilding(node, floor))}
              </g>
            );
          })}

          {/* Vertical Lift & Stair Connectors across stacked floors (in All Floors mode) */}
          {floorFilter === 'all' && (
            <g aria-label="Vertical lifts and staircases">
              {verticalConnectors.map((edge) => {
                const s = nodeMap.get(edge.source);
                const d = nodeMap.get(edge.destination);
                if (!s || !d) return null;
                const p1 = project(s.localPos.x, s.localPos.y, s.floor, 22, cfg, floorFilter);
                const p2 = project(d.localPos.x, d.localPos.y, d.floor, 6, cfg, floorFilter);
                const { isStairs, isClosed } = getEdgeStyle(edge);
                const isOnRoute = activeEdgeIds.has(edge.id);
                const isRecentlyClosed = recentlyClosedEdgeId === edge.id;
                const mid = samplePolyline([p1, p2], 0.5);

                return (
                  <g key={`vert-${edge.id}`}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={
                        isClosed
                          ? '#EF4444'
                          : isStairs
                            ? '#F59E0B'
                            : isOnRoute
                              ? '#34D399'
                              : '#38BDF8'
                      }
                      strokeWidth={isOnRoute ? 5.5 : isClosed ? 3.8 : 2.6}
                      strokeDasharray={isStairs || isClosed ? '5 5' : undefined}
                      strokeLinecap="round"
                      filter={isOnRoute ? 'url(#emerald-glow)' : isClosed ? 'url(#red-glow)' : undefined}
                      opacity={isStairs ? 0.55 : 0.95}
                    />
                    {isOnRoute && (
                      <line
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke="#FFFFFF"
                        strokeWidth="2"
                        strokeDasharray="6 10"
                        className="animate-route-flow"
                      />
                    )}
                    {isRecentlyClosed && (
                      <circle cx={mid.x} cy={mid.y} r="20" fill="none" stroke="#EF4444" strokeWidth="2.5" className="animate-closure-shockwave" />
                    )}
                    {/* Vertical connector status pill */}
                    <g transform={`translate(${mid.x}, ${mid.y})`}>
                      <rect
                        x={isStairs ? -36 : isClosed ? -34 : -28}
                        y="-9"
                        width={isStairs ? 72 : isClosed ? 68 : 56}
                        height="18"
                        rx="9"
                        fill={isClosed ? '#450A0A' : isStairs ? '#2A1D08' : isOnRoute ? '#063D2B' : '#0A2530'}
                        stroke={isClosed ? '#F87171' : isStairs ? '#F59E0B' : isOnRoute ? '#34D399' : '#38BDF8'}
                        strokeWidth="1"
                      />
                      <text
                        x="0"
                        y="3"
                        textAnchor="middle"
                        fontSize="7.4"
                        fontWeight="800"
                        fill={isClosed ? '#FECACA' : isStairs ? '#FDE68A' : isOnRoute ? '#A7F3D0' : '#BAE6FD'}
                        letterSpacing="0.04em"
                      >
                        {isStairs ? 'STAIRS · NO' : isClosed ? 'LIFT CLOSED' : 'LIFT OPEN'}
                      </text>
                    </g>
                  </g>
                );
              })}
            </g>
          )}

          {/* Animated Glowing Navigation Orb moving along the real calculated route */}
          {orbPosition && (
            <g transform={`translate(${orbPosition.x}, ${orbPosition.y})`} filter="url(#emerald-glow)">
              <circle r="11" fill="#10B981" opacity="0.28" className="animate-beacon-pulse" />
              <circle r="6" fill="#34D399" stroke="#FFFFFF" strokeWidth="2" />
            </g>
          )}
        </svg>

        {/* Floating Next-Direction Gaming HUD (Bottom-Left) */}
        {activeRoute && currentStep && (
          <div className="absolute right-3 bottom-3 left-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/30 bg-[#081511]/92 px-3.5 py-2.5 shadow-[0_8px_28px_rgba(0,0,0,0.55)] backdrop-blur-md sm:right-auto sm:max-w-md">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                aria-label={isPlaying ? 'Pause route preview animation' : 'Play route preview animation'}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-emerald-300 transition hover:bg-emerald-500/30"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold tracking-wider text-emerald-400 uppercase">
                    Step {currentStep.index + 1}/{activeRoute.steps.length}
                  </span>
                  <span className="text-[10px] font-semibold text-[#92ACA2]">
                    {activeRoute.totalDistance} m · ~{activeRoute.estimatedMinutes} min
                  </span>
                </div>
                <p className="truncate text-xs font-bold text-white">
                  {currentStep.step.instruction}
                </p>
                {/* Live journey progress bar */}
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[#1C352B]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-300 transition-[width] duration-100"
                    style={{ width: `${Math.round(progress * 100)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Interactive Building Inspector Card (Top-Right) */}
        {inspectedNode && (
          <div className="absolute top-3 right-3 hidden w-64 rounded-xl border border-[#244639] bg-[#081511]/94 p-3.5 shadow-[0_8px_30px_rgba(0,0,0,0.55)] backdrop-blur-md md:block">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-mono text-[9.5px] font-bold tracking-widest text-emerald-400 uppercase">
                  {FLOOR_META[inspectedNode.floor].label} · {inspectedNode.zone}
                </span>
                <h3 className="font-display mt-0.5 text-sm font-bold text-white">
                  {inspectedNode.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInspectedNode(null)}
                aria-label="Close building info"
                className="rounded-md p-0.5 text-[#92ACA2] hover:bg-[#142720] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#A7C0B6]">
              {inspectedNode.description}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              {inspectedNode.amenities.slice(0, 3).map((a) => (
                <span
                  key={a}
                  className="rounded-md border border-[#1C352B] bg-[#0F211B] px-1.5 py-0.5 text-[9.5px] font-medium text-emerald-200"
                >
                  {a}
                </span>
              ))}
            </div>
            {inspectedNode.isSelectableDestination && (
              <div className="mt-2.5 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectNode(inspectedNode.id, 'origin')}
                  className="flex-1 rounded-lg border border-[#244639] bg-[#0F211B] px-2 py-1 text-[10px] font-bold text-emerald-300 transition hover:bg-emerald-500/20"
                >
                  Start Here
                </button>
                <button
                  type="button"
                  onClick={() => onSelectNode(inspectedNode.id, 'destination')}
                  className="flex-1 rounded-lg bg-emerald-500 px-2 py-1 text-[10px] font-bold text-[#050B09] transition hover:bg-emerald-400"
                >
                  Route Here
                </button>
              </div>
            )}
          </div>
        )}

        {/* Single-floor vertical transfer note */}
        {floorFilter !== 'all' && activeRoute && activeRoute.liftUsage.length > 0 && (
          <div className="absolute top-3 left-3 flex items-center gap-2 rounded-lg border border-sky-400/35 bg-[#081A22]/92 px-3 py-1.5 text-[11px] font-semibold text-sky-200 backdrop-blur-sm">
            <ArrowUpDown className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
            <span>Route connects across floors via {activeRoute.liftUsage.join(' & ')}</span>
          </div>
        )}
      </div>

      {/* Dedicated No-Route Alert Bar (clear of 3D geometry) */}
      {hasNoRoute && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-red-500/40 bg-red-950/70 px-4 py-2.5 text-xs font-bold text-red-100">
          <Ban className="h-4 w-4 shrink-0 text-red-400" aria-hidden="true" />
          <span>ACCESS ROUTE UNAVAILABLE — No verified step-free vertical connection exists. Stairs are never recommended.</span>
        </div>
      )}

      {/* High-Contrast Accessible Legend (Icons + Text + Color) */}
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-t border-[#1C352B] bg-[#0B1612] px-4 py-3 text-[11px] text-[#B7CCC4]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
            Verified Route
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            OPEN
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-red-300">
            <Ban className="h-3.5 w-3.5 text-red-400" aria-hidden="true" />
            CLOSED
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
            <HelpCircle className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            UNKNOWN
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            STAIRS (Excluded)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-200">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            RAMP
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-sky-200">
            <ArrowUpDown className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
            LIFT
          </span>
        </div>

        <span className="inline-flex items-center gap-1 text-[10.5px] text-[#7D998E]">
          <MapPin className="h-3 w-3" aria-hidden="true" />
          Drag to pan · Ctrl+Scroll to zoom · Click building to inspect
        </span>
      </div>
    </section>
  );
}
