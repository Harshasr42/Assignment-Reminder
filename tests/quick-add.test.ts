import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseQuickAdd, parseShared } from '../src/services/quick-add';

// Sunday 27 December 2026, 10:00 in the phone's own timezone
const NOW = new Date(2026, 11, 27, 10, 0);
const read = (text: string, now = NOW) => {
  const { title, date, time, priority, kind } = parseQuickAdd(text, now);
  return [title, date && `${date} ${time}`, priority, kind].filter(Boolean).join(' | ');
};

const PHRASES: Record<string, string> = {
  // Days
  'DSA record friday 5pm': 'DSA record | 2027-01-01 17:00',
  'Essay today': 'Essay | 2026-12-27 23:59',
  'Essay tonight 9pm': 'Essay | 2026-12-27 21:00',
  'Maths sheet tomorrow': 'Maths sheet | 2026-12-28 23:59',
  'maths sheet tmrw 6 pm': 'maths sheet | 2026-12-28 18:00',
  'Poster day after tomorrow': 'Poster | 2026-12-29 23:59',
  'Lab report by wednesday': 'Lab report | 2026-12-30 23:59',
  'Lab report due on Thurs 11am': 'Lab report | 2026-12-31 11:00',
  'Submit lab file by monday 9:30am': 'Submit lab file | 2026-12-28 09:30',
  'Quiz prep this saturday': 'Quiz prep | 2027-01-02 23:59 | exam',
  'Assignment sunday': 'Assignment | 2026-12-27 23:59',
  'Assignment sunday 9am': 'Assignment | 2027-01-03 09:00',
  'Assignment next sunday': 'Assignment | 2027-01-03 23:59',
  'Project next friday 4pm': 'Project | 2027-01-01 16:00',
  'Revision next week': 'Revision | 2027-01-03 23:59',
  // In some time
  'Reading in 2 days': 'Reading | 2026-12-29 23:59',
  'Reading in two days 8pm': 'Reading | 2026-12-29 20:00',
  'Report in a week': 'Report | 2027-01-03 23:59',
  'Thesis draft in 3 weeks': 'Thesis draft | 2027-01-17 23:59',
  'Send form in 2 hours': 'Send form | 2026-12-27 12:00',
  'Call office in 45 minutes': 'Call office | 2026-12-27 10:45',
  // Dates, day first
  'History essay 30 dec': 'History essay | 2026-12-30 23:59',
  'History essay 30th December 5:30pm': 'History essay | 2026-12-30 17:30',
  'History essay Jan 5': 'History essay | 2027-01-05 23:59',
  'History essay 5 January 2028': 'History essay | 2028-01-05 23:59',
  'Physics 5/1': 'Physics | 2027-01-05 23:59',
  'Physics 5/1/2027 14:00': 'Physics | 2027-01-05 14:00',
  'Physics 05-01-27': 'Physics | 2027-01-05 23:59',
  'Physics 15.2.2027 noon': 'Physics | 2027-02-15 12:00',
  'Physics 2027-03-01': 'Physics | 2027-03-01 23:59',
  'Leap 29 feb': 'Leap 29 feb',
  'Old 20 dec': 'Old | 2027-12-20 23:59',
  // Times
  'Upload slides 5pm': 'Upload slides | 2026-12-27 17:00',
  'Upload slides 9am': 'Upload slides | 2026-12-28 09:00',
  'Upload slides 17:45': 'Upload slides | 2026-12-27 17:45',
  'Upload slides at 5': 'Upload slides | 2026-12-27 17:00',
  'Upload slides tomorrow by 9': 'Upload slides | 2026-12-28 09:00',
  'Upload slides tomorrow 5.30 p.m.': 'Upload slides | 2026-12-28 17:30',
  'Upload slides friday midnight': 'Upload slides | 2027-01-01 23:59',
  'Upload slides 12am tomorrow': 'Upload slides | 2026-12-28 00:00',
  // Priority and exams
  'DBMS mini project !high monday': 'DBMS mini project | 2026-12-28 23:59 | High',
  'Buy graph book !low': 'Buy graph book | Low',
  'Maths exam 9 jan 10am': 'Maths exam | 2027-01-09 10:00 | exam',
  'Viva on tuesday 11:15 am !h': 'Viva | 2026-12-29 11:15 | High | exam',
  // Order and punctuation
  'tomorrow 5pm: chemistry record': 'chemistry record | 2026-12-28 17:00',
  'Friday - English essay, 2 pages': 'English essay, 2 pages | 2027-01-01 23:59',
  'Record (due 30 dec)': 'Record | 2026-12-30 23:59',
  // Not dates
  'Maths worksheet 4': 'Maths worksheet 4',
  'Read chapter 5.1 and 5.2': 'Read chapter 5.1 and 5.2',
  'Solve 25/30 problems': 'Solve 25/30 problems',
  'Monthly planner for 2027': 'Monthly planner for 2027',
  'Unit 3 marketing sum up': 'Unit 3 marketing sum up',
  'Read by 5 authors': 'Read by 5 authors',
  'Meet guide at 4 in lab 2': 'Meet guide in lab 2 | 2026-12-27 16:00',
  'Mark up the second draft': 'Mark up the second draft',
  'Wedding speech': 'Wedding speech',
  '': '',
};

