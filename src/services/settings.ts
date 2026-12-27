// Times are HH:mm in the phone's own timezone
export interface Settings {
  quietOn: boolean;
  quietStart: string;
  quietEnd: string;
  summaryOn: boolean;
  summaryTime: string;
}

export const DEFAULT_SETTINGS: Settings = {
  quietOn: true,
  quietStart: '22:30',
  quietEnd: '07:00',
  summaryOn: true,
  summaryTime: '08:00',
};
