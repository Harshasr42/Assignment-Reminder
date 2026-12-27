import { Check, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { userStore, useUserData } from '../data/store';
import { cn } from '../lib/util';
import { canMiss, mustAttend, percent, type Attendance as Entry } from '../services/attendance';
import { Sheet } from './Sheet';
import { Select } from './TaskForm';

const GOALS = [60, 65, 70, 75, 80, 85, 90, 95, 100];
const classes = (n: number) => `${n} ${n === 1 ? 'class' : 'classes'}`;

export default function Attendance({ onClose }: { onClose: () => void }) {
  const { attendance, settings, timetable } = useUserData();
  const [editing, setEditing] = useState<string | null>(null); // a subject, or '' for a new one
  const goal = settings.attendanceGoal;
  const subjects = [...new Set([...Object.keys(attendance), ...timetable.map((slot) => slot.subject)])].sort((a, b) => a.localeCompare(b));
  const record = (subject: string, present: boolean) => {
    const { attended, held } = attendance[subject] ?? { attended: 0, held: 0 };
    userStore.update({ attendance: { ...attendance, [subject]: { attended: attended + Number(present), held: held + 1 } } });
  };

  return (
    <Sheet title="Attendance" onClose={onClose}>
      {() => (
        <>
          <div className="flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-6">
            <Select
              label="Attendance I need" value={goal}
              onChange={(e) => userStore.update({ settings: { ...settings, attendanceGoal: Number(e.target.value) } })}
            >
              {GOALS.map((value) => <option key={value} value={value}>{value}%</option>)}
            </Select>
            {subjects.length === 0 ? (
              <p className="text-soft">Add a subject, then tap the tick after each class you attend, or the cross if you miss one.</p>
            ) : (
              <ul className="overflow-hidden rounded-2xl bg-card">
                {subjects.map((subject) => {
                  const entry = attendance[subject] ?? { attended: 0, held: 0 };
                  return (
                    <li key={subject} className="flex items-center gap-1 border-line py-2 pr-2 not-last:border-b">
                      <button onClick={() => setEditing(subject)} aria-label={`Edit ${subject}`} className="min-w-0 flex-1 py-1 pl-4 text-left">
                        <span className="block font-bold wrap-anywhere">{subject}</span>
                        <Status entry={entry} goal={goal} />
                      </button>
                      <button onClick={() => record(subject, true)} aria-label={`Attended ${subject}`} className="grid size-12 shrink-0 place-items-center rounded-full bg-good-bg text-good active:scale-95">
                        <Check size={22} strokeWidth={3} />
                      </button>
                      <button onClick={() => record(subject, false)} aria-label={`Missed ${subject}`} className="grid size-12 shrink-0 place-items-center rounded-full bg-danger-bg text-danger active:scale-95">
                        <X size={22} strokeWidth={3} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {subjects.length > 0 && <p className="px-1 text-sm text-soft">Tap a subject to correct its numbers.</p>}
          </div>
          <div className="border-t border-line px-5 pb-[calc(var(--bottom)+0.75rem)] pt-3">
            <button className="btn-main w-full" onClick={() => setEditing('')}><Plus size={20} aria-hidden /> Add subject</button>
          </div>
          {editing !== null && <SubjectForm subject={editing} entry={attendance[editing]} onClose={() => setEditing(null)} />}
        </>
      )}
    </Sheet>
  );
}

function Status({ entry, goal }: { entry: Entry; goal: number }) {
  if (!entry.held) return <span className="block text-sm text-soft">No classes counted yet</span>;
  const need = mustAttend(entry, goal);
  const spare = canMiss(entry, goal);
  const text =
    need === null ? `${goal}% can't be reached any more`
      : need > 0 ? `Attend the next ${need === 1 ? 'class' : need} to reach ${goal}%`
        : spare === 0 ? "Don't miss the next one" : `You can still miss ${classes(spare)}`;
  return (
    <>
      <span className="block text-sm font-semibold text-soft">{entry.attended} of {classes(entry.held)}, {percent(entry)}%</span>
      <span className={cn('block text-sm font-bold', need !== 0 ? 'text-danger' : spare === 0 ? 'text-warn' : 'text-good')}>{text}</span>
    </>
  );
}

function SubjectForm({ subject, entry, onClose }: { subject: string; entry?: Entry; onClose: () => void }) {
  const { attendance } = useUserData();
  const [name, setName] = useState(subject);
  const [attended, setAttended] = useState(String(entry?.attended ?? 0));
  const [held, setHeld] = useState(String(entry?.held ?? 0));
  const wrong = Number(attended) > Number(held);
  const taken = !subject && Object.keys(attendance).some((other) => other.toLowerCase() === name.trim().toLowerCase());
  const { [subject]: _, ...others } = attendance;

  return (
    <Sheet title={subject || 'New subject'} onClose={onClose}>
      {(close) => (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || wrong || taken) return;
            userStore.update({ attendance: { ...others, [name.trim()]: { attended: Number(attended) || 0, held: Number(held) || 0 } } });
            close();
          }}
        >
          <div className="flex flex-col gap-5 px-5 pb-5 pt-1">
            {!subject && (
              <label className="font-semibold">
                Subject
                <input className="field mt-1.5" name="attendanceSubject" required maxLength={80} autoComplete="off" data-autofocus="" value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            )}
            <div className="field-pair">
              <label className="font-semibold">
                Attended
                <input className="field mt-1.5" type="number" inputMode="numeric" min={0} max={999} name="attended" required value={attended} onChange={(e) => setAttended(e.target.value)} />
              </label>
              <label className="font-semibold">
                Held so far
                <input className="field mt-1.5" type="number" inputMode="numeric" min={0} max={999} name="held" required value={held} onChange={(e) => setHeld(e.target.value)} />
              </label>
            </div>
            {wrong && <p role="alert" className="font-semibold text-danger">You can't attend more classes than were held.</p>}
            {taken && <p role="alert" className="font-semibold text-danger">This subject is already in the list.</p>}
            {entry && (
              <button
                type="button" className="btn self-start px-0 text-danger"
                onClick={() => {
                  userStore.update({ attendance: others });
                  close();
                }}
              >
                <Trash2 size={20} aria-hidden /> Remove these numbers
              </button>
            )}
          </div>
          <div className="border-t border-line px-5 pb-[calc(var(--bottom)+0.75rem)] pt-3">
            <button type="submit" className="btn-main w-full" disabled={!name.trim() || wrong || taken}>Save</button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
