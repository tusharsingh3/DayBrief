import { Keyboard, X } from 'lucide-react';
import { useModalDialog } from '../hooks/useModalDialog';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string[]; label: string }> = [
  { keys: ['j', 'k'], label: 'Move focus down / up' },
  { keys: ['Enter'], label: 'Open focused story in reader' },
  { keys: ['←', '→'], label: 'Previous / next story in reader' },
  { keys: ['s'], label: 'Bookmark / unbookmark story' },
  { keys: ['m'], label: 'Mark focused story as read' },
  { keys: ['u'], label: 'Toggle Unread-only filter' },
  { keys: ['/'], label: 'Focus search input' },
  { keys: ['?'], label: 'Open / close this shortcut guide' },
  { keys: ['Esc'], label: 'Close open modal or clear search focus' },
];

export function KeyboardShortcutsModal({ open, onClose }: KeyboardShortcutsModalProps) {
  const dialogRef = useModalDialog(open, onClose, { closeOnQuestionMark: true });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-title"
    >
      <div
        ref={dialogRef}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl dark:border-stone-800 dark:bg-stone-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5 dark:border-stone-800">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            <h2 id="shortcuts-title" className="text-sm font-semibold">
              Keyboard shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:outline-none dark:text-stone-400 dark:hover:bg-stone-800 dark:hover:text-stone-100"
            aria-label="Close shortcuts"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ul className="divide-y divide-stone-100 px-5 py-2 dark:divide-stone-800/80">
          {SHORTCUTS.map((s) => (
            <li key={s.label} className="flex items-center justify-between gap-4 py-2.5 text-xs">
              <span className="text-stone-700 dark:text-stone-300">{s.label}</span>
              <div className="flex shrink-0 items-center gap-1">
                {s.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded-md border border-stone-300 bg-stone-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-stone-800 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-200"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
