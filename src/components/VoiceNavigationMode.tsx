import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Info,
  Loader2,
  Map,
  Mic,
  MicOff,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Route,
  Send,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { FLOOR_META } from '../data/campusGraph';
import type { WakeEngineStatus } from '../hooks/useWakeWordEngine';
import type { VoiceDialogStage } from '../services/voiceAssistant';
import type { RouteResult } from '../types/campus';
import type { SharedWakeProps } from './WayoraGuide';

interface VoiceNavigationModeProps {
  stage: VoiceDialogStage;
  originName: string;
  destinationName: string;
  currentFloor: 0 | 1 | 2;
  routeResult: RouteResult;
  currentInstruction: string;
  remainingDist: number;
  remainingMin: number;
  navProgress: number;
  isTracking: boolean;
  isPaused: boolean;
  muted: boolean;
  lastTranscript: string;
  lastResponse: string;
  ambiguityOptions: Array<{ id: string; name: string }>;
  onCommand: (text: string) => void;
  onToggleMute: () => void;
  onStopSpeaking: () => void;
  onStartWorkflow: () => void;
  onPickOption: (name: string) => void;
  onOpenMap: () => void;
  wake: SharedWakeProps;
}

const STATUS_DISPLAY: Record<WakeEngineStatus, { label: string; classes: string }> = {
  off: {
    label: 'HANDS-FREE OFF',
    classes: 'border-[#2A3F73] bg-[#0D1730] text-[#9BB0D4]',
  },
  'listening-wake': {
    label: 'LISTENING FOR “WAYORA”',
    classes: 'border-emerald-400 bg-emerald-600/30 text-emerald-100',
  },
  'listening-command': {
    label: 'LISTENING FOR REPLY',
    classes: 'border-cyan-400 bg-cyan-500/25 text-cyan-100',
  },
  processing: {
    label: 'ARMING MIC',
    classes: 'border-amber-400 bg-amber-500/25 text-amber-100',
  },
  speaking: {
    label: 'SPEAKING · MIC PAUSED',
    classes: 'border-violet-400 bg-violet-500/25 text-violet-100',
  },
  error: {
    label: 'MIC ERROR',
    classes: 'border-red-400 bg-red-950 text-red-200',
  },
};

