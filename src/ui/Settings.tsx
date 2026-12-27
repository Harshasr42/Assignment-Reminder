import { BellRing, CalendarRange, ChevronRight, Download, LayoutGrid, LogOut, UserCheck, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { userStore, useUserData } from '../data/store';
import { native, type ReminderStatus } from '../lib/native';
import { setTheme, useTheme, type Theme } from '../lib/theme';
import { cn } from '../lib/util';
import type { Settings as Values } from '../services/settings';

interface Props {
  email: string;
  reminders: ReminderStatus | null;
  onCheck: () => void;
  onTimetable: () => void;
  onAttendance: () => void;
  onExport: () => void;
  onLogOut: () => void;
}

export default function Settings({ email, reminders, onCheck, onTimetable, onAttendance, onExport, onLogOut }: Props) {
  const { settings, timetable } = useUserData();
  const set = (change: Partial<Values>) => userStore.update({ settings: { ...settings, ...change } });
  const problems = reminders ? [reminders.notifications, reminders.exact, reminders.background].filter((ok) => !ok).length : 0;

  return (
    <div className="flex flex-col gap-7">
      <Section title="Reminders">
        {reminders && (
          <button onClick={onCheck} className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left active:bg-sunk/60">
            <BellRing size={22} aria-hidden className={problems ? 'text-warn' : 'text-good'} />
            <span className="min-w-0 flex-1">
              <span className="block font-bold">Reminder check</span>
              <span className={cn('block text-sm font-semibold', problems ? 'text-warn' : 'text-soft')}>
                {problems ? `${problems} ${problems === 1 ? 'thing needs' : 'things need'} your attention` : 'Everything is on'}
              </span>
            </span>
            <ChevronRight size={20} aria-hidden className="text-soft" />
          </button>
        )}
        <Toggle label="Quiet hours" hint="Only reminders in the last hour before a deadline come through" on={settings.quietOn} onChange={(quietOn) => set({ quietOn })}>
          <Time label="From" value={settings.quietStart} onChange={(quietStart) => set({ quietStart })} />
          <Time label="To" value={settings.quietEnd} onChange={(quietEnd) => set({ quietEnd })} />
        </Toggle>
        <Toggle label="Morning summary" hint="What's due today and what's overdue" on={settings.summaryOn} onChange={(summaryOn) => set({ summaryOn })}>
          <Time label="At" value={settings.summaryTime} onChange={(summaryTime) => set({ summaryTime })} />
        </Toggle>
        <Toggle label="Evening check-in" hint="What to start on tonight. Not on days with many reminders" on={settings.eveningOn} onChange={(eveningOn) => set({ eveningOn })}>
          <Time label="At" value={settings.eveningTime} onChange={(eveningTime) => set({ eveningTime })} />
        </Toggle>
        <Toggle label="Weekly review" hint="What you finished, on Sunday at 6 PM" on={settings.weeklyOn} onChange={(weeklyOn) => set({ weeklyOn })} />
      </Section>

      <Section title="Look">
        <Look />
      </Section>

      <Section title="Classes">
        <Row
          icon={CalendarRange} label="Class timetable" onClick={onTimetable}
          hint={timetable.length ? `${timetable.length} ${timetable.length === 1 ? 'class' : 'classes'} a week` : 'Shows your next class on Today'}
        />
        <Row icon={UserCheck} label="Attendance" onClick={onAttendance} hint="Which classes you can still miss" />
      </Section>

      {native && (
        <Section title="Home screen">
          <WidgetRow />
        </Section>
      )}

      <Section title="Your data">
        <Row icon={Download} label="Export all tasks" onClick={onExport} hint="A file for Excel or Google Sheets" />
      </Section>

      <Section title="Account">
        <div className="px-4 py-3">
          <p className="text-sm font-semibold text-soft">Signed in as</p>
          <p className="font-bold wrap-anywhere">{email}</p>
        </div>
        <button onClick={onLogOut} className="flex min-h-14 w-full items-center gap-3 px-4 text-left font-bold text-danger active:bg-sunk/60">
          <LogOut size={20} aria-hidden /> Log out
        </button>
      </Section>
    </div>
  );
}

function Row({ icon: Icon, label, hint, onClick }: { icon: LucideIcon; label: string; hint: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left active:bg-sunk/60">
      <Icon size={22} aria-hidden className="shrink-0 text-brand-ink" />
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{label}</span>
        <span className="block text-sm text-soft">{hint}</span>
      </span>
      <ChevronRight size={20} aria-hidden className="shrink-0 text-soft" />
    </button>
  );
}

const LOOKS: { id: Theme; name: string; hint: string }[] = [
  { id: 'classic', name: 'Classic', hint: 'Your dashboard and cards 🎀' },
  { id: 'modern', name: 'Modern', hint: "Simple list, follows the phone's dark theme" },
];

function Look() {
  const theme = useTheme();
  return (
    <fieldset className="field-pair p-3">
      <legend className="sr-only">Look</legend>
      {LOOKS.map(({ id, name, hint }) => (
        <label key={id} className={cn('min-h-16 cursor-pointer rounded-2xl border-2 p-3 has-focus-visible:outline-3 has-focus-visible:outline-brand', theme === id ? 'border-brand bg-sunk' : 'border-line')}>
          <input type="radio" name="look" className="sr-only" checked={theme === id} onChange={() => setTheme(id)} />
          <span className="block font-bold">{name}</span>
          <span className="block text-sm text-soft">{hint}</span>
        </label>
      ))}
    </fieldset>
  );
}

function WidgetRow() {
  const [help, setHelp] = useState(false);
  return (
    <div className="flex min-h-16 items-center gap-3 px-4 py-2">
      <LayoutGrid size={22} aria-hidden className="shrink-0 text-brand-ink" />
      <span className="min-w-0 flex-1">
        <span className="block font-bold">Widget</span>
        <span className="block text-sm text-soft">
          {help ? 'Hold an empty spot on your home screen, tap Widgets and look for Assignify.' : 'Your next three deadlines at a glance'}
        </span>
      </span>
      {!help && <button className="btn-quiet" onClick={async () => setHelp(!(await native!.addWidget()).asked)}>Add</button>}
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 px-1 text-lg font-bold">{title}</h2>
      <div className="overflow-hidden rounded-2xl bg-card [&>*:not(:last-child)]:border-b [&>*]:border-line">{children}</div>
    </section>
  );
}

interface ToggleProps {
  label: string;
  hint: string;
  on: boolean;
  onChange: (on: boolean) => void;
  children?: ReactNode;
}

export function Toggle({ label, hint, on, onChange, children }: ToggleProps) {
  return (
    <div className="px-4 py-3">
      <label className="flex min-h-12 cursor-pointer items-center gap-4">
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{label}</span>
          <span className="block text-sm text-soft">{hint}</span>
        </span>
        <input type="checkbox" role="switch" className="peer sr-only" checked={on} onChange={(e) => onChange(e.target.checked)} />
        <span
          aria-hidden
          className={cn(
            'flex h-8 w-13 shrink-0 items-center rounded-full p-1 transition-colors duration-150 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand',
            on ? 'bg-brand' : 'bg-soft/50'
          )}
        >
          <span className={cn('size-6 rounded-full bg-card transition-transform duration-150', on && 'translate-x-5')} />
        </span>
      </label>
      {on && children && <div className="field-pair mt-2">{children}</div>}
    </div>
  );
}

export function Time({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="text-sm font-semibold text-soft">
      {label}
      <input type="time" required className="field mt-1 bg-paper" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </label>
  );
}
