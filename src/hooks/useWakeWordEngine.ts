import { useCallback, useEffect, useRef, useState } from 'react';
import { getSpeechRecognitionCtor } from './useVoiceController';
import { speechManager } from '../services/speechManager';
import { detectWakeWord } from '../services/voiceAssistant';
import type { VoiceDialogStage } from '../services/voiceAssistant';

export type WakeEngineStatus =
  | 'off'
  | 'listening-wake'
  | 'listening-command'
  | 'speaking'
  | 'processing'
  | 'error';

interface ContinuousRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onresult: ((e: {
    resultIndex?: number;
    results: ArrayLike<{
      isFinal?: boolean;
      length: number;
      [idx: number]: { transcript: string };
    }>;
  }) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

interface UseWakeWordEngineOptions {
  stage: VoiceDialogStage;
  onWakeDetected: () => void;
  onCommandTranscript: (transcript: string, viaWakeWord: boolean) => void;
}

const FATAL_ERRORS = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'network']);

function describeError(code: string | undefined): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission denied. Allow mic access in Chrome’s address bar to enable hands-free “WAYORA”.';
    case 'audio-capture':
      return 'No microphone detected. Connect a microphone or type commands below.';
    case 'network':
      return 'Chrome Speech Recognition needs an active internet connection for hands-free listening. Type or tap commands below.';
    default:
      return `Hands-free listening paused (${code ?? 'error'}). Click Enable to retry.`;
  }
}

