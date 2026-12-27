import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromRecord, toRecord } from '../src/data/convert';

const stamp = (iso: string) => ({ toDate: () => new Date(iso) });

test('reads a record written by the first version of the app', () => {
  assert.deepEqual(
    fromRecord('x', {
      user_id: 'u', title: 'Essay', description: '', subject: 'English', priority: 'High', status: 'Pending',
      deadline: stamp('2026-03-05T18:29:00Z'), created_at: stamp('2026-03-01T00:00:00Z'),
      updated_at: stamp('2026-03-02T00:00:00Z'), last_nagged_at: null,
    }),
    {
      id: 'x', user_id: 'u', title: 'Essay', description: '', subject: 'English', priority: 'High', status: 'Pending',
      deadline: '2026-03-05T18:29:00.000Z', created_at: '2026-03-01T00:00:00.000Z', updated_at: '2026-03-02T00:00:00.000Z',
    }
  );
});

test('a damaged record is still shown', () => {
  const task = fromRecord('x', {
    title: 42, priority: 'Urgent', status: 'Overdue', deadline: 'nonsense', checklist: [{ text: 'ok' }, null, 5],
    repeat: { every: 'year' }, reminder_style: ['a'], focus_minutes: 'lots', completed_at: {},
  });
  assert.equal(task.title, 'Untitled task');
  assert.equal(task.priority, 'Medium');
  assert.equal(task.status, 'Pending');
  assert.equal(Number.isNaN(Date.parse(task.deadline)), false);
  assert.deepEqual(task.checklist, [{ id: '0', text: 'ok', done: false }]);
  assert.equal(task.repeat, undefined);
  assert.equal(task.reminder_style, undefined);
  assert.equal(task.focus_minutes, undefined);
  assert.equal(task.completed_at, undefined);
});

test('writing and reading a task gives the same task', () => {
  const task = fromRecord('x', {
    user_id: 'u', title: 'Lab', description: 'n', subject: 's', priority: 'Low', status: 'Completed', kind: 'exam',
    deadline: stamp('2027-01-05T11:30:00Z'), created_at: stamp('2026-12-01T00:00:00Z'), updated_at: stamp('2026-12-02T00:00:00Z'),
    completed_at: stamp('2026-12-03T00:00:00Z'), reminder_style: [1440, 60], checklist: [{ id: 'c', text: 't', done: true }],
    repeat: { every: 'month', until: '2027-03-01', day: 31, n: 2 }, series_id: 'sr', focus_minutes: 50,
  });
  const record = toRecord(task, (date) => stamp(date.toISOString()));
  assert.equal('id' in record, false);
  assert.deepEqual(fromRecord('x', record), task);
});

test('null removes a field when patching', () => {
  const remove = { remove: true };
  assert.deepEqual(toRecord({ status: 'Pending', completed_at: null, title: undefined }, (d) => d, () => remove), {
    status: 'Pending', completed_at: remove,
  });
});
