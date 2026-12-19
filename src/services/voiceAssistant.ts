import { FLOOR_META } from '../data/campusGraph';
import { findAccessibleRoute } from '../engine/routing';
import type { CampusGraph, FloorLevel } from '../types/campus';

export type VoiceDialogStage =
  | 'idle'
  | 'wake-detected'
  | 'awaiting-origin'
  | 'awaiting-destination'
  | 'calculating'
  | 'awaiting-confirmation'
  | 'navigating'
  | 'arrived';

/**
 * Robust fuzzy wake-word matcher covering common Chrome SpeechRecognition
 * transcriptions for "WAYORA".
 */
const WAKE_WORD_REGEX =
  /\b(?:hey\s+|ok\s+|okay\s+|hi\s+)?(wayora|wyora|way\s*ora|wei\s*ora|vaiora|wiora|why\s*ora|way\s*aura|way\s*or\s*a)\b/i;

export function detectWakeWord(transcript: string): {
  matched: boolean;
  commandAfterWake: string;
} {
  const match = transcript.match(WAKE_WORD_REGEX);
  if (!match || match.index === undefined) {
    return { matched: false, commandAfterWake: '' };
  }
  const after = transcript
    .slice(match.index + match[0].length)
    .replace(/^[\s,.:;!?-]+/, '')
    .trim();
  return { matched: true, commandAfterWake: after };
}

export type VoiceAction =
  | { type: 'from-to'; originId: string; originName: string; destinationId: string; destinationName: string }
  | { type: 'set-location'; nodeId: string; nodeName: string; startLive: boolean }
  | { type: 'ambiguous'; question: string; options: Array<{ id: string; name: string }> }
  | { type: 'confirm-yes' }
  | { type: 'confirm-no' }
  | { type: 'nearest-restroom' }
  | { type: 'nearest-lift' }
  | { type: 'switch-floor'; floor: FloorLevel }
  | { type: 'repeat' }
  | { type: 'where-am-i' }
  | { type: 'distance' }
  | { type: 'eta' }
  | { type: 'start-nav' }
  | { type: 'pause-nav' }
  | { type: 'resume-nav' }
  | { type: 'stop-nav' }
  | { type: 'restart-nav' }
  | { type: 'change-destination' }
  | { type: 'change-origin' }
  | { type: 'alternative-route' }
  | { type: 'go-back' }
  | { type: 'recalculate' }
  | { type: 'swap' }
  | { type: 'unknown' };

export interface ParsedVoiceCommand {
  action: VoiceAction;
  rawText: string;
}

const LOCATION_SYNONYMS: Array<{ patterns: string[]; nodeId: string }> = [
  { patterns: ['innovation lab', 'innovation center', 'innovation', 'tech lab'], nodeId: 'innovation-lab' },
  { patterns: ['accessible restroom', 'restroom', 'washroom', 'toilet', 'bathroom', 'wc'], nodeId: 'restroom-g' },
  { patterns: ['main library', 'library', 'books'], nodeId: 'library' },
  { patterns: ['cafeteria', 'canteen', 'commons', 'dining', 'food', 'cafe'], nodeId: 'cafeteria' },
  { patterns: ['main auditorium', 'auditorium', 'hall', 'theater', 'theatre', 'stage'], nodeId: 'auditorium' },
  { patterns: ['reception', 'welcome desk', 'front desk', 'help desk', 'info desk'], nodeId: 'reception' },
  { patterns: ['classroom 102', 'cs classroom', 'classroom', 'cs dept', 'computer science'], nodeId: 'cs-dept' },
  { patterns: ['robotics lab', 'robotics and systems', 'robotics', 'systems lab'], nodeId: 'robotics-lab' },
  { patterns: ['engineering department', 'engineering dept', 'engineering'], nodeId: 'engineering-dept' },
  { patterns: ['quiet study lounge', 'quiet lounge', 'quiet study', 'study lounge', 'lounge'], nodeId: 'quiet-lounge' },
  { patterns: ['rooftop study terrace', 'rooftop terrace', 'study terrace', 'rooftop', 'terrace'], nodeId: 'solar-terrace' },
  { patterns: ['central atrium', 'atrium'], nodeId: 'atrium' },
  { patterns: ['central bridge', 'bridge'], nodeId: 'central-landing-1' },
  { patterns: ['main entrance', 'main entry', 'front entrance'], nodeId: 'main-entrance' },
  { patterns: ['west entrance', 'west entry'], nodeId: 'west-entrance' },
  { patterns: ['east accessible lift', 'east lift', 'east elevator'], nodeId: 'east-lift-g' },
  { patterns: ['west accessible lift', 'west lift', 'west elevator'], nodeId: 'west-lift-g' },
  { patterns: ['second floor hub', 'l2 concourse', 'concourse'], nodeId: 'north-bridge-2' },
];

