import React, { useEffect, useRef, useState } from 'react';
import { Archive, ChevronDown, ChevronRight, Plus, Search, Settings, Undo2 } from 'lucide-react';
import { Project, Task, TaskStatus } from '../types';
import { FolioVisualState, ProjectFolio } from './ProjectFolio';

interface LeftWorkspaceProps {
  projects: Project[];
  activeProjectId: string | null;
  emphasizedProjectId: string | null;
  selectedTaskId: string | null;
  todayIso: string;
  widthPercent: number;
  compactIndex: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onSelectProject: (projectId: string) => void;
  onHoverProjectChange: (projectId: string | null) => void;
  onSelectTask: (taskId: string) => void;
  onCollapseAll: () => void;
  onUpdateProject: (updated: Project) => void;
  onArchiveProject: (projectId: string, archived: boolean) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onOpenCommandPalette: () => void;
  onOpenSettings: () => void;
  onOpenNewTask: (projectId: string) => void;
  onOpenEditTask: (projectId: string, task: Task) => void;
  onQuickAddTask: (projectId: string, title: string) => void;
  onMoveTaskStatus: (projectId: string, taskId: string, nextStatus: TaskStatus) => void;
  onToggleTaskDone: (projectId: string, taskId: string) => void;
  onTaskContextMenu: (e: React.MouseEvent, projectId: string, task: Task) => void;
  onProjectContextMenu: (e: React.MouseEvent, project: Project) => void;
}

