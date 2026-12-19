import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Ban,
  CheckCircle2,
  CornerUpLeft,
  CornerUpRight,
  DoorOpen,
  Flag,
  HelpCircle,
  Home,
  Map as MapIcon,
  MapPin,
  Maximize2,
  MoveRight,
  Navigation,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Trees,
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
import { CampusAvatar, FacilityIllustration } from './FacilityIllustration';

export type MapViewMode = 'full-floor' | 'live-nav';

interface RealisticCampusMapProps {
  graph: CampusGraph;
  originId: string;
  destinationId: string;
  activeRoute: RouteOption | null;
  hasNoRoute: boolean;
  floorView: FloorLevel;
  onChangeFloor: (floor: FloorLevel) => void;
  onSelectNode: (nodeId: string, role: 'origin' | 'destination') => void;
  highlightedEdgeId?: string | null;
  recentlyClosedEdgeId?: string | null;
  // Navigation view mode (Full Floor Map | Live Navigation)
  mapViewMode: MapViewMode;
  onChangeMapViewMode: (mode: MapViewMode) => void;
  // Live Demo Tracking state
  isTracking: boolean;
  isPaused: boolean;
  navProgress: number; // 0..1
  onStartTracking: () => void;
  onTogglePause: () => void;
  onRestartTracking: () => void;
  onExitTracking: () => void;
  onRecalculate: () => void;
  onSimulateLiftClosure: () => void;
  simulatingMidTripClosure: boolean;
  operationalLifts: number;
  totalLifts: number;
  closedCount: number;
  floorFilterOverride?: FloorFilter;
}

interface IsoCfg {
  originX: number;
  originY: number;
  scaleX: number;
  scaleY: number;
  viewW: number;
  viewH: number;
}

const ISO: IsoCfg = {
  originX: 472,
  originY: 84,
  scaleX: 0.96,
  scaleY: 0.48,
  viewW: 1120,
  viewH: 632,
};

function p(lx: number, ly: number, z = 0): MapPoint {
  return {
    x: ISO.originX + (lx - ly) * ISO.scaleX,
    y: ISO.originY + (lx + ly) * ISO.scaleY - z,
  };
}

