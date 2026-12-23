import React, { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  Project,
  ScheduleScopeFilter,
  ScheduleViewMode,
  Task,
} from '../types';
import {
  TODAY_ISO,
  addDays,
  formatChineseDateFull,
  formatHourSlot,
  formatShortDate,
  getWeekDays,
  getWeekdayLabel,
} from '../utils/date';

interface SchedulePlaneProps {
  projects: Project[];
  activeProjectId: string | null;
  emphasizedProjectId: string | null;
  selectedTaskId: string | null;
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
  onQuickCreateScheduleTask: (dateIso: string) => void;
  onScheduleTaskDrop: (
    projectId: string,
    taskId: string,
    dateIso: string,
    startHour?: number
  ) => void;
}

const TIMELINE_HOURS = Array.from({ length: 13 }, (_, i) => 8 + i); // 08:00 to 20:00
const HOUR_ROW_HEIGHT = 48; // px per hour

interface EnrichedTaskItem {
  project: Project;
  task: Task;
}

type DragTarget =
  | { type: 'week_day'; dateIso: string }
  | { type: 'day_slot'; hour: number }
  | { type: 'day_allday' }
  | null;

export const SchedulePlane: React.FC<SchedulePlaneProps> = ({
  projects,
  activeProjectId,
  emphasizedProjectId,
  selectedTaskId,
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
}) => {
  const [dragTarget, setDragTarget] = useState<DragTarget>(null);
  const weekDays = getWeekDays(selectedDate);
  const weekRangeLabel = `${formatShortDate(weekDays[0])} — ${formatShortDate(weekDays[6])}`;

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

  // Filter projects/tasks based strictly on right-panel filter state
  const filterTaskMatches = (project: Project, task: Task): boolean => {
    if (scopeFilter === 'active_project') {
      if (!activeProjectId) return false;
      return project.id === activeProjectId;
    }
    if (scopeFilter === 'blocked_only') {
      return task.status === 'blocked' || Boolean(project.keyBlocker.trim());
    }
    if (scopeFilter === 'milestones') {
      return false; // milestones filter focuses on milestone nodes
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
    for (const project of projects) {
      for (const task of project.tasks) {
        if (task.scheduledDate === dateIso && filterTaskMatches(project, task)) {
          items.push({ project, task });
        }
      }
    }
    return items.sort((a, b) => (a.task.startHour ?? 99) - (b.task.startHour ?? 99));
  };

  const getMilestonesForDate = (dateIso: string): Project[] => {
    return projects.filter(
      (p) => p.nextMilestoneDate === dateIso && filterProjectMilestoneMatches(p)
    );
  };

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;
  const emphasizedProject = projects.find((p) => p.id === emphasizedProjectId) ?? null;
  const hasEmphasis = emphasizedProject !== null;

  const dayItems = getItemsForDate(selectedDate);
  const timedDayItems = dayItems.filter((item) => item.task.startHour !== undefined);
  const allDayItems = dayItems.filter((item) => item.task.startHour === undefined);
  const dayMilestones = getMilestonesForDate(selectedDate);

  const filterButtons: { key: ScheduleScopeFilter; label: string }[] = [
    { key: 'all', label: '全部项目' },
    { key: 'active_project', label: '仅当前档案' },
    { key: 'blocked_only', label: '卡点关联' },
    { key: 'milestones', label: '仅里程碑' },
  ];

  return (
    <main
      className="flex-1 min-w-[340px] h-full flex flex-col bg-[#FFFFFF] dark:bg-[#161615] text-neutral-900 dark:text-neutral-100"
      aria-label="独立日程与时间平面"
    >
      {/* Top Schedule Plane Header */}
      <header className="h-12 px-5 border-b border-neutral-300 dark:border-neutral-800 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {/* Week / Day Segmented Switch (Week default) */}
          <div className="inline-flex items-center p-0.5 bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-[2px] shrink-0">
            <button
              type="button"
              onClick={() => onChangeViewMode('week')}
              className={`px-2.5 py-1 text-xs rounded-[2px] transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'week'
                  ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-medium'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              周视图
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('day')}
              className={`px-2.5 py-1 text-xs rounded-[2px] transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'day'
                  ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-medium'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              日视图
            </button>
          </div>

          {/* Date Navigation */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 border border-transparent hover:border-neutral-300 dark:hover:border-neutral-700 rounded-[2px] transition-colors cursor-pointer"
              aria-label={viewMode === 'day' ? '前一天' : '上一周'}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(TODAY_ISO)}
              className={`px-2 py-0.5 text-xs border rounded-[2px] transition-colors whitespace-nowrap cursor-pointer ${
                selectedDate === TODAY_ISO
                  ? 'border-neutral-900 dark:border-neutral-200 text-neutral-900 dark:text-neutral-100 font-medium'
                  : 'border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              今天
            </button>
            <button
              type="button"
              onClick={() => handleStep(1)}
              className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 border border-transparent hover:border-neutral-300 dark:hover:border-neutral-700 rounded-[2px] transition-colors cursor-pointer"
              aria-label={viewMode === 'day' ? '后一天' : '下一周'}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <h2 className="font-mono text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
            {viewMode === 'day' ? formatChineseDateFull(selectedDate) : `周安排 ${weekRangeLabel}`}
          </h2>
        </div>

        <button
          type="button"
          onClick={() => onQuickCreateScheduleTask(selectedDate)}
          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-neutral-300 dark:border-neutral-700 hover:border-neutral-900 dark:hover:border-neutral-200 text-neutral-800 dark:text-neutral-200 rounded-[2px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          安排事项
        </button>
      </header>

      {/* Independent Scope Filter Bar (preserved across left-side project switches) */}
      <div className="px-5 py-2 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAF8] dark:bg-[#141413] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1">
          <span className="text-[11px] text-neutral-400 dark:text-neutral-500 mr-1.5 whitespace-nowrap">
            平面筛选
          </span>
          {filterButtons.map((btn) => (
            <button
              key={btn.key}
              type="button"
              onClick={() => onChangeFilter(btn.key)}
              className={`px-2 py-0.5 text-xs rounded-[2px] transition-colors whitespace-nowrap cursor-pointer ${
                scopeFilter === btn.key
                  ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-medium'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate max-w-[260px]">
          {emphasizedProject ? (
            <span>
              高亮档案 <span className="font-mono text-neutral-900 dark:text-neutral-100 font-medium">{emphasizedProject.code}</span> ·{' '}
              <span className="text-neutral-800 dark:text-neutral-200">{emphasizedProject.name}</span>
            </span>
          ) : (
            <span>总览模式（右侧日期与筛选独立锁定）</span>
          )}
        </div>
      </div>

      {/* Empty prompt if user selected "仅当前档案" while all left projects are folded */}
      {scopeFilter === 'active_project' && !activeProject ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
            尚未展开左侧项目档案
          </p>
          <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400 max-w-xs leading-relaxed">
            当前筛选为「仅当前档案」。请在左侧点击任意档案展开正面，或切换回「全部项目」视图。
          </p>
          <button
            type="button"
            onClick={() => onChangeFilter('all')}
            className="mt-4 px-3.5 py-1.5 text-xs font-medium bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 rounded-[2px] cursor-pointer"
          >
            切换为全部项目
          </button>
        </div>
      ) : viewMode === 'day' ? (
        /* DAY VIEW */
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Day Milestones & All-day strip */}
          {(dayMilestones.length > 0 || allDayItems.length > 0) && (
            <div className="px-5 py-2.5 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAF9F7] dark:bg-[#191918] space-y-1.5 shrink-0">
              {dayMilestones.map((proj) => {
                const isEmphasized = proj.id === emphasizedProjectId;
                return (
                  <button
                    key={`ms-${proj.id}`}
                    type="button"
                    onClick={() => onSelectProjectFromSchedule(proj.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs border rounded-[2px] text-left cursor-pointer transition-opacity ${
                      !hasEmphasis || isEmphasized
                        ? 'border-neutral-700 dark:border-neutral-300 bg-[#F2F2EF] dark:bg-[#222220] text-neutral-900 dark:text-neutral-100'
                        : 'border-neutral-200 dark:border-neutral-800 bg-transparent text-neutral-500 dark:text-neutral-400 opacity-50 hover:opacity-90'
                    }`}
                  >
                    <span className="truncate font-medium">
                      <span className="font-mono mr-2">◆ 节点</span>
                      [{proj.code}] {proj.name} — {proj.nextMilestone}
                    </span>
                    <span className="font-mono text-[11px] shrink-0">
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
                    onClick={() => onSelectTask(project.id, task.id)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs border rounded-[2px] cursor-pointer transition-all ${
                      isSelectedTask
                        ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-neutral-100 dark:text-neutral-950 dark:border-neutral-100'
                        : !hasEmphasis || isEmphasized
                        ? 'border-neutral-400 dark:border-neutral-600 bg-white dark:bg-[#1D1D1C] text-neutral-900 dark:text-neutral-100'
                        : 'border-neutral-200 dark:border-neutral-800 bg-transparent text-neutral-600 dark:text-neutral-400 opacity-55 hover:opacity-90'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleTaskDone(project.id, task.id);
                        }}
                        className={`w-3.5 h-3.5 shrink-0 border rounded-[1px] flex items-center justify-center cursor-pointer ${
                          task.status === 'done'
                            ? isSelectedTask
                              ? 'bg-white border-white text-neutral-900 dark:bg-neutral-950 dark:border-neutral-950 dark:text-white'
                              : 'bg-neutral-900 border-neutral-900 text-white dark:bg-neutral-100 dark:border-neutral-100 dark:text-neutral-950'
                            : 'border-neutral-400 dark:border-neutral-600'
                        }`}
                      >
                        {task.status === 'done' && <Check className="w-2.5 h-2.5" />}
                      </button>
                      <span className="font-mono text-[11px] opacity-65 shrink-0">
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
                          task.status === 'done' ? 'line-through opacity-55' : ''
                        }`}
                      >
                        {task.title}
                      </button>
                    </div>
                    <span className="font-mono text-[11px] opacity-65 shrink-0">全天</span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Day Timeline Grid (08:00 - 20:00) */}
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3">
            {scopeFilter === 'milestones' && dayMilestones.length === 0 ? (
              <div className="py-16 text-center text-xs text-neutral-400">
                当日无项目节点里程碑
              </div>
            ) : (
              <div
                className="relative"
                style={{ height: `${TIMELINE_HOURS.length * HOUR_ROW_HEIGHT}px` }}
              >
                {/* Hourly Hairlines & Interactive Drop Slots */}
                {TIMELINE_HOURS.map((hour, idx) => {
                  const isSlotOver =
                    dragTarget?.type === 'day_slot' && dragTarget.hour === hour;
                  return (
                    <div
                      key={hour}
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
                        const payload = parseDraggedTask(e);
                        if (payload) {
                          onScheduleTaskDrop(payload.projectId, payload.taskId, selectedDate, hour);
                        }
                      }}
                      className="absolute left-0 right-0 flex items-start"
                      style={{ top: `${idx * HOUR_ROW_HEIGHT}px`, height: `${HOUR_ROW_HEIGHT}px` }}
                    >
                      <span className="w-14 shrink-0 font-mono text-[11px] text-neutral-400 dark:text-neutral-500 -mt-1.5 pointer-events-none">
                        {String(hour).padStart(2, '0')}:00
                      </span>
                      <div
                        className={`flex-1 border-t h-full transition-colors ${
                          isSlotOver
                            ? 'border-neutral-900 dark:border-neutral-100 bg-neutral-900/[0.06] dark:bg-neutral-100/[0.08]'
                            : 'border-neutral-200 dark:border-neutral-800/90'
                        }`}
                      >
                        {isSlotOver && (
                          <span className="inline-block px-2 py-0.5 font-mono text-[10px] text-neutral-900 dark:text-neutral-100">
                            排入 {String(hour).padStart(2, '0')}:00
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Current time indicator on TODAY_ISO */}
                {selectedDate === TODAY_ISO && (
                  <div
                    className="absolute left-14 right-0 border-t border-neutral-900 dark:border-neutral-200 z-10 pointer-events-none flex items-center"
                    style={{ top: `${(10.5 - 8) * HOUR_ROW_HEIGHT}px` }}
                  >
                    <span className="w-1.5 h-1.5 bg-neutral-900 dark:bg-neutral-100 -ml-0.75 -mt-px" />
                  </div>
                )}

                {/* Scheduled Task Blocks */}
                <div className="absolute left-14 right-0 top-0 bottom-0 pointer-events-none">
                  {timedDayItems.map(({ project, task }) => {
                    const start = task.startHour ?? 9;
                    const dur = task.durationHours ?? 1;
                    const clampedStart = Math.max(8, Math.min(19.5, start));
                    const topPx = (clampedStart - 8) * HOUR_ROW_HEIGHT + 2;
                    const heightPx = Math.max(36, dur * HOUR_ROW_HEIGHT - 4);
                    const isSelectedTask = task.id === selectedTaskId;
                    const isFromEmphasized = project.id === emphasizedProjectId;
                    const isBlocked = task.status === 'blocked';

                    return (
                      <div
                        key={task.id}
                        draggable
                        onClick={() => onSelectTask(project.id, task.id)}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'application/helix-task',
                            JSON.stringify({ projectId: project.id, taskId: task.id })
                          );
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                        className={`pointer-events-auto absolute left-1 right-1 px-3 py-1.5 rounded-[2px] border flex flex-col justify-between transition-all duration-200 cursor-grab active:cursor-grabbing ${
                          isSelectedTask
                            ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-neutral-100 dark:text-neutral-950 dark:border-neutral-100 z-20'
                            : isFromEmphasized
                            ? isBlocked
                              ? 'bg-white dark:bg-[#222220] border-neutral-800 dark:border-neutral-300 text-neutral-900 dark:text-neutral-100 z-10'
                              : 'bg-white dark:bg-[#20201F] border-neutral-500 dark:border-neutral-400 text-neutral-900 dark:text-neutral-100 z-10'
                            : hasEmphasis
                            ? 'bg-[#FAFAF8] dark:bg-[#191918] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 opacity-55 hover:opacity-95'
                            : isBlocked
                            ? 'bg-[#FAF9F7] dark:bg-[#1E1E1D] border-neutral-800 dark:border-neutral-300 text-neutral-900 dark:text-neutral-100'
                            : 'bg-[#F5F5F3] dark:bg-[#1C1C1B] border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 hover:border-neutral-700 dark:hover:border-neutral-400'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="flex items-start gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleTaskDone(project.id, task.id);
                              }}
                              className={`mt-0.5 w-3.5 h-3.5 shrink-0 border rounded-[1px] flex items-center justify-center cursor-pointer ${
                                task.status === 'done'
                                  ? isSelectedTask
                                    ? 'bg-white text-neutral-900 border-white dark:bg-neutral-950 dark:text-white dark:border-neutral-950'
                                    : 'bg-neutral-900 text-white border-neutral-900 dark:bg-neutral-100 dark:text-neutral-950 dark:border-neutral-100'
                                  : 'border-neutral-400 dark:border-neutral-600'
                              }`}
                              aria-label="切换任务完成状态"
                            >
                              {task.status === 'done' && <Check className="w-2.5 h-2.5" />}
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectTask(project.id, task.id);
                                onFocusProjectAndEditTask(project.id, task);
                              }}
                              className={`text-left text-xs font-medium truncate cursor-pointer hover:underline ${
                                task.status === 'done' ? 'line-through opacity-60' : ''
                              }`}
                            >
                              <span className="font-mono opacity-65 mr-1.5">{project.code}</span>
                              {task.title}
                            </button>
                          </div>

                          <span className="font-mono text-[11px] opacity-75 shrink-0">
                            {formatHourSlot(task.startHour)}–
                            {formatHourSlot((task.startHour ?? 9) + (task.durationHours ?? 1))}
                          </span>
                        </div>

                        {heightPx >= 56 && (
                          <div className="flex items-center justify-between text-[11px] opacity-75 pl-5">
                            <span className="truncate">
                              {project.name} · {task.assignee}
                            </span>
                            {isBlocked && (
                              <span className="font-mono text-[10px] shrink-0">[卡点]</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* WEEK VIEW (7-column monochrome matrix) */
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="grid grid-cols-7 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
            {weekDays.map((dayIso) => {
              const isToday = dayIso === TODAY_ISO;
              const isSelected = dayIso === selectedDate;
              return (
                <button
                  key={dayIso}
                  type="button"
                  onClick={() => {
                    onChangeDate(dayIso);
                    onChangeViewMode('day');
                  }}
                  className={`px-2.5 py-2.5 text-left border-r last:border-r-0 border-neutral-200 dark:border-neutral-800 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                      : 'hover:bg-neutral-100 dark:hover:bg-neutral-900'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] opacity-75">{getWeekdayLabel(dayIso)}</span>
                    {isToday && (
                      <span
                        className={`font-mono text-[10px] px-1 rounded-[1px] ${
                          isSelected
                            ? 'bg-white text-neutral-900 dark:bg-neutral-950 dark:text-white'
                            : 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                        }`}
                      >
                        今
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-xs font-semibold">
                    {formatShortDate(dayIso)}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-h-0 grid grid-cols-7 divide-x divide-neutral-200 dark:divide-neutral-800 overflow-y-auto">
            {weekDays.map((dayIso) => {
              const items = getItemsForDate(dayIso);
              const milestones = getMilestonesForDate(dayIso);
              const isSelected = dayIso === selectedDate;
              const isDropOver =
                dragTarget?.type === 'week_day' && dragTarget.dateIso === dayIso;

              return (
                <div
                  key={dayIso}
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
                    const payload = parseDraggedTask(e);
                    if (payload) {
                      onScheduleTaskDrop(payload.projectId, payload.taskId, dayIso);
                    }
                  }}
                  className={`p-2 space-y-1.5 min-h-[260px] transition-colors ${
                    isDropOver
                      ? 'bg-neutral-900/[0.06] dark:bg-neutral-100/[0.08] ring-1 ring-inset ring-neutral-900 dark:ring-neutral-100'
                      : isSelected
                      ? 'bg-[#FAF9F7] dark:bg-[#191918]'
                      : ''
                  }`}
                >
                  {isDropOver && (
                    <div className="p-1.5 border border-dashed border-neutral-900 dark:border-neutral-100 text-[10px] font-mono text-center text-neutral-900 dark:text-neutral-100 rounded-[2px]">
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
                        className={`w-full p-1.5 text-left text-[11px] leading-snug border rounded-[2px] cursor-pointer transition-all duration-200 ${
                          !hasEmphasis || isEmphasized
                            ? 'border-neutral-700 dark:border-neutral-300 bg-[#F2F2EF] dark:bg-[#222220] text-neutral-900 dark:text-neutral-100'
                            : 'border-neutral-200 dark:border-neutral-800 bg-transparent text-neutral-500 dark:text-neutral-400 opacity-50 hover:opacity-90'
                        }`}
                      >
                        <div className="font-mono text-[10px] opacity-75">
                          ◆ 节点 · {proj.code}
                        </div>
                        <div className="font-medium line-clamp-2 mt-0.5">{proj.nextMilestone}</div>
                      </button>
                    );
                  })}

                  {items.map(({ project, task }) => {
                    const isSelectedTask = task.id === selectedTaskId;
                    const isFromEmphasized = project.id === emphasizedProjectId;
                    return (
                      <div
                        key={task.id}
                        draggable
                        onClick={() => onSelectTask(project.id, task.id)}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'application/helix-task',
                            JSON.stringify({ projectId: project.id, taskId: task.id })
                          );
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        className={`p-1.5 border rounded-[2px] text-[11px] leading-snug transition-all duration-200 cursor-grab active:cursor-grabbing ${
                          isSelectedTask
                            ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-neutral-100 dark:text-neutral-950 dark:border-neutral-100 opacity-100'
                            : isFromEmphasized
                            ? task.status === 'blocked'
                              ? 'border-neutral-800 dark:border-neutral-300 bg-white dark:bg-[#222220] text-neutral-900 dark:text-neutral-100 opacity-100'
                              : 'border-neutral-500 dark:border-neutral-400 bg-white dark:bg-[#20201F] text-neutral-900 dark:text-neutral-100 opacity-100'
                            : hasEmphasis
                            ? 'border-neutral-200 dark:border-neutral-800 bg-transparent text-neutral-600 dark:text-neutral-400 opacity-55 hover:opacity-95'
                            : task.status === 'blocked'
                            ? 'border-neutral-700 dark:border-neutral-400 bg-neutral-100 dark:bg-[#1D1D1C]'
                            : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1A1A19]'
                        }`}
                      >
                        <div
                          className={`flex items-center justify-between gap-1 text-[10px] font-mono ${
                            isSelectedTask
                              ? 'text-neutral-300 dark:text-neutral-600'
                              : 'text-neutral-500 dark:text-neutral-400'
                          }`}
                        >
                          <span>
                            {project.code} · {formatHourSlot(task.startHour)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleTaskDone(project.id, task.id);
                            }}
                            className={`w-3 h-3 border rounded-[1px] flex items-center justify-center cursor-pointer ${
                              task.status === 'done'
                                ? isSelectedTask
                                  ? 'bg-white border-white text-neutral-900 dark:bg-neutral-950 dark:border-neutral-950 dark:text-white'
                                  : 'bg-neutral-900 border-neutral-900 text-white dark:bg-neutral-100 dark:border-neutral-100 dark:text-neutral-950'
                                : 'border-neutral-400 dark:border-neutral-600'
                            }`}
                            aria-label="切换完成"
                          >
                            {task.status === 'done' && <Check className="w-2 h-2" />}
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
                              ? 'line-through opacity-55'
                              : isSelectedTask
                              ? 'text-white dark:text-neutral-950 font-medium'
                              : 'text-neutral-900 dark:text-neutral-100 font-medium'
                          }`}
                        >
                          {task.title}
                        </button>

                        {task.status === 'blocked' && (
                          <div
                            className={`mt-1 font-mono text-[10px] ${
                              isSelectedTask
                                ? 'text-neutral-300 dark:text-neutral-700'
                                : 'text-neutral-700 dark:text-neutral-300'
                            }`}
                          >
                            [卡点]
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {items.length === 0 && milestones.length === 0 && (
                    <div className="pt-4 text-center text-[10px] text-neutral-300 dark:text-neutral-700 font-mono">
                      —
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </main>
  );
};
