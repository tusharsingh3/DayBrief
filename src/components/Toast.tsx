import { X } from 'lucide-react';

interface ToastProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
}

export function Toast({ message, actionLabel, onAction, onDismiss }: ToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 bottom-4 left-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border border-stone-700 bg-stone-900 px-4 py-2.5 text-xs text-stone-100 shadow-lg sm:left-auto dark:border-stone-300 dark:bg-stone-100 dark:text-stone-900"
    >
      <span className="min-w-0 truncate font-medium">{message}</span>
      <div className="flex shrink-0 items-center gap-2">
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="rounded-md bg-amber-500 px-2.5 py-1 text-xs font-semibold text-stone-950 transition hover:bg-amber-400"
          >
            {actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded p-0.5 text-stone-400 transition hover:text-white dark:text-stone-600 dark:hover:text-stone-900"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
