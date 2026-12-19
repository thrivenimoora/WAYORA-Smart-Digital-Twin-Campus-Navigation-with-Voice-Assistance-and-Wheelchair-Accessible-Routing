import { useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { WakeEngineStatus } from '../hooks/useWakeWordEngine';
import type { VoiceDialogStage } from '../services/voiceAssistant';

export interface SharedWakeProps {
  enabled: boolean;
  status: WakeEngineStatus;
  micActive: boolean;
  isSpeaking: boolean;
  interimTranscript: string;
  errorMessage: string | null;
  supported: boolean;
  voiceName: string;
  onEnableHandsFree: () => Promise<boolean>;
  onDisableHandsFree: () => void;
}

interface WayoraGuideProps {
  stage: VoiceDialogStage;
  onCommand: (text: string) => void;
  lastTranscript: string;
  lastResponse: string;
  muted: boolean;
  onToggleMute: () => void;
  onStopSpeaking: () => void;
  wake: SharedWakeProps;
}

const SAMPLE_COMMANDS = [
  'WAYORA',
  'Main Entrance',
  'Innovation Lab',
  'WAYORA, where am I?',
  'WAYORA, pause',
  'WAYORA, repeat',
  'WAYORA, stop navigation',
];

const STATUS_BADGE: Record<WakeEngineStatus, { label: string; color: string }> = {
  off: { label: 'Hands-Free Off', color: 'text-[#8FA3C9]' },
  'listening-wake': { label: 'Listening for “WAYORA”', color: 'text-emerald-300' },
  'listening-command': { label: 'Listening for location…', color: 'text-cyan-300' },
  speaking: { label: 'Speaking (Mic Paused)', color: 'text-violet-300' },
  processing: { label: 'Arming mic…', color: 'text-amber-300' },
  error: { label: 'Mic Unavailable', color: 'text-red-400' },
};

export function WayoraGuide({
  stage,
  onCommand,
  lastTranscript,
  lastResponse,
  muted,
  onToggleMute,
  onStopSpeaking,
  wake,
}: WayoraGuideProps) {
  const [open, setOpen] = useState(false);
  const [typedInput, setTypedInput] = useState('');

  const handleToggleListening = () => {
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

  const badge = STATUS_BADGE[wake.status];

  return (
    <div className="fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2.5 sm:right-5 sm:bottom-5">
      {open && (
        <section
          aria-label="WAYORA Hands-Free Wake-Word Assistant"
          className="animate-toast-in w-[calc(100vw-2rem)] max-w-sm overflow-hidden rounded-2xl border border-cyan-400/35 bg-[#0A1226]/96 shadow-[0_18px_52px_rgba(0,0,0,0.75)] backdrop-blur-xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-[#22345E] bg-gradient-to-r from-[#0F244B] to-[#1A143E] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/40">
                {wake.status === 'processing' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
              </span>
              <div>
                <h2 className="font-display text-xs font-extrabold text-white">WAYORA Guide</h2>
                <p
                  className={`font-mono text-[9.5px] font-bold uppercase ${badge.color}`}
                  role="status"
                  aria-live="polite"
                >
                  {badge.label}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  if (wake.isSpeaking) onStopSpeaking();
                  onToggleMute();
                }}
                aria-label={muted ? 'Unmute voice output' : 'Mute voice output'}
                title={muted ? 'Unmute voice' : 'Mute voice'}
                className="rounded-lg p-1.5 text-[#A4B8DC] hover:bg-white/10 hover:text-white"
              >
                {muted ? (
                  <VolumeX className="h-4 w-4 text-red-400" />
                ) : (
                  <Volume2 className="h-4 w-4 text-cyan-300" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Collapse WAYORA Guide panel"
                className="rounded-lg p-1.5 text-[#A4B8DC] hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="space-y-3 p-4">
            {/* Locked single female voice indicator */}
            <div className="flex items-center justify-between rounded-lg border border-violet-400/25 bg-violet-950/30 px-2.5 py-1.5 text-[10px]">
              <span className="font-mono font-bold text-violet-200 uppercase">Voice · 0.80× rate</span>
              <span className="max-w-[190px] truncate text-violet-100">{wake.voiceName}</span>
            </div>

            {/* Live transcript + assistant readout */}
            <div className="space-y-2 rounded-xl border border-[#22345E] bg-[#060B18] p-3 text-xs">
              <div>
                <span className="font-mono text-[9px] font-bold tracking-wider text-[#8FA3C9] uppercase">
                  {wake.micActive ? 'Hearing live' : `Stage: ${stage}`}
                </span>
                <p className="mt-0.5 font-medium text-cyan-200">
                  {wake.interimTranscript ||
                    lastTranscript ||
                    'Enable Hands-Free once, then simply say “WAYORA”.'}
                </p>
              </div>
              <div className="border-t border-[#1C2E52] pt-2">
                <span className="font-mono text-[9px] font-bold tracking-wider text-violet-300 uppercase">
                  WAYORA Guide
                </span>
                <p className="mt-0.5 leading-relaxed text-[#E6EEFA]">
                  {lastResponse || 'Say “WAYORA” to start hands-free accessible navigation.'}
                </p>
              </div>
            </div>

            {/* Real error state with retry */}
            {wake.errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-400/40 bg-red-950/50 px-2.5 py-2 text-[11px] text-red-100"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                <div className="flex-1">
                  <p>{wake.errorMessage}</p>
                  <button
                    type="button"
                    onClick={() => void wake.onEnableHandsFree()}
                    className="mt-1 inline-flex items-center gap-1 font-bold text-cyan-300 underline"
                  >
                    <RotateCcw className="h-3 w-3" /> Retry Hands-Free Mic
                  </button>
                </div>
              </div>
            )}

            {/* Enable / Disable continuous wake-word toggle */}
            <button
              type="button"
              onClick={handleToggleListening}
              disabled={!wake.supported && !wake.enabled}
              className={`flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
                wake.enabled
                  ? 'border-red-300 bg-red-600/90 hover:bg-red-600'
                  : 'border-emerald-300/60 bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-400 hover:to-cyan-500'
              }`}
            >
              {wake.enabled ? (
                <>
                  <MicOff className="h-4 w-4" /> Disable Listening
                </>
              ) : (
                <>
                  <Mic className="h-4 w-4" /> Enable Hands-Free “WAYORA”
                </>
              )}
            </button>

            {/* Quick wake-word & command fallback chips */}
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_COMMANDS.map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  onClick={() => onCommand(cmd)}
                  className="rounded-full border border-[#22345E] bg-[#0D1730] px-2.5 py-1 text-[10.5px] font-medium text-[#C7D4EC] transition hover:border-cyan-400/50 hover:text-cyan-200"
                >
                  {cmd}
                </button>
              ))}
            </div>

            {/* Text Input Fallback */}
            <form onSubmit={handleSubmit} className="flex gap-2">
              <input
                type="text"
                value={typedInput}
                onChange={(e) => setTypedInput(e.target.value)}
                placeholder='Type “WAYORA” or a destination…'
                aria-label="Type a wake word or command for WAYORA Guide"
                className="flex-1 rounded-xl border border-[#2A3F73] bg-[#060B18] px-3 py-2 text-xs text-white placeholder:text-[#6B7FA6] focus:border-cyan-400"
              />
              <button
                type="submit"
                aria-label="Send command"
                className="flex items-center justify-center rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-3 text-white transition hover:from-cyan-400 hover:to-blue-500"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Floating Toggle Button */}
      <button
        type="button"
        data-tour="voice-assistant"
        onClick={() => setOpen((o) => !o)}
        aria-label={
          open
            ? 'Collapse WAYORA Guide'
            : wake.status === 'listening-wake' || wake.status === 'listening-command'
              ? 'Open WAYORA Guide (hands-free listening active)'
              : 'Open WAYORA Guide hands-free voice assistant'
        }
        className={`group relative flex items-center gap-2 rounded-full border px-4 py-3 text-xs font-bold text-white shadow-[0_10px_32px_rgba(34,211,238,0.32)] transition hover:scale-105 ${
          wake.status === 'listening-wake' || wake.status === 'listening-command'
            ? 'border-emerald-300 bg-emerald-600 shadow-[0_0_28px_rgba(16,185,129,0.55)]'
            : wake.status === 'speaking'
              ? 'border-violet-300 bg-gradient-to-r from-violet-600 to-cyan-500'
              : wake.status === 'error'
                ? 'border-red-400 bg-red-900'
                : 'border-cyan-300/60 bg-gradient-to-r from-cyan-500 to-blue-600'
        }`}
      >
        {(wake.status === 'listening-wake' || wake.status === 'listening-command') && (
          <span
            className="absolute inset-0 animate-ping rounded-full bg-emerald-400/35"
            aria-hidden="true"
          />
        )}
        <span className="relative flex items-center gap-2">
          {wake.enabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}
          <span>
            {wake.status === 'listening-wake'
              ? 'Say “WAYORA”'
              : wake.status === 'listening-command'
                ? 'Listening…'
                : wake.status === 'speaking'
                  ? 'Speaking…'
                  : wake.status === 'error'
                    ? 'Mic Error'
                    : 'WAYORA Guide'}
          </span>
        </span>
      </button>
    </div>
  );
}
