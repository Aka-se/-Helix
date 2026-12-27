import {
  ActiveReminderPopup,
  Project,
  ReminderPreferences,
  Task,
  UpcomingReminderItem,
} from '../types';
import { addDays, formatHourSlot, formatShortDate, parseISODate } from './date';
import { getProjectMilestones } from './milestones';

const PREFS_KEY = 'helix_reminder_prefs_v1';
const FIRED_KEY = 'helix_reminder_fired_v1';
const SNOOZE_KEY = 'helix_reminder_snoozes_v1';

export const DEFAULT_REMINDER_PREFERENCES: ReminderPreferences = {
  enabled: true,
  desktopNotifications: true,
  defaultLeadMinutes: 15,
  milestoneAlert: true,
  morningDigest: true,
  morningHour: 9,
  soundEnabled: true,
  dndEnabled: false,
  dndStartHour: 22,
  dndEndHour: 8,
};

export interface SnoozedReminderEntry {
  id: string;
  snoozeUntil: number;
  popup: Omit<ActiveReminderPopup, 'id' | 'firedAt'>;
}

export function loadReminderPreferences(): ReminderPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_REMINDER_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<ReminderPreferences>;
    return {
      ...DEFAULT_REMINDER_PREFERENCES,
      ...parsed,
    };
  } catch {
    return DEFAULT_REMINDER_PREFERENCES;
  }
}

export function saveReminderPreferences(prefs: ReminderPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function loadFiredMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(FIRED_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    const cutoff = Date.now() - 48 * 60 * 60 * 1000;
    const pruned: Record<string, number> = {};
    for (const [k, ts] of Object.entries(parsed)) {
      if (typeof ts === 'number' && ts >= cutoff) {
        pruned[k] = ts;
      }
    }
    return pruned;
  } catch {
    return {};
  }
}

