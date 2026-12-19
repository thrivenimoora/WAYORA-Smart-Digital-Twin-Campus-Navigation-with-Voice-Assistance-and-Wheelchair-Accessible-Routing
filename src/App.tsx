import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Accessibility, ShieldCheck } from 'lucide-react';
import { BASELINE_GRAPH, FLOOR_META, KEY_LIFTS } from './data/campusGraph';
import { findAccessibleRoute } from './engine/routing';
import {
  computeAffectedDestinations,
  computeCampusStats,
  getAccessibleDestinationsOnCurrentFloor,
  resetAllOverrides,
  restoreEdgeToBaseline,
  setEdgeOverride,
} from './services/coordinator';
import type { EdgeUpdatePayload } from './services/coordinator';
import {
  buildScenarioOverrides,
  detectActiveScenario,
} from './services/demoScenarios';
import {
  applyOverridesToGraph,
  clearOverrides,
  loadOverrides,
  pruneExpiredOverrides,
  saveOverrides,
  STORAGE_KEY,
} from './services/persistence';
import { speechManager } from './services/speechManager';
import {
  detectWakeWord,
  findNearestAccessibleLift,
  findNearestAccessibleRestroom,
  parseVoiceCommand,
} from './services/voiceAssistant';
import type { VoiceDialogStage } from './services/voiceAssistant';
import { useWakeWordEngine } from './hooks/useWakeWordEngine';
import type {
  DemoScenarioId,
  FloorLevel,
  OverrideMap,
  RouteResult,
  ToastMessage,
} from './types/campus';
import { CoordinatorPanel } from './components/CoordinatorPanel';
import { DemoScenariosBar } from './components/DemoScenariosBar';
import { GuidedTour, TOUR_STORAGE_KEY } from './components/GuidedTour';
import type { JudgeDemoPhase, TourMode } from './components/GuidedTour';
import { Header } from './components/Header';
import type { ActiveView } from './components/Header';
import { RealisticCampusMap } from './components/RealisticCampusMap';
import type { MapViewMode } from './components/RealisticCampusMap';
import { RoutePlanner } from './components/RoutePlanner';
import { RouteResultPanel } from './components/RouteResultPanel';
import { ToastContainer } from './components/ToastContainer';
import { VoiceNavigationMode } from './components/VoiceNavigationMode';
import { WayoraGuide } from './components/WayoraGuide';