export function VoiceNavigationMode({
  stage,
  originName,
  destinationName,
  currentFloor,
  routeResult,
  currentInstruction,
  remainingDist,
  remainingMin,
  navProgress,
  isTracking,
  isPaused,
  muted,
  lastTranscript,
  lastResponse,
  ambiguityOptions,
  onCommand,
  onToggleMute,
  onStopSpeaking,
  onStartWorkflow,
  onPickOption,
  onOpenMap,
  wake,
}: VoiceNavigationModeProps) {
  const [typedInput, setTypedInput] = useState('');

  const handleToggleHandsFree = () => {
    if (wake.enabled) {
      wake.onDisableHandsFree();
    } else {
      void wake.onEnableHandsFree();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = typedInput.trim();
    if (!text) return;
    setTypedInput('');
    onCommand(text);
  };

  const workflowSteps: Array<{ id: string; label: string; active: boolean }> = [
    { id: 'wake', label: '1. Wake “WAYORA”', active: stage === 'idle' || stage === 'wake-detected' },
    { id: 'start', label: '2. Start', active: stage === 'awaiting-origin' },
    { id: 'dest', label: '3. Destination', active: stage === 'awaiting-destination' },
    { id: 'calc', label: '4. Route & Map', active: stage === 'calculating' || stage === 'awaiting-confirmation' },
    { id: 'nav', label: '5. Live Nav', active: stage === 'navigating' || isTracking },
    { id: 'done', label: '6. Arrival', active: stage === 'arrived' },
  ];

  const routeStatusLabel =
    routeResult.status === 'no-route'
      ? 'NO VERIFIED ACCESSIBLE ROUTE'
      : routeResult.status === 'verified-with-closures'
        ? 'REROUTED · VERIFIED STEP-FREE'
        : routeResult.status === 'same-origin-destination'
          ? 'AT DESTINATION'
          : 'VERIFIED STEP-FREE ROUTE';

  const micBadge = STATUS_DISPLAY[wake.status];

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Voice Mode Header */}
      <section className="rounded-3xl border-2 border-cyan-400/50 bg-[#070E20] p-6 shadow-[0_18px_52px_rgba(0,0,0,0.65)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-cyan-400/50 bg-cyan-500/15 px-3 py-1 font-mono text-xs font-bold tracking-wider text-cyan-200 uppercase">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Hands-Free Wake Word · Demo Tracking
              </span>
              <span
                role="status"
                aria-live="polite"
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-extrabold uppercase ${micBadge.classes}`}
              >
                {wake.status === 'processing' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {(wake.status === 'listening-wake' || wake.status === 'listening-command') && (
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                )}
                <span>{micBadge.label}</span>
              </span>
            </div>
            <h1 className="font-display mt-3 text-3xl font-extrabold tracking-tight text-white">
              Say “WAYORA” to Navigate
            </h1>
            <p className="mt-1 text-base text-[#C7D4EC]">
              Enable hands-free listening once, then speak naturally — WAYORA selects your start and destination, opens the map automatically, and guides you with one calm female voice at 0.80× speed.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              if (wake.isSpeaking) onStopSpeaking();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute spoken instructions' : 'Mute spoken instructions'}
            className={`inline-flex items-center gap-2 rounded-2xl border-2 px-4 py-3 text-sm font-bold transition ${
              muted
                ? 'border-red-400 bg-red-950/60 text-red-100'
                : 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
            }`}
          >
            {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            <span>{muted ? 'Audio Muted' : 'Audio On'}</span>
          </button>
        </div>

        {/* Locked Single Female Voice Banner */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-400/35 bg-violet-950/35 px-4 py-2 text-xs text-violet-100">
          <span>
            <strong>Locked single female voice:</strong> {wake.voiceName}
          </span>
          <span className="font-mono text-[11px] text-violet-200">
            Rate: 0.80× · Pause: 520 ms · Mic auto-pauses while speaking
          </span>
        </div>

        {/* 6-Step State Machine Stepper */}
        <ol className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" aria-label="Wake-word voice workflow">
          {workflowSteps.map((ws) => (
            <li
              key={ws.id}
              className={`rounded-xl border px-2.5 py-2 text-center text-xs font-bold ${
                ws.active
                  ? 'border-cyan-300 bg-cyan-500 text-[#060B18]'
                  : 'border-[#22345E] bg-[#0D1730] text-[#9BB0D4]'
              }`}
            >
              {ws.label}
            </li>
          ))}
        </ol>
      </section>

      {/* Large High-Contrast Assistant Response & Live Transcript */}
      <section
        aria-live="assertive"
        aria-atomic="true"
        className={`rounded-3xl border-2 p-6 shadow-xl ${
          routeResult.status === 'no-route'
            ? 'border-red-400 bg-red-950/65 text-white'
            : 'border-cyan-400/60 bg-gradient-to-br from-[#0D2147] to-[#0A142C] text-white'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 font-mono text-xs font-extrabold uppercase">
            <CheckCircle2 className="h-4 w-4 text-cyan-300" />
            {routeStatusLabel}
          </span>
          <span className="font-mono text-sm font-bold text-cyan-200">
            Floor: {FLOOR_META[currentFloor].label}
          </span>
        </div>

        <p className="font-display mt-4 text-2xl font-extrabold leading-snug text-white sm:text-3xl">
          {lastResponse || currentInstruction || 'Enable hands-free listening and say “WAYORA”.'}
        </p>

        {(wake.interimTranscript || lastTranscript) && (
          <p className="mt-3 rounded-xl border border-cyan-400/30 bg-black/30 px-3.5 py-2 text-sm text-cyan-200">
            <strong>{wake.micActive ? 'Hearing live:' : 'Last heard:'}</strong>{' '}
            &ldquo;{wake.interimTranscript || lastTranscript}&rdquo;
          </p>
        )}

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/15 bg-black/30 p-3.5">
            <span className="block font-mono text-[10px] font-bold text-cyan-300 uppercase">Start</span>
            <span className="mt-1 block text-base font-bold text-white">{originName}</span>
          </div>
          <div className="rounded-2xl border border-white/15 bg-black/30 p-3.5">
            <span className="block font-mono text-[10px] font-bold text-violet-300 uppercase">Destination</span>
            <span className="mt-1 block text-base font-bold text-white">{destinationName}</span>
          </div>
          <div className="rounded-2xl border border-white/15 bg-black/30 p-3.5">
            <span className="block font-mono text-[10px] font-bold text-cyan-300 uppercase">Remaining</span>
            <span className="font-mono mt-1 block text-xl font-extrabold text-white tabular-nums">
              {routeResult.status === 'no-route' ? '—' : `${remainingDist} m`}
            </span>
          </div>
          <div className="rounded-2xl border border-white/15 bg-black/30 p-3.5">
            <span className="block font-mono text-[10px] font-bold text-cyan-300 uppercase">Est. Time</span>
            <span className="font-mono mt-1 block text-xl font-extrabold text-white tabular-nums">
              {routeResult.status === 'no-route' ? '—' : `~${remainingMin} min`}
            </span>
          </div>
        </div>

        {isTracking && routeResult.status !== 'no-route' && (
          <div
            className="mt-4 h-3 w-full overflow-hidden rounded-full bg-white/15"
            aria-label={`Route progress ${Math.round(navProgress * 100)} percent`}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-400 transition-[width] duration-150"
              style={{ width: `${Math.round(navProgress * 100)}%` }}
            />
          </div>
        )}
      </section>

      {/* Disambiguation choices */}
      {ambiguityOptions.length > 0 && (
        <section className="rounded-2xl border-2 border-amber-400/60 bg-amber-950/40 p-4">
          <p className="text-sm font-bold text-amber-200">Please speak or tap one option:</p>
          <div className="mt-2.5 flex flex-wrap gap-2.5">
            {ambiguityOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPickOption(opt.name)}
                className="rounded-xl bg-amber-400 px-5 py-3 text-base font-extrabold text-[#060B18] hover:bg-amber-300"
              >
                {opt.name}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Primary Hands-Free Controls, Chrome Limitation Notice & Fallback */}
      <section className="space-y-4 rounded-3xl border border-[#22345E] bg-[#0A1226]/92 p-6">
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:flex-wrap sm:justify-center">
          <button
            type="button"
            onClick={handleToggleHandsFree}
            disabled={!wake.supported && !wake.enabled}
            className={`relative flex w-full items-center justify-center gap-3 rounded-2xl border-2 px-7 py-4 text-base font-extrabold text-white shadow-lg transition disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto ${
              wake.enabled
                ? 'border-red-300 bg-red-600 hover:bg-red-500'
                : 'border-emerald-300 bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-400 hover:to-cyan-500'
            }`}
          >
            {wake.enabled ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
            <span>
              {wake.enabled ? 'Disable Hands-Free Listening' : 'Enable Hands-Free “WAYORA”'}
            </span>
          </button>

          <button
            type="button"
            onClick={onStartWorkflow}
            className="w-full rounded-2xl border-2 border-cyan-400/50 bg-cyan-500/15 px-5 py-4 text-sm font-bold text-cyan-100 hover:bg-cyan-500/25 sm:w-auto"
          >
            Test Wake Greeting
          </button>

          <button
            type="button"
            onClick={onOpenMap}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#2A3F73] bg-[#0D1730] px-5 py-4 text-sm font-bold text-white hover:border-cyan-400 sm:w-auto"
          >
            <Map className="h-4 w-4 text-cyan-300" />
            View Campus Map
          </button>
        </div>

        {/* Real diagnostic error alert with retry */}
        {wake.errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border-2 border-red-400/55 bg-red-950/50 px-4 py-3 text-sm text-red-100"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
            <div className="flex-1">
              <p className="font-semibold">{wake.errorMessage}</p>
              <button
                type="button"
                onClick={() => void wake.onEnableHandsFree()}
                className="mt-1.5 inline-flex items-center gap-1.5 font-bold text-cyan-300 underline"
              >
                <RotateCcw className="h-4 w-4" /> Retry Hands-Free Mic
              </button>
            </div>
          </div>
        )}

        {/* Honest Chrome Web Speech API note */}
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#22345E] bg-[#060B18]/80 px-4 py-3 text-xs text-[#A4B8DC]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
          <p>
            <strong className="text-white">Browser note:</strong> Chrome requires one initial click to grant microphone permission and an active internet connection for Web Speech Recognition. Once enabled, WAYORA listens continuously for &ldquo;WAYORA&rdquo;, auto-restarts silently if Chrome pauses recognition, and pauses the microphone whenever it speaks to avoid echo loops.
          </p>
        </div>

        {!wake.supported && !wake.errorMessage && (
          <p className="text-center text-sm text-amber-200">
            SpeechRecognition is not available in this browser — use Google Chrome or Edge for microphone input, or type/tap commands below.
          </p>
        )}

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={typedInput}
            onChange={(e) => setTypedInput(e.target.value)}
            placeholder='Try typing: "WAYORA", "Main Entrance", "Innovation Lab", "WAYORA, pause"…'
            aria-label="Type a wake-word or voice navigation command"
            className="flex-1 rounded-2xl border-2 border-[#2A3F73] bg-[#060B18] px-4 py-3.5 text-base text-white placeholder:text-[#6B7FA6] focus:border-cyan-400"
          />
          <button
            type="submit"
            aria-label="Submit command"
            className="flex items-center justify-center rounded-2xl bg-cyan-500 px-5 font-bold text-[#060B18] hover:bg-cyan-400"
          >
            <Send className="h-5 w-5" />
          </button>
        </form>

        <div className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => onCommand('WAYORA, repeat')}
            className="flex items-center justify-center gap-2 rounded-xl border border-[#2A3F73] bg-[#0D1730] px-3 py-3 text-sm font-bold text-white hover:border-cyan-400"
          >
            <Repeat className="h-4 w-4 text-cyan-300" />
            Repeat
          </button>
          <button
            type="button"
            onClick={() => onCommand(isPaused ? 'WAYORA, resume' : 'WAYORA, pause')}
            className="flex items-center justify-center gap-2 rounded-xl border border-[#2A3F73] bg-[#0D1730] px-3 py-3 text-sm font-bold text-white hover:border-cyan-400"
          >
            {isPaused ? (
              <Play className="h-4 w-4 text-cyan-300" />
            ) : (
              <Pause className="h-4 w-4 text-cyan-300" />
            )}
            {isPaused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            onClick={() => onCommand('WAYORA, find another accessible route')}
            className="flex items-center justify-center gap-2 rounded-xl border border-[#2A3F73] bg-[#0D1730] px-3 py-3 text-sm font-bold text-white hover:border-cyan-400"
          >
            <Route className="h-4 w-4 text-violet-300" />
            Another Route
          </button>
          <button
            type="button"
            onClick={() => onCommand('WAYORA, stop navigation')}
            className="flex items-center justify-center gap-2 rounded-xl border-2 border-red-400 bg-red-600 px-3 py-3 text-sm font-extrabold text-white hover:bg-red-500"
          >
            <Square className="h-4 w-4" />
            Stop Nav
          </button>
        </div>

        {/* One-tap test phrases matching the hands-free wake-word flow */}
        <div className="flex flex-wrap gap-2 border-t border-[#22345E] pt-3">
          {[
            'WAYORA',
            'Main Entrance',
            'Innovation Lab',
            'WAYORA, where am I?',
            'WAYORA, how far is the destination?',
            'WAYORA, change destination',
            'Accessible Restroom',
            'Main Library',
          ].map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => onCommand(sample)}
              className="rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
            >
              &ldquo;{sample}&rdquo;
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
