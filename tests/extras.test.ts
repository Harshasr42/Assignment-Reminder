import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canMiss, mustAttend, percent, readAttendance } from '../src/services/attendance';
import { toCsv } from '../src/services/export';
import type { Assignment } from '../src/types';

test('classes that can still be missed', () => {
  assert.equal(canMiss({ attended: 3, held: 4 }, 75), 0);
  assert.equal(canMiss({ attended: 18, held: 20 }, 75), 4); // 18 of 24 is exactly 75%
  assert.equal(canMiss({ attended: 10, held: 10 }, 100), 0);
  assert.equal(canMiss({ attended: 1, held: 4 }, 75), 0);
});

test('classes to attend to get back to the goal', () => {
  assert.equal(mustAttend({ attended: 3, held: 4 }, 75), 0);
  assert.equal(mustAttend({ attended: 6, held: 10 }, 75), 6); // 12 of 16
  assert.equal(mustAttend({ attended: 9, held: 10 }, 100), null);
  assert.equal(mustAttend({ attended: 0, held: 0 }, 75), 0);
});

test('both numbers are exact for every small case', () => {
  for (const goal of [60, 65, 70, 75, 80, 85, 90, 95, 100]) {
    for (let held = 0; held <= 60; held++) {
      for (let attended = 0; attended <= held; attended++) {
        const ok = (a: number, h: number) => a * 100 >= goal * h;
        const spare = canMiss({ attended, held }, goal);
        if (ok(attended, held)) {
          assert.ok(ok(attended, held + spare) && !ok(attended, held + spare + 1));
          assert.equal(mustAttend({ attended, held }, goal), 0);
        } else {
          assert.equal(spare, 0);
          const need = mustAttend({ attended, held }, goal);
          if (need !== null) assert.ok(ok(attended + need, held + need) && !ok(attended + need - 1, held + need - 1));
        }
      }
    }
  }
});

test('percentages are never rounded up, and damaged numbers are repaired', () => {
  assert.equal(percent({ attended: 2, held: 3 }), 66);
  assert.equal(percent({ attended: 0, held: 0 }), null);
  assert.deepEqual(readAttendance({ DSA: { attended: 9, held: 5 }, OS: { attended: -1, held: 'x' }, bad: null }), {
    DSA: { attended: 5, held: 5 }, OS: { attended: 0, held: 0 },
  });
});

test('exports every task, safely quoted', () => {
  const task = (extra: Partial<Assignment>): Assignment => ({
    id: 'a', user_id: 'u', title: 'Lab', description: '', subject: '', priority: 'Medium', status: 'Pending',
    deadline: new Date(2027, 0, 5, 17).toISOString(), created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z', ...extra,
  });
  const csv = toCsv([
    task({ title: 'Say "hi", then go', description: 'Line 1\nLine 2', checklist: [{ id: 'c', text: 'Print', done: true }] }),
    task({ title: '=HYPERLINK("http://evil")', kind: 'exam', deadline: new Date(2027, 0, 2, 9).toISOString() }),
  ]);
  const lines = csv.split('\r\n');
  assert.ok(csv.startsWith('\ufeffTask,Type,Subject,Due,'));
  assert.equal(lines[1], '"\'=HYPERLINK(""http://evil"")",Exam,,2027-01-02 09:00,Open,,Medium,,,,');
  assert.equal(lines[2], '"Say ""hi"", then go",Assignment,,2027-01-05 17:00,Open,,Medium,,[x] Print,,"Line 1\nLine 2"');
});
