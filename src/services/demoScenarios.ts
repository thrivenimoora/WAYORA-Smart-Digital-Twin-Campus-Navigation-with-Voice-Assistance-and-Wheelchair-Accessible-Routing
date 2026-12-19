import { KEY_LIFTS } from '../data/campusGraph';
import type { DemoScenario, DemoScenarioId, OverrideMap } from '../types/campus';

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'normal',
    title: 'Normal Campus',
    shortTitle: 'Normal Campus',
    badge: 'Baseline',
    description: 'Both East and West lifts are operational, all main entrances and ramps are open.',
    expectedOutcome: 'Shortest verified step-free route via East Lift (104 m).',
    recommendedOrigin: 'main-entrance',
    recommendedDestination: 'library',
  },
  {
    id: 'east-lift-closed',
    title: 'East Lift Closed',
    shortTitle: 'East Lift Closed',
    badge: 'Reroute Demo',
    description: 'East Lift is temporarily out of service for hydraulic maintenance. West Lift remains open.',
    expectedOutcome: 'Automatically invalidates East Lift path and reroutes via West Lift (146 m).',
    recommendedOrigin: 'main-entrance',
    recommendedDestination: 'library',
  },
  {
    id: 'both-lifts-closed',
    title: 'Both Lifts Closed',
    shortTitle: 'Both Lifts Closed',
    badge: 'No-Route Demo',
    description: 'Both East and West lifts are unavailable simultaneously; stairs remain strictly excluded.',
    expectedOutcome: 'Displays no verified route alert with exact blocker explanation — never stairs.',
    recommendedOrigin: 'main-entrance',
    recommendedDestination: 'library',
  },
];

/**
 * Generates REAL graph override records for a chosen demonstration scenario.
 * Never fakes UI text — modifies actual graph edges fed into Dijkstra's algorithm.
 */
export function buildScenarioOverrides(
  scenarioId: DemoScenarioId,
  now: Date = new Date(),
): OverrideMap {
  const updatedAt = now.toISOString();
  const twoHoursLater = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
  const ninetyMinsLater = new Date(now.getTime() + 90 * 60 * 1000).toISOString();

  if (scenarioId === 'normal') {
    return {};
  }

  if (scenarioId === 'east-lift-closed') {
    return {
      [KEY_LIFTS.east]: {
        edgeId: KEY_LIFTS.east,
        availabilityStatus: 'closed',
        accessibilityStatus: 'verified-step-free',
        closureReason: 'Scheduled hydraulic maintenance (demo scenario)',
        expiresAt: twoHoursLater,
        updatedAt,
      },
      [KEY_LIFTS.eastUpper]: {
        edgeId: KEY_LIFTS.eastUpper,
        availabilityStatus: 'closed',
        accessibilityStatus: 'verified-step-free',
        closureReason: 'Scheduled hydraulic maintenance (demo scenario)',
        expiresAt: twoHoursLater,
        updatedAt,
      },
    };
  }

  // both-lifts-closed (all 3 floors isolated from vertical lift access)
  return {
    [KEY_LIFTS.east]: {
      edgeId: KEY_LIFTS.east,
      availabilityStatus: 'closed',
      accessibilityStatus: 'verified-step-free',
      closureReason: 'Scheduled hydraulic maintenance (demo scenario)',
      expiresAt: twoHoursLater,
      updatedAt,
    },
    [KEY_LIFTS.eastUpper]: {
      edgeId: KEY_LIFTS.eastUpper,
      availabilityStatus: 'closed',
      accessibilityStatus: 'verified-step-free',
      closureReason: 'Scheduled hydraulic maintenance (demo scenario)',
      expiresAt: twoHoursLater,
      updatedAt,
    },
    [KEY_LIFTS.west]: {
      edgeId: KEY_LIFTS.west,
      availabilityStatus: 'closed',
      accessibilityStatus: 'verified-step-free',
      closureReason: 'Sensor fault — technician dispatched (demo scenario)',
      expiresAt: ninetyMinsLater,
      updatedAt,
    },
    [KEY_LIFTS.westUpper]: {
      edgeId: KEY_LIFTS.westUpper,
      availabilityStatus: 'closed',
      accessibilityStatus: 'verified-step-free',
      closureReason: 'Sensor fault — technician dispatched (demo scenario)',
      expiresAt: ninetyMinsLater,
      updatedAt,
    },
  };
}

/**
 * Detects if the current overrides match one of the three built-in demo scenarios.
 */
export function detectActiveScenario(overrides: OverrideMap): DemoScenarioId | null {
  const keys = Object.keys(overrides);
  if (keys.length === 0) return 'normal';

  const eastClosed = overrides[KEY_LIFTS.east]?.availabilityStatus === 'closed';
  const westClosed = overrides[KEY_LIFTS.west]?.availabilityStatus === 'closed';
  const onlyEastKeys = keys.every((k) => k === KEY_LIFTS.east || k === KEY_LIFTS.eastUpper);
  const onlyLiftKeys = keys.every(
    (k) =>
      k === KEY_LIFTS.east ||
      k === KEY_LIFTS.eastUpper ||
      k === KEY_LIFTS.west ||
      k === KEY_LIFTS.westUpper,
  );

  if (eastClosed && !westClosed && onlyEastKeys) return 'east-lift-closed';
  if (eastClosed && westClosed && onlyLiftKeys) return 'both-lifts-closed';
  return null;
}