function pts(list: MapPoint[]): string {
  return list.map((pt) => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
}

function isoRect(x: number, y: number, w: number, h: number, z = 0): string {
  return pts([p(x, y, z), p(x + w, y, z), p(x + w, y + h, z), p(x, y + h, z)]);
}

function isoBox(
  x: number,
  y: number,
  w: number,
  h: number,
  zBase: number,
  height: number,
  topFill: string,
  leftFill: string,
  rightFill: string,
  stroke = 'rgba(0,0,0,0.14)',
  strokeWidth = 0.6,
) {
  const b1 = p(x + w, y, zBase);
  const b2 = p(x + w, y + h, zBase);
  const b3 = p(x, y + h, zBase);
  const t0 = p(x, y, zBase + height);
  const t1 = p(x + w, y, zBase + height);
  const t2 = p(x + w, y + h, zBase + height);
  const t3 = p(x, y + h, zBase + height);
  return (
    <g>
      <polygon points={pts([b3, b2, t2, t3])} fill={leftFill} stroke={stroke} strokeWidth={strokeWidth} />
      <polygon points={pts([b2, b1, t1, t2])} fill={rightFill} stroke={stroke} strokeWidth={strokeWidth} />
      <polygon points={pts([t0, t1, t2, t3])} fill={topFill} stroke={stroke} strokeWidth={strokeWidth} />
    </g>
  );
}

/** Realistic multi-shade outdoor tree with natural ground shadow */
function RealisticTree({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  const g = p(x, y, 0);
  const trunkTop = p(x, y, 10 * s);
  const r = 13 * s;
  return (
    <g>
      <ellipse cx={g.x + 8 * s} cy={g.y + 4 * s} rx={r * 1.15} ry={r * 0.55} fill="#5C7557" opacity="0.32" />
      <line x1={g.x} y1={g.y} x2={trunkTop.x} y2={trunkTop.y} stroke="#6E4E37" strokeWidth={3.2 * s} strokeLinecap="round" />
      <circle cx={trunkTop.x + 3 * s} cy={trunkTop.y - r * 0.2} r={r * 0.78} fill="#4D8047" />
      <circle cx={trunkTop.x - 4 * s} cy={trunkTop.y - r * 0.35} r={r * 0.85} fill="#5E9954" />
      <circle cx={trunkTop.x} cy={trunkTop.y - r * 0.65} r={r * 0.78} fill="#72B065" />
      <circle cx={trunkTop.x - 4 * s} cy={trunkTop.y - r * 0.88} r={r * 0.4} fill="#95CF85" opacity="0.7" />
    </g>
  );
}

/** Outdoor wooden park bench */
function ParkBench({ x, y }: { x: number; y: number }) {
  return (
    <g>
      {isoBox(x, y, 22, 8, 0, 4, '#A47148', '#7F5539', '#6C462F', 'rgba(0,0,0,0.18)', 0.5)}
      {isoBox(x, y, 22, 2.5, 4, 5, '#B08968', '#8C6239', '#6C462F', 'rgba(0,0,0,0.15)', 0.4)}
    </g>
  );
}

/** Returns room dimensions in local floor coordinates */
function getRoomBox(node: CampusNode): { x: number; y: number; w: number; h: number; wallH: number } {
  const cx = node.localPos.x;
  const cy = node.localPos.y;
  switch (node.category) {
    case 'library':
      return { x: cx - 64, y: cy - 42, w: 128, h: 84, wallH: 18 };
    case 'auditorium':
      return { x: cx - 56, y: cy - 44, w: 112, h: 88, wallH: 20 };
    case 'lab':
      return { x: cx - 54, y: cy - 42, w: 108, h: 84, wallH: 18 };
    case 'cafeteria':
      return { x: cx - 52, y: cy - 42, w: 104, h: 84, wallH: 16 };
    case 'classroom':
    case 'department':
      return { x: cx - 52, y: cy - 40, w: 104, h: 80, wallH: 16 };
    case 'reception':
      return { x: cx - 58, y: cy - 32, w: 116, h: 64, wallH: 15 };
    case 'restroom':
      return { x: cx - 40, y: cy - 34, w: 80, h: 68, wallH: 15 };
    case 'lift':
      return { x: cx - 28, y: cy - 26, w: 56, h: 52, wallH: 24 };
    case 'entrance':
      return { x: cx - 44, y: cy - 22, w: 88, h: 44, wallH: 14 };
    case 'lounge':
      return { x: cx - 54, y: cy - 28, w: 108, h: 56, wallH: 13 };
    default:
      return { x: cx - 50, y: cy - 34, w: 100, h: 68, wallH: 14 };
  }
}

/** Sample point & angle along projected polyline */
function samplePolyline(ptsList: MapPoint[], t: number): { point: MapPoint; angle: number } {
  if (ptsList.length === 0) return { point: { x: 0, y: 0 }, angle: 0 };
  if (ptsList.length === 1) return { point: ptsList[0], angle: 0 };

  let total = 0;
  const lens: number[] = [];
  for (let i = 0; i < ptsList.length - 1; i += 1) {
    const l = Math.hypot(ptsList[i + 1].x - ptsList[i].x, ptsList[i + 1].y - ptsList[i].y);
    lens.push(l);
    total += l;
  }
  if (total <= 0) return { point: ptsList[0], angle: 0 };

  let target = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < lens.length; i += 1) {
    if (target <= lens[i] || i === lens.length - 1) {
      const ratio = lens[i] > 0 ? target / lens[i] : 0;
      const a = ptsList[i];
      const b = ptsList[i + 1];
      return {
        point: { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio },
        angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      };
    }
    target -= lens[i];
  }
  return { point: ptsList[ptsList.length - 1], angle: 0 };
}

/** Builds clean directional screen points on a given floor for any route segment */
function edgeToFloorPoints(
  edge: CampusEdge,
  fromNode: CampusNode,
  toNode: CampusNode,
): MapPoint[] {
  const forward = edge.source === fromNode.id;
  const wps = edge.waypoints ? (forward ? edge.waypoints : [...edge.waypoints].reverse()) : [];
  return [
    p(fromNode.localPos.x, fromNode.localPos.y, 2.2),
    ...wps.map((wp) => p(wp.x, wp.y, 2.2)),
    p(toNode.localPos.x, toNode.localPos.y, 2.2),
  ];
}

/** Split polyline into traveled (behind blue dot) and remaining (ahead) */
function splitPolyline(ptsList: MapPoint[], t: number): { traveled: MapPoint[]; remaining: MapPoint[] } {
  if (ptsList.length < 2) return { traveled: [], remaining: ptsList };
  let total = 0;
  const lens: number[] = [];
  for (let i = 0; i < ptsList.length - 1; i += 1) {
    const l = Math.hypot(ptsList[i + 1].x - ptsList[i].x, ptsList[i + 1].y - ptsList[i].y);
    lens.push(l);
    total += l;
  }
  if (total <= 0) return { traveled: [], remaining: ptsList };
  const target = Math.max(0, Math.min(1, t)) * total;
  let acc = 0;
  const traveled: MapPoint[] = [ptsList[0]];
  const remaining: MapPoint[] = [];

  for (let i = 0; i < lens.length; i += 1) {
    const segEnd = acc + lens[i];
    if (segEnd <= target) {
      traveled.push(ptsList[i + 1]);
    } else if (acc < target) {
      const ratio = lens[i] > 0 ? (target - acc) / lens[i] : 0;
      const mid = {
        x: ptsList[i].x + (ptsList[i + 1].x - ptsList[i].x) * ratio,
        y: ptsList[i].y + (ptsList[i + 1].y - ptsList[i].y) * ratio,
      };
      traveled.push(mid);
      remaining.push(mid, ptsList[i + 1]);
    } else {
      if (remaining.length === 0) remaining.push(ptsList[i]);
      remaining.push(ptsList[i + 1]);
    }
    acc = segEnd;
  }
  return { traveled, remaining };
}

/** Generates Google Maps-style directional chevrons along a route line */
function RouteArrows({ ptsList, color = '#FFFFFF' }: { ptsList: MapPoint[]; color?: string }) {
  if (ptsList.length < 2) return null;
  let total = 0;
  for (let i = 0; i < ptsList.length - 1; i += 1) {
    total += Math.hypot(ptsList[i + 1].x - ptsList[i].x, ptsList[i + 1].y - ptsList[i].y);
  }
  const count = Math.max(1, Math.min(8, Math.floor(total / 68)));
  const items = [];
  for (let i = 1; i <= count; i += 1) {
    const { point, angle } = samplePolyline(ptsList, i / (count + 1));
    items.push(
      <g key={i} transform={`translate(${point.x.toFixed(1)}, ${point.y.toFixed(1)}) rotate(${angle.toFixed(1)})`}>
        <path
          d="M -3.5 -3 L 2.5 0 L -3.5 3"
          fill="none"
          stroke={color}
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>,
    );
  }
  return <g>{items}</g>;
}

/** Crisp architectural interior detailing for every campus facility */
function FacilityCutaway({
  node,
  isLiftClosed,
  isOrigin,
  isDest,
  hasNoRoute,
  onClick,
  onHover,
}: {
  node: CampusNode;
  isLiftClosed: boolean;
  isOrigin: boolean;
  isDest: boolean;
  hasNoRoute: boolean;
  onClick: () => void;
  onHover: (node: CampusNode | null) => void;
}) {
  const { x, y, w, h, wallH } = getRoomBox(node);

  // Digital Twin architectural glass/slate cutaway floor palette
  const floorColor =
    node.category === 'restroom'
      ? '#143054'
      : node.category === 'library'
        ? '#2B2430'
        : node.category === 'cafeteria'
          ? '#2E2528'
          : node.category === 'auditorium'
            ? '#261B44'
            : node.category === 'lab'
              ? '#112E47'
              : node.category === 'classroom'
                ? '#1A2744'
                : node.category === 'department'
                  ? '#17284E'
                  : node.category === 'lift'
                    ? isLiftClosed
                      ? '#471216'
                      : '#143359'
                    : node.category === 'lounge'
                      ? '#15313B'
                      : '#162544';

  const wallColor =
    node.category === 'lab'
      ? '#22D3EE'
      : node.category === 'lift'
        ? isLiftClosed
          ? '#DC2626'
          : '#38BDF8'
        : node.category === 'auditorium'
          ? '#5B21B6'
          : node.category === 'entrance'
            ? '#0EA5E9'
            : '#2A4070';

  const wallRight =
    node.category === 'lab'
      ? '#0891B2'
      : node.category === 'lift'
        ? isLiftClosed
          ? '#991B1B'
          : '#1D4ED8'
        : '#1E3158';

  const outline = isOrigin
    ? '#22D3EE'
    : isDest
      ? hasNoRoute
        ? '#EF4444'
        : '#A78BFA'
      : isLiftClosed
        ? '#EF4444'
        : '#3B82F6';

  // Build cutaway back walls (left-back & right-back only, leaving front open like a real architectural model!)
  const bBack = p(x, y, 0);
  const bLeft = p(x, y + h, 0);
  const bRight = p(x + w, y, 0);
  const tBack = p(x, y, wallH);
  const tLeft = p(x, y + h, wallH);
  const tRight = p(x + w, y, wallH);

  const labelPos = p(x + w / 2, y + h / 2, wallH + 14);

  return (
    <g
      data-node-interactive="true"
      role={node.isSelectableDestination ? 'button' : undefined}
      tabIndex={node.isSelectableDestination ? 0 : undefined}
      aria-label={`${node.name} on ${FLOOR_META[node.floor].label}${isLiftClosed ? ', currently closed' : ''}`}
      className="cursor-pointer outline-none"
      onClick={onClick}
      onMouseEnter={() => onHover(node)}
      onMouseLeave={() => onHover(null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      }}
    >
      {/* Realistic soft sunlight shadow */}
      <polygon
        points={isoRect(x + 6, y + 6, w, h, -0.5)}
        fill="#3C4043"
        opacity="0.14"
      />

      {/* Interior floor slab */}
      <polygon
        points={isoRect(x, y, w, h, 0.8)}
        fill={floorColor}
        stroke={outline}
        strokeWidth={isOrigin || isDest || isLiftClosed ? 2.2 : 1.1}
      />

      {/* Back cutaway walls (interior faces visible) */}
      <polygon
        points={pts([bBack, bLeft, tLeft, tBack])}
        fill={wallColor}
        fillOpacity={node.category === 'lab' ? 0.65 : 1}
        stroke="rgba(0,0,0,0.14)"
        strokeWidth="0.7"
      />
      <polygon
        points={pts([bBack, bRight, tRight, tBack])}
        fill={wallRight}
        fillOpacity={node.category === 'lab' ? 0.55 : 1}
        stroke="rgba(0,0,0,0.14)"
        strokeWidth="0.7"
      />

      {/* ===================== REALISTIC FACILITY INTERIORS ===================== */}

      {/* INNOVATION LAB / ROBOTICS LAB: Glass walls, collaborative worktables, glowing screens & robotic arm! */}
      {node.category === 'lab' && (
        <g>
          {/* Whiteboard on right back wall */}
          <polygon points={pts([p(x + 22, y + 1, 5), p(x + w - 20, y + 1, 5), p(x + w - 20, y + 1, 14), p(x + 22, y + 1, 14)])} fill="#FFFFFF" stroke="#5F9EA0" strokeWidth="0.8" />
          {/* Worktable 1 + monitors */}
          {isoBox(x + 12, y + 18, 42, 18, 1, 6, '#FFFFFF', '#DCE3EA', '#C4CFD9')}
          {isoBox(x + 18, y + 20, 9, 4, 7, 5, '#1F2937', '#3B82F6', '#1D4ED8')}
          {isoBox(x + 36, y + 20, 9, 4, 7, 5, '#1F2937', '#10B981', '#047857')}
          {/* Worktable 2 */}
          {isoBox(x + 14, y + 52, 42, 18, 1, 6, '#FFFFFF', '#DCE3EA', '#C4CFD9')}
          {isoBox(x + 22, y + 56, 10, 4, 7, 5, '#1F2937', '#60A5FA', '#2563EB')}
          {/* Robotics station safety pad + articulated yellow robot arm */}
          <polygon points={isoRect(x + w - 38, y + 40, 28, 30, 1.1)} fill="#FEF08A" stroke="#CA8A04" strokeWidth="0.8" opacity="0.8" />
          {isoBox(x + w - 30, y + 48, 12, 12, 1.2, 5, '#374151', '#1F2937', '#111827')}
          <line x1={p(x + w - 24, y + 54, 6).x} y1={p(x + w - 24, y + 54, 6).y} x2={p(x + w - 24, y + 48, 18).x} y2={p(x + w - 24, y + 48, 18).y} stroke="#F59E0B" strokeWidth="3.2" strokeLinecap="round" />
          <line x1={p(x + w - 24, y + 48, 18).x} y1={p(x + w - 24, y + 48, 18).y} x2={p(x + w - 14, y + 44, 21).x} y2={p(x + w - 14, y + 44, 21).y} stroke="#D97706" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx={p(x + w - 14, y + 44, 21).x} cy={p(x + w - 14, y + 44, 21).y} r="2.2" fill="#374151" />
          {/* Transparent glass front railing */}
          <polygon points={pts([p(x, y + h, 1), p(x + w, y + h, 1), p(x + w, y + h, 8), p(x, y + h, 8)])} fill="#BAE6FD" opacity="0.28" stroke="#38BDF8" strokeWidth="0.7" />
        </g>
      )}

      {/* ACCESSIBLE RESTROOM: Ceramic tiles, stall partition, white toilet bowl/tank, sink, WC wheelchair icon */}
      {node.category === 'restroom' && (
        <g>
          {/* Tile grid lines */}
          {[20, 40, 60].map((dx) => (
            <line key={dx} x1={p(x + dx, y, 1).x} y1={p(x + dx, y, 1).y} x2={p(x + dx, y + h, 1).x} y2={p(x + dx, y + h, 1).y} stroke="#BBDEFB" strokeWidth="0.6" />
          ))}
          {/* Privacy stall wall */}
          {isoBox(x + 36, y + 2, 3, 38, 1, 11, '#90CAF9', '#64B5F6', '#42A5F5')}
          {/* Toilet cistern & bowl */}
          {isoBox(x + 12, y + 6, 14, 7, 1, 9, '#FFFFFF', '#E5E7EB', '#D1D5DB')}
          {isoBox(x + 13, y + 13, 12, 14, 1, 5.5, '#FFFFFF', '#E5E7EB', '#D1D5DB')}
          {/* Blue grab rails */}
          <line x1={p(x + 5, y + 8, 7).x} y1={p(x + 5, y + 8, 7).y} x2={p(x + 5, y + 28, 7).x} y2={p(x + 5, y + 28, 7).y} stroke="#1A73E8" strokeWidth="1.8" strokeLinecap="round" />
          {/* Sink vanity counter */}
          {isoBox(x + 48, y + 6, 24, 14, 1, 7, '#FFFFFF', '#E0E7EF', '#CBD5E1')}
          <ellipse cx={p(x + 60, y + 13, 8.2).x} cy={p(x + 60, y + 13, 8.2).y} rx="5" ry="2.8" fill="#BFDBFE" stroke="#60A5FA" strokeWidth="0.6" />
          {/* Mirror on back wall */}
          <polygon points={pts([p(x + 50, y + 1, 9), p(x + 70, y + 1, 9), p(x + 70, y + 1, 14), p(x + 50, y + 1, 14)])} fill="#DBEAFE" stroke="#60A5FA" strokeWidth="0.6" />
          {/* Floor wheelchair turning space ring */}
          <ellipse cx={p(x + 36, y + 48, 1.2).x} cy={p(x + 36, y + 48, 1.2).y} rx="12" ry="6" fill="#E8F0FE" stroke="#1A73E8" strokeWidth="1" strokeDasharray="3 2" />
          <text x={p(x + 36, y + 48, 1.5).x} y={p(x + 36, y + 48, 1.5).y + 2.5} textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#174EA6">WC</text>
        </g>
      )}

      {/* MAIN LIBRARY: Oak bookshelves with colorful book spines + reading tables */}
      {node.category === 'library' && (
        <g>
          {/* 3 rows of wooden bookshelf stacks */}
          {[10, 32, 54].map((ox, i) => (
            <g key={ox}>
              {isoBox(x + ox, y + 8, 10, 44, 1, 11, '#A47148', '#7F5539', '#613E28')}
              {/* Colorful book stripes */}
              <polygon
                points={pts([p(x + ox + 10, y + 10, 4), p(x + ox + 10, y + 50, 4), p(x + ox + 10, y + 50, 9), p(x + ox + 10, y + 10, 9)])}
                fill={i === 0 ? '#3B82F6' : i === 1 ? '#10B981' : '#D97706'}
                opacity="0.7"
              />
            </g>
          ))}
          {/* Reading tables & quiet study chairs */}
          {isoBox(x + 80, y + 14, 34, 18, 1, 5.5, '#EADBC8', '#CBB59B', '#B09678')}
          {isoBox(x + 80, y + 48, 34, 18, 1, 5.5, '#EADBC8', '#CBB59B', '#B09678')}
          {/* Small green study lamps */}
          <circle cx={p(x + 97, y + 23, 8).x} cy={p(x + 97, y + 23, 8).y} r="2.2" fill="#137333" />
          <circle cx={p(x + 97, y + 57, 8).x} cy={p(x + 97, y + 57, 8).y} r="2.2" fill="#137333" />
        </g>
      )}

      {/* CAFETERIA: Serving counters, dining tables, chairs & umbrella */}
      {node.category === 'cafeteria' && (
        <g>
          {/* Serving counter with colorful tray line */}
          {isoBox(x + 8, y + 8, w - 18, 14, 1, 7, '#F3F4F6', '#D1D5DB', '#9CA3AF')}
          {isoBox(x + 14, y + 11, 14, 7, 8, 1.5, '#FCA5A5', '#EF4444', '#DC2626')}
          {isoBox(x + 34, y + 11, 14, 7, 8, 1.5, '#FDE68A', '#F59E0B', '#D97706')}
          {isoBox(x + 54, y + 11, 14, 7, 8, 1.5, '#A7F3D0', '#10B981', '#059669')}
          {/* 3 Dining Tables */}
          {isoBox(x + 12, y + 40, 22, 16, 1, 5, '#D4A373', '#B08968', '#8C6239')}
          {isoBox(x + 48, y + 40, 22, 16, 1, 5, '#D4A373', '#B08968', '#8C6239')}
          {isoBox(x + 28, y + 62, 26, 14, 1, 5, '#D4A373', '#B08968', '#8C6239')}
          {/* Cafe chairs */}
          <circle cx={p(x + 23, y + 36, 3.5).x} cy={p(x + 23, y + 36, 3.5).y} r="2.2" fill="#4B5563" />
          <circle cx={p(x + 59, y + 36, 3.5).x} cy={p(x + 59, y + 36, 3.5).y} r="2.2" fill="#4B5563" />
          {/* Patio umbrella */}
          <ellipse cx={p(x + 86, y + 64, 12).x} cy={p(x + 86, y + 64, 12).y} rx="12" ry="6.5" fill="#137333" stroke="#0D5224" strokeWidth="0.7" />
        </g>
      )}

      {/* CLASSROOM: Desks, chairs, whiteboard & projector */}
      {node.category === 'classroom' && (
        <g>
          {/* Front whiteboard & screen */}
          <polygon points={pts([p(x + 18, y + 1, 5), p(x + w - 18, y + 1, 5), p(x + w - 18, y + 1, 13), p(x + 18, y + 1, 13)])} fill="#FFFFFF" stroke="#64748B" strokeWidth="0.8" />
          {/* Teacher desk */}
          {isoBox(x + 36, y + 10, 28, 10, 1, 5.5, '#C8B092', '#A68D6F', '#8A7358')}
          {/* 3 rows of student desks */}
          {[28, 46, 62].map((dy) => (
            <g key={dy}>
              {isoBox(x + 10, y + dy, 34, 9, 1, 4.5, '#E5E7EB', '#CBD5E1', '#94A3B8')}
              {isoBox(x + 58, y + dy, 34, 9, 1, 4.5, '#E5E7EB', '#CBD5E1', '#94A3B8')}
            </g>
          ))}
        </g>
      )}

      {/* ENGINEERING DEPT: CAD Drafting Tables & Screens */}
      {node.category === 'department' && (
        <g>
          <polygon points={pts([p(x + 16, y + 1, 5), p(x + w - 16, y + 1, 5), p(x + w - 16, y + 1, 13), p(x + 16, y + 1, 13)])} fill="#DBEAFE" stroke="#2563EB" strokeWidth="0.8" />
          {isoBox(x + 12, y + 18, 34, 20, 1, 6, '#EFF6FF', '#BFDBFE', '#93C5FD')}
          {isoBox(x + 58, y + 18, 34, 20, 1, 6, '#EFF6FF', '#BFDBFE', '#93C5FD')}
          {isoBox(x + 12, y + 48, 34, 20, 1, 6, '#F8FAFC', '#CBD5E1', '#94A3B8')}
          {isoBox(x + 58, y + 48, 34, 20, 1, 6, '#F8FAFC', '#CBD5E1', '#94A3B8')}
        </g>
      )}

      {/* AUDITORIUM: Raised wooden stage + tiered curved seating rows */}
      {node.category === 'auditorium' && (
        <g>
          {/* Stage */}
          {isoBox(x + 10, y + 8, w - 20, 22, 1, 6, '#B08968', '#8C6239', '#6C462F')}
          {/* Podium */}
          {isoBox(x + w / 2 - 4, y + 18, 8, 6, 7, 5, '#4A3728', '#332419', '#241810')}
          {/* Stepped curved seating rows */}
          {[38, 50, 62, 74].map((ry, idx) => (
            <g key={ry}>
              {isoBox(x + 14, y + ry, 34, 6, 1 + idx * 1.1, 4, '#8B3A62', '#6D284B', '#541D39')}
              {isoBox(x + 62, y + ry, 34, 6, 1 + idx * 1.1, 4, '#8B3A62', '#6D284B', '#541D39')}
            </g>
          ))}
        </g>
      )}

      {/* RECEPTION: Concierge curved desk + sofas */}
      {node.category === 'reception' && (
        <g>
          {isoBox(x + 30, y + 18, 56, 16, 1, 7, '#D4A373', '#A97C50', '#8C6239')}
          {isoBox(x + 48, y + 20, 12, 5, 8, 4, '#1F2937', '#3B82F6', '#1D4ED8')}
          {/* Visitor lounge sofas */}
          {isoBox(x + 10, y + 40, 26, 12, 1, 5, '#5B8FB9', '#417096', '#315675')}
          {isoBox(x + w - 36, y + 40, 26, 12, 1, 5, '#5B8FB9', '#417096', '#315675')}
        </g>
      )}

      {/* LIFT / ELEVATOR: Brushed steel shaft, double sliding doors, floor indicator (G·1·2) & call buttons */}
      {node.category === 'lift' && (
        <g>
          {isoBox(
            x + 8,
            y + 8,
            w - 16,
            h - 16,
            1,
            18,
            isLiftClosed ? '#FCE8E6' : '#CBD5E1',
            isLiftClosed ? '#DC2626' : '#94A3B8',
            isLiftClosed ? '#B91C1C' : '#64748B',
          )}
          <line
            x1={p(x + w / 2, y + h - 8, 1).x}
            y1={p(x + w / 2, y + h - 8, 1).y}
            x2={p(x + w / 2, y + h - 8, 16).x}
            y2={p(x + w / 2, y + h - 8, 16).y}
            stroke={isLiftClosed ? '#7F1D1D' : '#1E293B'}
            strokeWidth="1.2"
          />
          {/* Illuminated call buttons beside lift door */}
          <circle cx={p(x + w - 10, y + h - 8, 9).x} cy={p(x + w - 10, y + h - 8, 9).y} r="1.4" fill={isLiftClosed ? '#EF4444' : '#22D3EE'} />
          <circle cx={p(x + w - 10, y + h - 8, 6.5).x} cy={p(x + w - 10, y + h - 8, 6.5).y} r="1.4" fill={isLiftClosed ? '#EF4444' : '#3B82F6'} />
          {/* Floor indicator LED bar G·1·2 */}
          <text
            x={p(x + w / 2, y + h / 2, 20.5).x}
            y={p(x + w / 2, y + h / 2, 20.5).y + 2.5}
            textAnchor="middle"
            fontSize="6.4"
            fontWeight="800"
            fill={isLiftClosed ? '#A50E0E' : '#0F172A'}
          >
            {isLiftClosed ? 'CLOSED' : 'G · 1 · 2'}
          </text>
        </g>
      )}

      {/* ENTRANCE: Glass canopy, double doors, yellow tactile warning strip */}
      {node.category === 'entrance' && (
        <g>
          {/* Yellow tactile strip */}
          <polygon points={isoRect(x + 14, y + h - 10, w - 28, 7, 1.1)} fill="#FBC02D" opacity="0.88" />
          {/* Sliding doors */}
          <polygon points={pts([p(x + 22, y + 6, 1), p(x + w - 22, y + 6, 1), p(x + w - 22, y + 6, 11), p(x + 22, y + 6, 11)])} fill="#BAE6FD" stroke="#0284C7" strokeWidth="1" />
        </g>
      )}

      {/* HUB / LOUNGE / TERRACE: Distinct benches, study pods, bookshelves, timber deck & planters */}
      {(node.category === 'hub' || node.category === 'lounge') && (
        <g>
          {node.id === 'solar-terrace' && (
            <polygon points={isoRect(x + 4, y + 4, w - 8, h - 8, 1)} fill="#2E3645" stroke="#22D3EE" strokeWidth="0.6" strokeOpacity="0.65" />
          )}
          <ParkBench x={x + 14} y={y + 14} />
          <ParkBench x={x + w - 38} y={y + h - 22} />
          {node.category === 'lounge' && (
            <g>
              {isoBox(x + 46, y + 18, 22, 10, 1, 5, '#1F4B5C', '#143542', '#0D242E')}
              <circle cx={p(x + 56, y + 23, 7).x} cy={p(x + 56, y + 23, 7).y} r="2.1" fill="#22D3EE" opacity="0.8" />
            </g>
          )}
          <circle cx={p(x + w - 18, y + 18, 6).x} cy={p(x + w - 18, y + 18, 6).y} r="7" fill="#15803D" />
          <circle cx={p(x + w - 20, y + 18, 8).x} cy={p(x + w - 20, y + 18, 8).y} r="3.5" fill="#4ADE80" opacity="0.6" />
        </g>
      )}

      {/* Digital Twin floating dark glass facility nameplate */}
      <g transform={`translate(${labelPos.x.toFixed(1)}, ${(labelPos.y - 6).toFixed(1)})`}>
        <rect
          x={-Math.max(36, node.shortName.length * 3.5 + 12)}
          y="-9"
          width={Math.max(72, node.shortName.length * 7 + 24)}
          height="18"
          rx="9"
          fill={isLiftClosed ? '#B91C1C' : isOrigin ? '#0891B2' : isDest ? (hasNoRoute ? '#B91C1C' : '#6D28D9') : '#0A142C'}
          fillOpacity="0.92"
          stroke={isLiftClosed ? '#FCA5A5' : isOrigin ? '#67E8F9' : isDest ? '#C4B5FD' : '#3B82F6'}
          strokeWidth="1"
          filter="url(#label-shadow)"
        />
        <text
          x="0"
          y="3.2"
          textAnchor="middle"
          fontSize="8.8"
          fontWeight="700"
          fill="#FFFFFF"
        >
          {node.shortName}
        </text>
      </g>
    </g>
  );
}

export function RealisticCampusMap({
  graph,
  originId,
  destinationId,
  activeRoute,
  hasNoRoute,
  floorView,
  onChangeFloor,
  onSelectNode,
  highlightedEdgeId,
  recentlyClosedEdgeId,
  mapViewMode,
  onChangeMapViewMode,
  isTracking,
  isPaused,
  navProgress,
  onStartTracking,
  onTogglePause,
  onRestartTracking,
  onExitTracking,
  onRecalculate,
  onSimulateLiftClosure,
  simulatingMidTripClosure,
  operationalLifts,
  totalLifts,
  closedCount,
}: RealisticCampusMapProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<MapPoint>({ x: 0, y: 0 });
  const [cameraAngle, setCameraAngle] = useState<number>(0);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedFacility, setSelectedFacility] = useState<CampusNode | null>(null);
  const dragRef = useRef<{ cx: number; cy: number; px: number; py: number } | null>(null);

  const nodeMap = useMemo(
    () => new Map<string, CampusNode>(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes],
  );

  // Determine vertical route transition chain (e.g. "Ground Floor → East Lift → First Floor → Innovation Lab")
  const floorChain = useMemo(() => {
    if (!activeRoute || activeRoute.nodes.length === 0) return null;
    const parts: string[] = [];
    let lastFloor: FloorLevel | null = null;
    for (let i = 0; i < activeRoute.edges.length; i += 1) {
      const from = activeRoute.nodes[i];
      const to = activeRoute.nodes[i + 1];
      const edge = activeRoute.edges[i];
      if (lastFloor !== from.floor) {
        parts.push(FLOOR_META[from.floor].label);
        lastFloor = from.floor;
      }
      if (edge.connectionType === 'lift') {
        parts.push(edge.name);
        parts.push(FLOOR_META[to.floor].label);
        lastFloor = to.floor;
      }
    }
    const dest = activeRoute.nodes[activeRoute.nodes.length - 1];
    if (parts.length === 0) parts.push(FLOOR_META[dest.floor].label);
    parts.push(dest.shortName);
    return parts.join(' → ');
  }, [activeRoute]);

  // Build projected route geometry per floor + overall timeline mapping
  const routeTimeline = useMemo(() => {
    if (!activeRoute || activeRoute.edges.length === 0) return null;
    const segs: Array<{
      edge: CampusEdge;
      from: CampusNode;
      to: CampusNode;
      pts: MapPoint[];
      startT: number;
      endT: number;
      isVertical: boolean;
    }> = [];
    const totalDist = Math.max(1, activeRoute.totalDistance);
    let acc = 0;

    for (let i = 0; i < activeRoute.edges.length; i += 1) {
      const edge = activeRoute.edges[i];
      const from = activeRoute.nodes[i];
      const to = activeRoute.nodes[i + 1];
      const startT = acc / totalDist;
      acc += edge.distance;
      const endT = acc / totalDist;
      const isVertical = from.floor !== to.floor;
      segs.push({
        edge,
        from,
        to,
        pts: isVertical ? [p(from.localPos.x, from.localPos.y, 12)] : edgeToFloorPoints(edge, from, to),
        startT,
        endT,
        isVertical,
      });
    }
    return segs;
  }, [activeRoute]);

  // Compute simulated user's live floor, position, outdoor/indoor zone, & lift transition state
  const liveUserState = useMemo(() => {
    if (!routeTimeline || routeTimeline.length === 0) return null;
    const clamped = Math.max(0, Math.min(1, navProgress));
    const activeSeg =
      routeTimeline.find((s) => clamped >= s.startT && clamped <= s.endT) ??
      routeTimeline[routeTimeline.length - 1];
    const localSpan = Math.max(0.0001, activeSeg.endT - activeSeg.startT);
    const localT = (clamped - activeSeg.startT) / localSpan;

    const currentFloor = activeSeg.isVertical
      ? localT < 0.5
        ? activeSeg.from.floor
        : activeSeg.to.floor
      : activeSeg.from.floor;

    const sample = activeSeg.isVertical
      ? { point: p(activeSeg.from.localPos.x, activeSeg.from.localPos.y, 10), angle: 0 }
      : samplePolyline(activeSeg.pts, localT);

    const stepIdx = Math.min(
      (activeRoute?.steps.length ?? 1) - 1,
      Math.max(1, routeTimeline.indexOf(activeSeg) + 1),
    );
    const nextStep = activeRoute?.steps[stepIdx] ?? null;

    const remainingDist = Math.round((activeRoute?.totalDistance ?? 0) * (1 - clamped));
    const distToNextTurn = Math.max(0, Math.round(activeSeg.edge.distance * (1 - localT)));
    const remainingMin = Math.max(
      remainingDist === 0 ? 0 : 1,
      Math.round((activeRoute?.estimatedMinutes ?? 1) * (1 - clamped)),
    );

    const isOutdoors =
      !activeSeg.isVertical &&
      activeSeg.from.floor === 0 &&
      (activeSeg.from.category === 'entrance' || activeSeg.edge.id === 'e-main-west-ramp');

    const nearTurnOrLift =
      activeSeg.isVertical ||
      activeSeg.to.category === 'lift' ||
      localT > 0.72;

    return {
      activeSeg,
      currentFloor,
      point: sample.point,
      angle: sample.angle,
      localT,
      nextStep,
      nextLandmark: activeSeg.to.shortName,
      distToNextTurn,
      remainingDist,
      remainingMin,
      isOutdoors,
      inLiftTransition: activeSeg.isVertical && isTracking && clamped < 0.995,
      nearTurnOrLift,
      isComplete: clamped >= 0.995,
    };
  }, [routeTimeline, navProgress, activeRoute, isTracking]);

  // Auto-follow user's floor ONLY while actively navigating in Live Navigation mode (never locks floor tabs!)
  useEffect(() => {
    if (!isTracking || mapViewMode !== 'live-nav' || !liveUserState || liveUserState.isComplete) return;
    if (liveUserState.currentFloor !== floorView) {
      onChangeFloor(liveUserState.currentFloor);
    }
  }, [isTracking, mapViewMode, liveUserState?.currentFloor, liveUserState?.isComplete, floorView, onChangeFloor]);

  const floorNodes = useMemo(
    () =>
      graph.nodes
        .filter((n) => n.floor === floorView && n.roomShape)
        .sort((a, b) => a.localPos.x + a.localPos.y - (b.localPos.x + b.localPos.y)),
    [graph.nodes, floorView],
  );

  const floorEdges = useMemo(
    () =>
      graph.edges.filter((e) => {
        const s = nodeMap.get(e.source);
        const d = nodeMap.get(e.destination);
        return s && d && s.floor === floorView && d.floor === floorView;
      }),
    [graph.edges, nodeMap, floorView],
  );

  // Vertical stairs & lift indicators on current floor
  const floorVerticalConnectors = useMemo(
    () =>
      graph.edges.filter((e) => {
        const s = nodeMap.get(e.source);
        const d = nodeMap.get(e.destination);
        if (!s || !d || s.floor === d.floor) return false;
        return s.floor === floorView || d.floor === floorView;
      }),
    [graph.edges, nodeMap, floorView],
  );

  // Smart camera: Full Floor Map shows entire floor; Live Navigation smoothly follows avatar & auto-zooms near turns/lifts
  const viewBox = useMemo(() => {
    if (mapViewMode === 'live-nav' && liveUserState && liveUserState.currentFloor === floorView) {
      const targetZoom = liveUserState.nearTurnOrLift ? 1.62 : 1.42;
      const w = ISO.viewW / targetZoom;
      const h = ISO.viewH / targetZoom;
      const cx = Math.max(w / 2 - 40, Math.min(ISO.viewW - w / 2 + 40, liveUserState.point.x));
      const cy = Math.max(h / 2 - 30, Math.min(ISO.viewH - h / 2 + 30, liveUserState.point.y));
      return `${(cx - w / 2).toFixed(1)} ${(cy - h / 2).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
    }
    const w = ISO.viewW / zoom;
    const h = ISO.viewH / zoom;
    const cx = ISO.viewW / 2 - pan.x;
    const cy = ISO.viewH / 2 - pan.y;
    return `${(cx - w / 2).toFixed(1)} ${(cy - h / 2).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`;
  }, [mapViewMode, liveUserState, floorView, zoom, pan]);

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as HTMLElement).closest('[data-node-interactive="true"]')) return;
    setIsDragging(true);
    dragRef.current = { cx: e.clientX, cy: e.clientY, px: pan.x, py: pan.y };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDragging || !dragRef.current) return;
    const dx = (e.clientX - dragRef.current.cx) / zoom;
    const dy = (e.clientY - dragRef.current.cy) / zoom;
    setPan({
      x: Math.max(-280, Math.min(280, dragRef.current.px + dx * 1.1)),
      y: Math.max(-220, Math.min(220, dragRef.current.py + dy * 1.1)),
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom((z) => Math.max(0.85, Math.min(2.1, Number((z + (e.deltaY < 0 ? 0.14 : -0.14)).toFixed(2)))));
  };

  const isLiftClosedForNode = (node: CampusNode) => {
    if (node.category !== 'lift') return false;
    const east = node.id.startsWith('east');
    return graph.edges.some(
      (e) =>
        e.connectionType === 'lift' &&
        e.availabilityStatus === 'closed' &&
        (east ? e.id.includes('east') : e.id.includes('west')) &&
        (e.source === node.id || e.destination === node.id),
    );
  };

  const hasCurrentFloorRoute =
    routeTimeline?.some((s) => !s.isVertical && s.from.floor === floorView) ?? false;

  const destinationNode = nodeMap.get(destinationId);

  return (
    <section
      data-tour="campus-map"
      aria-label="Interactive Digital Twin Campus Map"
      className="flex flex-col overflow-hidden rounded-2xl border border-[#22345E]/85 bg-[#0A1226]/82 shadow-[0_16px_48px_rgba(2,6,23,0.72)] backdrop-blur-xl"
    >
      {/* Floating Dark Glass Top Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#22345E]/80 bg-[#0A1226]/90 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Two Clearly Visible Navigation Modes */}
          <div
            className="inline-flex items-center rounded-xl border border-cyan-400/30 bg-[#060B18]/90 p-0.5 text-[11px] font-bold"
            role="group"
            aria-label="Navigation view mode"
          >
            <button
              type="button"
              data-tour="mode-full-floor"
              onClick={() => onChangeMapViewMode('full-floor')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 uppercase tracking-wide transition ${
                mapViewMode === 'full-floor'
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_12px_rgba(34,211,238,0.3)]'
                  : 'text-[#8FA3C9] hover:text-white'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Full Floor Map</span>
            </button>
            <button
              type="button"
              data-tour="mode-live-nav"
              onClick={() => onChangeMapViewMode('live-nav')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 uppercase tracking-wide transition ${
                mapViewMode === 'live-nav'
                  ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_12px_rgba(34,211,238,0.3)]'
                  : 'text-[#8FA3C9] hover:text-white'
              }`}
            >
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Live Navigation</span>
            </button>
          </div>

          {/* Floor Switcher */}
          <div
            data-tour="floor-selector"
            className="inline-flex items-center rounded-xl border border-[#22345E] bg-[#060B18]/90 p-0.5 text-xs font-semibold"
            role="group"
            aria-label="Campus floor selector"
          >
            {([0, 1, 2] as const).map((fl) => {
              const active = floorView === fl;
              const isUserHere = isTracking && liveUserState?.currentFloor === fl;
              return (
                <button
                  key={fl}
                  type="button"
                  onClick={() => onChangeFloor(fl)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                    active
                      ? 'bg-[#17284F] text-cyan-200 ring-1 ring-cyan-400/40'
                      : 'text-[#8FA3C9] hover:text-white'
                  }`}
                >
                  <span>{FLOOR_META[fl].label}</span>
                  {isUserHere && (
                    <span
                      className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_8px_#22d3ee]"
                      title="Current avatar floor"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Camera Rotation / Zoom / DEMO LIVE TRACKING */}
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold tracking-wider uppercase ${
              isTracking
                ? 'border-cyan-400/45 bg-cyan-500/15 text-cyan-200'
                : 'border-[#22345E] bg-[#060B18]/80 text-[#8FA3C9]'
            }`}
            title="Location is simulated for demonstration — no physical GPS claimed"
          >
            <span className={`h-2 w-2 rounded-full ${isTracking ? 'bg-cyan-300 animate-pulse shadow-[0_0_8px_#22d3ee]' : 'bg-[#64748B]'}`} />
            DEMO LIVE TRACKING
          </span>

          <div className="inline-flex items-center rounded-lg border border-[#22345E] bg-[#060B18]/90 p-0.5">
            <button
              type="button"
              onClick={() => setCameraAngle((a) => Math.max(-12, a - 6))}
              aria-label="Rotate camera left"
              title="Rotate camera left"
              className="rounded-md px-1.5 py-1 font-mono text-[10px] font-bold text-[#8FA3C9] hover:bg-[#17284F] hover:text-cyan-200"
            >
              ↺
            </button>
            <button
              type="button"
              onClick={() => setCameraAngle((a) => Math.min(12, a + 6))}
              aria-label="Rotate camera right"
              title="Rotate camera right"
              className="rounded-md px-1.5 py-1 font-mono text-[10px] font-bold text-[#8FA3C9] hover:bg-[#17284F] hover:text-cyan-200"
            >
              ↻
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.18).toFixed(2))))}
              aria-label="Zoom out map"
              className="rounded-md p-1.5 text-[#8FA3C9] hover:bg-[#17284F] hover:text-white"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.1, Number((z + 0.18).toFixed(2))))}
              aria-label="Zoom in map"
              className="rounded-md p-1.5 text-[#8FA3C9] hover:bg-[#17284F] hover:text-white"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
                setCameraAngle(0);
              }}
              aria-label="Reset map view"
              className="rounded-md p-1.5 text-[#8FA3C9] hover:bg-[#17284F] hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Multi-floor transition strip */}
      {floorChain && activeRoute && activeRoute.liftUsage.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#22345E]/70 bg-[#080F22]/90 px-4 py-1.5 text-[11px]">
          <div className="flex items-center gap-1.5 font-semibold text-cyan-200">
            <ArrowUpDown className="h-3.5 w-3.5 text-cyan-300" />
            <span>{floorChain}</span>
          </div>
          <span className="text-[#8FA3C9]">
            Layer: <strong className="text-white">{FLOOR_META[floorView].label}</strong>
          </span>
        </div>
      )}

      {/* Main Digital Twin Midnight Navy Viewport */}
      <div className="relative overflow-hidden bg-[#060B18]">
        <svg
          viewBox={viewBox}
          style={{
            transform: cameraAngle !== 0 ? `perspective(1200px) rotateX(${Math.abs(cameraAngle) * 0.45}deg) rotateZ(${cameraAngle * 0.35}deg)` : undefined,
            transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className={`h-auto w-full touch-none select-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          role="img"
          aria-label={`Digital twin isometric map of ${FLOOR_META[floorView].label} showing realistic buildings, interiors, ramps, lifts, stairs, and illuminated accessible routes.`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onWheel={handleWheel}
        >
          <defs>
            <radialGradient id="twin-ambient" cx="50%" cy="46%" r="62%">
              <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.18" />
              <stop offset="48%" stopColor="#7C3AED" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#060B18" stopOpacity="0" />
            </radialGradient>
            <pattern id="twin-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#16254A" strokeWidth="0.7" />
            </pattern>
            <filter id="label-shadow" x="-15%" y="-20%" width="130%" height="150%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#020617" floodOpacity="0.55" />
            </filter>
            <filter id="route-shadow" x="-18%" y="-18%" width="136%" height="136%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Deep midnight blueprint background */}
          <rect x="-400" y="-400" width={ISO.viewW + 800} height={ISO.viewH + 800} fill="#060B18" />
          <rect x="-400" y="-400" width={ISO.viewW + 800} height={ISO.viewH + 800} fill="url(#twin-grid)" />
          <rect x="0" y="0" width={ISO.viewW} height={ISO.viewH} fill="url(#twin-ambient)" />

          {/* Main 3D Architectural Digital Twin Floor Slab */}
          <g>
            <polygon
              points={isoRect(10, 14, FLOOR_FOOTPRINT.width, FLOOR_FOOTPRINT.height, -16)}
              fill="#020617"
              opacity="0.72"
            />
            <polygon
              points={pts([
                p(0, FLOOR_FOOTPRINT.height, 0),
                p(FLOOR_FOOTPRINT.width, FLOOR_FOOTPRINT.height, 0),
                p(FLOOR_FOOTPRINT.width, FLOOR_FOOTPRINT.height, -14),
                p(0, FLOOR_FOOTPRINT.height, -14),
              ])}
              fill="#0B152C"
              stroke="#243B6B"
              strokeWidth="0.9"
            />
            <polygon
              points={pts([
                p(FLOOR_FOOTPRINT.width, FLOOR_FOOTPRINT.height, 0),
                p(FLOOR_FOOTPRINT.width, 0, 0),
                p(FLOOR_FOOTPRINT.width, 0, -14),
                p(FLOOR_FOOTPRINT.width, FLOOR_FOOTPRINT.height, -14),
              ])}
              fill="#081022"
              stroke="#243B6B"
              strokeWidth="0.9"
            />
            <polygon
              points={isoRect(0, 0, FLOOR_FOOTPRINT.width, FLOOR_FOOTPRINT.height, 0)}
              fill={floorView === 0 ? '#0E1F2A' : '#0F1A34'}
              stroke={floorView === 0 ? '#22D3EE' : '#3B82F6'}
              strokeOpacity="0.45"
              strokeWidth="1.6"
            />

            {/* Ground Floor Night-Lit Campus Plaza, Gardens & Accessible Parking */}
            {floorView === 0 && (
              <g>
                <polygon points={isoRect(28, 42, 524, 326, 0.3)} fill="#13223D" stroke="#243B6B" strokeWidth="1" />
                <polygon points={isoRect(172, 48, 236, 76, 0.5)} fill="#0E2E30" stroke="#1E6B6B" strokeWidth="0.9" />
                <polygon points={isoRect(32, 316, 40, 48, 0.5)} fill="#0E2E30" stroke="#1E6B6B" strokeWidth="0.9" />
                <polygon points={isoRect(436, 312, 108, 48, 0.5)} fill="#0E2E30" stroke="#1E6B6B" strokeWidth="0.9" />
                {/* Exterior illuminated drop-off lane & Accessible Parking Bays */}
                <polygon points={isoRect(156, 376, 268, 22, 0.35)} fill="#0B1324" stroke="#334155" strokeWidth="0.8" />
                {[170, 200, 230].map((px) => (
                  <g key={px}>
                    <polygon points={isoRect(px, 379, 24, 16, 0.5)} fill="#1D4ED8" opacity="0.9" stroke="#67E8F9" strokeWidth="0.8" />
                    <text
                      x={p(px + 12, 387, 0.7).x}
                      y={p(px + 12, 387, 0.7).y + 2}
                      textAnchor="middle"
                      fontSize="6"
                      fontWeight="800"
                      fill="#FFFFFF"
                    >
                      P
                    </text>
                  </g>
                ))}
                <RealisticTree x={208} y={84} s={1.05} />
                <RealisticTree x={290} y={76} s={1.15} />
                <RealisticTree x={372} y={86} s={0.95} />
                <RealisticTree x={46} y={338} s={0.9} />
                <RealisticTree x={468} y={334} s={1.0} />
                <RealisticTree x={522} y={332} s={0.85} />
                <ParkBench x={238} y={102} />
                <ParkBench x={324} y={102} />
                {/* Subtle ambient campus student figures for scale & life */}
                {[
                  { x: 254, y: 120, shirt: '#38BDF8' },
                  { x: 342, y: 122, shirt: '#A78BFA' },
                  { x: 212, y: 274, shirt: '#34D399' },
                ].map((fig, idx) => {
                  const fp = p(fig.x, fig.y, 1);
                  return (
                    <g key={`fig-${idx}`} opacity="0.88">
                      <ellipse cx={fp.x} cy={fp.y + 1} rx="3" ry="1.4" fill="#020617" opacity="0.45" />
                      <rect x={fp.x - 2} y={fp.y - 7} width="4" height="6" rx="1.6" fill={fig.shirt} />
                      <circle cx={fp.x} cy={fp.y - 9.5} r="2.2" fill="#F8D4BA" />
                    </g>
                  );
                })}
              </g>
            )}

            {/* Upper-floor transparent architectural hallway plate */}
            {floorView !== 0 && (
              <g opacity="0.78">
                <polygon points={isoRect(40, 128, 500, 68, 0.25)} fill="#16274A" stroke="#2D4B85" strokeWidth="0.9" />
                {[140, 240, 340, 440].map((gx) => (
                  <line
                    key={gx}
                    x1={p(gx, 0, 0.3).x}
                    y1={p(gx, 0, 0.3).y}
                    x2={p(gx, FLOOR_FOOTPRINT.height, 0.3).x}
                    y2={p(gx, FLOOR_FOOTPRINT.height, 0.3).y}
                    stroke="#1F3461"
                    strokeWidth="0.7"
                  />
                ))}
              </g>
            )}
          </g>

          {/* Horizontal Corridors, Ramps (with metallic handrails!), Closed & Unknown Paths */}
          <g aria-label="Campus pathways and ramps">
            {floorEdges.map((edge) => {
              const s = nodeMap.get(edge.source);
              const d = nodeMap.get(edge.destination);
              if (!s || !d) return null;
              const edgePts = edgeToFloorPoints(edge, s, d);
              const dStr = edgePts
                .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                .join(' ');
              const isClosed = edge.availabilityStatus === 'closed';
              const isUnknown = !isClosed && edge.accessibilityStatus === 'unknown';
              const isRamp = edge.connectionType === 'ramp';
              const isHighlighted = highlightedEdgeId === edge.id;
              const mid = samplePolyline(edgePts, 0.5).point;

              return (
                <g key={edge.id}>
                  {/* Illuminated Digital Twin corridor deck */}
                  <path
                    d={dStr}
                    fill="none"
                    stroke={
                      isClosed
                        ? '#450A0A'
                        : isUnknown
                          ? '#1E293B'
                          : isRamp
                            ? '#0E3A4D'
                            : '#1C2F57'
                    }
                    strokeWidth={isHighlighted ? 18 : 13}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Border / illuminated cyan rail */}
                  <path
                    d={dStr}
                    fill="none"
                    stroke={
                      isClosed
                        ? '#EF4444'
                        : isUnknown
                          ? '#94A3B8'
                          : isRamp
                            ? '#22D3EE'
                            : '#3B82F6'
                    }
                    strokeWidth={isClosed || isUnknown ? 3 : 1.6}
                    strokeDasharray={isClosed ? '6 5' : isUnknown ? '4 5' : undefined}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* Closure shockwave ripple */}
                  {recentlyClosedEdgeId === edge.id && (
                    <circle cx={mid.x} cy={mid.y} r="18" fill="none" stroke="#C5221F" strokeWidth="2.5" className="animate-closure-ring" />
                  )}
                  {/* Clear Ramp / Closed / Unknown Status Tag */}
                  {(isClosed || isUnknown || isRamp) && (
                    <g transform={`translate(${mid.x.toFixed(1)}, ${(mid.y - 8).toFixed(1)})`}>
                      <rect
                        x={isClosed ? -24 : isUnknown ? -29 : -20}
                        y="-7.5"
                        width={isClosed ? 48 : isUnknown ? 58 : 40}
                        height="15"
                        rx="7.5"
                        fill={isClosed ? '#C5221F' : isUnknown ? '#5F6368' : '#137333'}
                        filter="url(#label-shadow)"
                      />
                      <text
                        x="0"
                        y="2.7"
                        textAnchor="middle"
                        fontSize="7"
                        fontWeight="800"
                        fill="#FFFFFF"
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

          {/* Recognizable Staircase Graphic (NEVER routed by wheelchair algorithm) */}
          {(floorView === 0 || floorView === 1) && (() => {
            const st = p(290, 118, 1);
            return (
              <g transform={`translate(${st.x.toFixed(1)}, ${st.y.toFixed(1)})`}>
                <rect x="-24" y="-14" width="48" height="28" rx="6" fill="#FEF7E0" stroke="#B06000" strokeWidth="1.2" filter="url(#label-shadow)" />
                {/* Visible stepped staircase treads */}
                <path
                  d="M -14 7 H -8 V 2 H -2 V -3 H 4 V -8 H 10"
                  fill="none"
                  stroke="#B06000"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <text x="0" y="19" textAnchor="middle" fontSize="6.6" fontWeight="800" fill="#8C5100">
                  STAIRS · NO STEP-FREE
                </text>
              </g>
            );
          })()}

          {/* Bright Google Maps BLUE Active Route (splits dynamically into traveled vs remaining!) */}
          {hasCurrentFloorRoute && routeTimeline && (
            <g filter="url(#route-shadow)">
              {routeTimeline
                .filter((s) => !s.isVertical && s.from.floor === floorView)
                .map((seg) => {
                  const fullStr = seg.pts
                    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
                    .join(' ');

                  if (!isTracking) {
                    return (
                      <g key={seg.edge.id}>
                        <path d={fullStr} fill="none" stroke="#2563EB" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
                        <path d={fullStr} fill="none" stroke="#22D3EE" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
                        <path d={fullStr} fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeDasharray="6 10" className="animate-nav-dash" opacity="0.9" />
                        <RouteArrows ptsList={seg.pts} color="#FFFFFF" />
                      </g>
                    );
                  }

                  if (navProgress >= seg.endT) {
                    return (
                      <path key={seg.edge.id} d={fullStr} fill="none" stroke="#475569" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.65" />
                    );
                  }

                  if (navProgress <= seg.startT) {
                    return (
                      <g key={seg.edge.id}>
                        <path d={fullStr} fill="none" stroke="#2563EB" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
                        <path d={fullStr} fill="none" stroke="#22D3EE" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
                        <RouteArrows ptsList={seg.pts} color="#FFFFFF" />
                      </g>
                    );
                  }

                  const localT = (navProgress - seg.startT) / Math.max(0.0001, seg.endT - seg.startT);
                  const { traveled, remaining } = splitPolyline(seg.pts, localT);
                  const travStr = traveled.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
                  const remStr = remaining.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ');
                  return (
                    <g key={seg.edge.id}>
                      {traveled.length >= 2 && (
                        <path d={travStr} fill="none" stroke="#475569" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.65" />
                      )}
                      {remaining.length >= 2 && (
                        <>
                          <path d={remStr} fill="none" stroke="#2563EB" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
                          <path d={remStr} fill="none" stroke="#22D3EE" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
                          <RouteArrows ptsList={remaining} color="#FFFFFF" />
                        </>
                      )}
                    </g>
                  );
                })}
            </g>
          )}

          {/* Painter-sorted Realistic Miniature Architectural Cutaways */}
          {floorNodes.map((node) => (
            <FacilityCutaway
              key={node.id}
              node={node}
              isLiftClosed={isLiftClosedForNode(node)}
              isOrigin={node.id === originId}
              isDest={node.id === destinationId}
              hasNoRoute={hasNoRoute}
              onClick={() => setSelectedFacility(node)}
              onHover={() => {}}
            />
          ))}

          {/* Current Location: Glowing Cyan Tracking Marker + Universal Student Avatar */}
          {(() => {
            const originNode = nodeMap.get(originId);
            let dotPt: MapPoint | null = null;
            let facing: 'left' | 'right' = 'right';
            if (isTracking && liveUserState && liveUserState.currentFloor === floorView) {
              dotPt = liveUserState.point;
              facing = Math.abs(liveUserState.angle) > 90 ? 'left' : 'right';
            } else if (!isTracking && originNode && originNode.floor === floorView) {
              dotPt = p(originNode.localPos.x + 26, originNode.localPos.y + 8, 6);
            }
            if (!dotPt) return null;
            return (
              <g transform={`translate(${dotPt.x.toFixed(1)}, ${dotPt.y.toFixed(1)})`}>
                <circle r="20" fill="#22D3EE" opacity="0.28" className="animate-blue-dot-pulse" />
                <circle r="7.5" fill="#22D3EE" stroke="#FFFFFF" strokeWidth="2.5" filter="url(#route-shadow)" />
                <g transform="translate(-21, -44)">
                  <CampusAvatar facing={facing} size={42} />
                </g>
                {isTracking && liveUserState?.isComplete && (
                  <g transform="translate(0, -78)">
                    <rect x="-52" y="-10" width="104" height="20" rx="10" fill="#06B6D4" stroke="#FFFFFF" strokeWidth="1.2" filter="url(#label-shadow)" />
                    <text x="0" y="3" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#060B18">
                      Destination reached!
                    </text>
                  </g>
                )}
              </g>
            );
          })()}

          {/* Scanning Destination Marker */}
          {destinationNode && destinationNode.floor === floorView && (() => {
            const dp = p(destinationNode.localPos.x, destinationNode.localPos.y, 32);
            const scanBase = p(destinationNode.localPos.x, destinationNode.localPos.y, 2);
            return (
              <g>
                <ellipse
                  cx={scanBase.x}
                  cy={scanBase.y}
                  rx="42"
                  ry="20"
                  fill="none"
                  stroke={hasNoRoute ? '#EF4444' : '#A78BFA'}
                  strokeWidth="2"
                  className="animate-twin-scan"
                />
                <g transform={`translate(${dp.x.toFixed(1)}, ${dp.y.toFixed(1)})`} filter="url(#label-shadow)">
                  <path
                    d="M 0 0 C -8 -10 -12 -16 -12 -22 A 12 12 0 1 1 12 -22 C 12 -16 8 -10 0 0 Z"
                    fill={hasNoRoute ? '#EF4444' : '#8B5CF6'}
                    stroke="#FFFFFF"
                    strokeWidth="1.8"
                  />
                  <circle cx="0" cy="-22" r="4.5" fill="#FFFFFF" />
                </g>
              </g>
            );
          })()}

          {/* Vertical lift closure badges indicator */}
          {floorVerticalConnectors
            .filter((e) => e.connectionType === 'lift' && e.availabilityStatus === 'closed')
            .slice(0, 1)
            .map((e) => {
              const s = nodeMap.get(e.source);
              if (!s) return null;
              const lp = p(s.localPos.x, s.localPos.y, 28);
              return (
                <circle key={`ring-${e.id}`} cx={lp.x} cy={lp.y} r="22" fill="none" stroke="#C5221F" strokeWidth="2.5" className="animate-closure-ring" />
              );
            })}
        </svg>

        {/* Animated Multi-Floor Lift Transition Overlay (NO teleporting!) */}
        {liveUserState?.inLiftTransition && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 backdrop-blur-[2px]">
            <div className="animate-toast-in flex flex-col items-center rounded-2xl border border-[#B8D0F7] bg-white/98 px-6 py-5 text-center shadow-2xl">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E8F0FE] text-[#1A73E8]">
                <ArrowUpDown className="h-6 w-6 animate-bounce" />
              </div>
              <p className="mt-2.5 text-[10px] font-bold tracking-wider text-[#1A73E8] uppercase">
                Accessible Lift Floor Transition
              </p>
              <p className="font-display mt-0.5 text-base font-extrabold text-[#202124]">
                {FLOOR_META[liveUserState.activeSeg.from.floor].label} →{' '}
                {FLOOR_META[liveUserState.activeSeg.to.floor].label}
              </p>
              <p className="mt-1 text-xs text-[#5F6368]">
                Via {liveUserState.activeSeg.edge.name} · Ordinary navigation (non-emergency)
              </p>
              <div className="mt-3 h-1.5 w-44 overflow-hidden rounded-full bg-[#E8EAED]">
                <div
                  className="h-full rounded-full bg-[#1A73E8] transition-[width] duration-150"
                  style={{ width: `${Math.round(liveUserState.localT * 100)}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Dark Glass Floating Next-Direction Banner */}
        {activeRoute && (
          <div className="absolute top-3 left-3 max-w-sm rounded-2xl border border-cyan-400/40 bg-[#0A142C]/88 px-4 py-3 text-white shadow-[0_10px_32px_rgba(2,6,23,0.65)] backdrop-blur-xl">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/15 text-cyan-300">
                {liveUserState?.nextStep?.icon === 'lift' ? (
                  <ArrowUpDown className="h-5 w-5" />
                ) : liveUserState?.nextStep?.icon === 'turn-left' ? (
                  <CornerUpLeft className="h-5 w-5" />
                ) : liveUserState?.nextStep?.icon === 'turn-right' ? (
                  <CornerUpRight className="h-5 w-5" />
                ) : liveUserState?.nextStep?.icon === 'ramp' ? (
                  <TrendingUp className="h-5 w-5" />
                ) : liveUserState?.nextStep?.icon === 'door' ? (
                  <DoorOpen className="h-5 w-5" />
                ) : liveUserState?.nextStep?.icon === 'arrive' ? (
                  <Flag className="h-5 w-5" />
                ) : (
                  <MoveRight className="h-5 w-5" />
                )}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9.5px] font-bold tracking-wider text-cyan-300 uppercase">
                  <span>
                    {liveUserState?.isComplete
                      ? 'Destination reached!'
                      : isTracking
                        ? 'Live Direction · Demo'
                        : 'Ready · Step-Free'}
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] text-cyan-100">
                    {liveUserState?.isOutdoors ? (
                      <>
                        <Trees className="h-2.5 w-2.5" /> Outdoor
                      </>
                    ) : (
                      <>
                        <Home className="h-2.5 w-2.5" /> Indoor
                      </>
                    )}
                  </span>
                </div>
                <p className="font-display mt-0.5 text-sm font-extrabold leading-snug text-white">
                  {liveUserState?.isComplete
                    ? `Destination reached: ${destinationNode?.name ?? ''}`
                    : liveUserState?.nextStep?.instruction ?? activeRoute.steps[1]?.instruction ?? activeRoute.summary}
                </p>
                {liveUserState && !liveUserState.isComplete && (
                  <p className="mt-0.5 text-[11px] font-medium text-[#A4B8DC] tabular-nums">
                    Next landmark: <strong className="text-cyan-200">{liveUserState.nextLandmark}</strong> ({liveUserState.distToNextTurn} m)
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Dark Glass Floating Facility Inspector Card */}
        {selectedFacility && (
          <div className="absolute top-3 right-3 z-20 w-64 overflow-hidden rounded-2xl border border-cyan-400/35 bg-[#0A1226]/92 shadow-2xl backdrop-blur-xl">
            <div className="relative h-24 w-full border-b border-[#22345E]">
              <FacilityIllustration
                category={selectedFacility.category}
                isLiftClosed={isLiftClosedForNode(selectedFacility)}
              />
              <button
                type="button"
                onClick={() => setSelectedFacility(null)}
                aria-label="Close facility details"
                className="absolute top-2 right-2 rounded-full bg-[#060B18]/85 p-1 text-white shadow-xs hover:bg-[#060B18]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <span className="absolute bottom-2 left-2 rounded-full bg-[#060B18]/90 px-2 py-0.5 font-mono text-[9.5px] font-bold text-cyan-200 ring-1 ring-cyan-400/30">
                {FLOOR_META[selectedFacility.floor].label} · {selectedFacility.zone}
              </span>
            </div>
            <div className="p-3">
              <p className="font-display text-sm font-bold text-white">{selectedFacility.name}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-[#A4B8DC]">
                {selectedFacility.description}
              </p>
              <div className="mt-2 flex flex-wrap gap-1">
                {selectedFacility.amenities.slice(0, 3).map((a) => (
                  <span key={a} className="rounded border border-[#22345E] bg-[#0D1730] px-1.5 py-0.5 text-[9.5px] font-medium text-cyan-100">
                    {a}
                  </span>
                ))}
              </div>
              {selectedFacility.isSelectableDestination && (
                <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectNode(selectedFacility.id, 'origin');
                      setSelectedFacility(null);
                    }}
                    className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2 py-1.5 text-[11px] font-bold text-cyan-200 hover:bg-cyan-500/25"
                  >
                    Set as Start
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectNode(selectedFacility.id, 'destination');
                      setSelectedFacility(null);
                    }}
                    className="rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 px-2 py-1.5 text-[11px] font-bold text-white"
                  >
                    Go Here
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Dark Glass Bottom Floating Live Navigation HUD */}
        {activeRoute && (
          <div className="absolute right-3 bottom-3 left-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#22345E]/90 bg-[#0A1226]/90 px-4 py-2.5 shadow-[0_10px_36px_rgba(2,6,23,0.72)] backdrop-blur-xl">
            <div className="flex min-w-0 flex-wrap items-center gap-4">
              <div>
                <p className="font-mono text-base font-extrabold text-cyan-300 tabular-nums">
                  {isTracking && liveUserState
                    ? `${liveUserState.remainingMin} min`
                    : `${activeRoute.estimatedMinutes} min`}
                  <span className="ml-2 text-xs font-semibold text-[#A4B8DC]">
                    {isTracking && liveUserState
                      ? `${liveUserState.remainingDist} m left`
                      : `${activeRoute.totalDistance} m`}
                  </span>
                </p>
                <div className="mt-1 h-1.5 w-36 overflow-hidden rounded-full bg-[#1C2F57] sm:w-44">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-500 via-cyan-400 to-violet-400 transition-[width] duration-150"
                    style={{ width: `${Math.round(navProgress * 100)}%` }}
                  />
                </div>
              </div>

              <div className="hidden items-center gap-2 border-l border-[#22345E] pl-4 text-[10.5px] lg:flex">
                <span className="rounded-full bg-cyan-500/15 px-2 py-0.5 font-mono font-bold text-cyan-200 ring-1 ring-cyan-400/30">
                  Lifts {operationalLifts}/{totalLifts}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono font-bold ${
                    closedCount > 0 ? 'bg-red-500/20 text-red-200 ring-1 ring-red-400/35' : 'bg-blue-500/20 text-blue-200 ring-1 ring-blue-400/35'
                  }`}
                >
                  {closedCount > 0 ? `${closedCount} Closed` : 'Corridors Clear'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {!isTracking ? (
                <button
                  type="button"
                  onClick={onStartTracking}
                  className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2 text-xs font-bold text-white shadow-[0_0_16px_rgba(34,211,238,0.3)] transition hover:from-cyan-400 hover:to-blue-500"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  Start Demo Navigation
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={onTogglePause}
                    className="inline-flex items-center gap-1 rounded-full border border-[#2A3F73] bg-[#0D1730] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#17284F]"
                  >
                    {isPaused ? <Play className="h-3.5 w-3.5 text-cyan-300" /> : <Pause className="h-3.5 w-3.5 text-cyan-300" />}
                    {isPaused ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={onRestartTracking}
                    className="inline-flex items-center gap-1 rounded-full border border-[#2A3F73] bg-[#0D1730] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#17284F]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restart
                  </button>
                  <button
                    type="button"
                    onClick={onSimulateLiftClosure}
                    disabled={simulatingMidTripClosure}
                    className="inline-flex items-center gap-1 rounded-full border border-red-400/40 bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-red-500/25 disabled:opacity-45"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Simulate Lift Closure
                  </button>
                  <button
                    type="button"
                    onClick={onExitTracking}
                    aria-label="Exit demo navigation"
                    className="inline-flex items-center gap-1 rounded-full border border-[#2A3F73] bg-[#0D1730] px-2.5 py-1.5 text-xs font-semibold text-[#8FA3C9] hover:text-white"
                  >
                    <Square className="h-3 w-3" />
                    Exit
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={onRecalculate}
                title="Recalculate accessible route with latest statuses"
                className="inline-flex items-center gap-1 rounded-full border border-cyan-400/35 bg-cyan-500/12 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/22"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Recalculate
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Dedicated No-Route Alert Strip */}
      {hasNoRoute && (
        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-red-400/40 bg-red-950/75 px-4 py-2.5 text-xs font-bold text-red-100">
          <Ban className="h-4 w-4 shrink-0 text-red-400" />
          <span>No verified accessible route is currently available.</span>
        </div>
      )}

      {/* High-Contrast Dark Glass Legend */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[#22345E]/80 bg-[#0A1226]/95 px-4 py-2.5 text-[11px] text-[#B8C7E4]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
            <span className="inline-block h-2 w-5 rounded-full bg-gradient-to-r from-blue-500 to-cyan-300 shadow-[0_0_8px_#22d3ee]" />
            Verified Route
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-cyan-200">
            <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
            OPEN / Ramp
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-red-300">
            <Ban className="h-3.5 w-3.5 text-red-400" />
            CLOSED
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
            <HelpCircle className="h-3.5 w-3.5 text-slate-400" />
            UNKNOWN
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            STAIRS (Excluded)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-violet-300">
            <MapPin className="h-3.5 w-3.5 text-violet-400" />
            Destination
          </span>
        </div>

        <span className="text-[10.5px] text-[#8FA3C9]">
          Drag to pan · ↺/↻ rotate · Ctrl+Scroll zoom · Click building to inspect
        </span>
      </div>
    </section>
  );
}
