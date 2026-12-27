import { BellRing, Check, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { native, type ReminderStatus } from '../lib/native';
import { dueInSentence } from '../services/task-groups';
import { Sheet } from './Sheet';

// Phones that stop background apps on their own, beyond what Android reports
const HELP: [RegExp, string, string[]][] = [
  [/oppo|realme|oneplus/, 'OPPO, realme and OnePlus phones', [
    'Tap Open app settings, then Battery usage.',
    'Turn on Allow background activity and Allow auto launch.',
    'In Recent apps, open the menu on Assignify and tap Lock, so clearing all apps leaves it running.',
  ]],
  [/xiaomi|redmi|poco/, 'Xiaomi, Redmi and POCO phones', [
    'Tap Open app settings and turn on Autostart.',
    'Tap Battery saver and choose No restrictions.',
  ]],
  [/vivo|iqoo/, 'vivo and iQOO phones', [
    'Tap Open app settings, then Battery, and allow background use.',
    'In Permissions, turn on Autostart.',
  ]],
  [/samsung/, 'Samsung phones', [
    'Tap Open app settings, then Battery, and choose Unrestricted.',
  ]],
  [/huawei|honor/, 'Huawei and Honor phones', [
    'Open Settings, then Battery, then App launch.',
    'Switch Assignify to manual and turn on all three options.',
  ]],
];

export const helpFor = (maker: string) => HELP.find(([pattern]) => pattern.test(maker));

interface Props {
  status: ReminderStatus;
  onAllow: () => void;
  onRefresh: () => void;
  onClose: () => void;
}

export function ReminderCheck({ status, onAllow, onRefresh, onClose }: Props) {
  const [sent, setSent] = useState(false);
  const help = helpFor(status.maker);

  useEffect(() => {
    onRefresh(); // reminders may have changed since the app was opened
  }, []);

  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(() => setSent(false), 15_000);
    return () => clearTimeout(timer);
  }, [sent]);

  const open = (screen: 'exact' | 'background' | 'app') => native?.openSettings({ screen });

  return (
    <Sheet title="Reminder check" onClose={onClose}>
      {() => (
        <div className="flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-[calc(var(--bottom)+1.25rem)]">
          <ul className="rounded-2xl bg-card">
            <Item ok={status.notifications} name="Notifications" good="Allowed" bad="Blocked, so nothing can be shown" onFix={onAllow} />
            <Item ok={status.exact} name="Exact timing" good="Reminders come on the minute" bad="Reminders may come late" onFix={() => open('exact')} />
            <Item ok={status.background} name="Background use" good="Allowed" bad="Battery saving may hold reminders back" onFix={() => open('background')} />
          </ul>

          <div>
            <button
              className="btn-main w-full"
              disabled={sent || !status.notifications}
              onClick={async () => {
                await native?.testReminder();
                setSent(true);
                onRefresh();
              }}
            >
              <BellRing size={20} aria-hidden /> {sent ? 'Arriving in 10 seconds' : 'Send test reminder'}
            </button>
            <p className="mt-2 text-sm text-soft">
              {sent
                ? 'Lock your phone now to see it arrive.'
                : status.next
                  ? `Next reminder: ${dueInSentence(status.next, Date.now())}.`
                  : 'No reminders are planned right now.'}
            </p>
          </div>

          {help && (
            <section aria-labelledby="help-title">
              <h3 id="help-title" className="text-lg font-bold">{help[1]}</h3>
              <p className="mt-1 text-soft">These can close apps without telling Android. That stops every reminder until you open Assignify again. To prevent it:</p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 marker:font-bold">
                {help[2].map((step) => <li key={step}>{step}</li>)}
              </ol>
              <p className="mt-2 text-sm text-soft">The names can differ a little between versions.</p>
              <button className="btn-quiet mt-3 w-full" onClick={() => open('app')}>Open app settings</button>
            </section>
          )}
        </div>
      )}
    </Sheet>
  );
}

function Item({ ok, name, good, bad, onFix }: { ok: boolean; name: string; good: string; bad: string; onFix: () => void }) {
  return (
    <li className="flex min-h-16 items-center gap-3 border-line px-4 py-2 not-last:border-b">
      <span className={`grid size-8 shrink-0 place-items-center rounded-full ${ok ? 'bg-good-bg text-good' : 'bg-warn-bg text-warn'}`}>
        {ok ? <Check size={18} strokeWidth={3} aria-hidden /> : <TriangleAlert size={18} aria-hidden />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{name}</span>
        <span className="block text-sm text-soft">{ok ? good : bad}</span>
      </span>
      {!ok && <button className="btn-quiet" onClick={onFix} aria-label={`Fix ${name.toLowerCase()}`}>Fix</button>}
    </li>
  );
}
