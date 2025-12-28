
export interface SubTask {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  estimatedTime?: string;
  dependencies?: string[]; // Array of task IDs that must be completed first
}

export interface ProjectSpec {
  id: string;
  title: string;
  objective: string;
  specs: string;
  tasks: SubTask[];
  status: 'draft' | 'active' | 'completed';
  visualUrl?: string;
  createdAt: number;
  dueDate?: string; // YYYY-MM-DD format
}

export enum AppSection {
  DASHBOARD = 'DASHBOARD',
  EDITOR = 'EDITOR',
  VOICE_COMMAND = 'VOICE_COMMAND',
  INSIGHTS = 'INSIGHTS'
}
