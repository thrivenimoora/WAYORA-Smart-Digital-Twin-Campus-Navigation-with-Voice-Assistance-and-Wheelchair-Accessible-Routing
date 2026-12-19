import { BASELINE_GRAPH } from '../data/campusGraph';
import { findAccessibleRoute } from '../engine/routing';
import { buildScenarioOverrides } from '../services/demoScenarios';
import { applyOverridesToGraph } from '../services/persistence';
import type { DemoScenarioId } from '../types/campus';

const NODE_ID = /^[a-z0-9-]{1,64}$/;

function isScenario(value: string | undefined): value is DemoScenarioId {
  return value === 'normal' || value === 'east-lift-closed' || value === 'both-lifts-closed';
}

export function campusHealth() {
  return {
    ok: true,
    name: 'WAYORA',
    engine: 'dijkstra-step-free',
    nodes: BASELINE_GRAPH.nodes.length,
    edges: BASELINE_GRAPH.edges.length,
    floors: 3,
    dataset: 'simulated-campus',
  };
}

export function campusRoute(origin: string, destination: string, scenario?: string) {
  if (!NODE_ID.test(origin) || !NODE_ID.test(destination)) {
    return { error: 'origin and destination must be campus location ids' as const, statusCode: 400 };
  }
  let validScenario: DemoScenarioId | undefined;
  if (scenario) {
    if (!isScenario(scenario)) {
      return { error: 'Unknown scenario' as const, statusCode: 400 };
    }
    validScenario = scenario;
  }

  const overrides = validScenario && validScenario !== 'normal' ? buildScenarioOverrides(validScenario) : {};
  const { graph } = applyOverridesToGraph(BASELINE_GRAPH, overrides);
  const result = findAccessibleRoute(graph, origin, destination);

  return {
    statusCode: 200 as const,
    body: {
      status: result.status,
      reliabilityLabel: result.reliabilityLabel,
      summaryMessage: result.summaryMessage,
      totalDistance: result.totalDistance,
      estimatedMinutes: result.estimatedMinutes,
      liftUsage: result.liftUsage,
      rampCount: result.rampCount,
      accessibilityVerified: result.accessibilityVerified,
      stairsUsed: result.edges.filter((edge) => edge.connectionType === 'stairs').length,
      steps: result.steps.map((step) => ({
        instruction: step.instruction,
        detail: step.detail,
        distance: step.distance,
        floor: step.floor,
        icon: step.icon,
      })),
      blockers: result.blockers.map((blocker) => ({
        edgeName: blocker.edgeName,
        reason: blocker.reason,
        explanation: blocker.explanation,
      })),
      nodeIds: result.nodes.map((node) => node.id),
      dataset: 'simulated-campus',
    },
  };
}
