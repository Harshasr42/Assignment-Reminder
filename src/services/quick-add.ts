import { addDays, addWeeks, format, isValid, startOfWeek } from 'date-fns';
import type { Kind, Priority } from '../types';

// Reads "DSA record friday 5pm !high" into the fields of a task. Everything happens on
// the phone, and the user checks the result before saving.

export interface QuickAdd {
  title: string;
  date?: string; // yyyy-MM-dd
  time?: string; // HH:mm
  priority?: Priority;
  kind?: Kind;
}

const DAYS = ['sun(?:day)?', 'mon(?:day)?', 'tue(?:s|sday)?', 'wed(?:s|nesday)?', 'thu(?:rs?|rsday)?', 'fri(?:day)?', 'sat(?:urday)?'];
const MONTHS = ['jan(?:uary)?', 'feb(?:ruary)?', 'mar(?:ch)?', 'apr(?:il)?', 'may', 'june?', 'july?', 'aug(?:ust)?', 'sept?(?:ember)?', 'oct(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?'];
const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const day = `(${DAYS.join('|')})`;
const month = `(${MONTHS.join('|')})`;
const number = `(\\d{1,3}|an?|${NUMBERS.slice(1).join('|')})`;
const indexIn = (list: string[], word: string) => list.findIndex((pattern) => new RegExp(`^(?:${pattern})$`, 'i').test(word));

// Words that lead up to a date or time and go with it when it's taken out of the title
const LEAD = '(?:(?:due|deadline|submission|submit|is|on|by|before|at|till|until|for|this|coming|:|-|–|,)\\s*)*';

type Found = { date?: Date; time?: string };
type Rule = [string, (match: string[], now: Date) => Found | null];

function clockTime(hourText: string, minuteText: string | undefined, half: string | undefined): string | null {
  let hour = Number(hourText);
  const minute = Number(minuteText ?? 0);
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (/^p/i.test(half) ? 12 : 0);
  }
  return hour < 24 && minute < 60 ? `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` : null;
}

const time = (value: string | null): Found | null => (value ? { time: value } : null);

// 5/1 and "5 jan" mean the next time that day comes round
function dayOfMonth(dayText: string, monthIndex: number, yearText: string | undefined, now: Date): Found | null {
  const wanted = Number(dayText);
  const make = (year: number) => {
    const date = new Date(year, monthIndex, wanted);
    return date.getDate() === wanted && date.getMonth() === monthIndex ? date : null;
  };
  if (yearText) {
    const date = make(yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText));
    return date && { date };
  }
  const thisYear = make(now.getFullYear());
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (thisYear && thisYear >= today) return { date: thisYear };
  const nextYear = make(now.getFullYear() + 1);
  return nextYear && { date: nextYear };
}

function weekday(word: string, now: Date): Date {
  return addDays(now, (indexIn(DAYS, word) - now.getDay() + 7) % 7);
}

const amount = (word: string) => (/^\d/.test(word) ? Number(word) : /^an?$/i.test(word) ? 1 : NUMBERS.indexOf(word.toLowerCase()));

