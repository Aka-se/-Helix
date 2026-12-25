import React, { useEffect, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronUp,
  Columns3,
  Compass,
  GripVertical,
  List,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { Project, ProjectMilestone, Task, TaskStatus, UiStyle } from '../types';
import { formatHourSlot, formatShortDate, getRelativeDaysInfo } from '../utils/date';
import { applyProjectMilestones, getProjectMilestones } from '../utils/milestones';
import {
  getCheckboxCheckedClass,
  getCheckboxShapeClass,
  getPrimaryBtnClass,
} from '../utils/themeStyles';
import { ArchivalDatePicker, ArchivalSelect, SelectOption } from './ArchivalControls';
import { PriorityIcon } from './PriorityIcon';

export type FolioVisualState = 'overview' | 'expanded' | 'sibling';

interface ProjectFolioProps {
  project: Project;
  visualState: FolioVisualState;
  todayIso: string;
  isLast?: boolean;
  isHovered?: boolean;
  isFocused?: boolean;
  isMultipleExpanded?: boolean;
  schedulingMode?: boolean;
  uiStyle?: UiStyle;
  dropPosition?: 'before' | 'after' | null;
  canDragReorder?: boolean;
  selectedTaskId?: string | null;
  locatedTaskId?: string | null;
  locateNonce?: number;
  compactIndex: boolean;
  isBlueprintActive?: boolean;
  onSelect: () => void;
  onCollapse: () => void;
  onOpenBlueprint?: () => void;
  onHoverChange?: (hovering: boolean) => void;
  onSelectTask?: (taskId: string) => void;
  onUpdateProject: (updated: Project) => void;
  onArchiveProject: (projectId: string, archived: boolean) => void;
  onDeleteProject: (projectId: string) => void;
  onOpenNewTask: () => void;
  onOpenEditTask: (task: Task) => void;
  onQuickAddTask: (title: string) => void;
  onMoveTaskStatus: (taskId: string, nextStatus: TaskStatus) => void;
  onToggleTaskDone: (taskId: string) => void;
  onCycleTaskPriority?: (taskId: string) => void;
  onTaskContextMenu: (e: React.MouseEvent, task: Task) => void;
  onProjectContextMenu: (e: React.MouseEvent) => void;
  onProjectDragStart?: (e: React.DragEvent) => void;
  onProjectDragOver?: (e: React.DragEvent) => void;
  onProjectDragLeave?: (e: React.DragEvent) => void;
  onProjectDrop?: (e: React.DragEvent) => void;
  onProjectDragEnd?: () => void;
}

// Preserves Helix's signature 5-tone monochrome paper gradation with cleaner modern neutral tints
const SWATCH_BG_CLASSES: Record<Project['swatchShade'], string> = {
  0: 'bg-[#FFFFFF] dark:bg-[#1D1D20]',
  1: 'bg-[#FCFCFB] dark:bg-[#1A1A1D]',
  2: 'bg-[#F8F8F9] dark:bg-[#17171A]',
  3: 'bg-[#F3F3F5] dark:bg-[#151517]',
  4: 'bg-[#EEEEF0] dark:bg-[#131315]',
};

// Postmodern transparent instrument 5-tone optical glass gradation (subtle layered acrylic depth)
const OPTICAL_SWATCH_CLASSES: Record<Project['swatchShade'], string> = {
  0: 'bg-white/95 dark:bg-white/[0.068]',
  1: 'bg-white/84 dark:bg-white/[0.056]',
  2: 'bg-white/74 dark:bg-white/[0.045]',
  3: 'bg-white/64 dark:bg-white/[0.034]',
  4: 'bg-white/54 dark:bg-white/[0.025]',
};

const COLUMNS: { status: TaskStatus; label: string; symbol: string }[] = [
  { status: 'todo', label: '待办', symbol: '○' },
  { status: 'in_progress', label: '进行中', symbol: '◐' },
  { status: 'blocked', label: '卡点', symbol: '■' },
  { status: 'done', label: '已完成', symbol: '●' },
];

const STATUS_SELECT_OPTIONS: SelectOption<TaskStatus>[] = COLUMNS.map((c) => ({
  value: c.status,
  prefix: c.symbol,
  label: c.label,
}));

const STATUS_ORDER: TaskStatus[] = ['todo', 'in_progress', 'blocked', 'done'];

const INLINE_INPUT_CLASS =
  'w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1E1E21] border border-black/[0.08] dark:border-white/[0.1] focus:border-black/30 dark:focus:border-white/30 rounded-lg focus:outline-none transition-colors';

export const ProjectFolio: React.FC<ProjectFolioProps> = ({
  project,
  visualState,
  todayIso,
  isHovered = false,
  isFocused = false,
  isMultipleExpanded = false,
  schedulingMode = false,
  uiStyle = 'helix',
  dropPosition = null,
  canDragReorder = false,
  selectedTaskId = null,
  locatedTaskId = null,
  locateNonce = 0,
  compactIndex,
  isBlueprintActive = false,
  onSelect,
  onCollapse,
  onOpenBlueprint,
  onHoverChange,
  onSelectTask,
  onUpdateProject,
  onArchiveProject,
  onDeleteProject,
  onOpenNewTask,
  onOpenEditTask,
  onQuickAddTask,
  onMoveTaskStatus,
  onToggleTaskDone,
  onCycleTaskPriority,
  onTaskContextMenu,
  onProjectContextMenu,
  onProjectDragStart,
  onProjectDragOver,
  onProjectDragLeave,
  onProjectDrop,
  onProjectDragEnd,
}) => {
  const [boardMode, setBoardMode] = useState<'board' | 'list'>('list');
  const [taskFilter, setTaskFilter] = useState<'all' | 'active' | 'blocked' | 'unscheduled'>('all');
  const [scheduleListFilter, setScheduleListFilter] = useState<'all' | 'unscheduled'>('all');
  const [quickTitle, setQuickTitle] = useState('');
  const [managingProject, setManagingProject] = useState(false);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);
  const [pulsingTaskId, setPulsingTaskId] = useState<string | null>(null);

  const [draftCode, setDraftCode] = useState(project.code);
  const [draftName, setDraftName] = useState(project.name);
  const [draftStage, setDraftStage] = useState(project.currentStage);
  const [draftMilestones, setDraftMilestones] = useState<ProjectMilestone[]>(() =>
    getProjectMilestones(project)
  );
  const [draftBlocker, setDraftBlocker] = useState(project.keyBlocker);
  const [draftOwner, setDraftOwner] = useState(project.owner);
  const [draftSummary, setDraftSummary] = useState(project.summary);
  const [draftShade, setDraftShade] = useState<Project['swatchShade']>(project.swatchShade);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const openManagePanel = () => {
    setDraftCode(project.code);
    setDraftName(project.name);
    setDraftStage(project.currentStage);
    setDraftMilestones(getProjectMilestones(project));
    setDraftBlocker(project.keyBlocker);
    setDraftOwner(project.owner);
    setDraftSummary(project.summary);
    setDraftShade(project.swatchShade);
    setConfirmDelete(false);
    setManagingProject((prev) => !prev);
  };

  const handleSaveProjectMeta = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftName.trim()) return;
    const baseUpdated: Project = {
      ...project,
      code: draftCode.trim() || project.code,
      name: draftName.trim(),
      currentStage: draftStage.trim() || '进行中',
      keyBlocker: draftBlocker.trim(),
      owner: draftOwner.trim() || '未指定',
      summary: draftSummary.trim(),
      swatchShade: draftShade,
    };
    onUpdateProject(applyProjectMilestones(baseUpdated, draftMilestones));
    setManagingProject(false);
  };

  const handleQuickAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const val = quickTitle.trim();
    if (!val) return;
    onQuickAddTask(val);
    setQuickTitle('');
  };

  const totalTasks = project.tasks.length;
  const doneTasks = project.tasks.filter((t) => t.status === 'done').length;
  const inProgressTasksCount = project.tasks.filter((t) => t.status === 'in_progress').length;
  const blockedTasksCount = project.tasks.filter((t) => t.status === 'blocked').length;
  const todoTasksCount = Math.max(
    0,
    totalTasks - doneTasks - inProgressTasksCount - blockedTasksCount
  );
  const activeTasks = project.tasks.filter((t) => t.status !== 'done');
  const unscheduledTasksCount = project.tasks.filter(
    (t) => !t.scheduledDate && t.status !== 'done'
  ).length;
  const progressPercent = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
  const donePct = totalTasks > 0 ? (doneTasks / totalTasks) * 100 : 0;
  const inProgressPct = totalTasks > 0 ? (inProgressTasksCount / totalTasks) * 100 : 0;
  const blockedPct = totalTasks > 0 ? (blockedTasksCount / totalTasks) * 100 : 0;
  const milestoneInfo = getRelativeDaysInfo(project.nextMilestoneDate, todayIso);
  const projectMilestones = getProjectMilestones(project);
  const extraMilestonesCount = Math.max(
    0,
    projectMilestones.filter((m) => !m.done).length - 1
  );

  const filteredTasks = project.tasks.filter((t) => {
    if (taskFilter === 'active') return t.status !== 'done';
    if (taskFilter === 'blocked') return t.status === 'blocked';
    if (taskFilter === 'unscheduled') return !t.scheduledDate && t.status !== 'done';
    return true;
  });

  const schedulingTasks =
    scheduleListFilter === 'unscheduled'
      ? project.tasks.filter((t) => !t.scheduledDate && t.status !== 'done')
      : project.tasks;

  const isExpanded = visualState === 'expanded';
  const isSibling = visualState === 'sibling';
  const hasBlocker = Boolean(project.keyBlocker.trim()) || blockedTasksCount > 0;
  const isMac = uiStyle === 'macos';
  const isInstrument = uiStyle === 'instrument';
  const isModern = isMac || isInstrument;

  // 2-stage render state so CSS grid-template-rows genuinely animates on BOTH open and close
  const [shouldRenderBody, setShouldRenderBody] = useState(isExpanded);
  const [isVisualOpen, setIsVisualOpen] = useState(false);

  useEffect(() => {
    if (isExpanded) {
      setShouldRenderBody(true);
      let raf2 = 0;
      const raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setIsVisualOpen(true);
        });
      });
      return () => {
        window.cancelAnimationFrame(raf1);
        window.cancelAnimationFrame(raf2);
      };
    }

    setIsVisualOpen(false);
    const timer = window.setTimeout(() => {
      setShouldRenderBody(false);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [isExpanded]);

  // Ensure located task is un-filtered and briefly highlighted when located from SchedulePlane
  useEffect(() => {
    if (!locatedTaskId || !locateNonce) return;
    const match = project.tasks.find((t) => t.id === locatedTaskId);
    if (!match) return;

    if (taskFilter !== 'all') {
      const hiddenByTaskFilter =
        (taskFilter === 'active' && match.status === 'done') ||
        (taskFilter === 'blocked' && match.status !== 'blocked') ||
        (taskFilter === 'unscheduled' && (Boolean(match.scheduledDate) || match.status === 'done'));
      if (hiddenByTaskFilter) {
        setTaskFilter('all');
      }
    }

    if (
      scheduleListFilter === 'unscheduled' &&
      (Boolean(match.scheduledDate) || match.status === 'done')
    ) {
      setScheduleListFilter('all');
    }

    setPulsingTaskId(locatedTaskId);
    const timer = window.setTimeout(() => {
      setPulsingTaskId((prev) => (prev === locatedTaskId ? null : prev));
    }, 1250);
    return () => window.clearTimeout(timer);
  }, [locatedTaskId, locateNonce, project.tasks, taskFilter, scheduleListFilter]);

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

  return (
    <article
      data-project-id={project.id}
      draggable={canDragReorder && !isExpanded}
      onDragStart={canDragReorder && !isExpanded ? onProjectDragStart : undefined}
      onDragOver={canDragReorder ? onProjectDragOver : undefined}
      onDragLeave={canDragReorder ? onProjectDragLeave : undefined}
      onDrop={canDragReorder ? onProjectDrop : undefined}
      onDragEnd={canDragReorder ? onProjectDragEnd : undefined}
      className={`folio-card group relative flex flex-col rounded-xl border transition-[background-color,border-color,box-shadow,opacity] duration-200 ease-out overflow-hidden ${
        dropPosition === 'before'
          ? isModern
            ? 'ring-2 ring-inset ring-neutral-900/20 dark:ring-neutral-200/20 border-t-2 border-t-neutral-900 dark:border-t-neutral-200'
            : 'ring-2 ring-inset ring-neutral-900/25 dark:ring-neutral-100/25 border-t-2 border-t-neutral-900 dark:border-t-neutral-100'
          : dropPosition === 'after'
          ? isModern
            ? 'ring-2 ring-inset ring-neutral-900/20 dark:ring-neutral-200/20 border-b-2 border-b-neutral-900 dark:border-b-neutral-200'
            : 'ring-2 ring-inset ring-neutral-900/25 dark:ring-neutral-100/25 border-b-2 border-b-neutral-900 dark:border-b-neutral-100'
          : ''
      } ${
        isInstrument
          ? isExpanded
            ? 'shrink-0 bg-white/96 dark:bg-[#232327]/96 backdrop-blur-md border-black/[0.11] dark:border-white/[0.15] shadow-[0_10px_28px_-10px_rgba(0,0,0,0.09),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[0_14px_34px_-10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)] z-10'
            : isSibling
            ? `shrink-0 cursor-pointer ${OPTICAL_SWATCH_CLASSES[project.swatchShade]} backdrop-blur-sm border-black/[0.055] dark:border-white/[0.065] opacity-90 hover:opacity-100 hover:bg-white/95 dark:hover:bg-white/[0.085] hover:border-black/[0.11] dark:hover:border-white/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]`
            : isHovered
            ? 'shrink-0 cursor-pointer bg-white/98 dark:bg-white/[0.09] backdrop-blur-md border-black/[0.12] dark:border-white/[0.16] shadow-[0_4px_14px_-5px_rgba(0,0,0,0.07),inset_0_1px_0_rgba(255,255,255,0.95)] dark:shadow-[0_6px_18px_-6px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.08)]'
            : `shrink-0 cursor-pointer ${OPTICAL_SWATCH_CLASSES[project.swatchShade]} backdrop-blur-sm border-black/[0.065] dark:border-white/[0.075] shadow-[0_1px_2px_rgba(0,0,0,0.022),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.055)] hover:border-black/[0.11] dark:hover:border-white/[0.14]`
          : isMac
          ? isExpanded
            ? 'shrink-0 bg-white dark:bg-[#262629] border-neutral-300/90 dark:border-white/[0.14] shadow-[0_8px_24px_-10px_rgba(0,0,0,0.08)] dark:shadow-[0_12px_28px_-10px_rgba(0,0,0,0.5)] z-10'
            : isSibling
            ? 'shrink-0 cursor-pointer bg-white/80 dark:bg-[#222224]/85 border-black/[0.05] dark:border-white/[0.06] opacity-90 hover:opacity-100 hover:bg-white dark:hover:bg-[#28282B] hover:border-black/[0.1] dark:hover:border-white/[0.12]'
            : isHovered
            ? 'shrink-0 cursor-pointer bg-white dark:bg-[#28282B] border-neutral-300/85 dark:border-white/[0.14] shadow-[0_3px_12px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_6px_16px_-6px_rgba(0,0,0,0.42)]'
            : 'shrink-0 cursor-pointer bg-white dark:bg-[#232325] border-black/[0.06] dark:border-white/[0.07] shadow-[0_1px_2px_rgba(0,0,0,0.02)] hover:border-black/[0.11] dark:hover:border-white/[0.13]'
          : isExpanded
          ? 'shrink-0 bg-white dark:bg-[#19191B] border-black/[0.12] dark:border-white/[0.14] shadow-[0_8px_28px_-10px_rgba(0,0,0,0.09)] dark:shadow-[0_12px_32px_-10px_rgba(0,0,0,0.5)] z-10'
          : isSibling
          ? `shrink-0 cursor-pointer ${SWATCH_BG_CLASSES[project.swatchShade]} border-black/[0.055] dark:border-white/[0.065] opacity-90 hover:opacity-100 hover:bg-white dark:hover:bg-[#1F1F23] hover:border-black/[0.13] dark:hover:border-white/[0.15]`
          : `shrink-0 cursor-pointer ${
              isHovered
                ? 'bg-white dark:bg-[#202024] border-black/[0.15] dark:border-white/[0.18] shadow-[0_4px_14px_-6px_rgba(0,0,0,0.08)] dark:shadow-[0_6px_18px_-6px_rgba(0,0,0,0.45)]'
                : `${SWATCH_BG_CLASSES[project.swatchShade]} border-black/[0.065] dark:border-white/[0.07] shadow-[0_1px_2px_rgba(0,0,0,0.025)] hover:border-black/[0.12] dark:hover:border-white/[0.14]`
            }`
      }`}
      onMouseEnter={() => onHoverChange?.(true)}
      onMouseLeave={() => onHoverChange?.(false)}
      onFocus={!isExpanded ? () => onHoverChange?.(true) : undefined}
      onBlur={!isExpanded ? () => onHoverChange?.(false) : undefined}
      onClick={!isExpanded ? onSelect : undefined}
      role={!isExpanded ? 'button' : undefined}
      tabIndex={!isExpanded ? 0 : undefined}
      onKeyDown={
        !isExpanded
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect();
              }
            }
          : undefined
      }
      aria-expanded={isExpanded}
    >
      {/* Unified Continuous Folio Header */}
      <div
        draggable={canDragReorder && isExpanded}
        onDragStart={canDragReorder && isExpanded ? onProjectDragStart : undefined}
        onDragEnd={canDragReorder && isExpanded ? onProjectDragEnd : undefined}
        onClick={isExpanded ? onCollapse : undefined}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onProjectContextMenu(e);
        }}
        title={
          isExpanded
            ? '点击收起 · 拖动标题栏可调整顺序 · 右键更多操作'
            : '点击展开 · 拖拽调整顺序 · 右键更多操作'
        }
        className={`relative flex flex-col select-none ${
          schedulingMode
            ? 'px-3 py-2'
            : compactIndex
            ? 'px-3 py-2.5'
            : 'px-3.5 py-3'
        } ${
          isExpanded
            ? 'shrink-0 cursor-pointer hover:bg-black/[0.015] dark:hover:bg-white/[0.02] transition-colors border-b border-black/[0.06] dark:border-white/[0.07]'
            : ''
        }`}
      >
        {/* Row 1: Continuous Spine Line */}
        <div className="h-[22px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {canDragReorder && (
              <GripVertical
                strokeWidth={1.6}
                className="w-3.5 h-3.5 -ml-1 shrink-0 text-neutral-300 dark:text-neutral-700 opacity-0 group-hover:opacity-100 transition-opacity cursor-grab active:cursor-grabbing"
                aria-hidden="true"
              />
            )}
            <span
              className={`font-mono text-[11px] tracking-tight shrink-0 px-1.5 py-0.5 rounded-md transition-colors ${
                isModern
                  ? isExpanded || isFocused || isHovered
                    ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-semibold'
                    : 'bg-[#F2F2F4] dark:bg-white/[0.07] text-neutral-500 dark:text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-neutral-100'
                  : isExpanded || isFocused || isHovered
                  ? 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] font-semibold'
                  : 'bg-black/[0.045] dark:bg-white/[0.06] text-neutral-500 dark:text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-neutral-100'
              }`}
            >
              {project.code}
            </span>

            <h2
              className={`truncate font-semibold tracking-tight text-neutral-900 dark:text-neutral-100 ${
                schedulingMode || compactIndex ? 'text-xs' : 'text-[13.5px]'
              }`}
            >
              {project.name}
            </h2>

            {!schedulingMode && compactIndex && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-neutral-400 dark:text-neutral-500 truncate">
                <span aria-hidden="true">·</span>
                <span className="truncate">{project.currentStage}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {schedulingMode ? (
              isExpanded ? (
                /* Scheduling Mode Expanded Header Controls: Task Counts + Compact Filter + Quick Actions */
                <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <div className="inline-flex items-center p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-md">
                    <button
                      type="button"
                      onClick={() => setScheduleListFilter('all')}
                      className={`px-1.5 py-0.5 font-mono text-[10px] leading-none rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
                        scheduleListFilter === 'all'
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_1px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      共 {totalTasks}
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleListFilter('unscheduled')}
                      className={`px-1.5 py-0.5 font-mono text-[10px] leading-none rounded-[4px] transition-colors whitespace-nowrap cursor-pointer ${
                        scheduleListFilter === 'unscheduled'
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_1px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      待排 {unscheduledTasksCount}
                    </button>
                  </div>

                  {onOpenBlueprint && (
                    <button
                      type="button"
                      onClick={onOpenBlueprint}
                      title="在右侧展开此项目的平面总图"
                      aria-label="展开项目总图"
                      className={`p-1 rounded-md transition-colors cursor-pointer ${
                        isBlueprintActive
                          ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1]'
                      }`}
                    >
                      <Compass strokeWidth={1.75} className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onOpenNewTask}
                    title="新增详细任务"
                    aria-label="新增详细任务"
                    className="p-1 text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1] rounded-md transition-colors cursor-pointer"
                  >
                    <Plus strokeWidth={1.85} className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={onCollapse}
                    title="收起项目"
                    aria-label="收起项目"
                    className="p-1 text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1] rounded-md transition-colors cursor-pointer"
                  >
                    <ChevronUp strokeWidth={1.85} className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                /* Scheduling Mode Collapsed Card: Crisp Task Count Focus */
                <div className="flex items-center gap-1.5 font-mono text-[11px] whitespace-nowrap">
                  {unscheduledTasksCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.1] text-neutral-800 dark:text-neutral-200 text-[10px] font-medium">
                      待排 {unscheduledTasksCount}
                    </span>
                  )}
                  <span className="text-neutral-400 dark:text-neutral-500 tabular-nums">
                    共 {totalTasks} 项
                  </span>
                </div>
              )
            ) : (
              <>
                {compactIndex ? (
                  <>
                    {hasBlocker &&
                      (isModern ? (
                        <span
                          aria-label="含卡点"
                          className="w-1.5 h-1.5 rounded-full bg-[#C44536] dark:bg-[#DC685A] shrink-0"
                        />
                      ) : (
                        <span className="font-mono text-[10px] font-medium text-[#D93829] dark:text-[#EB5446] whitespace-nowrap">
                          ◆
                        </span>
                      ))}
                    <span
                      className={`font-mono text-[11px] whitespace-nowrap ${
                        milestoneInfo.overdue
                          ? isModern
                            ? 'text-[#C44536] dark:text-[#DC685A] font-medium'
                            : 'text-[#D93829] dark:text-[#EB5446] font-semibold'
                          : milestoneInfo.urgent
                          ? 'text-neutral-800 dark:text-neutral-200 font-medium'
                          : 'text-neutral-400 dark:text-neutral-500'
                      }`}
                    >
                      {milestoneInfo.label}
                    </span>
                    <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {progressPercent}%
                    </span>
                  </>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                    <span className="font-medium text-neutral-700 dark:text-neutral-300">
                      {project.currentStage}
                    </span>
                    <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                      /
                    </span>
                    <span className="font-mono text-[11px] text-neutral-700 dark:text-neutral-300 font-medium">
                      {progressPercent}%
                    </span>
                    <span className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500">
                      ({doneTasks}/{totalTasks})
                    </span>
                  </div>
                )}

                {isExpanded && (
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    {onOpenBlueprint && (
                      <button
                        type="button"
                        onClick={onOpenBlueprint}
                        title="在右侧展开此项目的平面总图（支持图片 / PDF 标注）"
                        className={`inline-flex items-center gap-1 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                          compactIndex ? 'px-2 py-1 text-[11px]' : 'px-2 py-1 text-xs'
                        } ${
                          isBlueprintActive
                            ? isModern
                              ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-medium'
                              : 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112]'
                            : 'bg-black/[0.04] dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.08] dark:hover:bg-white/[0.11] hover:text-neutral-950 dark:hover:text-white'
                        }`}
                      >
                        <Compass strokeWidth={1.7} className="w-3 h-3" />
                        总图
                        {(project.blueprintAnnotations?.length ?? 0) > 0 && (
                          <span className="font-mono text-[10px] opacity-75">
                            {project.blueprintAnnotations!.length}
                          </span>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={openManagePanel}
                      className={`inline-flex items-center gap-1 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        compactIndex ? 'px-2 py-1 text-[11px]' : 'px-2 py-1 text-xs'
                      } ${
                        managingProject
                          ? isModern
                            ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-medium'
                            : 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112]'
                          : 'bg-black/[0.04] dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.08] dark:hover:bg-white/[0.11] hover:text-neutral-950 dark:hover:text-white'
                      }`}
                    >
                      <SlidersHorizontal strokeWidth={1.7} className="w-3 h-3" />
                      管理
                    </button>
                    <button
                      type="button"
                      onClick={onCollapse}
                      title="收起项目"
                      className="inline-flex items-center gap-0.5 px-2 py-1 text-xs bg-black/[0.04] dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.08] dark:hover:bg-white/[0.11] hover:text-neutral-950 dark:hover:text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <ChevronUp strokeWidth={1.8} className="w-3.5 h-3.5" />
                      收起
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Row 2 (Browse Loose Mode Only): Milestone countdown + Key Blocker */}
        {!schedulingMode && !compactIndex && (
          <div className="mt-1.5 h-[18px] pl-7 flex items-center justify-between gap-2 text-xs min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-neutral-400 dark:text-neutral-500 truncate min-w-0">
                <span className="text-neutral-700 dark:text-neutral-300">
                  {project.nextMilestone}
                </span>{' '}
                <span
                  className={`font-mono text-[11px] ${
                    milestoneInfo.overdue
                      ? isModern
                        ? 'text-[#C44536] dark:text-[#DC685A] font-medium'
                        : 'text-[#D93829] dark:text-[#EB5446] font-semibold'
                      : milestoneInfo.urgent
                      ? isModern
                        ? 'text-neutral-800 dark:text-neutral-200 font-medium'
                        : 'text-neutral-700 dark:text-neutral-200 font-medium'
                      : 'text-neutral-400 dark:text-neutral-500'
                  }`}
                >
                  {milestoneInfo.label}
                </span>
                {extraMilestonesCount > 0 && (
                  <span
                    title={`另有 ${extraMilestonesCount} 个后续里程碑节点`}
                    className="ml-1 font-mono text-[10px] text-neutral-400 dark:text-neutral-500"
                  >
                    +{extraMilestonesCount}
                  </span>
                )}
              </span>

              <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700 shrink-0">
                ·
              </span>

              {project.keyBlocker ? (
                <span className="inline-flex items-center gap-1.5 text-neutral-700 dark:text-neutral-200 min-w-0 shrink">
                  {isModern ? (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C44536] dark:bg-[#DC685A] shrink-0" />
                  ) : (
                    <span className="font-mono text-[10px] font-semibold text-[#D93829] dark:text-[#EB5446] shrink-0">
                      ◆
                    </span>
                  )}
                  <span className="truncate font-medium">{project.keyBlocker}</span>
                </span>
              ) : (
                <span className="text-neutral-400 dark:text-neutral-500 whitespace-nowrap shrink-0">
                  推进顺畅
                </span>
              )}
            </div>

            {isExpanded && (
              <span className="hidden sm:inline-flex items-center gap-2 font-mono text-[10px] text-neutral-400 dark:text-neutral-500 shrink-0">
                <span className="text-neutral-800 dark:text-neutral-200">● {doneTasks}</span>
                <span>◐ {inProgressTasksCount}</span>
                {blockedTasksCount > 0 && (
                  <span
                    className={
                      isModern
                        ? 'text-[#C44536] dark:text-[#DC685A] font-medium'
                        : 'text-[#D93829] dark:text-[#EB5446] font-semibold'
                    }
                  >
                    ■ {blockedTasksCount}
                  </span>
                )}
                <span>○ {todoTasksCount}</span>
              </span>
            )}
          </div>
        )}

        {/* 4-State Segmented Progress Bar (Browse Mode Only) */}
        {!schedulingMode && (
          <div
            className="mt-2 pl-7 flex items-center gap-2"
            title={`已完成 ${doneTasks} · 进行中 ${inProgressTasksCount} · 卡点 ${blockedTasksCount} · 待办 ${todoTasksCount}`}
          >
            <div
              className={`relative flex-1 rounded-full bg-black/[0.055] dark:bg-white/[0.08] overflow-hidden flex ${
                isInstrument ? 'h-[3.5px]' : 'h-[3px]'
              }`}
            >
              {donePct > 0 && (
                <span
                  className={`h-full transition-[width] duration-200 ${
                    isModern
                      ? 'bg-[#2C2C2E] dark:bg-[#D4D4D8]'
                      : 'bg-neutral-900 dark:bg-neutral-100'
                  }`}
                  style={{ width: `${donePct}%` }}
                />
              )}
              {inProgressPct > 0 && (
                <span
                  className={`h-full transition-[width] duration-200 ${
                    isModern
                      ? 'bg-[#B4B4BC] dark:bg-[#63636A]'
                      : 'bg-neutral-400 dark:bg-neutral-500'
                  }`}
                  style={{ width: `${inProgressPct}%` }}
                />
              )}
              {blockedPct > 0 && (
                <span
                  className="h-full progress-blocked-hatch transition-[width] duration-200"
                  style={{ width: `${blockedPct}%` }}
                />
              )}
              {isInstrument && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 instrument-gauge-notches"
                />
              )}
            </div>
          </div>
        )}
      </div>

      {/* EXPANDED FRONT FACE — True 0fr ↔ 1fr unfold/fold transition */}
      <div className="folio-expand-grid" data-open={isVisualOpen}>
        <div className="folio-expand-inner flex flex-col">
          {shouldRenderBody && (
            <div className="flex flex-col min-h-0">
              {/* Inline Project Management Drawer (Browse Mode Only) */}
              {!schedulingMode && managingProject && (
                <form
                  onSubmit={handleSaveProjectMeta}
                  className="px-4 py-4 bg-[#F7F7F9] dark:bg-[#141416] border-b border-black/[0.06] dark:border-white/[0.07] space-y-3 shrink-0"
                >
                  <div className="flex items-center justify-between gap-2 select-none">
                    <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                      编辑档案属性
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          onArchiveProject(project.id, !project.archived);
                          setManagingProject(false);
                        }}
                        className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
                      >
                        {project.archived ? (
                          <>
                            <ArchiveRestore strokeWidth={1.7} className="w-3.5 h-3.5" />
                            恢复归档
                          </>
                        ) : (
                          <>
                            <Archive strokeWidth={1.7} className="w-3.5 h-3.5" />
                            归档
                          </>
                        )}
                      </button>

                      {!confirmDelete ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(true)}
                          className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
                        >
                          <Trash2 strokeWidth={1.7} className="w-3.5 h-3.5" />
                          删除
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onDeleteProject(project.id)}
                            className={`px-2.5 py-0.5 text-xs cursor-pointer ${getPrimaryBtnClass(
                              uiStyle
                            )}`}
                          >
                            确认删除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(false)}
                            className="text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
                          >
                            保留
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-neutral-400 mb-1 select-none">
                        编号
                      </label>
                      <input
                        type="text"
                        maxLength={6}
                        value={draftCode}
                        onChange={(e) => setDraftCode(e.target.value)}
                        className={`${INLINE_INPUT_CLASS} font-mono`}
                      />
                    </div>
                    <div className="col-span-1 sm:col-span-2">
                      <label className="block text-[11px] text-neutral-400 mb-1 select-none">
                        项目名称
                      </label>
                      <input
                        type="text"
                        required
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        className={INLINE_INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-neutral-400 mb-1 select-none">
                        负责人
                      </label>
                      <input
                        type="text"
                        value={draftOwner}
                        onChange={(e) => setDraftOwner(e.target.value)}
                        className={INLINE_INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-neutral-400 mb-1 select-none">
                        当前阶段
                      </label>
                      <input
                        type="text"
                        value={draftStage}
                        onChange={(e) => setDraftStage(e.target.value)}
                        className={INLINE_INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-neutral-400 mb-1 select-none">
                        重要卡点（留空表示无卡点）
                      </label>
                      <input
                        type="text"
                        value={draftBlocker}
                        onChange={(e) => setDraftBlocker(e.target.value)}
                        placeholder="描述当前最大阻滞…"
                        className={INLINE_INPUT_CLASS}
                      />
                    </div>
                  </div>

                  {/* Multi-Milestone Nodes Editor */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between select-none">
                      <label className="text-[11px] text-neutral-400">
                        项目里程碑节点（{draftMilestones.length} · 可在右侧日历拖拽改期）
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftMilestones((prev) => [
                            ...prev,
                            {
                              id: `ms-${Date.now()}-${prev.length}`,
                              title: '',
                              date: todayIso,
                              done: false,
                            },
                          ])
                        }
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-md transition-colors cursor-pointer"
                      >
                        <Plus strokeWidth={1.8} className="w-3 h-3" />
                        添加节点
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {draftMilestones.map((ms) => (
                        <div key={ms.id} className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftMilestones((prev) =>
                                prev.map((item) =>
                                  item.id === ms.id ? { ...item, done: !item.done } : item
                                )
                              )
                            }
                            title={ms.done ? '取消完成' : '标记里程碑已达成'}
                            className={`w-3.5 h-3.5 shrink-0 border flex items-center justify-center transition-colors cursor-pointer ${getCheckboxShapeClass(
                              uiStyle
                            )} ${
                              ms.done
                                ? getCheckboxCheckedClass(uiStyle)
                                : 'border-neutral-300 dark:border-neutral-600'
                            }`}
                          >
                            {ms.done && <Check strokeWidth={2.2} className="w-2.5 h-2.5" />}
                          </button>
                          <input
                            type="text"
                            value={ms.title}
                            onChange={(e) =>
                              setDraftMilestones((prev) =>
                                prev.map((item) =>
                                  item.id === ms.id ? { ...item, title: e.target.value } : item
                                )
                              )
                            }
                            placeholder="里程碑名称（如：终稿评审）…"
                            className={`${INLINE_INPUT_CLASS} flex-1 min-w-0 ${
                              ms.done ? 'line-through opacity-60' : ''
                            }`}
                          />
                          <div className="w-[116px] shrink-0">
                            <ArchivalDatePicker
                              value={ms.date}
                              todayIso={todayIso}
                              onChange={(iso) =>
                                setDraftMilestones((prev) =>
                                  prev.map((item) =>
                                    item.id === ms.id ? { ...item, date: iso } : item
                                  )
                                )
                              }
                              ariaLabel="编辑里程碑日期"
                            />
                          </div>
                          {draftMilestones.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setDraftMilestones((prev) =>
                                  prev.filter((item) => item.id !== ms.id)
                                )
                              }
                              aria-label="删除此节点"
                              className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 rounded-md cursor-pointer shrink-0"
                            >
                              <X strokeWidth={1.7} className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1 select-none">
                      纸张灰阶与简述
                    </label>
                    <div className="flex items-center gap-1.5">
                      <div className="inline-flex items-center gap-1 shrink-0 select-none">
                        {([0, 1, 2, 3, 4] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setDraftShade(s)}
                            aria-label={`灰阶 ${s + 1}`}
                            className={`w-5 h-6 border rounded-md cursor-pointer transition-all ${
                              SWATCH_BG_CLASSES[s]
                            } ${
                              draftShade === s
                                ? 'border-neutral-900 dark:border-neutral-100 ring-1 ring-neutral-900/50 dark:ring-neutral-100/50'
                                : 'border-black/[0.1] dark:border-white/[0.12]'
                            }`}
                          />
                        ))}
                      </div>
                      <input
                        type="text"
                        value={draftSummary}
                        onChange={(e) => setDraftSummary(e.target.value)}
                        placeholder="项目简述…"
                        className={`${INLINE_INPUT_CLASS} flex-1 min-w-0`}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-1 select-none">
                    <button
                      type="button"
                      onClick={() => setManagingProject(false)}
                      className="px-3 py-1.5 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 rounded-lg cursor-pointer"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      className={`px-3.5 py-1.5 text-xs font-medium cursor-pointer ${getPrimaryBtnClass(
                        uiStyle
                      )}`}
                    >
                      保存档案
                    </button>
                  </div>
                </form>
              )}

              {/* Workspace Sub-Toolbar — Compressed Single Row (Hidden in Scheduling Mode) */}
              {!schedulingMode && (
                <div className="px-3.5 py-1.5 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2 shrink-0 select-none overflow-x-auto no-scrollbar">
                  {/* Compact List / Board Switch */}
                  <div className="inline-flex items-center p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-lg shrink-0">
                    <button
                      type="button"
                      onClick={() => setBoardMode('list')}
                      title="列表视图"
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-md transition-all whitespace-nowrap cursor-pointer ${
                        boardMode === 'list'
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      <List strokeWidth={1.7} className="w-3 h-3" />
                      列表
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoardMode('board')}
                      title="看板视图"
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-md transition-all whitespace-nowrap cursor-pointer ${
                        boardMode === 'board'
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      <Columns3 strokeWidth={1.7} className="w-3 h-3" />
                      看板
                    </button>
                  </div>

                  {/* Compact Task Filter */}
                  <div className="inline-flex items-center gap-0.5 shrink-0">
                    {(
                      [
                        { key: 'all', label: `全部 ${totalTasks}` },
                        { key: 'active', label: `未完 ${activeTasks.length}` },
                        { key: 'blocked', label: `卡点 ${blockedTasksCount}` },
                        ...(unscheduledTasksCount > 0 || taskFilter === 'unscheduled'
                          ? [{ key: 'unscheduled' as const, label: `待排 ${unscheduledTasksCount}` }]
                          : []),
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setTaskFilter(f.key)}
                        className={`px-1.5 py-0.5 rounded-md transition-colors whitespace-nowrap cursor-pointer font-mono text-[10.5px] ${
                          taskFilter === f.key
                            ? 'bg-black/[0.065] dark:bg-white/[0.11] text-neutral-950 dark:text-white font-medium'
                            : 'text-neutral-400 dark:text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Working Area Content */}
              <div
                className={
                  schedulingMode
                    ? 'flex flex-col'
                    : `${
                        isMultipleExpanded ? 'max-h-[240px]' : 'max-h-[46vh]'
                      } min-h-[120px] overflow-y-auto overflow-x-auto`
                }
              >
                {schedulingMode ? (
                  /* SCHEDULING MODE — Full, Unclipped Task List Focused Purely on Tasks & Dragging */
                  <div className="p-1.5 space-y-0.5">
                    {schedulingTasks.length === 0 ? (
                      <div className="py-5 text-center text-xs text-neutral-400 select-none">
                        {scheduleListFilter === 'unscheduled'
                          ? '该项目所有未完成任务均已排期'
                          : '暂无任务'}
                      </div>
                    ) : (
                      schedulingTasks.map((task) => {
                        const isSelectedTask = task.id === selectedTaskId;
                        const subTotal = task.subtasks?.length ?? 0;
                        const subDone = task.subtasks?.filter((s) => s.done).length ?? 0;
                        const statusMeta =
                          COLUMNS.find((c) => c.status === task.status) ?? COLUMNS[0];
                        const nextStatus =
                          STATUS_ORDER[(STATUS_ORDER.indexOf(task.status) + 1) % STATUS_ORDER.length];

                        return (
                          <div
                            key={task.id}
                            data-task-id={task.id}
                            draggable
                            onClick={() => onSelectTask?.(task.id)}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              onSelectTask?.(task.id);
                              onOpenEditTask(task);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onSelectTask?.(task.id);
                              onTaskContextMenu(e, task);
                            }}
                            onDragStart={(e) => {
                              e.dataTransfer.setData(
                                'application/helix-task',
                                JSON.stringify({ projectId: project.id, taskId: task.id })
                              );
                              if (task.scheduledDate) {
                                e.dataTransfer.setData('application/helix-scheduled', '1');
                              }
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            title={`${task.title}（单击选中，双击编辑）`}
                            className={`group/row px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer active:cursor-grabbing select-none ${
                              pulsingTaskId === task.id ? 'locate-task-pulse' : ''
                            } ${
                              isSelectedTask
                                ? 'bg-black/[0.055] dark:bg-white/[0.09] ring-1 ring-inset ring-black/[0.1] dark:ring-white/[0.14]'
                                : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.045]'
                            }`}
                          >
                            <div className="flex items-center gap-1.5 min-w-0 flex-1">
                              <GripVertical
                                strokeWidth={1.6}
                                className="w-3.5 h-3.5 shrink-0 text-neutral-300 dark:text-neutral-700 group-hover/row:text-neutral-400 dark:group-hover/row:text-neutral-500 transition-colors cursor-grab"
                                aria-hidden="true"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleTaskDone(task.id);
                                }}
                                aria-label={task.status === 'done' ? '标记为待办' : '标记为完成'}
                                className={`w-3.5 h-3.5 shrink-0 border flex items-center justify-center transition-colors cursor-pointer ${getCheckboxShapeClass(
                                  uiStyle
                                )} ${
                                  task.status === 'done'
                                    ? getCheckboxCheckedClass(uiStyle)
                                    : 'border-neutral-300 dark:border-neutral-600 hover:border-neutral-700 dark:hover:border-neutral-300'
                                }`}
                              >
                                {task.status === 'done' && (
                                  <Check strokeWidth={2.2} className="w-2.5 h-2.5" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onMoveTaskStatus(task.id, nextStatus);
                                }}
                                title={`状态：${statusMeta.label}（点击切换）`}
                                aria-label={`状态：${statusMeta.label}`}
                                className={`w-5 h-5 shrink-0 rounded-md flex items-center justify-center font-mono text-[10px] transition-colors cursor-pointer ${
                                  task.status === 'blocked'
                                    ? isModern
                                      ? 'bg-[#C44536]/[0.1] dark:bg-[#DC685A]/[0.16] text-[#C44536] dark:text-[#DC685A]'
                                      : 'bg-[#D93829]/[0.1] dark:bg-[#EB5446]/[0.16] text-[#D93829] dark:text-[#EB5446]'
                                    : 'text-neutral-400 dark:text-neutral-500 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] hover:text-neutral-800 dark:hover:text-neutral-200'
                                }`}
                              >
                                {statusMeta.symbol}
                              </button>

                              <span
                                className={`text-left text-xs leading-snug min-w-0 flex-1 ${
                                  task.status === 'done'
                                    ? 'line-through text-neutral-400 dark:text-neutral-500'
                                    : 'text-neutral-900 dark:text-neutral-100 font-medium'
                                }`}
                              >
                                {task.title}
                              </span>

                              {subTotal > 0 && (
                                <span className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500 shrink-0">
                                  ✓{subDone}/{subTotal}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectTask?.(task.id);
                                  onOpenEditTask(task);
                                }}
                                title="编辑任务"
                                aria-label="编辑任务"
                                className="p-1 rounded-md text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1] opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                              >
                                <Pencil strokeWidth={1.7} className="w-3 h-3" />
                              </button>
                              <PriorityIcon
                                priority={task.priority}
                                size="xs"
                                uiStyle={uiStyle}
                                interactive={Boolean(onCycleTaskPriority)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCycleTaskPriority?.(task.id);
                                }}
                              />
                              <span
                                className={`font-mono text-[11px] whitespace-nowrap text-right ${
                                  task.scheduledDate
                                    ? 'text-neutral-400 dark:text-neutral-500'
                                    : 'px-1.5 py-0.5 rounded bg-black/[0.045] dark:bg-white/[0.07] text-[10px] text-neutral-500 dark:text-neutral-400'
                                }`}
                              >
                                {task.scheduledDate
                                  ? `${formatShortDate(task.scheduledDate)}${
                                      task.startHour !== undefined
                                        ? ` ${formatHourSlot(task.startHour)}`
                                        : ''
                                    }`
                                  : '未排期'}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : boardMode === 'board' ? (
                  <div className="grid grid-cols-4 min-w-[540px] min-h-full divide-x divide-black/[0.05] dark:divide-white/[0.06]">
                    {COLUMNS.map((col) => {
                      const colTasks = filteredTasks.filter((t) => t.status === col.status);
                      const colIdx = STATUS_ORDER.indexOf(col.status);
                      const isColOver = dragOverColumn === col.status;

                      return (
                        <div
                          key={col.status}
                          onDragOver={(e) => {
                            if (!e.dataTransfer.types.includes('application/helix-task')) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverColumn !== col.status) setDragOverColumn(col.status);
                          }}
                          onDragLeave={(e) => {
                            if (
                              e.currentTarget.contains(e.relatedTarget as Node) === false &&
                              dragOverColumn === col.status
                            ) {
                              setDragOverColumn(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            setDragOverColumn(null);
                            const payload = parseDraggedTask(e);
                            if (payload && payload.projectId === project.id) {
                              onMoveTaskStatus(payload.taskId, col.status);
                            }
                          }}
                          className={`flex flex-col min-w-0 p-2.5 transition-colors ${
                            isColOver
                              ? 'bg-black/[0.03] dark:bg-white/[0.04]'
                              : ''
                          }`}
                        >
                          <div className="flex items-center justify-between px-1 pb-2 mb-2 border-b border-black/[0.05] dark:border-white/[0.06] select-none">
                            <span className="text-xs font-medium text-neutral-600 dark:text-neutral-300 flex items-center gap-1.5 whitespace-nowrap">
                              <span className="font-mono text-[10px] text-neutral-400">
                                {col.symbol}
                              </span>
                              {col.label}
                            </span>
                            <span className="font-mono text-[11px] text-neutral-400">
                              {colTasks.length}
                            </span>
                          </div>

                          <div className="space-y-2 flex-1">
                            {colTasks.length === 0 ? (
                              <div className="py-6 text-center text-[11px] text-neutral-400/75 dark:text-neutral-600 select-none">
                                {isColOver ? `松手移入「${col.label}」` : '拖拽至此'}
                              </div>
                            ) : (
                              colTasks.map((task) => {
                                const isSelectedTask = task.id === selectedTaskId;
                                const subTotal = task.subtasks?.length ?? 0;
                                const subDone = task.subtasks?.filter((s) => s.done).length ?? 0;

                                return (
                                  <div
                                    key={task.id}
                                    data-task-id={task.id}
                                    draggable
                                    onClick={() => onSelectTask?.(task.id)}
                                    onDoubleClick={(e) => {
                                      e.stopPropagation();
                                      onSelectTask?.(task.id);
                                      onOpenEditTask(task);
                                    }}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      onSelectTask?.(task.id);
                                      onTaskContextMenu(e, task);
                                    }}
                                    onDragStart={(e) => {
                                      e.dataTransfer.setData(
                                        'application/helix-task',
                                        JSON.stringify({ projectId: project.id, taskId: task.id })
                                      );
                                      if (task.scheduledDate) {
                                        e.dataTransfer.setData('application/helix-scheduled', '1');
                                      }
                                      e.dataTransfer.effectAllowed = 'move';
                                    }}
                                    title={`${task.title}（单击选中，双击编辑）`}
                                    className={`group/task p-2.5 rounded-xl border transition-all cursor-pointer active:cursor-grabbing select-none ${
                                      pulsingTaskId === task.id ? 'locate-task-pulse' : ''
                                    } ${
                                      isSelectedTask
                                        ? 'bg-black/[0.045] dark:bg-white/[0.08] border-neutral-900/35 dark:border-neutral-200/40 shadow-[0_2px_8px_rgba(0,0,0,0.05)]'
                                        : task.status === 'blocked'
                                        ? 'border-dashed border-neutral-400 dark:border-neutral-500 bg-white dark:bg-[#1E1E21]'
                                        : 'border-black/[0.07] dark:border-white/[0.08] bg-white dark:bg-[#1E1E21] shadow-[0_1px_2px_rgba(0,0,0,0.025)] hover:border-black/[0.16] dark:hover:border-white/[0.18]'
                                    }`}
                                  >
                                    <div className="flex items-start gap-2">
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onToggleTaskDone(task.id);
                                        }}
                                        aria-label={
                                          task.status === 'done' ? '标记为待办' : '标记为完成'
                                        }
                                        className={`mt-0.5 w-3.5 h-3.5 shrink-0 border flex items-center justify-center transition-colors cursor-pointer ${getCheckboxShapeClass(
                                          uiStyle
                                        )} ${
                                          task.status === 'done'
                                            ? getCheckboxCheckedClass(uiStyle)
                                            : 'border-neutral-300 dark:border-neutral-600 hover:border-neutral-700 dark:hover:border-neutral-300'
                                        }`}
                                      >
                                        {task.status === 'done' && (
                                          <Check strokeWidth={2.2} className="w-2.5 h-2.5" />
                                        )}
                                      </button>

                                      <span
                                        className={`text-left text-xs leading-snug flex-1 min-w-0 ${
                                          task.status === 'done'
                                            ? 'line-through text-neutral-400 dark:text-neutral-500'
                                            : 'text-neutral-900 dark:text-neutral-100 font-medium'
                                        }`}
                                      >
                                        {task.title}
                                      </span>
                                    </div>

                                    {task.status === 'blocked' && task.blockerNote && (
                                      <p className="mt-1.5 pl-5 text-[11px] leading-snug text-neutral-500 dark:text-neutral-400">
                                        阻滞：{task.blockerNote}
                                      </p>
                                    )}

                                    <div className="mt-2 pl-5 flex items-center justify-between gap-1 text-[11px] text-neutral-400 dark:text-neutral-500">
                                      <div className="flex items-center gap-1.5 truncate font-mono">
                                        <span>{formatShortDate(task.scheduledDate)}</span>
                                        {task.startHour !== undefined && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span>{formatHourSlot(task.startHour)}</span>
                                          </>
                                        )}
                                        {subTotal > 0 && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span>
                                              ✓{subDone}/{subTotal}
                                            </span>
                                          </>
                                        )}
                                        <PriorityIcon
                                          priority={task.priority}
                                          size="xs"
                                          uiStyle={uiStyle}
                                          interactive={Boolean(onCycleTaskPriority)}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onCycleTaskPriority?.(task.id);
                                          }}
                                        />
                                      </div>

                                      <div
                                        className="flex items-center gap-0.5 opacity-0 group-hover/task:opacity-100 focus-within:opacity-100 transition-opacity shrink-0 text-neutral-600 dark:text-neutral-300"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => {
                                            onSelectTask?.(task.id);
                                            onOpenEditTask(task);
                                          }}
                                          className="p-0.5 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
                                          title="编辑任务"
                                          aria-label="编辑任务"
                                        >
                                          <Pencil strokeWidth={1.7} className="w-3 h-3" />
                                        </button>
                                        {colIdx > 0 && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onMoveTaskStatus(task.id, STATUS_ORDER[colIdx - 1])
                                            }
                                            className="p-0.5 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
                                            title={`移至「${COLUMNS[colIdx - 1].label}」`}
                                          >
                                            <ArrowLeft strokeWidth={1.7} className="w-3 h-3" />
                                          </button>
                                        )}
                                        {colIdx < STATUS_ORDER.length - 1 && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onMoveTaskStatus(task.id, STATUS_ORDER[colIdx + 1])
                                            }
                                            className="p-0.5 hover:text-neutral-950 dark:hover:text-white cursor-pointer"
                                            title={`移至「${COLUMNS[colIdx + 1].label}」`}
                                          >
                                            <ArrowRight strokeWidth={1.7} className="w-3 h-3" />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* List View — Airy Modern Rows with Soft Selection */
                  <div className="p-2 space-y-0.5">
                    {filteredTasks.length === 0 ? (
                      <div className="py-12 text-center text-xs text-neutral-400 select-none">
                        当前筛选下暂无任务
                      </div>
                    ) : (
                      filteredTasks.map((task) => {
                        const isSelectedTask = task.id === selectedTaskId;
                        const subTotal = task.subtasks?.length ?? 0;
                        const subDone = task.subtasks?.filter((s) => s.done).length ?? 0;

                        return (
                          <div
                            key={task.id}
                            data-task-id={task.id}
                            draggable
                            onClick={() => onSelectTask?.(task.id)}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              onSelectTask?.(task.id);
                              onOpenEditTask(task);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onSelectTask?.(task.id);
                              onTaskContextMenu(e, task);
                            }}
                            onDragStart={(e) => {
                              e.dataTransfer.setData(
                                'application/helix-task',
                                JSON.stringify({ projectId: project.id, taskId: task.id })
                              );
                              if (task.scheduledDate) {
                                e.dataTransfer.setData('application/helix-scheduled', '1');
                              }
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            title={`${task.title}（单击选中，双击编辑）`}
                            className={`group/row px-2.5 py-2 rounded-lg flex items-center justify-between gap-3 transition-colors cursor-pointer active:cursor-grabbing select-none ${
                              pulsingTaskId === task.id ? 'locate-task-pulse' : ''
                            } ${
                              isSelectedTask
                                ? 'bg-black/[0.055] dark:bg-white/[0.09] ring-1 ring-inset ring-black/[0.1] dark:ring-white/[0.14]'
                                : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.045]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <GripVertical
                                strokeWidth={1.6}
                                className="w-3.5 h-3.5 shrink-0 text-neutral-300 dark:text-neutral-700 group-hover/row:text-neutral-400 dark:group-hover/row:text-neutral-500 transition-colors cursor-grab"
                                aria-hidden="true"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleTaskDone(task.id);
                                }}
                                aria-label={task.status === 'done' ? '标记为待办' : '标记为完成'}
                                className={`w-3.5 h-3.5 shrink-0 border flex items-center justify-center transition-colors cursor-pointer ${getCheckboxShapeClass(
                                  uiStyle
                                )} ${
                                  task.status === 'done'
                                    ? getCheckboxCheckedClass(uiStyle)
                                    : 'border-neutral-300 dark:border-neutral-600 hover:border-neutral-700 dark:hover:border-neutral-300'
                                }`}
                              >
                                {task.status === 'done' && (
                                  <Check strokeWidth={2.2} className="w-2.5 h-2.5" />
                                )}
                              </button>

                              <ArchivalSelect
                                value={task.status}
                                options={STATUS_SELECT_OPTIONS}
                                compact
                                inverted={isSelectedTask}
                                menuMinWidth={112}
                                ariaLabel="切换任务状态"
                                onChange={(nextStatus) => onMoveTaskStatus(task.id, nextStatus)}
                                className="shrink-0"
                              />

                              <span
                                className={`text-left text-xs truncate min-w-0 ${
                                  task.status === 'done'
                                    ? 'line-through text-neutral-400 dark:text-neutral-500'
                                    : 'text-neutral-900 dark:text-neutral-100 font-medium'
                                }`}
                              >
                                {task.title}
                              </span>

                              {subTotal > 0 && (
                                <span className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500 shrink-0">
                                  ✓{subDone}/{subTotal}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 text-xs text-neutral-400 dark:text-neutral-500 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectTask?.(task.id);
                                  onOpenEditTask(task);
                                }}
                                title="编辑任务"
                                aria-label="编辑任务"
                                className="p-1 rounded-md text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.1] opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                              >
                                <Pencil strokeWidth={1.7} className="w-3 h-3" />
                              </button>
                              <PriorityIcon
                                priority={task.priority}
                                size="xs"
                                uiStyle={uiStyle}
                                interactive={Boolean(onCycleTaskPriority)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCycleTaskPriority?.(task.id);
                                }}
                              />
                              <span className="hidden xl:inline w-11 text-right truncate">
                                {task.assignee}
                              </span>
                              <span className="font-mono text-[11px] whitespace-nowrap text-right">
                                {formatShortDate(task.scheduledDate)}
                                {task.startHour !== undefined
                                  ? ` ${formatHourSlot(task.startHour)}`
                                  : ''}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* Dedicated Strictly Left-Aligned, Full-Width Quick-Add Footer */}
              <div
                className={`border-t border-black/[0.06] dark:border-white/[0.07] bg-[#FAFAFB] dark:bg-[#151517] flex items-center gap-2 shrink-0 ${
                  schedulingMode ? 'px-3 py-1.5' : 'px-3.5 py-2'
                }`}
              >
                <form
                  onSubmit={handleQuickAddSubmit}
                  className="flex-1 flex items-center gap-1.5 min-w-0"
                >
                  <Plus
                    strokeWidth={1.75}
                    className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500 shrink-0"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.target.value)}
                    placeholder="快速新增任务，回车提交…"
                    className="w-full min-w-0 py-0.5 text-xs bg-transparent text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none"
                  />
                </form>
                {!schedulingMode && (
                  <button
                    type="button"
                    onClick={onOpenNewTask}
                    title="打开完整任务编辑弹窗"
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-black/[0.05] dark:bg-white/[0.08] text-neutral-700 dark:text-neutral-200 hover:bg-black/[0.09] dark:hover:bg-white/[0.14] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus strokeWidth={1.8} className="w-3 h-3" />
                    新增
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
