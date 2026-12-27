import { BatteryWarning, BellOff, CloudOff, TriangleAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { store } from '../data/store';
import type { StoreState } from '../data/task-store';
import type { ReminderStatus } from '../lib/native';
import { storage } from '../lib/storage';
import { useSettled } from '../lib/util';
import { helpFor } from './ReminderCheck';

function why(code: string): string {
  switch (code) {
    case 'permission-denied':
      return "The app's database is refusing access.";
    case 'resource-exhausted':
      return "The database has reached its limit for today. It resets by itself.";
    case 'unavailable':
      return "The server can't be reached.";
    default:
      return 'Something went wrong on the server.';
  }
}

function Notice({ icon, children, actions }: { icon: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <div role="alert" className="rounded-2xl bg-warn-bg p-4 text-warn">
      <div className="flex gap-3">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <p className="font-semibold">{children}</p>
      </div>
      {actions && <div className="-mb-2 mt-1 flex justify-end">{actions}</div>}
    </div>
  );
}

const TIP_SEEN = 'battery-tip-seen';

const count = (n: number) => (n === 1 ? '1 change is' : `${n} changes are`);

interface Props {
  state: StoreState;
  reminders: ReminderStatus | null;
  onAllow: () => void;
  onCheck: () => void;
}

export function Notices({ state, reminders, onAllow, onCheck }: Props) {
  // The first answer always comes from the phone, so being offline only counts after a while
  const offline = useSettled(state.offline, 5000);
  const [tipSeen, setTipSeen] = useState(() => !!storage.get(TIP_SEEN));
  const closeTip = () => {
    storage.set(TIP_SEEN, true);
    setTipSeen(true);
  };
  const warning = <TriangleAlert size={20} aria-hidden />;
  return (
    <div className="flex flex-col gap-3 empty:hidden">
      {reminders && !reminders.notifications && (
        <Notice icon={<BellOff size={20} aria-hidden />} actions={<button className="btn text-warn" onClick={onAllow}>Turn on</button>}>
          Reminders are off. Assignify isn't allowed to show notifications.
        </Notice>
      )}
      {reminders?.notifications && !reminders.exact && (
        <Notice icon={warning} actions={<button className="btn text-warn" onClick={onCheck}>Fix</button>}>
          Reminders may come late, because exact timing is off.
        </Notice>
      )}
      {!tipSeen && reminders?.notifications && !reminders.background && helpFor(reminders.maker) && (
        <Notice
          icon={<BatteryWarning size={20} aria-hidden />}
          actions={
            <>
              <button className="btn text-warn" onClick={closeTip}>Not now</button>
              <button
                className="btn text-warn"
                onClick={() => {
                  closeTip();
                  onCheck();
                }}
              >
                Show me
              </button>
            </>
          }
        >
          Your phone may stop reminders to save battery. Two settings prevent that.
        </Notice>
      )}
      {state.refusals.map((refusal) => (
        <Notice
          key={refusal.taskId}
          icon={warning}
          actions={
            <>
              <button className="btn text-warn" onClick={() => store.dismissRefusal(refusal.taskId)}>Dismiss</button>
              <button className="btn text-warn" onClick={() => store.retryRefusal(refusal.taskId)}>Try again</button>
            </>
          }
        >
          Couldn't save your change to "{refusal.title}", so it was undone. {why(refusal.reason)}
        </Notice>
      ))}
      {state.error ? (
        <Notice
          icon={warning}
          actions={<button className="btn text-warn" onClick={() => store.reconnect()}>Retry</button>}
        >
          Couldn't check for updates. {why(state.error)}
        </Notice>
      ) : (
        offline && state.source !== 'none' && (
          <p role="status" className="flex items-center gap-2 px-1 text-sm font-semibold text-soft">
            <CloudOff size={18} className="shrink-0" aria-hidden />
            Offline. {state.unsynced ? `${count(state.unsynced)} saved here and will sync later.` : 'Showing the tasks on this phone.'}
          </p>
        )
      )}
    </div>
  );
}