/**
 * Matches a single location phrase against campus synonyms and node names.
 * Returns disambiguation candidates if the user speaks an unclear generic word
 * like "entrance", "lift", or "lab".
 */
function matchLocationPhrase(
  phrase: string,
  graph: CampusGraph,
):
  | { kind: 'exact'; id: string; name: string }
  | { kind: 'ambiguous'; question: string; options: Array<{ id: string; name: string }> }
  | { kind: 'none' } {
  const text = phrase.trim().toLowerCase();
  if (!text) return { kind: 'none' };

  for (const entry of LOCATION_SYNONYMS) {
    if (entry.patterns.some((p) => text.includes(p))) {
      const node = graph.nodes.find((n) => n.id === entry.nodeId);
      if (node) return { kind: 'exact', id: node.id, name: node.name };
    }
  }

  for (const node of graph.nodes) {
    if (!node.isSelectableDestination) continue;
    if (text.includes(node.name.toLowerCase()) || text.includes(node.shortName.toLowerCase())) {
      return { kind: 'exact', id: node.id, name: node.name };
    }
  }

  // Helpful natural disambiguation for vague phrases
  if (/\b(entrance|entry|door|gate)\b/.test(text)) {
    return {
      kind: 'ambiguous',
      question: 'Did you mean the Main Entrance or West Entrance?',
      options: [
        { id: 'main-entrance', name: 'Main Entrance' },
        { id: 'west-entrance', name: 'West Entrance' },
      ],
    };
  }
  if (/\b(lift|elevator)\b/.test(text)) {
    return {
      kind: 'ambiguous',
      question: 'Did you mean the East Accessible Lift or West Accessible Lift?',
      options: [
        { id: 'east-lift-g', name: 'East Accessible Lift' },
        { id: 'west-lift-g', name: 'West Accessible Lift' },
      ],
    };
  }
  if (/\blab\b/.test(text)) {
    return {
      kind: 'ambiguous',
      question: 'Did you mean the Innovation Lab or the Robotics and Systems Lab?',
      options: [
        { id: 'innovation-lab', name: 'Innovation Lab' },
        { id: 'robotics-lab', name: 'Robotics & Systems Lab' },
      ],
    };
  }

  return { kind: 'none' };
}

/**
 * Pure, unit-tested conversational voice command parser for WAYORA.
 * Handles one-shot "from X to Y", multi-turn start/destination/confirmation,
 * disambiguation, nearest accessible restroom, and full route controls.
 */
