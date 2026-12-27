import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MESSAGES, messageFor, type Situation } from '../src/services/messages';

const situations = Object.keys(MESSAGES) as Situation[];
const all: string[] = situations.flatMap((s) => [...MESSAGES[s]]);

test('at least 60 different messages', () => {
  assert.ok(all.length >= 60, String(all.length));
  assert.equal(new Set(all).size, all.length);
});

test('nothing repeats within 14 days', () => {
  for (const situation of situations) {
    for (let day = 20_000; day < 20_100; day++) {
      const recent = Array.from({ length: 14 }, (_, i) => messageFor(situation, day - 1 - i));
      assert.ok(!recent.includes(messageFor(situation, day)), `${situation} ${day}`);
    }
  }
});

test('short, with one emoji at most and no pressure', () => {
  const pressure = /\b(?:must|should have|lazy|fail(?:ed|ure)?|disappoint\w*|ashamed|shame|last chance|hurry up|warning|urgent|don't forget|you never|excuses?|too late)\b/i;
  for (const message of all) {
    assert.ok(message.length <= 85, `${message.length}: ${message}`);
    assert.ok((message.match(/\p{Extended_Pictographic}/gu) ?? []).length <= 1, message);
    assert.ok(!pressure.test(message), message);
    assert.ok(!/!{2,}|[A-Z]{4,}/.test(message), message);
  }
});