function saveFiredMap(map: Record<string, number>): void {
  try {
    localStorage.setItem(FIRED_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

export function markReminderFired(dedupeKey: string): void {
  const map = loadFiredMap();
  map[dedupeKey] = Date.now();
  saveFiredMap(map);
}

export function loadSnoozes(): SnoozedReminderEntry[] {
  try {
    const raw = localStorage.getItem(SNOOZE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SnoozedReminderEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSnoozes(entries: SnoozedReminderEntry[]): void {
  try {
    localStorage.setItem(SNOOZE_KEY, JSON.stringify(entries.slice(0, 40)));
  } catch {
    // Ignore
  }
}

export function scheduleReminderSnooze(
  popup: ActiveReminderPopup,
  minutesFromNow: number
): number {
  const snoozeUntil = Date.now() + minutesFromNow * 60 * 1000;
  const entries = loadSnoozes().filter((e) => e.popup.dedupeKey !== popup.dedupeKey);
  entries.push({
    id: `snz_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    snoozeUntil,
    popup: {
      dedupeKey: popup.dedupeKey,
      kind: popup.kind,
      projectId: popup.projectId,
      projectCode: popup.projectCode,
      projectName: popup.projectName,
      taskId: popup.taskId,
      title: popup.title,
      subtitle: popup.subtitle,
      timeLabel: `延后提醒 · ${formatClock(new Date(snoozeUntil))}`,
      urgent: popup.urgent,
      subtaskProgress: popup.subtaskProgress,
    },
  });
  saveSnoozes(entries);
  return snoozeUntil;
}

export function scheduleReminderTomorrowMorning(
  popup: ActiveReminderPopup,
  morningHour = 9
): number {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(morningHour, 0, 0, 0);
  const snoozeUntil = tomorrow.getTime();
  const entries = loadSnoozes().filter((e) => e.popup.dedupeKey !== popup.dedupeKey);
  entries.push({
    id: `snz_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    snoozeUntil,
    popup: {
      dedupeKey: popup.dedupeKey,
      kind: popup.kind,
      projectId: popup.projectId,
      projectCode: popup.projectCode,
      projectName: popup.projectName,
      taskId: popup.taskId,
      title: popup.title,
      subtitle: popup.subtitle,
      timeLabel: `次日提醒 · ${String(morningHour).padStart(2, '0')}:00`,
      urgent: popup.urgent,
      subtaskProgress: popup.subtaskProgress,
    },
  });
  saveSnoozes(entries);
  return snoozeUntil;
}

export function clearSnoozeForTask(taskId: string): void {
  const entries = loadSnoozes().filter((e) => e.popup.taskId !== taskId);
  saveSnoozes(entries);
}

export function isInQuietHours(prefs: ReminderPreferences, now = new Date()): boolean {
  if (prefs.dndEnabled) return true;
  const h = now.getHours();
  const start = prefs.dndStartHour;
  const end = prefs.dndEndHour;
  if (start === end) return false;
  if (start > end) {
    // Overnight quiet window, e.g. 22:00 -> 08:00
    return h >= start || h < end;
  }
  return h >= start && h < end;
}

export function getNotificationPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestDesktopNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission;
  }
}

function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(
    2,
    '0'
  )}`;
}

function buildDateTimestamp(isoDate: string, hourFloat: number): number {
  const d = parseISODate(isoDate);
  const wholeHours = Math.floor(hourFloat);
  const minutes = Math.round((hourFloat - wholeHours) * 60);
  d.setHours(wholeHours, minutes, 0, 0);
  return d.getTime();
}

function getSubtaskProgressLabel(task: Task): string | undefined {
  if (!task.subtasks || task.subtasks.length === 0) return undefined;
  const done = task.subtasks.filter((s) => s.done).length;
  return `${done}/${task.subtasks.length}`;
}

/**
 * Evaluate due reminders (scheduled tasks, snoozed items, approaching milestones, morning digest)
 * within a safe catch-up window so sleeping laptops don't miss alerts and old items don't spam.
 */
export function evaluateDueReminders(
  projects: Project[],
  prefs: ReminderPreferences,
  todayIso: string,
  now = new Date()
): ActiveReminderPopup[] {
  if (!prefs.enabled) return [];
  if (isInQuietHours(prefs, now)) return [];

  const nowMs = now.getTime();
  const firedMap = loadFiredMap();
  const due: ActiveReminderPopup[] = [];
  const activeProjects = projects.filter((p) => !p.archived);

  // 1. Check due snoozed reminders first
  const snoozes = loadSnoozes();
  const remainingSnoozes: SnoozedReminderEntry[] = [];
  let snoozesChanged = false;

  for (const entry of snoozes) {
    if (entry.snoozeUntil <= nowMs) {
      snoozesChanged = true;
      // Skip if the underlying task was already completed
      if (entry.popup.projectId && entry.popup.taskId) {
        const proj = projects.find((p) => p.id === entry.popup.projectId);
        const task = proj?.tasks.find((t) => t.id === entry.popup.taskId);
        if (!task || task.status === 'done') continue;
      }
      due.push({
        ...entry.popup,
        id: `rem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        firedAt: nowMs,
      });
    } else {
      remainingSnoozes.push(entry);
    }
  }
  if (snoozesChanged) {
    saveSnoozes(remainingSnoozes);
  }

  // 2. Scheduled timed tasks for today (catch-up window: 25 min past trigger time)
  const CATCH_UP_WINDOW_MS = 25 * 60 * 1000;
  for (const proj of activeProjects) {
    for (const task of proj.tasks) {
      if (task.status === 'done') continue;
      if (task.scheduledDate !== todayIso) continue;
      if (task.startHour === undefined) continue;

      const leadMin =
        task.reminderMinutesBefore !== undefined
          ? task.reminderMinutesBefore
          : prefs.defaultLeadMinutes;
      if (leadMin < 0) continue; // Explicitly disabled on this task

      const startMs = buildDateTimestamp(todayIso, task.startHour);
      const triggerMs = startMs - leadMin * 60 * 1000;
      const dedupeKey = `task:${task.id}:${todayIso}:${task.startHour}:${leadMin}`;

      if (firedMap[dedupeKey]) continue;
      if (nowMs >= triggerMs && nowMs <= startMs + CATCH_UP_WINDOW_MS) {
        const minsUntilStart = Math.round((startMs - nowMs) / 60000);
        const startStr = formatHourSlot(task.startHour);
        const timeLabel =
          minsUntilStart > 1
            ? `${startStr} · ${minsUntilStart} 分钟后`
            : minsUntilStart >= -1
            ? `${startStr} · 即将开始`
            : `${startStr} · 已开始 ${Math.abs(minsUntilStart)} 分钟`;

        due.push({
          id: `rem_${Date.now().toString(36)}_${task.id}`,
          dedupeKey,
          kind: 'task',
          projectId: proj.id,
          projectCode: proj.code,
          projectName: proj.name,
          taskId: task.id,
          title: task.title,
          subtitle:
            task.status === 'blocked' && task.blockerNote
              ? `卡点：${task.blockerNote}`
              : task.assignee
              ? `负责人 · ${task.assignee}`
              : undefined,
          timeLabel,
          urgent: task.status === 'blocked' || task.priority === 'high',
          firedAt: nowMs,
          subtaskProgress: getSubtaskProgressLabel(task),
        });
        firedMap[dedupeKey] = nowMs;
      }
    }
  }

  // 3. Approaching milestones (today or tomorrow) at morningHour (within 4h morning window)
  const morningMs = buildDateTimestamp(todayIso, prefs.morningHour);
  const inMorningWindow = nowMs >= morningMs && nowMs <= morningMs + 4 * 60 * 60 * 1000;

  if (prefs.milestoneAlert && inMorningWindow) {
    const tomorrowIso = addDays(todayIso, 1);
    for (const proj of activeProjects) {
      const milestones = getProjectMilestones(proj);
      for (const ms of milestones) {
        if (ms.done || !ms.date) continue;
        if (ms.date !== todayIso && ms.date !== tomorrowIso) continue;
        const isToday = ms.date === todayIso;
        const dedupeKey = `ms:${proj.id}:${ms.id}:${todayIso}`;
        if (firedMap[dedupeKey]) continue;

        due.push({
          id: `rem_ms_${proj.id}_${ms.id}`,
          dedupeKey,
          kind: 'milestone',
          projectId: proj.id,
          projectCode: proj.code,
          projectName: proj.name,
          title: ms.title,
          subtitle: proj.keyBlocker ? `当前卡点：${proj.keyBlocker}` : `${proj.currentStage || '里程碑节点'}`,
          timeLabel: isToday ? '今日截止 · 关键节点' : `明天截止 · ${formatShortDate(ms.date)}`,
          urgent: isToday,
          firedAt: nowMs,
        });
        firedMap[dedupeKey] = nowMs;
      }
    }
  }

  // 4. Morning daily digest (once per day during morning window)
  if (prefs.morningDigest && inMorningWindow) {
    const digestKey = `digest:${todayIso}`;
    if (!firedMap[digestKey]) {
      let todayTasks = 0;
      let blockedCount = 0;
      let overdueCount = 0;

      for (const proj of activeProjects) {
        for (const t of proj.tasks) {
          if (t.status === 'done') continue;
          if (t.scheduledDate === todayIso) todayTasks += 1;
          if (t.status === 'blocked') blockedCount += 1;
          if (t.scheduledDate && t.scheduledDate < todayIso) overdueCount += 1;
        }
      }

      if (todayTasks > 0 || blockedCount > 0 || overdueCount > 0) {
        const parts: string[] = [];
        if (todayTasks > 0) parts.push(`今日排期 ${todayTasks} 项`);
        if (blockedCount > 0) parts.push(`阻塞卡点 ${blockedCount} 项`);
        if (overdueCount > 0) parts.push(`延期未完 ${overdueCount} 项`);

        due.push({
          id: `rem_digest_${todayIso}`,
          dedupeKey: digestKey,
          kind: 'digest',
          title: '今日工作台提醒汇总',
          subtitle: parts.join(' · '),
          timeLabel: `${formatShortDate(todayIso)} · 晨间简报`,
          urgent: blockedCount > 0 || overdueCount > 0,
          firedAt: nowMs,
        });
        firedMap[digestKey] = nowMs;
      }
    }
  }

  if (due.length > 0) {
    saveFiredMap(firedMap);
  }

  return due;
}

