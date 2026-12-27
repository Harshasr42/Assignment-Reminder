import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planReminders, type ClassNote } from '../src/services/reminder-plan';
import { DEFAULT_SETTINGS } from '../src/services/settings';
import { classesAhead, nextClass, readTimetable, type ClassSlot } from '../src/services/timetable';

const slot = (id: string, day: number, time: string, room = 'Lab 3'): ClassSlot => ({ id, subject: id.toUpperCase(), day, time, room });
const SUNDAY = new Date(2026, 11, 27, 18, 0);
const week = [slot('dsa', 1, '09:00'), slot('os', 1, '11:00', ''), slot('maths', 3, '09:00'), slot('club', 0, '17:00')];

test('the next class, only when it is near', () => {
  assert.equal(nextClass(week, SUNDAY.getTime())!.slot.id, 'dsa');
  assert.equal(nextClass(week, new Date(2026, 11, 28, 9, 0).getTime())!.slot.id, 'os', 'one that has started is no longer next');
  assert.equal(nextClass(week, new Date(2026, 11, 28, 12, 0).getTime()), null, 'Wednesday is too far');
  assert.equal(nextClass([], SUNDAY.getTime()), null);
});

test('classes come back every week, earliest first', () => {
  assert.deepEqual(classesAhead(week, SUNDAY, 9).map(({ slot: { id }, start }) => `${id} ${start.getDate()}`), ['dsa 28', 'os 28', 'maths 30', 'club 3', 'dsa 4', 'os 4']);
});

test('reminders 10 minutes before, only when switched on, also in quiet hours', () => {
  const early = [slot('gym', 1, '06:30')];
  const notes = (timetable: ClassSlot[], classesOn: boolean) =>
    planReminders('u', [], { ...DEFAULT_SETTINGS, classesOn }, SUNDAY, timetable).notes.filter((n): n is ClassNote => n.type === 'class');
  assert.deepEqual(notes(week, false), []);
  assert.equal(notes(week, true).length, 7); // 14 days, without today's club, which has passed
  assert.deepEqual(notes(week, true)[0], {
    id: 'class:dsa:2026-12-28', type: 'class', at: '2026-12-28T08:50', until: '2026-12-28T09:00', title: 'DSA at 9:00 AM', text: 'Room: Lab 3',
  });
  assert.equal(notes(week, true)[1].text, 'Starts in 10 minutes');
  assert.equal(notes(early, true)[0].at, '2026-12-28T06:20');
});

test('damaged entries are left out', () => {
  assert.deepEqual(readTimetable([slot('a', 1, '09:00'), { id: 'b' }, null, slot('c', 9, '09:00'), slot('d', 1, '25:00')]).map((s) => s.id), ['a']);
  assert.deepEqual(readTimetable('no'), []);
});
