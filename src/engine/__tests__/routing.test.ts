import { describe, expect, it } from 'vitest';
import { BASELINE_GRAPH, KEY_LIFTS } from '../../data/campusGraph';
import { findAccessibleRoute } from '../routing';
import { isEdgeAccessible, validateRouteEdges } from '../accessibility';
import {
  computeAffectedDestinations,
  getAccessibleDestinationsOnCurrentFloor,
  resetAllOverrides,
  restoreEdgeToBaseline,
  setEdgeOverride,
} from '../../services/coordinator';
import { buildScenarioOverrides, detectActiveScenario } from '../../services/demoScenarios';
import {
  detectWakeWord,
  findNearestAccessibleLift,
  findNearestAccessibleRestroom,
  parseVoiceCommand,
} from '../../services/voiceAssistant';
import { campusHealth, campusRoute } from '../../server/campusApi';
import {
  applyOverridesToGraph,
  clearOverrides,
  loadOverrides,
  pruneExpiredOverrides,
  saveOverrides,
  STORAGE_KEY,
  type StorageLike,
} from '../../services/persistence';
import type { CampusGraph } from '../../types/campus';

/** Simple in-memory LocalStorage mock for deterministic persistence tests */
function createMemoryStorage(): StorageLike & { raw: Map<string, string> } {
  const raw = new Map<string, string>();
  return {
    raw,
    getItem: (key: string) => raw.get(key) ?? null,
    setItem: (key: string, value: string) => {
      raw.set(key, value);
    },
    removeItem: (key: string) => {
      raw.delete(key);
    },
  };
}

/** Asserts the non-negotiable ACCESSPATH safety rule on any computed route */
function assertZeroViolations(graph: CampusGraph, origin: string, destination: string) {
  const result = findAccessibleRoute(graph, origin, destination);
  if (result.edges.length > 0) {
    const check = validateRouteEdges(result.edges);
    expect(check.valid).toBe(true);
    expect(check.violations).toHaveLength(0);
    for (const edge of result.edges) {
      expect(edge.connectionType).not.toBe('stairs');
      expect(edge.availabilityStatus).toBe('open');
      expect(edge.accessibilityStatus).toBe('verified-step-free');
      expect(isEdgeAccessible(edge)).toBe(true);
    }
  }
  for (const option of result.alternatives) {
    const check = validateRouteEdges(option.edges);
    expect(check.valid).toBe(true);
    expect(check.violations).toHaveLength(0);
  }
  return result;
}

