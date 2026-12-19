import type { BlockerInfo, CampusEdge } from '../types/campus';

/**
 * Checks whether an ISO expiry timestamp has elapsed relative to `now`.
 */
export function isOverrideExpired(expiresAt: string | undefined, now: Date = new Date()): boolean {
  if (!expiresAt) return false;
  const parsed = Date.parse(expiresAt);
  if (Number.isNaN(parsed)) return false;
  return parsed <= now.getTime();
}

/**
 * Returns true if the edge is strictly safe and verified for wheelchair/step-free travel.
 *
 * Hard safety invariant:
 * - Never allow stairs
 * - Never allow closed connections
 * - Never allow unknown accessibility
 * - Never allow connections marked not-accessible
 */
export function isEdgeAccessible(edge: CampusEdge): boolean {
  if (edge.connectionType === 'stairs') return false;
  if (edge.availabilityStatus !== 'open') return false;
  if (edge.accessibilityStatus !== 'verified-step-free') return false;
  if (typeof edge.distance !== 'number' || !Number.isFinite(edge.distance) || edge.distance < 0) {
    return false;
  }
  return true;
}

/**
 * Returns a human-readable explanation for why an edge is excluded from routing,
 * or null if the edge is accessible and open.
 */
export function getEdgeExclusionReason(
  edge: CampusEdge,
): { reason: 'closed' | 'unknown' | 'stairs'; explanation: string } | null {
  if (edge.connectionType === 'stairs' || edge.accessibilityStatus === 'not-accessible') {
    return {
      reason: 'stairs',
      explanation: `${edge.name} is a staircase or non-step-free connection and is excluded from accessible routes.`,
    };
  }
  if (edge.availabilityStatus !== 'open') {
    const detail = edge.closureReason ? ` (${edge.closureReason})` : '';
    return {
      reason: 'closed',
      explanation: `${edge.name} is currently closed${detail}.`,
    };
  }
  if (edge.accessibilityStatus === 'unknown') {
    const detail = edge.closureReason ? ` (${edge.closureReason})` : '';
    return {
      reason: 'unknown',
      explanation: `${edge.name} has unverified accessibility status${detail} and cannot be recommended.`,
    };
  }
  return null;
}

/**
 * Validates that a sequence of edges contains ZERO accessibility violations.
 */
export function validateRouteEdges(edges: CampusEdge[]): {
  valid: boolean;
  violations: BlockerInfo[];
} {
  const violations: BlockerInfo[] = [];

  for (const edge of edges) {
    const exclusion = getEdgeExclusionReason(edge);
    if (exclusion) {
      violations.push({
        edgeId: edge.id,
        edgeName: edge.name,
        connectionType: edge.connectionType,
        reason: exclusion.reason,
        explanation: exclusion.explanation,
        closureReason: edge.closureReason,
        expiresAt: edge.expiresAt,
        isCritical: true,
      });
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}
