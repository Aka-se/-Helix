export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';

export type TaskPriority = 'high' | 'normal' | 'low';

export interface Task {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  scheduledDate: string; // YYYY-MM-DD or ''
  startHour?: number; // 8..19 (e.g., 9.5 = 09:30)
  durationHours?: number; // 0.5..4
  assignee: string;
  blockerNote?: string;
  notes?: string;
}

export interface Project {
  id: string;
  code: string; // e.g., "01", "02"
  name: string;
  currentStage: string; // 当前阶段
  nextMilestone: string; // 下一节点
  nextMilestoneDate: string; // YYYY-MM-DD
  keyBlocker: string; // 重要卡点 (empty string if none)
  owner: string;
  summary: string;
  swatchShade: 0 | 1 | 2 | 3 | 4; // Monochrome tonal paper gradation
  tasks: Task[];
}

export type ScheduleViewMode = 'day' | 'week';

export type ScheduleScopeFilter = 'all' | 'active_project' | 'blocked_only' | 'milestones';

export type ThemeMode = 'light' | 'dark';

export interface AppSettings {
  theme: ThemeMode;
  defaultScheduleView: ScheduleViewMode;
  compactIndex: boolean;
}
