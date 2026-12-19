import type {
  AccessibilityStatus,
  AvailabilityStatus,
  CampusEdge,
  CampusGraph,
  EdgeOverride,
  OverrideMap,
} from '../types/campus';
import { isOverrideExpired } from '../engine/accessibility';

export const STORAGE_KEY = 'accesspath_edge_overrides_v1';

const VALID_AVAILABILITY = new Set<AvailabilityStatus>(['open', 'closed']);
const VALID_ACCESSIBILITY = new Set<AccessibilityStatus>([
  'verified-step-free',
  'unknown',
  'not-accessible',
]);

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Validates a raw parsed entry against our EdgeOverride schema so corrupted
 * LocalStorage data can never crash the app or weaken safety invariants.
 */
function sanitizeOverride(
  edgeId: string,
  raw: unknown,
  validEdgeIds: Set<string>,
): EdgeOverride | null {
  if (!validEdgeIds.has(edgeId)) return null;
  if (!raw || typeof raw !== 'object') return null;

  const candidate = raw as Record<string, unknown>;
  const availability = candidate.availabilityStatus as AvailabilityStatus;
  const accessibility = candidate.accessibilityStatus as AccessibilityStatus;

  if (!VALID_AVAILABILITY.has(availability)) return null;
  if (!VALID_ACCESSIBILITY.has(accessibility)) return null;

  let expiresAt: string | undefined;
  if (typeof candidate.expiresAt === 'string' && candidate.expiresAt.trim()) {
    const parsed = Date.parse(candidate.expiresAt);
    if (!Number.isNaN(parsed)) {
      expiresAt = new Date(parsed).toISOString();
    }
  }

  const closureReason =
    typeof candidate.closureReason === 'string' && candidate.closureReason.trim()
      ? candidate.closureReason.trim().slice(0, 240)
      : undefined;

  const updatedAt =
    typeof candidate.updatedAt === 'string' && !Number.isNaN(Date.parse(candidate.updatedAt))
      ? new Date(Date.parse(candidate.updatedAt)).toISOString()
      : new Date().toISOString();

  return {
    edgeId,
    availabilityStatus: availability,
    accessibilityStatus: accessibility,
    closureReason,
    expiresAt,
    updatedAt,
  };
}

export interface LoadOverridesResult {
  overrides: OverrideMap;
  expiredEdgeIds: string[];
  hadInvalidData: boolean;
}

/**
 * Loads, validates, and automatically prunes expired overrides from LocalStorage.
 */
export function loadOverrides(
  baselineGraph: CampusGraph,
  now: Date = new Date(),
  storage: StorageLike | null = getDefaultStorage(),
): LoadOverridesResult {
  if (!storage) {
    return { overrides: {}, expiredEdgeIds: [], hadInvalidData: false };
  }

  let rawText: string | null = null;
  try {
    rawText = storage.getItem(STORAGE_KEY);
  } catch {
    return { overrides: {}, expiredEdgeIds: [], hadInvalidData: true };
  }

  if (!rawText) {
    return { overrides: {}, expiredEdgeIds: [], hadInvalidData: false };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    // Corrupted JSON — clear safely and recover to baseline
    try {
      storage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    return { overrides: {}, expiredEdgeIds: [], hadInvalidData: true };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    try {
      storage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    return { overrides: {}, expiredEdgeIds: [], hadInvalidData: true };
  }

  const validEdgeIds = new Set(baselineGraph.edges.map((e) => e.id));
  const overrides: OverrideMap = {};
  const expiredEdgeIds: string[] = [];
  let hadInvalidData = false;

  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    const clean = sanitizeOverride(key, value, validEdgeIds);
    if (!clean) {
      hadInvalidData = true;
      continue;
    }

    if (isOverrideExpired(clean.expiresAt, now)) {
      expiredEdgeIds.push(clean.edgeId);
      continue;
    }

    overrides[clean.edgeId] = clean;
  }

  // Persist cleaned overrides if anything was pruned or invalid
  if (expiredEdgeIds.length > 0 || hadInvalidData) {
    saveOverrides(overrides, storage);
  }

  return { overrides, expiredEdgeIds, hadInvalidData };
}

export function saveOverrides(
  overrides: OverrideMap,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    if (Object.keys(overrides).length === 0) {
      storage.removeItem(STORAGE_KEY);
    } else {
      storage.setItem(STORAGE_KEY, JSON.stringify(overrides));
    }
    return true;
  } catch {
    return false;
  }
}

export function clearOverrides(
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Removes any overrides whose expiry timestamp has elapsed.
 */
export function pruneExpiredOverrides(
  overrides: OverrideMap,
  now: Date = new Date(),
): { nextOverrides: OverrideMap; expiredEdgeIds: string[] } {
  const nextOverrides: OverrideMap = {};
  const expiredEdgeIds: string[] = [];

  for (const [edgeId, ov] of Object.entries(overrides)) {
    if (isOverrideExpired(ov.expiresAt, now)) {
      expiredEdgeIds.push(edgeId);
    } else {
      nextOverrides[edgeId] = ov;
    }
  }

  return { nextOverrides, expiredEdgeIds };
}

/**
 * Combines immutable baseline campus graph with active validated overrides.
 * Never mutates the baseline graph object.
 */
export function applyOverridesToGraph(
  baselineGraph: CampusGraph,
  overrides: OverrideMap,
  now: Date = new Date(),
): { graph: CampusGraph; expiredEdgeIds: string[] } {
  const expiredEdgeIds: string[] = [];
  let latestTimestamp = Date.parse(baselineGraph.lastUpdated);

  const edges: CampusEdge[] = baselineGraph.edges.map((baseEdge) => {
    const ov = overrides[baseEdge.id];
    if (!ov) {
      return { ...baseEdge, isModified: false };
    }

    if (isOverrideExpired(ov.expiresAt, now)) {
      expiredEdgeIds.push(baseEdge.id);
      return { ...baseEdge, isModified: false };
    }

    // Hard safety rule: stairs can never be overridden into accessible state
    const effectiveAccessibility: AccessibilityStatus =
      baseEdge.connectionType === 'stairs'
        ? 'not-accessible'
        : ov.accessibilityStatus;

    const parsedUpdate = Date.parse(ov.updatedAt);
    if (!Number.isNaN(parsedUpdate) && parsedUpdate > latestTimestamp) {
      latestTimestamp = parsedUpdate;
    }

    return {
      ...baseEdge,
      availabilityStatus: ov.availabilityStatus,
      accessibilityStatus: effectiveAccessibility,
      closureReason: ov.closureReason ?? (ov.availabilityStatus === 'open' && effectiveAccessibility === 'verified-step-free' ? undefined : baseEdge.closureReason),
      expiresAt: ov.expiresAt,
      isModified: true,
      updatedAt: ov.updatedAt,
    };
  });

  return {
    graph: {
      nodes: baselineGraph.nodes,
      edges,
      lastUpdated: new Date(latestTimestamp).toISOString(),
    },
    expiredEdgeIds,
  };
}
