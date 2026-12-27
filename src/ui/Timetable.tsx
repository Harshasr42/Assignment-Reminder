import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { userStore, useUserData } from '../data/store';
import { isAndroid } from '../lib/native';
import { newId } from '../lib/util';
import { formatTime } from '../services/task-groups';
import { byTime, DAY_NAMES, WEEK, type ClassSlot } from '../services/timetable';
import { Toggle } from './Settings';
import { Sheet } from './Sheet';
import { Chip } from './TaskForm';

export const slotTime = (time: string) => formatTime(new Date(`2026-01-01T${time}`).getTime());

export default function Timetable({ subjects, onClose }: { subjects: string[]; onClose: () => void }) {
  const { timetable, settings } = useUserData();
  const [editing, setEditing] = useState<ClassSlot | 'new' | null>(null);
  return (
    <Sheet title="Class timetable" onClose={onClose}>
      {() => (
        <>
          <div className="flex min-h-0 flex-col gap-6 overflow-y-auto overscroll-contain px-5 pb-6">
            {timetable.length === 0 && (
              <p className="text-soft">Add your classes once. The next one shows on Today, with its room.</p>
            )}
            {WEEK.map((day) => {
              const slots = timetable.filter((slot) => slot.day === day).sort(byTime);
              return slots.length > 0 && (
                <section key={day} aria-labelledby={`day-${day}`}>
                  <h3 id={`day-${day}`} className="mb-2 px-1 font-bold">{DAY_NAMES[day]}</h3>
                  <ul className="overflow-hidden rounded-2xl bg-card">
                    {slots.map((slot) => (
                      <li key={slot.id} className="border-line not-last:border-b">
                        <button onClick={() => setEditing(slot)} className="flex min-h-14 w-full items-center gap-4 px-4 py-2 text-left active:bg-sunk/60">
                          <span className="w-20 shrink-0 font-semibold text-soft tabular-nums">{slotTime(slot.time)}</span>
                          <span className="min-w-0 flex-1 font-bold wrap-anywhere">{slot.subject}</span>
                          {slot.room && <span className="max-w-[40%] text-right text-sm font-semibold text-soft wrap-anywhere">{slot.room}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
            {timetable.length > 0 && isAndroid && (
              <div className="rounded-2xl bg-card">
                <Toggle
                  label="Class reminders" hint="10 minutes before each class" on={settings.classesOn}
                  onChange={(classesOn) => userStore.update({ settings: { ...settings, classesOn } })}
                />
              </div>
            )}
          </div>
          <div className="border-t border-line px-5 pb-[calc(var(--bottom)+0.75rem)] pt-3">
            <button className="btn-main w-full" onClick={() => setEditing('new')}><Plus size={20} aria-hidden /> Add class</button>
          </div>
          {editing && <ClassForm slot={editing === 'new' ? undefined : editing} subjects={subjects} onClose={() => setEditing(null)} />}
        </>
      )}
    </Sheet>
  );
}

function ClassForm({ slot, subjects, onClose }: { slot?: ClassSlot; subjects: string[]; onClose: () => void }) {
  const { timetable } = useUserData();
  const [subject, setSubject] = useState(slot?.subject ?? '');
  const [days, setDays] = useState(slot ? [slot.day] : []);
  const [time, setTime] = useState(slot?.time ?? '09:00');
  const [room, setRoom] = useState(slot?.room ?? '');
  const known = [...new Set([...timetable.map((other) => other.subject), ...subjects])].sort();
  const others = timetable.filter((other) => other.id !== slot?.id);

  return (
    <Sheet title={slot ? 'Edit class' : 'New class'} onClose={onClose}>
      {(close) => (
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            if (!subject.trim() || !days.length || !time) return;
            const added = days.map((day, i) => ({
              id: i === 0 && slot ? slot.id : newId(), subject: subject.trim(), day, time, room: room.trim(),
            }));
            userStore.update({ timetable: [...others, ...added] });
            close();
          }}
        >
          <div className="flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-5 pt-1">
            <label className="font-semibold">
              Subject
              <input
                className="field mt-1.5" name="class" required maxLength={80} list="class-subjects" autoComplete="off" placeholder="Maths"
                data-autofocus={slot ? undefined : ''} value={subject} onChange={(e) => setSubject(e.target.value)}
              />
              <datalist id="class-subjects">{known.map((name) => <option key={name} value={name} />)}</datalist>
            </label>
            <fieldset>
              <legend className="font-semibold">Days</legend>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {WEEK.map((day) => (
                  <Chip key={day} on={days.includes(day)} onClick={() => setDays(days.includes(day) ? days.filter((d) => d !== day) : [...days, day])}>
                    {DAY_NAMES[day].slice(0, 3)}
                  </Chip>
                ))}
              </div>
            </fieldset>
            <div className="field-pair">
              <label className="font-semibold">
                Starts at
                <input className="field mt-1.5" type="time" name="classTime" required value={time} onChange={(e) => setTime(e.target.value)} />
              </label>
              <label className="font-semibold">
                Room
                <input className="field mt-1.5" name="room" maxLength={40} autoComplete="off" placeholder="Lab 3" value={room} onChange={(e) => setRoom(e.target.value)} />
              </label>
            </div>
            {slot && (
              <button
                type="button" className="btn self-start px-0 text-danger"
                onClick={() => {
                  userStore.update({ timetable: others });
                  close();
                }}
              >
                <Trash2 size={20} aria-hidden /> Delete class
              </button>
            )}
          </div>
          <div className="border-t border-line px-5 pb-[calc(var(--bottom)+0.75rem)] pt-3">
            <button type="submit" className="btn-main w-full" disabled={!subject.trim() || !days.length}>{slot ? 'Save changes' : 'Add class'}</button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