export function App() {
  const [activeView, setActiveView] = useState<ActiveView>('navigator');
  const [originId, setOriginId] = useState<string>('main-entrance');
  const [destinationId, setDestinationId] = useState<string>('innovation-lab');
  const [floorView, setFloorView] = useState<FloorLevel>(0);
  const [selectedOptionId, setSelectedOptionId] = useState<string>('route-primary');
  const [highlightedEdgeId, setHighlightedEdgeId] = useState<string | null>(null);
  const [recentlyClosedEdgeId, setRecentlyClosedEdgeId] = useState<string | null>(null);
  const [isCalculating, setIsCalculating] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [mapViewMode, setMapViewMode] = useState<MapViewMode>('full-floor');
  const [tourMode, setTourMode] = useState<TourMode>('closed');
  const [tourStep, setTourStep] = useState(0);
  const [judgePhase, setJudgePhase] = useState<JudgeDemoPhase>('overview');
  const [browserOnline, setBrowserOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine,
  );
  const [apiState, setApiState] = useState<'checking' | 'online' | 'on-device'>('checking');

  // Simulated Live Navigation state (clearly labeled DEMO LIVE TRACKING)
  const [isTracking, setIsTracking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [navProgress, setNavProgress] = useState(0);
  const [simulatingMidTripClosure, setSimulatingMidTripClosure] = useState(false);
  const autoMidTripRef = useRef(false);

  // Centralized single-voice hands-free wake-word state machine
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceStage, setVoiceStage] = useState<VoiceDialogStage>('idle');
  const [ambiguityOptions, setAmbiguityOptions] = useState<Array<{ id: string; name: string }>>([]);
  const [lastTranscript, setLastTranscript] = useState('');
  const [lastResponse, setLastResponse] = useState('');
  const [voiceName, setVoiceName] = useState<string>(() => speechManager.getVoiceName());

  const voiceStageRef = useRef<VoiceDialogStage>(voiceStage);
  const originIdRef = useRef(originId);
  const destinationIdRef = useRef(destinationId);
  voiceStageRef.current = voiceStage;
  originIdRef.current = originId;
  destinationIdRef.current = destinationId;

  const lastSpokenStepRef = useRef<string>('');
  const lastInstructionTextRef = useRef<string>('');
  const navTransitionLockRef = useRef<boolean>(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const refreshVoiceName = () => {
      if (mountedRef.current) setVoiceName(speechManager.getVoiceName());
    };
    refreshVoiceName();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoiceName);
      return () => {
        mountedRef.current = false;
        window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoiceName);
      };
    }
    return () => {
      mountedRef.current = false;
    };
  }, []);

  /**
   * Single centralized announcement helper — routes EVERY utterance through
   * speechManager so ONLY one locked female voice can ever speak at a time.
   */
  const announce = useCallback(
    (
      input: string | string[],
      options?: { remember?: boolean; onComplete?: () => void; pauseMs?: number },
    ) => {
      const list = (Array.isArray(input) ? input : [input]).map((s) => s.trim()).filter(Boolean);
      const display = list.join(' ');
      if (display) {
        setLastResponse(display);
        if (options?.remember) {
          lastInstructionTextRef.current = display;
        }
      }
      speechManager.speak(list, {
        remember: options?.remember,
        pauseMs: options?.pauseMs,
        onComplete: options?.onComplete,
      });
    },
    [],
  );

  const handleToggleMute = useCallback(() => {
    setVoiceMuted((prev) => {
      const next = !prev;
      speechManager.setMuted(next);
      return next;
    });
  }, []);

  const handleStopSpeaking = useCallback(() => {
    speechManager.stop();
  }, []);

  const toastCounterRef = useRef(0);
  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    toastCounterRef.current += 1;
    const id = `toast-${toastCounterRef.current}-${Date.now()}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const [overrides, setOverrides] = useState<OverrideMap>(() => {
    const loaded = loadOverrides(BASELINE_GRAPH);
    return loaded.overrides;
  });

  const didNotifyLoadRef = useRef(false);

  useEffect(() => {
    try {
      if (!window.localStorage.getItem(TOUR_STORAGE_KEY)) {
        setTourMode('welcome');
      }
    } catch {
      setTourMode('welcome');
    }
  }, []);

  useEffect(() => {
    const markOnline = () => setBrowserOnline(true);
    const markOffline = () => setBrowserOnline(false);
    window.addEventListener('online', markOnline);
    window.addEventListener('offline', markOffline);
    const controller = new AbortController();
    fetch('/api/health', { signal: controller.signal })
      .then((response) => {
        if (!mountedRef.current) return;
        setApiState(response.ok ? 'online' : 'on-device');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        if (mountedRef.current) setApiState('on-device');
      });
    return () => {
      controller.abort();
      window.removeEventListener('online', markOnline);
      window.removeEventListener('offline', markOffline);
    };
  }, []);
  useEffect(() => {
    if (didNotifyLoadRef.current) return;
    didNotifyLoadRef.current = true;
    const check = loadOverrides(BASELINE_GRAPH);
    if (check.hadInvalidData) {
      pushToast({
        variant: 'warning',
        title: 'Recovered saved campus state',
        description: 'Invalid entries in LocalStorage were safely cleared.',
      });
    } else if (check.expiredEdgeIds.length > 0) {
      pushToast({
        variant: 'info',
        title: 'Expired closures restored',
        description: `${check.expiredEdgeIds.length} temporary update(s) reverted to baseline.`,
      });
    }
  }, [pushToast]);

  const updateOverrides = useCallback((next: OverrideMap) => {
    setOverrides(next);
    saveOverrides(next);
  }, []);

  // Auto-expire temporary closures every 10s
  useEffect(() => {
    const timer = window.setInterval(() => {
      setOverrides((current) => {
        const { nextOverrides, expiredEdgeIds } = pruneExpiredOverrides(current);
        if (expiredEdgeIds.length === 0) return current;
        saveOverrides(nextOverrides);
        pushToast({
          variant: 'success',
          title: 'Temporary closure expired',
          description: 'Affected connection(s) returned to baseline.',
        });
        return nextOverrides;
      });
    }, 10000);
    return () => window.clearInterval(timer);
  }, [pushToast]);

  // Cross-tab live sync
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      const loaded = loadOverrides(BASELINE_GRAPH);
      setOverrides(loaded.overrides);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const { graph: liveGraph } = useMemo(
    () => applyOverridesToGraph(BASELINE_GRAPH, overrides),
    [overrides],
  );

  const stats = useMemo(() => computeCampusStats(liveGraph), [liveGraph]);
  const activeScenario = useMemo(() => detectActiveScenario(overrides), [overrides]);
  const affected = useMemo(
    () => computeAffectedDestinations(BASELINE_GRAPH, liveGraph, 'main-entrance'),
    [liveGraph],
  );

  const routeResult = useMemo(
    () => findAccessibleRoute(liveGraph, originId, destinationId),
    [liveGraph, originId, destinationId],
  );

  const sameFloorDestinations = useMemo(
    () => getAccessibleDestinationsOnCurrentFloor(liveGraph, originId),
    [liveGraph, originId],
  );

  useEffect(() => {
    if (
      routeResult.alternatives.length > 0 &&
      !routeResult.alternatives.some((opt) => opt.id === selectedOptionId)
    ) {
      setSelectedOptionId(routeResult.alternatives[0].id);
    }
  }, [routeResult, selectedOptionId]);

  const activeRouteOption = useMemo(() => {
    if (routeResult.alternatives.length === 0) return null;
    return (
      routeResult.alternatives.find((opt) => opt.id === selectedOptionId) ??
      routeResult.alternatives[0]
    );
  }, [routeResult, selectedOptionId]);

  const flashTimeoutRef = useRef<number | null>(null);
  const flashClosedEdge = useCallback((edgeId: string) => {
    if (flashTimeoutRef.current) window.clearTimeout(flashTimeoutRef.current);
    setRecentlyClosedEdgeId(edgeId);
    flashTimeoutRef.current = window.setTimeout(() => {
      setRecentlyClosedEdgeId(null);
    }, 2800);
  }, []);

  const handleSimulateMidTripClosure = useCallback(() => {
    speechManager.stop();
    setSimulatingMidTripClosure(true);
    const next = buildScenarioOverrides('east-lift-closed');
    updateOverrides(next);
    flashClosedEdge(KEY_LIFTS.east);
    setNavProgress(0.18);
    announce(
      [
        'Your current route is no longer available.',
        'I am searching for another verified accessible route.',
        'East Lift is closed.',
        'Rerouting via West Lift.',
      ],
      { remember: true },
    );
    pushToast({
      variant: 'warning',
      title: 'East Lift closed during navigation',
      description: 'Route recalculated via West Lift. ETA and directions updated.',
    });
  }, [updateOverrides, flashClosedEdge, announce, pushToast]);

  // DEMO LIVE TRACKING loop
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!isTracking || isPaused || !activeRouteOption) return;
    if (prefersReduced) {
      setNavProgress(0.35);
      return;
    }

    let rafId = 0;
    let last = performance.now();
    const speed = 0.068;

    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setNavProgress((prev) => {
        const next = Math.min(1, prev + dt * speed);
        if (autoMidTripRef.current && next >= 0.42 && !overrides[KEY_LIFTS.east]) {
          autoMidTripRef.current = false;
          window.setTimeout(() => handleSimulateMidTripClosure(), 0);
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isTracking, isPaused, activeRouteOption, overrides, handleSimulateMidTripClosure]);

  // Slow, calm, single-voice turn-by-turn announcements during Live Demo Tracking
  useEffect(() => {
    if (navTransitionLockRef.current) return;
    if (!isTracking || !activeRouteOption) {
      if (!isTracking) lastSpokenStepRef.current = '';
      return;
    }
    if (routeResult.status === 'no-route') {
      const key = 'no-route';
      if (lastSpokenStepRef.current !== key) {
        lastSpokenStepRef.current = key;
        announce(['Sorry.', 'No verified accessible route is currently available.']);
      }
      return;
    }
    if (navProgress >= 0.995) {
      const destNode = activeRouteOption.nodes[activeRouteOption.nodes.length - 1];
      const key = `arrived-${destNode?.id}`;
      if (lastSpokenStepRef.current !== key) {
        lastSpokenStepRef.current = key;
        setVoiceStage('arrived');
        announce([`You have arrived at ${destNode?.name ?? 'your destination'}.`]);
      }
      return;
    }
    const stepIdx = Math.min(
      activeRouteOption.steps.length - 1,
      Math.max(1, Math.floor(navProgress * activeRouteOption.steps.length)),
    );
    const step = activeRouteOption.steps[stepIdx];
    if (step && lastSpokenStepRef.current !== step.id) {
      lastSpokenStepRef.current = step.id;
      const phrases = [step.instruction];
      if (step.distance > 0) {
        phrases.push(`In about ${step.distance} meters.`);
      }
      announce(phrases, { remember: true });
    }
  }, [isTracking, navProgress, activeRouteOption, routeResult.status, announce]);

  const finishTour = useCallback(() => {
    setTourMode('closed');
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
    } catch {
      /* storage can be blocked; the tour can still be reopened from Help */
    }
  }, []);

  const beginJudgeDemo = useCallback(() => {
    autoMidTripRef.current = false;
    updateOverrides({});
    setSimulatingMidTripClosure(false);
    setActiveView('navigator');
    setOriginId('main-entrance');
    setDestinationId('innovation-lab');
    setFloorView(0);
    setSelectedOptionId('route-primary');
    setNavProgress(0);
    setIsPaused(false);
    setIsTracking(false);
    setMapViewMode('full-floor');
    setJudgePhase('overview');
    setTourMode('judge-demo');
  }, [updateOverrides]);

  useEffect(() => {
    if (tourMode !== 'judge-demo' || judgePhase === 'arrived') return;

    if (judgePhase === 'navigating') {
      if (navProgress >= 0.98) setJudgePhase('arrived');
      return;
    }

    const delay = judgePhase === 'overview' ? 2600 : judgePhase === 'selecting' ? 2400 : 2800;
    const timer = window.setTimeout(() => {
      if (judgePhase === 'overview') {
        setOriginId('main-entrance');
        setDestinationId('innovation-lab');
        setFloorView(0);
        setMapViewMode('full-floor');
        setIsTracking(false);
        setJudgePhase('selecting');
        return;
      }
      if (judgePhase === 'selecting') {
        setJudgePhase('routing');
        return;
      }
      setNavProgress(0);
      setIsPaused(false);
      setIsTracking(true);
      setMapViewMode('live-nav');
      setFloorView(0);
      setJudgePhase('navigating');
    }, delay);

    return () => window.clearTimeout(timer);
  }, [tourMode, judgePhase, navProgress]);

  const handleStartTracking = useCallback(() => {
    if (!activeRouteOption) return;
    setNavProgress(0);
    setIsPaused(false);
    setIsTracking(true);
    setMapViewMode('live-nav');
    setFloorView(activeRouteOption.nodes[0]?.floor ?? 0);
  }, [activeRouteOption]);

  const handleStartInnovationDemo = () => {
    updateOverrides({});
    setSimulatingMidTripClosure(false);
    setOriginId('main-entrance');
    setDestinationId('innovation-lab');
    setFloorView(0);
    setSelectedOptionId('route-primary');
    setNavProgress(0);
    setIsPaused(false);
    setIsTracking(true);
    setMapViewMode('live-nav');
    autoMidTripRef.current = true;
    pushToast({
      variant: 'info',
      title: 'Demo started: Main Entrance → Innovation Lab',
      description: 'East Lift will close mid-trip to demonstrate live accessible rerouting.',
    });
  };

  const handleStartRestroomDemo = () => {
    updateOverrides({});
    autoMidTripRef.current = false;
    setSimulatingMidTripClosure(false);
    setOriginId('main-entrance');
    setDestinationId('restroom-g');
    setFloorView(0);
    setSelectedOptionId('route-primary');
    setNavProgress(0);
    setIsPaused(false);
    setIsTracking(true);
    setMapViewMode('live-nav');
    pushToast({
      variant: 'info',
      title: 'Demo started: Accessible Restroom',
      description: 'Showing Ground Floor accessible restroom interior and step-free route.',
    });
  };

  const handleRecalculate = useCallback(() => {
    setIsCalculating(true);
    window.setTimeout(() => {
      setIsCalculating(false);
      pushToast({
        variant: routeResult.status === 'no-route' ? 'error' : 'success',
        title: 'Route recalculated',
        description: routeResult.summaryMessage,
      });
    }, 240);
  }, [routeResult, pushToast]);

  const handleApplyScenario = (scenarioId: DemoScenarioId) => {
    autoMidTripRef.current = false;
    const nextOverrides = buildScenarioOverrides(scenarioId);
    updateOverrides(nextOverrides);
    setSimulatingMidTripClosure(scenarioId !== 'normal');
    setSelectedOptionId('route-primary');
    if (scenarioId === 'normal') {
      pushToast({
        variant: 'success',
        title: 'Normal Campus restored',
        description: 'All lifts and accessible pathways are open.',
      });
    } else if (scenarioId === 'east-lift-closed') {
      flashClosedEdge(KEY_LIFTS.east);
      pushToast({
        variant: 'warning',
        title: 'East Lift Closed',
        description: 'Active route recalculated via West Lift.',
      });
    } else {
      flashClosedEdge(KEY_LIFTS.west);
      announce(['Sorry.', 'No verified accessible route is currently available.']);
      pushToast({
        variant: 'error',
        title: 'Both Lifts Closed',
        description: 'No verified accessible route is currently available.',
      });
    }
  };

  const handleCoordinatorUpdate = (payload: EdgeUpdatePayload) => {
    const edge = BASELINE_GRAPH.edges.find((e) => e.id === payload.edgeId);
    const next = setEdgeOverride(BASELINE_GRAPH, overrides, payload);
    updateOverrides(next);
    if (!edge) return;
    if (payload.availabilityStatus === 'closed') {
      flashClosedEdge(edge.id);
      pushToast({
        variant: 'warning',
        title: `${edge.name} closed`,
        description: payload.closureReason ?? 'Routes updated immediately.',
      });
    } else if (payload.accessibilityStatus === 'unknown') {
      pushToast({
        variant: 'warning',
        title: `${edge.name} marked Unknown`,
        description: 'Excluded from accessible routing.',
      });
    } else {
      pushToast({
        variant: 'success',
        title: `${edge.name} opened`,
        description: 'Available for verified step-free routing.',
      });
    }
  };

  const handleRestoreEdge = (edgeId: string) => {
    updateOverrides(restoreEdgeToBaseline(overrides, edgeId));
    pushToast({ variant: 'success', title: 'Connection restored to baseline' });
  };

  const handleResetAll = () => {
    setOverrides(resetAllOverrides());
    clearOverrides();
    setSimulatingMidTripClosure(false);
    pushToast({ variant: 'success', title: 'All facility overrides cleared' });
  };

  const handleSelectNodeFromMap = (nodeId: string, role: 'origin' | 'destination') => {
    if (role === 'origin') {
      setOriginId(nodeId);
    } else {
      setDestinationId(nodeId);
    }
    setNavProgress(0);
    setSelectedOptionId('route-primary');
  };

  /**
   * Automatically redirects to the Campus Twin map, enters Live Navigation,
   * and starts speaking the first real Dijkstra direction with calm pauses.
   */
  const launchLiveNavigationFromVoice = useCallback(
    (preview: RouteResult, destName: string) => {
      if (!mountedRef.current) return;
      const firstStep = preview.steps[1];
      lastSpokenStepRef.current = firstStep?.id ?? 'voice-step-1';
      setActiveView('navigator');
      setMapViewMode('live-nav');
      setFloorView(preview.origin?.floor ?? 0);
      setNavProgress(0);
      setIsPaused(false);
      setIsTracking(true);
      setVoiceStage('navigating');
      navTransitionLockRef.current = false;

      const startPhrases = ['Starting navigation.'];
      if (firstStep) {
        startPhrases.push(firstStep.instruction);
        if (firstStep.distance > 0) {
          startPhrases.push(`In about ${firstStep.distance} meters.`);
        }
      } else {
        startPhrases.push(`Continue toward ${destName}.`);
      }
      announce(startPhrases, { remember: true });
    },
    [announce],
  );

  // Wake word handler: "WAYORA"
  const handleWakeDetected = useCallback(() => {
    autoMidTripRef.current = false;
    navTransitionLockRef.current = false;
    setAmbiguityOptions([]);
    setLastTranscript('WAYORA');
    setVoiceStage('wake-detected');
    window.setTimeout(() => {
      if (mountedRef.current) {
        setVoiceStage('awaiting-origin');
      }
    }, 60);
    announce(['Hello.', 'Where are you starting from?']);
  }, [announce]);

  const handleStartVoiceWorkflow = useCallback(() => {
    handleWakeDetected();
  }, [handleWakeDetected]);

  // Full hands-free conversational command router connected to the REAL Dijkstra engine
  const handleVoiceCommand = useCallback(
    (transcript: string) => {
      const wake = detectWakeWord(transcript);
      // Bare "WAYORA" typed or spoken triggers the wake greeting directly
      if (wake.matched && !wake.commandAfterWake) {
        handleWakeDetected();
        return;
      }

      const effectiveText = wake.matched ? wake.commandAfterWake : transcript;
      const currentStage = voiceStageRef.current;
      const currentOrigin = originIdRef.current;
      const currentDest = destinationIdRef.current;

      setLastTranscript(transcript);
      setAmbiguityOptions([]);

      const { action } = parseVoiceCommand(effectiveText, liveGraph, currentStage);

      switch (action.type) {
        case 'from-to': {
          setOriginId(action.originId);
          setDestinationId(action.destinationId);
          originIdRef.current = action.originId;
          destinationIdRef.current = action.destinationId;
          setSelectedOptionId('route-primary');
          setNavProgress(0);
          setVoiceStage('calculating');
          const preview = findAccessibleRoute(liveGraph, action.originId, action.destinationId);
          if (preview.status === 'no-route') {
            setVoiceStage('awaiting-destination');
            announce(['Sorry.', 'No verified accessible route is currently available.']);
          } else {
            navTransitionLockRef.current = true;
            announce(
              [
                `Starting point is ${action.originName}.`,
                `Your destination is ${action.destinationName}.`,
                'I am finding an accessible route.',
              ],
              {
                onComplete: () => launchLiveNavigationFromVoice(preview, action.destinationName),
              },
            );
          }
          break;
        }
        case 'ambiguous':
          setAmbiguityOptions(action.options);
          announce([action.question]);
          break;
        case 'set-location': {
          if (currentStage === 'awaiting-origin' || currentStage === 'wake-detected' || currentStage === 'idle') {
            setOriginId(action.nodeId);
            originIdRef.current = action.nodeId;
            setFloorView(liveGraph.nodes.find((n) => n.id === action.nodeId)?.floor ?? 0);
            setVoiceStage('awaiting-destination');
            announce(['Starting point selected.', 'Where would you like to go?']);
          } else {
            setDestinationId(action.nodeId);
            destinationIdRef.current = action.nodeId;
            setSelectedOptionId('route-primary');
            setNavProgress(0);
            setVoiceStage('calculating');
            const preview = findAccessibleRoute(liveGraph, currentOrigin, action.nodeId);
            if (preview.status === 'no-route') {
              setVoiceStage('awaiting-destination');
              announce([
                `Your destination is ${action.nodeName}.`,
                'Sorry.',
                'No verified accessible route is currently available.',
              ]);
            } else {
              // Automatically open Campus Twin map + start Live Navigation!
              navTransitionLockRef.current = true;
              announce(
                [
                  `Your destination is ${action.nodeName}.`,
                  'I am finding an accessible route.',
                ],
                {
                  onComplete: () => launchLiveNavigationFromVoice(preview, action.nodeName),
                },
              );
            }
          }
          break;
        }
        case 'confirm-yes': {
          const preview = findAccessibleRoute(liveGraph, currentOrigin, currentDest);
          const destName = liveGraph.nodes.find((n) => n.id === currentDest)?.name ?? 'your destination';
          if (preview.status === 'no-route') {
            setVoiceStage('awaiting-destination');
            announce(['Sorry.', 'No verified accessible route is currently available.']);
          } else {
            navTransitionLockRef.current = true;
            launchLiveNavigationFromVoice(preview, destName);
          }
          break;
        }
        case 'confirm-no':
          setVoiceStage('awaiting-destination');
          announce(['Okay.', 'Where would you like to go instead?']);
          break;
        case 'change-destination':
          navTransitionLockRef.current = false;
          setIsTracking(false);
          setIsPaused(false);
          setVoiceStage('awaiting-destination');
          announce(['Where would you like to go?']);
          break;
        case 'change-origin':
          navTransitionLockRef.current = false;
          setIsTracking(false);
          setIsPaused(false);
          setVoiceStage('awaiting-origin');
          announce(['Where are you starting from?']);
          break;
        case 'repeat': {
          const repeated = speechManager.repeatLast();
          if (!repeated) {
            announce([
              lastInstructionTextRef.current ||
                routeResult.steps[1]?.instruction ||
                'Say Wayora to begin navigation.',
            ]);
          }
          break;
        }
        case 'alternative-route': {
          if (routeResult.alternatives.length > 1) {
            const curIdx = routeResult.alternatives.findIndex((a) => a.id === selectedOptionId);
            const nextOpt = routeResult.alternatives[(curIdx + 1) % routeResult.alternatives.length];
            setSelectedOptionId(nextOpt.id);
            announce(
              [
                `Switched to ${nextOpt.label}.`,
                `${nextOpt.totalDistance} meters.`,
                `About ${nextOpt.estimatedMinutes} minute${nextOpt.estimatedMinutes === 1 ? '' : 's'}.`,
              ],
              { remember: true },
            );
          } else if (routeResult.status === 'no-route') {
            announce(['Sorry.', 'No verified accessible route is currently available.']);
          } else {
            announce(['There is only one verified accessible route right now.']);
          }
          break;
        }
        case 'go-back': {
          const oldOrigin = currentOrigin;
          const oldDest = currentDest;
          setOriginId(oldDest);
          setDestinationId(oldOrigin);
          originIdRef.current = oldDest;
          destinationIdRef.current = oldOrigin;
          setNavProgress(0);
          setSelectedOptionId('route-primary');
          const origName = liveGraph.nodes.find((n) => n.id === oldOrigin)?.name ?? 'your starting point';
          const preview = findAccessibleRoute(liveGraph, oldDest, oldOrigin);
          if (preview.status === 'no-route') {
            announce(['Sorry.', 'No verified accessible return route is available.']);
          } else {
            navTransitionLockRef.current = true;
            announce([`Returning to ${origName}.`, 'I am finding an accessible route.'], {
              onComplete: () => launchLiveNavigationFromVoice(preview, origName),
            });
          }
          break;
        }
        case 'nearest-lift': {
          const foundLift = findNearestAccessibleLift(liveGraph, currentOrigin);
          if (!foundLift) {
            announce(['Sorry.', 'No verified accessible lift is currently available.']);
          } else {
            setDestinationId(foundLift.nodeId);
            destinationIdRef.current = foundLift.nodeId;
            setSelectedOptionId('route-primary');
            setNavProgress(0);
            const preview = findAccessibleRoute(liveGraph, currentOrigin, foundLift.nodeId);
            navTransitionLockRef.current = true;
            announce(
              [
                `Nearest accessible lift is ${foundLift.name}.`,
                `On the ${foundLift.floorLabel}.`,
                'This route stays step-free and does not use stairs.',
              ],
              { onComplete: () => launchLiveNavigationFromVoice(preview, foundLift.name) },
            );
          }
          break;
        }
        case 'nearest-restroom': {
          const found = findNearestAccessibleRestroom(liveGraph, currentOrigin);
          if (!found) {
            announce(['Sorry.', 'No verified accessible restroom route is currently available.']);
          } else {
            setDestinationId(found.nodeId);
            destinationIdRef.current = found.nodeId;
            setSelectedOptionId('route-primary');
            setNavProgress(0);
            const preview = findAccessibleRoute(liveGraph, currentOrigin, found.nodeId);
            navTransitionLockRef.current = true;
            announce(
              [
                `Nearest accessible restroom is ${found.name}.`,
                `On the ${found.floorLabel}.`,
                `${found.distance} meters away.`,
              ],
              {
                onComplete: () => launchLiveNavigationFromVoice(preview, found.name),
              },
            );
          }
          break;
        }
        case 'switch-floor':
          setFloorView(action.floor);
          setMapViewMode('full-floor');
          announce([`Switched to ${FLOOR_META[action.floor].label}.`]);
          break;
        case 'where-am-i': {
          const originNode = liveGraph.nodes.find((n) => n.id === currentOrigin);
          const segIdx = Math.min(
            Math.max(0, routeResult.nodes.length - 1),
            Math.floor(navProgress * Math.max(1, routeResult.nodes.length - 1)),
          );
          const currentNode = isTracking && routeResult.nodes[segIdx] ? routeResult.nodes[segIdx] : originNode;
          announce([
            'Simulated demo tracking.',
            `You are on ${FLOOR_META[currentNode?.floor ?? floorView].label}.`,
            `Near ${currentNode?.name ?? 'Main Entrance'}.`,
          ]);
          break;
        }
        case 'distance': {
          if (routeResult.status === 'no-route') {
            announce(['Sorry.', 'No verified accessible route is currently available.']);
          } else {
            const leftDist = Math.round(routeResult.totalDistance * (1 - navProgress));
            announce([`${leftDist} meters remaining.`, `To ${routeResult.destination?.name ?? 'your destination'}.`]);
          }
          break;
        }
        case 'eta': {
          if (routeResult.status === 'no-route') {
            announce(['Sorry.', 'No verified accessible route is currently available.']);
          } else {
            const leftDist = Math.round(routeResult.totalDistance * (1 - navProgress));
            const leftMin = Math.max(1, Math.round(routeResult.estimatedMinutes * (1 - navProgress)));
            announce([
              `About ${leftMin} minute${leftMin === 1 ? '' : 's'} remaining.`,
              `${leftDist} meters to go.`,
            ]);
          }
          break;
        }
        case 'start-nav':
          if (activeRouteOption) {
            const destName = routeResult.destination?.name ?? 'your destination';
            navTransitionLockRef.current = true;
            launchLiveNavigationFromVoice(routeResult, destName);
          } else {
            announce(['Sorry.', 'No verified accessible route is currently available.']);
          }
          break;
        case 'pause-nav':
          setIsPaused(true);
          announce(['Navigation paused.']);
          break;
        case 'resume-nav':
          setIsPaused(false);
          setVoiceStage('navigating');
          if (!isTracking && activeRouteOption) {
            setActiveView('navigator');
            setMapViewMode('live-nav');
            setIsTracking(true);
          }
          announce(['Resuming navigation.']);
          break;
        case 'stop-nav':
          navTransitionLockRef.current = false;
          autoMidTripRef.current = false;
          setIsTracking(false);
          setIsPaused(false);
          setNavProgress(0);
          setVoiceStage('idle');
          setMapViewMode('full-floor');
          announce(['Navigation stopped.']);
          break;
        case 'restart-nav':
          lastSpokenStepRef.current = '';
          setNavProgress(0);
          setIsPaused(false);
          setVoiceStage('navigating');
          announce(['Restarting navigation from the beginning.']);
          break;
        case 'recalculate':
          handleRecalculate();
          if (routeResult.status === 'no-route') {
            announce(['Sorry.', 'No verified accessible route is currently available.']);
          } else {
            announce([
              'Route recalculated.',
              `${routeResult.totalDistance} meters.`,
              `About ${routeResult.estimatedMinutes} minute${routeResult.estimatedMinutes === 1 ? '' : 's'}.`,
            ]);
          }
          break;
        case 'swap':
          setOriginId(currentDest);
          setDestinationId(currentOrigin);
          originIdRef.current = currentDest;
          destinationIdRef.current = currentOrigin;
          setNavProgress(0);
          announce(['Swapped starting point and destination.']);
          break;
        default:
          if (
            currentStage === 'awaiting-origin' ||
            currentStage === 'awaiting-destination' ||
            currentStage === 'wake-detected'
          ) {
            announce(['Sorry, I did not catch that.', 'Please repeat it slowly.']);
          } else {
            announce(['Say Wayora, followed by a command such as repeat, where am I, pause, or stop navigation.']);
          }
          break;
      }
    },
    [
      liveGraph,
      floorView,
      navProgress,
      routeResult,
      activeRouteOption,
      selectedOptionId,
      isTracking,
      handleWakeDetected,
      launchLiveNavigationFromVoice,
      handleRecalculate,
      announce,
    ],
  );

  // Single app-wide continuous wake-word microphone engine
  const wakeEngine = useWakeWordEngine({
    stage: voiceStage,
    onWakeDetected: handleWakeDetected,
    onCommandTranscript: (transcript) => handleVoiceCommand(transcript),
  });

  const sharedWakeProps = {
    enabled: wakeEngine.enabled,
    status: wakeEngine.status,
    micActive: wakeEngine.micActive,
    isSpeaking: wakeEngine.isSpeaking,
    interimTranscript: wakeEngine.interimTranscript,
    errorMessage: wakeEngine.errorMessage,
    supported: wakeEngine.supported,
    voiceName,
    onEnableHandsFree: wakeEngine.enableHandsFree,
    onDisableHandsFree: wakeEngine.disableHandsFree,
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        activeView={activeView}
        onChangeView={setActiveView}
        onOpenTour={() => {
          setTourStep(0);
          setTourMode('welcome');
          setActiveView('navigator');
        }}
        operationalLifts={stats.operationalLifts}
        totalLifts={stats.totalLifts}
        closedCount={stats.closed}
        unknownCount={stats.unknown}
        modifiedCount={stats.modifiedCount}
      />

      <main
        id="main-content"
        className="mx-auto w-full max-w-[1540px] flex-1 px-4 py-4 sm:px-6"
      >
        {activeView === 'navigator' ? (
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
            <div className="space-y-4">
              <RoutePlanner
                graph={liveGraph}
                nodes={liveGraph.nodes}
                originId={originId}
                destinationId={destinationId}
                onOriginChange={(id) => {
                  setOriginId(id);
                  setNavProgress(0);
                  setSelectedOptionId('route-primary');
                  const node = liveGraph.nodes.find((n) => n.id === id);
                  if (node && !isTracking) setFloorView(node.floor);
                }}
                onDestinationChange={(id) => {
                  setDestinationId(id);
                  setNavProgress(0);
                  setSelectedOptionId('route-primary');
                }}
                onSwap={() => {
                  setOriginId(destinationId);
                  setDestinationId(originId);
                  setNavProgress(0);
                }}
                onSubmit={handleRecalculate}
                onStartLiveDemo={handleStartTracking}
                isCalculating={isCalculating}
                hasVerifiedRoute={
                  routeResult.status === 'verified' ||
                  routeResult.status === 'verified-with-closures'
                }
                stats={stats}
              />

              <RouteResultPanel
                result={routeResult}
                selectedOptionId={selectedOptionId}
                onSelectOption={setSelectedOptionId}
                onHighlightEdge={setHighlightedEdgeId}
                isCalculating={isCalculating}
                onOpenCoordinator={() => setActiveView('coordinator')}
                sameFloorDestinations={sameFloorDestinations}
                onSelectDestination={(id) => {
                  setDestinationId(id);
                  setSelectedOptionId('route-primary');
                  setNavProgress(0);
                }}
                onFocusDestinationSelect={() => document.getElementById('destination-select')?.focus()}
              />
            </div>

            <div className="space-y-4 xl:sticky xl:top-[72px]">
              <RealisticCampusMap
                graph={liveGraph}
                originId={originId}
                destinationId={destinationId}
                activeRoute={activeRouteOption}
                hasNoRoute={routeResult.status === 'no-route'}
                floorView={floorView}
                onChangeFloor={setFloorView}
                onSelectNode={handleSelectNodeFromMap}
                highlightedEdgeId={highlightedEdgeId}
                recentlyClosedEdgeId={recentlyClosedEdgeId}
                mapViewMode={mapViewMode}
                onChangeMapViewMode={(mode) => {
                  setMapViewMode(mode);
                  if (mode === 'live-nav' && !isTracking && activeRouteOption) {
                    setIsTracking(true);
                    setIsPaused(false);
                  }
                }}
                isTracking={isTracking}
                isPaused={isPaused}
                navProgress={navProgress}
                onStartTracking={handleStartTracking}
                onTogglePause={() => setIsPaused((p) => !p)}
                onRestartTracking={() => {
                  lastSpokenStepRef.current = '';
                  setNavProgress(0);
                  setIsPaused(false);
                }}
                onExitTracking={() => {
                  navTransitionLockRef.current = false;
                  setIsTracking(false);
                  setIsPaused(false);
                  setNavProgress(0);
                  setMapViewMode('full-floor');
                  autoMidTripRef.current = false;
                }}
                onRecalculate={handleRecalculate}
                onSimulateLiftClosure={handleSimulateMidTripClosure}
                simulatingMidTripClosure={simulatingMidTripClosure}
                operationalLifts={stats.operationalLifts}
                totalLifts={stats.totalLifts}
                closedCount={stats.closed}
              />

              <DemoScenariosBar
                activeScenario={activeScenario}
                onSelectScenario={handleApplyScenario}
                onStartInnovationDemo={handleStartInnovationDemo}
                onStartRestroomDemo={handleStartRestroomDemo}
              />
            </div>
          </div>
        ) : activeView === 'voice' ? (
          <VoiceNavigationMode
            stage={voiceStage}
            originName={liveGraph.nodes.find((n) => n.id === originId)?.name ?? 'Main Entrance'}
            destinationName={liveGraph.nodes.find((n) => n.id === destinationId)?.name ?? 'Innovation Lab'}
            currentFloor={floorView}
            routeResult={routeResult}
            currentInstruction={lastInstructionTextRef.current}
            remainingDist={Math.round(routeResult.totalDistance * (1 - navProgress))}
            remainingMin={Math.max(routeResult.status === 'no-route' ? 0 : 1, Math.round(routeResult.estimatedMinutes * (1 - navProgress)))}
            navProgress={navProgress}
            isTracking={isTracking}
            isPaused={isPaused}
            muted={voiceMuted}
            lastTranscript={lastTranscript}
            lastResponse={lastResponse}
            ambiguityOptions={ambiguityOptions}
            onCommand={handleVoiceCommand}
            onToggleMute={handleToggleMute}
            onStopSpeaking={handleStopSpeaking}
            onStartWorkflow={handleStartVoiceWorkflow}
            onPickOption={(name) => handleVoiceCommand(name)}
            onOpenMap={() => setActiveView('navigator')}
            wake={sharedWakeProps}
          />
        ) : (
          <CoordinatorPanel
            graph={liveGraph}
            stats={stats}
            affected={affected}
            onUpdateEdge={handleCoordinatorUpdate}
            onRestoreEdge={handleRestoreEdge}
            onResetAll={handleResetAll}
            onViewMap={() => setActiveView('navigator')}
          />
        )}
      </main>

      <footer className="mt-6 border-t border-[#22345E]/80 bg-[#060B18]/90">
        <div className="mx-auto flex max-w-[1540px] flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs text-[#8FA3C9] sm:px-6">
          <div className="flex items-center gap-2">
            <Accessibility className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            <span className="font-display font-bold text-white">WAYORA</span>
            <span>— Digital Twin Campus Navigation & Hands-Free Wake-Word Guide</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1 text-cyan-200/90">
              <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              {browserOnline ? 'Online' : 'Offline'}
              {' · '}
              {apiState === 'online' ? 'Route API connected' : 'On-device route engine'}
              {' · '}
              Simulated tracking labeled DEMO
            </span>
          </div>
        </div>
      </footer>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <GuidedTour
        mode={tourMode}
        stepIndex={tourStep}
        onStepChange={setTourStep}
        onStartTour={() => {
          setActiveView('navigator');
          setTourStep(0);
          setTourMode('tour');
        }}
        onStartJudgeDemo={beginJudgeDemo}
        onSkipOrFinish={finishTour}
        onTryExampleRoute={() => {
          autoMidTripRef.current = false;
          setActiveView('navigator');
          setOriginId('main-entrance');
          setDestinationId('cafeteria');
          setFloorView(0);
          setSelectedOptionId('route-primary');
          setNavProgress(0);
          setIsTracking(false);
          setMapViewMode('full-floor');
        }}
        judgePhase={judgePhase}
        routeSummary={{
          originName: routeResult.origin?.name ?? 'Main Entrance',
          destinationName: routeResult.destination?.name ?? 'Innovation Lab',
          distance: routeResult.totalDistance,
          minutes: routeResult.estimatedMinutes,
          liftChain: routeResult.liftUsage.join(' → ') || 'step-free corridors',
        }}
        onExitJudgeDemo={() => {
          setIsTracking(false);
          setTourMode('closed');
          try {
            window.localStorage.setItem(TOUR_STORAGE_KEY, '1');
          } catch {
            /* ignore */
          }
        }}
        onReplayJudgeDemo={beginJudgeDemo}
      />
      <WayoraGuide
        stage={voiceStage}
        onCommand={handleVoiceCommand}
        lastTranscript={lastTranscript}
        lastResponse={lastResponse}
        muted={voiceMuted}
        onToggleMute={handleToggleMute}
        onStopSpeaking={handleStopSpeaking}
        wake={sharedWakeProps}
      />
    </div>
  );
}

export default App;
