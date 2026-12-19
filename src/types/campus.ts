export type FloorLevel = 0 | 1 | 2;

export type NodeCategory =
  | 'entrance'
  | 'reception'
  | 'corridor'
  | 'hub'
  | 'lift'
  | 'library'
  | 'auditorium'
  | 'cafeteria'
  | 'department'
  | 'lounge'
  | 'lab'
  | 'restroom'
  | 'classroom';

export type ConnectionType =
  | 'corridor'
  | 'ramp'
  | 'lift'
  | 'entrance'
  | 'stairs';

export type AccessibilityStatus =
  | 'verified-step-free'
  | 'unknown'
  | 'not-accessible';

export type AvailabilityStatus = 'open' | 'closed';

export interface MapPoint {
  x: number;
  y: number;
}

export interface RoomShape {
  x: number;
  y: number;
  width: number;
  height: number;
  rx?: number;
  /** Optional isometric extrusion height for miniature 3D building look */
  elevation?: number;
}

export interface CampusNode {
  id: string;
  name: string;
  shortName: string;
  floor: FloorLevel;
  zone: string;
  category: NodeCategory;
  description: string;
  amenities: string[];
  /** Local floor-plan coordinates (0..540 x 0..400 normalized per floor for isometric projection!) */
  localPos: MapPoint;
  /** Legacy 2D map position retained for routing turn-direction math */
  position: MapPoint;
  roomShape?: RoomShape;
  isSelectableDestination: boolean;
}

export interface CampusEdge {
  id: string;
  name: string;
  source: string;
  destination: string;
  distance: number; // meters
  connectionType: ConnectionType;
  accessibilityStatus: AccessibilityStatus;
  availabilityStatus: AvailabilityStatus;
  waypoints?: MapPoint[];
  expiresAt?: string;
  closureReason?: string;
  accessibilityNote?: string;
  isModified?: boolean;
  updatedAt?: string;
}

export interface CampusGraph {
  nodes: CampusNode[];
  edges: CampusEdge[];
  lastUpdated: string;
}

export interface EdgeOverride {
  edgeId: string;
  availabilityStatus: AvailabilityStatus;
  accessibilityStatus: AccessibilityStatus;
  closureReason?: string;
  expiresAt?: string;
  updatedAt: string;
}

export type OverrideMap = Record<string, EdgeOverride>;

export type RouteStatus =
  | 'verified'
  | 'verified-with-closures'
  | 'same-origin-destination'
  | 'no-route'
  | 'invalid-location';

export type DirectionIcon =
  | 'start'
  | 'straight'
  | 'turn-left'
  | 'turn-right'
  | 'ramp'
  | 'lift'
  | 'door'
  | 'arrive';

export interface RouteStep {
  id: string;
  edgeId?: string;
  fromNodeId: string;
  toNodeId: string;
  instruction: string;
  detail: string;
  distance: number;
  connectionType?: ConnectionType;
  icon: DirectionIcon;
  floor: FloorLevel;
}

export interface BlockerInfo {
  edgeId: string;
  edgeName: string;
  connectionType: ConnectionType;
  reason: 'closed' | 'unknown' | 'stairs';
  explanation: string;
  closureReason?: string;
  expiresAt?: string;
  isCritical: boolean;
}

export interface RouteOption {
  id: string;
  label: string;
  summary: string;
  nodes: CampusNode[];
  edges: CampusEdge[];
  totalDistance: number;
  estimatedMinutes: number;
  turnCount: number;
  liftUsage: string[];
  rampCount: number;
  steps: RouteStep[];
  accessibilityVerified: boolean;
  differenceNote?: string;
}

export interface RouteResult {
  status: RouteStatus;
  origin: CampusNode | null;
  destination: CampusNode | null;
  nodes: CampusNode[];
  edges: CampusEdge[];
  totalDistance: number;
  estimatedMinutes: number;
  turnCount: number;
  liftUsage: string[];
  rampCount: number;
  steps: RouteStep[];
  accessibilityVerified: boolean;
  reliabilityLabel: string;
  summaryMessage: string;
  blockers: BlockerInfo[];
  activeClosures: CampusEdge[];
  alternatives: RouteOption[];
}

export type DemoScenarioId = 'normal' | 'east-lift-closed' | 'both-lifts-closed';

export interface DemoScenario {
  id: DemoScenarioId;
  title: string;
  shortTitle: string;
  badge: string;
  description: string;
  expectedOutcome: string;
  recommendedOrigin: string;
  recommendedDestination: string;
}

export interface ToastMessage {
  id: string;
  variant: 'success' | 'warning' | 'error' | 'info';
  title: string;
  description?: string;
}

export type FloorFilter = 'all' | FloorLevel;

export interface ExplorationState {
  visitedNodeIds: string[];
  unlockedAchievementIds: string[];
  routesDiscovered: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
}
