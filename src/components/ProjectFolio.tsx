import React, { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ArrowRight,
  Check,
  Columns3,
  GripVertical,
  List,
  Plus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { Project, Task, TaskStatus } from '../types';
import { formatHourSlot, formatShortDate } from '../utils/date';
import { ArchivalDatePicker, ArchivalSelect, SelectOption } from './ArchivalControls';

export type FolioVisualState = 'overview' | 'expanded' | 'sibling';

interface ProjectFolioProps {
  project: Project;
  visualState: FolioVisualState;
  todayIso: string;
  isLast?: boolean;
  isHovered?: boolean;
  isFocused?: boolean;
  selectedTaskId?: string | null;
  compactIndex: boolean;
  onSelect: () => void;
  onCollapse: () => void;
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
  onTaskContextMenu: (e: React.MouseEvent, task: Task) => void;
  onProjectContextMenu: (e: React.MouseEvent) => void;
}

// Preserves Helix's signature 5-tone monochrome paper gradation with cleaner modern neutral tints
const SWATCH_BG_CLASSES: Record<Project['swatchShade'], string> = {
  0: 'bg-[#FFFFFF] dark:bg-[#1D1D20]',
  1: 'bg-[#FCFCFB] dark:bg-[#1A1A1D]',
  2: 'bg-[#F8F8F9] dark:bg-[#17171A]',
  3: 'bg-[#F3F3F5] dark:bg-[#151517]',
  4: 'bg-[#EEEEF0] dark:bg-[#131315]',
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
  selectedTaskId = null,
  compactIndex,
  onSelect,
  onCollapse,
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
  onTaskContextMenu,
  onProjectContextMenu,
}) => {
  const [boardMode, setBoardMode] = useState<'board' | 'list'>('list');
  const [taskFilter, setTaskFilter] = useState<'all' | 'active' | 'blocked' | 'unscheduled'>('all');
  const [quickTitle, setQuickTitle] = useState('');
  const [managingProject, setManagingProject] = useState(false);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);

  const [draftCode, setDraftCode] = useState(project.code);
  const [draftName, setDraftName] = useState(project.name);
  const [draftStage, setDraftStage] = useState(project.currentStage);
  const [draftMilestone, setDraftMilestone] = useState(project.nextMilestone);
  const [draftMilestoneDate, setDraftMilestoneDate] = useState(project.nextMilestoneDate);
  const [draftBlocker, setDraftBlocker] = useState(project.keyBlocker);
  const [draftOwner, setDraftOwner] = useState(project.owner);
  const [draftSummary, setDraftSummary] = useState(project.summary);
  const [draftShade, setDraftShade] = useState<Project['swatchShade']>(project.swatchShade);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const openManagePanel = () => {
    setDraftCode(project.code);
    setDraftName(project.name);
    setDraftStage(project.currentStage);
    setDraftMilestone(project.nextMilestone);
    setDraftMilestoneDate(project.nextMilestoneDate);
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
    onUpdateProject({
      ...project,
      code: draftCode.trim() || project.code,
      name: draftName.trim(),
      currentStage: draftStage.trim() || '进行中',
      nextMilestone: draftMilestone.trim() || '待定节点',
      nextMilestoneDate: draftMilestoneDate,
      keyBlocker: draftBlocker.trim(),
      owner: draftOwner.trim() || '未指定',
      summary: draftSummary.trim(),
      swatchShade: draftShade,
    });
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
  const blockedTasks = project.tasks.filter((t) => t.status === 'blocked');
  const blockedTasksCount = blockedTasks.length;
  const activeTasks = project.tasks.filter((t) => t.status !== 'done');
  const unscheduledTasksCount = project.tasks.filter(
    (t) => !t.scheduledDate && t.status !== 'done'
  ).length;
  const progressPercent = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

  const filteredTasks = project.tasks.filter((t) => {
    if (taskFilter === 'active') return t.status !== 'done';
    if (taskFilter === 'blocked') return t.status === 'blocked';
    if (taskFilter === 'unscheduled') return !t.scheduledDate && t.status !== 'done';
    return true;
  });

  const isExpanded = visualState === 'expanded';
  const isOverview = visualState === 'overview';
  const isSibling = visualState === 'sibling';
  const hasBlocker = Boolean(project.keyBlocker.trim()) || blockedTasksCount > 0;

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

  const renderHoverDetail = () => (
    <>
      <div className="h-[16px] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <div
            className="flex items-center gap-1 shrink-0"
            aria-label={`进度 ${doneTasks}/${totalTasks}`}
          >
            {project.tasks.slice(0, 12).map((t) => (
              <span
                key={t.id}
                className={`h-1.5 w-3 rounded-full ${
                  t.status === 'done'
                    ? 'bg-neutral-800 dark:bg-neutral-100'
                    : t.status === 'in_progress'
                    ? 'bg-neutral-400 dark:bg-neutral-400'
                    : t.status === 'blocked'
                    ? 'border border-neutral-800 dark:border-neutral-200 bg-transparent'
                    : 'bg-neutral-200 dark:bg-neutral-700'
                }`}
              />
            ))}
            {totalTasks === 0 && <span className="text-[11px] text-neutral-400">暂无任务</span>}
          </div>
          <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500 truncate">
            {doneTasks}/{totalTasks} · 待推进 {activeTasks.length}
          </span>
        </div>
        <span className="text-[11px] text-neutral-400 dark:text-neutral-500 whitespace-nowrap shrink-0">
          {project.owner}
        </span>
      </div>

      {blockedTasks.length > 0 && blockedTasks[0].blockerNote ? (
        <div className="h-[22px] px-2.5 flex items-center bg-black/[0.035] dark:bg-white/[0.05] rounded-md text-[11px] text-neutral-700 dark:text-neutral-300 truncate">
          <span className="font-mono font-medium text-neutral-900 dark:text-neutral-100 mr-1.5 shrink-0">
            ◆ 卡点
          </span>
          <span className="truncate">{blockedTasks[0].blockerNote}</span>
        </div>
      ) : activeTasks.length > 0 ? (
        <div className="h-[22px] flex items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-300">
          <span className="truncate">
            <span className="font-mono text-[11px] mr-1.5 text-neutral-400">
              {activeTasks[0].status === 'blocked'
                ? '■'
                : activeTasks[0].status === 'in_progress'
                ? '◐'
                : '○'}
            </span>
            {activeTasks[0].title}
          </span>
          <span className="font-mono text-[11px] text-neutral-400 shrink-0">
            {formatShortDate(activeTasks[0].scheduledDate)}
            {activeTasks[0].startHour !== undefined
              ? ` ${formatHourSlot(activeTasks[0].startHour)}`
              : ''}
          </span>
        </div>
      ) : (
        <div className="h-[22px] flex items-center text-[11px] text-neutral-400 dark:text-neutral-500 truncate">
          {project.summary || '全部任务已推进完成'}
        </div>
      )}
    </>
  );

  return (
    <article
      className={`folio-card group relative flex flex-col rounded-xl border transition-[background-color,border-color,box-shadow,opacity] duration-150 overflow-hidden ${
        isExpanded
          ? 'flex-1 min-h-[320px] bg-white dark:bg-[#19191B] border-black/[0.1] dark:border-white/[0.12] shadow-[0_8px_28px_-10px_rgba(0,0,0,0.09)] dark:shadow-[0_12px_32px_-10px_rgba(0,0,0,0.5)] z-10'
          : isSibling
          ? `shrink-0 cursor-pointer ${SWATCH_BG_CLASSES[project.swatchShade]} border-black/[0.05] dark:border-white/[0.06] opacity-80 hover:opacity-100 hover:border-black/[0.12] dark:hover:border-white/[0.14]`
          : `shrink-0 cursor-pointer ${SWATCH_BG_CLASSES[project.swatchShade]} ${
              isHovered
                ? 'border-black/[0.14] dark:border-white/[0.18] shadow-[0_6px_18px_-6px_rgba(0,0,0,0.08)] dark:shadow-[0_8px_22px_-6px_rgba(0,0,0,0.45)]'
                : 'border-black/[0.065] dark:border-white/[0.07] shadow-[0_1px_2px_rgba(0,0,0,0.025)] hover:border-black/[0.12] dark:hover:border-white/[0.14]'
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
        onClick={isExpanded ? onCollapse : undefined}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onProjectContextMenu(e);
        }}
        title={isExpanded ? '点击顶部收起档案 (Esc) · 右键更多操作' : '点击展开 · 右键更多操作'}
        className={`relative flex flex-col select-none ${
          compactIndex ? 'px-3.5 py-2.5' : 'px-4 py-3.5'
        } ${
          isExpanded
            ? 'shrink-0 cursor-pointer hover:bg-black/[0.015] dark:hover:bg-white/[0.02] transition-colors border-b border-black/[0.06] dark:border-white/[0.07]'
            : ''
        }`}
      >
        {/* Row 1: Continuous Spine Line */}
        <div className="h-[22px] flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`font-mono text-[11px] tracking-tight shrink-0 px-1.5 py-0.5 rounded-md transition-colors ${
                isExpanded || isFocused || isHovered
                  ? 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] font-semibold'
                  : 'bg-black/[0.045] dark:bg-white/[0.06] text-neutral-500 dark:text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-neutral-100'
              }`}
            >
              {project.code}
            </span>

            <h2
              className={`truncate font-semibold tracking-tight text-neutral-900 dark:text-neutral-100 ${
                compactIndex ? 'text-xs' : 'text-[14px]'
              }`}
            >
              {project.name}
            </h2>

            {compactIndex && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-neutral-400 dark:text-neutral-500 truncate">
                <span aria-hidden="true">·</span>
                <span className="truncate">{project.currentStage}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {compactIndex ? (
              <>
                {hasBlocker && (
                  <span className="font-mono text-[10px] font-medium text-neutral-900 dark:text-neutral-100 whitespace-nowrap">
                    ◆ 卡点
                  </span>
                )}
                <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500 whitespace-nowrap">
                  {formatShortDate(project.nextMilestoneDate)}
                </span>
                <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500 whitespace-nowrap">
                  {doneTasks}/{totalTasks}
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
                <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
                  {doneTasks}/{totalTasks}
                </span>
              </div>
            )}

            {isExpanded && (
              <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={openManagePanel}
                  className={`inline-flex items-center gap-1.5 rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    compactIndex ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs'
                  } ${
                    managingProject
                      ? 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112]'
                      : 'bg-black/[0.04] dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 hover:bg-black/[0.08] dark:hover:bg-white/[0.11] hover:text-neutral-950 dark:hover:text-white'
                  }`}
                >
                  <SlidersHorizontal strokeWidth={1.7} className="w-3 h-3" />
                  管理
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Row 2 (Loose Mode) */}
        {!compactIndex && (
          <div className="mt-2 h-[18px] pl-8 flex items-center gap-2 text-xs min-w-0">
            <span className="text-neutral-400 dark:text-neutral-500 truncate min-w-0">
              节点{' '}
              <span className="text-neutral-700 dark:text-neutral-300">
                {project.nextMilestone}
              </span>{' '}
              <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
                {formatShortDate(project.nextMilestoneDate)}
              </span>
            </span>

            <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700 shrink-0">
              ·
            </span>

            {project.keyBlocker ? (
              <span className="inline-flex items-center gap-1 text-neutral-800 dark:text-neutral-200 min-w-0 shrink">
                <span className="font-mono text-[10px] font-semibold text-neutral-900 dark:text-neutral-100 shrink-0">
                  ◆
                </span>
                <span className="truncate font-medium">{project.keyBlocker}</span>
              </span>
            ) : (
              <span className="text-neutral-400 dark:text-neutral-500 whitespace-nowrap shrink-0">
                推进顺畅
              </span>
            )}
          </div>
        )}

        {/* Whisper-thin progress meter on expanded header */}
        {isExpanded && totalTasks > 0 && (
          <div
            aria-hidden="true"
            className="absolute left-0 right-0 bottom-0 h-[2px] bg-transparent overflow-hidden"
          >
            <div
              className="h-full bg-neutral-900/25 dark:bg-neutral-100/30 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        )}

        {/* Uniform Downward Hover Preview Drawer (Overview Mode) */}
        {isOverview && (
          <div
            className={`overflow-hidden transition-[height,opacity] duration-150 ease-[cubic-bezier(0.2,0.9,0.3,1)] ${
              isHovered
                ? compactIndex
                  ? 'h-[92px] opacity-100'
                  : 'h-[66px] opacity-100'
                : 'h-0 opacity-0'
            }`}
            aria-hidden={!isHovered}
          >
            <div className="mt-2.5 pt-2.5 pl-8 border-t border-black/[0.06] dark:border-white/[0.07] space-y-1.5">
              {compactIndex && (
                <div className="h-[18px] flex items-center gap-2 text-xs min-w-0">
                  <span className="text-neutral-400 dark:text-neutral-500 truncate min-w-0">
                    节点{' '}
                    <span className="text-neutral-700 dark:text-neutral-300">
                      {project.nextMilestone}
                    </span>{' '}
                    <span className="font-mono text-[11px] text-neutral-400">
                      {formatShortDate(project.nextMilestoneDate)}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-neutral-300 dark:text-neutral-700 shrink-0"
                  >
                    ·
                  </span>
                  {project.keyBlocker ? (
                    <span className="inline-flex items-center gap-1 text-neutral-800 dark:text-neutral-200 min-w-0 shrink">
                      <span className="font-mono text-[10px] font-semibold shrink-0">◆</span>
                      <span className="truncate font-medium">{project.keyBlocker}</span>
                    </span>
                  ) : (
                    <span className="text-neutral-400 dark:text-neutral-500 whitespace-nowrap shrink-0">
                      推进顺畅
                    </span>
                  )}
                </div>
              )}
              {renderHoverDetail()}
            </div>
          </div>
        )}
      </div>

      {/* EXPANDED FRONT FACE */}
      <div className="folio-expand-grid flex-1 min-h-0" data-open={isExpanded}>
        <div className="folio-expand-inner flex flex-col h-full">
          {isExpanded && (
            <div className="flex flex-col flex-1 min-h-0">
              {/* Inline Project Management Drawer */}
              {managingProject && (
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
                            className="px-2.5 py-0.5 text-xs bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] rounded-md cursor-pointer"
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

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                        下一节点
                      </label>
                      <input
                        type="text"
                        value={draftMilestone}
                        onChange={(e) => setDraftMilestone(e.target.value)}
                        className={INLINE_INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-neutral-400 mb-1 select-none">
                        节点日期
                      </label>
                      <ArchivalDatePicker
                        value={draftMilestoneDate}
                        todayIso={todayIso}
                        onChange={setDraftMilestoneDate}
                        ariaLabel="编辑节点日期"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
                      className="px-3.5 py-1.5 text-xs font-medium bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] rounded-lg cursor-pointer"
                    >
                      保存档案
                    </button>
                  </div>
                </form>
              )}

              {/* Workspace Sub-Toolbar — Lifted Thumb Segmented Controls */}
              <div className="px-4 py-2.5 border-b border-black/[0.06] dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2.5 shrink-0 select-none">
                <div className="flex flex-wrap items-center gap-2">
                  {/* List / Board Switch */}
                  <div className="inline-flex items-center p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setBoardMode('list')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-all whitespace-nowrap cursor-pointer ${
                        boardMode === 'list'
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      <List strokeWidth={1.7} className="w-3.5 h-3.5" />
                      列表
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoardMode('board')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-all whitespace-nowrap cursor-pointer ${
                        boardMode === 'board'
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      <Columns3 strokeWidth={1.7} className="w-3.5 h-3.5" />
                      看板
                    </button>
                  </div>

                  {/* Task Filter */}
                  <div className="inline-flex items-center gap-0.5 text-xs">
                    {(
                      [
                        { key: 'all', label: `全部 ${totalTasks}` },
                        { key: 'active', label: `未完成 ${activeTasks.length}` },
                        { key: 'blocked', label: `卡点 ${blockedTasksCount}` },
                        ...(unscheduledTasksCount > 0 || taskFilter === 'unscheduled'
                          ? [{ key: 'unscheduled' as const, label: `未排期 ${unscheduledTasksCount}` }]
                          : []),
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setTaskFilter(f.key)}
                        className={`px-2 py-1 rounded-md transition-colors whitespace-nowrap cursor-pointer font-mono text-[11px] ${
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

                {/* Inline Quick Add + Full Add */}
                <div className="flex items-center gap-1.5 flex-1 justify-end min-w-[200px]">
                  <form onSubmit={handleQuickAddSubmit} className="flex-1 max-w-xs relative">
                    <input
                      type="text"
                      value={quickTitle}
                      onChange={(e) => setQuickTitle(e.target.value)}
                      placeholder="快速新增任务，回车提交…"
                      className="w-full px-2.5 py-1.5 text-xs bg-black/[0.035] dark:bg-white/[0.05] border border-transparent focus:bg-white dark:focus:bg-[#222225] focus:border-black/20 dark:focus:border-white/20 rounded-lg focus:outline-none transition-all"
                    />
                  </form>
                  <button
                    type="button"
                    onClick={onOpenNewTask}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-black/[0.055] dark:bg-white/[0.08] text-neutral-900 dark:text-neutral-100 hover:bg-black/[0.09] dark:hover:bg-white/[0.14] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus strokeWidth={1.8} className="w-3.5 h-3.5" />
                    新增
                  </button>
                </div>
              </div>

              {/* Working Area Content */}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto">
                {boardMode === 'board' ? (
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
                                    draggable
                                    onClick={() => onSelectTask?.(task.id)}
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
                                      e.dataTransfer.effectAllowed = 'move';
                                    }}
                                    className={`group/task p-2.5 rounded-xl border transition-all cursor-grab active:cursor-grabbing select-none ${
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
                                        className={`mt-0.5 w-3.5 h-3.5 shrink-0 border rounded-[4px] flex items-center justify-center transition-colors cursor-pointer ${
                                          task.status === 'done'
                                            ? 'bg-[#18181A] border-[#18181A] text-white dark:bg-[#F4F4F5] dark:border-[#F4F4F5] dark:text-[#111112]'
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
                                          onSelectTask?.(task.id);
                                          onOpenEditTask(task);
                                        }}
                                        className={`text-left text-xs leading-snug flex-1 min-w-0 cursor-pointer hover:underline underline-offset-2 ${
                                          task.status === 'done'
                                            ? 'line-through text-neutral-400 dark:text-neutral-500'
                                            : 'text-neutral-900 dark:text-neutral-100 font-medium'
                                        }`}
                                      >
                                        {task.title}
                                      </button>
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
                                        {task.priority === 'high' && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="font-sans font-medium text-neutral-800 dark:text-neutral-200">
                                              高优
                                            </span>
                                          </>
                                        )}
                                      </div>

                                      <div
                                        className="flex items-center gap-0.5 opacity-0 group-hover/task:opacity-100 focus-within:opacity-100 transition-opacity shrink-0 text-neutral-600 dark:text-neutral-300"
                                        onClick={(e) => e.stopPropagation()}
                                      >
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
                            draggable
                            onClick={() => onSelectTask?.(task.id)}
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
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            className={`group/row px-2.5 py-2 rounded-lg flex items-center justify-between gap-3 transition-colors cursor-grab active:cursor-grabbing select-none ${
                              isSelectedTask
                                ? 'bg-black/[0.055] dark:bg-white/[0.09] ring-1 ring-inset ring-black/[0.1] dark:ring-white/[0.14]'
                                : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.045]'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <GripVertical
                                strokeWidth={1.6}
                                className="w-3.5 h-3.5 shrink-0 text-neutral-300 dark:text-neutral-700 group-hover/row:text-neutral-400 dark:group-hover/row:text-neutral-500 transition-colors"
                                aria-hidden="true"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleTaskDone(task.id);
                                }}
                                aria-label={task.status === 'done' ? '标记为待办' : '标记为完成'}
                                className={`w-3.5 h-3.5 shrink-0 border rounded-[4px] flex items-center justify-center transition-colors cursor-pointer ${
                                  task.status === 'done'
                                    ? 'bg-[#18181A] border-[#18181A] text-white dark:bg-[#F4F4F5] dark:border-[#F4F4F5] dark:text-[#111112]'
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

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectTask?.(task.id);
                                  onOpenEditTask(task);
                                }}
                                className={`text-left text-xs truncate cursor-pointer hover:underline underline-offset-2 min-w-0 ${
                                  task.status === 'done'
                                    ? 'line-through text-neutral-400 dark:text-neutral-500'
                                    : 'text-neutral-900 dark:text-neutral-100 font-medium'
                                }`}
                              >
                                {task.title}
                              </button>

                              {subTotal > 0 && (
                                <span className="font-mono text-[10px] text-neutral-400 dark:text-neutral-500 shrink-0">
                                  ✓{subDone}/{subTotal}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-3 text-xs text-neutral-400 dark:text-neutral-500 shrink-0">
                              {task.priority === 'high' && (
                                <span className="text-[11px] font-medium text-neutral-800 dark:text-neutral-200 whitespace-nowrap">
                                  高优
                                </span>
                              )}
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
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