const DATE_RULES: Rule[] = [
  ['day after tomorrow', (_, now) => ({ date: addDays(now, 2) })],
  ['(?:today|tonight)', (_, now) => ({ date: now })],
  ['(?:tomorrow|tomorow|tmrw|tmr|tmw)', (_, now) => ({ date: addDays(now, 1) })],
  [`in ${number} days?(?: time)?`, ([n], now) => ({ date: addDays(now, amount(n)) })],
  [`in ${number} weeks?(?: time)?`, ([n], now) => ({ date: addWeeks(now, amount(n)) })],
  [`in ${number} (hours?|hrs?|minutes?|mins?)`, ([n, unit], now) => {
    const at = new Date(now.getTime() + amount(n) * (/^h/i.test(unit) ? 60 : 1) * 60_000);
    return { date: at, time: format(at, 'HH:mm') };
  }],
  // "next friday" is the one in next week, with weeks starting on Monday
  [`next ${day}`, ([word], now) => {
    const monday = startOfWeek(addWeeks(now, 1), { weekStartsOn: 1 });
    return { date: addDays(monday, (indexIn(DAYS, word) + 6) % 7) };
  }],
  ['next week', (_, now) => ({ date: addWeeks(now, 1) })],
  ['(\\d{4})-(\\d{1,2})-(\\d{1,2})', ([y, m, d], now) => dayOfMonth(d, Number(m) - 1, y, now)],
  ['(\\d{1,2})/(\\d{1,2})/(\\d{4}|\\d{2})', ([d, m, y], now) => dayOfMonth(d, Number(m) - 1, y, now)],
  ['(\\d{1,2})[-.](\\d{1,2})[-.](\\d{4}|\\d{2})', ([d, m, y], now) => dayOfMonth(d, Number(m) - 1, y, now)],
  ['(\\d{1,2})/(\\d{1,2})', ([d, m], now) => dayOfMonth(d, Number(m) - 1, undefined, now)],
  [`(\\d{1,2})(?:st|nd|rd|th)?(?: of)?[ -]?${month}(?:,? ?(\\d{4}))?`, ([d, m, y], now) => dayOfMonth(d, indexIn(MONTHS, m), y, now)],
  [`${month} (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?`, ([m, d, y], now) => dayOfMonth(d, indexIn(MONTHS, m), y, now)],
  [`${day}`, ([word], now) => ({ date: weekday(word, now) })],
];

const TIME_RULES: Rule[] = [
  ['(\\d{1,2})(?:[:.](\\d{2}))? ?([ap])\\.?m\\b\\.?', ([h, m, half]) => time(clockTime(h, m, half))],
  ['([01]?\\d|2[0-3]):([0-5]\\d)(?: ?(?:hrs|hours|h))?', ([h, m]) => time(clockTime(h, m, undefined))],
  ['(?:12 )?(?:noon|midday)', () => time('12:00')],
  ['(?:12 )?midnight', () => time('23:59')], // the end of that day, not its start
  ['(?:end of (?:the )?day|eod)', () => time('23:59')],
  // Without am or pm, only where nothing it could be counting follows. Work is due in the daytime.
  ['(?<=(?:at|by|before|till|until) )(\\d{1,2})(?=\\s*(?:$|[,;.)!-]|(?:in|on|with|for|and)\\b))', ([h]) => {
    const hour = Number(h);
    return hour < 1 || hour > 12 ? null : time(clockTime(h, undefined, hour < 7 || hour === 12 ? 'pm' : 'am'));
  }],
];

const PRIORITY: Rule = ['!(high|medium|med|low|[hml])', () => ({})];

interface Match {
  start: number;
  end: number;
  groups: string[];
}

function find(text: string, pattern: string): Match | null {
  const match = new RegExp(`(?<![\\w/.:-])${pattern}(?![\\w/]|[.:-]\\d)`, 'i').exec(text);
  return match && { start: match.index, end: match.index + match[0].length, groups: match.slice(1) };
}

function cut(text: string, { start, end }: Match): string {
  const lead = new RegExp(`(?:^|(?<=[\\s(]))${LEAD}$`, 'i').exec(text.slice(0, start));
  return `${text.slice(0, lead ? lead.index : start)} ${text.slice(end)}`;
}

function firstMatch(text: string, rules: Rule[], now: Date): { found: Found; match: Match } | null {
  for (const [pattern, read] of rules) {
    const match = find(text, pattern);
    const found = match && read(match.groups, now);
    if (match && found && (!found.date || isValid(found.date))) return { found, match };
  }
  return null;
}

const tidy = (text: string) =>
  text
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?)])/g, '$1')
    .replace(/^[\s,.;:–-]+|[\s,;:–-]+$/g, '')
    .replace(/([^.])\.$/, '$1')
    .trim();

