import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Compass, FileText, FolderKanban, Settings, Undo2 } from 'lucide-react';
import { ContextMenu, ContextMenuItem } from './components/ArchivalControls';
import { BlueprintPlane } from './components/BlueprintPlane';
import { CloudAccountProps } from './components/CloudAccountControl';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { DailyReportModal } from './components/DailyReportModal';
import { LeftWorkspace } from './components/LeftWorkspace';
import { NewProjectModal } from './components/NewProjectModal';
import { OfflineIndicator } from './components/PWAInstallControl';
import { NEXT_PRIORITY } from './components/PriorityIcon';
import { ReminderPopupStack } from './components/ReminderPopupStack';
import { SchedulePlane } from './components/SchedulePlane';
import { SettingsModal } from './components/SettingsModal';
import { TaskEditorModal } from './components/TaskEditorModal';
import { createSeedProjects } from './data/seedProjects';
import { markLocalArchiveEdited, useCloudSync } from './hooks/useCloudSync';
import {
  ActiveReminderPopup,
  AppSettings,
  Project,
  ReminderPreferences,
  RightPlaneMode,
  ScheduleScopeFilter,
  ScheduleViewMode,
  Task,
  TaskStatus,
  ToastNotice,
  UiStyle,
  UpcomingReminderItem,
} from './types';
import {
  SafetySnapshot,
  loadSafetySnapshot,
  mergeProjectArchives,
  saveSafetySnapshot,
} from './utils/cloudSync';
import {
  addDays,
  addMonths,
  formatShortDate,
  getCurrentHourFloat,
  getNextMondayISO,
  getNextProjectCode,
  getTodayISO,
} from './utils/date';
import { getProjectMilestones, rescheduleProjectMilestone } from './utils/milestones';
import {
  clearSnoozeForTask,
  createSampleTestReminder,
  evaluateDueReminders,
  fireDesktopNotification,
  getUpcomingReminders,
  loadReminderPreferences,
  playReminderChime,
  saveReminderPreferences,
  scheduleReminderSnooze,
  scheduleReminderTomorrowMorning,
} from './utils/reminders';
import { getDesktopBridge, isDesktopApp } from './utils/desktopBridge';

const STORAGE_PROJECTS_KEY = 'helix_archive_projects_v3';
const STORAGE_SETTINGS_KEY = 'helix_archive_settings_v2';
const STORAGE_SPLIT_KEY = 'helix_archive_split_v1';

const DEFAULT_SPLIT_PERCENT = 40;
const MAX_UNDO_HISTORY = 30;

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  uiStyle: 'macos',
  defaultScheduleView: 'week',
  compactIndex: false,
  schedulingMode: false,
};

function loadInitialProjects(): Project[] {
  try {
    const raw = localStorage.getItem(STORAGE_PROJECTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Ignore malformed storage
  }
  return createSeedProjects(getTodayISO());
}

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (raw) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    }
  } catch {
    // Ignore malformed storage
  }
  return DEFAULT_SETTINGS;
}

function loadInitialSplit(): number {
  try {
    const raw = localStorage.getItem(STORAGE_SPLIT_KEY);
    if (raw) {
      const n = Number(raw);
      if (Number.isFinite(n) && n >= 26 && n <= 72) return n;
    }
  } catch {
    // Ignore
  }
  return DEFAULT_SPLIT_PERCENT;
}

interface ActiveContextMenu {
  x: number;
  y: number;
  title: string;
  items: ContextMenuItem[];
}