/**
 * Compute upcoming reminders for today & tomorrow to display inside the Reminder Center Popover.
 */
export function getUpcomingReminders(
  projects: Project[],
  prefs: ReminderPreferences,
  todayIso: string,
  now = new Date()
): UpcomingReminderItem[] {
  const items: UpcomingReminderItem[] = [];
  const nowMs = now.getTime();
  const tomorrowIso = addDays(todayIso, 1);
  const activeProjects = projects.filter((p) => !p.archived);

  for (const proj of activeProjects) {
    for (const task of proj.tasks) {
      if (task.status === 'done') continue;
      if (task.scheduledDate !== todayIso && task.scheduledDate !== tomorrowIso) continue;
      if (task.startHour === undefined) continue;

      const leadMin =
        task.reminderMinutesBefore !== undefined
          ? task.reminderMinutesBefore
          : prefs.defaultLeadMinutes;
      if (leadMin < 0) continue;

      const startMs = buildDateTimestamp(task.scheduledDate, task.startHour);
      const triggerMs = startMs - leadMin * 60 * 1000;
      if (startMs < nowMs - 15 * 60 * 1000) continue;

      const triggerDate = new Date(triggerMs);
      items.push({
        id: `up_t_${task.id}`,
        kind: 'task',
        projectId: proj.id,
        projectCode: proj.code,
        projectName: proj.name,
        taskId: task.id,
        title: task.title,
        triggerTimeLabel:
          task.scheduledDate === todayIso
            ? formatClock(triggerDate)
            : `明日 ${formatClock(triggerDate)}`,
        eventTimeLabel: formatHourSlot(task.startHour),
        triggerTimestamp: triggerMs,
        urgent: task.status === 'blocked' || task.priority === 'high',
      });
    }

    if (prefs.milestoneAlert) {
      for (const ms of getProjectMilestones(proj)) {
        if (ms.done || !ms.date) continue;
        if (ms.date < todayIso || ms.date > addDays(todayIso, 3)) continue;
        const ts = buildDateTimestamp(ms.date, prefs.morningHour);
        items.push({
          id: `up_m_${proj.id}_${ms.id}`,
          kind: 'milestone',
          projectId: proj.id,
          projectCode: proj.code,
          projectName: proj.name,
          title: ms.title,
          triggerTimeLabel: ms.date === todayIso ? '今日节点' : formatShortDate(ms.date),
          eventTimeLabel: '里程碑',
          triggerTimestamp: ts,
          urgent: ms.date === todayIso,
        });
      }
    }
  }

  return items.sort((a, b) => a.triggerTimestamp - b.triggerTimestamp).slice(0, 10);
}

