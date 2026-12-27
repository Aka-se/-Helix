import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  FileText,
  Plus,
  Search,
  Settings,
  Undo2,
} from 'lucide-react';
import { Project, ReminderPreferences, Task, TaskStatus, UiStyle, UpcomingReminderItem } from '../types';
import { getPrimaryBtnClass } from '../utils/themeStyles';
import { CloudAccountControl, CloudAccountProps } from './CloudAccountControl';
import { FolioVisualState, ProjectFolio } from './ProjectFolio';
import { PWAInstallControl } from './PWAInstallControl';
import { ReminderCenterPopover } from './ReminderCenterPopover';

type LeftProjectFilter = 'all' | 'blocked' | 'in_progress' | 'unscheduled';

interface LeftWorkspaceProps {
  projects: Project[];
  expandedProjectIds: string[];
  schedulingMode: boolean;
  uiStyle: UiStyle;
  emphasizedProjectId: string | null;
  selectedTaskId: string | null;
  locateRequest?: { projectId: string; taskId?: string; nonce: number } | null;
  backlogTrayOpen?: boolean;
  todayIso: string;
  widthPercent: number;
  compactIndex: boolean;
  isCompactLayout?: boolean;
  canUndo: boolean;
  cloudAccount?: CloudAccountProps;
  activeBlueprintProjectId?: string | null;
  reminderPrefs?: ReminderPreferences;
  upcomingReminders?: UpcomingReminderItem[];
  activeReminderCount?: number;
  onUpdateReminderPrefs?: (next: ReminderPreferences) => void;
  onTriggerTestReminder?: () => void;
  onLocateUpcomingReminder?: (item: UpcomingReminderItem) => void;
  onNotify?: (msg: string) => void;
  onOpenProjectBlueprint?: (projectId: string) => void;
  onUndo: () => void;
  onToggleBacklogTray?: () => void;
  onToggleSchedulingMode: () => void;
  onExpandProject: (projectId: string) => void;
  onCollapseProject: (projectId: string) => void;
  onCollapseAll: () => void;
  onReorderQueueProjects: (
    sourceId: string,
    targetId: string,
    position: 'before' | 'after'
  ) => void;
  onReorderExpandedProjects: (
    sourceId: string,
    targetId: string,
    position: 'before' | 'after'
  ) => void;
  onHoverProjectChange: (projectId: string | null) => void;
  onSelectTask: (taskId: string) => void;
  onUpdateProject: (updated: Project) => void;
  onArchiveProject: (projectId: string, archived: boolean) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onOpenCommandPalette: () => void;
  onOpenDailyReport: () => void;
  onOpenSettings: () => void;
  onOpenNewTask: (projectId: string) => void;
  onOpenEditTask: (projectId: string, task: Task) => void;
  onQuickAddTask: (projectId: string, title: string) => void;
  onMoveTaskStatus: (projectId: string, taskId: string, nextStatus: TaskStatus) => void;
  onToggleTaskDone: (projectId: string, taskId: string) => void;
  onCycleTaskPriority: (projectId: string, taskId: string) => void;
  onTaskContextMenu: (e: React.MouseEvent, projectId: string, task: Task) => void;
  onProjectContextMenu: (e: React.MouseEvent, project: Project) => void;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onScrollMetricsChange?: (progress: number, scrollable: boolean) => void;
}

interface ProjectDropHint {
  zone: 'expanded' | 'queue';
  targetId: string;
  position: 'before' | 'after';
}