export default function App() {
  const [projects, setProjects] = useState<Project[]>(loadInitialProjects);
  const [historyPast, setHistoryPast] = useState<Project[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<Project[][]>([]);
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [leftWidthPercent, setLeftWidthPercent] = useState<number>(loadInitialSplit);
  const [isResizing, setIsResizing] = useState(false);
  const [isScrubbingDial, setIsScrubbingDial] = useState(false);
  const [isDividerTracking, setIsDividerTracking] = useState(false);
  const [hoveredTickId, setHoveredTickId] = useState<string | null>(null);
  const [leftScrollProgress, setLeftScrollProgress] = useState(0);
  const [isLeftScrollable, setIsLeftScrollable] = useState(false);

  // Real-time system clock (refreshes every 60s and on window focus)
  const [todayIso, setTodayIso] = useState<string>(getTodayISO);
  const [currentHour, setCurrentHour] = useState<number>(getCurrentHourFloat);

  const containerRef = useRef<HTMLDivElement>(null);
  const leftScrollRef = useRef<HTMLDivElement>(null);
  const dialTrackRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const activeProjectsRef = useRef<Project[]>([]);
  const dividerDragRef = useRef<{
    startX: number;
    startY: number;
    mode: 'pending' | 'scrub' | 'resize';
    fromDial: boolean;
    pendingProjectId: string | null;
    pendingIndex: number;
  } | null>(null);

  const [expandedProjectIds, setExpandedProjectIds] = useState<string[]>([]);
  const [focusedProjectId, setFocusedProjectId] = useState<string | null>(
    () => loadInitialProjects().find((p) => !p.archived)?.id ?? null
  );
  const [hoveredProjectId, setHoveredProjectId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  // Responsive half-screen & mobile viewport tracking
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [mobilePane, setMobilePane] = useState<'projects' | 'schedule' | 'blueprint'>('projects');
  const isCompactLayout = viewportWidth < 900;

  // Right-side plane mode: Schedule | Spatial Blueprint
  const [rightPlaneMode, setRightPlaneMode] = useState<RightPlaneMode>('schedule');
  const [blueprintProjectId, setBlueprintProjectId] = useState<string | null>(
    () => loadInitialProjects().find((p) => !p.archived)?.id ?? null
  );

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Right-side independent Schedule Plane state (default to 'day' on phone viewports)
  const [scheduleViewMode, setScheduleViewMode] = useState<ScheduleViewMode>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      return 'day';
    }
    return loadInitialSettings().defaultScheduleView;
  });
  const [selectedDate, setSelectedDate] = useState<string>(getTodayISO);
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleScopeFilter>('all');
  const [showBacklogTray, setShowBacklogTray] = useState(false);
  const [jumpTodayNonce, setJumpTodayNonce] = useState(0);
  const [locateRequest, setLocateRequest] = useState<{
    projectId: string;
    taskId?: string;
    nonce: number;
  } | null>(null);

  // Modals, Command Palette, Context Menu & Toast
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showDailyReport, setShowDailyReport] = useState(false);
  const [contextMenu, setContextMenu] = useState<ActiveContextMenu | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [taskModalState, setTaskModalState] = useState<{
    projectId: string;
    task: Task | null;
    defaultDate?: string;
    defaultStartHour?: number;
  } | null>(null);

  // Desktop Todo Reminder Preferences & Active Floating Popups
  const [reminderPrefs, setReminderPrefs] = useState<ReminderPreferences>(loadReminderPreferences);
  const [activeReminders, setActiveReminders] = useState<ActiveReminderPopup[]>([]);

  const handleUpdateReminderPrefs = useCallback((next: ReminderPreferences) => {
    setReminderPrefs(next);
    saveReminderPreferences(next);
  }, []);

  const showToast = useCallback((message: string, canUndo = false) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message, canUndo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Live clock tick
  useEffect(() => {
    const syncClock = () => {
      const nextToday = getTodayISO();
      setTodayIso((prev) => (prev === nextToday ? prev : nextToday));
      setCurrentHour(getCurrentHourFloat());
    };
    const interval = window.setInterval(syncClock, 60_000);
    window.addEventListener('focus', syncClock);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', syncClock);
    };
  }, []);

  const [safetySnapshot, setSafetySnapshot] = useState<SafetySnapshot | null>(loadSafetySnapshot);

  const handleApplyRemoteProjects = useCallback((next: Project[]) => {
    setProjects(next);
  }, []);

  const handleApplyRemoteSettings = useCallback((partial: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const handleCloudNotify = useCallback(
    (msg: string) => {
      showToast(msg, false);
    },
    [showToast]
  );

  const cloudSync = useCloudSync({
    projects,
    settings,
    onApplyRemoteProjects: handleApplyRemoteProjects,
    onApplyRemoteSettings: handleApplyRemoteSettings,
    onNotify: handleCloudNotify,
  });

  const pushProjectDiffRef = useRef(cloudSync.pushProjectDiff);
  pushProjectDiffRef.current = cloudSync.pushProjectDiff;

  const pushSettingsChangeRef = useRef(cloudSync.pushSettingsChange);
  pushSettingsChangeRef.current = cloudSync.pushSettingsChange;

  // Cross-tab real-time localStorage sync (prevents dual-tab overwrite when signed out or same-origin)
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_PROJECTS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setProjects(parsed);
          }
        } catch {
          // Ignore malformed payload
        }
      } else if (e.key === STORAGE_SETTINGS_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed && typeof parsed === 'object') {
            setSettings((prev) => ({ ...prev, ...parsed }));
          }
        } catch {
          // Ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Commit projects with Undo snapshot + incremental cloud sync
  const commitProjects = useCallback(
    (updater: (prev: Project[]) => Project[], notice?: { message: string; canUndo?: boolean }) => {
      markLocalArchiveEdited();
      setProjects((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        setHistoryPast((past) => [...past.slice(-(MAX_UNDO_HISTORY - 1)), prev]);
        setHistoryFuture([]);
        void pushProjectDiffRef.current(prev, next).catch(() => {
          // Structured error logged inside handleFirestoreError
        });
        return next;
      });
      if (notice) {
        showToast(notice.message, notice.canUndo ?? true);
      }
    },
    [showToast]
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setProjects((current) => {
        setHistoryFuture((future) => [current, ...future.slice(0, MAX_UNDO_HISTORY - 1)]);
        void pushProjectDiffRef.current(current, previous).catch(() => {});
        return previous;
      });
      showToast('已撤销上一步操作', false);
      return past.slice(0, -1);
    });
  }, [showToast]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setProjects((current) => {
        setHistoryPast((past) => [...past.slice(-(MAX_UNDO_HISTORY - 1)), current]);
        void pushProjectDiffRef.current(current, next).catch(() => {});
        return next;
      });
      showToast('已重做操作', false);
      return future.slice(1);
    });
  }, [showToast]);

  const handleUpdateSettings = useCallback((nextOrUpdater: AppSettings | ((prev: AppSettings) => AppSettings)) => {
    setSettings((prev) => {
      const next = typeof nextOrUpdater === 'function' ? nextOrUpdater(prev) : nextOrUpdater;
      pushSettingsChangeRef.current(next);
      return next;
    });
  }, []);

  // Persist projects locally (with quota warning instead of silent drop)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(projects));
    } catch {
      showToast('本机浏览器存储空间已满，建议开启云端同步或导出备份', false);
    }
  }, [projects, showToast]);

  // Persist split width
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SPLIT_KEY, String(leftWidthPercent));
    } catch {
      // Ignore quota errors
    }
  }, [leftWidthPercent]);

  // Persist settings & apply .dark class (supporting light / dark / system)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
    const root = document.documentElement;
    root.dataset.uiStyle = settings.uiStyle ?? 'macos';
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark =
        settings.theme === 'dark' || (settings.theme === 'system' && mq.matches);
      if (isDark) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
      const style = settings.uiStyle ?? 'macos';
      const themeColor = isDark
        ? style === 'instrument'
          ? '#151516'
          : style === 'macos'
          ? '#161617'
          : '#111113'
        : style === 'instrument'
        ? '#F4F4F6'
        : style === 'macos'
        ? '#F6F6F7'
        : '#F5F5F7';
      const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
      if (metaTheme) metaTheme.content = themeColor;
      const metaAppleStatus = document.querySelector<HTMLMetaElement>(
        'meta[name="apple-mobile-web-app-status-bar-style"]'
      );
      if (metaAppleStatus) {
        metaAppleStatus.content = isDark ? 'black' : 'default';
      }
      getDesktopBridge()?.syncTheme({ uiStyle: style, isDark });
    };

    applyTheme();
    if (settings.theme === 'system') {
      mq.addEventListener('change', applyTheme);
      return () => mq.removeEventListener('change', applyTheme);
    }
  }, [settings]);

  // Sync scroll metrics from LeftWorkspace so the watch-dial IS the live scrollbar
  const handleLeftScrollMetricsChange = useCallback((progress: number, scrollable: boolean) => {
    setLeftScrollProgress(progress);
    setIsLeftScrollable(scrollable);
  }, []);

  const scrubLeftListByClientY = useCallback((clientY: number) => {
    const track = dialTrackRef.current;
    const scroller = leftScrollRef.current;
    const list = activeProjectsRef.current;
    if (!track || list.length === 0) return;

    const rect = track.getBoundingClientRect();
    const ratio =
      rect.height > 0 ? Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)) : 0;

    if (scroller) {
      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      if (maxScroll > 0) {
        scroller.scrollTop = ratio * maxScroll;
      }
    }
    setLeftScrollProgress(ratio);

    const nearestIdx = Math.round(ratio * Math.max(0, list.length - 1));
    const targetProj = list[nearestIdx];
    if (targetProj) {
      setFocusedProjectId(targetProj.id);
      setHoveredTickId(targetProj.id);
    }
  }, []);

  // Watch-dial scrollbar (vertical scrub / click-to-scroll) & split divider (horizontal resize)
  const startDividerInteraction = useCallback(
    (
      e: React.PointerEvent,
      projectId: string | null = null,
      index = -1,
      fromDial = false
    ) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      dividerDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        mode: 'pending',
        fromDial,
        pendingProjectId: projectId,
        pendingIndex: index,
      };
      setIsDividerTracking(true);
    },
    []
  );

  useEffect(() => {
    if (!isDividerTracking) return;

    const handlePointerMove = (e: PointerEvent) => {
      const drag = dividerDragRef.current;
      if (!drag) return;

      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;

      if (drag.mode === 'pending') {
        if (Math.hypot(dx, dy) <= 3) return;
        if (drag.fromDial && Math.abs(dy) >= Math.abs(dx)) {
          drag.mode = 'scrub';
          setIsScrubbingDial(true);
        } else {
          drag.mode = 'resize';
          setIsResizing(true);
          setHoveredTickId(null);
        }
      }

      if (drag.mode === 'scrub') {
        scrubLeftListByClientY(e.clientY);
        return;
      }

      if (drag.mode === 'resize') {
        const container = containerRef.current;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        if (rect.width <= 0) return;
        const rawPercent = ((e.clientX - rect.left) / rect.width) * 100;
        const clamped = Math.max(26, Math.min(72, Math.round(rawPercent * 10) / 10));
        setLeftWidthPercent(clamped);
      }
    };

    const handlePointerUp = () => {
      const drag = dividerDragRef.current;
      if (drag && drag.mode === 'pending' && drag.pendingProjectId) {
        const targetId = drag.pendingProjectId;
        const list = activeProjectsRef.current;
        const scroller = leftScrollRef.current;

        setFocusedProjectId(targetId);

        if (scroller && list.length > 1 && drag.pendingIndex >= 0) {
          const maxScroll = scroller.scrollHeight - scroller.clientHeight;
          if (maxScroll > 4) {
            const targetRatio = drag.pendingIndex / (list.length - 1);
            scroller.scrollTo({
              top: targetRatio * maxScroll,
              behavior: 'smooth',
            });
          } else {
            document
              .querySelector(`[data-project-id="${targetId}"]`)
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }
      }

      if (drag?.mode === 'scrub') {
        setHoveredTickId(null);
      }

      dividerDragRef.current = null;
      setIsDividerTracking(false);
      setIsScrubbingDial(false);
      setIsResizing(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [isDividerTracking, scrubLeftListByClientY]);

  // Global Desktop Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;

      // Cmd/Ctrl + K: Command Palette
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setContextMenu(null);
        setShowCommandPalette((prev) => !prev);
        return;
      }

      // Cmd/Ctrl + ,: Settings
      if (mod && e.key === ',') {
        e.preventDefault();
        setContextMenu(null);
        setShowCommandPalette(false);
        setShowSettings((prev) => !prev);
        return;
      }

      // Cmd/Ctrl + Z / Shift + Cmd/Ctrl + Z: Undo / Redo (when not typing in a field)
      if (mod && !isTyping && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (mod && !isTyping && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      // Escape priority stack
      if (e.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null);
        } else if (showCommandPalette) {
          setShowCommandPalette(false);
        } else if (taskModalState) {
          setTaskModalState(null);
        } else if (showDailyReport) {
          setShowDailyReport(false);
        } else if (showNewProject) {
          setShowNewProject(false);
        } else if (showSettings) {
          setShowSettings(false);
        } else if (showBacklogTray) {
          setShowBacklogTray(false);
        } else if (expandedProjectIds.length > 0) {
          setExpandedProjectIds((prev) => prev.slice(1));
        }
        return;
      }

      // Single-key shortcuts (only when no modal/overlay is open and not typing)
      if (
        isTyping ||
        mod ||
        e.altKey ||
        contextMenu ||
        showCommandPalette ||
        showDailyReport ||
        showNewProject ||
        showSettings ||
        taskModalState
      ) {
        return;
      }

      const findSelectedTaskEntry = (): { project: Project; task: Task } | null => {
        if (!selectedTaskId) return null;
        for (const proj of projects) {
          const found = proj.tasks.find((t) => t.id === selectedTaskId);
          if (found) return { project: proj, task: found };
        }
        return null;
      };

      // Keyboard micro-operations on tasks: ↑/↓ navigate, Space toggle done, Enter edit, Backspace/Delete remove
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const activeProjectsList = projects.filter((p) => !p.archived);
        let pool: { project: Project; task: Task }[] = [];

        if (expandedProjectIds.length > 0) {
          for (const pid of expandedProjectIds) {
            const proj = projects.find((p) => p.id === pid);
            if (!proj) continue;
            for (const task of proj.tasks) {
              pool.push({ project: proj, task });
            }
          }
        }
        if (pool.length === 0) {
          for (const proj of activeProjectsList) {
            for (const task of proj.tasks) {
              if (task.scheduledDate === selectedDate) {
                pool.push({ project: proj, task });
              }
            }
          }
        }
        if (pool.length === 0) {
          for (const proj of activeProjectsList) {
            for (const task of proj.tasks) {
              pool.push({ project: proj, task });
            }
          }
        }

        if (pool.length > 0) {
          e.preventDefault();
          const curIdx = selectedTaskId
            ? pool.findIndex((item) => item.task.id === selectedTaskId)
            : -1;
          const nextIdx =
            curIdx === -1
              ? e.key === 'ArrowDown'
                ? 0
                : pool.length - 1
              : (curIdx + (e.key === 'ArrowDown' ? 1 : -1) + pool.length) % pool.length;
          const next = pool[nextIdx];
          setExpandedProjectIds((prev) =>
            prev.includes(next.project.id) ? prev : [next.project.id, ...prev]
          );
          setFocusedProjectId(next.project.id);
          setSelectedTaskId(next.task.id);
          setLocateRequest({ projectId: next.project.id, taskId: next.task.id, nonce: Date.now() });
        }
        return;
      }

      if (e.key === ' ') {
        const entry = findSelectedTaskEntry();
        if (entry) {
          e.preventDefault();
          const willComplete = entry.task.status !== 'done';
          commitProjects(
            (prev) =>
              prev.map((p) =>
                p.id === entry.project.id
                  ? {
                      ...p,
                      tasks: p.tasks.map((t) =>
                        t.id === entry.task.id
                          ? { ...t, status: willComplete ? 'done' : 'todo' }
                          : t
                      ),
                    }
                  : p
              ),
            {
              message: willComplete
                ? `已完成「${entry.task.title}」`
                : `已恢复待办「${entry.task.title}」`,
              canUndo: true,
            }
          );
        }
        return;
      }

      if (e.key === 'Enter') {
        const isInteractiveEl =
          target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement;
        if (!isInteractiveEl) {
          const entry = findSelectedTaskEntry();
          if (entry) {
            e.preventDefault();
            setTaskModalState({ projectId: entry.project.id, task: entry.task });
          }
        }
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        const entry = findSelectedTaskEntry();
        if (entry) {
          e.preventDefault();
          commitProjects(
            (prev) =>
              prev.map((p) =>
                p.id === entry.project.id
                  ? { ...p, tasks: p.tasks.filter((t) => t.id !== entry.task.id) }
                  : p
              ),
            { message: `已删除「${entry.task.title}」`, canUndo: true }
          );
          setSelectedTaskId(null);
        }
        return;
      }

      if (e.key === 'n') {
        e.preventDefault();
        const defaultProj =
          expandedProjectIds[0] ?? focusedProjectId ?? projects.find((p) => !p.archived)?.id;
        if (defaultProj) {
          setTaskModalState({ projectId: defaultProj, task: null, defaultDate: selectedDate });
        } else {
          setShowNewProject(true);
        }
      } else if (e.key === 'N' && e.shiftKey) {
        e.preventDefault();
        setShowNewProject(true);
      } else if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setScheduleViewMode('day');
      } else if (e.key.toLowerCase() === 'w') {
        e.preventDefault();
        setScheduleViewMode('week');
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setScheduleViewMode('month');
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSettings((prev) => {
          const nextScheduling = !prev.schedulingMode;
          if (nextScheduling) {
            window.requestAnimationFrame(() => {
              leftScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
            });
          }
          return { ...prev, schedulingMode: nextScheduling };
        });
      } else if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setShowBacklogTray((prev) => !prev);
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        setSelectedDate(todayIso);
        setJumpTodayNonce((n) => n + 1);
      } else if (e.key === '[') {
        e.preventDefault();
        setSelectedDate((prev) =>
          scheduleViewMode === 'day'
            ? addDays(prev, -1)
            : scheduleViewMode === 'week'
            ? addDays(prev, -7)
            : addMonths(prev, -1)
        );
      } else if (e.key === ']') {
        e.preventDefault();
        setSelectedDate((prev) =>
          scheduleViewMode === 'day'
            ? addDays(prev, 1)
            : scheduleViewMode === 'week'
            ? addDays(prev, 7)
            : addMonths(prev, 1)
        );
      } else if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const activeList = projects.filter((p) => !p.archived);
        const targetProj = activeList[idx];
        if (targetProj) {
          e.preventDefault();
          setExpandedProjectIds((prev) =>
            prev.includes(targetProj.id)
              ? prev.filter((id) => id !== targetProj.id)
              : [targetProj.id, ...prev]
          );
          setFocusedProjectId(targetProj.id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    contextMenu,
    showCommandPalette,
    showDailyReport,
    taskModalState,
    showNewProject,
    showSettings,
    showBacklogTray,
    expandedProjectIds,
    focusedProjectId,
    selectedTaskId,
    projects,
    selectedDate,
    todayIso,
    scheduleViewMode,
    commitProjects,
    handleUndo,
    handleRedo,
  ]);

  const schedulingMode = Boolean(settings.schedulingMode);
  const uiStyle: UiStyle = settings.uiStyle ?? 'macos';
  const isMac = uiStyle === 'macos';
  const isInstrument = uiStyle === 'instrument';
  const isModern = isMac || isInstrument;

  const handleToggleSchedulingMode = useCallback(() => {
    setSettings((prev) => {
      const nextScheduling = !prev.schedulingMode;
      if (nextScheduling) {
        window.requestAnimationFrame(() => {
          leftScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }
      return { ...prev, schedulingMode: nextScheduling };
    });
  }, []);

  const handleExpandProject = useCallback(
    (projectId: string) => {
      setExpandedProjectIds((prev) =>
        prev.includes(projectId) ? prev : [projectId, ...prev]
      );
      setFocusedProjectId(projectId);
      if (schedulingMode) {
        window.requestAnimationFrame(() => {
          leftScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        });
      }
    },
    [schedulingMode]
  );

  const handleCollapseProject = useCallback((projectId: string) => {
    setExpandedProjectIds((prev) => prev.filter((id) => id !== projectId));
  }, []);

  const handleCollapseAll = useCallback(() => {
    setExpandedProjectIds([]);
  }, []);

  const handleJumpToday = useCallback(() => {
    setSelectedDate(todayIso);
    setJumpTodayNonce((n) => n + 1);
  }, [todayIso]);

  const handleLocateTaskFromSchedule = useCallback((projectId: string, taskId: string) => {
    setExpandedProjectIds((prev) =>
      prev.includes(projectId) ? prev : [projectId, ...prev]
    );
    setFocusedProjectId(projectId);
    setSelectedTaskId(taskId);
    setLocateRequest({ projectId, taskId, nonce: Date.now() });
  }, []);

  const handleLocateProjectFromSchedule = useCallback(
    (projectId: string) => {
      setExpandedProjectIds((prev) =>
        prev.includes(projectId) ? prev : [projectId, ...prev]
      );
      setFocusedProjectId(projectId);
      setLocateRequest({ projectId, nonce: Date.now() });
      if (isCompactLayout) {
        setMobilePane('projects');
      }
    },
    [isCompactLayout]
  );

  const handleUpdateProject = (updated: Project) => {
    commitProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleArchiveProject = (projectId: string, archived: boolean) => {
    const projName = projects.find((p) => p.id === projectId)?.name ?? '项目';
    commitProjects(
      (prev) => prev.map((p) => (p.id === projectId ? { ...p, archived } : p)),
      { message: archived ? `已归档「${projName}」` : `已恢复「${projName}」`, canUndo: true }
    );
    if (archived) {
      setExpandedProjectIds((prev) => prev.filter((id) => id !== projectId));
    }
  };

  const handleReorderProject = (projectId: string, direction: -1 | 1) => {
    commitProjects((prev) => {
      const activeIndices = prev
        .map((p, idx) => (!p.archived ? idx : -1))
        .filter((idx) => idx !== -1);
      const posInActive = activeIndices.findIndex((idx) => prev[idx].id === projectId);
      if (posInActive === -1) return prev;
      const targetPos = posInActive + direction;
      if (targetPos < 0 || targetPos >= activeIndices.length) return prev;
      const idxA = activeIndices[posInActive];
      const idxB = activeIndices[targetPos];
      const copy = [...prev];
      [copy[idxA], copy[idxB]] = [copy[idxB], copy[idxA]];
      return copy;
    });
  };

  const handleReorderQueueProjects = (
    sourceId: string,
    targetId: string,
    position: 'before' | 'after'
  ) => {
    if (sourceId === targetId) return;
    commitProjects((prev) => {
      const sourceIdx = prev.findIndex((p) => p.id === sourceId);
      if (sourceIdx === -1) return prev;
      const [moved] = prev.slice(sourceIdx, sourceIdx + 1);
      const without = prev.filter((p) => p.id !== sourceId);
      const targetIdx = without.findIndex((p) => p.id === targetId);
      if (targetIdx === -1) return prev;
      const insertAt = position === 'before' ? targetIdx : targetIdx + 1;
      return [...without.slice(0, insertAt), moved, ...without.slice(insertAt)];
    });
  };

  const handleReorderExpandedProjects = (
    sourceId: string,
    targetId: string,
    position: 'before' | 'after'
  ) => {
    if (sourceId === targetId) return;
    setExpandedProjectIds((prev) => {
      if (!prev.includes(sourceId) || !prev.includes(targetId)) return prev;
      const without = prev.filter((id) => id !== sourceId);
      const targetIdx = without.indexOf(targetId);
      if (targetIdx === -1) return prev;
      const insertAt = position === 'before' ? targetIdx : targetIdx + 1;
      return [...without.slice(0, insertAt), sourceId, ...without.slice(insertAt)];
    });
  };

  const handleDeleteProject = (projectId: string) => {
    const projName = projects.find((p) => p.id === projectId)?.name ?? '项目档案';
    commitProjects(
      (prev) => {
        const remaining = prev.filter((p) => p.id !== projectId);
        if (focusedProjectId === projectId) {
          setFocusedProjectId(remaining.find((p) => !p.archived)?.id ?? null);
        }
        return remaining;
      },
      { message: `已删除「${projName}」`, canUndo: true }
    );
    setExpandedProjectIds((prev) => prev.filter((id) => id !== projectId));
  };

  const handleCreateProject = (newProj: Project) => {
    commitProjects((prev) => [...prev, newProj], {
      message: `已创建档案 ${newProj.code} · ${newProj.name}`,
      canUndo: true,
    });
    setExpandedProjectIds((prev) => [newProj.id, ...prev]);
    setFocusedProjectId(newProj.id);
    setShowNewProject(false);
  };

  const handleQuickAddTask = (projectId: string, title: string) => {
    const newTask: Task = {
      id: `t-${Date.now()}`,
      title,
      status: 'todo',
      priority: 'normal',
      scheduledDate: selectedDate,
      assignee: projects.find((p) => p.id === projectId)?.owner ?? '林澈',
    };
    commitProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, tasks: [newTask, ...p.tasks] } : p))
    );
  };

  const handleMoveTaskStatus = (projectId: string, taskId: string, nextStatus: TaskStatus) => {
    commitProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? {
              ...p,
              tasks: p.tasks.map((t) => (t.id === taskId ? { ...t, status: nextStatus } : t)),
            }
          : p
      )
    );
  };

  const handleToggleTaskDone = (projectId: string, taskId: string) => {
    commitProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? {
              ...p,
              tasks: p.tasks.map((t) =>
                t.id === taskId
                  ? { ...t, status: t.status === 'done' ? 'todo' : 'done' }
                  : t
              ),
            }
          : p
      )
    );
  };

  const handleCycleTaskPriority = (projectId: string, taskId: string) => {
    commitProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? {
              ...p,
              tasks: p.tasks.map((t) =>
                t.id === taskId ? { ...t, priority: NEXT_PRIORITY[t.priority] } : t
              ),
            }
          : p
      )
    );
  };

  const handleScheduleTaskDrop = (
    projectId: string,
    taskId: string,
    dateIso: string,
    startHour?: number,
    clearTime = false
  ) => {
    commitProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? {
              ...p,
              tasks: p.tasks.map((t) => {
                if (t.id !== taskId) return t;
                if (clearTime) {
                  return {
                    ...t,
                    scheduledDate: dateIso,
                    startHour: undefined,
                    durationHours: undefined,
                  };
                }
                return {
                  ...t,
                  scheduledDate: dateIso,
                  ...(startHour !== undefined
                    ? { startHour, durationHours: t.durationHours ?? 1 }
                    : {}),
                };
              }),
            }
          : p
      )
    );
  };

  const handleUnscheduleTask = useCallback(
    (projectId: string, taskId: string) => {
      const taskTitle =
        projects.find((p) => p.id === projectId)?.tasks.find((t) => t.id === taskId)?.title ??
        '任务';
      commitProjects(
        (prev) =>
          prev.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  tasks: p.tasks.map((t) =>
                    t.id === taskId
                      ? {
                          ...t,
                          scheduledDate: '',
                          startHour: undefined,
                          durationHours: undefined,
                        }
                      : t
                  ),
                }
              : p
          ),
        { message: `已将「${taskTitle}」退回待排任务池`, canUndo: true }
      );
    },
    [commitProjects, projects]
  );

  const handleRescheduleMilestone = useCallback(
    (projectId: string, milestoneId: string, nextDate: string) => {
      const proj = projects.find((p) => p.id === projectId);
      if (!proj) return;
      const ms = getProjectMilestones(proj).find((m) => m.id === milestoneId);
      if (!ms || ms.date === nextDate) return;
      commitProjects(
        (prev) =>
          prev.map((p) =>
            p.id === projectId ? rescheduleProjectMilestone(p, milestoneId, nextDate) : p
          ),
        {
          message: `已将里程碑「${ms.title}」改期至 ${formatShortDate(nextDate)}`,
          canUndo: true,
        }
      );
    },
    [commitProjects, projects]
  );

  const handleResizeTaskDuration = useCallback(
    (projectId: string, taskId: string, durationHours: number) => {
      commitProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? {
                ...p,
                tasks: p.tasks.map((t) =>
                  t.id === taskId ? { ...t, durationHours } : t
                ),
              }
            : p
        )
      );
    },
    [commitProjects]
  );

  const handleDuplicateTask = (projectId: string, task: Task) => {
    const copy: Task = {
      ...task,
      id: `t-${Date.now()}`,
      title: `${task.title}（副本）`,
      subtasks: task.subtasks?.map((s, idx) => ({ ...s, id: `st-${Date.now()}-${idx}` })),
    };
    commitProjects(
      (prev) =>
        prev.map((p) => (p.id === projectId ? { ...p, tasks: [copy, ...p.tasks] } : p)),
      { message: `已复制任务「${task.title}」`, canUndo: true }
    );
  };

  const handleDeleteTaskById = (projectId: string, taskId: string) => {
    const taskTitle =
      projects.find((p) => p.id === projectId)?.tasks.find((t) => t.id === taskId)?.title ?? '任务';
    commitProjects(
      (prev) =>
        prev.map((p) =>
          p.id === projectId
            ? { ...p, tasks: p.tasks.filter((t) => t.id !== taskId) }
            : p
        ),
      { message: `已删除「${taskTitle}」`, canUndo: true }
    );
    if (selectedTaskId === taskId) setSelectedTaskId(null);
  };

  const handleSaveTaskModal = (
    taskData: Omit<Task, 'id'>,
    existingId?: string,
    chosenProjectId?: string
  ) => {
    if (!taskModalState) return;
    const originProjectId = taskModalState.projectId;
    const targetProjectId = chosenProjectId || originProjectId;

    if (existingId) {
      commitProjects((prev) => {
        if (originProjectId === targetProjectId) {
          return prev.map((p) =>
            p.id === targetProjectId
              ? {
                  ...p,
                  tasks: p.tasks.map((t) =>
                    t.id === existingId ? { ...taskData, id: existingId } : t
                  ),
                }
              : p
          );
        }
        // Reassign task across projects cleanly
        return prev.map((p) => {
          if (p.id === originProjectId) {
            return { ...p, tasks: p.tasks.filter((t) => t.id !== existingId) };
          }
          if (p.id === targetProjectId) {
            return { ...p, tasks: [{ ...taskData, id: existingId }, ...p.tasks] };
          }
          return p;
        });
      });
    } else {
      const created: Task = { ...taskData, id: `t-${Date.now()}` };
      commitProjects((prev) =>
        prev.map((p) =>
          p.id === targetProjectId ? { ...p, tasks: [created, ...p.tasks] } : p
        )
      );
    }
    setTaskModalState(null);
  };

  const handleDeleteTaskFromModal = (taskId: string) => {
    if (!taskModalState) return;
    handleDeleteTaskById(taskModalState.projectId, taskId);
    setTaskModalState(null);
  };

  const handleResetDemoData = () => {
    saveSafetySnapshot(projects, '重置示例档案前');
    setSafetySnapshot(loadSafetySnapshot());
    const fresh = createSeedProjects(todayIso);
    commitProjects(() => fresh, { message: '已恢复 20 份示例档案（已留存原快照）', canUndo: true });
    if (cloudSync.user) {
      void cloudSync.pushFullArchive(fresh, true).catch(() => {});
    }
    setExpandedProjectIds([]);
    setFocusedProjectId(fresh[0]?.id ?? null);
    setSelectedDate(todayIso);
    setLeftWidthPercent(DEFAULT_SPLIT_PERCENT);
  };

  const handleImportProjects = (imported: Project[], mode: 'merge' | 'replace' = 'merge') => {
    saveSafetySnapshot(projects, mode === 'merge' ? '智能合并导入前' : '覆盖导入前');
    setSafetySnapshot(loadSafetySnapshot());

    if (mode === 'merge') {
      const result = mergeProjectArchives(projects, imported);
      commitProjects(() => result.merged, {
        message: `智能合并完成：新增 ${result.addedProjects} 份项目、${result.addedTasks} 条任务`,
        canUndo: true,
      });
      if (cloudSync.user) {
        void cloudSync.pushFullArchive(result.merged, false).catch(() => {});
      }
      return;
    }

    commitProjects(() => imported, {
      message: `已覆盖导入 ${imported.length} 份项目档案（原数据已留存快照）`,
      canUndo: true,
    });
    if (cloudSync.user) {
      void cloudSync.pushFullArchive(imported, true).catch(() => {});
    }
    setExpandedProjectIds([]);
    setFocusedProjectId(imported.find((p) => !p.archived)?.id ?? null);
  };

  const handleRestoreSafetySnapshot = () => {
    const snap = loadSafetySnapshot();
    if (!snap) return;
    commitProjects(() => snap.projects, {
      message: `已恢复「${snap.reason}」安全快照（${snap.projects.length} 份项目）`,
      canUndo: true,
    });
    if (cloudSync.user) {
      void cloudSync.pushFullArchive(snap.projects, true).catch(() => {});
    }
  };

  // Context Menu Builders
  const handleOpenTaskContextMenu = (e: React.MouseEvent, projectId: string, task: Task) => {
    const proj = projects.find((p) => p.id === projectId);
    const items: ContextMenuItem[] = [
      {
        id: 'edit',
        label: '编辑任务详情',
        onSelect: () => {
          handleExpandProject(projectId);
          setTaskModalState({ projectId, task });
        },
      },
      {
        id: 'status-todo',
        label: '设为待办',
        checked: task.status === 'todo',
        dividerBefore: true,
        onSelect: () => handleMoveTaskStatus(projectId, task.id, 'todo'),
      },
      {
        id: 'status-progress',
        label: '设为进行中',
        checked: task.status === 'in_progress',
        onSelect: () => handleMoveTaskStatus(projectId, task.id, 'in_progress'),
      },
      {
        id: 'status-blocked',
        label: '标记为卡点',
        checked: task.status === 'blocked',
        onSelect: () => handleMoveTaskStatus(projectId, task.id, 'blocked'),
      },
      {
        id: 'status-done',
        label: '标记已完成',
        checked: task.status === 'done',
        onSelect: () => handleMoveTaskStatus(projectId, task.id, 'done'),
      },
      {
        id: 'sched-today',
        label: '排期至今天',
        dividerBefore: true,
        onSelect: () => handleScheduleTaskDrop(projectId, task.id, todayIso),
      },
      {
        id: 'sched-tomorrow',
        label: '顺延至明天',
        onSelect: () => handleScheduleTaskDrop(projectId, task.id, addDays(todayIso, 1)),
      },
      {
        id: 'sched-nextmon',
        label: '移至下周一',
        onSelect: () => handleScheduleTaskDrop(projectId, task.id, getNextMondayISO(todayIso)),
      },
      ...(task.startHour !== undefined
        ? [
            {
              id: 'sched-allday',
              label: '转为全天事项',
              onSelect: () =>
                handleScheduleTaskDrop(
                  projectId,
                  task.id,
                  task.scheduledDate || todayIso,
                  undefined,
                  true
                ),
            },
          ]
        : []),
      ...(task.scheduledDate
        ? [
            {
              id: 'locate-in-schedule',
              label: isCompactLayout ? '前往日程视图定位' : '在右侧日程中定位',
              onSelect: () => {
                setSelectedDate(task.scheduledDate);
                setSelectedTaskId(task.id);
                setFocusedProjectId(projectId);
                if (isCompactLayout) setMobilePane('schedule');
              },
            },
            {
              id: 'sched-clear',
              label: '清除排期（退回待排池）',
              onSelect: () => handleUnscheduleTask(projectId, task.id),
            },
          ]
        : []),
      {
        id: 'duplicate',
        label: '复制任务',
        dividerBefore: true,
        onSelect: () => handleDuplicateTask(projectId, task),
      },
      {
        id: 'delete',
        label: '删除任务',
        danger: true,
        onSelect: () => handleDeleteTaskById(projectId, task.id),
      },
    ];

    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: `${proj?.code ?? ''} · ${task.title}`,
      items,
    });
  };

  const handleOpenProjectContextMenu = (e: React.MouseEvent, project: Project) => {
    const isExpanded = expandedProjectIds.includes(project.id);
    const activeList = projects.filter((p) => !p.archived);
    const activeIdx = activeList.findIndex((p) => p.id === project.id);

    const items: ContextMenuItem[] = [
      {
        id: 'toggle-expand',
        label: isExpanded
          ? schedulingMode
            ? '收起并回到队列'
            : '收起此档案'
          : schedulingMode
          ? '置顶展开此档案'
          : '展开此档案',
        onSelect: () => {
          if (isExpanded) {
            handleCollapseProject(project.id);
          } else {
            handleExpandProject(project.id);
          }
        },
      },
      {
        id: 'open-blueprint',
        label: '在右侧展开项目总图',
        onSelect: () => {
          handleOpenProjectBlueprint(project.id);
        },
      },
      {
        id: 'new-task',
        label: '向此项目新增任务',
        onSelect: () => {
          handleExpandProject(project.id);
          setTaskModalState({ projectId: project.id, task: null, defaultDate: selectedDate });
        },
      },
      ...(!project.archived && activeIdx > 0
        ? [
            {
              id: 'move-up',
              label: '队列中上移一位',
              dividerBefore: true,
              onSelect: () => handleReorderProject(project.id, -1),
            },
          ]
        : []),
      ...(!project.archived && activeIdx >= 0 && activeIdx < activeList.length - 1
        ? [
            {
              id: 'move-down',
              label: '队列中下移一位',
              dividerBefore: activeIdx === 0,
              onSelect: () => handleReorderProject(project.id, 1),
            },
          ]
        : []),
      {
        id: 'archive',
        label: project.archived ? '从归档中恢复' : '归档此项目',
        dividerBefore: true,
        onSelect: () => handleArchiveProject(project.id, !project.archived),
      },
      {
        id: 'delete',
        label: '删除项目档案',
        danger: true,
        onSelect: () => handleDeleteProject(project.id),
      },
    ];

    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      title: `档案 ${project.code} · ${project.name}`,
      items,
    });
  };

  const nextCode = getNextProjectCode(projects);
  const nextShade = (projects.length % 5) as Project['swatchShade'];
  const emphasizedProjectId = hoveredProjectId ?? expandedProjectIds[0] ?? focusedProjectId;
  const emphasizedProjectIds = hoveredProjectId
    ? [hoveredProjectId]
    : expandedProjectIds.length > 0
    ? expandedProjectIds
    : focusedProjectId
    ? [focusedProjectId]
    : [];

  // Visual top-to-bottom project order (matches pinned-to-top OR natural in-place order)
  const expandedSet = new Set(expandedProjectIds);
  const expandedVisualProjects = expandedProjectIds
    .map((id) => projects.find((p) => p.id === id))
    .filter((p): p is Project => Boolean(p));
  const queuedVisualProjects = projects.filter((p) => !p.archived && !expandedSet.has(p.id));
  const activeProjects = schedulingMode
    ? [...expandedVisualProjects, ...queuedVisualProjects]
    : projects.filter((p) => !p.archived);
  activeProjectsRef.current = activeProjects;

  const rawActiveTickIndex = activeProjects.findIndex((p) => p.id === emphasizedProjectId);
  const fallbackTickIndex = rawActiveTickIndex >= 0 ? rawActiveTickIndex : 0;

  // Continuous floating dial index: always mirrors the true scroll position like a horological scrollbar
  const dialFloatIndex =
    activeProjects.length <= 1
      ? 0
      : isLeftScrollable || isScrubbingDial
      ? leftScrollProgress * (activeProjects.length - 1)
      : fallbackTickIndex;

  const todayActiveTasksCount = projects
    .filter((p) => !p.archived)
    .reduce(
      (sum, p) =>
        sum + p.tasks.filter((t) => t.scheduledDate === todayIso && t.status !== 'done').length,
      0
    );
  const activeBlockerProjectsCount = projects
    .filter((p) => !p.archived)
    .filter(
      (p) => Boolean(p.keyBlocker.trim()) || p.tasks.some((t) => t.status === 'blocked')
    ).length;

  const cloudAccountProps: CloudAccountProps = {
    user: cloudSync.user,
    authReady: cloudSync.authReady,
    authBusy: cloudSync.authBusy,
    syncState: cloudSync.syncState,
    syncError: cloudSync.syncError,
    lastSyncedAt: cloudSync.lastSyncedAt,
    migrationPrompt: cloudSync.migrationPrompt,
    uiStyle,
    onSignIn: () => void cloudSync.signInWithGoogle(),
    onSignOut: () => void cloudSync.signOutUser(),
    onUploadLocalToCloud: () => void cloudSync.uploadLocalToCloud().catch(() => {}),
    onMergeLocalWithCloud: () => void cloudSync.mergeLocalWithCloud().catch(() => {}),
    onUseCloudArchiveOnly: cloudSync.useCloudArchiveOnly,
  };

  const handleOpenProjectBlueprint = useCallback(
    (projectId: string) => {
      setBlueprintProjectId(projectId);
      setFocusedProjectId(projectId);
      setRightPlaneMode('blueprint');
      if (isCompactLayout) {
        setMobilePane('blueprint');
      } else {
        setExpandedProjectIds((prev) => (prev.includes(projectId) ? prev : [projectId, ...prev]));
      }
    },
    [isCompactLayout]
  );

  const handleCreateBoundTaskForBlueprint = useCallback(
    (projectId: string, title: string, defaultDate: string): Task => {
      const created: Task = {
        id: `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        title: title.trim() || '总图标注任务',
        status: 'todo',
        priority: 'normal',
        scheduledDate: defaultDate,
        assignee: '待指定',
      };
      commitProjects((prev) =>
        prev.map((p) =>
          p.id === projectId ? { ...p, tasks: [created, ...p.tasks] } : p
        )
      );
      return created;
    },
    [commitProjects]
  );

  const upcomingReminders = useMemo(
    () => getUpcomingReminders(projects, reminderPrefs, todayIso),
    [projects, reminderPrefs, todayIso, currentHour]
  );

  const handleLocateReminderTarget = useCallback(
    (projectId?: string, taskId?: string) => {
      if (!projectId) {
        if (isCompactLayout) setMobilePane('schedule');
        setRightPlaneMode('schedule');
        setSelectedDate(todayIso);
        return;
      }
      handleExpandProject(projectId);
      setFocusedProjectId(projectId);
      if (taskId) {
        setSelectedTaskId(taskId);
        const proj = projects.find((p) => p.id === projectId);
        const task = proj?.tasks.find((t) => t.id === taskId);
        if (task?.scheduledDate) {
          setSelectedDate(task.scheduledDate);
        }
      }
      setLocateRequest({ projectId, taskId, nonce: Date.now() });
      if (isCompactLayout) {
        setMobilePane('projects');
      }
    },
    [handleExpandProject, isCompactLayout, projects, todayIso]
  );

  const handleLocateReminderPopup = useCallback(
    (popup: ActiveReminderPopup) => {
      handleLocateReminderTarget(popup.projectId, popup.taskId);
      setActiveReminders((prev) => prev.filter((item) => item.id !== popup.id));
    },
    [handleLocateReminderTarget]
  );

  const handleLocateUpcomingReminder = useCallback(
    (item: UpcomingReminderItem) => {
      handleLocateReminderTarget(item.projectId, item.taskId);
    },
    [handleLocateReminderTarget]
  );

  const handleCompleteReminderTask = useCallback(
    (popup: ActiveReminderPopup) => {
      setActiveReminders((prev) => prev.filter((item) => item.id !== popup.id));
      if (popup.kind === 'test') {
        showToast('预览演示：已勾选完成该待办', false);
        return;
      }
      if (!popup.projectId || !popup.taskId) return;
      clearSnoozeForTask(popup.taskId);
      commitProjects(
        (prev) =>
          prev.map((p) =>
            p.id === popup.projectId
              ? {
                  ...p,
                  tasks: p.tasks.map((t) =>
                    t.id === popup.taskId ? { ...t, status: 'done' as TaskStatus } : t
                  ),
                }
              : p
          ),
        { message: `已完成「${popup.title}」`, canUndo: true }
      );
    },
    [commitProjects, showToast]
  );

  const handleSnoozeReminder = useCallback(
    (popup: ActiveReminderPopup, mode: '10m' | '30m' | 'tomorrow') => {
      setActiveReminders((prev) => prev.filter((item) => item.id !== popup.id));
      if (mode === 'tomorrow') {
        scheduleReminderTomorrowMorning(popup, reminderPrefs.morningHour);
        showToast(
          `已延后至明日 ${String(reminderPrefs.morningHour).padStart(2, '0')}:00 再提醒`,
          false
        );
      } else {
        const mins = mode === '10m' ? 10 : 30;
        scheduleReminderSnooze(popup, mins);
        showToast(`将在 ${mins} 分钟后再次提醒`, false);
      }
    },
    [reminderPrefs.morningHour, showToast]
  );

  const handleTriggerTestReminder = useCallback(() => {
    const sample = createSampleTestReminder(projects);
    setActiveReminders((prev) => [sample, ...prev].slice(0, 6));
    if (reminderPrefs.soundEnabled) {
      playReminderChime();
    }
    if (reminderPrefs.desktopNotifications && !isDesktopApp()) {
      void fireDesktopNotification(sample, () =>
        handleLocateReminderTarget(sample.projectId, sample.taskId)
      );
    }
  }, [
    projects,
    reminderPrefs.soundEnabled,
    reminderPrefs.desktopNotifications,
    handleLocateReminderTarget,
  ]);

  // Background reminder tick loop (every 20s + on window focus)
  const latestReminderDepsRef = useRef({
    projects,
    reminderPrefs,
    todayIso,
    handleLocateReminderTarget,
  });
  latestReminderDepsRef.current = {
    projects,
    reminderPrefs,
    todayIso,
    handleLocateReminderTarget,
  };

  useEffect(() => {
    const checkDue = () => {
      const {
        projects: currProjects,
        reminderPrefs: currPrefs,
        todayIso: currToday,
        handleLocateReminderTarget: locateFn,
      } = latestReminderDepsRef.current;

      const dueItems = evaluateDueReminders(currProjects, currPrefs, currToday);
      if (dueItems.length === 0) return;

      setActiveReminders((prev) => {
        const existingKeys = new Set(prev.map((p) => p.dedupeKey));
        const fresh = dueItems.filter((item) => !existingKeys.has(item.dedupeKey));
        if (fresh.length === 0) return prev;
        return [...fresh, ...prev].slice(0, 6);
      });

      if (currPrefs.soundEnabled) {
        playReminderChime();
      }
      if (currPrefs.desktopNotifications && !isDesktopApp()) {
        dueItems.forEach((item) => {
          void fireDesktopNotification(item, () => locateFn(item.projectId, item.taskId));
        });
      }
    };

    const initTimer = window.setTimeout(checkDue, 2500);
    const intervalId = window.setInterval(checkDue, 20_000);
    window.addEventListener('focus', checkDue);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(intervalId);
      window.removeEventListener('focus', checkDue);
    };
  }, []);

  // Automatically clear popups if their underlying task was completed elsewhere in the workspace
  useEffect(() => {
    setActiveReminders((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.filter((popup) => {
        if (!popup.projectId || !popup.taskId || popup.kind === 'test') return true;
        const proj = projects.find((p) => p.id === popup.projectId);
        const task = proj?.tasks.find((t) => t.id === popup.taskId);
        return Boolean(task && task.status !== 'done');
      });
      return next.length === prev.length ? prev : next;
    });
  }, [projects]);

  // Electron Desktop: mirror active reminders to the OS-level always-on-top floating todo window
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    bridge.syncFloatingReminders(activeReminders);
  }, [activeReminders]);

  // Electron Desktop: listen for todo actions from the OS floating card & system tray menu
  const desktopHandlersRef = useRef({
    activeReminders,
    handleCompleteReminderTask,
    handleSnoozeReminder,
    handleLocateReminderPopup,
    handleTriggerTestReminder,
  });
  desktopHandlersRef.current = {
    activeReminders,
    handleCompleteReminderTask,
    handleSnoozeReminder,
    handleLocateReminderPopup,
    handleTriggerTestReminder,
  };

  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) return;

    const unsubAction = bridge.onReminderAction((payload) => {
      const {
        activeReminders: currentList,
        handleCompleteReminderTask: onComplete,
        handleSnoozeReminder: onSnooze,
        handleLocateReminderPopup: onLocate,
      } = desktopHandlersRef.current;

      if (payload.action === 'dismissAll') {
        setActiveReminders([]);
        return;
      }
      if (!payload.popupId) return;
      const target = currentList.find((item) => item.id === payload.popupId);
      if (!target) return;

      if (payload.action === 'dismiss') {
        setActiveReminders((prev) => prev.filter((item) => item.id !== payload.popupId));
      } else if (payload.action === 'complete') {
        onComplete(target);
      } else if (payload.action === 'snooze' && payload.snoozeMode) {
        onSnooze(target, payload.snoozeMode);
      } else if (payload.action === 'locate') {
        onLocate(target);
      }
    });

    const unsubTrayTest = bridge.onTrayTriggerTestReminder(() => {
      desktopHandlersRef.current.handleTriggerTestReminder();
    });

    return () => {
      unsubAction();
      unsubTrayTest();
    };
  }, []);

  const leftWorkspaceElement = (
    <LeftWorkspace
      projects={projects}
      expandedProjectIds={expandedProjectIds}
      schedulingMode={isCompactLayout ? false : schedulingMode}
      uiStyle={uiStyle}
      emphasizedProjectId={emphasizedProjectId}
      selectedTaskId={selectedTaskId}
      locateRequest={locateRequest}
      backlogTrayOpen={showBacklogTray}
      todayIso={todayIso}
      widthPercent={leftWidthPercent}
      compactIndex={settings.compactIndex}
      isCompactLayout={isCompactLayout}
      canUndo={historyPast.length > 0}
      cloudAccount={cloudAccountProps}
      activeBlueprintProjectId={
        rightPlaneMode === 'blueprint' || (isCompactLayout && mobilePane === 'blueprint')
          ? blueprintProjectId ?? expandedProjectIds[0] ?? focusedProjectId
          : null
      }
      reminderPrefs={reminderPrefs}
      upcomingReminders={upcomingReminders}
      activeReminderCount={activeReminders.length}
      onUpdateReminderPrefs={handleUpdateReminderPrefs}
      onTriggerTestReminder={handleTriggerTestReminder}
      onLocateUpcomingReminder={handleLocateUpcomingReminder}
      onNotify={(msg) => showToast(msg, false)}
      onOpenProjectBlueprint={handleOpenProjectBlueprint}
      onUndo={handleUndo}
      onToggleBacklogTray={() => {
        if (isCompactLayout) {
          setShowBacklogTray(true);
          setMobilePane('schedule');
        } else {
          setShowBacklogTray((prev) => !prev);
        }
      }}
      onToggleSchedulingMode={handleToggleSchedulingMode}
      onExpandProject={handleExpandProject}
      onCollapseProject={handleCollapseProject}
      onCollapseAll={handleCollapseAll}
      onReorderQueueProjects={handleReorderQueueProjects}
      onReorderExpandedProjects={handleReorderExpandedProjects}
      onHoverProjectChange={setHoveredProjectId}
      onSelectTask={(taskId) => setSelectedTaskId(taskId)}
      onUpdateProject={handleUpdateProject}
      onArchiveProject={handleArchiveProject}
      onDeleteProject={handleDeleteProject}
      onOpenNewProject={() => setShowNewProject(true)}
      onOpenCommandPalette={() => setShowCommandPalette(true)}
      onOpenDailyReport={() => setShowDailyReport(true)}
      onOpenSettings={() => setShowSettings(true)}
      onOpenNewTask={(projectId) =>
        setTaskModalState({ projectId, task: null, defaultDate: selectedDate })
      }
      onOpenEditTask={(projectId, task) => {
        setSelectedTaskId(task.id);
        setTaskModalState({ projectId, task });
      }}
      onQuickAddTask={handleQuickAddTask}
      onMoveTaskStatus={handleMoveTaskStatus}
      onToggleTaskDone={handleToggleTaskDone}
      onCycleTaskPriority={handleCycleTaskPriority}
      onTaskContextMenu={handleOpenTaskContextMenu}
      onProjectContextMenu={handleOpenProjectContextMenu}
      scrollContainerRef={leftScrollRef}
      onScrollMetricsChange={handleLeftScrollMetricsChange}
    />
  );

  return (
    <div
      ref={containerRef}
      className={`h-dvh w-screen overflow-hidden flex pt-[env(safe-area-inset-top,0px)] text-neutral-900 dark:text-neutral-100 ${
        isCompactLayout ? 'flex-col' : 'flex-row'
      } ${
        isInstrument
          ? 'bg-[#F4F4F6] dark:bg-[#151516]'
          : isMac
          ? 'bg-[#F6F6F7] dark:bg-[#161617]'
          : 'bg-[#F5F5F7] dark:bg-[#111113]'
      } ${
        isResizing
          ? 'cursor-col-resize select-none'
          : isScrubbingDial
          ? 'cursor-grabbing select-none'
          : ''
      }`}
    >
      {/* Left: Project Overview & Multi-Expanded Workspace */}
      {(!isCompactLayout || mobilePane === 'projects') && leftWorkspaceElement}

      {/* Split Divider + Watch-Dial Horizontal Tick Scrollbar (Desktop Dual-Pane Only) */}
      {!isCompactLayout && (
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="表盘刻度滚动条与分栏滑块（上下拖动滚动项目列表，左右拖动调整面板比例，双击重置为 4:6）"
        title="上下拖动刻度滚动列表 · 左右拖动调整比例 · 双击重置 4:6"
        onPointerDown={(e) => startDividerInteraction(e, null, -1, false)}
        onDoubleClick={() => setLeftWidthPercent(DEFAULT_SPLIT_PERCENT)}
        onWheel={(e) => {
          const scroller = leftScrollRef.current;
          if (!scroller) return;
          scroller.scrollTop += e.deltaY;
        }}
        className={`relative w-px shrink-0 group cursor-col-resize z-30 select-none ${
          isModern
            ? 'bg-neutral-200/85 dark:bg-white/[0.07]'
            : 'bg-black/[0.06] dark:bg-white/[0.07]'
        }`}
      >
        <div className="absolute inset-y-0 -left-3 -right-3 flex items-center justify-center">
          {/* Theme-Signature Center Scrollbar (macOS Capsule / Instrument Optical Vernier / Helix Archival Ticks) */}
          <div
            ref={dialTrackRef}
            role="scrollbar"
            aria-controls="left-archive-list"
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={Math.max(0, activeProjects.length - 1)}
            aria-valuenow={Math.round(dialFloatIndex)}
            className="relative flex flex-col items-center py-1.5"
            onMouseLeave={() => {
              if (!isResizing && !isScrubbingDial) {
                setHoveredTickId(null);
                setHoveredProjectId(null);
              }
            }}
          >
            {activeProjects.length > 0 ? (
              (() => {
                const denseDial = activeProjects.length > 12;
                const dialRatio =
                  activeProjects.length <= 1
                    ? 0.5
                    : Math.max(0, Math.min(1, dialFloatIndex / (activeProjects.length - 1)));

                return (
                  <div className="relative flex flex-col items-center">
                    {/* macOS Native Graphite: Quiet vertical capsule channel + floating graphite thumb */}
                    {isMac && (
                      <>
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0.5 left-1/2 -translate-x-1/2 w-[5px] rounded-full bg-black/[0.045] dark:bg-white/[0.06]"
                        />
                        <span
                          aria-hidden="true"
                          style={
                            {
                              '--thumb-top': `calc(${dialRatio} * (100% - 26px))`,
                            } as React.CSSProperties
                          }
                          className={`pointer-events-none absolute left-1/2 -translate-x-1/2 top-[var(--thumb-top)] w-[5px] h-[26px] rounded-full bg-[#1C1C1E]/55 dark:bg-[#F2F2F4]/55 group-hover:bg-[#1C1C1E]/78 dark:group-hover:bg-[#F2F2F4]/78 shadow-[0_1px_3px_rgba(0,0,0,0.16)] ${
                            isScrubbingDial
                              ? ''
                              : 'transition-[top,background-color] duration-75 ease-out'
                          }`}
                        />
                      </>
                    )}

                    {/* Helix Transparent Instrument: Floating frosted-glass optical vernier lens frame */}
                    {isInstrument && (
                      <span
                        aria-hidden="true"
                        style={
                          {
                            '--lens-top': `calc(${dialRatio} * (100% - 18px))`,
                          } as React.CSSProperties
                        }
                        className={`pointer-events-none absolute left-1/2 -translate-x-1/2 top-[var(--lens-top)] w-7 h-[18px] rounded-[5px] bg-white/75 dark:bg-white/[0.08] backdrop-blur-md border border-black/[0.14] dark:border-white/[0.2] shadow-[0_2px_8px_-2px_rgba(0,0,0,0.12),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_2px_10px_-2px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.1)] ${
                          isScrubbingDial ? '' : 'transition-[top] duration-75 ease-out'
                        }`}
                      />
                    )}

                    {activeProjects.map((proj, idx) => {
                      const dist = Math.abs(idx - dialFloatIndex);
                      const falloff = Math.exp(-(dist * dist) / 3.4);
                      const isTickHovered = hoveredTickId === proj.id && !isResizing;
                      const isFocalTick = dist < 0.55 || (isTickHovered && !isScrubbingDial);

                      const baseWidth = isInstrument
                        ? 4 + 14 * falloff
                        : 3.5 + 18.5 * falloff;
                      const baseHeight = isInstrument
                        ? 1 + 1.2 * falloff
                        : 1 + 1.75 * falloff;
                      const minOpacity = isResizing || isScrubbingDial ? 0.22 : 0.14;
                      const baseOpacity = minOpacity + (1 - minOpacity) * Math.pow(falloff, 0.85);

                      const widthPx = +(
                        isTickHovered && !isScrubbingDial ? Math.max(baseWidth, 12) : baseWidth
                      ).toFixed(2);
                      const heightPx = +(
                        isTickHovered && !isScrubbingDial ? Math.max(baseHeight, 1.75) : baseHeight
                      ).toFixed(2);
                      const opacity = +(
                        isTickHovered && !isScrubbingDial ? Math.max(baseOpacity, 0.6) : baseOpacity
                      ).toFixed(3);

                      return (
                        <button
                          key={proj.id}
                          type="button"
                          aria-label={`滚动到项目 ${proj.code} ${proj.name}`}
                          onPointerDown={(e) => startDividerInteraction(e, proj.id, idx, true)}
                          onMouseEnter={() => {
                            if (!isResizing && !isScrubbingDial) {
                              setHoveredTickId(proj.id);
                              setHoveredProjectId(proj.id);
                            }
                          }}
                          className={`relative z-10 flex items-center justify-center w-7 focus:outline-none ${
                            denseDial ? 'h-[8px]' : 'h-[10px]'
                          } ${
                            isScrubbingDial
                              ? 'cursor-grabbing'
                              : isResizing
                              ? 'cursor-col-resize'
                              : 'cursor-grab'
                          }`}
                        >
                          {isMac ? (
                            <span
                              className={`block w-[5px] h-[5px] rounded-full transition-[transform,background-color,opacity] duration-100 ${
                                isTickHovered
                                  ? 'scale-100 bg-[#C44536] dark:bg-[#DC685A]'
                                  : 'scale-[0.42] bg-transparent group-hover:bg-neutral-500/45 dark:group-hover:bg-neutral-400/45'
                              }`}
                            />
                          ) : (
                            <span
                              style={
                                {
                                  '--tick-w': `${widthPx}px`,
                                  '--tick-h': `${heightPx}px`,
                                  '--tick-o': opacity,
                                } as React.CSSProperties
                              }
                              className={`block w-[var(--tick-w)] h-[var(--tick-h)] opacity-[var(--tick-o)] ${
                                isInstrument ? 'rounded-[0.5px]' : 'rounded-[1px]'
                              } ${
                                isFocalTick
                                  ? isInstrument
                                    ? 'bg-[#C44536] dark:bg-[#DC685A]'
                                    : 'bg-[#D93829] dark:bg-[#EB5446]'
                                  : isInstrument
                                  ? 'bg-neutral-600 dark:bg-neutral-400'
                                  : 'bg-neutral-900 dark:bg-neutral-100'
                              } ${
                                isScrubbingDial
                                  ? ''
                                  : 'transition-[width,height,opacity,background-color] duration-75 ease-out'
                              }`}
                            />
                          )}
                          {isTickHovered && (
                            <span
                              className={`pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2 py-1 text-[10px] leading-none whitespace-nowrap flex items-center gap-1.5 archival-popover ${
                                isInstrument
                                  ? 'rounded-lg bg-white/90 dark:bg-[#232326]/92 backdrop-blur-md border border-black/[0.09] dark:border-white/[0.13] text-neutral-900 dark:text-neutral-100 shadow-[0_4px_14px_-3px_rgba(0,0,0,0.12)]'
                                  : isMac
                                  ? 'rounded-lg bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] shadow-md'
                                  : 'rounded-md bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] shadow-md'
                              }`}
                            >
                              <span className="font-mono opacity-60 tabular-nums">{proj.code}</span>
                              <span className="font-medium max-w-[140px] truncate">
                                {proj.name}
                              </span>
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })()
            ) : (
              <span className="block w-[14px] h-[2px] rounded-full bg-neutral-400/60 dark:bg-neutral-500/60" />
            )}
          </div>

          {isResizing && (
            <div
              className={`absolute left-6 top-1/2 -translate-y-1/2 px-2.5 py-1 font-mono text-[10px] whitespace-nowrap pointer-events-none tabular-nums ${
                isInstrument
                  ? 'rounded-lg bg-white/92 dark:bg-[#232326]/92 backdrop-blur-md border border-black/[0.09] dark:border-white/[0.13] text-neutral-900 dark:text-neutral-100 shadow-[0_4px_14px_-3px_rgba(0,0,0,0.12)]'
                  : isMac
                  ? 'rounded-lg bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] shadow-md'
                  : 'rounded-md bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] shadow-md'
              }`}
            >
              {Math.round(leftWidthPercent)} : {Math.round(100 - leftWidthPercent)}
            </div>
          )}
        </div>
      </div>
      )}

      {/* Right: Independent Schedule Plane OR Project Spatial Blueprint Plane */}
      {((!isCompactLayout && rightPlaneMode === 'schedule') ||
        (isCompactLayout && mobilePane === 'schedule')) && (
      <SchedulePlane
        projects={projects}
        expandedProjectIds={expandedProjectIds}
        emphasizedProjectIds={emphasizedProjectIds}
        selectedTaskId={selectedTaskId}
        todayIso={todayIso}
        currentHour={currentHour}
        viewMode={scheduleViewMode}
        selectedDate={selectedDate}
        scopeFilter={scheduleFilter}
        uiStyle={uiStyle}
        backlogTrayOpen={showBacklogTray}
        isCompactLayout={isCompactLayout}
        jumpTodayNonce={jumpTodayNonce}
        onChangeViewMode={setScheduleViewMode}
        onChangeDate={setSelectedDate}
        onJumpToday={handleJumpToday}
        onChangeFilter={setScheduleFilter}
        onToggleBacklogTray={() => setShowBacklogTray((prev) => !prev)}
        onSelectTask={handleLocateTaskFromSchedule}
        onToggleTaskDone={handleToggleTaskDone}
        onFocusProjectAndEditTask={(projectId, task) => {
          handleLocateTaskFromSchedule(projectId, task.id);
          setTaskModalState({ projectId, task });
        }}
        onSelectProjectFromSchedule={handleLocateProjectFromSchedule}
        onQuickCreateScheduleTask={(dateIso, startHour) => {
          const activeList = projects.filter((p) => !p.archived);
          if (activeList.length === 0) {
            setShowNewProject(true);
            return;
          }
          setTaskModalState({
            projectId: expandedProjectIds[0] ?? focusedProjectId ?? activeList[0].id,
            task: null,
            defaultDate: dateIso,
            defaultStartHour: startHour,
          });
        }}
        onQuickCreateBacklogTask={() => {
          const activeList = projects.filter((p) => !p.archived);
          if (activeList.length === 0) {
            setShowNewProject(true);
            return;
          }
          setTaskModalState({
            projectId: expandedProjectIds[0] ?? focusedProjectId ?? activeList[0].id,
            task: null,
            defaultDate: '',
          });
        }}
        onScheduleTaskDrop={handleScheduleTaskDrop}
        onUnscheduleTask={handleUnscheduleTask}
        onRescheduleMilestone={handleRescheduleMilestone}
        onResizeTaskDuration={handleResizeTaskDuration}
        onTaskContextMenu={handleOpenTaskContextMenu}
        onSwitchToBlueprint={() => {
          const fallbackId =
            blueprintProjectId ??
            expandedProjectIds[0] ??
            focusedProjectId ??
            projects.find((p) => !p.archived)?.id ??
            projects[0]?.id ??
            null;
          if (fallbackId) setBlueprintProjectId(fallbackId);
          setRightPlaneMode('blueprint');
          if (isCompactLayout) setMobilePane('blueprint');
        }}
      />
      )}

      {((!isCompactLayout && rightPlaneMode === 'blueprint') ||
        (isCompactLayout && mobilePane === 'blueprint')) && (
      <BlueprintPlane
        projects={projects}
        activeProjectId={
          blueprintProjectId ??
          expandedProjectIds[0] ??
          focusedProjectId ??
          projects.find((p) => !p.archived)?.id ??
          projects[0]?.id ??
          null
        }
        selectedTaskId={selectedTaskId}
        todayIso={todayIso}
        uiStyle={uiStyle}
        isCompactLayout={isCompactLayout}
        onSwitchToSchedule={() => {
          setRightPlaneMode('schedule');
          if (isCompactLayout) setMobilePane('schedule');
        }}
        onChangeActiveProject={(pid) => {
          setBlueprintProjectId(pid);
          setFocusedProjectId(pid);
          if (!isCompactLayout) {
            setExpandedProjectIds((prev) => (prev.includes(pid) ? prev : [pid, ...prev]));
          }
        }}
        onUpdateProject={handleUpdateProject}
        onSelectTask={handleLocateTaskFromSchedule}
        onToggleTaskDone={handleToggleTaskDone}
        onEditTask={(projectId, task) => {
          setSelectedTaskId(task.id);
          setTaskModalState({ projectId, task });
        }}
        onJumpToTaskSchedule={(projectId, task) => {
          if (task.scheduledDate) setSelectedDate(task.scheduledDate);
          setSelectedTaskId(task.id);
          setFocusedProjectId(projectId);
          setRightPlaneMode('schedule');
          if (isCompactLayout) setMobilePane('schedule');
        }}
        onCreateBoundTask={handleCreateBoundTaskForBlueprint}
        onNotify={(msg) => showToast(msg, false)}
      />
      )}

      {/* Mobile & Half-Screen Unified Bottom Navigation Bar */}
      {isCompactLayout && (
        <nav
          aria-label="移动端主导航"
          className={`shrink-0 border-t px-1.5 pt-1.5 pb-[calc(env(safe-area-inset-bottom,0px)+0.375rem)] grid grid-cols-5 gap-0.5 select-none ${
            isInstrument
              ? 'border-black/[0.07] dark:border-white/[0.08] bg-white/88 dark:bg-[#19191C]/90 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
              : isMac
              ? 'border-neutral-200/85 dark:border-white/[0.08] bg-[#FAFAFB]/95 dark:bg-[#1C1C1E]/95 backdrop-blur-xl'
              : 'border-black/[0.08] dark:border-white/[0.09] bg-[#F5F5F7] dark:bg-[#141416]'
          }`}
        >
          <button
            type="button"
            onClick={() => setMobilePane('projects')}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] transition-colors cursor-pointer ${
              mobilePane === 'projects'
                ? 'bg-black/[0.06] dark:bg-white/[0.11] text-neutral-950 dark:text-white font-semibold'
                : 'text-neutral-500 dark:text-neutral-400 active:bg-black/[0.04] dark:active:bg-white/[0.06]'
            }`}
          >
            <span className="relative">
              <FolderKanban strokeWidth={mobilePane === 'projects' ? 2 : 1.7} className="w-[18px] h-[18px]" />
              {activeBlockerProjectsCount > 0 && (
                <span
                  aria-label={`${activeBlockerProjectsCount} 个含卡点项目`}
                  className={`absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full ${
                    isModern ? 'bg-[#C44536] dark:bg-[#DC685A]' : 'bg-[#D93829] dark:bg-[#EB5446]'
                  }`}
                />
              )}
            </span>
            <span>项目</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRightPlaneMode('schedule');
              setMobilePane('schedule');
            }}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] transition-colors cursor-pointer ${
              mobilePane === 'schedule'
                ? 'bg-black/[0.06] dark:bg-white/[0.11] text-neutral-950 dark:text-white font-semibold'
                : 'text-neutral-500 dark:text-neutral-400 active:bg-black/[0.04] dark:active:bg-white/[0.06]'
            }`}
          >
            <span className="relative">
              <CalendarDays strokeWidth={mobilePane === 'schedule' ? 2 : 1.7} className="w-[18px] h-[18px]" />
              {todayActiveTasksCount > 0 && (
                <span className="absolute -top-1 -right-2.5 min-w-[14px] h-[14px] px-0.5 rounded-full font-mono text-[9px] leading-[14px] text-center bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-semibold">
                  {todayActiveTasksCount > 9 ? '9+' : todayActiveTasksCount}
                </span>
              )}
            </span>
            <span>日程</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRightPlaneMode('blueprint');
              setMobilePane('blueprint');
            }}
            className={`relative flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] transition-colors cursor-pointer ${
              mobilePane === 'blueprint'
                ? 'bg-black/[0.06] dark:bg-white/[0.11] text-neutral-950 dark:text-white font-semibold'
                : 'text-neutral-500 dark:text-neutral-400 active:bg-black/[0.04] dark:active:bg-white/[0.06]'
            }`}
          >
            <Compass strokeWidth={mobilePane === 'blueprint' ? 2 : 1.7} className="w-[18px] h-[18px]" />
            <span>总图</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDailyReport(true)}
            className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] text-neutral-500 dark:text-neutral-400 active:bg-black/[0.04] dark:active:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <FileText strokeWidth={1.7} className="w-[18px] h-[18px]" />
            <span>简报</span>
          </button>

          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-xl text-[10px] text-neutral-500 dark:text-neutral-400 active:bg-black/[0.04] dark:active:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <span className="relative">
              <Settings strokeWidth={1.7} className="w-[18px] h-[18px]" />
              {cloudSync.migrationPrompt && (
                <span
                  aria-label="云端档案待确认"
                  className="absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full bg-[#C44536] dark:bg-[#DC685A]"
                />
              )}
            </span>
            <span>设置</span>
          </button>
        </nav>
      )}

      {/* Desktop Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          title={contextMenu.title}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Command Palette (Cmd+K) */}
      {showCommandPalette && (
        <CommandPaletteModal
          projects={projects}
          viewMode={scheduleViewMode}
          theme={settings.theme}
          uiStyle={uiStyle}
          compactIndex={settings.compactIndex}
          schedulingMode={schedulingMode}
          backlogTrayOpen={showBacklogTray}
          canUndo={historyPast.length > 0}
          onSelectProject={handleExpandProject}
          onSelectTask={(projectId, task) => {
            handleExpandProject(projectId);
            setSelectedTaskId(task.id);
            if (task.scheduledDate) setSelectedDate(task.scheduledDate);
            setTaskModalState({ projectId, task });
          }}
          onNewProject={() => setShowNewProject(true)}
          onNewTask={() => {
            const activeList = projects.filter((p) => !p.archived);
            if (activeList.length === 0) {
              setShowNewProject(true);
              return;
            }
            setTaskModalState({
              projectId: expandedProjectIds[0] ?? focusedProjectId ?? activeList[0].id,
              task: null,
              defaultDate: selectedDate,
            });
          }}
          onSwitchViewMode={setScheduleViewMode}
          onToggleSchedulingMode={handleToggleSchedulingMode}
          onToggleBacklogTray={() => setShowBacklogTray((prev) => !prev)}
          onJumpToday={handleJumpToday}
          onCycleTheme={() =>
            handleUpdateSettings((prev) => ({
              ...prev,
              theme:
                prev.theme === 'light'
                  ? 'dark'
                  : prev.theme === 'dark'
                  ? 'system'
                  : 'light',
            }))
          }
          onToggleUiStyle={() =>
            handleUpdateSettings((prev) => {
              const current = prev.uiStyle ?? 'macos';
              const next: UiStyle =
                current === 'macos'
                  ? 'instrument'
                  : current === 'instrument'
                  ? 'helix'
                  : 'macos';
              return { ...prev, uiStyle: next };
            })
          }
          onToggleCompact={() =>
            handleUpdateSettings((prev) => ({ ...prev, compactIndex: !prev.compactIndex }))
          }
          onOpenDailyReport={() => setShowDailyReport(true)}
          onUndo={handleUndo}
          onOpenSettings={() => setShowSettings(true)}
          onClose={() => setShowCommandPalette(false)}
        />
      )}

      {/* Modals */}
      {showNewProject && (
        <NewProjectModal
          nextCode={nextCode}
          nextShade={nextShade}
          todayIso={todayIso}
          uiStyle={uiStyle}
          onCreate={handleCreateProject}
          onClose={() => setShowNewProject(false)}
        />
      )}

      {showDailyReport && (
        <DailyReportModal
          projects={projects}
          todayIso={todayIso}
          selectedDate={selectedDate}
          uiStyle={uiStyle}
          onCopied={(msg) => showToast(msg, false)}
          onClose={() => setShowDailyReport(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          projects={projects}
          cloudAccount={cloudAccountProps}
          safetySnapshot={safetySnapshot}
          reminderPrefs={reminderPrefs}
          onUpdateReminderPrefs={handleUpdateReminderPrefs}
          onTestReminderPopup={() => {
            setShowSettings(false);
            handleTriggerTestReminder();
          }}
          onUpdateSettings={handleUpdateSettings}
          onImportProjects={handleImportProjects}
          onRestoreSafetySnapshot={handleRestoreSafetySnapshot}
          onResetDemoData={handleResetDemoData}
          onClose={() => setShowSettings(false)}
        />
      )}

      {taskModalState && (
        <TaskEditorModal
          task={taskModalState.task}
          defaultDate={taskModalState.defaultDate ?? selectedDate}
          defaultStartHour={taskModalState.defaultStartHour}
          todayIso={todayIso}
          projects={projects}
          initialProjectId={taskModalState.projectId}
          uiStyle={uiStyle}
          onSave={handleSaveTaskModal}
          onDelete={taskModalState.task ? handleDeleteTaskFromModal : undefined}
          onClose={() => setTaskModalState(null)}
        />
      )}

      {/* Desktop Todo-Style Floating Reminder Popups (in-page for Web/PWA; OS-level window in Electron desktop) */}
      {!isDesktopApp() && (
        <ReminderPopupStack
          popups={activeReminders}
          uiStyle={uiStyle}
          isCompactLayout={isCompactLayout}
          onCompleteTask={handleCompleteReminderTask}
          onSnooze={handleSnoozeReminder}
          onLocate={handleLocateReminderPopup}
          onDismiss={(id) => setActiveReminders((prev) => prev.filter((item) => item.id !== id))}
          onDismissAll={() => setActiveReminders([])}
        />
      )}

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator uiStyle={uiStyle} compactBottomOffset={isCompactLayout} />

      {/* Theme-Unified Monochrome Action Toast with Undo */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`archival-popover fixed left-1/2 -translate-x-1/2 z-[130] max-w-[calc(100vw-24px)] px-4 py-2.5 flex items-center gap-3 text-xs select-none ${
            isCompactLayout
              ? 'bottom-[calc(env(safe-area-inset-bottom,0px)+4.5rem)]'
              : 'bottom-5'
          } ${
            isInstrument
              ? 'bg-white/92 dark:bg-[#1E1E22]/92 backdrop-blur-2xl text-neutral-900 dark:text-neutral-100 border border-black/[0.1] dark:border-white/[0.15] rounded-2xl shadow-[0_14px_36px_-10px_rgba(0,0,0,0.16),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_14px_38px_-10px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.08)]'
              : isMac
              ? 'bg-[#1C1C1E]/95 text-white dark:bg-[#F2F2F4]/95 dark:text-[#161617] backdrop-blur-md rounded-xl shadow-[0_12px_32px_-8px_rgba(0,0,0,0.26)]'
              : 'bg-[#18181A]/95 text-white dark:bg-[#F4F4F5]/95 dark:text-[#111112] backdrop-blur-md rounded-lg shadow-[0_12px_32px_-8px_rgba(0,0,0,0.28)]'
          }`}
        >
          <span className="truncate">{toast.message}</span>
          {toast.canUndo && historyPast.length > 0 && (
            <button
              type="button"
              onClick={() => {
                handleUndo();
                setToast(null);
              }}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-[11px] shrink-0 cursor-pointer transition-colors ${
                isInstrument
                  ? 'bg-black/[0.06] dark:bg-white/[0.12] hover:bg-black/[0.11] dark:hover:bg-white/[0.18] text-neutral-800 dark:text-neutral-100'
                  : 'bg-white/15 dark:bg-black/10 hover:bg-white/25 dark:hover:bg-black/15'
              }`}
            >
              <Undo2 strokeWidth={1.7} className="w-3 h-3" />
              撤销
            </button>
          )}
        </div>
      )}
    </div>
  );
}