export function parseVoiceCommand(
  rawText: string,
  graph: CampusGraph,
  stage: VoiceDialogStage = 'idle',
): ParsedVoiceCommand {
  const cleaned = rawText
    .replace(WAKE_WORD_REGEX, '')
    .replace(/^[\s,.:;!?-]+/, '')
    .trim()
    .toLowerCase()
    .replace(/[.,!?]+$/g, '');
  if (!cleaned) return { action: { type: 'unknown' }, rawText };

  // Emergency / immediate stop always takes top priority
  if (
    cleaned === 'stop' ||
    cleaned === 'cancel' ||
    /\b(stop|end|exit|abort)\b.*\b(nav|navigation|tracking|route|demo)\b/.test(cleaned)
  ) {
    return { action: { type: 'stop-nav' }, rawText };
  }

  // Confirmation stage yes/no
  if (stage === 'awaiting-confirmation') {
    if (/^(yes|yeah|yep|sure|okay|ok|begin|start|go ahead|confirm|please start|let's go)$/.test(cleaned) || /\b(yes|begin navigation|start navigation)\b/.test(cleaned)) {
      return { action: { type: 'confirm-yes' }, rawText };
    }
    if (/^(no|nope|cancel|not now|never mind)$/.test(cleaned)) {
      return { action: { type: 'confirm-no' }, rawText };
    }
  }

  // Route & playback controls
  if (/(repeat|say again|last instruction|what did you say)/.test(cleaned)) {
    return { action: { type: 'repeat' }, rawText };
  }
  if (/\b(pause|hold on|wait)\b/.test(cleaned)) {
    return { action: { type: 'pause-nav' }, rawText };
  }
  if (/\b(resume|continue)\b/.test(cleaned) && !/\bto\b/.test(cleaned)) {
    return { action: { type: 'resume-nav' }, rawText };
  }
  if (/\b(restart|start over|replay)\b/.test(cleaned)) {
    return { action: { type: 'restart-nav' }, rawText };
  }
  if (/(change|new|different).*(destination|goal)/.test(cleaned)) {
    return { action: { type: 'change-destination' }, rawText };
  }
  if (/(change|set|new).*(start|origin|starting)/.test(cleaned)) {
    return { action: { type: 'change-origin' }, rawText };
  }
  if (/(another|alternative|other|different).*(route|path|way)/.test(cleaned)) {
    return { action: { type: 'alternative-route' }, rawText };
  }
  if (/(go back|return to start|back to the starting|back to start|reverse)/.test(cleaned)) {
    return { action: { type: 'go-back' }, rawText };
  }
  if (/\b(recalculate|reroute|refresh route|update route)\b/.test(cleaned)) {
    return { action: { type: 'recalculate' }, rawText };
  }
  if (/\bswap\b/.test(cleaned)) {
    return { action: { type: 'swap' }, rawText };
  }

  // Queries
  if (/(where am i|current location|my location|what floor)/.test(cleaned)) {
    return { action: { type: 'where-am-i' }, rawText };
  }
  if (/(how far|remaining distance|distance left|meters left)/.test(cleaned)) {
    return { action: { type: 'distance' }, rawText };
  }
  if (/(how long|eta|time remaining|how much time|arrival time|minutes)/.test(cleaned)) {
    return { action: { type: 'eta' }, rawText };
  }

  // Floor switching
  if (/(switch|show|view|go).*(ground floor|floor 0|level 0|level g)/.test(cleaned) || cleaned === 'ground floor') {
    return { action: { type: 'switch-floor', floor: 0 }, rawText };
  }
  if (/(switch|show|view|go).*(first floor|floor 1|level 1|1st floor)/.test(cleaned) || cleaned === 'first floor') {
    return { action: { type: 'switch-floor', floor: 1 }, rawText };
  }
  if (/(switch|show|view|go).*(second floor|floor 2|level 2|2nd floor)/.test(cleaned) || cleaned === 'second floor') {
    return { action: { type: 'switch-floor', floor: 2 }, rawText };
  }

  // Nearest accessible restroom lookup
  if (/(nearest|closest|find).*(restroom|washroom|toilet|bathroom|wc)/.test(cleaned)) {
    return { action: { type: 'nearest-restroom' }, rawText };
  }
  if (/(nearest|closest).*(lift|elevator)/.test(cleaned)) {
    return { action: { type: 'nearest-lift' }, rawText };
  }

  // One-shot "from <origin> to <destination>" parsing!
  const fromToMatch = cleaned.match(/\bfrom\s+(.+?)\s+\bto\s+(.+)$/);
  if (fromToMatch) {
    const originMatch = matchLocationPhrase(fromToMatch[1], graph);
    const destMatch = matchLocationPhrase(fromToMatch[2], graph);
    if (originMatch.kind === 'ambiguous') {
      return {
        action: { type: 'ambiguous', question: originMatch.question, options: originMatch.options },
        rawText,
      };
    }
    if (destMatch.kind === 'ambiguous') {
      return {
        action: { type: 'ambiguous', question: destMatch.question, options: destMatch.options },
        rawText,
      };
    }
    if (originMatch.kind === 'exact' && destMatch.kind === 'exact') {
      return {
        action: {
          type: 'from-to',
          originId: originMatch.id,
          originName: originMatch.name,
          destinationId: destMatch.id,
          destinationName: destMatch.name,
        },
        rawText,
      };
    }
  }

  // Single location phrase (used for awaiting-origin, awaiting-destination, or "take me to X")
  const loc = matchLocationPhrase(cleaned, graph);
  if (loc.kind === 'ambiguous') {
    return {
      action: { type: 'ambiguous', question: loc.question, options: loc.options },
      rawText,
    };
  }
  if (loc.kind === 'exact') {
    const startLive = /(take me|navigate|start|guide me|walk me|go to|i want to go|route to|wheelchair)/.test(
      cleaned,
    );
    return {
      action: {
        type: 'set-location',
        nodeId: loc.id,
        nodeName: loc.name,
        startLive,
      },
      rawText,
    };
  }

  if (/\b(start|begin)\b.*\b(nav|navigation|demo|tracking)\b/.test(cleaned)) {
    return { action: { type: 'start-nav' }, rawText };
  }
  if (/(find|calculate|plan|show|get).*(accessible route|step-free route|route)/.test(cleaned)) {
    return { action: { type: 'recalculate' }, rawText };
  }

  return { action: { type: 'unknown' }, rawText };
}

/**
 * Finds the nearest verified accessible restroom from `originId` using real Dijkstra routing.
 */
export function findNearestAccessibleRestroom(
  graph: CampusGraph,
  originId: string,
): { nodeId: string; name: string; distance: number; floorLabel: string } | null {
  const restrooms = graph.nodes.filter((n) => n.category === 'restroom');
  let best: { nodeId: string; name: string; distance: number; floorLabel: string } | null = null;

  for (const r of restrooms) {
    const res = findAccessibleRoute(graph, originId, r.id);
    if (
      res.status === 'verified' ||
      res.status === 'verified-with-closures' ||
      res.status === 'same-origin-destination'
    ) {
      if (!best || res.totalDistance < best.distance) {
        best = {
          nodeId: r.id,
          name: r.name,
          distance: res.totalDistance,
          floorLabel: FLOOR_META[r.floor].label,
        };
      }
    }
  }
  return best;
}

/**
 * Finds the nearest open, verified lift landing from `originId`.
 * Lift choice uses the same step-free Dijkstra search as pedestrian routes.
 */
export function findNearestAccessibleLift(
  graph: CampusGraph,
  originId: string,
): { nodeId: string; name: string; distance: number; floorLabel: string } | null {
  const lifts = graph.nodes.filter((n) => n.category === 'lift');
  let best: { nodeId: string; name: string; distance: number; floorLabel: string } | null = null;

  for (const lift of lifts) {
    const res = findAccessibleRoute(graph, originId, lift.id);
    if (res.status !== 'verified' && res.status !== 'verified-with-closures' && res.status !== 'same-origin-destination') {
      continue;
    }
    if (!best || res.totalDistance < best.distance) {
      best = {
        nodeId: lift.id,
        name: lift.name,
        distance: res.totalDistance,
        floorLabel: FLOOR_META[lift.floor].label,
      };
    }
  }
  return best;
}

let speakTimeoutId: number | null = null;
let cachedEnglishVoice: SpeechSynthesisVoice | null = null;

function pickEnglishVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return cachedEnglishVoice;
  const preferred =
    voices.find((v) => /google us english/i.test(v.name)) ??
    voices.find((v) => /microsoft (aria|jenny|zira|david|mark)/i.test(v.name)) ??
    voices.find((v) => /^en[-_]US/i.test(v.lang)) ??
    voices.find((v) => /^en/i.test(v.lang)) ??
    voices[0];
  cachedEnglishVoice = preferred ?? null;
  return cachedEnglishVoice;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  try {
    window.speechSynthesis.addEventListener?.('voiceschanged', () => {
      cachedEnglishVoice = null;
      pickEnglishVoice();
    });
  } catch {
    // ignore
  }
}

