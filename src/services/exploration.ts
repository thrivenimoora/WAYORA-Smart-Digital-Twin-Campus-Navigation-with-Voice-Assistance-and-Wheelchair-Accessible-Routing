import type { AchievementDef, ExplorationState } from '../types/campus';

const EXPLORATION_STORAGE_KEY = 'wayora_exploration_v1';

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first-verified-route',
    title: 'Pathfinder',
    description: 'Discovered your first verified step-free campus route.',
  },
  {
    id: 'multi-floor-navigator',
    title: 'Lift Navigator',
    description: 'Planned an accessible journey across campus floors using a lift.',
  },
  {
    id: 'detour-adapted',
    title: 'Detour Ready',
    description: 'Successfully rerouted around a live temporary closure.',
  },
  {
    id: 'campus-explorer',
    title: 'Campus Explorer',
    description: 'Inspected 5 or more accessible buildings on the isometric map.',
  },
  {
    id: 'safety-shield',
    title: 'Safety First',
    description: 'Handled an unavailable vertical route without using stairs.',
  },
];

export const DEFAULT_EXPLORATION: ExplorationState = {
  visitedNodeIds: [],
  unlockedAchievementIds: [],
  routesDiscovered: 0,
};

export function loadExploration(): ExplorationState {
  try {
    const raw = window.localStorage.getItem(EXPLORATION_STORAGE_KEY);
    if (!raw) return DEFAULT_EXPLORATION;
    const parsed = JSON.parse(raw) as Partial<ExplorationState>;
    return {
      visitedNodeIds: Array.isArray(parsed.visitedNodeIds)
        ? parsed.visitedNodeIds.filter((id): id is string => typeof id === 'string')
        : [],
      unlockedAchievementIds: Array.isArray(parsed.unlockedAchievementIds)
        ? parsed.unlockedAchievementIds.filter((id): id is string => typeof id === 'string')
        : [],
      routesDiscovered:
        typeof parsed.routesDiscovered === 'number' && Number.isFinite(parsed.routesDiscovered)
          ? Math.max(0, parsed.routesDiscovered)
          : 0,
    };
  } catch {
    return DEFAULT_EXPLORATION;
  }
}

export function saveExploration(state: ExplorationState): void {
  try {
    window.localStorage.setItem(EXPLORATION_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function unlockAchievement(
  current: ExplorationState,
  achievementId: string,
): { next: ExplorationState; newlyUnlocked: AchievementDef | null } {
  if (current.unlockedAchievementIds.includes(achievementId)) {
    return { next: current, newlyUnlocked: null };
  }
  const def = ACHIEVEMENTS.find((a) => a.id === achievementId) ?? null;
  if (!def) return { next: current, newlyUnlocked: null };

  return {
    next: {
      ...current,
      unlockedAchievementIds: [...current.unlockedAchievementIds, achievementId],
    },
    newlyUnlocked: def,
  };
}

export function recordVisitedNode(
  current: ExplorationState,
  nodeId: string,
): { next: ExplorationState; newlyUnlocked: AchievementDef | null } {
  if (current.visitedNodeIds.includes(nodeId)) {
    return { next: current, newlyUnlocked: null };
  }
  const visitedNodeIds = [...current.visitedNodeIds, nodeId];
  const base: ExplorationState = { ...current, visitedNodeIds };
  if (visitedNodeIds.length >= 5) {
    return unlockAchievement(base, 'campus-explorer');
  }
  return { next: base, newlyUnlocked: null };
}
