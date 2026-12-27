import { Coffee, Timer } from 'lucide-react';
import { clockText, stopFocus, useCountdown, useFocus } from '../services/focus';
import { cn } from '../lib/util';

export function FocusBar({ onOpen }: { onOpen: (taskId: string) => void }) {
  const focus = useFocus();
  const left = useCountdown(focus?.end ?? 0);
  if (!focus) return null;
  const working = focus.phase === 'focus';
  return (
    <section
      aria-label={working ? 'Focus timer' : 'Break'}
      className={cn('flex items-center rounded-2xl pr-2', working ? 'bg-brand text-on-brand' : 'bg-good-bg text-good')}
    >
      <button onClick={() => onOpen(focus.taskId)} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left">
        {working ? <Timer size={24} aria-hidden /> : <Coffee size={24} aria-hidden />}
        <span className="min-w-0 flex-1">
          <span className="block text-xl font-bold leading-tight tabular-nums" role="timer">{clockText(left)}</span>
          <span className="block truncate text-sm font-semibold">{working ? focus.title : 'Break. Stretch, drink some water.'}</span>
        </span>
      </button>
      <button className="btn" onClick={() => stopFocus()}>{working ? 'Stop' : 'End'}</button>
    </section>
  );
}