export function useWakeWordEngine({
  stage,
  onWakeDetected,
  onCommandTranscript,
}: UseWakeWordEngineOptions) {
  const [supported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [enabled, setEnabled] = useState(false);
  const [micActive, setMicActive] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(() => speechManager.isSpeaking());
  const [interimTranscript, setInterimTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const enabledRef = useRef(false);
  const stageRef = useRef<VoiceDialogStage>(stage);
  const recRef = useRef<ContinuousRecognition | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const speakingRef = useRef(speechManager.isSpeaking());
  const lastTranscriptRef = useRef<{ text: string; time: number }>({ text: '', time: 0 });
  const fatalRef = useRef(false);
  const mountedRef = useRef(true);

  const onWakeRef = useRef(onWakeDetected);
  const onCmdRef = useRef(onCommandTranscript);
  stageRef.current = stage;
  onWakeRef.current = onWakeDetected;
  onCmdRef.current = onCommandTranscript;

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const stopSession = useCallback(() => {
    clearRestartTimer();
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      try {
        rec.onstart = null;
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.abort();
      } catch {
        // ignore
      }
    }
    if (mountedRef.current) {
      setMicActive(false);
      setInterimTranscript('');
    }
  }, [clearRestartTimer]);

  const startSession = useCallback(() => {
    if (!enabledRef.current || speakingRef.current || fatalRef.current || !mountedRef.current) {
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorMessage('Speech recognition is not supported in this browser. Open WAYORA in Google Chrome.');
      return;
    }
    if (recRef.current) return;

    try {
      const rec = new Ctor() as unknown as ContinuousRecognition;
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        if (!mountedRef.current) return;
        setMicActive(true);
        setErrorMessage(null);
      };

      rec.onresult = (event) => {
        // Double guard: NEVER process speech while WAYORA itself is speaking
        if (speakingRef.current || !mountedRef.current) return;

        let interim = '';
        let finalChunk = '';
        const startIdx = event.resultIndex ?? 0;

        for (let i = startIdx; i < event.results.length; i += 1) {
          const res = event.results[i];
          const text = res?.[0]?.transcript ?? '';
          if (res?.isFinal) {
            finalChunk += ` ${text}`;
          } else {
            interim += ` ${text}`;
          }
        }

        const cleanInterim = interim.trim();
        const cleanFinal = finalChunk.trim();
        setInterimTranscript(cleanInterim);

        // React quickly to final phrases (deduplicating Chrome repeats within 1.2s)
        if (!cleanFinal) return;
        const now = Date.now();
        if (
          cleanFinal.toLowerCase() === lastTranscriptRef.current.text &&
          now - lastTranscriptRef.current.time < 1200
        ) {
          return;
        }
        lastTranscriptRef.current = { text: cleanFinal.toLowerCase(), time: now };
        setInterimTranscript('');

        const curStage = stageRef.current;
        const wake = detectWakeWord(cleanFinal);
        const expectingDirectReply =
          curStage === 'awaiting-origin' ||
          curStage === 'awaiting-destination' ||
          curStage === 'awaiting-confirmation';

        if (wake.matched) {
          if (wake.commandAfterWake) {
            onCmdRef.current(wake.commandAfterWake, true);
          } else {
            onWakeRef.current();
          }
        } else if (expectingDirectReply) {
          onCmdRef.current(cleanFinal, false);
        }
      };

      rec.onerror = (event) => {
        const code = event?.error;
        if (code === 'no-speech' || code === 'aborted') {
          // Normal silence / pause during TTS — let onend auto-resume
          return;
        }
        if (code && FATAL_ERRORS.has(code)) {
          fatalRef.current = true;
          enabledRef.current = false;
          if (mountedRef.current) {
            setEnabled(false);
            setErrorMessage(describeError(code));
          }
          stopSession();
        }
      };

      rec.onend = () => {
        if (recRef.current === rec) {
          recRef.current = null;
        }
        if (!mountedRef.current) return;
        setMicActive(false);
        setInterimTranscript('');

        // Auto-resume continuous listening after brief settle when still enabled & not speaking
        if (enabledRef.current && !speakingRef.current && !fatalRef.current) {
          clearRestartTimer();
          restartTimerRef.current = window.setTimeout(() => {
            restartTimerRef.current = null;
            startSession();
          }, 360);
        }
      };

      recRef.current = rec;
      rec.start();
    } catch (err) {
      recRef.current = null;
      fatalRef.current = true;
      enabledRef.current = false;
      if (mountedRef.current) {
        setEnabled(false);
        setMicActive(false);
        const msg = (err as { message?: string })?.message;
        setErrorMessage(msg ? `Unable to start microphone (${msg}).` : 'Unable to start microphone.');
      }
    }
  }, [clearRestartTimer, stopSession]);

  // Subscribe to centralized SpeechManager: ALWAYS pause mic while speaking, resume after!
  useEffect(() => {
    mountedRef.current = true;
    const unsub = speechManager.subscribe((nowSpeaking) => {
      speakingRef.current = nowSpeaking;
      if (!mountedRef.current) return;
      setIsSpeaking(nowSpeaking);

      if (nowSpeaking) {
        // Immediately stop mic so WAYORA NEVER hears its own voice
        stopSession();
      } else if (enabledRef.current && !fatalRef.current) {
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          restartTimerRef.current = null;
          startSession();
        }, 420);
      }
    });

    return () => {
      mountedRef.current = false;
      unsub();
      stopSession();
    };
  }, [stopSession, startSession, clearRestartTimer]);

  const enableHandsFree = useCallback(async (): Promise<boolean> => {
    setErrorMessage(null);
    fatalRef.current = false;

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorMessage('Speech recognition is unavailable in this browser. Please use Google Chrome or Edge.');
      return false;
    }

    // Request mic permission explicitly once
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
      } catch (err) {
        const name = (err as { name?: string })?.name;
        setErrorMessage(
          name === 'NotFoundError'
            ? describeError('audio-capture')
            : describeError('not-allowed'),
        );
        return false;
      }
    }

    enabledRef.current = true;
    setEnabled(true);
    if (!speakingRef.current) {
      startSession();
    }
    return true;
  }, [startSession]);

  const disableHandsFree = useCallback(() => {
    enabledRef.current = false;
    fatalRef.current = false;
    setEnabled(false);
    setErrorMessage(null);
    stopSession();
  }, [stopSession]);

  const status: WakeEngineStatus = errorMessage
    ? 'error'
    : isSpeaking
      ? 'speaking'
      : !enabled
        ? 'off'
        : !micActive
          ? 'processing'
          : stage === 'awaiting-origin' || stage === 'awaiting-destination' || stage === 'awaiting-confirmation'
            ? 'listening-command'
            : 'listening-wake';

  return {
    supported,
    enabled,
    micActive,
    isSpeaking,
    status,
    interimTranscript,
    errorMessage,
    enableHandsFree,
    disableHandsFree,
  };
}
