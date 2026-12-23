import { useEffect, useRef, useState } from 'react';
import { LeftWorkspace } from './components/LeftWorkspace';
import { NewProjectModal } from './components/NewProjectModal';
import { SchedulePlane } from './components/SchedulePlane';
import { SettingsModal } from './components/SettingsModal';
import { TaskEditorModal } from './components/TaskEditorModal';
import { SEED_PROJECTS } from './data/seedProjects';
import {
  AppSettings,
  Project,
  ScheduleScopeFilter,
  ScheduleViewMode,
  Task,
  TaskStatus,
} from './types';
import { TODAY_ISO } from './utils/date';

const STORAGE_PROJECTS_KEY = 'helix_archive_projects_v1';
const STORAGE_SETTINGS_KEY = 'helix_archive_settings_v2';
const STORAGE_SPLIT_KEY = 'helix_archive_split_v1';

const DEFAULT_SPLIT_PERCENT = 40; // 默认左 4 右 6

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  defaultScheduleView: 'week', // 右侧默认呈现周视图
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
  return SEED_PROJECTS;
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

export default function App() {
  const [projects, setProjects] = useState<Project[]>(loadInitialProjects);
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [leftWidthPercent, setLeftWidthPercent] = useState<number>(loadInitialSplit);
  const [isResizing, setIsResizing] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  // Start in folded overview mode so users see the stacked archive index;
  // focusedProjectId defaults to the first project so its tasks stand out on the right.
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [focusedProjectId, setFocusedProjectId] = useState<string | null>(
    () => loadInitialProjects()[0]?.id ?? null
  );
  const [hoveredProjectId, setHoveredProjectId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  // Right-side independent Schedule Plane state — preserved when left projects switch!
  const [scheduleViewMode, setScheduleViewMode] = useState<ScheduleViewMode>(
    () => loadInitialSettings().defaultScheduleView
  );
  const [selectedDate, setSelectedDate] = useState<string>(TODAY_ISO);
  const [scheduleFilter, setScheduleFilter] = useState<ScheduleScopeFilter>('all');

  // Modals
  const [showNewProject, setShowNewProject] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [taskModalState, setTaskModalState] = useState<{
    projectId: string;
    task: Task | null;
    allowProjectPick?: boolean;
    defaultDate?: string;
  } | null>(null);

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

  // Persist settings & apply .dark class
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota errors
    }
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings]);

  // Draggable split divider pointer handling
  useEffect(() => {
    if (!isResizing) return;

    const handlePointerMove = (e: PointerEvent) => {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawPercent = ((e.clientX - rect.left) / rect.width) * 100;
      const clamped = Math.max(26, Math.min(72, Math.round(rawPercent * 10) / 10));
      setLeftWidthPercent(clamped);
    };

    const handlePointerUp = () => {
      setIsResizing(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isResizing]);

  // Keyboard shortcut: Esc closes modals or folds active project back to overview
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (taskModalState) {
        setTaskModalState(null);
      } else if (showNewProject) {
        setShowNewProject(false);
      } else if (showSettings) {
        setShowSettings(false);
      } else if (activeProjectId !== null) {
        setActiveProjectId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [taskModalState, showNewProject, showSettings, activeProjectId]);

  const handleSelectProject = (projectId: string) => {
    setActiveProjectId(projectId);
    setFocusedProjectId(projectId);
  };

  const handleCollapseAll = () => {
    setActiveProjectId(null);
  };

  const handleUpdateProject = (updated: Project) => {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  };

  const handleDeleteProject = (projectId: string) => {
    setProjects((prev) => {
      const remaining = prev.filter((p) => p.id !== projectId);
      if (focusedProjectId === projectId) {
        setFocusedProjectId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
    if (activeProjectId === projectId) {
      setActiveProjectId(null);
    }
  };

  const handleCreateProject = (newProj: Project) => {
    setProjects((prev) => [...prev, newProj]);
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
    setProjects((prev) =>
      prev.map((p) => (p.id === projectId ? { ...p, tasks: [newTask, ...p.tasks] } : p))
    );
  };

  const handleMoveTaskStatus = (projectId: string, taskId: string, nextStatus: TaskStatus) => {
    setProjects((prev) =>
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
    setProjects((prev) =>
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
    startHour?: number
  ) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id === projectId
          ? {
              ...p,
              tasks: p.tasks.map((t) =>
                t.id === taskId
                  ? {
                      ...t,
                      scheduledDate: dateIso,
                      ...(startHour !== undefined
                        ? { startHour, durationHours: t.durationHours ?? 1 }
                        : {}),
                    }
                  : t
              ),
            }
          : p
      )
    );
  };

  const handleSaveTaskModal = (
    taskData: Omit<Task, 'id'>,
    existingId?: string,
    chosenProjectId?: string
  ) => {
    if (!taskModalState) return;
    const targetProjectId = chosenProjectId || taskModalState.projectId;

    if (existingId) {
      setProjects((prev) =>
        prev.map((p) =>
          p.id === targetProjectId
            ? {
                ...p,
                tasks: p.tasks.map((t) => (t.id === existingId ? { ...taskData, id: existingId } : t)),
              }
            : p
        )
      );
    } else {
      const created: Task = { ...taskData, id: `t-${Date.now()}` };
      setProjects((prev) =>
        prev.map((p) =>
          p.id === targetProjectId ? { ...p, tasks: [created, ...p.tasks] } : p
        )
      );
    }
    setTaskModalState(null);
  };

  const handleDeleteTask = (taskId: string) => {
    if (!taskModalState) return;
    const targetProjectId = taskModalState.projectId;
    setProjects((prev) =>
      prev.map((p) =>
        p.id === targetProjectId
          ? { ...p, tasks: p.tasks.filter((t) => t.id !== taskId) }
          : p
      )
    );
    setTaskModalState(null);
  };

  const handleResetDemoData = () => {
    setProjects(SEED_PROJECTS);
    setActiveProjectId(null);
    setFocusedProjectId(SEED_PROJECTS[0]?.id ?? null);
    setSelectedDate(TODAY_ISO);
    setLeftWidthPercent(DEFAULT_SPLIT_PERCENT);
  };

  const nextCode = String(projects.length + 1).padStart(2, '0');
  const nextShade = (projects.length % 5) as Project['swatchShade'];
  const emphasizedProjectId = hoveredProjectId ?? activeProjectId ?? focusedProjectId;

  return (
    <div
      ref={containerRef}
      className={`h-screen w-screen overflow-hidden flex bg-[#F6F6F4] dark:bg-[#121211] text-neutral-900 dark:text-neutral-100 ${
        isResizing ? 'cursor-col-resize select-none' : ''
      }`}
    >
      {/* Left: Project Overview & In-Place Expanding Workspace (Default 40%) */}
      <LeftWorkspace
        projects={projects}
        activeProjectId={activeProjectId}
        emphasizedProjectId={emphasizedProjectId}
        selectedTaskId={selectedTaskId}
        widthPercent={leftWidthPercent}
        compactIndex={settings.compactIndex}
        onSelectProject={handleSelectProject}
        onHoverProjectChange={setHoveredProjectId}
        onSelectTask={(taskId) => setSelectedTaskId((prev) => (prev === taskId ? null : taskId))}
        onCollapseAll={handleCollapseAll}
        onUpdateProject={handleUpdateProject}
        onDeleteProject={handleDeleteProject}
        onOpenNewProject={() => setShowNewProject(true)}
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
      />

      {/* Draggable Vertical Split Divider */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="拖动调整左右面板比例（双击重置为 4:6）"
        title="拖动调整左右比例 · 双击重置为 4:6"
        onPointerDown={(e) => {
          e.preventDefault();
          setIsResizing(true);
        }}
        onDoubleClick={() => setLeftWidthPercent(DEFAULT_SPLIT_PERCENT)}
        className="relative w-px bg-neutral-300 dark:bg-neutral-800 shrink-0 group cursor-col-resize z-30"
      >
        {/* Invisible wider pointer grab zone + centered handle & ratio badge */}
        <div className="absolute inset-y-0 -left-1.5 -right-1.5 flex items-center justify-center">
          <div
            className={`w-[3px] h-10 rounded-[1px] transition-colors ${
              isResizing
                ? 'bg-neutral-900 dark:bg-neutral-100'
                : 'bg-transparent group-hover:bg-neutral-500 dark:group-hover:bg-neutral-400'
            }`}
          />
          {isResizing && (
            <div className="absolute left-4 top-1/2 -translate-y-1/2 px-2 py-0.5 bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-mono text-[10px] rounded-[2px] whitespace-nowrap pointer-events-none shadow-sm">
              {Math.round(leftWidthPercent)} : {Math.round(100 - leftWidthPercent)}
            </div>
          )}
        </div>
      </div>

      {/* Right: Independent Day / Week Schedule Plane (Default 60%, Week View) */}
      <SchedulePlane
        projects={projects}
        activeProjectId={activeProjectId}
        emphasizedProjectId={emphasizedProjectId}
        selectedTaskId={selectedTaskId}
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
        onQuickCreateScheduleTask={(dateIso) => {
          if (projects.length === 0) {
            setShowNewProject(true);
            return;
          }
          setTaskModalState({
            projectId: activeProjectId ?? focusedProjectId ?? projects[0].id,
            task: null,
            allowProjectPick: true,
            defaultDate: dateIso,
          });
        }}
        onScheduleTaskDrop={handleScheduleTaskDrop}
      />

      {/* Modals */}
      {showNewProject && (
        <NewProjectModal
          nextCode={nextCode}
          nextShade={nextShade}
          onCreate={handleCreateProject}
          onClose={() => setShowNewProject(false)}
        />
      )}

      {showSettings && (
        <SettingsModal
          settings={settings}
          onUpdateSettings={setSettings}
          onResetDemoData={handleResetDemoData}
          onClose={() => setShowSettings(false)}
        />
      )}

      {taskModalState && (
        <TaskEditorModal
          task={taskModalState.task}
          defaultDate={taskModalState.defaultDate ?? selectedDate}
          projects={taskModalState.allowProjectPick ? projects : undefined}
          initialProjectId={taskModalState.projectId}
          onSave={handleSaveTaskModal}
          onDelete={taskModalState.task ? handleDeleteTask : undefined}
          onClose={() => setTaskModalState(null)}
        />
      )}
    </div>
  );
}
