export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';

export type TaskPriority = 'high' | 'normal' | 'low';

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Task {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  scheduledDate: string; // YYYY-MM-DD or ''
  startHour?: number; // 6..23.5 (e.g., 9.5 = 09:30)
  durationHours?: number; // 0.5..8
  assignee: string;
  blockerNote?: string;
  notes?: string;
  subtasks?: Subtask[];
  /** Minutes before startHour to alert: undefined = default, -1 = off, 0 = on time, 15/30/60 = lead minutes */
  reminderMinutesBefore?: number;
}

export interface ProjectMilestone {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  done?: boolean;
}

export type BlueprintCategory = 'revision' | 'modeling' | 'rendering' | 'general';

export type BlueprintMarkerKind = 'pin' | 'zone' | 'camera';

export type BlueprintFileRole = 'drawing' | 'model' | 'render' | 'other';

export interface BlueprintFileRef {
  id: string;
  name: string;
  role: BlueprintFileRole;
  version?: string;
  changed?: boolean;
  note?: string;
}

export interface BlueprintSheet {
  id: string;
  name: string;
  assetId: string;
  mimeType: string;
  fileName: string;
  pageCount: number;
  revision: number;
  updatedAt: string; // YYYY-MM-DD
}

export interface BlueprintAnnotation {
  id: string;
  sheetId: string;
  pageIndex: number; // 1-based page number
  kind: BlueprintMarkerKind;
  category: BlueprintCategory;
  label: string;
  taskId?: string;
  x: number; // 0..100 (% of width)
  y: number; // 0..100 (% of height)
  width?: number; // 0..100 (% for zone)
  height?: number; // 0..100 (% for zone)
  angle?: number; // 0..360 deg (for camera view direction)
  fov?: number; // 30..120 deg (for camera cone spread)
  note?: string;
  fileRefs?: string[]; // linked BlueprintFileRef IDs
}

export interface Project {
  id: string;
  code: string; // e.g., "01", "02"
  name: string;
  currentStage: string; // 当前阶段
  nextMilestone: string; // 下一节点
  nextMilestoneDate: string; // YYYY-MM-DD
  milestones?: ProjectMilestone[]; // 多阶段里程碑节点
  keyBlocker: string; // 重要卡点 (empty string if none)
  owner: string;
  summary: string;
  swatchShade: 0 | 1 | 2 | 3 | 4; // Monochrome tonal paper gradation
  archived?: boolean;
  tasks: Task[];
  blueprints?: BlueprintSheet[];
  blueprintAnnotations?: BlueprintAnnotation[];
  fileRefs?: BlueprintFileRef[];
}

export type RightPlaneMode = 'schedule' | 'blueprint';

export type ScheduleViewMode = 'day' | 'week' | 'month';

export type ScheduleScopeFilter = 'all' | 'active_project' | 'blocked_only' | 'milestones';

export type ThemeMode = 'light' | 'dark' | 'system';

export type UiStyle = 'macos' | 'instrument' | 'helix';

export interface AppSettings {
  theme: ThemeMode;
  uiStyle?: UiStyle;
  defaultScheduleView: ScheduleViewMode;
  compactIndex: boolean;
  schedulingMode?: boolean;
  pinExpandedToTop?: boolean;
}

export interface ToastNotice {
  id: number;
  message: string;
  canUndo?: boolean;
}

export type ReminderKind = 'task' | 'milestone' | 'digest' | 'overdue' | 'test';

export interface ReminderPreferences {
  enabled: boolean;
  desktopNotifications: boolean;
  defaultLeadMinutes: number; // 0 | 5 | 15 | 30 | 60
  milestoneAlert: boolean;
  morningDigest: boolean;
  morningHour: number; // 7..11
  soundEnabled: boolean;
  dndEnabled: boolean;
  dndStartHour: number; // 0..23
  dndEndHour: number; // 0..23
}

export interface ActiveReminderPopup {
  id: string;
  dedupeKey: string;
  kind: ReminderKind;
  projectId?: string;
  projectCode?: string;
  projectName?: string;
  taskId?: string;
  title: string;
  subtitle?: string;
  timeLabel: string; // e.g., "14:00 · 15分钟后" or "明天截止"
  urgent?: boolean;
  firedAt: number;
  subtaskProgress?: string; // e.g., "2/4"
}

export interface UpcomingReminderItem {
  id: string;
  kind: 'task' | 'milestone';
  projectId: string;
  projectCode: string;
  projectName: string;
  taskId?: string;
  title: string;
  triggerTimeLabel: string; // HH:MM or date
  eventTimeLabel: string;
  triggerTimestamp: number;
  urgent?: boolean;
}

