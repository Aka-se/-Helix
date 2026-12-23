import React, { useState } from 'react';
import {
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

export type FolioVisualState = 'overview' | 'expanded' | 'sibling';

interface ProjectFolioProps {
  project: Project;
  visualState: FolioVisualState;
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
  onDeleteProject: (projectId: string) => void;
  onOpenNewTask: () => void;
  onOpenEditTask: (task: Task) => void;
  onQuickAddTask: (title: string) => void;
  onMoveTaskStatus: (taskId: string, nextStatus: TaskStatus) => void;
  onToggleTaskDone: (taskId: string) => void;
}

const SWATCH_BG_CLASSES: Record<Project['swatchShade'], string> = {
  0: 'bg-[#FFFFFF] dark:bg-[#1E1E1D]',
  1: 'bg-[#FAF9F7] dark:bg-[#1A1A19]',
  2: 'bg-[#F5F5F3] dark:bg-[#171716]',
  3: 'bg-[#EFEFED] dark:bg-[#141413]',
  4: 'bg-[#EAEAE7] dark:bg-[#111110]',
};

const COLUMNS: { status: TaskStatus; label: string; symbol: string }[] = [
  { status: 'todo', label: '待办', symbol: '○' },
  { status: 'in_progress', label: '进行中', symbol: '◐' },
  { status: 'blocked', label: '卡点', symbol: '■' },
  { status: 'done', label: '已完成', symbol: '●' },
];

const STATUS_ORDER: TaskStatus[] = ['todo', 'in_progress', 'blocked', 'done'];

export const ProjectFolio: React.FC<ProjectFolioProps> = ({
  project,
  visualState,
  isLast = false,
  isHovered = false,
  isFocused = false,
  selectedTaskId = null,
  compactIndex,
  onSelect,
  onCollapse,
  onHoverChange,
  onSelectTask,
  onUpdateProject,
  onDeleteProject,
  onOpenNewTask,
  onOpenEditTask,
  onQuickAddTask,
  onMoveTaskStatus,
  onToggleTaskDone,
}) => {
  const [boardMode, setBoardMode] = useState<'board' | 'list'>('list');
  const [taskFilter, setTaskFilter] = useState<'all' | 'active' | 'blocked'>('all');
  const [quickTitle, setQuickTitle] = useState('');
  const [managingProject, setManagingProject] = useState(false);

  // Project inline management draft state
  const [draftName, setDraftName] = useState(project.name);
  const [draftStage, setDraftStage] = useState(project.currentStage);
  const [draftMilestone, setDraftMilestone] = useState(project.nextMilestone);
  const [draftMilestoneDate, setDraftMilestoneDate] = useState(project.nextMilestoneDate);
  const [draftBlocker, setDraftBlocker] = useState(project.keyBlocker);
  const [draftOwner, setDraftOwner] = useState(project.owner);
  const [draftSummary, setDraftSummary] = useState(project.summary);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const openManagePanel = () => {
    setDraftName(project.name);
    setDraftStage(project.currentStage);
    setDraftMilestone(project.nextMilestone);
    setDraftMilestoneDate(project.nextMilestoneDate);
    setDraftBlocker(project.keyBlocker);
    setDraftOwner(project.owner);
    setDraftSummary(project.summary);
    setConfirmDelete(false);
    setManagingProject((prev) => !prev);
  };

  const handleSaveProjectMeta = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftName.trim()) return;
    onUpdateProject({
      ...project,
      name: draftName.trim(),
      currentStage: draftStage.trim() || '进行中',
      nextMilestone: draftMilestone.trim() || '待定节点',
      nextMilestoneDate: draftMilestoneDate,
      keyBlocker: draftBlocker.trim(),
      owner: draftOwner.trim() || '未指定',
      summary: draftSummary.trim(),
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

  const filteredTasks = project.tasks.filter((t) => {
    if (taskFilter === 'active') return t.status !== 'done';
    if (taskFilter === 'blocked') return t.status === 'blocked';
    return true;
  });

  const isExpanded = visualState === 'expanded';
  const isOverview = visualState === 'overview';
  const hasBlocker = Boolean(project.keyBlocker.trim()) || blockedTasksCount > 0;

  return (
    <article
      className={`folio-card group relative flex flex-col border-x border-t border-neutral-300 dark:border-neutral-800 ${
        isLast ? 'border-b' : ''
      } ${SWATCH_BG_CLASSES[project.swatchShade]} ${
        isExpanded
          ? 'flex-1 min-h-[320px] border-t-neutral-900 dark:border-t-neutral-200 z-10'
          : `shrink-0 cursor-pointer transition-colors duration-200 ${
              isHovered
                ? 'border-t-neutral-900 dark:border-t-neutral-200 shadow-[inset_0_-1px_0_0_#171717] dark:shadow-[inset_0_-1px_0_0_#e5e5e5]'
                : 'hover:bg-neutral-200/35 dark:hover:bg-neutral-800/35 hover:border-t-neutral-900 dark:hover:border-t-neutral-200'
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
      {/* Unified Continuous Folio Header — Identical design across unselected, expanded, and sibling states */}
      <div
        onClick={isExpanded ? onCollapse : undefined}
        title={isExpanded ? '点击顶部收起档案 (Esc)' : undefined}
        className={`flex flex-col ${
          compactIndex ? 'px-4 py-2.5' : 'px-5 py-4'
        } ${
          isExpanded
            ? 'shrink-0 cursor-pointer hover:bg-neutral-900/[0.02] dark:hover:bg-white/[0.02] transition-colors border-b border-neutral-200 dark:border-neutral-800'
            : ''
        }`}
      >
        {/* Row 1: Continuous Spine Line */}
        <div className="h-[22px] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`font-mono text-xs tracking-tight shrink-0 px-1.5 py-0.5 rounded-[2px] transition-colors ${
                isExpanded || isFocused || isHovered
                  ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-semibold'
                  : 'text-neutral-500 dark:text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-neutral-100'
              }`}
            >
              {project.code}
            </span>

            <h2
              className={`truncate font-semibold tracking-tight text-neutral-900 dark:text-neutral-100 ${
                compactIndex ? 'text-xs' : 'text-[15px]'
              }`}
            >
              {project.name}
            </h2>

            {compactIndex && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400 truncate">
                <span aria-hidden="true">·</span>
                <span className="truncate">{project.currentStage}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {compactIndex ? (
              <>
                {hasBlocker && (
                  <span className="font-mono text-[10px] leading-none px-1.5 py-1 bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 rounded-[2px] whitespace-nowrap">
                    卡点
                  </span>
                )}
                <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                  {formatShortDate(project.nextMilestoneDate)}
                </span>
                <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500 whitespace-nowrap">
                  {doneTasks}/{totalTasks}
                </span>
              </>
            ) : (
              <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400 whitespace-nowrap">
                <span className="font-medium text-neutral-800 dark:text-neutral-200">
                  {project.currentStage}
                </span>
                <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700">
                  /
                </span>
                <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                  {doneTasks}/{totalTasks}
                </span>
              </div>
            )}

            {isExpanded && (
              <div
                className="flex items-center gap-1.5"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={openManagePanel}
                  className={`inline-flex items-center gap-1.5 rounded-[2px] border transition-colors whitespace-nowrap cursor-pointer ${
                    compactIndex ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
                  } ${
                    managingProject
                      ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-neutral-100 dark:text-neutral-950 dark:border-neutral-100'
                      : 'border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-neutral-900 dark:hover:border-neutral-200'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  管理项目
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Row 2 (Loose / 宽松 Mode): Identical across unselected, expanded, and sibling states */}
        {!compactIndex && (
          <div className="mt-2 h-[18px] pl-7 flex items-center gap-2 text-xs min-w-0">
            <span className="text-neutral-500 dark:text-neutral-400 truncate min-w-0">
              节点{' '}
              <span className="text-neutral-800 dark:text-neutral-200">
                {project.nextMilestone}
              </span>{' '}
              <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                ({formatShortDate(project.nextMilestoneDate)})
              </span>
            </span>

            <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700 shrink-0">
              ·
            </span>

            {project.keyBlocker ? (
              <span className="inline-flex items-center gap-1.5 text-neutral-900 dark:text-neutral-100 min-w-0 shrink">
                <span className="font-mono text-[10px] leading-none px-1 py-0.5 bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 rounded-[2px] shrink-0">
                  卡点
                </span>
                <span className="truncate font-medium">{project.keyBlocker}</span>
              </span>
            ) : (
              <span className="text-neutral-400 dark:text-neutral-500 whitespace-nowrap shrink-0">
                无重要卡点
              </span>
            )}
          </div>
        )}

        {/* Uniform Downward Hover Preview Drawer (Overview Mode) */}
        {isOverview && (
          <div
            className={`overflow-hidden transition-[height,opacity] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              isHovered
                ? compactIndex
                  ? 'h-[88px] opacity-100'
                  : 'h-[62px] opacity-100'
                : 'h-0 opacity-0'
            }`}
            aria-hidden={!isHovered}
          >
            {compactIndex ? (
              <div className="mt-2 pt-2 pl-7 border-t border-dashed border-neutral-300 dark:border-neutral-700/80 space-y-1.5">
                <div className="h-[18px] flex items-center gap-2 text-xs min-w-0">
                  <span className="text-neutral-500 dark:text-neutral-400 truncate min-w-0">
                    节点{' '}
                    <span className="text-neutral-800 dark:text-neutral-200">
                      {project.nextMilestone}
                    </span>{' '}
                    <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                      ({formatShortDate(project.nextMilestoneDate)})
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-neutral-300 dark:text-neutral-700 shrink-0">
                    ·
                  </span>
                  {project.keyBlocker ? (
                    <span className="inline-flex items-center gap-1.5 text-neutral-900 dark:text-neutral-100 min-w-0 shrink">
                      <span className="font-mono text-[10px] leading-none px-1 py-0.5 bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 rounded-[2px] shrink-0">
                        卡点
                      </span>
                      <span className="truncate font-medium">{project.keyBlocker}</span>
                    </span>
                  ) : (
                    <span className="text-neutral-400 dark:text-neutral-500 whitespace-nowrap shrink-0">
                      无重要卡点
                    </span>
                  )}
                </div>

                <div className="h-[16px] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="flex items-center gap-1 shrink-0"
                      aria-label={`进度 ${doneTasks}/${totalTasks}`}
                    >
                      {project.tasks.map((t) => (
                        <span
                          key={t.id}
                          className={`h-1.5 w-3 rounded-[1px] ${
                            t.status === 'done'
                              ? 'bg-neutral-900 dark:bg-neutral-100'
                              : t.status === 'in_progress'
                              ? 'bg-neutral-500 dark:bg-neutral-400'
                              : t.status === 'blocked'
                              ? 'border border-neutral-900 dark:border-neutral-200 bg-transparent'
                              : 'bg-neutral-300 dark:bg-neutral-700'
                          }`}
                        />
                      ))}
                      {totalTasks === 0 && (
                        <span className="text-[11px] text-neutral-400">暂无任务</span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      完成 {doneTasks}/{totalTasks} · 待推进 {activeTasks.length}
                    </span>
                  </div>
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap shrink-0">
                    负责人 {project.owner}
                  </span>
                </div>

                {blockedTasks.length > 0 && blockedTasks[0].blockerNote ? (
                  <div className="h-[20px] px-2 flex items-center bg-neutral-900/5 dark:bg-neutral-100/5 border border-neutral-300 dark:border-neutral-700 rounded-[2px] text-[11px] text-neutral-800 dark:text-neutral-200 truncate">
                    <span className="font-mono font-semibold mr-1.5 shrink-0">卡点说明</span>
                    <span className="truncate">{blockedTasks[0].blockerNote}</span>
                  </div>
                ) : activeTasks.length > 0 ? (
                  <div className="h-[20px] flex items-center justify-between gap-2 text-xs text-neutral-700 dark:text-neutral-200">
                    <span className="truncate">
                      <span className="font-mono text-[11px] mr-1.5 text-neutral-500 dark:text-neutral-400">
                        {activeTasks[0].status === 'blocked'
                          ? '■'
                          : activeTasks[0].status === 'in_progress'
                          ? '◐'
                          : '○'}
                      </span>
                      {activeTasks[0].title}
                    </span>
                    <span className="font-mono text-[11px] text-neutral-400 shrink-0">
                      {activeTasks[0].assignee} · {formatShortDate(activeTasks[0].scheduledDate)}
                      {activeTasks[0].startHour !== undefined
                        ? ` ${formatHourSlot(activeTasks[0].startHour)}`
                        : ''}
                    </span>
                  </div>
                ) : (
                  <div className="h-[20px] flex items-center text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    {project.summary || '全部任务已推进完成'}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-2 pt-2 pl-7 border-t border-dashed border-neutral-300 dark:border-neutral-700/80 space-y-1.5">
                <div className="h-[16px] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="flex items-center gap-1 shrink-0"
                      aria-label={`进度 ${doneTasks}/${totalTasks}`}
                    >
                      {project.tasks.map((t) => (
                        <span
                          key={t.id}
                          className={`h-1.5 w-3 rounded-[1px] ${
                            t.status === 'done'
                              ? 'bg-neutral-900 dark:bg-neutral-100'
                              : t.status === 'in_progress'
                              ? 'bg-neutral-500 dark:bg-neutral-400'
                              : t.status === 'blocked'
                              ? 'border border-neutral-900 dark:border-neutral-200 bg-transparent'
                              : 'bg-neutral-300 dark:bg-neutral-700'
                          }`}
                        />
                      ))}
                      {totalTasks === 0 && (
                        <span className="text-[11px] text-neutral-400">暂无任务</span>
                      )}
                    </div>
                    <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      完成 {doneTasks}/{totalTasks} · 待推进 {activeTasks.length}
                    </span>
                  </div>
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400 whitespace-nowrap shrink-0">
                    负责人 {project.owner}
                  </span>
                </div>

                {blockedTasks.length > 0 && blockedTasks[0].blockerNote ? (
                  <div className="h-[20px] px-2 flex items-center bg-neutral-900/5 dark:bg-neutral-100/5 border border-neutral-300 dark:border-neutral-700 rounded-[2px] text-[11px] text-neutral-800 dark:text-neutral-200 truncate">
                    <span className="font-mono font-semibold mr-1.5 shrink-0">卡点说明</span>
                    <span className="truncate">{blockedTasks[0].blockerNote}</span>
                  </div>
                ) : activeTasks.length > 0 ? (
                  <div className="h-[20px] flex items-center justify-between gap-2 text-xs text-neutral-700 dark:text-neutral-200">
                    <span className="truncate">
                      <span className="font-mono text-[11px] mr-1.5 text-neutral-500 dark:text-neutral-400">
                        {activeTasks[0].status === 'blocked'
                          ? '■'
                          : activeTasks[0].status === 'in_progress'
                          ? '◐'
                          : '○'}
                      </span>
                      {activeTasks[0].title}
                    </span>
                    <span className="font-mono text-[11px] text-neutral-400 shrink-0">
                      {activeTasks[0].assignee} · {formatShortDate(activeTasks[0].scheduledDate)}
                      {activeTasks[0].startHour !== undefined
                        ? ` ${formatHourSlot(activeTasks[0].startHour)}`
                        : ''}
                    </span>
                  </div>
                ) : (
                  <div className="h-[20px] flex items-center text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    {project.summary || '全部任务已推进完成'}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* EXPANDED FRONT FACE ("展开正面"): Smoothly unfolds in-place beneath the continuous header */}
      <div className="folio-expand-grid flex-1 min-h-0" data-open={isExpanded}>
        <div className="folio-expand-inner flex flex-col h-full">
          {isExpanded && (
            <div className="flex flex-col flex-1 min-h-0">
              {/* Inline Project Management Drawer */}
              {managingProject && (
                <form
                  onSubmit={handleSaveProjectMeta}
                  className="px-5 py-4 bg-neutral-100/90 dark:bg-neutral-900/90 border-b border-neutral-300 dark:border-neutral-800 space-y-3 shrink-0"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                      编辑项目档案属性
                    </span>
                    <div className="flex items-center gap-2">
                      {!confirmDelete ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(true)}
                          className="inline-flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          删除项目
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onDeleteProject(project.id)}
                          className="px-2 py-0.5 text-xs bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 rounded-[2px] cursor-pointer"
                        >
                          确认删除此档案
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-neutral-500 mb-1">项目名称</label>
                      <input
                        type="text"
                        required
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1B1B1A] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-neutral-500 mb-1">当前阶段</label>
                      <input
                        type="text"
                        value={draftStage}
                        onChange={(e) => setDraftStage(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1B1B1A] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-neutral-500 mb-1">负责人</label>
                      <input
                        type="text"
                        value={draftOwner}
                        onChange={(e) => setDraftOwner(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1B1B1A] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-neutral-500 mb-1">下一节点</label>
                      <input
                        type="text"
                        value={draftMilestone}
                        onChange={(e) => setDraftMilestone(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1B1B1A] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-neutral-500 mb-1">节点日期</label>
                      <input
                        type="date"
                        value={draftMilestoneDate}
                        onChange={(e) => setDraftMilestoneDate(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#1B1B1A] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-neutral-500 mb-1">
                        重要卡点（留空表示无卡点）
                      </label>
                      <input
                        type="text"
                        value={draftBlocker}
                        onChange={(e) => setDraftBlocker(e.target.value)}
                        placeholder="描述当前最大阻滞..."
                        className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1B1B1A] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <input
                      type="text"
                      value={draftSummary}
                      onChange={(e) => setDraftSummary(e.target.value)}
                      placeholder="项目简述..."
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-[#1B1B1A] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setManagingProject(false)}
                        className="px-3 py-1.5 text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        type="submit"
                        className="px-3.5 py-1.5 text-xs font-medium bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 rounded-[2px] cursor-pointer"
                      >
                        保存档案
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Workspace Sub-Toolbar */}
              <div className="px-5 py-2.5 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  {/* List / Board Switch (List default) */}
                  <div className="inline-flex items-center p-0.5 bg-neutral-200/80 dark:bg-neutral-800/80 rounded-[2px]">
                    <button
                      type="button"
                      onClick={() => setBoardMode('list')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-[2px] transition-colors whitespace-nowrap cursor-pointer ${
                        boardMode === 'list'
                          ? 'bg-white dark:bg-[#1C1C1B] text-neutral-900 dark:text-neutral-100 font-medium'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      列表
                    </button>
                    <button
                      type="button"
                      onClick={() => setBoardMode('board')}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-[2px] transition-colors whitespace-nowrap cursor-pointer ${
                        boardMode === 'board'
                          ? 'bg-white dark:bg-[#1C1C1B] text-neutral-900 dark:text-neutral-100 font-medium'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                      }`}
                    >
                      <Columns3 className="w-3.5 h-3.5" />
                      看板
                    </button>
                  </div>

                  {/* Task Filter */}
                  <div className="inline-flex items-center gap-1 text-xs">
                    {(
                      [
                        { key: 'all', label: `全部 ${totalTasks}` },
                        { key: 'active', label: `未完成 ${activeTasks.length}` },
                        { key: 'blocked', label: `卡点 ${blockedTasksCount}` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        onClick={() => setTaskFilter(f.key)}
                        className={`px-2 py-1 rounded-[2px] transition-colors whitespace-nowrap cursor-pointer font-mono text-[11px] ${
                          taskFilter === f.key
                            ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                            : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Inline Quick Add + Full Add */}
                <div className="flex items-center gap-2 flex-1 justify-end min-w-[240px]">
                  <form onSubmit={handleQuickAddSubmit} className="flex-1 max-w-xs relative">
                    <input
                      type="text"
                      value={quickTitle}
                      onChange={(e) => setQuickTitle(e.target.value)}
                      placeholder="快速新增任务，回车提交..."
                      className="w-full px-2.5 py-1 text-xs bg-white/80 dark:bg-[#191918] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
                    />
                  </form>
                  <button
                    type="button"
                    onClick={onOpenNewTask}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-[2px] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    新增任务
                  </button>
                </div>
              </div>

              {/* Working Area Content */}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto">
                {boardMode === 'board' ? (
                  <div className="grid grid-cols-4 min-w-[540px] min-h-full divide-x divide-neutral-200 dark:divide-neutral-800">
                    {COLUMNS.map((col) => {
                      const colTasks = filteredTasks.filter((t) => t.status === col.status);
                      const colIdx = STATUS_ORDER.indexOf(col.status);
                      return (
                        <div key={col.status} className="flex flex-col min-w-0 p-3">
                          <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-neutral-200 dark:border-neutral-800">
                            <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5 whitespace-nowrap">
                              <span className="font-mono text-[11px] text-neutral-500">
                                {col.symbol}
                              </span>
                              {col.label}
                            </span>
                            <span className="font-mono text-[11px] text-neutral-400">
                              {colTasks.length}
                            </span>
                          </div>

                          <div className="space-y-2">
                            {colTasks.length === 0 ? (
                              <div className="py-6 text-center text-[11px] text-neutral-400 dark:text-neutral-600">
                                暂无任务
                              </div>
                            ) : (
                              colTasks.map((task) => {
                                const isSelectedTask = task.id === selectedTaskId;
                                return (
                                <div
                                  key={task.id}
                                  draggable
                                  onClick={() => onSelectTask?.(task.id)}
                                  onDragStart={(e) => {
                                    e.dataTransfer.setData(
                                      'application/helix-task',
                                      JSON.stringify({ projectId: project.id, taskId: task.id })
                                    );
                                    e.dataTransfer.effectAllowed = 'move';
                                  }}
                                  className={`group/task p-2.5 border rounded-[2px] transition-colors cursor-grab active:cursor-grabbing ${
                                    isSelectedTask
                                      ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-neutral-100 dark:text-neutral-950 dark:border-neutral-100'
                                      : task.status === 'blocked'
                                      ? 'border-neutral-900 dark:border-neutral-300 bg-white dark:bg-[#1E1E1D]'
                                      : 'border-neutral-200 dark:border-neutral-800 bg-white/75 dark:bg-[#1A1A19] hover:border-neutral-500 dark:hover:border-neutral-500'
                                  }`}
                                >
                                  <div className="flex items-start gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onToggleTaskDone(task.id);
                                      }}
                                      aria-label={task.status === 'done' ? '标记为待办' : '标记为完成'}
                                      className={`mt-0.5 w-3.5 h-3.5 shrink-0 border rounded-[1px] flex items-center justify-center transition-colors cursor-pointer ${
                                        task.status === 'done'
                                          ? isSelectedTask
                                            ? 'bg-white border-white text-neutral-900 dark:bg-neutral-950 dark:border-neutral-950 dark:text-white'
                                            : 'bg-neutral-900 border-neutral-900 text-white dark:bg-neutral-100 dark:border-neutral-100 dark:text-neutral-950'
                                          : 'border-neutral-400 dark:border-neutral-600 hover:border-neutral-900 dark:hover:border-neutral-200'
                                      }`}
                                    >
                                      {task.status === 'done' && <Check className="w-2.5 h-2.5" />}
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
                                          ? 'line-through opacity-60'
                                          : isSelectedTask
                                          ? 'text-white dark:text-neutral-950 font-medium'
                                          : 'text-neutral-900 dark:text-neutral-100 font-medium'
                                      }`}
                                    >
                                      {task.title}
                                    </button>
                                  </div>

                                  {task.status === 'blocked' && task.blockerNote && (
                                    <p
                                      className={`mt-1.5 pl-5 text-[11px] leading-snug ${
                                        isSelectedTask
                                          ? 'text-neutral-300 dark:text-neutral-700'
                                          : 'text-neutral-600 dark:text-neutral-300'
                                      }`}
                                    >
                                      阻滞：{task.blockerNote}
                                    </p>
                                  )}

                                  <div
                                    className={`mt-2 pl-5 flex items-center justify-between gap-1 text-[11px] ${
                                      isSelectedTask
                                        ? 'text-neutral-300 dark:text-neutral-600'
                                        : 'text-neutral-500 dark:text-neutral-400'
                                    }`}
                                  >
                                    <div className="flex items-center gap-1.5 truncate font-mono">
                                      <span>{formatShortDate(task.scheduledDate)}</span>
                                      {task.startHour !== undefined && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span>{formatHourSlot(task.startHour)}</span>
                                        </>
                                      )}
                                      {task.priority === 'high' && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span
                                            className={`font-sans font-medium ${
                                              isSelectedTask
                                                ? 'text-white dark:text-neutral-950'
                                                : 'text-neutral-900 dark:text-neutral-100'
                                            }`}
                                          >
                                            高优
                                          </span>
                                        </>
                                      )}
                                    </div>

                                    <div
                                      className="flex items-center gap-0.5 opacity-0 group-hover/task:opacity-100 focus-within:opacity-100 transition-opacity shrink-0"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      {colIdx > 0 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onMoveTaskStatus(task.id, STATUS_ORDER[colIdx - 1])
                                          }
                                          className="p-0.5 hover:opacity-100 cursor-pointer"
                                          title={`移至「${COLUMNS[colIdx - 1].label}」`}
                                        >
                                          <ArrowLeft className="w-3 h-3" />
                                        </button>
                                      )}
                                      {colIdx < STATUS_ORDER.length - 1 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            onMoveTaskStatus(task.id, STATUS_ORDER[colIdx + 1])
                                          }
                                          className="p-0.5 hover:opacity-100 cursor-pointer"
                                          title={`移至「${COLUMNS[colIdx + 1].label}」`}
                                        >
                                          <ArrowRight className="w-3 h-3" />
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
                  /* List View */
                  <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {filteredTasks.length === 0 ? (
                      <div className="py-12 text-center text-xs text-neutral-400">
                        当前筛选下暂无任务
                      </div>
                    ) : (
                      filteredTasks.map((task) => {
                        const isSelectedTask = task.id === selectedTaskId;
                        return (
                          <div
                            key={task.id}
                            draggable
                            onClick={() => onSelectTask?.(task.id)}
                            onDragStart={(e) => {
                              e.dataTransfer.setData(
                                'application/helix-task',
                                JSON.stringify({ projectId: project.id, taskId: task.id })
                              );
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            className={`group/row px-5 py-2.5 flex items-center justify-between gap-4 transition-colors cursor-grab active:cursor-grabbing ${
                              isSelectedTask
                                ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                                : 'hover:bg-neutral-100/70 dark:hover:bg-neutral-800/40'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <GripVertical
                                className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                                  isSelectedTask
                                    ? 'text-neutral-400 dark:text-neutral-500'
                                    : 'text-neutral-300 dark:text-neutral-700 group-hover/row:text-neutral-500 dark:group-hover/row:text-neutral-400'
                                }`}
                                aria-hidden="true"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleTaskDone(task.id);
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

                              <select
                                value={task.status}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  onMoveTaskStatus(task.id, e.target.value as TaskStatus)
                                }
                                className={`text-[11px] px-1.5 py-0.5 bg-transparent border rounded-[2px] cursor-pointer shrink-0 ${
                                  isSelectedTask
                                    ? 'border-neutral-600 text-neutral-100 dark:border-neutral-400 dark:text-neutral-900'
                                    : 'border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300'
                                }`}
                              >
                                {COLUMNS.map((c) => (
                                  <option key={c.status} value={c.status}>
                                    {c.label}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectTask?.(task.id);
                                  onOpenEditTask(task);
                                }}
                                className={`text-left text-xs truncate cursor-pointer hover:underline underline-offset-2 ${
                                  task.status === 'done'
                                    ? 'line-through opacity-55'
                                    : isSelectedTask
                                    ? 'text-white dark:text-neutral-950 font-medium'
                                    : 'text-neutral-900 dark:text-neutral-100 font-medium'
                                }`}
                              >
                                {task.title}
                              </button>
                            </div>

                            <div
                              className={`flex items-center gap-4 text-xs shrink-0 ${
                                isSelectedTask
                                  ? 'text-neutral-300 dark:text-neutral-700'
                                  : 'text-neutral-500 dark:text-neutral-400'
                              }`}
                            >
                              {task.priority === 'high' && (
                                <span
                                  className={`text-[11px] font-medium ${
                                    isSelectedTask
                                      ? 'text-white dark:text-neutral-950'
                                      : 'text-neutral-900 dark:text-neutral-100'
                                  }`}
                                >
                                  高优
                                </span>
                              )}
                              <span className="w-12 text-right truncate">{task.assignee}</span>
                              <span className="font-mono text-[11px] w-24 text-right">
                                {formatShortDate(task.scheduledDate)}{' '}
                                {task.startHour !== undefined ? formatHourSlot(task.startHour) : ''}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectTask?.(task.id);
                                  onOpenEditTask(task);
                                }}
                                className={`text-[11px] cursor-pointer ${
                                  isSelectedTask
                                    ? 'text-white dark:text-neutral-950 hover:underline'
                                    : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white'
                                }`}
                              >
                                编辑
                              </button>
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