export function parseQuickAdd(input: string, now: Date = new Date()): QuickAdd {
  let rest = input.replace(/[\u2018\u2019]/g, "'").replace(/\u00a0/g, ' ');
  const result: QuickAdd = { title: '' };

  const priority = find(rest, PRIORITY[0]);
  if (priority) {
    result.priority = { h: 'High', m: 'Medium', l: 'Low' }[priority.groups[0][0].toLowerCase()] as Priority;
    rest = cut(rest, priority);
  }
  if (/\b(?:exam|exams|viva|midterm|midsem|endsem|quiz)\b/i.test(rest)) result.kind = 'exam';

  let date: Date | undefined;
  const day = firstMatch(rest, DATE_RULES, now);
  if (day) {
    date = day.found.date;
    result.time = day.found.time;
    rest = cut(rest, day.match);
  }
  if (!result.time) {
    const clock = firstMatch(rest, TIME_RULES, now);
    if (clock) {
      result.time = clock.found.time;
      rest = cut(rest, clock.match);
    }
  }
  if (result.time && !date) date = result.time > format(now, 'HH:mm') ? now : addDays(now, 1);
  // The same weekday as today: today if there's still time, or else next week
  if (date && day && new RegExp(`^${LEAD}(?:${DAYS.join('|')})$`, 'i').test(input.slice(day.match.start, day.match.end))) {
    const isToday = format(date, 'yyyy-MM-dd') === format(now, 'yyyy-MM-dd');
    if (isToday && result.time && result.time <= format(now, 'HH:mm')) date = addDays(date, 7);
  }
  if (date) {
    result.date = format(date, 'yyyy-MM-dd');
    result.time ??= '23:59'; // hand-ins without a time usually count until the end of the day
  }
  result.title = tidy(rest);
  return result;
}

const TITLE_LENGTH = 80;

const HELLO = '(?:dear|hi|hello|hey|good (?:morning|afternoon|evening)|respected|greetings|attention)\\b';
const GREETING = new RegExp(`^${HELLO}`, 'i');
const OPENING = new RegExp(`^${HELLO}[^,!:.\\n]{0,40}[,!:]\\s*(?=\\S)`, 'i'); // "Dear students, ..."
const WORK = /\b(?:submit|submission|assignment|homework|record|report|project|essay|worksheet|exam|test|quiz|viva|deadline|due)\b/i;

// What a message copied from WhatsApp puts in front: [27/12/26, 10:05 AM] Name:
const COPIED_FROM = /^\[[^\]\n]{5,30}\] [^:\n]{1,40}: /gm;

// A shared message: the sentence about the work becomes the title, the whole text the notes
export function parseShared(text: string, now: Date = new Date()): QuickAdd & { description: string } {
  const message = text.trim();
  const clean = message.replace(COPIED_FROM, '').replace(/(^|\s)[*_~]+|[*_~]+(?=\s|$|[.,!?:;])/g, '$1');
  const sentences = clean
    .split(/\n|(?<=[\w)][.!?])(?<!\b(?:Dr|Mr|Mrs|Ms|Prof|No)\.)\s+(?=[A-Z])/)
    .map((line) => line.replace(OPENING, ''))
    .map((sentence) => ({ sentence, read: parseQuickAdd(sentence, now) }))
    .filter(({ read }) => read.title);
  const score = ({ sentence, read }: (typeof sentences)[number]) =>
    (read.date ? 3 : 0) + (WORK.test(sentence) ? 2 : 0) - (GREETING.test(sentence) ? 3 : 0);
  const best = sentences.reduce((a, b) => (score(b) > score(a) ? b : a), sentences[0]);

  const { title: _, ...fields } = best?.read.date ? best.read : parseQuickAdd(clean.replace(/\s*\n\s*/g, ' . '), now);
  let title = (best?.read.title ?? '').replace(/^(?:kindly|please|pls|plz)\s+/i, '');
  title = title.charAt(0).toUpperCase() + title.slice(1);
  if (title.length > TITLE_LENGTH) title = `${title.slice(0, TITLE_LENGTH).replace(/\s+\S*$/, '')}...`;
  // A short message is fully covered by the title and the fields
  const covered = sentences.length === 1 && message.length <= TITLE_LENGTH && !/https?:|www\./.test(message);
  return { ...fields, title, description: covered ? '' : message };
}