/**
 * Chrome-safe, interruptible text-to-speech helper.
 * Defers speak() slightly after cancel() to avoid Chrome's dropped-utterance bug,
 * selects a clear English voice, prevents overlapping responses, and handles errors safely.
 */
export function speakText(text: string, muted: boolean, onEnd?: () => void): boolean {
  if (speakTimeoutId !== null && typeof window !== 'undefined') {
    window.clearTimeout(speakTimeoutId);
    speakTimeoutId = null;
  }

  if (muted || !text.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    if (synth.paused) {
      synth.resume();
    }

    speakTimeoutId = window.setTimeout(() => {
      speakTimeoutId = null;
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        const voice = pickEnglishVoice();
        if (voice) utterance.voice = voice;
        utterance.rate = 0.98;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        utterance.lang = voice?.lang || 'en-US';

        let finished = false;
        const done = () => {
          if (finished) return;
          finished = true;
          onEnd?.();
        };

        utterance.onend = done;
        utterance.onerror = done;

        // Safety timer in case a browser never fires onend
        window.setTimeout(done, Math.max(4000, text.length * 110));
        synth.speak(utterance);
      } catch {
        onEnd?.();
      }
    }, 65);
    return true;
  } catch {
    onEnd?.();
    return false;
  }
}

export function stopSpeaking(): void {
  if (speakTimeoutId !== null && typeof window !== 'undefined') {
    window.clearTimeout(speakTimeoutId);
    speakTimeoutId = null;
  }
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
}
