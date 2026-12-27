import { useEffect } from 'react';

export interface ToastMessage {
  id: number;
  text: string;
  undo?: () => void;
}

export function Toast({ toast, onClose }: { toast: ToastMessage; onClose: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 8000);
    return () => clearTimeout(timer);
  }, [toast.id]);

  return (
    <div
      key={toast.id}
      role="status"
      className="toast fixed inset-x-4 bottom-[calc(var(--bottom)+5.5rem)] z-30 mx-auto flex max-w-md items-center justify-between gap-4 rounded-2xl bg-ink py-1 pl-5 pr-1 text-paper shadow-lg shadow-ink/25"
    >
      <span className="min-w-0 truncate font-semibold">{toast.text}</span>
      {toast.undo && (
        <button
          className="btn shrink-0 underline underline-offset-4"
          onClick={() => {
            toast.undo?.();
            onClose();
          }}
        >
          Undo
        </button>
      )}
    </div>
  );
}
