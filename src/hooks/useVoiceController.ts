import { useCallback, useEffect, useRef, useState } from 'react';

export type MicStatus = 'ready' | 'listening' | 'processing' | 'speaking' | 'error';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex?: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
  message?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onspeechend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Module-level singleton ref so WayoraGuide & VoiceNavigationMode never collide on one mic */
let activeRecognitionSingleton: SpeechRecognitionInstance | null = null;

function teardownSingleton() {
  if (!activeRecognitionSingleton) return;
  try {
    activeRecognitionSingleton.onstart = null;
    activeRecognitionSingleton.onresult = null;
    activeRecognitionSingleton.onerror = null;
    activeRecognitionSingleton.onend = null;
    activeRecognitionSingleton.onspeechend = null;
    activeRecognitionSingleton.abort();
  } catch {
    // ignore abort errors
  }
  activeRecognitionSingleton = null;
}

function mapRecognitionError(code: string | undefined): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access was blocked. Allow microphone permission in Chrome’s address bar and try again.';
    case 'audio-capture':
      return 'No microphone was found. Connect or enable a microphone, or use text input below.';
    case 'no-speech':
      return 'No speech was detected. Tap Speak again and speak clearly near the microphone.';
    case 'network':
      return 'Speech recognition needs an active network connection in Chrome. You can also type commands below.';
    case 'aborted':
      return 'Listening was stopped. Tap Speak to try again.';
    default:
      return `Speech recognition error${code ? ` (${code})` : ''}. Tap Speak to retry or type below.`;
  }
}

export interface UseVoiceControllerOptions {
  isSpeaking: boolean;
  onStopSpeaking: () => void;
  onFinalTranscript: (transcript: string) => void;
}

export function useVoiceController({
  isSpeaking,
  onStopSpeaking,
  onFinalTranscript,
}: UseVoiceControllerOptions) {
  const [rawStatus, setRawStatus] = useState<'ready' | 'listening' | 'processing' | 'error'>('ready');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [supported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));

  const onFinalRef = useRef(onFinalTranscript);
  onFinalRef.current = onFinalTranscript;
  const didEmitFinalRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      teardownSingleton();
    };
  }, []);

  const stopListening = useCallback(() => {
    teardownSingleton();
    if (mountedRef.current) {
      setInterimTranscript('');
      setRawStatus('ready');
    }
  }, []);

  const startListening = useCallback(async () => {
    setErrorMessage(null);
    setInterimTranscript('');
    didEmitFinalRef.current = false;

    // Interrupt TTS so mic doesn't record speaker output or abort immediately
    if (isSpeaking) {
      onStopSpeaking();
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setRawStatus('error');
      setErrorMessage(
        'Speech recognition is not supported in this browser. Please open WAYORA in Google Chrome or Edge, or use the text input below.',
      );
      return;
    }

    // Tear down any previous lingering session before starting a fresh one
    teardownSingleton();

    // Explicitly request mic permission on supported browsers so errors are accurate & crisp
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        // Immediately stop the raw track; SpeechRecognition opens its own stream cleanly
        stream.getTracks().forEach((track) => track.stop());
      } catch (err) {
        const name = (err as { name?: string })?.name;
        if (!mountedRef.current) return;
        setRawStatus('error');
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setErrorMessage(mapRecognitionError('not-allowed'));
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setErrorMessage(mapRecognitionError('audio-capture'));
        } else {
          setErrorMessage('Could not access the microphone. Check browser permissions or use text input below.');
        }
        return;
      }
    }

    if (!mountedRef.current) return;

    try {
      const rec = new Ctor();
      rec.lang = 'en-US';
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        if (!mountedRef.current) return;
        setRawStatus('listening');
        setErrorMessage(null);
      };

      rec.onresult = (event) => {
        if (!mountedRef.current) return;
        let interim = '';
        let finalText = '';
        const startIdx = event.resultIndex ?? 0;

        for (let i = startIdx; i < event.results.length; i += 1) {
          const result = event.results[i];
          const alt = result?.[0]?.transcript ?? '';
          if (result?.isFinal) {
            finalText += alt;
          } else {
            interim += alt;
          }
        }

        if (interim.trim()) {
          setInterimTranscript(interim.trim());
        }

        if (finalText.trim() && !didEmitFinalRef.current) {
          didEmitFinalRef.current = true;
          const clean = finalText.trim();
          setInterimTranscript('');
          setRawStatus('processing');
          onFinalRef.current(clean);
          // Return cleanly to ready once dispatched (TTS sets status='speaking')
          window.setTimeout(() => {
            if (mountedRef.current) {
              setRawStatus((prev) => (prev === 'processing' ? 'ready' : prev));
            }
          }, 260);
        }
      };

      rec.onspeechend = () => {
        if (!mountedRef.current) return;
        setRawStatus((prev) => (prev === 'listening' ? 'processing' : prev));
      };

      rec.onerror = (event) => {
        if (!mountedRef.current) return;
        const code = event?.error;
        // Don't show a scary error if we already captured & processed valid speech
        if (didEmitFinalRef.current && (code === 'aborted' || code === 'no-speech')) {
          setRawStatus('ready');
          return;
        }
        setInterimTranscript('');
        setRawStatus('error');
        setErrorMessage(mapRecognitionError(code));
      };

      rec.onend = () => {
        if (activeRecognitionSingleton === rec) {
          activeRecognitionSingleton = null;
        }
        if (!mountedRef.current) return;
        setInterimTranscript('');
        setRawStatus((prev) => (prev === 'error' ? 'error' : 'ready'));
      };

      activeRecognitionSingleton = rec;
      rec.start();
    } catch (err) {
      activeRecognitionSingleton = null;
      if (!mountedRef.current) return;
      setRawStatus('error');
      const msg = (err as { message?: string })?.message;
      setErrorMessage(
        msg
          ? `Could not start voice recognition (${msg}). Tap Speak to retry.`
          : 'Could not start voice recognition. Tap Speak to retry.',
      );
    }
  }, [isSpeaking, onStopSpeaking]);

  const status: MicStatus =
    rawStatus === 'listening'
      ? 'listening'
      : rawStatus === 'processing'
        ? 'processing'
        : isSpeaking
          ? 'speaking'
          : rawStatus === 'error'
            ? 'error'
            : 'ready';

  return {
    supported,
    status,
    isListening: rawStatus === 'listening',
    interimTranscript,
    errorMessage,
    clearError: () => {
      setErrorMessage(null);
      setRawStatus('ready');
    },
    startListening,
    stopListening,
  };
}
