import React, { useEffect, useRef, useState } from 'react';
import { FolderPlus, Settings } from 'lucide-react';
import { Project, Task, TaskStatus } from '../types';
import { FolioVisualState, ProjectFolio } from './ProjectFolio';

interface LeftWorkspaceProps {
  projects: Project[];
  activeProjectId: string | null;
  emphasizedProjectId: string | null;
  selectedTaskId: string | null;
  widthPercent: number;
  compactIndex: boolean;
  onSelectProject: (projectId: string) => void;
  onHoverProjectChange: (projectId: string | null) => void;
  onSelectTask: (taskId: string) => void;
  onCollapseAll: () => void;
  onUpdateProject: (updated: Project) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onOpenSettings: () => void;
  onOpenNewTask: (projectId: string) => void;
  onOpenEditTask: (projectId: string, task: Task) => void;
  onQuickAddTask: (projectId: string, title: string) => void;
  onMoveTaskStatus: (projectId: string, taskId: string, nextStatus: TaskStatus) => void;
  onToggleTaskDone: (projectId: string, taskId: string) => void;
}

export const LeftWorkspace: React.FC<LeftWorkspaceProps> = ({
  projects,
  activeProjectId,
  emphasizedProjectId,
  selectedTaskId,
  widthPercent,
  compactIndex,
  onSelectProject,
  onHoverProjectChange,
  onSelectTask,
  onCollapseAll,
  onUpdateProject,
  onDeleteProject,
  onOpenNewProject,
  onOpenSettings,
  onOpenNewTask,
  onOpenEditTask,
  onQuickAddTask,
  onMoveTaskStatus,
  onToggleTaskDone,
}) => {
  const hasExpanded = activeProjectId !== null;
  const blockerCount = projects.filter(
    (p) => Boolean(p.keyBlocker.trim()) || p.tasks.some((t) => t.status === 'blocked')
  ).length;

  const [localHoveredId, setLocalHoveredId] = useState<string | null>(null);
  const leaveTimerRef = useRef<number | null>(null);

  const clearLeaveTimer = () => {
    if (leaveTimerRef.current !== null) {
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  useEffect(() => () => clearLeaveTimer(), []);

  useEffect(() => {
    if (hasExpanded) {
      clearLeaveTimer();
      setLocalHoveredId(null);
      onHoverProjectChange(null);
    }
  }, [hasExpanded, onHoverProjectChange]);

  const handleCardHoverEnter = (projectId: string) => {
    clearLeaveTimer();
    setLocalHoveredId(projectId);
    onHoverProjectChange(projectId);
  };

  const handleCardHoverLeave = (projectId: string) => {
    clearLeaveTimer();
    leaveTimerRef.current = window.setTimeout(() => {
      setLocalHoveredId((prev) => (prev === projectId ? null : prev));
      onHoverProjectChange(null);
      leaveTimerRef.current = null;
    }, 80);
  };

  return (
    <aside
      style={{ '--left-pane-w': `${widthPercent}%` } as React.CSSProperties}
      className="h-full w-[var(--left-pane-w)] min-w-[340px] flex flex-col bg-[#F6F6F4] dark:bg-[#121211] shrink-0"
      aria-label="项目总览与工作区"
    >
      {/* Archive Rack Top Bar */}
      <div className="h-12 px-5 border-b border-neutral-300 dark:border-neutral-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs font-semibold tracking-tight text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
            项目档案柜
          </span>
          <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
            /
          </span>
          <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
            {projects.length} 份项目 · {blockerCount} 项含卡点
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenNewProject}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-[2px] transition-colors whitespace-nowrap cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            新建项目
          </button>
        </div>
      </div>

      {/* Archival Folio Stack */}
      <div className="flex-1 min-h-0 flex flex-col overflow-y-auto overflow-x-hidden">
        {projects.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              档案柜暂无项目
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              创建第一份项目档案以开始排期与任务管理。
            </p>
            <button
              type="button"
              onClick={onOpenNewProject}
              className="mt-4 px-4 py-2 text-xs font-medium bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 rounded-[2px] cursor-pointer"
            >
              新建项目档案
            </button>
          </div>
        ) : (
          <div
            className={`flex flex-col py-3 px-3 gap-0 ${
              hasExpanded ? 'flex-1 min-h-0' : ''
            }`}
          >
            <div
              className={`flex flex-col ${
                hasExpanded ? 'flex-1 min-h-0' : ''
              }`}
            >
              {projects.map((project, index) => {
                let visualState: FolioVisualState = 'overview';
                if (activeProjectId !== null) {
                  visualState =
                    project.id === activeProjectId ? 'expanded' : 'sibling';
                }

                return (
                  <ProjectFolio
                    key={project.id}
                    project={project}
                    visualState={visualState}
                    isLast={index === projects.length - 1}
                    isHovered={visualState === 'overview' && localHoveredId === project.id}
                    isFocused={project.id === emphasizedProjectId}
                    selectedTaskId={selectedTaskId}
                    compactIndex={compactIndex}
                    onSelect={() => {
                      clearLeaveTimer();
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
                    onDeleteProject={onDeleteProject}
                    onOpenNewTask={() => onOpenNewTask(project.id)}
                    onOpenEditTask={(task) => onOpenEditTask(project.id, task)}
                    onQuickAddTask={(title) => onQuickAddTask(project.id, title)}
                    onMoveTaskStatus={(taskId, nextStatus) =>
                      onMoveTaskStatus(project.id, taskId, nextStatus)
                    }
                    onToggleTaskDone={(taskId) => onToggleTaskDone(project.id, taskId)}
                  />
                );
              })}
            </div>

            {!hasExpanded && (
              <div className="px-2 pt-2.5 flex items-center justify-between text-[11px] text-neutral-400 dark:text-neutral-500">
                <span>悬浮展开预览 · 点击在原位展开</span>
                <span className="font-mono">INDEX 01–{String(projects.length).padStart(2, '0')}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom-Left Brand & Settings Bar ("Helix 和设置放在左下") */}
      <footer className="h-12 px-5 border-t border-neutral-300 dark:border-neutral-800 bg-[#F2F2EF] dark:bg-[#10100F] flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5">
          {/* Minimalist monochrome Helix geometric emblem */}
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
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <line
              x1="1.5"
              y1="6.5"
              x2="16.5"
              y2="6.5"
              stroke="currentColor"
              strokeWidth="1.2"
            />
            <line
              x1="1.5"
              y1="11.5"
              x2="16.5"
              y2="11.5"
              stroke="currentColor"
              strokeWidth="1.2"
            />
            <rect x="4" y="4" width="3" height="10" fill="currentColor" />
          </svg>
          <span className="text-sm font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
            Helix
          </span>
        </div>

        <div className="flex items-center gap-3">
          {hasExpanded && (
            <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500 hidden sm:inline">
              ESC 收起
            </span>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white border border-transparent hover:border-neutral-300 dark:hover:border-neutral-700 rounded-[2px] transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            设置
          </button>
        </div>
      </footer>
    </aside>
  );
};