/**
 * Fire a native OS Desktop Notification (appears outside the browser even when working in CAD/Rhino).
 */
export async function fireDesktopNotification(
  popup: ActiveReminderPopup,
  onClick?: () => void
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;

  const heading = popup.projectName
    ? `${popup.projectCode ? `${popup.projectCode} · ` : ''}${popup.projectName}`
    : 'Helix 桌面提醒';

  const bodyLines = [popup.title];
  if (popup.timeLabel) bodyLines.push(popup.timeLabel);
  if (popup.subtitle) bodyLines.push(popup.subtitle);
  const body = bodyLines.join('\n');

  try {
    const notification = new Notification(heading, {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: popup.dedupeKey,
      silent: true, // Helix plays its own calibrated chime when soundEnabled is true
    });
    notification.onclick = () => {
      window.focus();
      onClick?.();
      notification.close();
    };
    return true;
  } catch {
    // Mobile/PWA fallback via active Service Worker registration
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg?.showNotification) {
        await reg.showNotification(heading, {
          body,
          icon: '/pwa-192x192.png',
          tag: popup.dedupeKey,
        });
        return true;
      }
    } catch {
      // Ignore fallback error
    }
    return false;
  }
}

/**
 * Play a subtle, warm two-note studio chime using Web Audio API (no external audio assets needed).
 */
export function playReminderChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, startOffset: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);

      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(peakGain, now + startOffset + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    // Calm studio interval: F5 -> C6 (soft tactile wooden bell feel)
    playNote(698.46, 0, 0.28, 0.06);
    playNote(1046.5, 0.11, 0.42, 0.045);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 800);
  } catch {
    // Ignore autoplay restriction or unsupported AudioContext
  }
}

export function createSampleTestReminder(projects: Project[]): ActiveReminderPopup {
  const activeProj = projects.find((p) => !p.archived) ?? projects[0];
  const sampleTask =
    activeProj?.tasks.find((t) => t.status !== 'done') ?? activeProj?.tasks[0];

  return {
    id: `rem_test_${Date.now().toString(36)}`,
    dedupeKey: `test:${Date.now()}`,
    kind: 'test',
    projectId: activeProj?.id,
    projectCode: activeProj?.code || '01',
    projectName: activeProj?.name || '示例项目档案',
    taskId: sampleTask?.id,
    title: sampleTask?.title || '核对西入口退线底图并输出汇报视图',
    subtitle: sampleTask?.assignee ? `负责人 · ${sampleTask.assignee}` : '可直接勾选完成、延后或定位查看',
    timeLabel: '即将开始 · 桌面弹窗预览',
    urgent: sampleTask?.status === 'blocked' || sampleTask?.priority === 'high',
    firedAt: Date.now(),
    subtaskProgress: sampleTask ? getSubtaskProgressLabel(sampleTask) : undefined,
  };
}
