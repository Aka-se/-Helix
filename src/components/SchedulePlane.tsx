import React, { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  GripVertical,
  Inbox,
  Pencil,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  Project,
  ProjectMilestone,
  ScheduleScopeFilter,
  ScheduleViewMode,
  Task,
  UiStyle,
} from '../types';
import {
  addDays,
  addMonths,
  formatChineseDateFull,
  formatHourSlot,
  formatShortDate,
  formatYearMonthZh,
  getMonthCalendarGrid,
  getWeekDays,
  getWeekdayLabel,
  parseISODate,
} from '../utils/date';
import { getProjectMilestones } from '../utils/milestones';
import { getPrimaryBtnClass } from '../utils/themeStyles';
import { ArchivalDatePicker } from './ArchivalControls';
import { PriorityIcon } from './PriorityIcon';
import { PWAInstallControl } from './PWAInstallControl';

interface SchedulePlaneProps {
  projects: Project[];
  expandedProjectIds: string[];
  emphasizedProjectIds: string[];
  selectedTaskId: string | null;
  todayIso: string;
  currentHour: number;
  viewMode: ScheduleViewMode;
  selectedDate: string;
  scopeFilter: ScheduleScopeFilter;
  uiStyle: UiStyle;
  backlogTrayOpen: boolean;
  isCompactLayout?: boolean;
  jumpTodayNonce?: number;
  onChangeViewMode: (mode: ScheduleViewMode) => void;
  onChangeDate: (iso: string) => void;
  onJumpToday: () => void;
  onChangeFilter: (filter: ScheduleScopeFilter) => void;
  onToggleBacklogTray: () => void;
  onSelectTask: (projectId: string, taskId: string) => void;
  onToggleTaskDone: (projectId: string, taskId: string) => void;
  onFocusProjectAndEditTask: (projectId: string, task: Task) => void;
  onSelectProjectFromSchedule: (projectId: string) => void;
  onQuickCreateScheduleTask: (dateIso: string, startHour?: number) => void;
  onQuickCreateBacklogTask: () => void;
  onScheduleTaskDrop: (
    projectId: string,
    taskId: string,
    dateIso: string,
    startHour?: number,
    clearTime?: boolean
  ) => void;
  onUnscheduleTask: (projectId: string, taskId: string) => void;
  onRescheduleMilestone: (projectId: string, milestoneId: string, nextDate: string) => void;
  onResizeTaskDuration: (projectId: string, taskId: string, durationHours: number) => void;
  onTaskContextMenu: (e: React.MouseEvent, projectId: string, task: Task) => void;
  onSwitchToBlueprint?: () => void;
}