describe('ACCESSPATH Accessible Routing Engine', () => {
  it('Scenario 1: calculates shortest verified step-free route via East Lift on Normal Campus', () => {
    const result = assertZeroViolations(BASELINE_GRAPH, 'main-entrance', 'library');
    expect(result.status).toBe('verified');
    expect(result.accessibilityVerified).toBe(true);
    expect(result.liftUsage).toContain('East Lift');
    expect(result.totalDistance).toBe(104); // 18 + 28 + 14 + 12 + 14 + 18
    expect(result.edges.some((e) => e.id === 'e-east-lift-shaft')).toBe(true);
    expect(result.steps.length).toBeGreaterThanOrEqual(7);
  });

  it('Scenario 2: provides genuinely distinct verified alternative routes', () => {
    const result = assertZeroViolations(BASELINE_GRAPH, 'main-entrance', 'library');
    expect(result.alternatives.length).toBeGreaterThanOrEqual(2);
    const signatures = new Set(
      result.alternatives.map((opt) => opt.nodes.map((n) => n.id).join('->')),
    );
    expect(signatures.size).toBe(result.alternatives.length);
    // Primary must be shortest
    for (let i = 1; i < result.alternatives.length; i += 1) {
      expect(result.alternatives[i].totalDistance).toBeGreaterThanOrEqual(
        result.alternatives[0].totalDistance,
      );
    }
  });

  it('Scenario 3: strictly excludes Central Grand Stairs even though it is the shortest geometric path', () => {
    const result = assertZeroViolations(BASELINE_GRAPH, 'atrium', 'central-landing-1');
    expect(result.status).toBe('verified');
    expect(result.edges.some((e) => e.id === 'e-central-stairs')).toBe(false);
    expect(result.edges.some((e) => e.connectionType === 'lift')).toBe(true);
  });

  it('Scenario 4: strictly excludes unknown-accessibility shortcut on baseline graph', () => {
    const result = assertZeroViolations(BASELINE_GRAPH, 'main-entrance', 'auditorium');
    expect(result.status).toBe('verified');
    // Direct unverified East Courtyard Side Path (36 m) MUST be ignored
    expect(result.edges.some((e) => e.id === 'e-main-auditorium-unverified')).toBe(false);
    // Reception (18) + East Foyer Ramp (28) + Auditorium Approach (20) = 66 m
    expect(result.totalDistance).toBe(66);
  });

  it('Scenario 5: Demo Scenario — East Lift Closed reroutes dynamically via West Lift', () => {
    const overrides = buildScenarioOverrides('east-lift-closed');
    expect(detectActiveScenario(overrides)).toBe('east-lift-closed');

    const { graph } = applyOverridesToGraph(BASELINE_GRAPH, overrides);
    const result = assertZeroViolations(graph, 'main-entrance', 'library');

    expect(result.status).toBe('verified-with-closures');
    expect(result.accessibilityVerified).toBe(true);
    expect(result.edges.some((e) => e.id === KEY_LIFTS.east)).toBe(false);
    expect(result.edges.some((e) => e.id === KEY_LIFTS.west)).toBe(true);
    expect(result.liftUsage).toContain('West Lift');
    expect(result.blockers.some((b) => b.edgeId === KEY_LIFTS.east)).toBe(true);
    expect(result.totalDistance).toBe(146); // 18 + 16 + 24 + 18 + 12 + 18 + 18 + 22
  });

  it('Scenario 6: Demo Scenario — Both Lifts Closed returns no-route and NEVER uses stairs', () => {
    const overrides = buildScenarioOverrides('both-lifts-closed');
    expect(detectActiveScenario(overrides)).toBe('both-lifts-closed');

    const { graph } = applyOverridesToGraph(BASELINE_GRAPH, overrides);
    const result = assertZeroViolations(graph, 'main-entrance', 'library');

    expect(result.status).toBe('no-route');
    expect(result.accessibilityVerified).toBe(false);
    expect(result.nodes).toHaveLength(0);
    expect(result.edges).toHaveLength(0);
    expect(result.summaryMessage.toLowerCase()).toContain('both');
    expect(result.summaryMessage.toLowerCase()).toContain('stairs');
    expect(result.blockers.some((b) => b.edgeId === KEY_LIFTS.east)).toBe(true);
    expect(result.blockers.some((b) => b.edgeId === KEY_LIFTS.west)).toBe(true);
  });

  it('Scenario 7: handles Main Entrance closure by rerouting via South Garden Ramp and West Entrance', () => {
    const overrides = setEdgeOverride(BASELINE_GRAPH, {}, {
      edgeId: 'e-main-reception',
      availabilityStatus: 'closed',
      accessibilityStatus: 'verified-step-free',
      closureReason: 'Sliding door motor replacement',
    });
    const { graph } = applyOverridesToGraph(BASELINE_GRAPH, overrides);
    const result = assertZeroViolations(graph, 'main-entrance', 'library');

    expect(result.status).toBe('verified-with-closures');
    expect(result.edges.some((e) => e.id === 'e-main-reception')).toBe(false);
    expect(result.edges.some((e) => e.id === 'e-main-west-ramp')).toBe(true);
  });

  it('Scenario 8: handles corridor closure by rerouting around East Foyer Ramp', () => {
    const overrides = setEdgeOverride(BASELINE_GRAPH, {}, {
      edgeId: 'e-reception-east-ramp',
      availabilityStatus: 'closed',
      accessibilityStatus: 'verified-step-free',
      closureReason: 'Wet floor resurfacing',
    });
    const { graph } = applyOverridesToGraph(BASELINE_GRAPH, overrides);
    const result = assertZeroViolations(graph, 'main-entrance', 'library');

    expect(result.status).toBe('verified-with-closures');
    expect(result.edges.some((e) => e.id === 'e-reception-east-ramp')).toBe(false);
    expect(result.edges.some((e) => e.id === 'e-reception-atrium')).toBe(true);
    expect(result.totalDistance).toBe(110);
  });

  it('Scenario 9: excludes a previously verified connection when marked Unknown', () => {
    const overrides = setEdgeOverride(BASELINE_GRAPH, {}, {
      edgeId: 'e-east-lift-shaft',
      availabilityStatus: 'open',
      accessibilityStatus: 'unknown',
      closureReason: 'Door width sensor report pending check',
    });
    const { graph } = applyOverridesToGraph(BASELINE_GRAPH, overrides);
    const result = assertZeroViolations(graph, 'main-entrance', 'library');

    expect(result.edges.some((e) => e.id === 'e-east-lift-shaft')).toBe(false);
    expect(result.edges.some((e) => e.id === 'e-west-lift-shaft')).toBe(true);
  });

  it('Scenario 10: prevents stairs from ever being overridden to verified-step-free', () => {
    const overrides = setEdgeOverride(BASELINE_GRAPH, {}, {
      edgeId: 'e-central-stairs',
      availabilityStatus: 'open',
      accessibilityStatus: 'verified-step-free',
    });
    const { graph } = applyOverridesToGraph(BASELINE_GRAPH, overrides);
    const stairsEdge = graph.edges.find((e) => e.id === 'e-central-stairs');
    expect(stairsEdge?.accessibilityStatus).toBe('not-accessible');

    const result = assertZeroViolations(graph, 'atrium', 'central-landing-1');
    expect(result.edges.some((e) => e.id === 'e-central-stairs')).toBe(false);
  });

  it('Scenario 11: handles origin equals destination cleanly', () => {
    const result = findAccessibleRoute(BASELINE_GRAPH, 'library', 'library');
    expect(result.status).toBe('same-origin-destination');
    expect(result.totalDistance).toBe(0);
    expect(result.accessibilityVerified).toBe(true);
  });

  it('Scenario 12: handles invalid origin and destination IDs gracefully without throwing', () => {
    const badOrigin = findAccessibleRoute(BASELINE_GRAPH, 'does-not-exist', 'library');
    expect(badOrigin.status).toBe('invalid-location');

    const badDest = findAccessibleRoute(BASELINE_GRAPH, 'main-entrance', 'ghost-room');
    expect(badDest.status).toBe('invalid-location');
  });

  it('Scenario 13: persists coordinator updates to LocalStorage and reloads identically', () => {
    const storage = createMemoryStorage();
    const overrides = buildScenarioOverrides('east-lift-closed', new Date('2026-12-19T12:00:00Z'));

    expect(saveOverrides(overrides, storage)).toBe(true);
    const loaded = loadOverrides(BASELINE_GRAPH, new Date('2026-12-19T12:30:00Z'), storage);

    expect(loaded.hadInvalidData).toBe(false);
    expect(loaded.expiredEdgeIds).toHaveLength(0);
    expect(loaded.overrides[KEY_LIFTS.east]?.availabilityStatus).toBe('closed');

    const { graph } = applyOverridesToGraph(BASELINE_GRAPH, loaded.overrides, new Date('2026-12-19T12:30:00Z'));
    const route = assertZeroViolations(graph, 'main-entrance', 'library');
    expect(route.liftUsage).toContain('West Lift');
  });

  it('Scenario 14: automatically expires temporary closures and restores baseline route', () => {
    const baseTime = new Date('2026-12-19T12:00:00Z');
    const overrides = setEdgeOverride(
      BASELINE_GRAPH,
      {},
      {
        edgeId: KEY_LIFTS.east,
        availabilityStatus: 'closed',
        accessibilityStatus: 'verified-step-free',
        closureReason: 'Quick inspection',
        expiresAt: '2026-12-19T12:30:00Z',
      },
      baseTime,
    );

    // Before expiry: closed -> West Lift
    const before = applyOverridesToGraph(BASELINE_GRAPH, overrides, new Date('2026-12-19T12:20:00Z'));
    expect(before.expiredEdgeIds).toHaveLength(0);
    expect(assertZeroViolations(before.graph, 'main-entrance', 'library').liftUsage).toContain('West Lift');

    // After expiry: automatically restored -> East Lift
    const { nextOverrides, expiredEdgeIds } = pruneExpiredOverrides(
      overrides,
      new Date('2026-12-19T12:31:00Z'),
    );
    expect(expiredEdgeIds).toContain(KEY_LIFTS.east);
    expect(Object.keys(nextOverrides)).toHaveLength(0);

    const after = applyOverridesToGraph(BASELINE_GRAPH, nextOverrides, new Date('2026-12-19T12:31:00Z'));
    expect(assertZeroViolations(after.graph, 'main-entrance', 'library').liftUsage).toContain('East Lift');
  });

  it('Scenario 15: safely recovers from malformed persisted LocalStorage JSON', () => {
    const storage = createMemoryStorage();
    storage.setItem(STORAGE_KEY, '{corrupted-json!!!');

    const loaded = loadOverrides(BASELINE_GRAPH, new Date(), storage);
    expect(loaded.hadInvalidData).toBe(true);
    expect(Object.keys(loaded.overrides)).toHaveLength(0);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('Scenario 16: supports single-edge restore and full reset to baseline', () => {
    const storage = createMemoryStorage();
    let overrides = buildScenarioOverrides('both-lifts-closed');
    saveOverrides(overrides, storage);

    overrides = restoreEdgeToBaseline(overrides, KEY_LIFTS.west);
    expect(overrides[KEY_LIFTS.west]).toBeUndefined();
    expect(overrides[KEY_LIFTS.east]).toBeDefined();

    overrides = resetAllOverrides();
    clearOverrides(storage);
    expect(Object.keys(overrides)).toHaveLength(0);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();

    const { graph } = applyOverridesToGraph(BASELINE_GRAPH, overrides);
    const route = assertZeroViolations(graph, 'main-entrance', 'library');
    expect(route.status).toBe('verified');
    expect(route.totalDistance).toBe(104);
  });

  it('Scenario 17: routes across all 3 floors to Engineering Department via East Lift and excludes upper stairs', () => {
    const result = assertZeroViolations(BASELINE_GRAPH, 'main-entrance', 'engineering-dept');
    expect(result.status).toBe('verified');
    expect(result.edges.some((e) => e.id === 'e-east-lift-shaft')).toBe(true);
    expect(result.edges.some((e) => e.id === 'e-east-lift-upper')).toBe(true);
    expect(result.edges.some((e) => e.id === 'e-upper-stairs')).toBe(false);
    expect(result.destination?.floor).toBe(2);

    // Reroutes cleanly via West Lift across all 3 floors when East Lift closes
    const overrides = buildScenarioOverrides('east-lift-closed');
    const { graph: detourGraph } = applyOverridesToGraph(BASELINE_GRAPH, overrides);
    const detour = assertZeroViolations(detourGraph, 'main-entrance', 'engineering-dept');
    expect(detour.status).toBe('verified-with-closures');
    expect(detour.edges.some((e) => e.id === 'e-west-lift-shaft')).toBe(true);
    expect(detour.edges.some((e) => e.id === 'e-west-lift-upper')).toBe(true);
    expect(detour.edges.some((e) => e.id === 'e-upper-stairs')).toBe(false);

    // Both lifts closed -> no route to Engineering Dept, while ground floor remains reachable
    const closedOverrides = buildScenarioOverrides('both-lifts-closed');
    const { graph: blockedGraph } = applyOverridesToGraph(BASELINE_GRAPH, closedOverrides);
    const blocked = assertZeroViolations(blockedGraph, 'main-entrance', 'engineering-dept');
    expect(blocked.status).toBe('no-route');

    const impact = computeAffectedDestinations(BASELINE_GRAPH, blockedGraph, 'main-entrance');
    expect(impact.unreachable.some((n) => n.id === 'engineering-dept')).toBe(true);
    expect(impact.unreachable.some((n) => n.id === 'library')).toBe(true);

    const sameFloor = getAccessibleDestinationsOnCurrentFloor(blockedGraph, 'main-entrance');
    expect(sameFloor.length).toBeGreaterThanOrEqual(4);
    expect(sameFloor.every((n) => n.floor === 0)).toBe(true);
  });

  it('Scenario 18: Innovation Lab demo reroutes on mid-trip East Lift closure and Accessible Restroom resolves on Ground Floor', () => {
    // Ground Floor Accessible Restroom route
    const restroomRoute = assertZeroViolations(BASELINE_GRAPH, 'main-entrance', 'restroom-g');
    expect(restroomRoute.status).toBe('verified');
    expect(restroomRoute.origin?.floor).toBe(0);
    expect(restroomRoute.destination?.floor).toBe(0);
    expect(restroomRoute.destination?.category).toBe('restroom');

    // Innovation Lab normal route (uses East Lift? Check real Dijkstra output)
    const innovNormal = assertZeroViolations(BASELINE_GRAPH, 'main-entrance', 'innovation-lab');
    expect(innovNormal.status).toBe('verified');
    expect(innovNormal.destination?.floor).toBe(1);
    expect(innovNormal.edges.some((e) => e.connectionType === 'lift')).toBe(true);

    // Mid-trip lift closure (East Lift closed) -> still reaches Innovation Lab via West Lift
    const eastClosed = buildScenarioOverrides('east-lift-closed');
    const { graph: detourGraph } = applyOverridesToGraph(BASELINE_GRAPH, eastClosed);
    const innovDetour = assertZeroViolations(detourGraph, 'main-entrance', 'innovation-lab');
    expect(innovDetour.edges.some((e) => e.id === KEY_LIFTS.east)).toBe(false);
    expect(innovDetour.edges.some((e) => e.id === KEY_LIFTS.west)).toBe(true);

    // Both lifts closed -> no verified route to Innovation Lab (never stairs!)
    const bothClosed = buildScenarioOverrides('both-lifts-closed');
    const { graph: blockedGraph } = applyOverridesToGraph(BASELINE_GRAPH, bothClosed);
    const innovBlocked = assertZeroViolations(blockedGraph, 'main-entrance', 'innovation-lab');
    expect(innovBlocked.status).toBe('no-route');
    expect(innovBlocked.edges).toHaveLength(0);
  });

  it('WAYORA Guide: parses voice commands accurately and finds nearest accessible restroom via Dijkstra', () => {
    const lib = parseVoiceCommand('Take me to the library', BASELINE_GRAPH);
    expect(lib.action).toMatchObject({ type: 'set-location', nodeId: 'library', startLive: true });

    const innov = parseVoiceCommand('Navigate to the Innovation Lab', BASELINE_GRAPH);
    expect(innov.action).toMatchObject({ type: 'set-location', nodeId: 'innovation-lab', startLive: true });

    const cafe = parseVoiceCommand('Find an accessible route to the cafeteria', BASELINE_GRAPH);
    expect(cafe.action).toMatchObject({ type: 'set-location', nodeId: 'cafeteria' });

    const fromTo = parseVoiceCommand('Take me from the Main Entrance to the Innovation Lab', BASELINE_GRAPH);
    expect(fromTo.action).toMatchObject({
      type: 'from-to',
      originId: 'main-entrance',
      destinationId: 'innovation-lab',
    });

    const ambiguous = parseVoiceCommand('entrance', BASELINE_GRAPH, 'awaiting-origin');
    expect(ambiguous.action).toMatchObject({
      type: 'ambiguous',
      question: 'Did you mean the Main Entrance or West Entrance?',
    });

    expect(parseVoiceCommand('Yes', BASELINE_GRAPH, 'awaiting-confirmation').action).toEqual({ type: 'confirm-yes' });
    expect(parseVoiceCommand('No', BASELINE_GRAPH, 'awaiting-confirmation').action).toEqual({ type: 'confirm-no' });
    expect(parseVoiceCommand('Repeat the last instruction', BASELINE_GRAPH).action).toEqual({ type: 'repeat' });
    expect(parseVoiceCommand('How far is my destination?', BASELINE_GRAPH).action).toEqual({ type: 'distance' });
    expect(parseVoiceCommand('How much time is remaining?', BASELINE_GRAPH).action).toEqual({ type: 'eta' });
    expect(parseVoiceCommand('Change my destination', BASELINE_GRAPH).action).toEqual({ type: 'change-destination' });
    expect(parseVoiceCommand('Find another accessible route', BASELINE_GRAPH).action).toEqual({ type: 'alternative-route' });
    expect(parseVoiceCommand('Go back to the starting point', BASELINE_GRAPH).action).toEqual({ type: 'go-back' });

    const fl1 = parseVoiceCommand('Switch to the first floor', BASELINE_GRAPH);
    expect(fl1.action).toEqual({ type: 'switch-floor', floor: 1 });

    expect(parseVoiceCommand('Where am I?', BASELINE_GRAPH).action).toEqual({ type: 'where-am-i' });
    expect(parseVoiceCommand('Stop navigation', BASELINE_GRAPH).action).toEqual({ type: 'stop-nav' });
    expect(parseVoiceCommand('Resume navigation', BASELINE_GRAPH).action).toEqual({ type: 'resume-nav' });

    const restroomCmd = parseVoiceCommand('Find the nearest accessible restroom', BASELINE_GRAPH);
    expect(restroomCmd.action).toEqual({ type: 'nearest-restroom' });

    const nearest = findNearestAccessibleRestroom(BASELINE_GRAPH, 'main-entrance');
    expect(nearest?.nodeId).toBe('restroom-g');
    expect(nearest?.floorLabel).toBe('Ground Floor');
    expect(nearest?.distance).toBeGreaterThan(0);

    expect(parseVoiceCommand('play jazz music', BASELINE_GRAPH).action).toEqual({ type: 'unknown' });
  });

  it('WAYORA Wake-Word: detects fuzzy wake phrases and parses wake-prefixed hands-free commands', () => {
    expect(detectWakeWord('WAYORA')).toEqual({ matched: true, commandAfterWake: '' });
    expect(detectWakeWord('Hey Wayora, pause')).toEqual({ matched: true, commandAfterWake: 'pause' });
    expect(detectWakeWord('wyora repeat')).toEqual({ matched: true, commandAfterWake: 'repeat' });
    expect(detectWakeWord('way ora, where am I?')).toEqual({
      matched: true,
      commandAfterWake: 'where am I?',
    });
    expect(detectWakeWord('ok way aura, stop navigation')).toEqual({
      matched: true,
      commandAfterWake: 'stop navigation',
    });
    expect(detectWakeWord('take me to the library')).toEqual({
      matched: false,
      commandAfterWake: '',
    });

    // Wake-word prefixed in-navigation commands
    expect(parseVoiceCommand('WAYORA, repeat', BASELINE_GRAPH, 'navigating').action).toEqual({
      type: 'repeat',
    });
    expect(parseVoiceCommand('WAYORA, where am I?', BASELINE_GRAPH, 'navigating').action).toEqual({
      type: 'where-am-i',
    });
    expect(
      parseVoiceCommand('WAYORA, how far is the destination?', BASELINE_GRAPH, 'navigating').action,
    ).toEqual({ type: 'distance' });
    expect(parseVoiceCommand('WAYORA, pause', BASELINE_GRAPH, 'navigating').action).toEqual({
      type: 'pause-nav',
    });
    expect(parseVoiceCommand('WAYORA, resume', BASELINE_GRAPH, 'navigating').action).toEqual({
      type: 'resume-nav',
    });
    expect(
      parseVoiceCommand('WAYORA, stop navigation', BASELINE_GRAPH, 'navigating').action,
    ).toEqual({ type: 'stop-nav' });
    expect(
      parseVoiceCommand('WAYORA, change destination', BASELINE_GRAPH, 'navigating').action,
    ).toEqual({ type: 'change-destination' });
    expect(
      parseVoiceCommand('WAYORA, find another accessible route', BASELINE_GRAPH, 'navigating')
        .action,
    ).toEqual({ type: 'alternative-route' });
  });

  it('API & Voice Extensions: validates serverless API handlers and nearest-lift voice lookup', () => {
    const health = campusHealth();
    expect(health.ok).toBe(true);
    expect(health.floors).toBe(3);
    expect(health.nodes).toBe(BASELINE_GRAPH.nodes.length);
    expect(health.edges).toBe(BASELINE_GRAPH.edges.length);

    const normal = campusRoute('main-entrance', 'innovation-lab', 'normal');
    expect(normal.statusCode).toBe(200);
    if ('body' in normal && normal.body) {
      expect(normal.body.accessibilityVerified).toBe(true);
      expect(normal.body.stairsUsed).toBe(0);
      expect(normal.body.nodeIds.length).toBeGreaterThanOrEqual(3);
    }

    const eastClosed = campusRoute('main-entrance', 'library', 'east-lift-closed');
    expect(eastClosed.statusCode).toBe(200);
    if ('body' in eastClosed && eastClosed.body) {
      expect(eastClosed.body.status).toBe('verified-with-closures');
      expect(eastClosed.body.stairsUsed).toBe(0);
      expect(eastClosed.body.liftUsage).toContain('West Lift');
    }

    const bothClosed = campusRoute('main-entrance', 'innovation-lab', 'both-lifts-closed');
    expect(bothClosed.statusCode).toBe(200);
    if ('body' in bothClosed && bothClosed.body) {
      expect(bothClosed.body.status).toBe('no-route');
      expect(bothClosed.body.stairsUsed).toBe(0);
      expect(bothClosed.body.blockers.length).toBeGreaterThan(0);
    }

    expect(campusRoute('BAD ID!', 'library').statusCode).toBe(400);
    expect(campusRoute('main-entrance', 'library', 'invalid-scenario').statusCode).toBe(400);

    // Voice nearest-lift & step-free auditorium parsing
    expect(parseVoiceCommand('Find the nearest accessible lift', BASELINE_GRAPH).action).toEqual({
      type: 'nearest-lift',
    });
    expect(
      parseVoiceCommand('Give me a step-free route to the auditorium', BASELINE_GRAPH).action,
    ).toMatchObject({ type: 'set-location', nodeId: 'auditorium' });

    const lift = findNearestAccessibleLift(BASELINE_GRAPH, 'main-entrance');
    expect(lift).not.toBeNull();
    expect(lift?.distance).toBeGreaterThan(0);
  });

  it('Invariant: ZERO accessibility violations across all selectable origin-destination pairs under all 3 demo scenarios', () => {
    const selectable = BASELINE_GRAPH.nodes.filter((n) => n.isSelectableDestination);
    const scenarioIds = ['normal', 'east-lift-closed', 'both-lifts-closed'] as const;

    for (const scenarioId of scenarioIds) {
      const overrides = buildScenarioOverrides(scenarioId);
      const { graph } = applyOverridesToGraph(BASELINE_GRAPH, overrides);

      for (const origin of selectable) {
        for (const destination of selectable) {
          assertZeroViolations(graph, origin.id, destination.id);
        }
      }
    }
  });
});
