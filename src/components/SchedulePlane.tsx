import React, { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  Project,
  ScheduleScopeFilter,
  ScheduleViewMode,
  Task,
} from '../types';
import {
  addDays,
  formatChineseDateFull,
  formatHourSlot,
  formatShortDate,
  getWeekDays,
  getWeekdayLabel,
} from '../utils/date';
import { ArchivalDatePicker } from './ArchivalControls';

interface SchedulePlaneProps {
  projects: Project[];
  activeProjectId: string | null;
  emphasizedProjectId: string | null;
  selectedTaskId: string | null;
  todayIso: string;
  currentHour: number;
  viewMode: ScheduleViewMode;
  selectedDate: string;
  scopeFilter: ScheduleScopeFilter;
  onChangeViewMode: (mode: ScheduleViewMode) => void;
  onChangeDate: (iso: string) => void;
  onChangeFilter: (filter: ScheduleScopeFilter) => void;
  onSelectTask: (projectId: string, taskId: string) => void;
  onToggleTaskDone: (projectId: string, taskId: string) => void;
  onFocusProjectAndEditTask: (projectId: string, task: Task) => void;
  onSelectProjectFromSchedule: (projectId: string) => void;
  onQuickCreateScheduleTask: (dateIso: string, startHour?: number) => void;
  onScheduleTaskDrop: (
    projectId: string,
    taskId: string,
    dateIso: string,
    startHour?: number,
    clearTime?: boolean
  ) => void;
  onResizeTaskDuration: (projectId: string, taskId: string, durationHours: number) => void;
  onTaskContextMenu: (e: React.MouseEvent, projectId: string, task: Task) => void;
}

const TIMELINE_HOURS = Array.from({ length: 13 }, (_, i) => 8 + i); // 08:00 to 20:00
const HOUR_ROW_HEIGHT = 50; // slightly airier px per hour

interface EnrichedTaskItem {
  project: Project;
  task: Task;
}

interface PositionedTimedItem extends EnrichedTaskItem {
  start: number;
  end: number;
  colIndex: number;
  totalCols: number;
}

type DragTarget =
  | { type: 'week_day'; dateIso: string }
  | { type: 'day_slot'; hour: number }
  | { type: 'day_allday' }
  | null;

interface ResizeState {
  projectId: string;
  taskId: string;
  startY: number;
  initialDuration: number;
  previewDuration: number;
}

