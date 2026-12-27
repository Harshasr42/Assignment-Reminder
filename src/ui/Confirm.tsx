import { cn } from '../lib/util';
import { Sheet } from './Sheet';

interface Props {
  title: string;
  text: string;
  action: string;
  onAction: () => void;
  danger?: boolean;
  second?: string; // another way to go on
  onSecond?: () => void;
  onClose: () => void;
}

export function Confirm({ title, text, action, onAction, danger, second, onSecond, onClose }: Props) {
  return (
    <Sheet title={title} onClose={onClose}>
      {(close) => (
        <div className="flex flex-col gap-3 px-5 pb-[calc(var(--bottom)+1.25rem)]">
          <p className="mb-2 text-soft">{text}</p>
          <button
            type="button"
            className={cn('btn-main', danger && 'bg-danger')}
            onClick={() => {
              close();
              onAction();
            }}
          >
            {action}
          </button>
          {second && (
            <button
              type="button"
              className="btn-quiet"
              onClick={() => {
                close();
                onSecond?.();
              }}
            >
              {second}
            </button>
          )}
          <button type="button" className={second ? 'btn text-brand-ink' : 'btn-quiet'} onClick={close}>Cancel</button>
        </div>
      )}
    </Sheet>
  );
}
