export type Priority = 'Low' | 'Medium' | 'High';
export type Status = 'Pending' | 'Completed' | 'Overdue';

export interface Assignment {
  id: string;
  user_id: string;
  title: string;
  description: string;
  subject: string;
  priority: Priority;
  deadline: string;
  status: Status;
  created_at: string;
  updated_at?: string;
}

export interface Stats {
  total: number;
  completed: number;
  overdue: number;
  dueToday: number;
  dueThisWeek: number;
  streak: number;
}