export const LeftWorkspace: React.FC<LeftWorkspaceProps> = ({
  projects,
  activeProjectId,
  emphasizedProjectId,
  selectedTaskId,
  todayIso,
  widthPercent,
  compactIndex,
  canUndo,
  onUndo,
  onSelectProject,
  onHoverProjectChange,
  onSelectTask,
  onCollapseAll,
  onUpdateProject,
  onArchiveProject,
  onDeleteProject,
  onOpenNewProject,
  onOpenCommandPalette,
  onOpenSettings,
  onOpenNewTask,
  onOpenEditTask,
  onQuickAddTask,
  onMoveTaskStatus,
  onToggleTaskDone,
  onTaskContextMenu,
  onProjectContextMenu,
}) => {
  const activeProjects = projects.filter((p) => !p.archived);
  const archivedProjects = projects.filter((p) => p.archived);

  const hasExpanded = activeProjectId !== null;
  const blockerCount = activeProjects.filter(
    (p) => Boolean(p.keyBlocker.trim()) || p.tasks.some((t) => t.status === 'blocked')
  ).length;

  const [localHoveredId, setLocalHoveredId] = useState<string | null>(null);
  const [showArchivedDrawer, setShowArchivedDrawer] = useState(false);

  const enterTimerRef = useRef<number | null>(null);
  const leaveTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (enterTimerRef.current !== null) {
      window.clearTimeout(enterTimerRef.current);
      enterTimerRef.current = null;
    }
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    if (hasExpanded) {
      clearTimers();
      setLocalHoveredId(null);
      onHoverProjectChange(null);
    }
  }, [hasExpanded, onHoverProjectChange]);

  useEffect(() => {
    if (activeProjectId && archivedProjects.some((p) => p.id === activeProjectId)) {
      setShowArchivedDrawer(true);
    }
  }, [activeProjectId, archivedProjects]);

  const handleCardHoverEnter = (projectId: string) => {
    clearTimers();
    setLocalHoveredId(projectId);
    onHoverProjectChange(projectId);
  };

  const handleCardHoverLeave = (projectId: string) => {
    clearTimers();
    leaveTimerRef.current = window.setTimeout(() => {
      setLocalHoveredId((prev) => (prev === projectId ? null : prev));
      onHoverProjectChange(null);
      leaveTimerRef.current = null;
    }, 60);
  };

  const renderFolioList = (list: Project[]) =>
    list.map((project, index) => {
      let visualState: FolioVisualState = 'overview';
      if (activeProjectId !== null) {
        visualState = project.id === activeProjectId ? 'expanded' : 'sibling';
      }

      return (
        <ProjectFolio
          key={project.id}
          project={project}
          visualState={visualState}
          todayIso={todayIso}
          isLast={index === list.length - 1}
          isHovered={visualState === 'overview' && localHoveredId === project.id}
          isFocused={project.id === emphasizedProjectId}
          selectedTaskId={selectedTaskId}
          compactIndex={compactIndex}
          onSelect={() => {
            clearTimers();
            setLocalHoveredId(null);
            onSelectProject(project.id);
          }}
          onHoverChange={(hovering) => {
            if (visualState === 'overview') {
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
          onCollapse={onCollapseAll}
          onUpdateProject={onUpdateProject}
          onArchiveProject={onArchiveProject}
          onDeleteProject={onDeleteProject}
          onOpenNewTask={() => onOpenNewTask(project.id)}
          onOpenEditTask={(task) => onOpenEditTask(project.id, task)}
          onQuickAddTask={(title) => onQuickAddTask(project.id, title)}
          onMoveTaskStatus={(taskId, nextStatus) => onMoveTaskStatus(project.id, taskId, nextStatus)}
          onToggleTaskDone={(taskId) => onToggleTaskDone(project.id, taskId)}
          onTaskContextMenu={(e, task) => onTaskContextMenu(e, project.id, task)}
          onProjectContextMenu={(e) => onProjectContextMenu(e, project)}
        />
      );
    });

  return (
    <aside
      style={{ '--left-pane-w': `${widthPercent}%` } as React.CSSProperties}
      className="h-full w-[var(--left-pane-w)] min-w-[340px] flex flex-col bg-[#F5F5F7] dark:bg-[#111113] shrink-0"
      aria-label="项目总览与工作区"
    >
      {/* Top Bar — Clean Modern Minimal Header */}
      <div className="h-12 px-4 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 shrink-0 select-none">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[13px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
            项目档案柜
          </span>
          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
            ·
          </span>
          <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500 truncate">
            {activeProjects.length} 份档案{blockerCount > 0 ? ` · ${blockerCount} 含卡点` : ''}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenNewProject}
          title="新建项目档案 (⇧N)"
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] hover:bg-neutral-800 dark:hover:bg-white rounded-lg shadow-[0_1px_2px_rgba(0,0,0,0.1)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus strokeWidth={1.85} className="w-3.5 h-3.5" />
          新建项目
        </button>
      </div>

      {/* Recessed Modern Search Bar (Cmd+K Trigger) */}
      <div className="px-3.5 pt-3 pb-1 shrink-0 select-none">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="w-full px-3 py-1.5 rounded-xl bg-black/[0.038] dark:bg-white/[0.05] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] border border-black/[0.03] dark:border-white/[0.04] flex items-center justify-between gap-2 text-xs text-neutral-400 dark:text-neutral-500 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Search strokeWidth={1.7} className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">搜索档案、任务或指令…</span>
          </span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 bg-white/80 dark:bg-white/[0.07] text-neutral-500 dark:text-neutral-400 rounded-md shadow-[0_1px_1px_rgba(0,0,0,0.04)] shrink-0">
            ⌘K
          </span>
        </button>
      </div>

      {/* Tactile Archival Folio Stack */}
      <div className="flex-1 min-h-0 flex flex-col overflow-y-auto overflow-x-hidden">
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
              className="mt-4 px-4 py-2 text-xs font-medium bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] rounded-lg shadow-xs cursor-pointer"
            >
              新建项目档案
            </button>
          </div>
        ) : (
          <div className={`flex flex-col py-2.5 px-3.5 ${hasExpanded ? 'flex-1 min-h-0' : ''}`}>
            {activeProjects.length > 0 ? (
              <div className={`flex flex-col gap-1.5 ${hasExpanded ? 'flex-1 min-h-0' : ''}`}>
                {renderFolioList(activeProjects)}
              </div>
            ) : (
              <div className="py-8 px-4 rounded-xl border border-dashed border-black/[0.1] dark:border-white/[0.1] text-center text-xs text-neutral-400 dark:text-neutral-500 select-none">
                当前无活跃项目，所有档案已移入下方归档抽屉。
              </div>
            )}

            {!hasExpanded && activeProjects.length > 0 && (
              <div className="px-1.5 pt-3 flex items-center justify-between text-[11px] text-neutral-400 dark:text-neutral-500 select-none">
                <span>点击展开 · 右键菜单 · 数字键 1–9 切换</span>
              </div>
            )}

            {/* Collapsible Archived Projects Drawer */}
            {archivedProjects.length > 0 && (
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
                    已归档档案
                  </span>
                  <span className="font-mono text-[11px]">{archivedProjects.length}</span>
                </button>

                {showArchivedDrawer && (
                  <div className="mt-2 opacity-80 flex flex-col gap-1.5">
                    {renderFolioList(archivedProjects)}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom-Left Brand & Settings Bar */}
      <footer className="h-12 px-4 border-t border-black/[0.06] dark:border-white/[0.07] bg-[#F0F0F3]/80 dark:bg-[#0E0E10]/90 flex items-center justify-between gap-4 shrink-0 select-none">
        <div className="flex items-center gap-2.5">
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            aria-hidden="true"
            className="text-neutral-900 dark:text-neutral-100 shrink-0"
          >
            <rect
              x="1.5"
              y="1.5"
              width="15"
              height="15"
              rx="3"
              stroke="currentColor"
              strokeWidth="1.45"
            />
            <line
              x1="1.5"
              y1="6.5"
              x2="16.5"
              y2="6.5"
              stroke="currentColor"
              strokeWidth="1.15"
            />
            <line
              x1="1.5"
              y1="11.5"
              x2="16.5"
              y2="11.5"
              stroke="currentColor"
              strokeWidth="1.15"
            />
            <rect x="4.2" y="4.2" width="2.8" height="9.6" rx="0.8" fill="currentColor" />
          </svg>
          <span className="text-[13px] font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
            Helix
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {canUndo && (
            <button
              type="button"
              onClick={onUndo}
              title="撤销上一步 (⌘Z)"
              className="inline-flex items-center gap-1 px-2 py-1 text-xs text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-lg transition-colors cursor-pointer"
            >
              <Undo2 strokeWidth={1.7} className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">撤销</span>
            </button>
          )}
          {hasExpanded && (
            <span className="font-mono text-[10px] px-1.5 py-0.5 text-neutral-400 dark:text-neutral-500 hidden sm:inline">
              ESC 收起
            </span>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-lg transition-colors cursor-pointer"
          >
            <Settings strokeWidth={1.65} className="w-3.5 h-3.5" />
            设置
          </button>
        </div>
      </footer>
    </aside>
  );
};
