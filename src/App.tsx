import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Undo2 } from 'lucide-react';
import { ContextMenu, ContextMenuItem } from './components/ArchivalControls';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { LeftWorkspace } from './components/LeftWorkspace';
import { NewProjectModal } from './components/NewProjectModal';
import { SchedulePlane } from './components/SchedulePlane';
import { SettingsModal } from './components/SettingsModal';
import { TaskEditorModal } from './components/TaskEditorModal';
import { createSeedProjects } from './data/seedProjects';
import {
  AppSettings,
  Project,
  ScheduleScopeFilter,
  ScheduleViewMode,
  Task,
  TaskStatus,
  ToastNotice,
} from './types';
import {
  addDays,
  getCurrentHourFloat,
  getNextMondayISO,
  getNextProjectCode,
  getTodayISO,
} from './utils/date';

const STORAGE_PROJECTS_KEY = 'helix_archive_projects_v1';
const STORAGE_SETTINGS_KEY = 'helix_archive_settings_v2';
const STORAGE_SPLIT_KEY = 'helix_archive_split_v1';

const DEFAULT_SPLIT_PERCENT = 40;
const MAX_UNDO_HISTORY = 30;

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  defaultScheduleView: 'week',
  compactIndex: false,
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
  const [isDividerTracking, setIsDividerTracking] = useState(false);
  const [hoveredTickId, setHoveredTickId] = useState<string | null>(null);

  // Real-time system clock (refreshes every 60s and on window focus)
  const [todayIso, setTodayIso] = useState<string>(getTodayISO);
  const [currentHour, setCurrentHour] = useState<number>(getCurrentHourFloat);

  const containerRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const dividerDragRef = useRef<{
    startX: number;
    didDrag: boolean;
    pendingProjectId: string | null;
  } | null>(null);

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [focusedProjectId, setFocusedProjectId] = useState<string | null>(
    () => loadInitialProjects().find((p) => !p.archived)?.id ?? null
  );
  const [hoveredProjectId, setHoveredProjectId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  // Right-side independent Schedule Plane state
  const [scheduleViewMode, setScheduleViewMode] = useState<ScheduleViewMode>(
    () => loadInitialSettings().defaultScheduleView
  );
  const [selectedDate, setSelectedDate] = useState<string>(getTodayISO);
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleScopeFilter>('all');

  // Modals, Command Palette, Context Menu & Toast
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [contextMenu, setContextMenu] = useState<ActiveContextMenu | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [taskModalState, setTaskModalState] = useState<{
    projectId: string;
    task: Task | null;
    defaultDate?: string;
    defaultStartHour?: number;
  } | null>(null);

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

  // Commit projects with Undo snapshot
  const commitProjects = useCallback(
    (updater: (prev: Project[]) => Project[], notice?: { message: string; canUndo?: boolean }) => {
      setProjects((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        setHistoryPast((past) => [...past.slice(-(MAX_UNDO_HISTORY - 1)), prev]);
        setHistoryFuture([]);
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
        return next;
      });
      showToast('已重做操作', false);
      return future.slice(1);
    });
  }, [showToast]);

  // Persist projects
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(projects));
    } catch {
      // Ignore quota errors
    }
  }, [projects]);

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
    const mq = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark =
        settings.theme === 'dark' || (settings.theme === 'system' && mq.matches);
      if (isDark) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    };

    applyTheme();
    if (settings.theme === 'system') {
      mq.addEventListener('change', applyTheme);
      return () => mq.removeEventListener('change', applyTheme);
    }
  }, [settings]);

  // Draggable split divider & watch-dial tick pointer handling
  const startDividerInteraction = useCallback(
    (e: React.PointerEvent, projectId: string | null = null) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      dividerDragRef.current = {
        startX: e.clientX,
        didDrag: false,
        pendingProjectId: projectId,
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
      if (!drag.didDrag && Math.abs(e.clientX - drag.startX) > 3) {
        drag.didDrag = true;
        setIsResizing(true);
        setHoveredTickId(null);
      }
      if (!drag.didDrag) return;
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawPercent = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.max(26, Math.min(72, Math.round(rawPercent * 10) / 10));
      setLeftWidthPercent(clamped);
    };

    const handlePointerUp = () => {
      const drag = dividerDragRef.current;
      if (drag && !drag.didDrag && drag.pendingProjectId) {
        setActiveProjectId(drag.pendingProjectId);
        setFocusedProjectId(drag.pendingProjectId);
      }
      dividerDragRef.current = null;
      setIsDividerTracking(false);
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
  }, [isDividerTracking]);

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
        } else if (showNewProject) {
          setShowNewProject(false);
        } else if (showSettings) {
          setShowSettings(false);
        } else if (activeProjectId !== null) {
          setActiveProjectId(null);
        }
        return;
      }

      // Single-key shortcuts (only when no modal/overlay is open and not typing)
      if (
        isTyping ||
        mod ||
        e.altKey ||
        showCommandPalette ||
        showNewProject ||
        showSettings ||
        taskModalState
      ) {
        return;
      }

      if (e.key === 'n') {
        e.preventDefault();
        const defaultProj =
          activeProjectId ?? focusedProjectId ?? projects.find((p) => !p.archived)?.id;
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
      } else if (e.key.toLowerCase() === 't') {
        e.preventDefault();
        setSelectedDate(todayIso);
      } else if (e.key === '[') {
        e.preventDefault();
        setSelectedDate((prev) => addDays(prev, scheduleViewMode === 'day' ? -1 : -7));
      } else if (e.key === ']') {
        e.preventDefault();
        setSelectedDate((prev) => addDays(prev, scheduleViewMode === 'day' ? 1 : 7));
      } else if (/^[1-9]$/.test(e.key)) {
        const idx = Number(e.key) - 1;
        const activeList = projects.filter((p) => !p.archived);
        const targetProj = activeList[idx];
        if (targetProj) {
          e.preventDefault();
          setActiveProjectId((prev) => (prev === targetProj.id ? null : targetProj.id));
          setFocusedProjectId(targetProj.id);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    contextMenu,
    showCommandPalette,
    taskModalState,
    showNewProject,
    showSettings,
    activeProjectId,
    focusedProjectId,
    projects,
    selectedDate,
    todayIso,
    scheduleViewMode,
    handleUndo,
    handleRedo,
  ]);

  const handleSelectProject = (projectId: string) => {
    setActiveProjectId(projectId);
    setFocusedProjectId(projectId);
  };

  const handleCollapseAll = () => {
    setActiveProjectId(null);
  };

  const handleUpdateProject = (updated: Project) => {
    commitProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleArchiveProject = (projectId: string, archived: boolean) => {
    const projName = projects.find((p) => p.id === projectId)?.name ?? '项目';
    commitProjects(
      (prev) => prev.map((p) => (p.id === projectId ? { ...p, archived } : p)),
      { message: archived ? `已归档「${projName}」` : `已恢复「${projName}」`, canUndo: true }
    );
    if (archived && activeProjectId === projectId) {
      setActiveProjectId(null);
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
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
    }
  };

  const handleCreateProject = (newProj: Project) => {
    commitProjects((prev) => [...prev, newProj], {
      message: `已创建档案 ${newProj.code} · ${newProj.name}`,
      canUndo: true,
    });
    setActiveProjectId(newProj.id);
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
    const fresh = createSeedProjects(todayIso);
    commitProjects(() => fresh, { message: '已恢复 5 份示例档案', canUndo: true });
    setActiveProjectId(null);
    setFocusedProjectId(fresh[0]?.id ?? null);
    setSelectedDate(todayIso);
    setLeftWidthPercent(DEFAULT_SPLIT_PERCENT);
  };

  const handleImportProjects = (imported: Project[]) => {
    commitProjects(() => imported, {
      message: `已导入 ${imported.length} 份项目档案`,
      canUndo: true,
    });
    setActiveProjectId(null);
    setFocusedProjectId(imported.find((p) => !p.archived)?.id ?? null);
  };

  // Context Menu Builders
  const handleOpenTaskContextMenu = (e: React.MouseEvent, projectId: string, task: Task) => {
    const proj = projects.find((p) => p.id === projectId);
    const items: ContextMenuItem[] = [
      {
        id: 'edit',
        label: '编辑任务详情',
        onSelect: () => {
          setActiveProjectId(projectId);
          setFocusedProjectId(projectId);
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
              id: 'sched-clear',
              label: '清除排期（移入未排期）',
              onSelect: () => handleScheduleTaskDrop(projectId, task.id, '', undefined, true),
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
    const isExpanded = activeProjectId === project.id;
    const activeList = projects.filter((p) => !p.archived);
    const activeIdx = activeList.findIndex((p) => p.id === project.id);

    const items: ContextMenuItem[] = [
      {
        id: 'toggle-expand',
        label: isExpanded ? '收起档案' : '展开项目档案',
        onSelect: () => {
          if (isExpanded) {
            setActiveProjectId(null);
          } else {
            handleSelectProject(project.id);
          }
        },
      },
      {
        id: 'new-task',
        label: '向此项目新增任务',
        onSelect: () => {
          handleSelectProject(project.id);
          setTaskModalState({ projectId: project.id, task: null, defaultDate: selectedDate });
        },
      },
      ...(!project.archived && activeIdx > 0
        ? [
            {
              id: 'move-up',
              label: '档案上移一位',
              dividerBefore: true,
              onSelect: () => handleReorderProject(project.id, -1),
            },
          ]
        : []),
      ...(!project.archived && activeIdx >= 0 && activeIdx < activeList.length - 1
        ? [
            {
              id: 'move-down',
              label: '档案下移一位',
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
  const emphasizedProjectId = hoveredProjectId ?? activeProjectId ?? focusedProjectId;
  const activeProjects = projects.filter((p) => !p.archived);
  const rawActiveTickIndex = activeProjects.findIndex((p) => p.id === emphasizedProjectId);
  const activeTickIndex = rawActiveTickIndex >= 0 ? rawActiveTickIndex : 0;

  return (
    <div
      ref={containerRef}
      className={`h-screen w-screen overflow-hidden flex bg-[#F5F5F7] dark:bg-[#111113] text-neutral-900 dark:text-neutral-100 ${
        isResizing ? 'cursor-col-resize select-none' : ''
      }`}
    >
      {/* Left: Project Overview & In-Place Expanding Workspace */}
      <LeftWorkspace
        projects={projects}
        activeProjectId={activeProjectId}
        emphasizedProjectId={emphasizedProjectId}
        selectedTaskId={selectedTaskId}
        todayIso={todayIso}
        widthPercent={leftWidthPercent}
        compactIndex={settings.compactIndex}
        canUndo={historyPast.length > 0}
        onUndo={handleUndo}
        onSelectProject={handleSelectProject}
        onHoverProjectChange={setHoveredProjectId}
        onSelectTask={(taskId) => setSelectedTaskId((prev) => (prev === taskId ? null : taskId))}
        onCollapseAll={handleCollapseAll}
        onUpdateProject={handleUpdateProject}
        onArchiveProject={handleArchiveProject}
        onDeleteProject={handleDeleteProject}
        onOpenNewProject={() => setShowNewProject(true)}
        onOpenCommandPalette={() => setShowCommandPalette(true)}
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
        onTaskContextMenu={handleOpenTaskContextMenu}
        onProjectContextMenu={handleOpenProjectContextMenu}
      />

      {/* Draggable Vertical Split Divider with Watch-Dial Horizontal Project Ticks */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="拖动调整左右面板比例（双击重置为 4:6，点击刻度可切换项目）"
        title="左右拖动调整比例 · 双击重置为 4:6"
        onPointerDown={(e) => startDividerInteraction(e, null)}
        onDoubleClick={() => setLeftWidthPercent(DEFAULT_SPLIT_PERCENT)}
        className="relative w-px bg-black/[0.06] dark:bg-white/[0.07] shrink-0 group cursor-col-resize z-30 select-none"
      >
        <div className="absolute inset-y-0 -left-2.5 -right-2.5 flex items-center justify-center">
          {/* Watch-dial horizontal tick stack */}
          <div
            className="relative flex flex-col items-center py-2"
            onMouseLeave={() => {
              if (!isResizing) {
                setHoveredTickId(null);
                setHoveredProjectId(null);
              }
            }}
          >
            {activeProjects.length > 0 ? (
              activeProjects.map((proj, idx) => {
                const dist = Math.abs(idx - activeTickIndex);
                const isTickHovered = hoveredTickId === proj.id && !isResizing;

                // Horological falloff: widest & thickest at current project, tapering and fading outward
                let tickGeometry = 'w-[4px] h-px bg-neutral-500 dark:bg-neutral-500';
                let tickOpacity = isResizing ? 'opacity-35' : 'opacity-[0.14]';
                if (dist === 0) {
                  tickGeometry = 'w-[20px] h-[2.5px] bg-neutral-900 dark:bg-neutral-100';
                  tickOpacity = 'opacity-100';
                } else if (dist === 1) {
                  tickGeometry = 'w-[13px] h-[1.75px] bg-neutral-800 dark:bg-neutral-200';
                  tickOpacity = isResizing ? 'opacity-65' : 'opacity-50';
                } else if (dist === 2) {
                  tickGeometry = 'w-[9px] h-[1.25px] bg-neutral-700 dark:bg-neutral-300';
                  tickOpacity = isResizing ? 'opacity-50' : 'opacity-30';
                } else if (dist === 3) {
                  tickGeometry = 'w-[6px] h-px bg-neutral-600 dark:bg-neutral-400';
                  tickOpacity = isResizing ? 'opacity-40' : 'opacity-[0.18]';
                }

                return (
                  <button
                    key={proj.id}
                    type="button"
                    aria-label={`定位到项目 ${proj.code} ${proj.name}`}
                    onPointerDown={(e) => startDividerInteraction(e, proj.id)}
                    onMouseEnter={() => {
                      if (!isResizing) {
                        setHoveredTickId(proj.id);
                        setHoveredProjectId(proj.id);
                      }
                    }}
                    className={`relative flex items-center justify-center w-7 py-[3.5px] focus:outline-none ${
                      isResizing ? 'cursor-col-resize' : 'cursor-pointer'
                    }`}
                  >
                    <span
                      className={`block rounded-full transition-[width,height,opacity,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${tickGeometry} ${tickOpacity}`}
                    />
                    {isTickHovered && (
                      <span className="pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded-md bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] text-[10px] leading-none whitespace-nowrap shadow-md flex items-center gap-1.5 archival-popover">
                        <span className="font-mono opacity-65 tabular-nums">{proj.code}</span>
                        <span className="font-medium max-w-[140px] truncate">{proj.name}</span>
                      </span>
                    )}
                  </button>
                );
              })
            ) : (
              <span className="block w-[14px] h-[2px] rounded-full bg-neutral-400/60 dark:bg-neutral-500/60" />
            )}
          </div>

          {isResizing && (
            <div className="absolute left-6 top-1/2 -translate-y-1/2 px-2.5 py-1 bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] font-mono text-[10px] rounded-lg whitespace-nowrap pointer-events-none shadow-md tabular-nums">
              {Math.round(leftWidthPercent)} : {Math.round(100 - leftWidthPercent)}
            </div>
          )}
        </div>
      </div>

      {/* Right: Independent Day / Week Schedule Plane */}
      <SchedulePlane
        projects={projects}
        activeProjectId={activeProjectId}
        emphasizedProjectId={emphasizedProjectId}
        selectedTaskId={selectedTaskId}
        todayIso={todayIso}
        currentHour={currentHour}
        viewMode={scheduleViewMode}
        selectedDate={selectedDate}
        scopeFilter={scheduleFilter}
        onChangeViewMode={setScheduleViewMode}
        onChangeDate={setSelectedDate}
        onChangeFilter={setScheduleFilter}
        onSelectTask={(projectId, taskId) => {
          setFocusedProjectId(projectId);
          setSelectedTaskId((prev) => (prev === taskId ? null : taskId));
        }}
        onToggleTaskDone={handleToggleTaskDone}
        onFocusProjectAndEditTask={(projectId, task) => {
          setActiveProjectId(projectId);
          setFocusedProjectId(projectId);
          setSelectedTaskId(task.id);
          setTaskModalState({ projectId, task });
        }}
        onSelectProjectFromSchedule={(projectId) => {
          setActiveProjectId(projectId);
          setFocusedProjectId(projectId);
        }}
        onQuickCreateScheduleTask={(dateIso, startHour) => {
          const activeList = projects.filter((p) => !p.archived);
          if (activeList.length === 0) {
            setShowNewProject(true);
            return;
          }
          setTaskModalState({
            projectId: activeProjectId ?? focusedProjectId ?? activeList[0].id,
            task: null,
            defaultDate: dateIso,
            defaultStartHour: startHour,
          });
        }}
        onScheduleTaskDrop={handleScheduleTaskDrop}
        onResizeTaskDuration={handleResizeTaskDuration}
        onTaskContextMenu={handleOpenTaskContextMenu}
      />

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
          compactIndex={settings.compactIndex}
          canUndo={historyPast.length > 0}
          onSelectProject={handleSelectProject}
          onSelectTask={(projectId, task) => {
            setActiveProjectId(projectId);
            setFocusedProjectId(projectId);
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
              projectId: activeProjectId ?? focusedProjectId ?? activeList[0].id,
              task: null,
              defaultDate: selectedDate,
            });
          }}
          onSwitchViewMode={setScheduleViewMode}
          onJumpToday={() => setSelectedDate(todayIso)}
          onCycleTheme={() =>
            setSettings((prev) => ({
              ...prev,
              theme:
                prev.theme === 'light'
                  ? 'dark'
                  : prev.theme === 'dark'
                  ? 'system'
                  : 'light',
            }))
          }
          onToggleCompact={() =>
            setSettings((prev) => ({ ...prev, compactIndex: !prev.compactIndex }))
          }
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
          onCreate={handleCreateProject}
          onClose={() => setShowNewProject(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          projects={projects}
          onUpdateSettings={setSettings}
          onImportProjects={handleImportProjects}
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
          onSave={handleSaveTaskModal}
          onDelete={taskModalState.task ? handleDeleteTaskFromModal : undefined}
          onClose={() => setTaskModalState(null)}
        />
      )}

      {/* Subtle Monochrome Action Toast with Undo */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="archival-popover fixed bottom-5 left-1/2 -translate-x-1/2 z-[130] px-4 py-2.5 bg-[#18181A]/95 text-white dark:bg-[#F4F4F5]/95 dark:text-[#111112] backdrop-blur-md rounded-xl shadow-[0_12px_32px_-8px_rgba(0,0,0,0.28)] flex items-center gap-3 text-xs select-none"
        >
          <span>{toast.message}</span>
          {toast.canUndo && historyPast.length > 0 && (
            <button
              type="button"
              onClick={() => {
                handleUndo();
                setToast(null);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 bg-white/15 dark:bg-black/10 hover:bg-white/25 dark:hover:bg-black/15 rounded-md font-mono text-[11px] cursor-pointer transition-colors"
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