function layoutOverlappingItems(items: EnrichedTaskItem[]): PositionedTimedItem[] {
  if (items.length === 0) return [];

  const sorted = items
    .map((item) => {
      const start = Math.max(8, Math.min(19.5, item.task.startHour ?? 9));
      const dur = Math.max(0.5, item.task.durationHours ?? 1);
      return { ...item, start, end: Math.min(21, start + dur) };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const result: PositionedTimedItem[] = [];
  let cluster: typeof sorted = [];
  let clusterMaxEnd = -1;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const colEndTimes: number[] = [];
    const assigned: { item: (typeof sorted)[number]; col: number }[] = [];

    for (const item of cluster) {
      let col = colEndTimes.findIndex((endTime) => endTime <= item.start + 0.001);
      if (col === -1) {
        col = colEndTimes.length;
        colEndTimes.push(item.end);
      } else {
        colEndTimes[col] = item.end;
      }
      assigned.push({ item, col });
    }

    const totalCols = Math.max(1, colEndTimes.length);
    for (const { item, col } of assigned) {
      result.push({
        ...item,
        colIndex: col,
        totalCols,
      });
    }
    cluster = [];
    clusterMaxEnd = -1;
  };

  for (const item of sorted) {
    if (cluster.length === 0 || item.start < clusterMaxEnd - 0.001) {
      cluster.push(item);
      clusterMaxEnd = Math.max(clusterMaxEnd, item.end);
    } else {
      flushCluster();
      cluster.push(item);
      clusterMaxEnd = item.end;
    }
  }
  flushCluster();

  return result;
}

export const SchedulePlane: React.FC<SchedulePlaneProps> = ({
  projects,
  activeProjectId,
  emphasizedProjectId,
  selectedTaskId,
  todayIso,
  currentHour,
  viewMode,
  selectedDate,
  scopeFilter,
  onChangeViewMode,
  onChangeDate,
  onChangeFilter,
  onSelectTask,
  onToggleTaskDone,
  onFocusProjectAndEditTask,
  onSelectProjectFromSchedule,
  onQuickCreateScheduleTask,
  onScheduleTaskDrop,
  onResizeTaskDuration,
  onTaskContextMenu,
}) => {
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const [isDraggingAny, setIsDraggingAny] = useState(false);
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);

  const weekDays = getWeekDays(selectedDate);
  const weekRangeLabel = `${formatShortDate(weekDays[0])} — ${formatShortDate(weekDays[6])}`;

  useEffect(() => {
    const onDragEnd = () => {
      setIsDraggingAny(false);
      setDragTarget(null);
    };
    window.addEventListener('dragend', onDragEnd);
    return () => window.removeEventListener('dragend', onDragEnd);
  }, []);

  useEffect(() => {
    if (!resizeState) return;

    const handlePointerMove = (e: PointerEvent) => {
      const deltaPx = e.clientY - resizeState.startY;
      const deltaHours = Math.round((deltaPx / HOUR_ROW_HEIGHT) * 2) / 2;
      const nextDur = Math.max(0.5, Math.min(8, resizeState.initialDuration + deltaHours));
      setResizeState((prev) => (prev ? { ...prev, previewDuration: nextDur } : null));
    };

    const handlePointerUp = () => {
      if (resizeState.previewDuration !== resizeState.initialDuration) {
        onResizeTaskDuration(
          resizeState.projectId,
          resizeState.taskId,
          resizeState.previewDuration
        );
      }
      setResizeState(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [resizeState, onResizeTaskDuration]);

  const handleStep = (dir: -1 | 1) => {
    onChangeDate(addDays(selectedDate, viewMode === 'day' ? dir : dir * 7));
  };

  const canAcceptTaskDrag = (e: React.DragEvent) =>
    e.dataTransfer.types.includes('application/helix-task');

  const parseDraggedTask = (
    e: React.DragEvent
  ): { projectId: string; taskId: string } | null => {
    const raw = e.dataTransfer.getData('application/helix-task');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.projectId && parsed?.taskId) {
        return { projectId: parsed.projectId, taskId: parsed.taskId };
      }
    } catch {
      return null;
    }
    return null;
  };

  const visibleProjects = projects.filter(
    (p) => !p.archived || p.id === activeProjectId
  );

  const filterTaskMatches = (project: Project, task: Task): boolean => {
    if (scopeFilter === 'active_project') {
      if (!activeProjectId) return false;
      return project.id === activeProjectId;
    }
    if (scopeFilter === 'blocked_only') {
      return task.status === 'blocked' || Boolean(project.keyBlocker.trim());
    }
    if (scopeFilter === 'milestones') {
      return false;
    }
    return true;
  };

  const filterProjectMilestoneMatches = (project: Project): boolean => {
    if (scopeFilter === 'active_project') {
      if (!activeProjectId) return false;
      return project.id === activeProjectId;
    }
    if (scopeFilter === 'blocked_only') {
      return Boolean(project.keyBlocker.trim());
    }
    return true;
  };

  const getItemsForDate = (dateIso: string): EnrichedTaskItem[] => {
    const items: EnrichedTaskItem[] = [];
    for (const project of visibleProjects) {
      for (const task of project.tasks) {
        if (task.scheduledDate === dateIso && filterTaskMatches(project, task)) {
          items.push({ project, task });
        }
      }
    }
    return items.sort((a, b) => (a.task.startHour ?? 99) - (b.task.startHour ?? 99));
  };

  const getMilestonesForDate = (dateIso: string): Project[] => {
    return visibleProjects.filter(
      (p) => p.nextMilestoneDate === dateIso && filterProjectMilestoneMatches(p)
    );
  };

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;
  const emphasizedProject = projects.find((p) => p.id === emphasizedProjectId) ?? null;
  const hasEmphasis = emphasizedProject !== null;

  const dayItems = getItemsForDate(selectedDate);
  const timedDayItems = layoutOverlappingItems(
    dayItems.filter((item) => item.task.startHour !== undefined)
  );
  const allDayItems = dayItems.filter((item) => item.task.startHour === undefined);
  const dayMilestones = getMilestonesForDate(selectedDate);

  const showLiveNowLine =
    selectedDate === todayIso && currentHour >= 8 && currentHour <= 20.5;

  const filterButtons: { key: ScheduleScopeFilter; label: string }[] = [
    { key: 'all', label: '全部项目' },
    { key: 'active_project', label: '仅当前档案' },
    { key: 'blocked_only', label: '卡点关联' },
    { key: 'milestones', label: '仅里程碑' },
  ];

  return (
    <main
      onDragEnter={(e) => {
        if (canAcceptTaskDrag(e) && !isDraggingAny) setIsDraggingAny(true);
      }}
      className={`flex-1 min-w-[340px] h-full flex flex-col bg-[#FFFFFF] dark:bg-[#161618] text-neutral-900 dark:text-neutral-100 select-none ${
        resizeState ? 'cursor-ns-resize' : ''
      }`}
      aria-label="独立日程与时间平面"
    >
      {/* Top Schedule Plane Header */}
      <header className="h-12 px-5 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Week / Day Lifted-Thumb Segmented Switch */}
          <div className="inline-flex items-center p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => onChangeViewMode('week')}
              title="周视图 (W)"
              className={`px-2.5 py-1 text-xs rounded-md transition-all whitespace-nowrap cursor-pointer ${
                viewMode === 'week'
                  ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              周视图
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('day')}
              title="日视图 (D)"
              className={`px-2.5 py-1 text-xs rounded-md transition-all whitespace-nowrap cursor-pointer ${
                viewMode === 'day'
                  ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              日视图
            </button>
          </div>

          {/* Date Navigation */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors cursor-pointer"
              aria-label={viewMode === 'day' ? '前一天' : '上一周'}
              title={viewMode === 'day' ? '前一天 ([)' : '上一周 ([)'}
            >
              <ChevronLeft strokeWidth={1.7} className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(todayIso)}
              title="回到今天 (T)"
              className={`px-2.5 py-1 text-xs rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                selectedDate === todayIso
                  ? 'bg-black/[0.06] dark:bg-white/[0.1] text-neutral-950 dark:text-white font-medium'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
              }`}
            >
              今天
            </button>
            <button
              type="button"
              onClick={() => handleStep(1)}
              className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors cursor-pointer"
              aria-label={viewMode === 'day' ? '后一天' : '下一周'}
              title={viewMode === 'day' ? '后一天 (])' : '下一周 (])'}
            >
              <ChevronRight strokeWidth={1.7} className="w-4 h-4" />
            </button>
          </div>

          {/* Mini-Calendar Jump Trigger */}
          <div className="min-w-0">
            <ArchivalDatePicker
              variant="header"
              value={selectedDate}
              todayIso={todayIso}
              triggerLabel={
                viewMode === 'day' ? formatChineseDateFull(selectedDate) : `${weekRangeLabel}`
              }
              onChange={onChangeDate}
              ariaLabel="打开月历快速跳转日期"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => onQuickCreateScheduleTask(selectedDate)}
          title="安排新事项 (N)"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-neutral-800 dark:text-neutral-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus strokeWidth={1.8} className="w-3.5 h-3.5" />
          安排事项
        </button>
      </header>

      {/* Independent Scope Filter Bar */}
      <div className="px-5 py-2 border-b border-black/[0.05] dark:border-white/[0.06] bg-[#FAFAFB] dark:bg-[#141416] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-0.5">
          {filterButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => onChangeFilter(btn.key)}
              className={`px-2.5 py-1 text-xs rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                scopeFilter === btn.key
                  ? 'bg-black/[0.065] dark:bg-white/[0.11] text-neutral-950 dark:text-white font-medium'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.03] dark:hover:bg-white/[0.05]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="text-[11px] text-neutral-400 dark:text-neutral-500 truncate max-w-[260px]">
          {emphasizedProject ? (
            <span>
              聚焦{' '}
              <span className="font-mono text-neutral-800 dark:text-neutral-200 font-medium">
                {emphasizedProject.code}
              </span>{' '}
              ·{' '}
              <span className="text-neutral-700 dark:text-neutral-300">
                {emphasizedProject.name}
              </span>
            </span>
          ) : (
            <span>双击空白时段安排 · 右键调期</span>
          )}
        </div>
      </div>

      {/* Empty prompt if user selected "仅当前档案" while all left projects are folded */}
      {scopeFilter === 'active_project' && !activeProject ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
            尚未展开左侧项目档案
          </p>
          <p className="mt-1.5 text-xs text-neutral-400 dark:text-neutral-500 max-w-xs leading-relaxed">
            当前筛选为「仅当前档案」。请在左侧点击任意档案展开，或切换回「全部项目」视图。
          </p>
          <button
            type="button"
            onClick={() => onChangeFilter('all')}
            className="mt-4 px-3.5 py-1.5 text-xs font-medium bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] rounded-lg cursor-pointer"
          >
            切换为全部项目
          </button>
        </div>
      ) : viewMode === 'day' ? (
        /* DAY VIEW */
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Day Milestones & All-day Drop Strip */}
          {(dayMilestones.length > 0 || allDayItems.length > 0 || isDraggingAny) && (
            <div
              onDragOver={(e) => {
                if (!canAcceptTaskDrag(e)) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragTarget?.type !== 'day_allday') {
                  setDragTarget({ type: 'day_allday' });
                }
              }}
              onDragLeave={(e) => {
                if (
                  e.currentTarget.contains(e.relatedTarget as Node) === false &&
                  dragTarget?.type === 'day_allday'
                ) {
                  setDragTarget(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragTarget(null);
                setIsDraggingAny(false);
                const payload = parseDraggedTask(e);
                if (payload) {
                  onScheduleTaskDrop(payload.projectId, payload.taskId, selectedDate, undefined, true);
                }
              }}
              className={`px-5 py-2.5 border-b border-black/[0.05] dark:border-white/[0.06] space-y-1.5 shrink-0 transition-colors ${
                dragTarget?.type === 'day_allday'
                  ? 'bg-black/[0.04] dark:bg-white/[0.06]'
                  : 'bg-[#FAFAFB] dark:bg-[#141416]'
              }`}
            >
              {dragTarget?.type === 'day_allday' ? (
                <div className="py-1.5 text-center font-mono text-[11px] text-neutral-900 dark:text-neutral-100 border border-dashed border-neutral-400 dark:border-neutral-500 rounded-lg">
                  松手设为 {formatShortDate(selectedDate)} 全天事项
                </div>
              ) : (
                isDraggingAny &&
                dayMilestones.length === 0 &&
                allDayItems.length === 0 && (
                  <div className="py-1.5 text-center font-mono text-[10px] text-neutral-400 dark:text-neutral-500 border border-dashed border-black/[0.12] dark:border-white/[0.12] rounded-lg">
                    拖放至此处设为全天事项
                  </div>
                )
              )}

              {dayMilestones.map((proj) => {
                const isEmphasized = proj.id === emphasizedProjectId;
                return (
                  <button
                    key={`ms-${proj.id}`}
                    type="button"
                    onClick={() => onSelectProjectFromSchedule(proj.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs border rounded-lg text-left cursor-pointer transition-all ${
                      !hasEmphasis || isEmphasized
                        ? 'border-black/[0.1] dark:border-white/[0.12] bg-white dark:bg-[#1E1E21] text-neutral-900 dark:text-neutral-100 shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
                        : 'border-transparent bg-black/[0.025] dark:bg-white/[0.03] text-neutral-500 dark:text-neutral-400 opacity-55 hover:opacity-95'
                    }`}
                  >
                    <span className="truncate font-medium">
                      <span className="font-mono text-[11px] mr-2 text-neutral-500">◆ 节点</span>
                      <span className="font-mono text-[11px] opacity-65 mr-1.5">{proj.code}</span>
                      {proj.name} — {proj.nextMilestone}
                    </span>
                    <span className="font-mono text-[11px] text-neutral-400 shrink-0">
                      {formatShortDate(proj.nextMilestoneDate)}
                    </span>
                  </button>
                );
              })}

              {allDayItems.map(({ project, task }) => {
                const isSelectedTask = task.id === selectedTaskId;
                const isEmphasized = project.id === emphasizedProjectId;
                return (
                  <div
                    key={task.id}
                    draggable
                    onClick={() => onSelectTask(project.id, task.id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onSelectTask(project.id, task.id);
                      onTaskContextMenu(e, project.id, task);
                    }}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/helix-task',
                        JSON.stringify({ projectId: project.id, taskId: task.id })
                      );
                      e.dataTransfer.effectAllowed = 'move';
                      setIsDraggingAny(true);
                    }}
                    className={`flex items-center justify-between gap-2 px-3 py-1.5 text-xs border rounded-lg cursor-grab active:cursor-grabbing transition-all ${
                      isSelectedTask
                        ? 'bg-black/[0.055] dark:bg-white/[0.09] border-neutral-900/35 dark:border-neutral-200/40 text-neutral-950 dark:text-white'
                        : !hasEmphasis || isEmphasized
                        ? 'border-black/[0.08] dark:border-white/[0.1] bg-white dark:bg-[#1E1E21] text-neutral-900 dark:text-neutral-100 shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
                        : 'border-transparent bg-black/[0.025] dark:bg-white/[0.03] text-neutral-500 dark:text-neutral-400 opacity-55 hover:opacity-95'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTaskDone(project.id, task.id);
                        }}
                        className={`w-3.5 h-3.5 shrink-0 border rounded-[4px] flex items-center justify-center cursor-pointer ${
                          task.status === 'done'
                            ? 'bg-[#18181A] border-[#18181A] text-white dark:bg-[#F4F4F5] dark:border-[#F4F4F5] dark:text-[#111112]'
                            : 'border-neutral-300 dark:border-neutral-600'
                        }`}
                      >
                        {task.status === 'done' && <Check strokeWidth={2.2} className="w-2.5 h-2.5" />}
                      </button>
                      <span className="font-mono text-[11px] text-neutral-400 shrink-0">
                        {project.code}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(project.id, task.id);
                          onFocusProjectAndEditTask(project.id, task);
                        }}
                        className={`truncate text-left cursor-pointer hover:underline ${
                          task.status === 'done' ? 'line-through opacity-55' : 'font-medium'
                        }`}
                      >
                        {task.title}
                      </button>
                    </div>
                    <span className="font-mono text-[11px] text-neutral-400 shrink-0">全天</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Day Timeline Grid (08:00 - 20:00) */}
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
            {scopeFilter === 'milestones' && dayMilestones.length === 0 ? (
              <div className="py-16 text-center text-xs text-neutral-400">
                当日无项目节点里程碑
              </div>
            ) : (
              <div
                className="relative"
                style={{ height: `${TIMELINE_HOURS.length * HOUR_ROW_HEIGHT}px` }}
              >
                {/* Whisper-quiet Hourly Hairlines */}
                {TIMELINE_HOURS.map((hour, idx) => {
                  const isSlotOver =
                    dragTarget?.type === 'day_slot' && dragTarget.hour === hour;
                  return (
                    <div
                      key={hour}
                      onDoubleClick={() => onQuickCreateScheduleTask(selectedDate, hour)}
                      title={`双击在 ${String(hour).padStart(2, '0')}:00 快速新增任务`}
                      onDragOver={(e) => {
                        if (!canAcceptTaskDrag(e)) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragTarget?.type !== 'day_slot' || dragTarget.hour !== hour) {
                          setDragTarget({ type: 'day_slot', hour });
                        }
                      }}
                      onDragLeave={() => {
                        if (dragTarget?.type === 'day_slot' && dragTarget.hour === hour) {
                          setDragTarget(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragTarget(null);
                        setIsDraggingAny(false);
                        const payload = parseDraggedTask(e);
                        if (payload) {
                          onScheduleTaskDrop(payload.projectId, payload.taskId, selectedDate, hour);
                        }
                      }}
                      className="absolute left-0 right-0 flex items-start group/slot"
                      style={{ top: `${idx * HOUR_ROW_HEIGHT}px`, height: `${HOUR_ROW_HEIGHT}px` }}
                    >
                      <span className="w-14 shrink-0 font-mono text-[11px] text-neutral-400/80 dark:text-neutral-500 -mt-1.5 pointer-events-none">
                        {String(hour).padStart(2, '0')}:00
                      </span>
                      <div
                        className={`flex-1 border-t h-full transition-colors rounded-r-md ${
                          isSlotOver
                            ? 'border-neutral-900/40 dark:border-neutral-200/40 bg-black/[0.04] dark:bg-white/[0.06]'
                            : 'border-black/[0.05] dark:border-white/[0.055] group-hover/slot:bg-black/[0.012] dark:group-hover/slot:bg-white/[0.015]'
                        }`}
                      >
                        {isSlotOver && (
                          <span className="inline-block px-2 py-0.5 font-mono text-[10px] text-neutral-700 dark:text-neutral-200">
                            排入 {String(hour).padStart(2, '0')}:00
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Real-time Current Time Indicator */}
                {showLiveNowLine && (
                  <div
                    className="absolute left-0 right-0 z-30 pointer-events-none flex items-center"
                    style={{ top: `${(currentHour - 8) * HOUR_ROW_HEIGHT}px` }}
                  >
                    <span className="w-14 pr-2 text-right font-mono text-[10px] font-semibold text-neutral-900 dark:text-neutral-100 -mt-0.5">
                      {formatHourSlot(currentHour)}
                    </span>
                    <div className="flex-1 border-t-[1.5px] border-neutral-900 dark:border-neutral-100 flex items-center">
                      <span className="w-2 h-2 rounded-full bg-neutral-900 dark:bg-neutral-100 -ml-1 -mt-px" />
                    </div>
                  </div>
                )}

                {/* Scheduled Task Blocks */}
                <div className="absolute left-14 right-0 top-0 bottom-0 pointer-events-none">
                  {timedDayItems.map(({ project, task, start, colIndex, totalCols }) => {
                    const isResizingThis =
                      resizeState?.projectId === project.id && resizeState?.taskId === task.id;
                    const activeDur = isResizingThis
                      ? resizeState.previewDuration
                      : task.durationHours ?? 1;
                    const topPx = (start - 8) * HOUR_ROW_HEIGHT + 2;
                    const heightPx = Math.max(38, activeDur * HOUR_ROW_HEIGHT - 4);
                    const isSelectedTask = task.id === selectedTaskId;
                    const isFromEmphasized = project.id === emphasizedProjectId;
                    const isBlocked = task.status === 'blocked';

                    const colWidthPct = 100 / totalCols;
                    const leftPct = colIndex * colWidthPct;

                    return (
                      <div
                        key={task.id}
                        draggable={!isResizingThis}
                        onClick={() => onSelectTask(project.id, task.id)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectTask(project.id, task.id);
                          onTaskContextMenu(e, project.id, task);
                        }}
                        onDragStart={(e) => {
                          if (isResizingThis) {
                            e.preventDefault();
                            return;
                          }
                          e.dataTransfer.setData(
                            'application/helix-task',
                            JSON.stringify({ projectId: project.id, taskId: task.id })
                          );
                          e.dataTransfer.effectAllowed = 'move';
                          setIsDraggingAny(true);
                        }}
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 3px)`,
                          width: `calc(${colWidthPct}% - 6px)`,
                        }}
                        className={`pointer-events-auto absolute px-3 py-2 rounded-[10px] border flex flex-col justify-between transition-[background-color,border-color,opacity,box-shadow] duration-150 cursor-grab active:cursor-grabbing group/block ${
                          isResizingThis || isSelectedTask
                            ? 'bg-[#F2F2F4] dark:bg-[#242428] border-neutral-900/40 dark:border-neutral-200/45 text-neutral-950 dark:text-white shadow-[0_4px_14px_-4px_rgba(0,0,0,0.12)] z-20'
                            : isFromEmphasized
                            ? isBlocked
                              ? 'bg-white dark:bg-[#1E1E21] border-dashed border-neutral-500 dark:border-neutral-400 text-neutral-900 dark:text-neutral-100 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.08)] z-10'
                              : 'bg-white dark:bg-[#1F1F22] border-black/[0.14] dark:border-white/[0.16] text-neutral-900 dark:text-neutral-100 shadow-[0_2px_10px_-3px_rgba(0,0,0,0.07)] z-10'
                            : hasEmphasis
                            ? 'bg-[#FAFAFB] dark:bg-[#19191B] border-black/[0.05] dark:border-white/[0.06] text-neutral-500 dark:text-neutral-400 opacity-55 hover:opacity-95'
                            : isBlocked
                            ? 'bg-[#FAFAFB] dark:bg-[#1D1D20] border-dashed border-neutral-400 dark:border-neutral-500 text-neutral-900 dark:text-neutral-100'
                            : 'bg-[#F7F7F8] dark:bg-[#1C1C1E] border-black/[0.07] dark:border-white/[0.08] text-neutral-900 dark:text-neutral-100 hover:bg-white dark:hover:bg-[#212124] hover:border-black/[0.15] dark:hover:border-white/[0.16]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5 min-w-0">
                          <div className="flex items-start gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleTaskDone(project.id, task.id);
                              }}
                              className={`mt-0.5 w-3.5 h-3.5 shrink-0 border rounded-[4px] flex items-center justify-center cursor-pointer ${
                                task.status === 'done'
                                  ? 'bg-[#18181A] text-white border-[#18181A] dark:bg-[#F4F4F5] dark:text-[#111112] dark:border-[#F4F4F5]'
                                  : 'border-neutral-300 dark:border-neutral-600'
                              }`}
                              aria-label="切换任务完成状态"
                            >
                              {task.status === 'done' && (
                                <Check strokeWidth={2.2} className="w-2.5 h-2.5" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectTask(project.id, task.id);
                                onFocusProjectAndEditTask(project.id, task);
                              }}
                              className={`text-left text-xs font-medium truncate cursor-pointer hover:underline ${
                                task.status === 'done' ? 'line-through opacity-55' : ''
                              }`}
                            >
                              <span className="font-mono text-[11px] opacity-55 mr-1.5">
                                {project.code}
                              </span>
                              {task.title}
                            </button>
                          </div>

                          <span className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500 shrink-0">
                            {formatHourSlot(start)}–{formatHourSlot(start + activeDur)}
                          </span>
                        </div>

                        {heightPx >= 58 && (
                          <div className="flex items-center justify-between text-[11px] text-neutral-400 dark:text-neutral-500 pl-5 pb-0.5">
                            <span className="truncate">
                              {project.name} · {task.assignee}
                            </span>
                            {isBlocked && (
                              <span className="font-mono text-[10px] font-medium text-neutral-700 dark:text-neutral-300 shrink-0">
                                ◆ 卡点
                              </span>
                            )}
                          </div>
                        )}

                        {/* Bottom Edge Duration Resize Handle */}
                        <div
                          role="separator"
                          aria-orientation="horizontal"
                          aria-label="拖拽调整任务时长"
                          title="拖拽底部调整任务时长（按 0.5h 吸附）"
                          onPointerDown={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setResizeState({
                              projectId: project.id,
                              taskId: task.id,
                              startY: e.clientY,
                              initialDuration: task.durationHours ?? 1,
                              previewDuration: task.durationHours ?? 1,
                            });
                          }}
                          className="absolute left-3 right-3 -bottom-0.5 h-2.5 cursor-ns-resize flex items-end justify-center pb-0.5"
                        >
                          <span
                            className={`w-7 h-[2px] rounded-full transition-opacity ${
                              isResizingThis
                                ? 'bg-neutral-900 dark:bg-neutral-100 opacity-80'
                                : 'bg-neutral-400 opacity-0 group-hover/block:opacity-45'
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* WEEK VIEW (Airy 7-column tactile monochrome matrix) */
        <div className="flex-1 min-h-0 flex flex-col overflow-x-auto overflow-y-hidden">
          <div className="flex-1 min-h-0 min-w-[560px] flex flex-col">
            <div className="grid grid-cols-7 border-b border-black/[0.06] dark:border-white/[0.07] shrink-0">
              {weekDays.map((dayIso) => {
                const isToday = dayIso === todayIso;
                const isSelected = dayIso === selectedDate;
                return (
                  <button
                    key={dayIso}
                    type="button"
                    onClick={() => {
                      onChangeDate(dayIso);
                      onChangeViewMode('day');
                    }}
                    className={`px-3 py-2.5 text-left border-r last:border-r-0 border-black/[0.05] dark:border-white/[0.06] transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-black/[0.04] dark:bg-white/[0.06]'
                        : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.035]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[11px] ${
                          isSelected
                            ? 'text-neutral-900 dark:text-neutral-100 font-medium'
                            : 'text-neutral-400 dark:text-neutral-500'
                        }`}
                      >
                        {getWeekdayLabel(dayIso)}
                      </span>
                      {isToday && (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 leading-none rounded-md bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] font-medium">
                          今
                        </span>
                      )}
                    </div>
                    <div
                      className={`mt-1 font-mono text-xs ${
                        isSelected || isToday
                          ? 'font-semibold text-neutral-950 dark:text-white'
                          : 'font-medium text-neutral-700 dark:text-neutral-300'
                      }`}
                    >
                      {formatShortDate(dayIso)}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex-1 min-h-0 grid grid-cols-7 divide-x divide-black/[0.05] dark:divide-white/[0.06] overflow-y-auto">
              {weekDays.map((dayIso) => {
                const items = getItemsForDate(dayIso);
                const milestones = getMilestonesForDate(dayIso);
                const isSelected = dayIso === selectedDate;
                const isDropOver =
                  dragTarget?.type === 'week_day' && dragTarget.dateIso === dayIso;

                return (
                  <div
                    key={dayIso}
                    onDoubleClick={(e) => {
                      if (e.target === e.currentTarget) {
                        onQuickCreateScheduleTask(dayIso);
                      }
                    }}
                    onDragOver={(e) => {
                      if (!canAcceptTaskDrag(e)) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragTarget?.type !== 'week_day' || dragTarget.dateIso !== dayIso) {
                        setDragTarget({ type: 'week_day', dateIso: dayIso });
                      }
                    }}
                    onDragLeave={(e) => {
                      if (
                        e.currentTarget.contains(e.relatedTarget as Node) === false &&
                        dragTarget?.type === 'week_day' &&
                        dragTarget.dateIso === dayIso
                      ) {
                        setDragTarget(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragTarget(null);
                      setIsDraggingAny(false);
                      const payload = parseDraggedTask(e);
                      if (payload) {
                        onScheduleTaskDrop(payload.projectId, payload.taskId, dayIso);
                      }
                    }}
                    className={`p-2 space-y-2 min-h-[260px] transition-colors ${
                      isDropOver
                        ? 'bg-black/[0.04] dark:bg-white/[0.06]'
                        : isSelected
                        ? 'bg-[#FAFAFB] dark:bg-[#19191B]'
                        : ''
                    }`}
                  >
                    {isDropOver && (
                      <div className="p-1.5 border border-dashed border-neutral-400 dark:border-neutral-500 text-[10px] font-mono text-center text-neutral-700 dark:text-neutral-200 rounded-lg">
                        松手排入 {formatShortDate(dayIso)}
                      </div>
                    )}

                    {milestones.map((proj) => {
                      const isEmphasized = proj.id === emphasizedProjectId;
                      return (
                        <button
                          key={`wk-ms-${proj.id}`}
                          type="button"
                          onClick={() => onSelectProjectFromSchedule(proj.id)}
                          className={`w-full p-2 text-left text-[11px] leading-snug border rounded-[10px] cursor-pointer transition-all duration-200 ${
                            !hasEmphasis || isEmphasized
                              ? 'border-black/[0.12] dark:border-white/[0.14] bg-[#F4F4F6] dark:bg-[#222226] text-neutral-900 dark:text-neutral-100'
                              : 'border-transparent bg-black/[0.02] dark:bg-white/[0.03] text-neutral-400 dark:text-neutral-500 opacity-55 hover:opacity-95'
                          }`}
                        >
                          <div className="font-mono text-[10px] text-neutral-500 dark:text-neutral-400">
                            ◆ 节点 · {proj.code}
                          </div>
                          <div className="font-medium line-clamp-2 mt-0.5">
                            {proj.nextMilestone}
                          </div>
                        </button>
                      );
                    })}

                    {items.map(({ project, task }) => {
                      const isSelectedTask = task.id === selectedTaskId;
                      const isFromEmphasized = project.id === emphasizedProjectId;
                      const subTotal = task.subtasks?.length ?? 0;
                      const subDone = task.subtasks?.filter((s) => s.done).length ?? 0;

                      return (
                        <div
                          key={task.id}
                          draggable
                          onClick={() => onSelectTask(project.id, task.id)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            onSelectTask(project.id, task.id);
                            onTaskContextMenu(e, project.id, task);
                          }}
                          onDragStart={(e) => {
                            e.dataTransfer.setData(
                              'application/helix-task',
                              JSON.stringify({ projectId: project.id, taskId: task.id })
                            );
                            e.dataTransfer.effectAllowed = 'move';
                            setIsDraggingAny(true);
                          }}
                          className={`p-2 border rounded-[10px] text-[11px] leading-snug transition-all duration-150 cursor-grab active:cursor-grabbing ${
                            isSelectedTask
                              ? 'bg-[#F0F0F3] dark:bg-[#252529] border-neutral-900/35 dark:border-neutral-200/40 text-neutral-950 dark:text-white shadow-[0_2px_8px_rgba(0,0,0,0.06)] opacity-100'
                              : isFromEmphasized
                              ? task.status === 'blocked'
                                ? 'border-dashed border-neutral-400 dark:border-neutral-500 bg-white dark:bg-[#1E1E21] text-neutral-900 dark:text-neutral-100 shadow-[0_1px_4px_rgba(0,0,0,0.04)] opacity-100'
                                : 'border-black/[0.11] dark:border-white/[0.13] bg-white dark:bg-[#1E1E21] text-neutral-900 dark:text-neutral-100 shadow-[0_1px_4px_rgba(0,0,0,0.04)] opacity-100'
                              : hasEmphasis
                              ? 'border-black/[0.045] dark:border-white/[0.05] bg-transparent text-neutral-500 dark:text-neutral-400 opacity-50 hover:opacity-95'
                              : task.status === 'blocked'
                              ? 'border-dashed border-neutral-400 dark:border-neutral-500 bg-[#FAFAFB] dark:bg-[#1D1D20]'
                              : 'border-black/[0.065] dark:border-white/[0.07] bg-white dark:bg-[#1B1B1E] shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:border-black/[0.14] dark:hover:border-white/[0.15]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-neutral-400 dark:text-neutral-500">
                            <span className="truncate">
                              {project.code} · {formatHourSlot(task.startHour)}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleTaskDone(project.id, task.id);
                              }}
                              className={`w-3.5 h-3.5 shrink-0 border rounded-[4px] flex items-center justify-center cursor-pointer ${
                                task.status === 'done'
                                  ? 'bg-[#18181A] border-[#18181A] text-white dark:bg-[#F4F4F5] dark:border-[#F4F4F5] dark:text-[#111112]'
                                  : 'border-neutral-300 dark:border-neutral-600'
                              }`}
                              aria-label="切换完成"
                            >
                              {task.status === 'done' && (
                                <Check strokeWidth={2.2} className="w-2.5 h-2.5" />
                              )}
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTask(project.id, task.id);
                              onFocusProjectAndEditTask(project.id, task);
                            }}
                            className={`mt-1 text-left w-full line-clamp-2 cursor-pointer hover:underline ${
                              task.status === 'done'
                                ? 'line-through text-neutral-400 dark:text-neutral-500'
                                : 'text-neutral-900 dark:text-neutral-100 font-medium'
                            }`}
                          >
                            {task.title}
                          </button>

                          {(task.status === 'blocked' || subTotal > 0) && (
                            <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-neutral-400 dark:text-neutral-500">
                              <span className="text-neutral-700 dark:text-neutral-300">
                                {task.status === 'blocked' ? '◆ 卡点' : ''}
                              </span>
                              {subTotal > 0 && (
                                <span>
                                  ✓{subDone}/{subTotal}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {items.length === 0 && milestones.length === 0 && (
                      <div
                        onDoubleClick={() => onQuickCreateScheduleTask(dayIso)}
                        className="pt-5 text-center text-[10px] text-neutral-300/70 dark:text-neutral-700 font-mono"
                      >
                        —
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