const TIMELINE_START_HOUR = 6;
const TIMELINE_HOURS = Array.from({ length: 18 }, (_, i) => TIMELINE_START_HOUR + i); // 06:00 to 23:00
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
  | { type: 'month_day'; dateIso: string }
  | { type: 'day_slot'; hour: number }
  | { type: 'day_allday' }
  | { type: 'backlog_unschedule' }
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
      const start = Math.max(TIMELINE_START_HOUR, Math.min(23.5, item.task.startHour ?? 9));
      const dur = Math.max(0.5, item.task.durationHours ?? 1);
      return { ...item, start, end: Math.min(24, start + dur) };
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
  expandedProjectIds,
  emphasizedProjectIds,
  selectedTaskId,
  todayIso,
  currentHour,
  viewMode,
  selectedDate,
  scopeFilter,
  uiStyle,
  backlogTrayOpen,
  isCompactLayout = false,
  jumpTodayNonce = 0,
  onChangeViewMode,
  onChangeDate,
  onJumpToday,
  onChangeFilter,
  onToggleBacklogTray,
  onSelectTask,
  onToggleTaskDone,
  onFocusProjectAndEditTask,
  onSelectProjectFromSchedule,
  onQuickCreateScheduleTask,
  onQuickCreateBacklogTask,
  onScheduleTaskDrop,
  onUnscheduleTask,
  onRescheduleMilestone,
  onResizeTaskDuration,
  onTaskContextMenu,
  onSwitchToBlueprint,
}) => {
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const [isDraggingAny, setIsDraggingAny] = useState(false);
  const [isDraggingScheduled, setIsDraggingScheduled] = useState(false);
  const [backlogScope, setBacklogScope] = useState<'all' | 'expanded'>('all');
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);
  const dayTimelineScrollRef = useRef<HTMLDivElement>(null);
  const prevViewModeRef = useRef<ScheduleViewMode>(viewMode);
  const isMac = uiStyle === 'macos';
  const isInstrument = uiStyle === 'instrument';
  const isModern = isMac || isInstrument;

  const weekDays = getWeekDays(selectedDate);
  const weekRangeLabel = `${formatShortDate(weekDays[0])} — ${formatShortDate(weekDays[6])}`;
  const selectedDateObj = parseISODate(selectedDate);
  const monthYear = selectedDateObj.getFullYear();
  const monthIndex0 = selectedDateObj.getMonth();
  const monthCells = getMonthCalendarGrid(monthYear, monthIndex0);
  const monthLabel = formatYearMonthZh(monthYear, monthIndex0);

  useEffect(() => {
    const onDragEnd = () => {
      setIsDraggingAny(false);
      setIsDraggingScheduled(false);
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
    if (viewMode === 'day') {
      onChangeDate(addDays(selectedDate, dir));
    } else if (viewMode === 'week') {
      onChangeDate(addDays(selectedDate, dir * 7));
    } else {
      onChangeDate(addMonths(selectedDate, dir));
    }
  };

  const canAcceptTaskDrag = (e: React.DragEvent) =>
    e.dataTransfer.types.includes('application/helix-task');

  const canAcceptMilestoneDrag = (e: React.DragEvent) =>
    e.dataTransfer.types.includes('application/helix-milestone');

  const canAcceptCalendarDrop = (e: React.DragEvent) =>
    canAcceptTaskDrag(e) || canAcceptMilestoneDrag(e);

  const canAcceptScheduledTaskDrag = (e: React.DragEvent) =>
    e.dataTransfer.types.includes('application/helix-scheduled');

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

  const parseDraggedMilestone = (
    e: React.DragEvent
  ): { projectId: string; milestoneId: string } | null => {
    const raw = e.dataTransfer.getData('application/helix-milestone');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.projectId && parsed?.milestoneId) {
        return { projectId: parsed.projectId, milestoneId: parsed.milestoneId };
      }
    } catch {
      return null;
    }
    return null;
  };

  const expandedSet = new Set(expandedProjectIds);
  const emphasizedSet = new Set(emphasizedProjectIds);
  const visibleProjects = projects.filter((p) => !p.archived || expandedSet.has(p.id));

  const filterTaskMatches = (project: Project, task: Task): boolean => {
    if (scopeFilter === 'active_project') {
      if (expandedProjectIds.length === 0) return false;
      return expandedSet.has(project.id);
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
      if (expandedProjectIds.length === 0) return false;
      return expandedSet.has(project.id);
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

  const getMilestonesForDate = (
    dateIso: string
  ): { project: Project; milestone: ProjectMilestone }[] => {
    const list: { project: Project; milestone: ProjectMilestone }[] = [];
    for (const project of visibleProjects) {
      if (!filterProjectMilestoneMatches(project)) continue;
      for (const milestone of getProjectMilestones(project)) {
        if (milestone.date === dateIso) {
          list.push({ project, milestone });
        }
      }
    }
    return list;
  };

  const hasExpandedProjects = expandedProjectIds.length > 0;
  const emphasizedProjectsList = emphasizedProjectIds
    .map((id) => projects.find((p) => p.id === id))
    .filter((p): p is Project => Boolean(p));
  const hasEmphasis = emphasizedProjectsList.length > 0;

  const dayItems = getItemsForDate(selectedDate);
  const timedDayItems = layoutOverlappingItems(
    dayItems.filter((item) => item.task.startHour !== undefined)
  );
  const allDayItems = dayItems.filter((item) => item.task.startHour === undefined);
  const dayMilestones = getMilestonesForDate(selectedDate);

  const showLiveNowLine =
    selectedDate === todayIso &&
    currentHour >= TIMELINE_START_HOUR &&
    currentHour <= 24;

  // Auto-scroll Day timeline to live current time (today) or earliest task / 08:00 core start
  useEffect(() => {
    const wasDay = prevViewModeRef.current === 'day';
    prevViewModeRef.current = viewMode;
    if (viewMode !== 'day') return;

    const raf = window.requestAnimationFrame(() => {
      const scroller = dayTimelineScrollRef.current;
      if (!scroller) return;

      let targetHour = 8;
      if (selectedDate === todayIso && currentHour >= TIMELINE_START_HOUR && currentHour <= 23.5) {
        targetHour = Math.max(TIMELINE_START_HOUR, currentHour - 2.2);
      } else if (timedDayItems.length > 0) {
        const earliest = Math.min(...timedDayItems.map((item) => item.start));
        targetHour = Math.max(TIMELINE_START_HOUR, Math.min(earliest - 0.8, 10));
      }

      const targetTop = Math.max(0, (targetHour - TIMELINE_START_HOUR) * HOUR_ROW_HEIGHT);
      scroller.scrollTo({
        top: targetTop,
        behavior: wasDay ? 'smooth' : 'auto',
      });
    });

    return () => window.cancelAnimationFrame(raf);
    // Intentionally sync on view switch, date change, or explicit Jump-to-Today trigger
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, selectedDate, jumpTodayNonce]);

  // Global Unscheduled Backlog groups (active projects, non-done tasks without scheduledDate)
  const effectiveBacklogScope =
    backlogScope === 'expanded' && hasExpandedProjects ? 'expanded' : 'all';

  const allBacklogGroups = visibleProjects
    .map((project) => {
      const tasks = project.tasks
        .filter((t) => !t.scheduledDate && t.status !== 'done')
        .sort((a, b) => {
          const score = (t: Task) =>
            (t.status === 'blocked' ? 4 : 0) +
            (t.priority === 'high' ? 2 : t.priority === 'normal' ? 1 : 0);
          return score(b) - score(a);
        });
      return { project, tasks };
    })
    .filter((group) => group.tasks.length > 0);

  const totalBacklogCount = allBacklogGroups.reduce((sum, g) => sum + g.tasks.length, 0);
  const filteredBacklogGroups =
    effectiveBacklogScope === 'expanded'
      ? allBacklogGroups.filter((g) => expandedSet.has(g.project.id))
      : allBacklogGroups;
  const filteredBacklogCount = filteredBacklogGroups.reduce((sum, g) => sum + g.tasks.length, 0);

  const filterButtons: { key: ScheduleScopeFilter; label: string }[] = [
    { key: 'all', label: '全部项目' },
    {
      key: 'active_project',
      label:
        expandedProjectIds.length > 0
          ? `已展开档案 (${expandedProjectIds.length})`
          : '已展开档案',
    },
    { key: 'blocked_only', label: '卡点关联' },
    { key: 'milestones', label: '仅里程碑' },
  ];

  return (
    <main
      onDragEnter={(e) => {
        if ((canAcceptTaskDrag(e) || canAcceptMilestoneDrag(e)) && !isDraggingAny) {
          setIsDraggingAny(true);
        }
        if (canAcceptScheduledTaskDrag(e) && !isDraggingScheduled) {
          setIsDraggingScheduled(true);
        }
      }}
      className={`flex-1 min-w-0 lg:min-w-[320px] ${
        isCompactLayout ? 'min-h-0' : 'h-full'
      } flex flex-col text-neutral-900 dark:text-neutral-100 select-none ${
        isInstrument
          ? 'bg-[#FFFFFF] dark:bg-[#151516]'
          : isMac
          ? 'bg-[#FFFFFF] dark:bg-[#161617]'
          : 'bg-[#FFFFFF] dark:bg-[#161618]'
      } ${resizeState ? 'cursor-ns-resize' : ''}`}
      aria-label="独立日程与时间平面"
    >
      {/* Top Schedule Plane Header */}
      <header
        className={`h-11 px-3 sm:px-5 border-b flex items-center justify-between gap-1.5 sm:gap-3 shrink-0 ${
          isInstrument
            ? 'border-black/[0.06] dark:border-white/[0.07] bg-white/80 dark:bg-[#161618]/82 backdrop-blur-xl shadow-[inset_0_-1px_0_rgba(255,255,255,0.65)] dark:shadow-[inset_0_-1px_0_rgba(255,255,255,0.03)]'
            : isMac
            ? 'border-neutral-200/80 dark:border-white/[0.07] bg-[#FFFFFF] dark:bg-[#161617]'
            : 'border-black/[0.06] dark:border-white/[0.07]'
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          {/* Right Plane Mode Switcher: Schedule | Blueprint */}
          {onSwitchToBlueprint && (
            <div
              className={`inline-flex items-center p-0.5 rounded-lg shrink-0 ${
                isModern
                  ? 'bg-[#F2F2F4] dark:bg-white/[0.07]'
                  : 'bg-black/[0.045] dark:bg-white/[0.07]'
              }`}
            >
              <button
                type="button"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)] cursor-default whitespace-nowrap"
              >
                <CalendarDays strokeWidth={1.7} className="w-3.5 h-3.5" />
                <span className="hidden md:inline">日程</span>
              </button>
              <button
                type="button"
                onClick={onSwitchToBlueprint}
                title="切换到项目总图平面"
                className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Compass strokeWidth={1.7} className="w-3.5 h-3.5" />
                <span className="hidden md:inline">总图</span>
              </button>
            </div>
          )}

          {/* Day / Week / Month Lifted-Thumb Segmented Switch */}
          <div
            className={`inline-flex items-center p-0.5 rounded-lg shrink-0 ${
              isModern
                ? 'bg-[#F2F2F4] dark:bg-white/[0.07]'
                : 'bg-black/[0.045] dark:bg-white/[0.07]'
            }`}
          >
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
              日
            </button>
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
              周
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('month')}
              title="月视图 (M)"
              className={`px-2.5 py-1 text-xs rounded-md transition-all whitespace-nowrap cursor-pointer ${
                viewMode === 'month'
                  ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              月
            </button>
          </div>

          {/* Date Navigation */}
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors cursor-pointer"
              aria-label={viewMode === 'day' ? '前一天' : viewMode === 'week' ? '上一周' : '上一月'}
              title={viewMode === 'day' ? '前一天 ([)' : viewMode === 'week' ? '上一周 ([)' : '上一月 ([)'}
            >
              <ChevronLeft strokeWidth={1.7} className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onJumpToday}
              title="回到今天并定位当前时间 (T)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                selectedDate === todayIso
                  ? isModern
                    ? 'bg-[#C44536]/[0.09] dark:bg-[#DC685A]/[0.15] text-[#C44536] dark:text-[#DC685A] font-medium'
                    : 'bg-[#D93829]/[0.09] dark:bg-[#EB5446]/[0.16] text-[#D93829] dark:text-[#EB5446] font-medium'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
              }`}
            >
              {selectedDate === todayIso && (
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full ${
                    isModern
                      ? 'bg-[#C44536] dark:bg-[#DC685A]'
                      : 'bg-[#D93829] dark:bg-[#EB5446]'
                  }`}
                />
              )}
              今天
            </button>
            <button
              type="button"
              onClick={() => handleStep(1)}
              className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors cursor-pointer"
              aria-label={viewMode === 'day' ? '后一天' : viewMode === 'week' ? '下一周' : '下一月'}
              title={viewMode === 'day' ? '后一天 (])' : viewMode === 'week' ? '下一周 (])' : '下一月 (])'}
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
                viewMode === 'day'
                  ? formatChineseDateFull(selectedDate)
                  : viewMode === 'week'
                  ? weekRangeLabel
                  : monthLabel
              }
              onChange={onChangeDate}
              ariaLabel="打开月历快速跳转日期"
            />
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {isCompactLayout && <PWAInstallControl uiStyle={uiStyle} variant="compact" />}
          <button
            type="button"
            onClick={() => onQuickCreateScheduleTask(selectedDate)}
            title="安排新事项 (N)"
            className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isModern
                ? 'bg-[#F2F2F4] dark:bg-white/[0.07] hover:bg-[#E7E7EB] dark:hover:bg-white/[0.12] text-neutral-800 dark:text-[#E8E8EC]'
                : 'bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-neutral-800 dark:text-neutral-100'
            }`}
          >
            <Plus strokeWidth={1.8} className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">安排事项</span>
          </button>
        </div>
      </header>

      {/* Independent Scope Filter Bar */}
      <div
        className={`h-8 px-3 sm:px-5 border-b flex items-center justify-between gap-2 shrink-0 ${
          isInstrument
            ? 'border-black/[0.055] dark:border-white/[0.06] bg-white/65 dark:bg-[#161618]/72 backdrop-blur-md'
            : isMac
            ? 'border-neutral-200/70 dark:border-white/[0.06] bg-[#FFFFFF] dark:bg-[#161617]'
            : 'border-black/[0.05] dark:border-white/[0.06] bg-[#FAFAFB] dark:bg-[#141416]'
        }`}
      >
        <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar">
          {filterButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => onChangeFilter(btn.key)}
              className={`px-2 py-0.5 text-[11px] rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                scopeFilter === btn.key
                  ? isModern
                    ? 'bg-neutral-200/75 dark:bg-white/[0.12] text-neutral-900 dark:text-[#F2F2F4] font-medium'
                    : 'bg-black/[0.065] dark:bg-white/[0.11] text-neutral-950 dark:text-white font-medium'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.03] dark:hover:bg-white/[0.05]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="hidden sm:flex text-[11px] text-neutral-400 dark:text-neutral-500 items-center gap-2 min-w-0 max-w-[340px]">
          {emphasizedProjectsList.length === 1 ? (
            <>
              <span className="inline-flex items-center gap-1.5 truncate">
                {isModern && (
                  <span className="w-1.5 h-1.5 rounded-full bg-neutral-800 dark:bg-neutral-200 shrink-0" />
                )}
                <span className="truncate">
                  {scopeFilter === 'all' ? '全部排期 · 高亮 ' : '仅看 '}
                  <span className="font-mono text-neutral-700 dark:text-neutral-200 font-medium">
                    {emphasizedProjectsList[0].code}
                  </span>{' '}
                  <span className="text-neutral-600 dark:text-neutral-300">
                    {emphasizedProjectsList[0].name}
                  </span>
                </span>
              </span>
              {scopeFilter === 'all' && hasExpandedProjects && (
                <button
                  type="button"
                  onClick={() => onChangeFilter('active_project')}
                  className={`shrink-0 text-[10.5px] px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                    isModern
                      ? 'text-neutral-700 dark:text-neutral-300 bg-neutral-200/60 dark:bg-white/[0.08] hover:bg-neutral-200 dark:hover:bg-white/[0.14]'
                      : 'text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  只看已展开
                </button>
              )}
            </>
          ) : emphasizedProjectsList.length > 1 ? (
            <span className="truncate">
              {scopeFilter === 'all' ? '全部排期 · 高亮 ' : '联合排期 '}
              <span className="font-mono text-neutral-800 dark:text-neutral-200 font-medium">
                {emphasizedProjectsList.map((p) => p.code).join(' / ')}
              </span>
            </span>
          ) : (
            <span className="truncate">单击选中 · 双击或点编辑图标修改</span>
          )}
        </div>
      </div>

      {/* Empty prompt if user selected "已展开档案" while all left projects are folded */}
      {scopeFilter === 'active_project' && !hasExpandedProjects ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
            尚未展开左侧项目档案
          </p>
          <p className="mt-1.5 text-xs text-neutral-400 dark:text-neutral-500 max-w-xs leading-relaxed">
            当前筛选为「已展开档案」。可在左侧点开 1 个或多个项目用于联合排期，或切换回「全部项目」。
          </p>
          <button
            type="button"
            onClick={() => onChangeFilter('all')}
            className={`mt-4 px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer ${getPrimaryBtnClass(
              uiStyle
            )}`}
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
                if (!canAcceptCalendarDrop(e)) return;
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
                setIsDraggingScheduled(false);
                const msPayload = parseDraggedMilestone(e);
                if (msPayload) {
                  onRescheduleMilestone(msPayload.projectId, msPayload.milestoneId, selectedDate);
                  return;
                }
                const payload = parseDraggedTask(e);
                if (payload) {
                  onScheduleTaskDrop(payload.projectId, payload.taskId, selectedDate, undefined, true);
                }
              }}
              className={`px-5 py-2.5 border-b border-black/[0.05] dark:border-white/[0.06] space-y-1.5 shrink-0 transition-colors ${
                dragTarget?.type === 'day_allday'
                  ? 'bg-black/[0.04] dark:bg-white/[0.06]'
                  : isInstrument
                  ? 'bg-[#FAFAFB]/80 dark:bg-[#18181A]/80 backdrop-blur-sm'
                  : isMac
                  ? 'bg-[#FAFAFB] dark:bg-[#19191B]'
                  : 'bg-[#FAFAFB] dark:bg-[#141416]'
              }`}
            >
              {dragTarget?.type === 'day_allday' ? (
                <div className="py-1.5 text-center font-mono text-[11px] text-neutral-900 dark:text-neutral-100 border border-dashed border-neutral-400 dark:border-neutral-500 rounded-lg">
                  松手移至 {formatShortDate(selectedDate)}（全天 / 里程碑）
                </div>
              ) : (
                isDraggingAny &&
                dayMilestones.length === 0 &&
                allDayItems.length === 0 && (
                  <div className="py-1.5 text-center font-mono text-[10px] text-neutral-400 dark:text-neutral-500 border border-dashed border-black/[0.12] dark:border-white/[0.12] rounded-lg">
                    拖放至此处设为全天事项或改期里程碑
                  </div>
                )
              )}

              {dayMilestones.map(({ project: proj, milestone }) => {
                const isEmphasized = emphasizedSet.has(proj.id);
                return (
                  <button
                    key={`ms-${proj.id}-${milestone.id}`}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/helix-milestone',
                        JSON.stringify({ projectId: proj.id, milestoneId: milestone.id })
                      );
                      e.dataTransfer.effectAllowed = 'move';
                      setIsDraggingAny(true);
                    }}
                    onClick={() => onSelectProjectFromSchedule(proj.id)}
                    title={`项目里程碑：${proj.code} ${proj.name} — ${milestone.title}（可拖拽改期 · 点击在左侧定位）`}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs border rounded-lg text-left cursor-pointer active:cursor-grabbing transition-all ${
                      milestone.done ? 'opacity-55' : ''
                    } ${
                      isInstrument
                        ? isEmphasized
                          ? 'instrument-milestone-hatch bg-white/92 dark:bg-[#27272B]/92 border-black/[0.18] dark:border-white/[0.22] text-neutral-950 dark:text-[#F4F4F6] shadow-[0_1px_4px_rgba(0,0,0,0.05)]'
                          : 'instrument-milestone-hatch bg-white/45 dark:bg-white/[0.025] border-black/[0.085] dark:border-white/[0.1] text-neutral-800 dark:text-[#E4E4E7] hover:bg-white/85 dark:hover:bg-white/[0.06]'
                        : isMac
                        ? isEmphasized
                          ? 'bg-[#EBEBEE] dark:bg-[#2B2B2F] border-neutral-300/90 dark:border-white/[0.16] text-neutral-950 dark:text-[#F4F4F6] shadow-[0_1px_3px_rgba(0,0,0,0.04)]'
                          : 'bg-[#F3F3F5] dark:bg-[#232326] border-black/[0.06] dark:border-white/[0.08] text-neutral-800 dark:text-[#E4E4E7] hover:bg-[#ECECEF] dark:hover:bg-[#28282C]'
                        : isEmphasized
                        ? 'bg-[#E6E6EC] dark:bg-[#27272D] border-neutral-900/25 dark:border-white/25 text-neutral-950 dark:text-white shadow-[0_1px_4px_rgba(0,0,0,0.05)]'
                        : 'bg-[#ECECF0] dark:bg-[#212126] border-black/[0.09] dark:border-white/[0.11] text-neutral-800 dark:text-neutral-100 hover:bg-[#E6E6EC] dark:hover:bg-[#27272D]'
                    }`}
                  >
                    <span className="truncate font-medium">
                      <span
                        className={`font-mono text-[11px] mr-1.5 ${
                          isModern
                            ? 'text-[#C44536] dark:text-[#DC685A]'
                            : 'text-[#D93829] dark:text-[#EB5446]'
                        }`}
                      >
                        ◆
                      </span>
                      <span className="font-mono text-[10px] text-neutral-500 dark:text-neutral-400 mr-1.5">
                        节点 · {proj.code}
                      </span>
                      <span className={milestone.done ? 'line-through' : ''}>
                        {proj.name} — {milestone.title}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 shrink-0">
                      {formatShortDate(milestone.date)}
                    </span>
                  </button>
                );
              })}

              {allDayItems.map(({ project, task }) => {
                const isSelectedTask = task.id === selectedTaskId;
                const isEmphasized = emphasizedSet.has(project.id);
                const isBlocked = task.status === 'blocked';
                return (
                  <div
                    key={task.id}
                    draggable
                    onClick={() => onSelectTask(project.id, task.id)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      onSelectTask(project.id, task.id);
                      onFocusProjectAndEditTask(project.id, task);
                    }}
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
                      e.dataTransfer.setData('application/helix-scheduled', '1');
                      e.dataTransfer.effectAllowed = 'move';
                      setIsDraggingAny(true);
                      setIsDraggingScheduled(true);
                    }}
                    title={`${project.code} ${project.name} · ${task.title}（单击选中，双击编辑）`}
                    className={`group/card flex items-center justify-between gap-2 px-3 py-1.5 text-xs border rounded-lg cursor-pointer active:cursor-grabbing transition-all ${
                      isInstrument
                        ? isSelectedTask
                          ? 'bg-white dark:bg-[#2E2E33] border-neutral-900/50 dark:border-white/40 ring-1 ring-neutral-900/10 dark:ring-white/12 text-neutral-950 dark:text-white shadow-[0_3px_12px_-3px_rgba(0,0,0,0.1)]'
                          : isEmphasized
                          ? 'bg-white/95 dark:bg-[#27272B]/95 backdrop-blur-sm border-black/[0.14] dark:border-white/[0.18] text-neutral-950 dark:text-[#F5F5F7] shadow-[0_2px_8px_-2px_rgba(0,0,0,0.06),inset_0_1px_0_rgba(255,255,255,0.9)]'
                          : 'bg-transparent border-transparent hover:bg-black/[0.032] dark:hover:bg-white/[0.045] text-neutral-800 dark:text-[#E4E4E7]'
                        : isMac
                        ? isSelectedTask
                          ? 'bg-white dark:bg-[#2C2C30] border-neutral-900/45 dark:border-white/35 ring-1 ring-neutral-900/10 dark:ring-white/10 text-neutral-950 dark:text-white shadow-[0_2px_8px_-2px_rgba(0,0,0,0.08)]'
                          : isEmphasized
                          ? 'bg-white dark:bg-[#29292C] border-neutral-300/90 dark:border-white/[0.15] text-neutral-950 dark:text-[#F5F5F7] shadow-[0_1px_4px_rgba(0,0,0,0.04)]'
                          : 'bg-[#F4F4F5] dark:bg-[#212123] border-transparent hover:bg-[#ECECEF] dark:hover:bg-[#27272A] text-neutral-800 dark:text-[#E4E4E7]'
                        : isSelectedTask
                        ? 'bg-white dark:bg-[#232327] border-neutral-900/45 dark:border-neutral-200/45 shadow-[inset_3px_0_0_#18181A,0_2px_8px_rgba(0,0,0,0.06)] dark:shadow-[inset_3px_0_0_#F4F4F5,0_2px_8px_rgba(0,0,0,0.35)] text-neutral-950 dark:text-white'
                        : isBlocked
                        ? 'bg-[#FDF7F6] dark:bg-[#22191A] border-[#D93829]/25 dark:border-[#EB5446]/30 shadow-[inset_3px_0_0_#D93829,0_1px_2px_rgba(0,0,0,0.03)] dark:shadow-[inset_3px_0_0_#EB5446,0_1px_2px_rgba(0,0,0,0.2)] text-neutral-900 dark:text-neutral-100'
                        : isEmphasized
                        ? 'bg-white dark:bg-[#1F1F23] border-black/[0.12] dark:border-white/[0.14] shadow-[inset_3px_0_0_#18181A,0_1px_4px_rgba(0,0,0,0.04)] dark:shadow-[inset_3px_0_0_#F4F4F5,0_1px_4px_rgba(0,0,0,0.25)] text-neutral-900 dark:text-neutral-100'
                        : 'bg-white dark:bg-[#1E1E21] border-black/[0.09] dark:border-white/[0.1] text-neutral-800 dark:text-neutral-200 shadow-[0_1px_2px_rgba(0,0,0,0.025)] hover:border-black/[0.16] dark:hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTaskDone(project.id, task.id);
                        }}
                        className={`w-3.5 h-3.5 shrink-0 border flex items-center justify-center cursor-pointer ${
                          isModern ? 'rounded-full' : 'rounded-[4px]'
                        } ${
                          task.status === 'done'
                            ? isModern
                              ? 'bg-[#1C1C1E] border-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:border-[#F2F2F4] dark:text-[#161617]'
                              : 'bg-[#18181A] border-[#18181A] text-white dark:bg-[#F4F4F5] dark:border-[#F4F4F5] dark:text-[#111112]'
                            : 'border-neutral-300 dark:border-neutral-600'
                        }`}
                      >
                        {task.status === 'done' && <Check strokeWidth={2.2} className="w-2.5 h-2.5" />}
                      </button>
                      <span
                        className={`truncate text-left ${
                          task.status === 'done' ? 'line-through opacity-55' : 'font-medium'
                        }`}
                      >
                        {task.title}
                      </span>
                      <span className="text-[10.5px] shrink-0 truncate max-w-[110px] text-neutral-400 dark:text-neutral-500">
                        <span className="font-mono mr-0.5">{project.code}</span>
                        {project.name}
                      </span>
                      {isModern && isBlocked && (
                        <span
                          title="含卡点"
                          className="w-1.5 h-1.5 rounded-full bg-[#C44536] dark:bg-[#DC685A] shrink-0"
                        />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {task.priority === 'high' && (
                        <PriorityIcon priority="high" size="xs" uiStyle={uiStyle} />
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(project.id, task.id);
                          onFocusProjectAndEditTask(project.id, task);
                        }}
                        title="编辑任务"
                        aria-label="编辑任务"
                        className={`p-0.5 rounded text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-opacity cursor-pointer ${
                          isCompactLayout
                            ? 'opacity-70'
                            : 'opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100'
                        }`}
                      >
                        <Pencil strokeWidth={1.7} className="w-3 h-3" />
                      </button>
                      <span className="font-mono text-[11px] text-neutral-400 shrink-0">全天</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Day Timeline Grid (06:00 - 23:00) */}
          <div
            ref={dayTimelineScrollRef}
            className={`flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4 ${
              isInstrument
                ? 'bg-[#FFFFFF] dark:bg-[#151516] instrument-dot-grid'
                : isMac
                ? 'bg-[#FFFFFF] dark:bg-[#161617]'
                : 'bg-[#F7F7F9] dark:bg-[#131315]'
            }`}
          >
            {scopeFilter === 'milestones' && dayMilestones.length === 0 ? (
              <div className="py-16 text-center text-xs text-neutral-400">
                当日无项目节点里程碑
              </div>
            ) : (
              <div
                className="relative"
                style={{ height: `${TIMELINE_HOURS.length * HOUR_ROW_HEIGHT}px` }}
              >
                {/* Whisper-quiet Hourly Hairlines + Half-Hour Calibration Ticks */}
                {TIMELINE_HOURS.map((hour, idx) => {
                  const isSlotOver =
                    dragTarget?.type === 'day_slot' && dragTarget.hour === hour;
                  const isOffPeak = hour < 8 || hour >= 20;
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
                        setIsDraggingScheduled(false);
                        const payload = parseDraggedTask(e);
                        if (payload) {
                          onScheduleTaskDrop(payload.projectId, payload.taskId, selectedDate, hour);
                        }
                      }}
                      className="absolute left-0 right-0 flex items-start group/slot"
                      style={{ top: `${idx * HOUR_ROW_HEIGHT}px`, height: `${HOUR_ROW_HEIGHT}px` }}
                    >
                      <span
                        className={`relative w-14 shrink-0 font-mono text-[11px] -mt-1.5 pointer-events-none ${
                          isOffPeak
                            ? 'text-neutral-400/50 dark:text-neutral-600'
                            : 'text-neutral-400/85 dark:text-neutral-500'
                        }`}
                      >
                        {String(hour).padStart(2, '0')}:00
                        {isInstrument && (
                          <span
                            aria-hidden="true"
                            className="absolute right-2.5 top-[34px] w-1.5 h-px bg-black/[0.11] dark:bg-white/[0.11]"
                          />
                        )}
                      </span>
                      <div
                        className={`flex-1 border-t h-full transition-colors rounded-r-md ${
                          isSlotOver
                            ? 'border-neutral-900/40 dark:border-neutral-200/40 bg-black/[0.04] dark:bg-white/[0.06]'
                            : isOffPeak
                            ? 'border-black/[0.04] dark:border-white/[0.04] bg-black/[0.012] dark:bg-white/[0.01] group-hover/slot:bg-black/[0.025] dark:group-hover/slot:bg-white/[0.022]'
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
                    style={{ top: `${(currentHour - TIMELINE_START_HOUR) * HOUR_ROW_HEIGHT}px` }}
                  >
                    <span
                      className={`w-14 pr-2 text-right font-mono text-[10px] font-semibold -mt-0.5 ${
                        isModern
                          ? 'text-[#C44536] dark:text-[#DC685A]'
                          : 'text-[#D93829] dark:text-[#EB5446]'
                      }`}
                    >
                      {formatHourSlot(currentHour)}
                    </span>
                    <div
                      className={`flex-1 border-t-[1.5px] flex items-center ${
                        isModern
                          ? 'border-[#C44536] dark:border-[#DC685A]'
                          : 'border-[#D93829] dark:border-[#EB5446]'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full -ml-1 -mt-px ${
                          isModern
                            ? 'bg-[#C44536] dark:bg-[#DC685A] shadow-[0_0_0_2px_rgba(196,69,54,0.18)]'
                            : 'bg-[#D93829] dark:bg-[#EB5446] shadow-[0_0_0_2px_rgba(217,56,41,0.18)]'
                        }`}
                      />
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
                    const topPx = (start - TIMELINE_START_HOUR) * HOUR_ROW_HEIGHT + 2;
                    const heightPx = Math.max(38, activeDur * HOUR_ROW_HEIGHT - 4);
                    const isSelectedTask = task.id === selectedTaskId;
                    const isFromEmphasized = emphasizedSet.has(project.id);
                    const isBlocked = task.status === 'blocked';

                    const colWidthPct = 100 / totalCols;
                    const leftPct = colIndex * colWidthPct;

                    return (
                      <div
                        key={task.id}
                        draggable={!isResizingThis}
                        onClick={() => onSelectTask(project.id, task.id)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onSelectTask(project.id, task.id);
                          onFocusProjectAndEditTask(project.id, task);
                        }}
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
                          e.dataTransfer.setData('application/helix-scheduled', '1');
                          e.dataTransfer.effectAllowed = 'move';
                          setIsDraggingAny(true);
                          setIsDraggingScheduled(true);
                        }}
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 3px)`,
                          width: `calc(${colWidthPct}% - 6px)`,
                        }}
                        title={`${project.code} ${project.name} · ${task.title}（单击选中，双击编辑）`}
                        className={`pointer-events-auto absolute px-3 py-2 rounded-[10px] border flex flex-col justify-between transition-[background-color,border-color,opacity,box-shadow] duration-150 cursor-pointer active:cursor-grabbing group/block ${
                          isInstrument
                            ? isResizingThis || isSelectedTask
                              ? 'bg-white/98 dark:bg-[#2E2E33]/98 backdrop-blur-md border-neutral-900/55 dark:border-white/40 ring-1 ring-neutral-900/10 dark:ring-white/12 text-neutral-950 dark:text-white shadow-[0_6px_22px_-6px_rgba(0,0,0,0.14)] z-20'
                              : isFromEmphasized
                              ? 'bg-white/95 dark:bg-[#27272B]/95 backdrop-blur-md border-black/[0.16] dark:border-white/[0.2] text-neutral-950 dark:text-[#F5F5F7] shadow-[0_4px_16px_-4px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[0_6px_18px_-6px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.08)] z-10'
                              : 'bg-white/75 dark:bg-[#212124]/78 backdrop-blur-md border-black/[0.08] dark:border-white/[0.09] text-neutral-800 dark:text-[#E4E4E7] shadow-[inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] hover:bg-white/92 dark:hover:bg-[#26262A]/90 hover:border-black/[0.13] dark:hover:border-white/[0.14]'
                            : isMac
                            ? isResizingThis || isSelectedTask
                              ? 'bg-white dark:bg-[#2C2C30] border-neutral-900/50 dark:border-white/35 ring-1 ring-neutral-900/10 dark:ring-white/10 text-neutral-950 dark:text-white shadow-[0_6px_18px_-4px_rgba(0,0,0,0.12)] z-20'
                              : isFromEmphasized
                              ? 'bg-white dark:bg-[#29292C] border-neutral-300/90 dark:border-white/[0.16] text-neutral-950 dark:text-[#F5F5F7] shadow-[0_3px_12px_-3px_rgba(0,0,0,0.07)] z-10'
                              : 'bg-[#F4F4F5] dark:bg-[#212123] border-black/[0.05] dark:border-white/[0.07] text-neutral-800 dark:text-[#E4E4E7] hover:bg-[#ECECEF] dark:hover:bg-[#262629] hover:border-black/[0.1] dark:hover:border-white/[0.12]'
                            : isResizingThis || isSelectedTask
                            ? 'bg-white dark:bg-[#242428] border-neutral-900/45 dark:border-neutral-200/45 shadow-[inset_3px_0_0_#18181A,0_6px_18px_-4px_rgba(0,0,0,0.14)] dark:shadow-[inset_3px_0_0_#F4F4F5,0_6px_18px_-4px_rgba(0,0,0,0.45)] text-neutral-950 dark:text-white z-20'
                            : isBlocked
                            ? 'bg-[#FDF7F6] dark:bg-[#22191A] border-[#D93829]/28 dark:border-[#EB5446]/32 shadow-[inset_3px_0_0_#D93829,0_2px_8px_-2px_rgba(217,56,41,0.08)] dark:shadow-[inset_3px_0_0_#EB5446,0_2px_8px_-2px_rgba(235,84,70,0.16)] text-neutral-900 dark:text-neutral-100 z-10'
                            : isFromEmphasized
                            ? 'bg-white dark:bg-[#1F1F23] border-black/[0.15] dark:border-white/[0.16] shadow-[inset_3px_0_0_#18181A,0_3px_12px_-3px_rgba(0,0,0,0.09)] dark:shadow-[inset_3px_0_0_#F4F4F5,0_3px_12px_-3px_rgba(0,0,0,0.35)] text-neutral-900 dark:text-neutral-100 z-10'
                            : 'bg-white dark:bg-[#1C1C1F] border-black/[0.09] dark:border-white/[0.1] text-neutral-900 dark:text-neutral-100 shadow-[0_1px_3px_rgba(0,0,0,0.04)] hover:border-black/[0.18] dark:hover:border-white/[0.2]'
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
                              className={`mt-0.5 w-3.5 h-3.5 shrink-0 border flex items-center justify-center cursor-pointer ${
                                isModern ? 'rounded-full' : 'rounded-[4px]'
                              } ${
                                task.status === 'done'
                                  ? isModern
                                    ? 'bg-[#1C1C1E] text-white border-[#1C1C1E] dark:bg-[#F2F2F4] dark:text-[#161617] dark:border-[#F2F2F4]'
                                    : 'bg-[#18181A] text-white border-[#18181A] dark:bg-[#F4F4F5] dark:text-[#111112] dark:border-[#F4F4F5]'
                                  : 'border-neutral-300 dark:border-neutral-600'
                              }`}
                              aria-label="切换任务完成状态"
                            >
                              {task.status === 'done' && (
                                <Check strokeWidth={2.2} className="w-2.5 h-2.5" />
                              )}
                            </button>

                            <span
                              className={`text-left text-xs font-medium truncate ${
                                task.status === 'done' ? 'line-through opacity-55' : ''
                              }`}
                            >
                              {isModern ? (
                                <span className="font-mono text-[10.5px] text-neutral-400 dark:text-neutral-500 mr-1.5">
                                  {project.code}
                                </span>
                              ) : (
                                <span className="font-mono text-[10px] px-1 py-[1px] rounded bg-black/[0.05] dark:bg-white/[0.08] text-neutral-600 dark:text-neutral-300 mr-1.5">
                                  {project.code}
                                </span>
                              )}
                              {task.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {task.priority === 'high' && (
                              <PriorityIcon priority="high" size="xs" uiStyle={uiStyle} />
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectTask(project.id, task.id);
                                onFocusProjectAndEditTask(project.id, task);
                              }}
                              title="编辑任务"
                              aria-label="编辑任务"
                              className={`p-0.5 rounded text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-opacity cursor-pointer ${
                                isCompactLayout
                                  ? 'opacity-70'
                                  : 'opacity-0 group-hover/block:opacity-100 focus-visible:opacity-100'
                              }`}
                            >
                              <Pencil strokeWidth={1.7} className="w-3 h-3" />
                            </button>
                            <span className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500">
                              {formatHourSlot(start)}–{formatHourSlot(start + activeDur)}
                            </span>
                          </div>
                        </div>

                        {heightPx >= 58 && (
                          <div className="flex items-center justify-between text-[11px] text-neutral-400 dark:text-neutral-500 pl-5 pb-0.5">
                            <span className="truncate">
                              {project.name} · {task.assignee}
                            </span>
                            {isBlocked &&
                              (isModern ? (
                                <span className="inline-flex items-center gap-1 text-[10px] text-neutral-500 dark:text-neutral-400 shrink-0">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#C44536] dark:bg-[#DC685A]" />
                                  卡点
                                </span>
                              ) : (
                                <span className="font-mono text-[10px] font-medium text-[#D93829] dark:text-[#EB5446] shrink-0">
                                  ◆ 卡点
                                </span>
                              ))}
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
      ) : viewMode === 'week' ? (
        /* WEEK VIEW — Adaptive Helix Paper Canvas OR Serene Pure-White macOS Calendar */
        <div className="flex-1 min-h-0 flex flex-col overflow-x-auto overflow-y-hidden">
          <div className="flex-1 min-h-0 min-w-[620px] flex flex-col">
            <div
              className={`grid grid-cols-7 border-b shrink-0 ${
                isInstrument
                  ? 'border-black/[0.06] dark:border-white/[0.07] bg-white/85 dark:bg-[#161618]/85 backdrop-blur-md'
                  : isMac
                  ? 'border-neutral-200/80 dark:border-white/[0.07] bg-[#FFFFFF] dark:bg-[#161617]'
                  : 'border-black/[0.08] dark:border-white/[0.09] bg-white dark:bg-[#17171A]'
              }`}
            >
              {weekDays.map((dayIso, dayIdx) => {
                const isToday = dayIso === todayIso;
                const isPast = dayIso < todayIso;
                const isWeekend = dayIdx >= 5;
                const isSelected = dayIso === selectedDate;
                const dayItems = getItemsForDate(dayIso);
                const dayActiveCount = dayItems.filter((i) => i.task.status !== 'done').length;
                const dayBlockedCount = dayItems.filter((i) => i.task.status === 'blocked').length;

                return (
                  <button
                    key={dayIso}
                    type="button"
                    onClick={() => {
                      onChangeDate(dayIso);
                      onChangeViewMode('day');
                    }}
                    className={`relative px-2.5 py-2 text-left border-r last:border-r-0 transition-colors cursor-pointer ${
                      isModern
                        ? 'border-neutral-200/65 dark:border-white/[0.05]'
                        : 'border-black/[0.07] dark:border-white/[0.08]'
                    } ${
                      isModern
                        ? isToday
                          ? 'bg-[#FAFAFB] dark:bg-[#1B1B1D]'
                          : isSelected
                          ? 'bg-neutral-100/75 dark:bg-white/[0.045]'
                          : isPast || isWeekend
                          ? 'bg-[#F9F9FA] dark:bg-[#131314] hover:bg-neutral-100/70 dark:hover:bg-white/[0.03]'
                          : 'bg-[#FFFFFF] dark:bg-[#161617] hover:bg-neutral-100/55 dark:hover:bg-white/[0.03]'
                        : isToday
                        ? 'bg-[#D93829]/[0.045] dark:bg-[#EB5446]/[0.09]'
                        : isSelected
                        ? 'bg-black/[0.035] dark:bg-white/[0.06]'
                        : isPast
                        ? 'bg-[#F2F2F5]/75 dark:bg-[#131315] hover:bg-black/[0.04] dark:hover:bg-white/[0.04]'
                        : isWeekend
                        ? 'bg-[#F5F5F7]/70 dark:bg-[#151518] hover:bg-black/[0.035] dark:hover:bg-white/[0.04]'
                        : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.035]'
                    }`}
                  >
                    {isToday && (
                      <span
                        aria-hidden="true"
                        className={`absolute top-0 left-0 right-0 h-[2px] ${
                          isModern
                            ? 'bg-[#C44536] dark:bg-[#DC685A]'
                            : 'bg-[#D93829] dark:bg-[#EB5446]'
                        }`}
                      />
                    )}
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[11px] ${
                          isToday
                            ? isModern
                              ? 'text-[#C44536] dark:text-[#DC685A] font-semibold'
                              : 'text-[#D93829] dark:text-[#EB5446] font-semibold'
                            : isPast
                            ? 'text-neutral-400 dark:text-neutral-500'
                            : 'text-neutral-500 dark:text-neutral-400 font-medium'
                        }`}
                      >
                        {getWeekdayLabel(dayIso)}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {isToday && (
                          <span
                            className={`font-mono text-[10px] px-1.5 py-0.5 leading-none font-medium ${
                              isModern
                                ? 'rounded-full bg-[#C44536] text-white dark:bg-[#DC685A] dark:text-[#161617]'
                                : 'rounded-md bg-[#D93829] text-white dark:bg-[#EB5446]'
                            }`}
                          >
                            今
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-1">
                      <span
                        className={`font-mono text-xs ${
                          isToday
                            ? isModern
                              ? 'font-semibold text-[#C44536] dark:text-[#DC685A]'
                              : 'font-bold text-[#D93829] dark:text-[#EB5446]'
                            : isSelected
                            ? 'font-semibold text-neutral-950 dark:text-white'
                            : isPast
                            ? 'font-medium text-neutral-400 dark:text-neutral-500'
                            : 'font-semibold text-neutral-800 dark:text-neutral-200'
                        }`}
                      >
                        {formatShortDate(dayIso)}
                      </span>
                      {dayActiveCount > 0 && (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-neutral-400 dark:text-neutral-500">
                          {dayBlockedCount > 0 && (
                            <span
                              aria-label={`${dayBlockedCount} 项卡点`}
                              title={`${dayBlockedCount} 项卡点`}
                              className={`w-1.5 h-1.5 rounded-full ${
                                isModern
                                  ? 'bg-[#C44536] dark:bg-[#DC685A]'
                                  : 'bg-[#D93829] dark:bg-[#EB5446]'
                              }`}
                            />
                          )}
                          <span>{dayActiveCount}</span>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div
              className={`flex-1 min-h-0 grid grid-cols-7 divide-x overflow-y-auto ${
                isModern
                  ? 'divide-neutral-200/65 dark:divide-white/[0.05]'
                  : 'divide-black/[0.08] dark:divide-white/[0.08]'
              }`}
            >
              {weekDays.map((dayIso, dayIdx) => {
                const items = getItemsForDate(dayIso);
                const activeItems = items.filter((i) => i.task.status !== 'done');
                const doneItems = items.filter((i) => i.task.status === 'done');
                const amItems = activeItems.filter(
                  (i) => i.task.startHour === undefined || i.task.startHour < 12
                );
                const pmItems = activeItems.filter(
                  (i) => i.task.startHour !== undefined && i.task.startHour >= 12
                );
                const showMiddaySplit = amItems.length > 0 && pmItems.length > 0;

                const milestones = getMilestonesForDate(dayIso);
                const isToday = dayIso === todayIso;
                const isPast = dayIso < todayIso;
                const isWeekend = dayIdx >= 5;
                const isDropOver =
                  dragTarget?.type === 'week_day' && dragTarget.dateIso === dayIso;

                const renderWeekActiveCard = ({
                  project,
                  task,
                }: {
                  project: Project;
                  task: Task;
                }) => {
                  const isSelectedTask = task.id === selectedTaskId;
                  const isFromEmphasized = emphasizedSet.has(project.id);
                  const isBlocked = task.status === 'blocked';
                  const subTotal = task.subtasks?.length ?? 0;
                  const subDone = task.subtasks?.filter((s) => s.done).length ?? 0;

                  return (
                    <div
                      key={task.id}
                      draggable
                      onClick={() => onSelectTask(project.id, task.id)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onSelectTask(project.id, task.id);
                        onFocusProjectAndEditTask(project.id, task);
                      }}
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
                        e.dataTransfer.setData('application/helix-scheduled', '1');
                        e.dataTransfer.effectAllowed = 'move';
                        setIsDraggingAny(true);
                        setIsDraggingScheduled(true);
                      }}
                      title={`${project.code} ${project.name} · ${task.title}（单击选中，双击编辑）`}
                      className={`group/card text-[11px] leading-snug transition-[background-color,border-color,box-shadow] duration-150 cursor-pointer active:cursor-grabbing select-none ${
                        isInstrument
                          ? `px-2.5 py-2 rounded-[10px] border ${
                              isSelectedTask
                                ? 'bg-white dark:bg-[#2E2E33] border-neutral-900/55 dark:border-white/40 ring-1 ring-neutral-900/10 dark:ring-white/12 shadow-[0_6px_20px_-6px_rgba(0,0,0,0.12)] text-neutral-950 dark:text-white'
                                : isFromEmphasized
                                ? 'bg-white/95 dark:bg-[#27272B]/95 backdrop-blur-md border-black/[0.14] dark:border-white/[0.18] shadow-[0_3px_12px_-3px_rgba(0,0,0,0.075),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[0_6px_18px_-6px_rgba(0,0,0,0.48),inset_0_1px_0_rgba(255,255,255,0.08)] text-neutral-950 dark:text-[#F5F5F7]'
                                : 'bg-transparent border-transparent shadow-[inset_0_-1px_0_rgba(0,0,0,0.06)] dark:shadow-[inset_0_-1px_0_rgba(255,255,255,0.06)] hover:bg-black/[0.032] dark:hover:bg-white/[0.045] hover:shadow-none text-neutral-800 dark:text-[#E4E4E7]'
                            }`
                          : isMac
                          ? `px-2.5 py-2 rounded-[10px] border ${
                              isSelectedTask
                                ? 'bg-white dark:bg-[#2C2C30] border-neutral-900/45 dark:border-white/35 ring-1 ring-neutral-900/10 dark:ring-white/10 shadow-[0_4px_14px_-4px_rgba(0,0,0,0.1)] text-neutral-950 dark:text-white'
                                : isFromEmphasized
                                ? 'bg-white dark:bg-[#29292C] border-neutral-300/90 dark:border-white/[0.15] shadow-[0_2px_8px_-3px_rgba(0,0,0,0.06)] text-neutral-950 dark:text-[#F5F5F7]'
                                : 'bg-[#F4F4F5] dark:bg-[#212123] border-transparent hover:bg-[#ECECEF] dark:hover:bg-[#262629] text-neutral-800 dark:text-[#E4E4E7]'
                            }`
                          : `p-2 border rounded-[9px] ${
                              isSelectedTask
                                ? 'bg-white dark:bg-[#25252A] border-neutral-900/45 dark:border-neutral-200/45 shadow-[inset_3px_0_0_#18181A,0_4px_12px_-2px_rgba(0,0,0,0.12)] dark:shadow-[inset_3px_0_0_#F4F4F5,0_4px_12px_-2px_rgba(0,0,0,0.45)] text-neutral-950 dark:text-white'
                                : isBlocked
                                ? 'bg-[#FDF7F6] dark:bg-[#23191A] border-[#D93829]/28 dark:border-[#EB5446]/32 shadow-[inset_3px_0_0_#D93829,0_1px_4px_rgba(217,56,41,0.06)] dark:shadow-[inset_3px_0_0_#EB5446,0_1px_4px_rgba(235,84,70,0.14)] text-neutral-900 dark:text-neutral-100 hover:border-[#D93829]/45'
                                : isFromEmphasized
                                ? 'bg-white dark:bg-[#212126] border-black/[0.15] dark:border-white/[0.16] shadow-[inset_3px_0_0_#18181A,0_2px_8px_-2px_rgba(0,0,0,0.09)] dark:shadow-[inset_3px_0_0_#F4F4F5,0_2px_8px_-2px_rgba(0,0,0,0.35)] text-neutral-950 dark:text-white'
                                : 'bg-white dark:bg-[#1D1D21] border-black/[0.1] dark:border-white/[0.11] text-neutral-900 dark:text-neutral-100 shadow-[0_1px_2.5px_rgba(0,0,0,0.04)] hover:border-black/[0.2] dark:hover:border-white/[0.22]'
                            }`
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                        <span className="inline-flex items-center gap-1.5 min-w-0">
                          <span
                            className={`truncate ${
                              isModern
                                ? 'text-neutral-400 dark:text-neutral-500'
                                : 'text-neutral-500 dark:text-neutral-400'
                            }`}
                          >
                            {formatHourSlot(task.startHour)}
                          </span>
                          {task.priority === 'high' && (
                            <PriorityIcon priority="high" size="xs" uiStyle={uiStyle} />
                          )}
                        </span>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTask(project.id, task.id);
                              onFocusProjectAndEditTask(project.id, task);
                            }}
                            title="编辑任务"
                            aria-label="编辑任务"
                            className={`p-0.5 rounded text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-opacity cursor-pointer ${
                              isCompactLayout
                                ? 'opacity-70'
                                : 'opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100'
                            }`}
                          >
                            <Pencil strokeWidth={1.7} className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleTaskDone(project.id, task.id);
                            }}
                            className={`w-3.5 h-3.5 shrink-0 border flex items-center justify-center cursor-pointer transition-colors ${
                              isModern
                                ? 'rounded-full border-neutral-300 dark:border-neutral-600 hover:border-neutral-800 dark:hover:border-neutral-300'
                                : 'rounded-[4px] border-neutral-300 dark:border-neutral-600 hover:border-neutral-800 dark:hover:border-neutral-200'
                            }`}
                            aria-label="标记完成"
                          />
                        </div>
                      </div>

                      <div
                        className={`mt-1 text-left w-full line-clamp-2 font-medium ${
                          isModern
                            ? 'text-neutral-800 dark:text-[#ECECEF]'
                            : 'text-neutral-900 dark:text-neutral-100'
                        }`}
                      >
                        {task.title}
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-1.5 text-[10px]">
                        <span
                          className={`inline-flex items-center gap-1 min-w-0 truncate transition-colors ${
                            isFromEmphasized
                              ? 'text-neutral-700 dark:text-neutral-200'
                              : 'text-neutral-400 dark:text-neutral-500'
                          }`}
                        >
                          <span className="font-mono shrink-0">{project.code}</span>
                          <span className="truncate">{project.name}</span>
                        </span>

                        {(isBlocked || subTotal > 0) && (
                          <span className="inline-flex items-center gap-1.5 font-mono shrink-0">
                            {isBlocked &&
                              (isModern ? (
                                <span
                                  title="含卡点"
                                  className="inline-flex items-center gap-0.5 text-neutral-500 dark:text-neutral-400"
                                >
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#C44536] dark:bg-[#DC685A]" />
                                  卡点
                                </span>
                              ) : (
                                <span className="text-[#D93829] dark:text-[#EB5446] font-medium">
                                  ◆ 卡点
                                </span>
                              ))}
                            {subTotal > 0 && (
                              <span className="text-neutral-400 dark:text-neutral-500">
                                ✓{subDone}/{subTotal}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                };

                return (
                  <div
                    key={dayIso}
                    onDoubleClick={(e) => {
                      if (e.target === e.currentTarget) {
                        onQuickCreateScheduleTask(dayIso);
                      }
                    }}
                    onDragOver={(e) => {
                      if (!canAcceptCalendarDrop(e)) return;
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
                      setIsDraggingScheduled(false);
                      const msPayload = parseDraggedMilestone(e);
                      if (msPayload) {
                        onRescheduleMilestone(msPayload.projectId, msPayload.milestoneId, dayIso);
                        return;
                      }
                      const payload = parseDraggedTask(e);
                      if (payload) {
                        onScheduleTaskDrop(payload.projectId, payload.taskId, dayIso);
                      }
                    }}
                    className={`p-2 space-y-2 min-h-[260px] transition-colors ${
                      isInstrument
                        ? isDropOver
                          ? 'bg-[#F2F2F5] dark:bg-[#222225]'
                          : isToday
                          ? 'bg-[#FCFCFD] dark:bg-[#18181A] instrument-dot-grid'
                          : isPast || isWeekend
                          ? 'bg-[#F8F8FA]/80 dark:bg-[#121213]'
                          : 'bg-[#FFFFFF] dark:bg-[#151516] instrument-dot-grid'
                        : isMac
                        ? isDropOver
                          ? 'bg-[#F2F2F5] dark:bg-[#222225]'
                          : isToday
                          ? 'bg-[#FAFAFB] dark:bg-[#19191B]'
                          : isPast || isWeekend
                          ? 'bg-[#F9F9FA] dark:bg-[#131314]'
                          : 'bg-[#FFFFFF] dark:bg-[#161617]'
                        : isDropOver
                        ? 'bg-[#D93829]/[0.06] dark:bg-[#EB5446]/[0.1]'
                        : isToday
                        ? 'bg-[#FFFDFD] dark:bg-[#191617]'
                        : isPast
                        ? 'bg-[#EEEEF2]/85 dark:bg-[#111113]'
                        : isWeekend
                        ? 'bg-[#F2F2F5]/90 dark:bg-[#131316]'
                        : 'bg-[#F6F6F8] dark:bg-[#151518]'
                    }`}
                  >
                    {isDropOver && (
                      <div
                        className={`p-1.5 border border-dashed text-[10px] font-mono text-center rounded-lg ${
                          isModern
                            ? 'border-[#C44536]/55 bg-white/90 dark:bg-black/30 text-[#C44536] dark:text-[#DC685A]'
                            : 'border-[#D93829]/60 dark:border-[#EB5446]/60 bg-white/80 dark:bg-black/30 text-[#D93829] dark:text-[#EB5446]'
                        }`}
                      >
                        松手排入 {formatShortDate(dayIso)}
                      </div>
                    )}

                    {/* Milestone Ribbons at Top of Day */}
                    {milestones.map(({ project: proj, milestone }) => {
                      const isEmphasized = emphasizedSet.has(proj.id);
                      return (
                        <button
                          key={`wk-ms-${proj.id}-${milestone.id}`}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData(
                              'application/helix-milestone',
                              JSON.stringify({ projectId: proj.id, milestoneId: milestone.id })
                            );
                            e.dataTransfer.effectAllowed = 'move';
                            setIsDraggingAny(true);
                          }}
                          onClick={() => onSelectProjectFromSchedule(proj.id)}
                          title={`项目里程碑：${proj.code} ${proj.name} — ${milestone.title}（可拖拽改期 · 点击在左侧定位）`}
                          className={`w-full px-2.5 py-1.5 text-left text-[11px] leading-snug border cursor-pointer active:cursor-grabbing transition-all ${
                            milestone.done ? 'opacity-55' : ''
                          } ${
                            isInstrument
                              ? `rounded-[8px] instrument-milestone-hatch ${
                                  isEmphasized
                                    ? 'bg-white/92 dark:bg-[#27272B]/92 backdrop-blur-sm border-black/[0.18] dark:border-white/[0.22] text-neutral-950 dark:text-[#F4F4F6] shadow-[0_2px_8px_-3px_rgba(0,0,0,0.06)]'
                                    : 'bg-white/45 dark:bg-white/[0.025] border-black/[0.085] dark:border-white/[0.1] text-neutral-800 dark:text-[#E4E4E7] hover:bg-white/85 dark:hover:bg-white/[0.06]'
                                }`
                              : isMac
                              ? `rounded-[8px] ${
                                  isEmphasized
                                    ? 'bg-[#EBEBEE] dark:bg-[#2B2B2F] border-neutral-300/90 dark:border-white/[0.16] text-neutral-950 dark:text-[#F4F4F6] shadow-[0_1px_3px_rgba(0,0,0,0.04)]'
                                    : 'bg-[#F3F3F5] dark:bg-[#232326] border-black/[0.06] dark:border-white/[0.08] text-neutral-800 dark:text-[#E4E4E7] hover:bg-[#ECECEF] dark:hover:bg-[#28282C]'
                                }`
                              : `rounded-[8px] ${
                                  isEmphasized
                                    ? 'bg-[#E5E5EB] dark:bg-[#28282F] border-neutral-900/25 dark:border-white/25 text-neutral-950 dark:text-white shadow-[0_1px_4px_rgba(0,0,0,0.06)]'
                                    : 'bg-[#EAEAEF] dark:bg-[#222227] border-black/[0.1] dark:border-white/[0.12] text-neutral-800 dark:text-neutral-100 hover:bg-[#E4E4EA] dark:hover:bg-[#27272E] hover:border-black/[0.16] dark:hover:border-white/[0.18]'
                                }`
                          }`}
                        >
                          <div className="text-[9.5px] text-neutral-500 dark:text-neutral-400 flex items-center gap-1 min-w-0">
                            <span
                              className={`shrink-0 ${
                                isModern
                                  ? 'text-[#C44536] dark:text-[#DC685A]'
                                  : 'text-[#D93829] dark:text-[#EB5446]'
                              }`}
                            >
                              ◆
                            </span>
                            <span className="font-mono shrink-0">里程碑 · {proj.code}</span>
                            <span className="truncate">{proj.name}</span>
                          </div>
                          <div
                            className={`font-medium line-clamp-2 mt-0.5 ${
                              milestone.done ? 'line-through ' : ''
                            }${
                              isModern
                                ? 'text-neutral-800 dark:text-[#EFEFF2]'
                                : 'font-semibold text-neutral-900 dark:text-neutral-100'
                            }`}
                          >
                            {milestone.title}
                          </div>
                        </button>
                      );
                    })}

                    {/* Morning / All-Day Active Tasks */}
                    {amItems.map(renderWeekActiveCard)}

                    {/* Subtle AM / PM Midday Separator when both exist */}
                    {showMiddaySplit && (
                      <div
                        className="flex items-center gap-1.5 py-0.5 select-none"
                        aria-hidden="true"
                      >
                        <span
                          className={`flex-1 h-px ${
                            isModern
                              ? 'bg-neutral-200/80 dark:bg-white/[0.06]'
                              : 'bg-black/[0.08] dark:bg-white/[0.08]'
                          }`}
                        />
                        <span className="font-mono text-[9px] text-neutral-400/80 dark:text-neutral-500">
                          午后
                        </span>
                        <span
                          className={`flex-1 h-px ${
                            isModern
                              ? 'bg-neutral-200/80 dark:bg-white/[0.06]'
                              : 'bg-black/[0.08] dark:bg-white/[0.08]'
                          }`}
                        />
                      </div>
                    )}

                    {/* Afternoon Active Tasks */}
                    {pmItems.map(renderWeekActiveCard)}

                    {/* Completed Tasks — Compressed Single-Line Quiet Rows at Bottom */}
                    {doneItems.length > 0 && (
                      <div
                        className={`pt-1.5 mt-1 border-t space-y-1 ${
                          isModern
                            ? 'border-neutral-200/65 dark:border-white/[0.05]'
                            : 'border-black/[0.07] dark:border-white/[0.07]'
                        }`}
                      >
                        {doneItems.map(({ project, task }) => {
                          const isSelectedTask = task.id === selectedTaskId;
                          return (
                            <div
                              key={task.id}
                              draggable
                              onClick={() => onSelectTask(project.id, task.id)}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                onSelectTask(project.id, task.id);
                                onFocusProjectAndEditTask(project.id, task);
                              }}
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
                                e.dataTransfer.setData('application/helix-scheduled', '1');
                                e.dataTransfer.effectAllowed = 'move';
                                setIsDraggingAny(true);
                                setIsDraggingScheduled(true);
                              }}
                              title={`${project.code} ${project.name} · ${task.title}（已完成，单击选中，双击编辑）`}
                              className={`group/done px-2 py-1 rounded-md flex items-center gap-1.5 text-[10.5px] text-neutral-400 dark:text-neutral-500 cursor-pointer active:cursor-grabbing transition-colors ${
                                isSelectedTask
                                  ? isModern
                                    ? 'bg-neutral-200/70 dark:bg-[#2B2B2F] text-neutral-700 dark:text-neutral-200 ring-1 ring-inset ring-neutral-400/50 dark:ring-white/[0.15]'
                                    : 'bg-black/[0.07] dark:bg-white/[0.1] text-neutral-700 dark:text-neutral-200 ring-1 ring-inset ring-black/[0.15] dark:ring-white/[0.2]'
                                  : isModern
                                  ? 'bg-transparent hover:bg-neutral-200/50 dark:hover:bg-white/[0.045]'
                                  : 'bg-black/[0.035] dark:bg-white/[0.045] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleTaskDone(project.id, task.id);
                                }}
                                className={`w-3 h-3 shrink-0 flex items-center justify-center cursor-pointer ${
                                  isModern
                                    ? 'rounded-full bg-neutral-300 dark:bg-neutral-600 text-white dark:text-neutral-950'
                                    : 'rounded-[3px] bg-neutral-400/80 dark:bg-neutral-600 text-white dark:text-neutral-900'
                                }`}
                                aria-label="取消完成"
                              >
                                <Check strokeWidth={2.5} className="w-2 h-2" />
                              </button>
                              <span className="font-mono text-[9.5px] opacity-75 shrink-0">
                                {project.code}
                              </span>
                              <span className="truncate line-through flex-1 min-w-0">
                                {task.title}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectTask(project.id, task.id);
                                  onFocusProjectAndEditTask(project.id, task);
                                }}
                                title="编辑任务"
                                aria-label="编辑任务"
                                className="p-0.5 rounded text-neutral-400 hover:text-neutral-900 dark:hover:text-white opacity-0 group-hover/done:opacity-100 focus-visible:opacity-100 transition-opacity shrink-0 cursor-pointer"
                              >
                                <Pencil strokeWidth={1.7} className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {items.length === 0 && milestones.length === 0 && (
                      <div
                        onDoubleClick={() => onQuickCreateScheduleTask(dayIso)}
                        className="pt-5 text-center text-[10px] text-neutral-300 dark:text-neutral-700 font-mono"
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
      ) : null}

      {/* MONTH VIEW */}
      {!(scopeFilter === 'active_project' && !hasExpandedProjects) && viewMode === 'month' && (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Weekday Header Row */}
          <div
            className={`grid grid-cols-7 border-b shrink-0 ${
              isInstrument
                ? 'border-black/[0.06] dark:border-white/[0.07] bg-white/85 dark:bg-[#161618]/85 backdrop-blur-md'
                : isMac
                ? 'border-neutral-200/80 dark:border-white/[0.07] bg-[#FFFFFF] dark:bg-[#161617]'
                : 'border-black/[0.06] dark:border-white/[0.07] bg-[#FAFAFB] dark:bg-[#141416]'
            }`}
          >
            {['周一', '周二', '周三', '周四', '周五', '周六', '周日'].map((wd) => (
              <div
                key={wd}
                className="px-2.5 py-2 text-[11px] font-medium text-neutral-400 dark:text-neutral-500 text-left border-r last:border-r-0 border-black/[0.04] dark:border-white/[0.04]"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* 6x7 Calendar Matrix */}
          <div
            className={`flex-1 min-h-0 grid grid-cols-7 grid-rows-6 divide-x divide-y overflow-y-auto ${
              isModern
                ? 'divide-neutral-200/65 dark:divide-white/[0.05]'
                : 'divide-black/[0.08] dark:divide-white/[0.08]'
            }`}
          >
            {monthCells.map((cell, cellIdx) => {
              const isToday = cell.iso === todayIso;
              const isPast = cell.iso < todayIso;
              const isWeekend = cellIdx % 7 >= 5;
              const isSelected = cell.iso === selectedDate;
              const items = getItemsForDate(cell.iso);
              const milestones = getMilestonesForDate(cell.iso);
              const isDropOver =
                dragTarget?.type === 'month_day' && dragTarget.dateIso === cell.iso;

              const maxVisibleTasks = milestones.length > 0 ? 2 : 3;
              const visibleTasks = items.slice(0, maxVisibleTasks);
              const overflowCount = Math.max(0, items.length - maxVisibleTasks);

              return (
                <div
                  key={cell.iso}
                  onDoubleClick={() => onQuickCreateScheduleTask(cell.iso)}
                  onDragOver={(e) => {
                    if (!canAcceptCalendarDrop(e)) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragTarget?.type !== 'month_day' || dragTarget.dateIso !== cell.iso) {
                      setDragTarget({ type: 'month_day', dateIso: cell.iso });
                    }
                  }}
                  onDragLeave={(e) => {
                    if (
                      e.currentTarget.contains(e.relatedTarget as Node) === false &&
                      dragTarget?.type === 'month_day' &&
                      dragTarget.dateIso === cell.iso
                    ) {
                      setDragTarget(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragTarget(null);
                    setIsDraggingAny(false);
                    setIsDraggingScheduled(false);
                    const msPayload = parseDraggedMilestone(e);
                    if (msPayload) {
                      onRescheduleMilestone(msPayload.projectId, msPayload.milestoneId, cell.iso);
                      return;
                    }
                    const payload = parseDraggedTask(e);
                    if (payload) {
                      onScheduleTaskDrop(payload.projectId, payload.taskId, cell.iso);
                    }
                  }}
                  className={`group/cell relative p-1.5 flex flex-col min-h-[98px] overflow-hidden transition-colors ${
                    isInstrument
                      ? isDropOver
                        ? 'bg-[#F2F2F5] dark:bg-[#222225]'
                        : isToday
                        ? 'bg-[#FCFCFD] dark:bg-[#18181A] instrument-dot-grid'
                        : !cell.inCurrentMonth
                        ? 'bg-[#F7F7F9] dark:bg-[#111112]'
                        : isWeekend
                        ? 'bg-[#FAFAFC] dark:bg-[#131314]'
                        : 'bg-[#FFFFFF] dark:bg-[#151516] instrument-dot-grid'
                      : isMac
                      ? isDropOver
                        ? 'bg-[#F2F2F5] dark:bg-[#222225]'
                        : isToday
                        ? 'bg-[#FAFAFB] dark:bg-[#19191B]'
                        : !cell.inCurrentMonth
                        ? 'bg-[#F7F7F8] dark:bg-[#121213]'
                        : isWeekend
                        ? 'bg-[#FAFAFB] dark:bg-[#141415]'
                        : 'bg-[#FFFFFF] dark:bg-[#161617]'
                      : isDropOver
                      ? 'bg-[#D93829]/[0.06] dark:bg-[#EB5446]/[0.1]'
                      : isToday
                      ? 'bg-[#D93829]/[0.03] dark:bg-[#EB5446]/[0.07]'
                      : isSelected
                      ? 'bg-white dark:bg-[#1C1C20]'
                      : !cell.inCurrentMonth
                      ? 'bg-[#EEEEF1]/80 dark:bg-[#111113]'
                      : isPast || isWeekend
                      ? 'bg-[#F4F4F7] dark:bg-[#141417]'
                      : 'bg-[#F9F9FB] dark:bg-[#161619]'
                  }`}
                >
                  {isToday && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-0 left-0 right-0 h-[2px] ${
                        isModern
                          ? 'bg-[#C44536] dark:bg-[#DC685A]'
                          : 'bg-[#D93829] dark:bg-[#EB5446]'
                      }`}
                    />
                  )}

                  {/* Cell Top Bar: Day Number + Quick Add */}
                  <div className="flex items-center justify-between gap-1 mb-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onChangeDate(cell.iso);
                        onChangeViewMode('day');
                      }}
                      title={`打开 ${cell.iso} 日视图`}
                      className={`font-mono text-[11px] h-5 min-w-5 px-1 flex items-center justify-center transition-colors cursor-pointer ${
                        isModern ? 'rounded-full' : 'rounded-md'
                      } ${
                        isToday
                          ? isModern
                            ? 'bg-[#C44536] text-white dark:bg-[#DC685A] dark:text-[#161617] font-semibold'
                            : 'bg-[#D93829] text-white dark:bg-[#EB5446] font-semibold'
                          : isSelected
                          ? 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] font-semibold'
                          : cell.inCurrentMonth
                          ? isPast
                            ? 'text-neutral-400 dark:text-neutral-500 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                            : 'text-neutral-700 dark:text-neutral-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                          : 'text-neutral-300 dark:text-neutral-600 hover:text-neutral-500'
                      }`}
                    >
                      {cell.dayNum}
                    </button>

                    <button
                      type="button"
                      onClick={() => onQuickCreateScheduleTask(cell.iso)}
                      title={`在 ${formatShortDate(cell.iso)} 安排任务`}
                      className="p-0.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 rounded opacity-0 group-hover/cell:opacity-100 transition-opacity cursor-pointer"
                      aria-label={`在 ${cell.iso} 安排任务`}
                    >
                      <Plus strokeWidth={1.8} className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Milestones & Tasks inside cell */}
                  <div className="flex-1 min-h-0 flex flex-col gap-1 overflow-hidden">
                    {isDropOver && (
                      <div
                        className={`px-1.5 py-0.5 border border-dashed rounded text-[10px] font-mono text-center truncate ${
                          isModern
                            ? 'border-[#C44536]/55 text-[#C44536] dark:text-[#DC685A]'
                            : 'border-[#D93829]/60 dark:border-[#EB5446]/60 text-[#D93829] dark:text-[#EB5446]'
                        }`}
                      >
                        松手排入 {formatShortDate(cell.iso)}
                      </div>
                    )}

                    {milestones.slice(0, 2).map(({ project: proj, milestone }) => {
                      const isEmphasized = emphasizedSet.has(proj.id);
                      return (
                        <button
                          key={`mo-ms-${proj.id}-${milestone.id}`}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData(
                              'application/helix-milestone',
                              JSON.stringify({ projectId: proj.id, milestoneId: milestone.id })
                            );
                            e.dataTransfer.effectAllowed = 'move';
                            setIsDraggingAny(true);
                          }}
                          onClick={() => onSelectProjectFromSchedule(proj.id)}
                          title={`项目里程碑：${proj.code} ${proj.name} — ${milestone.title}（可拖拽改期 · 点击在左侧定位）`}
                          className={`w-full px-1.5 py-0.5 rounded-[5px] border text-[10px] leading-tight text-left truncate cursor-pointer active:cursor-grabbing transition-colors ${
                            milestone.done ? 'opacity-55 line-through' : ''
                          } ${
                            isInstrument
                              ? isEmphasized
                                ? 'instrument-milestone-hatch bg-white/92 dark:bg-[#27272B]/92 border-black/[0.18] dark:border-white/[0.22] text-neutral-950 dark:text-[#F4F4F6] font-medium'
                                : 'instrument-milestone-hatch bg-white/45 dark:bg-white/[0.025] border-black/[0.085] dark:border-white/[0.1] text-neutral-800 dark:text-[#E4E4E7] font-medium hover:bg-white/85 dark:hover:bg-white/[0.06]'
                              : isMac
                              ? isEmphasized
                                ? 'bg-[#EBEBEE] dark:bg-[#2B2B2F] border-neutral-300/90 dark:border-white/[0.16] text-neutral-950 dark:text-[#F4F4F6] font-medium'
                                : 'bg-[#F3F3F5] dark:bg-[#232326] border-black/[0.06] dark:border-white/[0.08] text-neutral-800 dark:text-[#E4E4E7] font-medium hover:bg-[#ECECEF] dark:hover:bg-[#28282C]'
                              : isEmphasized
                              ? 'bg-[#E5E5EB] dark:bg-[#28282F] border-neutral-900/25 dark:border-white/25 text-neutral-950 dark:text-white font-medium'
                              : 'bg-[#EAEAEF] dark:bg-[#222227] border-black/[0.1] dark:border-white/[0.12] text-neutral-800 dark:text-neutral-100 font-medium hover:bg-[#E4E4EA] dark:hover:bg-[#28282F]'
                          }`}
                        >
                          <span
                            className={`font-mono mr-0.5 ${
                              isModern
                                ? 'text-[#C44536] dark:text-[#DC685A]'
                                : 'text-[#D93829] dark:text-[#EB5446]'
                            }`}
                          >
                            ◆
                          </span>
                          <span className="font-mono text-neutral-500 dark:text-neutral-400 mr-1">
                            {proj.code}
                          </span>
                          {milestone.title}
                        </button>
                      );
                    })}

                    {visibleTasks.map(({ project, task }) => {
                      const isSelectedTask = task.id === selectedTaskId;
                      const isFromEmphasized = emphasizedSet.has(project.id);
                      const isBlocked = task.status === 'blocked';
                      return (
                        <div
                          key={task.id}
                          draggable
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTask(project.id, task.id);
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onSelectTask(project.id, task.id);
                            onFocusProjectAndEditTask(project.id, task);
                          }}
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
                            e.dataTransfer.setData('application/helix-scheduled', '1');
                            e.dataTransfer.effectAllowed = 'move';
                            setIsDraggingAny(true);
                            setIsDraggingScheduled(true);
                          }}
                          title={`${project.code} ${project.name} · ${task.title}（单击选中，双击编辑）`}
                          className={`group/pill px-1.5 py-0.5 rounded-[5px] border text-[10px] leading-tight flex items-center gap-1 truncate cursor-pointer active:cursor-grabbing transition-all ${
                            task.status === 'done'
                              ? isSelectedTask
                                ? 'border-neutral-400/50 bg-black/[0.04] dark:bg-white/[0.07] text-neutral-600 dark:text-neutral-300'
                                : 'border-transparent bg-transparent text-neutral-400 dark:text-neutral-500'
                              : isInstrument
                              ? isSelectedTask
                                ? 'bg-white dark:bg-[#2E2E33] border-neutral-900/50 dark:border-white/40 text-neutral-950 dark:text-white shadow-xs'
                                : isFromEmphasized
                                ? 'bg-white/95 dark:bg-[#27272B]/95 border-black/[0.14] dark:border-white/[0.17] text-neutral-950 dark:text-[#F4F4F6] shadow-[0_1px_3px_rgba(0,0,0,0.045)]'
                                : 'bg-transparent border-transparent text-neutral-700 dark:text-[#E4E4E7] hover:bg-black/[0.035] dark:hover:bg-white/[0.05]'
                              : isMac
                              ? isSelectedTask
                                ? 'bg-white dark:bg-[#2C2C30] border-neutral-900/45 dark:border-white/35 text-neutral-950 dark:text-white shadow-xs'
                                : isFromEmphasized
                                ? 'bg-white dark:bg-[#29292C] border-neutral-300/90 dark:border-white/[0.15] text-neutral-950 dark:text-[#F4F4F6] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                                : 'bg-[#F4F4F5] dark:bg-[#212123] border-transparent text-neutral-700 dark:text-[#E4E4E7] hover:bg-[#ECECEF] dark:hover:bg-[#262629]'
                              : isSelectedTask
                              ? 'bg-white dark:bg-[#27272C] border-neutral-900/45 dark:border-neutral-200/45 shadow-[inset_2px_0_0_#18181A,0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-[inset_2px_0_0_#F4F4F5,0_1px_2px_rgba(0,0,0,0.3)] text-neutral-950 dark:text-white'
                              : isBlocked
                              ? 'bg-[#FDF7F6] dark:bg-[#23191A] border-[#D93829]/28 dark:border-[#EB5446]/32 shadow-[inset_2px_0_0_#D93829] dark:shadow-[inset_2px_0_0_#EB5446] text-neutral-900 dark:text-neutral-100'
                              : isFromEmphasized
                              ? 'bg-white dark:bg-[#202025] border-black/[0.14] dark:border-white/[0.15] shadow-[inset_2px_0_0_#18181A,0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-[inset_2px_0_0_#F4F4F5,0_1px_2px_rgba(0,0,0,0.25)] text-neutral-900 dark:text-neutral-100'
                              : 'bg-white dark:bg-[#1C1C20] border-black/[0.09] dark:border-white/[0.1] text-neutral-800 dark:text-neutral-200 hover:border-black/[0.18] dark:hover:border-white/[0.2]'
                          }`}
                        >
                          {isModern && isBlocked && task.status !== 'done' && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[#C44536] dark:bg-[#DC685A] shrink-0" />
                          )}
                          {task.priority === 'high' && task.status !== 'done' && (
                            <PriorityIcon
                              priority="high"
                              size="xs"
                              uiStyle={uiStyle}
                              className="scale-90"
                            />
                          )}
                          <span className="font-mono text-[9px] text-neutral-400 dark:text-neutral-500 shrink-0">
                            {project.code}
                          </span>
                          <span
                            className={`truncate flex-1 min-w-0 ${
                              task.status === 'done'
                                ? 'line-through text-neutral-400 dark:text-neutral-500'
                                : 'font-medium'
                            }`}
                          >
                            {task.title}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectTask(project.id, task.id);
                              onFocusProjectAndEditTask(project.id, task);
                            }}
                            title="编辑任务"
                            aria-label="编辑任务"
                            className="p-0.5 -mr-0.5 rounded text-neutral-400 hover:text-neutral-900 dark:hover:text-white opacity-0 group-hover/pill:opacity-100 focus-visible:opacity-100 transition-opacity shrink-0 cursor-pointer"
                          >
                            <Pencil strokeWidth={1.7} className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      );
                    })}

                    {overflowCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onChangeDate(cell.iso);
                          onChangeViewMode('day');
                        }}
                        className="text-left px-1 font-mono text-[10px] text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
                      >
                        +{overflowCount} 项…
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Global Collapsible Unscheduled Backlog Tray & Drag-to-Unschedule Dock */}
      <section
        aria-label="全局待排任务池"
        onDragOver={(e) => {
          if (!canAcceptScheduledTaskDrag(e)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          if (dragTarget?.type !== 'backlog_unschedule') {
            setDragTarget({ type: 'backlog_unschedule' });
          }
        }}
        onDragLeave={(e) => {
          if (
            e.currentTarget.contains(e.relatedTarget as Node) === false &&
            dragTarget?.type === 'backlog_unschedule'
          ) {
            setDragTarget(null);
          }
        }}
        onDrop={(e) => {
          if (!canAcceptScheduledTaskDrag(e)) return;
          e.preventDefault();
          setDragTarget(null);
          setIsDraggingAny(false);
          setIsDraggingScheduled(false);
          const payload = parseDraggedTask(e);
          if (payload) {
            onUnscheduleTask(payload.projectId, payload.taskId);
          }
        }}
        className={`shrink-0 border-t transition-colors ${
          dragTarget?.type === 'backlog_unschedule'
            ? isModern
              ? 'border-[#C44536]/60 dark:border-[#DC685A]/65 bg-[#C44536]/[0.06] dark:bg-[#DC685A]/[0.1]'
              : 'border-[#D93829]/65 dark:border-[#EB5446]/65 bg-[#D93829]/[0.06] dark:bg-[#EB5446]/[0.1]'
            : isInstrument
            ? 'border-black/[0.065] dark:border-white/[0.08] bg-white/84 dark:bg-[#19191C]/86 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]'
            : isMac
            ? 'border-neutral-200/85 dark:border-white/[0.07] bg-[#FAFAFB] dark:bg-[#1C1C1E]'
            : 'border-black/[0.07] dark:border-white/[0.08] bg-[#F5F5F7] dark:bg-[#141416]'
        }`}
      >
        {/* Expanded Backlog Panel */}
        {backlogTrayOpen && (
          <div className="border-b border-black/[0.055] dark:border-white/[0.06]">
            {/* Tray Sub-Header */}
            <div className="h-9 px-5 flex items-center justify-between gap-2 border-b border-black/[0.045] dark:border-white/[0.05]">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[11px] font-medium text-neutral-600 dark:text-neutral-300 whitespace-nowrap">
                  按项目分组 · 拖拽至上方日程排期
                </span>
                {hasExpandedProjects && (
                  <div className="inline-flex items-center p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-md shrink-0">
                    <button
                      type="button"
                      onClick={() => setBacklogScope('all')}
                      className={`px-1.5 py-0.5 text-[10px] rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
                        effectiveBacklogScope === 'all'
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_1px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      全部 ({totalBacklogCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setBacklogScope('expanded')}
                      className={`px-1.5 py-0.5 text-[10px] rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
                        effectiveBacklogScope === 'expanded'
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_1px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      已展开 ({allBacklogGroups
                        .filter((g) => expandedSet.has(g.project.id))
                        .reduce((s, g) => s + g.tasks.length, 0)})
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onQuickCreateBacklogTask}
                className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isModern
                    ? 'bg-neutral-200/70 dark:bg-white/[0.08] hover:bg-neutral-200 dark:hover:bg-white/[0.13] text-neutral-800 dark:text-[#E8E8EC]'
                    : 'bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.09] dark:hover:bg-white/[0.13] text-neutral-800 dark:text-neutral-100'
                }`}
              >
                <Plus strokeWidth={1.8} className="w-3 h-3" />
                新增待排
              </button>
            </div>

            {/* Scrollable Project-Grouped Unscheduled Task Cards */}
            <div className="max-h-[224px] overflow-y-auto px-5 py-2.5 space-y-2.5">
              {dragTarget?.type === 'backlog_unschedule' && (
                <div
                  className={`py-2 px-3 rounded-lg border border-dashed text-center font-mono text-[11px] flex items-center justify-center gap-1.5 ${
                    isModern
                      ? 'border-[#C44536]/60 bg-white/85 dark:bg-black/30 text-[#C44536] dark:text-[#DC685A]'
                      : 'border-[#D93829]/65 bg-white/85 dark:bg-black/30 text-[#D93829] dark:text-[#EB5446]'
                  }`}
                >
                  <RotateCcw strokeWidth={1.7} className="w-3.5 h-3.5" />
                  <span>松手清除排期，退回待排任务池</span>
                </div>
              )}

              {filteredBacklogGroups.length === 0 ? (
                <div className="py-6 text-center text-xs text-neutral-400 dark:text-neutral-500">
                  {effectiveBacklogScope === 'expanded'
                    ? '已展开的项目暂无未排期任务'
                    : '所有活跃任务均已排入日程 · 可将上方日程任务拖回此处清除排期'}
                </div>
              ) : (
                filteredBacklogGroups.map(({ project, tasks }) => {
                  const isProjEmphasized = emphasizedSet.has(project.id);
                  return (
                    <div key={project.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectProjectFromSchedule(project.id)}
                          title={`在左侧定位项目 ${project.code} ${project.name}`}
                          className="inline-flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition-colors min-w-0 cursor-pointer"
                        >
                          <span
                            className={`font-mono text-[10px] px-1.5 py-0.5 rounded leading-none ${
                              isProjEmphasized
                                ? isModern
                                  ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-semibold'
                                  : 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] font-semibold'
                                : 'bg-black/[0.05] dark:bg-white/[0.08] text-neutral-600 dark:text-neutral-300'
                            }`}
                          >
                            {project.code}
                          </span>
                          <span className="font-medium truncate">{project.name}</span>
                          <span className="font-mono text-[10px] opacity-60">
                            {tasks.length}
                          </span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-1.5">
                        {tasks.map((task) => {
                          const isSelectedTask = task.id === selectedTaskId;
                          const isBlocked = task.status === 'blocked';
                          return (
                            <div
                              key={task.id}
                              draggable
                              onClick={() => onSelectTask(project.id, task.id)}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                onSelectTask(project.id, task.id);
                                onFocusProjectAndEditTask(project.id, task);
                              }}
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
                                setIsDraggingScheduled(false);
                              }}
                              title={`${project.code} ${project.name} · ${task.title}（拖入上方日程排期 · 单击定位 · 双击编辑）`}
                              className={`group/backlog flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-grab active:cursor-grabbing transition-all ${
                                isInstrument
                                  ? isSelectedTask
                                    ? 'bg-white dark:bg-[#2E2E33] border-neutral-900/50 dark:border-white/40 ring-1 ring-neutral-900/10 dark:ring-white/12 text-neutral-950 dark:text-white shadow-xs'
                                    : 'bg-white/80 dark:bg-white/[0.045] border-black/[0.08] dark:border-white/[0.09] hover:bg-white dark:hover:bg-white/[0.08] hover:border-black/[0.15] dark:hover:border-white/[0.16] text-neutral-800 dark:text-[#E4E4E7]'
                                  : isMac
                                  ? isSelectedTask
                                    ? 'bg-white dark:bg-[#2C2C30] border-neutral-900/45 dark:border-white/35 ring-1 ring-neutral-900/10 dark:ring-white/10 text-neutral-950 dark:text-white shadow-xs'
                                    : 'bg-white dark:bg-[#242427] border-black/[0.06] dark:border-white/[0.07] hover:border-neutral-300 dark:hover:border-white/[0.15] text-neutral-800 dark:text-[#E4E4E7]'
                                  : isSelectedTask
                                  ? 'bg-white dark:bg-[#242428] border-neutral-900/45 dark:border-neutral-200/45 shadow-[inset_3px_0_0_#18181A] dark:shadow-[inset_3px_0_0_#F4F4F5] text-neutral-950 dark:text-white'
                                  : isBlocked
                                  ? 'bg-[#FDF7F6] dark:bg-[#22191A] border-[#D93829]/28 dark:border-[#EB5446]/32 shadow-[inset_3px_0_0_#D93829] dark:shadow-[inset_3px_0_0_#EB5446] text-neutral-900 dark:text-neutral-100'
                                  : 'bg-white dark:bg-[#1D1D21] border-black/[0.08] dark:border-white/[0.1] hover:border-black/[0.18] dark:hover:border-white/[0.2] text-neutral-800 dark:text-neutral-200'
                              }`}
                            >
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                <GripVertical
                                  strokeWidth={1.6}
                                  className="w-3 h-3 shrink-0 text-neutral-300 dark:text-neutral-600 group-hover/backlog:text-neutral-500 dark:group-hover/backlog:text-neutral-400"
                                  aria-hidden="true"
                                />
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleTaskDone(project.id, task.id);
                                  }}
                                  aria-label="标记完成"
                                  className={`w-3.5 h-3.5 shrink-0 border flex items-center justify-center cursor-pointer transition-colors ${
                                    isModern
                                      ? 'rounded-full border-neutral-300 dark:border-neutral-600 hover:border-neutral-800 dark:hover:border-neutral-300'
                                      : 'rounded-[4px] border-neutral-300 dark:border-neutral-600 hover:border-neutral-800 dark:hover:border-neutral-200'
                                  }`}
                                />
                                {isModern && isBlocked && (
                                  <span
                                    title="含卡点"
                                    className="w-1.5 h-1.5 rounded-full bg-[#C44536] dark:bg-[#DC685A] shrink-0"
                                  />
                                )}
                                <span className="truncate font-medium">{task.title}</span>
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                {task.priority === 'high' && (
                                  <PriorityIcon priority="high" size="xs" uiStyle={uiStyle} />
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onScheduleTaskDrop(project.id, task.id, selectedDate);
                                  }}
                                  title={`一键排入 ${formatShortDate(selectedDate)}`}
                                  aria-label={`一键排入 ${formatShortDate(selectedDate)}`}
                                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-mono text-neutral-500 hover:text-neutral-950 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-opacity cursor-pointer ${
                                    isCompactLayout
                                      ? 'opacity-85'
                                      : 'opacity-0 group-hover/backlog:opacity-100 focus-visible:opacity-100'
                                  }`}
                                >
                                  <CalendarPlus strokeWidth={1.7} className="w-3 h-3" />
                                  <span>{formatShortDate(selectedDate)}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelectTask(project.id, task.id);
                                    onFocusProjectAndEditTask(project.id, task);
                                  }}
                                  title="编辑任务"
                                  aria-label="编辑任务"
                                  className={`p-0.5 rounded text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-opacity cursor-pointer ${
                                    isCompactLayout
                                      ? 'opacity-70'
                                      : 'opacity-0 group-hover/backlog:opacity-100 focus-visible:opacity-100'
                                  }`}
                                >
                                  <Pencil strokeWidth={1.7} className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Permanent Bottom Utility Dock Bar (h-11, aligned with LeftWorkspace footer) */}
        <div className="h-11 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-3">
          {isDraggingScheduled ? (
            <div
              className={`flex-1 h-7 px-3 rounded-lg border border-dashed flex items-center justify-center gap-2 font-mono text-[11px] transition-colors ${
                dragTarget?.type === 'backlog_unschedule'
                  ? isModern
                    ? 'border-[#C44536] bg-[#C44536]/[0.09] text-[#C44536] dark:border-[#DC685A] dark:bg-[#DC685A]/[0.14] dark:text-[#DC685A] font-medium'
                    : 'border-[#D93829] bg-[#D93829]/[0.09] text-[#D93829] dark:border-[#EB5446] dark:bg-[#EB5446]/[0.15] dark:text-[#EB5446] font-medium'
                  : 'border-neutral-400/60 dark:border-neutral-500/60 text-neutral-500 dark:text-neutral-400'
              }`}
            >
              <RotateCcw strokeWidth={1.7} className="w-3.5 h-3.5" />
              <span>
                {dragTarget?.type === 'backlog_unschedule'
                  ? '松手移入待排任务池（清除排期）'
                  : '拖放到此处退回待排任务池'}
              </span>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={onToggleBacklogTray}
                title={backlogTrayOpen ? '收起待排任务池 (B)' : '展开全局待排任务池 (B)'}
                className="flex items-center gap-2 min-w-0 py-1 text-xs text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                <Inbox strokeWidth={1.7} className="w-3.5 h-3.5 shrink-0 text-neutral-500 dark:text-neutral-400" />
                <span className="font-medium whitespace-nowrap">待排任务池</span>
                <span
                  className={`font-mono text-[10px] px-1.5 py-0.5 rounded-md leading-none tabular-nums ${
                    totalBacklogCount > 0
                      ? backlogTrayOpen
                        ? isModern
                          ? 'bg-[#C44536] text-white dark:bg-[#DC685A] dark:text-[#161617] font-semibold'
                          : 'bg-[#D93829] text-white dark:bg-[#EB5446] font-semibold'
                        : isModern
                        ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-semibold'
                        : 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] font-semibold'
                      : 'bg-black/[0.05] dark:bg-white/[0.08] text-neutral-400 dark:text-neutral-500'
                  }`}
                >
                  {backlogTrayOpen && effectiveBacklogScope === 'expanded'
                    ? `${filteredBacklogCount}/${totalBacklogCount}`
                    : totalBacklogCount}
                </span>
                {!backlogTrayOpen && totalBacklogCount > 0 && (
                  <span className="hidden md:inline font-mono text-[10.5px] text-neutral-400 dark:text-neutral-500 truncate">
                    跨 {allBacklogGroups.length} 个项目 · 点击展开拖拽排期
                  </span>
                )}
              </button>

              <div className="flex items-center gap-1.5 shrink-0">
                {!backlogTrayOpen && (
                  <button
                    type="button"
                    onClick={onQuickCreateBacklogTask}
                    title="快速添加未排期任务至待排池"
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus strokeWidth={1.75} className="w-3 h-3" />
                    记一条待排
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleBacklogTray}
                  title={backlogTrayOpen ? '收起待排任务池 (B)' : '展开待排任务池 (B)'}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span className="font-mono text-[10px] opacity-65">B</span>
                  {backlogTrayOpen ? (
                    <ChevronDown strokeWidth={1.75} className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronUp strokeWidth={1.75} className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
};
