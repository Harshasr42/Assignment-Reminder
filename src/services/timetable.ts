import { addDays, getDay } from 'date-fns';

export interface ClassSlot {
  id: string;
  subject: string;
  day: number; // 0 is Sunday
  time: string; // HH:mm
  room: string;
}

// In the order of a week that starts on Monday
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function readTimetable(value: unknown): ClassSlot[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (slot): slot is ClassSlot =>
      !!slot && typeof slot.id === 'string' && typeof slot.subject === 'string' && typeof slot.room === 'string' &&
      Number.isInteger(slot.day) && slot.day >= 0 && slot.day <= 6 && /^([01]\d|2[0-3]):[0-5]\d$/.test(slot.time)
  );
}

export const byTime = (a: ClassSlot, b: ClassSlot) => a.time.localeCompare(b.time) || a.subject.localeCompare(b.subject);

const startOn = (date: Date, time: string) => {
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), hours, minutes);
};

export interface ClassTime {
  slot: ClassSlot;
  start: Date;
}

// Every class from now on, earliest first
export function classesAhead(timetable: ClassSlot[], now: Date, days: number): ClassTime[] {
  return Array.from({ length: days }, (_, i) => addDays(now, i))
    .flatMap((date) => timetable.filter((slot) => slot.day === getDay(date)).map((slot) => ({ slot, start: startOn(date, slot.time) })))
    .filter(({ start }) => start > now)
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

const SOON_MS = 16 * 60 * 60 * 1000;

export function nextClass(timetable: ClassSlot[], now: number): ClassTime | null {
  const [next] = classesAhead(timetable, new Date(now), 2);
  return next && next.start.getTime() - now < SOON_MS ? next : null;
}
