import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { ToastMessage } from '../types/campus';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 left-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
      aria-live="polite"
      aria-atomic="false"
    >
      {toasts.map((toast) => {
        const toneClasses =
          toast.variant === 'success'
            ? 'border-cyan-400/45 bg-[#09182D]/95'
            : toast.variant === 'warning'
              ? 'border-amber-400/45 bg-[#1C1609]/95'
              : toast.variant === 'error'
                ? 'border-red-400/50 bg-[#1F0B10]/95'
                : 'border-[#2A3F73] bg-[#0A1226]/95';

        const Icon =
          toast.variant === 'success'
            ? CheckCircle2
            : toast.variant === 'warning'
              ? AlertTriangle
              : toast.variant === 'error'
                ? XCircle
                : Info;

        const iconColor =
          toast.variant === 'success'
            ? 'text-cyan-300'
            : toast.variant === 'warning'
              ? 'text-amber-400'
              : toast.variant === 'error'
                ? 'text-red-400'
                : 'text-blue-300';

        return (
          <div
            key={toast.id}
            role="status"
            className={`animate-toast-in flex items-start gap-2.5 rounded-xl border p-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)] backdrop-blur-xl ${toneClasses}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-display text-xs font-bold text-white">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#A4B8DC]">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded-md p-0.5 text-[#8FA3C9] hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
