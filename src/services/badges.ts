export interface Badge {
  id: string;
  of: 'tasks' | 'streak';
  need: number;
  name: string;
}

export const BADGES: Badge[] = [
  ...[5, 10, 25, 50, 100].map((need): Badge => ({ id: `tasks-${need}`, of: 'tasks', need, name: `${need} tasks` })),
  ...[3, 7, 14, 30].map((need): Badge => ({ id: `streak-${need}`, of: 'streak', need, name: `${need} day streak` })),
];

export const newBadges = (earned: Record<string, string>, done: number, streak: number): Badge[] =>
  BADGES.filter(({ id, of, need }) => !earned[id] && (of === 'tasks' ? done : streak) >= need);
