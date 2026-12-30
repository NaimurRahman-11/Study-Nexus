"use client";

import { useEffect } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastType = "success" | "error" | "info";

export interface ToastItem {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
}

export function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 left-4 sm:left-auto sm:w-96 z-50 flex flex-col gap-2.5 pointer-events-none"
    >
      {toasts.map((t) => (
        <ToastCard key={t.id} toast={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}) {
  useEffect(() => {
    const ms = toast.type === "error" ? 9000 : 4500;
    const timer = setTimeout(() => onDismiss(toast.id), ms);
    return () => clearTimeout(timer);
  }, [toast.id, toast.type, onDismiss]);

  const styles =
    toast.type === "success"
      ? "border-emerald-300/80 dark:border-emerald-700/80 bg-emerald-50/95 dark:bg-emerald-950/90 text-emerald-900 dark:text-emerald-100"
      : toast.type === "error"
      ? "border-red-300/80 dark:border-red-800/80 bg-red-50/95 dark:bg-red-950/90 text-red-900 dark:text-red-100"
      : "border-sky-300/80 dark:border-sky-800/80 bg-sky-50/95 dark:bg-sky-950/90 text-sky-900 dark:text-sky-100";

  const Icon =
    toast.type === "success"
      ? CheckCircle2
      : toast.type === "error"
      ? AlertCircle
      : Info;

  return (
    <div
      className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border backdrop-blur-xl px-4 py-3 shadow-xl shadow-slate-900/15 dark:shadow-black/50 ${styles}`}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <div className="text-xs font-bold leading-snug">{toast.title}</div>
        {toast.message && (
          <div className="text-[11px] opacity-85 mt-0.5 leading-relaxed break-words">
            {toast.message}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="rounded-lg p-0.5 opacity-60 hover:opacity-100 transition-opacity"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