export const LeftWorkspace: React.FC<LeftWorkspaceProps> = ({
  projects,
  expandedProjectIds,
  schedulingMode,
  uiStyle,
  emphasizedProjectId,
  selectedTaskId,
  locateRequest = null,
  backlogTrayOpen = false,
  todayIso,
  widthPercent,
  compactIndex,
  isCompactLayout = false,
  canUndo,
  cloudAccount,
  activeBlueprintProjectId = null,
  reminderPrefs,
  upcomingReminders = [],
  activeReminderCount = 0,
  onUpdateReminderPrefs,
  onTriggerTestReminder,
  onLocateUpcomingReminder,
  onNotify,
  onOpenProjectBlueprint,
  onUndo,
  onToggleBacklogTray,
  onToggleSchedulingMode,
  onExpandProject,
  onCollapseProject,
  onCollapseAll,
  onReorderQueueProjects,
  onReorderExpandedProjects,
  onHoverProjectChange,
  onSelectTask,
  onUpdateProject,
  onArchiveProject,
  onDeleteProject,
  onOpenNewProject,
  onOpenCommandPalette,
  onOpenDailyReport,
  onOpenSettings,
  onOpenNewTask,
  onOpenEditTask,
  onQuickAddTask,
  onMoveTaskStatus,
  onToggleTaskDone,
  onCycleTaskPriority,
  onTaskContextMenu,
  onProjectContextMenu,
  scrollContainerRef,
  onScrollMetricsChange,
}) => {
  const internalScrollRef = useRef<HTMLDivElement>(null);
  const resolvedScrollRef = scrollContainerRef ?? internalScrollRef;
  const draggedProjectRef = useRef<{ projectId: string; zone: 'expanded' | 'queue' } | null>(null);
  const isMac = uiStyle === 'macos';
  const isInstrument = uiStyle === 'instrument';
  const isModern = isMac || isInstrument;

  const activeProjects = projects.filter((p) => !p.archived);
  const archivedProjects = projects.filter((p) => p.archived);

  const expandedSet = new Set(expandedProjectIds);
  const expandedProjects = expandedProjectIds
    .map((id) => projects.find((p) => p.id === id))
    .filter((p): p is Project => Boolean(p));

  const queuedActiveProjects = schedulingMode
    ? activeProjects.filter((p) => !expandedSet.has(p.id))
    : activeProjects;
  const queuedArchivedProjects = schedulingMode
    ? archivedProjects.filter((p) => !expandedSet.has(p.id))
    : archivedProjects;

  const hasExpanded = expandedProjects.length > 0;
  const blockerCount = activeProjects.filter(
    (p) => Boolean(p.keyBlocker.trim()) || p.tasks.some((t) => t.status === 'blocked')
  ).length;
  const totalUnscheduledTasks = activeProjects.reduce(
    (sum, p) => sum + p.tasks.filter((t) => !t.scheduledDate && t.status !== 'done').length,
    0
  );

  const [localHoveredId, setLocalHoveredId] = useState<string | null>(null);
  const [showArchivedDrawer, setShowArchivedDrawer] = useState(false);
  const [projectFilter, setProjectFilter] = useState<LeftProjectFilter>('all');
  const [dropHint, setDropHint] = useState<ProjectDropHint | null>(null);

  const inProgressProjectsCount = activeProjects.filter((p) =>
    p.tasks.some((t) => t.status === 'in_progress')
  ).length;
  const unscheduledProjectsCount = activeProjects.filter((p) =>
    p.tasks.some((t) => !t.scheduledDate && t.status !== 'done')
  ).length;

  const matchesProjectFilter = (p: Project): boolean => {
    if (projectFilter === 'blocked') {
      return Boolean(p.keyBlocker.trim()) || p.tasks.some((t) => t.status === 'blocked');
    }
    if (projectFilter === 'in_progress') {
      return p.tasks.some((t) => t.status === 'in_progress');
    }
    if (projectFilter === 'unscheduled') {
      return p.tasks.some((t) => !t.scheduledDate && t.status !== 'done');
    }
    return true;
  };

  const visibleQueuedActiveProjects = queuedActiveProjects.filter(matchesProjectFilter);

  // Auto-open archived drawer if an archived project is expanded in-place
  const hasExpandedArchivedInPlace =
    !schedulingMode && archivedProjects.some((p) => expandedSet.has(p.id));
  useEffect(() => {
    if (hasExpandedArchivedInPlace) {
      setShowArchivedDrawer(true);
    }
  }, [hasExpandedArchivedInPlace]);

  // Smooth bidirectional scroll-to-locate when a task or milestone is clicked on the right schedule plane
  useEffect(() => {
    if (!locateRequest) return;
    if (projectFilter !== 'all') {
      const targetProj = projects.find((p) => p.id === locateRequest.projectId);
      if (targetProj && !matchesProjectFilter(targetProj)) {
        setProjectFilter('all');
      }
    }
    const scroller = resolvedScrollRef.current;
    if (!scroller) return;

    const scrollTargetIntoView = (behavior: ScrollBehavior) => {
      const projEl = scroller.querySelector<HTMLElement>(
        `[data-project-id="${locateRequest.projectId}"]`
      );
      if (locateRequest.taskId) {
        const taskEl = projEl?.querySelector<HTMLElement>(
          `[data-task-id="${locateRequest.taskId}"]`
        );
        if (taskEl) {
          taskEl.scrollIntoView({ behavior, block: 'center', inline: 'nearest' });
          return;
        }
      }
      if (projEl) {
        projEl.scrollIntoView({ behavior, block: 'nearest', inline: 'nearest' });
      }
    };

    const raf = window.requestAnimationFrame(() => {
      scrollTargetIntoView('smooth');
    });
    // Re-center after the 250ms project unfold transition settles
    const timer = window.setTimeout(() => {
      scrollTargetIntoView('smooth');
    }, 270);

    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [locateRequest, resolvedScrollRef]);

  // Report continuous scroll progress (0..1) and scrollability to the watch-dial scrollbar
  useEffect(() => {
    const el = resolvedScrollRef.current;
    if (!el || !onScrollMetricsChange) return;

    const report = () => {
      const maxScroll = el.scrollHeight - el.clientHeight;
      if (maxScroll <= 4) {
        onScrollMetricsChange(0, false);
      } else {
        const ratio = Math.max(0, Math.min(1, el.scrollTop / maxScroll));
        onScrollMetricsChange(ratio, true);
      }
    };

    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    if (el.firstElementChild) {
      ro.observe(el.firstElementChild);
    }
    return () => ro.disconnect();
  }, [
    resolvedScrollRef,
    onScrollMetricsChange,
    activeProjects.length,
    archivedProjects.length,
    expandedProjectIds.length,
    schedulingMode,
    compactIndex,
    showArchivedDrawer,
    projectFilter,
  ]);

  const handleCardHoverEnter = (projectId: string) => {
    setLocalHoveredId(projectId);
    onHoverProjectChange(projectId);
  };

  const handleCardHoverLeave = (projectId: string) => {
    setLocalHoveredId((prev) => (prev === projectId ? null : prev));
    onHoverProjectChange(null);
  };

  const makeDragHandlers = (project: Project, zone: 'expanded' | 'queue', enabled: boolean) => {
    if (!enabled) return {};

    return {
      onProjectDragStart: (e: React.DragEvent) => {
        if (e.dataTransfer.types.includes('application/helix-task')) return;
        e.stopPropagation();
        draggedProjectRef.current = { projectId: project.id, zone };
        e.dataTransfer.setData(
          'application/helix-project',
          JSON.stringify({ projectId: project.id, zone })
        );
        e.dataTransfer.effectAllowed = 'move';
      },
      onProjectDragOver: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes('application/helix-project')) return;
        const drag = draggedProjectRef.current;
        if (!drag || drag.zone !== zone || drag.projectId === project.id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const rect = e.currentTarget.getBoundingClientRect();
        const position: 'before' | 'after' =
          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
        setDropHint((prev) =>
          prev?.zone === zone && prev?.targetId === project.id && prev?.position === position
            ? prev
            : { zone, targetId: project.id, position }
        );
      },
      onProjectDragLeave: (e: React.DragEvent) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDropHint((prev) => (prev?.targetId === project.id ? null : prev));
      },
      onProjectDrop: (e: React.DragEvent) => {
        if (!e.dataTransfer.types.includes('application/helix-project')) return;
        e.preventDefault();
        e.stopPropagation();
        const drag = draggedProjectRef.current;
        let sourceId = drag?.projectId;
        let sourceZone = drag?.zone;
        if (!sourceId || !sourceZone) {
          try {
            const parsed = JSON.parse(e.dataTransfer.getData('application/helix-project'));
            sourceId = parsed?.projectId;
            sourceZone = parsed?.zone;
          } catch {
            // Ignore
          }
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const position: 'before' | 'after' =
          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';

        setDropHint(null);
        draggedProjectRef.current = null;

        if (!sourceId || sourceId === project.id || sourceZone !== zone) return;
        if (zone === 'expanded') {
          onReorderExpandedProjects(sourceId, project.id, position);
        } else {
          onReorderQueueProjects(sourceId, project.id, position);
        }
      },
      onProjectDragEnd: () => {
        draggedProjectRef.current = null;
        setDropHint(null);
      },
    };
  };

  const renderFolioList = (
    list: Project[],
    zone: 'expanded' | 'queue',
    allowReorder: boolean
  ) =>
    list.map((project, index) => {
      const isExpandedItem = zone === 'expanded' || expandedSet.has(project.id);
      const visualState: FolioVisualState = isExpandedItem
        ? 'expanded'
        : hasExpanded
        ? 'sibling'
        : 'overview';
      const activeDropPos =
        dropHint && dropHint.zone === zone && dropHint.targetId === project.id
          ? dropHint.position
          : null;

      return (
        <ProjectFolio
          key={project.id}
          project={project}
          visualState={visualState}
          todayIso={todayIso}
          isLast={index === list.length - 1}
          isHovered={visualState !== 'expanded' && localHoveredId === project.id}
          isFocused={project.id === emphasizedProjectId}
          isMultipleExpanded={expandedProjects.length > 1}
          schedulingMode={schedulingMode}
          uiStyle={uiStyle}
          dropPosition={activeDropPos}
          canDragReorder={allowReorder}
          selectedTaskId={selectedTaskId}
          locatedTaskId={
            locateRequest?.projectId === project.id ? locateRequest.taskId ?? null : null
          }
          locateNonce={locateRequest?.projectId === project.id ? locateRequest.nonce : 0}
          compactIndex={compactIndex}
          isBlueprintActive={activeBlueprintProjectId === project.id}
          onSelect={() => {
            setLocalHoveredId(null);
            onExpandProject(project.id);
          }}
          onCollapse={() => onCollapseProject(project.id)}
          onOpenBlueprint={
            onOpenProjectBlueprint ? () => onOpenProjectBlueprint(project.id) : undefined
          }
          onHoverChange={(hovering) => {
            if (visualState !== 'expanded') {
              if (hovering) {
                handleCardHoverEnter(project.id);
              } else {
                handleCardHoverLeave(project.id);
              }
            } else {
              onHoverProjectChange(hovering ? project.id : null);
            }
          }}
          onSelectTask={onSelectTask}
          onUpdateProject={onUpdateProject}
          onArchiveProject={onArchiveProject}
          onDeleteProject={onDeleteProject}
          onOpenNewTask={() => onOpenNewTask(project.id)}
          onOpenEditTask={(task) => onOpenEditTask(project.id, task)}
          onQuickAddTask={(title) => onQuickAddTask(project.id, title)}
          onMoveTaskStatus={(taskId, nextStatus) =>
            onMoveTaskStatus(project.id, taskId, nextStatus)
          }
          onToggleTaskDone={(taskId) => onToggleTaskDone(project.id, taskId)}
          onCycleTaskPriority={(taskId) => onCycleTaskPriority(project.id, taskId)}
          onTaskContextMenu={(e, task) => onTaskContextMenu(e, project.id, task)}
          onProjectContextMenu={(e) => onProjectContextMenu(e, project)}
          {...makeDragHandlers(project, zone, allowReorder)}
        />
      );
    });

  return (
    <aside
      style={
        isCompactLayout
          ? undefined
          : ({ '--left-pane-w': `${widthPercent}%` } as React.CSSProperties)
      }
      className={`${
        isCompactLayout
          ? 'flex-1 min-h-0 w-full min-w-0'
          : 'h-full w-[var(--left-pane-w)] min-w-[300px] shrink-0'
      } flex flex-col transition-colors duration-200 ${
        isInstrument
          ? 'bg-[#F4F4F6] dark:bg-[#18181A] instrument-dot-grid'
          : isMac
          ? 'bg-[#F6F6F7] dark:bg-[#1C1C1E]'
          : 'bg-[#F5F5F7] dark:bg-[#111113]'
      }`}
      aria-label="项目总览与工作区"
    >
      {/* Top Bar — Compressed Header with Compact ⌘K Trigger beside New Project */}
      <div
        className={`h-11 px-3 sm:px-4 border-b flex items-center justify-between gap-2 shrink-0 select-none ${
          isInstrument
            ? 'border-black/[0.06] dark:border-white/[0.07] bg-white/75 dark:bg-[#1C1C1F]/80 backdrop-blur-xl shadow-[inset_0_-1px_0_rgba(255,255,255,0.6)] dark:shadow-[inset_0_-1px_0_rgba(255,255,255,0.03)]'
            : isMac
            ? 'border-neutral-200/80 dark:border-white/[0.07] bg-[#FAFAFB] dark:bg-[#1F1F21]'
            : 'border-black/[0.06] dark:border-white/[0.07]'
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <span className="text-[13px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
            {isModern ? '项目库' : '项目档案柜'}
          </span>
          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
            ·
          </span>
          <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500 truncate">
            {activeProjects.length} {isModern ? '项' : '份'}
            {blockerCount > 0 && (
              <>
                {' · '}
                <span
                  className={
                    isModern
                      ? 'inline-flex items-center gap-1 text-neutral-500 dark:text-neutral-400'
                      : 'text-[#D93829]/85 dark:text-[#EB5446]/90'
                  }
                >
                  {isModern && (
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#C44536] dark:bg-[#DC685A]" />
                  )}
                  {blockerCount} 卡点
                </span>
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {isCompactLayout && canUndo && (
            <button
              type="button"
              onClick={onUndo}
              title="撤销上一步"
              aria-label="撤销上一步"
              className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors cursor-pointer"
            >
              <Undo2 strokeWidth={1.75} className="w-3.5 h-3.5" />
            </button>
          )}
          {isCompactLayout && cloudAccount && (
            <CloudAccountControl
              {...cloudAccount}
              uiStyle={uiStyle}
              variant="compact"
              onOpenSettings={onOpenSettings}
            />
          )}
          {isCompactLayout &&
            reminderPrefs &&
            onUpdateReminderPrefs &&
            onTriggerTestReminder &&
            onLocateUpcomingReminder &&
            onNotify && (
              <ReminderCenterPopover
                prefs={reminderPrefs}
                upcoming={upcomingReminders}
                activePopupCount={activeReminderCount}
                uiStyle={uiStyle}
                placement="down"
                compactButton
                onUpdatePrefs={onUpdateReminderPrefs}
                onTriggerTestPopup={onTriggerTestReminder}
                onLocateUpcoming={onLocateUpcomingReminder}
                onOpenSettings={onOpenSettings}
                onNotify={onNotify}
              />
            )}
          {isCompactLayout && <PWAInstallControl uiStyle={uiStyle} variant="compact" />}
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title="搜索档案、任务或指令 (⌘K)"
            className={`inline-flex items-center gap-1.5 px-2 py-1 text-xs rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isModern
                ? 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-[#F2F2F4] bg-neutral-200/60 dark:bg-white/[0.07] hover:bg-neutral-200/90 dark:hover:bg-white/[0.11]'
                : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 bg-black/[0.04] dark:bg-white/[0.06] hover:bg-black/[0.07] dark:hover:bg-white/[0.1]'
            }`}
          >
            <Search strokeWidth={1.75} className="w-3.5 h-3.5" />
            <span className="hidden sm:inline font-mono text-[10px] opacity-75">⌘K</span>
          </button>

          <button
            type="button"
            onClick={onOpenNewProject}
            title="新建项目档案 (⇧N)"
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isModern
                ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] hover:bg-[#2C2C2E] dark:hover:bg-white shadow-[0_1px_2px_rgba(0,0,0,0.12)]'
                : 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] hover:bg-neutral-800 dark:hover:bg-white shadow-[0_1px_2px_rgba(0,0,0,0.1)]'
            }`}
          >
            <Plus strokeWidth={1.85} className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">新建项目</span>
            <span className="sm:hidden">新建</span>
          </button>
        </div>
      </div>

      {/* Permanent Fixed Workspace Status Bar (Zero layout shift on expand/collapse) */}
      <div
        className={`h-8 px-3 sm:px-4 border-b flex items-center justify-between gap-2 shrink-0 select-none ${
          isInstrument
            ? 'border-black/[0.055] dark:border-white/[0.06] bg-white/55 dark:bg-[#1A1A1C]/72 backdrop-blur-md'
            : isMac
            ? 'border-neutral-200/75 dark:border-white/[0.06] bg-[#F6F6F7] dark:bg-[#1C1C1E]'
            : 'border-black/[0.06] dark:border-white/[0.07] bg-[#EFEFF2]/80 dark:bg-[#141416]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
            <span>已展开</span>
            <span
              className={`font-mono text-[10px] px-1.5 py-0.5 rounded-md leading-none tabular-nums transition-colors ${
                hasExpanded
                  ? isModern
                    ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-semibold'
                    : 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] font-semibold'
                  : 'bg-black/[0.045] dark:bg-white/[0.07] text-neutral-400 dark:text-neutral-500'
              }`}
            >
              {expandedProjects.length}
            </span>
          </span>

          {hasExpanded && (
            <button
              type="button"
              onClick={onCollapseAll}
              className="text-[11px] text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white px-1.5 py-0.5 rounded-md hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
            >
              全部收起
            </button>
          )}

          {(totalUnscheduledTasks > 0 || backlogTrayOpen) && onToggleBacklogTray && (
            <button
              type="button"
              onClick={onToggleBacklogTray}
              title={
                isCompactLayout
                  ? '前往日程面板查看待排任务池'
                  : '展开/收起右侧全局待排任务池 (快捷键 B)'
              }
              className={`inline-flex items-center gap-1 font-mono text-[10.5px] px-1.5 py-0.5 rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                backlogTrayOpen && !isCompactLayout
                  ? isModern
                    ? 'bg-[#C44536]/[0.11] dark:bg-[#DC685A]/[0.18] text-[#C44536] dark:text-[#DC685A] font-medium'
                    : 'bg-[#D93829]/[0.1] dark:bg-[#EB5446]/[0.18] text-[#D93829] dark:text-[#EB5446] font-medium'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.08]'
              }`}
            >
              <span>待排 {totalUnscheduledTasks}</span>
            </button>
          )}
        </div>

        {!isCompactLayout && (
          <button
            type="button"
            role="switch"
            aria-checked={schedulingMode}
            onClick={onToggleSchedulingMode}
            title={
              schedulingMode
                ? '已开启排期模式：收起项目基础信息、置顶展开项目并完整展示任务列表 (快捷键 S)'
                : '开启排期模式：收起基础信息、置顶展开项目并完整展示所有任务，便于拖入右侧日历 (快捷键 S)'
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              schedulingMode
                ? isModern
                  ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-medium'
                  : 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] font-medium'
                : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
            }`}
          >
            <CalendarRange strokeWidth={1.75} className="w-3 h-3" />
            <span>排期模式</span>
            {schedulingMode && (
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ml-0.5 ${
                  isModern
                    ? 'bg-[#DC685A] dark:bg-[#C44536]'
                    : 'bg-[#EB5446] dark:bg-[#D93829]'
                }`}
              />
            )}
          </button>
        )}
      </div>

      {/* Compact Left Project Quick-Filter Bar */}
      {activeProjects.length > 0 && (
        <div
          className={`px-3 sm:px-4 py-1.5 border-b flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0 select-none ${
            isInstrument
              ? 'border-black/[0.05] dark:border-white/[0.055] bg-white/40 dark:bg-[#18181A]/60 backdrop-blur-sm'
              : isMac
              ? 'border-neutral-200/70 dark:border-white/[0.055] bg-[#F6F6F7] dark:bg-[#1C1C1E]'
              : 'border-black/[0.055] dark:border-white/[0.06] bg-[#F3F3F5] dark:bg-[#131315]'
          }`}
        >
          {(
            [
              { key: 'all', label: '全部', count: activeProjects.length },
              { key: 'blocked', label: '含卡点', count: blockerCount, accent: blockerCount > 0 },
              { key: 'in_progress', label: '进行中', count: inProgressProjectsCount },
              { key: 'unscheduled', label: '待排期', count: unscheduledProjectsCount },
            ] as const
          ).map((f) => {
            const isActive = projectFilter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setProjectFilter(f.key)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? isModern
                      ? 'bg-neutral-200/80 dark:bg-white/[0.13] text-neutral-950 dark:text-[#F4F4F6] font-medium'
                      : 'bg-black/[0.075] dark:bg-white/[0.12] text-neutral-950 dark:text-white font-medium'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.035] dark:hover:bg-white/[0.05]'
                }`}
              >
                {'accent' in f && f.accent && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isModern
                        ? 'bg-[#C44536] dark:bg-[#DC685A]'
                        : 'bg-[#D93829] dark:bg-[#EB5446]'
                    }`}
                  />
                )}
                <span>{f.label}</span>
                <span className="font-mono text-[10px] opacity-65 tabular-nums">{f.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Tactile Archival Folio Stack (native scrollbar shown in single-pane mode; watch-dial divider on desktop) */}
      <div
        id="left-archive-list"
        ref={resolvedScrollRef}
        onScroll={(e) => {
          if (!onScrollMetricsChange) return;
          const el = e.currentTarget;
          const maxScroll = el.scrollHeight - el.clientHeight;
          if (maxScroll <= 4) {
            onScrollMetricsChange(0, false);
          } else {
            onScrollMetricsChange(Math.max(0, Math.min(1, el.scrollTop / maxScroll)), true);
          }
        }}
        className={`flex-1 min-h-0 flex flex-col overflow-y-auto overflow-x-hidden ${
          isCompactLayout ? '' : 'no-scrollbar'
        }`}
      >
        {activeProjects.length === 0 && archivedProjects.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center select-none">
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              档案柜暂无项目
            </p>
            <p className="mt-1 text-xs text-neutral-400 dark:text-neutral-500">
              创建第一份项目档案以开始排期与任务管理。
            </p>
            <button
              type="button"
              onClick={onOpenNewProject}
              className={`mt-4 px-4 py-2 text-xs font-medium cursor-pointer ${getPrimaryBtnClass(
                uiStyle
              )}`}
            >
              新建项目档案
            </button>
          </div>
        ) : (
          <div
            className={`flex flex-col py-2.5 ${
              isCompactLayout ? 'px-3 sm:px-4' : 'pl-3.5 pr-5'
            }`}
          >
            {/* TOP PINNED ZONE (Active in Scheduling Mode) */}
            {schedulingMode && hasExpanded && (
              <div className="flex flex-col gap-2 pb-2.5 mb-2.5 border-b border-black/[0.07] dark:border-white/[0.08]">
                {renderFolioList(expandedProjects, 'expanded', expandedProjects.length > 1)}
              </div>
            )}

            {/* Main Ordered Project Queue (In-place expansion by default, or remaining queue when pinned) */}
            {visibleQueuedActiveProjects.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                {renderFolioList(visibleQueuedActiveProjects, 'queue', projectFilter === 'all')}
              </div>
            ) : projectFilter !== 'all' ? (
              <div className="py-8 px-4 rounded-xl border border-dashed border-black/[0.1] dark:border-white/[0.1] text-center space-y-2.5 select-none">
                <p className="text-xs text-neutral-400 dark:text-neutral-500">
                  当前筛选条件下暂无匹配项目
                </p>
                <button
                  type="button"
                  onClick={() => setProjectFilter('all')}
                  className="px-3 py-1 text-[11px] font-medium text-neutral-700 dark:text-neutral-200 bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.09] dark:hover:bg-white/[0.13] rounded-md transition-colors cursor-pointer"
                >
                  显示全部项目
                </button>
              </div>
            ) : !hasExpanded ? (
              <div className="py-8 px-4 rounded-xl border border-dashed border-black/[0.1] dark:border-white/[0.1] text-center text-xs text-neutral-400 dark:text-neutral-500 select-none">
                当前无活跃项目，所有档案已移入下方归档抽屉。
              </div>
            ) : null}

            {!hasExpanded && activeProjects.length > 0 && (
              <div className="px-1.5 pt-3 flex items-center justify-between text-[11px] text-neutral-400 dark:text-neutral-500 select-none">
                <span>点击展开（支持多开）· 拖拽排序 · 数字键 1–9</span>
              </div>
            )}

            {/* Collapsible Archived Projects Drawer */}
            {queuedArchivedProjects.length > 0 && (
              <div className="mt-4 pt-3 border-t border-black/[0.06] dark:border-white/[0.07]">
                <button
                  type="button"
                  onClick={() => setShowArchivedDrawer((prev) => !prev)}
                  className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.035] dark:hover:bg-white/[0.05] transition-colors cursor-pointer select-none"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {showArchivedDrawer ? (
                      <ChevronDown strokeWidth={1.7} className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight strokeWidth={1.7} className="w-3.5 h-3.5" />
                    )}
                    <Archive strokeWidth={1.65} className="w-3.5 h-3.5" />
                    <span>已归档项目</span>
                  </span>
                  <span className="font-mono text-[11px] text-neutral-400">
                    {queuedArchivedProjects.length}
                  </span>
                </button>

                {showArchivedDrawer && (
                  <div className="mt-2 flex flex-col gap-1.5 opacity-80">
                    {renderFolioList(queuedArchivedProjects, 'queue', false)}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Utility Dock (Desktop Dual-Pane Only; replaced by unified mobile nav bar in compact layout) */}
      {!isCompactLayout && (
        <footer
          className={`h-11 px-4 border-t flex items-center justify-between gap-2 shrink-0 select-none ${
            isInstrument
              ? 'border-black/[0.06] dark:border-white/[0.07] bg-white/75 dark:bg-[#1C1C1F]/80 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]'
              : isMac
              ? 'border-neutral-200/80 dark:border-white/[0.07] bg-[#FAFAFB] dark:bg-[#1F1F21]'
              : 'border-black/[0.06] dark:border-white/[0.07] bg-[#F5F5F7] dark:bg-[#111113]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-neutral-400 dark:text-neutral-500 whitespace-nowrap">
              {isInstrument ? 'HELIX · OPTICAL' : isMac ? 'HELIX · STUDIO' : 'HELIX · ARCHIVE'}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {canUndo && (
              <button
                type="button"
                onClick={onUndo}
                title="撤销上一步 (⌘Z)"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Undo2 strokeWidth={1.7} className="w-3.5 h-3.5" />
                撤销
              </button>
            )}
            {cloudAccount && (
              <CloudAccountControl
                {...cloudAccount}
                uiStyle={uiStyle}
                variant="compact"
                onOpenSettings={onOpenSettings}
              />
            )}
            {reminderPrefs &&
              onUpdateReminderPrefs &&
              onTriggerTestReminder &&
              onLocateUpcomingReminder &&
              onNotify && (
                <ReminderCenterPopover
                  prefs={reminderPrefs}
                  upcoming={upcomingReminders}
                  activePopupCount={activeReminderCount}
                  uiStyle={uiStyle}
                  placement="up"
                  onUpdatePrefs={onUpdateReminderPrefs}
                  onTriggerTestPopup={onTriggerTestReminder}
                  onLocateUpcoming={onLocateUpcomingReminder}
                  onOpenSettings={onOpenSettings}
                  onNotify={onNotify}
                />
              )}
            <PWAInstallControl uiStyle={uiStyle} variant="compact" />
            <button
              type="button"
              onClick={onOpenDailyReport}
              title="导出今日工作日报 / 本周周报 (Markdown)"
              className="inline-flex items-center gap-1.5 px-2 py-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <FileText strokeWidth={1.7} className="w-3.5 h-3.5" />
              简报
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              title="工作台设置 (⌘,)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Settings strokeWidth={1.7} className="w-3.5 h-3.5" />
              设置
            </button>
          </div>
        </footer>
      )}
    </aside>
  );
};
