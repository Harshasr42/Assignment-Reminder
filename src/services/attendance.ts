export interface Attendance {
  attended: number;
  held: number;
}

const count = (value: unknown) => (Number.isInteger(value) && (value as number) >= 0 ? (value as number) : 0);

export function readAttendance(value: unknown): Record<string, Attendance> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, any>)
      .filter(([subject, entry]) => subject && entry && typeof entry === 'object')
      .map(([subject, entry]) => {
        const held = count(entry.held);
        return [subject, { attended: Math.min(count(entry.attended), held), held }];
      })
  );
}

// Whole numbers only, so 75% of 4 classes is exactly 3
const reaches = (attended: number, held: number, goal: number) => attended * 100 >= goal * held;

// How many more classes can be missed while staying at the goal
export const canMiss = ({ attended, held }: Attendance, goal: number): number =>
  Math.max(0, Math.floor((attended * 100) / goal) - held);

// How many classes in a row bring it back to the goal. Null if that's no longer possible.
export function mustAttend({ attended, held }: Attendance, goal: number): number | null {
  if (reaches(attended, held, goal)) return 0;
  return goal >= 100 ? null : Math.ceil((goal * held - 100 * attended) / (100 - goal));
}

export const percent = ({ attended, held }: Attendance) => (held ? Math.floor((attended * 100) / held) : null);
