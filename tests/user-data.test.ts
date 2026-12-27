import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Storage } from '../src/data/task-store';
import { UserStore, type UserBackend } from '../src/data/user-data';
import { DEFAULT_SETTINGS, readSettings } from '../src/services/settings';

class Phone implements Storage {
  values = new Map<string, string>();
  get<T>(key: string) { const v = this.values.get(key); return v === undefined ? undefined : (JSON.parse(v) as T); }
  set(key: string, value: unknown) { this.values.set(key, JSON.stringify(value)); }
}

class Cloud implements UserBackend {
  record: Record<string, unknown> | null = null;
  allow = true;
  writes = 0;
  private listeners = new Set<(record: Record<string, unknown> | null) => void>();
  listenUser(_uid: string, next: (record: Record<string, unknown> | null) => void, fail: () => void) {
    if (!this.allow) { fail(); return () => {}; }
    this.listeners.add(next);
    next(this.record);
    return () => this.listeners.delete(next);
  }
  async writeUser(_uid: string, record: Record<string, unknown>) {
    this.writes++;
    if (!this.allow) throw Object.assign(new Error(), { code: 'permission-denied' });
    this.record = JSON.parse(JSON.stringify(record));
    this.listeners.forEach((next) => next(this.record));
  }
}

let time = Date.parse('2026-12-27T10:00:00Z');
const clock = () => (time += 1000);
const loud = { ...DEFAULT_SETTINGS, quietOn: false };

test('starts with the defaults and keeps changes on the phone', () => {
  const phone = new Phone();
  const store = new UserStore(phone, clock);
  store.open('u');
  assert.deepEqual(store.getState().settings, DEFAULT_SETTINGS);
  store.update({ settings: loud });
  const next = new UserStore(phone, clock);
  next.open('u');
  assert.equal(next.getState().settings.quietOn, false);
  next.open('someone-else');
  assert.equal(next.getState().settings.quietOn, true);
});

test('works from the phone while the database refuses, and syncs once it allows', async () => {
  const phone = new Phone();
  const cloud = new Cloud();
  cloud.allow = false;
  const store = new UserStore(phone, clock);
  store.attach('u', cloud);
  store.update({ settings: loud });
  await null;
  assert.equal(store.getState().settings.quietOn, false);
  cloud.allow = true; // the user published the new rules
  const next = new UserStore(phone, clock);
  next.attach('u', cloud);
  await null;
  assert.equal((cloud.record!.settings as typeof loud).quietOn, false);
});

test('the newest copy wins in both directions, without writing in circles', async () => {
  const cloud = new Cloud();
  const phone = new UserStore(new Phone(), clock);
  const laptop = new UserStore(new Phone(), clock);
  phone.attach('u', cloud);
  laptop.attach('u', cloud);
  phone.update({ settings: loud });
  await null;
  assert.equal(laptop.getState().settings.quietOn, false);
  laptop.update({ settings: { ...loud, summaryTime: '09:15' } });
  await null;
  assert.equal(phone.getState().settings.summaryTime, '09:15');
  assert.equal(cloud.writes, 2);
});

test('an older copy in the database does not replace a newer one on the phone', async () => {
  const saved = new Phone();
  const cloud = new Cloud();
  cloud.record = { settings: DEFAULT_SETTINGS, updated_at: '2020-01-01T00:00:00.000Z' };
  const store = new UserStore(saved, clock);
  store.open('u');
  store.update({ settings: loud });
  store.attach('u', cloud);
  await null;
  assert.equal(store.getState().settings.quietOn, false);
  assert.equal((cloud.record.settings as typeof loud).quietOn, false);
});

test('a new phone that saves a badge does not wipe the settings of the old one', async () => {
  const cloud = new Cloud();
  const old = new UserStore(new Phone(), clock);
  old.attach('u', cloud);
  old.update({ settings: loud, badges: { 'tasks-5': '2026-12-01' } });
  await null;
  const fresh = new UserStore(new Phone(), clock);
  fresh.open('u');
  fresh.update({ badges: { 'streak-3': '2026-12-27' } }); // before the database has answered
  fresh.attach('u', cloud);
  await null;
  assert.equal(fresh.getState().settings.quietOn, false);
  assert.deepEqual(cloud.record!.badges, { 'tasks-5': '2026-12-01', 'streak-3': '2026-12-27' });
  assert.equal((cloud.record!.settings as typeof loud).quietOn, false);
  assert.deepEqual(old.getState(), fresh.getState());
});

const slot = { id: 'a', subject: 'DSA', day: 1, time: '09:00', room: 'Lab 3' };

test('a missing or outdated record in the database never wipes what is on the phone', async () => {
  for (const damaged of [null, { settings: DEFAULT_SETTINGS, timetable: [], updated_at: '2020-01-01T00:00:00.000Z' }]) {
    const saved = new Phone();
    const cloud = new Cloud();
    const store = new UserStore(saved, clock);
    store.attach('u', cloud);
    store.update({ settings: loud, timetable: [slot] });
    await null;
    assert.deepEqual((cloud.record!.timetable as unknown[]).length, 1);
    cloud.record = damaged;
    const next = new UserStore(saved, clock);
    next.attach('u', cloud);
    await null;
    assert.deepEqual(next.getState().timetable, [slot]);
    assert.equal(next.getState().settings.quietOn, false);
    assert.deepEqual(cloud.record!.timetable, [slot], 'and it is saved again');
  }
});

test('different parts changed on two devices are both kept', async () => {
  const cloud = new Cloud();
  const saved = new Phone();
  const phone = new UserStore(saved, clock);
  phone.attach('u', cloud);
  phone.update({ settings: DEFAULT_SETTINGS });
  await null;
  phone.close(); // offline from here
  phone.open('u');
  const laptop = new UserStore(new Phone(), clock);
  laptop.attach('u', cloud);
  laptop.update({ settings: loud });
  await null;
  phone.update({ timetable: [slot] });
  phone.attach('u', cloud);
  await null;
  assert.equal(phone.getState().settings.quietOn, false, "the laptop's settings");
  assert.deepEqual(phone.getState().timetable, [slot], "the phone's timetable");
  assert.deepEqual(laptop.getState(), phone.getState());
});

test('a damaged record falls back to the defaults', () => {
  assert.deepEqual(readSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(readSettings({ quietOn: 'yes', quietStart: '25:00', summaryTime: '07:45', extra: 1 }), { ...DEFAULT_SETTINGS, summaryTime: '07:45' });
});