for (const [phrase, expected] of Object.entries(PHRASES)) {
  test(`reads "${phrase}"`, () => assert.equal(read(phrase), expected));
}

test('covers at least 40 phrases', () => assert.ok(Object.keys(PHRASES).length >= 40));

test('a weekday typed on that day means today while there is time', () => {
  const friday = new Date(2027, 0, 1, 15, 0);
  assert.equal(read('DSA friday 5pm', friday), 'DSA | 2027-01-01 17:00');
  assert.equal(read('DSA friday 2pm', friday), 'DSA | 2027-01-08 14:00');
  assert.equal(read('DSA next friday', friday), 'DSA | 2027-01-08 23:59');
  assert.equal(read('DSA next friday', new Date(2026, 11, 28, 9)), 'DSA | 2027-01-08 23:59');
});

test('only a date is left without a title', () => {
  assert.equal(read('tomorrow 5pm'), '2026-12-28 17:00');
});

test('a short shared message becomes a task without notes', () => {
  assert.deepEqual(parseShared('Submit DSA record by Friday 5pm', NOW), {
    title: 'Submit DSA record', date: '2027-01-01', time: '17:00', description: '',
  });
});

test('a long shared message keeps everything in the notes', () => {
  const text = 'Dear students,\nKindly submit your DSA record by 5/1 at 4:30 PM. Bring printouts.\nForm: https://forms.gle/abc';
  const { title, date, time, description } = parseShared(text, NOW);
  assert.equal(title, 'Submit your DSA record');
  assert.equal(`${date} ${time}`, '2027-01-05 16:30');
  assert.equal(description, text);
});

test('a message copied from WhatsApp is read without its own date', () => {
  const text = '[27/12/26, 10:05 AM] Class Rep: Good morning everyone\n[27/12/26, 10:06 AM] Class Rep: *Physics lab record* due on 4 jan 11am';
  const { title, date, time, description } = parseShared(text, NOW);
  assert.equal(title, 'Physics lab record');
  assert.equal(`${date} ${time}`, '2027-01-04 11:00');
  assert.equal(description, text);
});

test('the deadline can be in another sentence than the task', () => {
  const { title, date } = parseShared('Hi all, finish the OS assignment.\nLast date is 3rd January', NOW);
  assert.equal(date, '2027-01-03');
  assert.equal(title, 'Last date');
});

test('a greeting in the same sentence is left out of the title', () => {
  assert.equal(parseShared('Dear students, kindly submit the OS assignment by tomorrow 4pm. Upload here: https://forms.gle/xyz', NOW).title, 'Submit the OS assignment');
  assert.equal(parseShared('Hi! Physics record due monday', NOW).title, 'Physics record');
  assert.equal(parseShared('Hello everyone', NOW).title, 'Hello everyone');
});

test('titles like Dr. do not end a sentence', () => {
  assert.equal(parseShared('Submit the record to Dr. Rao by tuesday. Late ones lose marks.', NOW).title, 'Submit the record to Dr. Rao');
});

test('a very long line is shortened at a word', () => {
  const { title, description } = parseShared(`Write ${'about renewable energy sources '.repeat(8)}by monday`, NOW);
  assert.ok(title.length <= 83 && title.endsWith('...') && !title.includes(' ...'));
  assert.ok(description.length > 200);
});
