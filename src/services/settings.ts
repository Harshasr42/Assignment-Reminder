// Times are HH:mm in the phone's own timezone
export interface Settings {
  quietOn: boolean;
  quietStart: string;
  quietEnd: string;
  summaryOn: boolean;
  summaryTime: string;
  eveningOn: boolean;
  eveningTime: string;
  weeklyOn: boolean;
  classesOn: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  quietOn: true,
  quietStart: '22:30',
  quietEnd: '07:00',
  summaryOn: true,
  summaryTime: '08:00',
  eveningOn: true,
  eveningTime: '19:30',
  weeklyOn: true,
  classesOn: false,
};

const isTime = (value: unknown) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

// Fills in what an older or damaged record lacks
export function readSettings(value: unknown): Settings {
  const saved = (value ?? {}) as Record<string, unknown>;
  const result: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const [key, normal] of Object.entries(DEFAULT_SETTINGS)) {
    const ok = typeof normal === 'string' ? isTime(saved[key]) : typeof saved[key] === typeof normal;
    if (ok) result[key] = saved[key];
  }
  return result as unknown as Settings;
}
