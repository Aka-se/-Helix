import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, Search, X } from 'lucide-react';
import { Project, ScheduleViewMode, Task, ThemeMode, UiStyle } from '../types';
import { formatHourSlot, formatShortDate } from '../utils/date';
import {
  getModalFooterClass,
  getModalHeaderClass,
  getModalSurfaceClass,
} from '../utils/themeStyles';

interface CommandPaletteModalProps {
  projects: Project[];
  viewMode: ScheduleViewMode;
  theme: ThemeMode;
  uiStyle: UiStyle;
  compactIndex: boolean;
  schedulingMode: boolean;
  backlogTrayOpen: boolean;
  canUndo: boolean;
  onSelectProject: (projectId: string) => void;
  onSelectTask: (projectId: string, task: Task) => void;
  onNewProject: () => void;
  onNewTask: () => void;
  onSwitchViewMode: (mode: ScheduleViewMode) => void;
  onToggleSchedulingMode: () => void;
  onToggleBacklogTray: () => void;
  onOpenDailyReport: () => void;
  onJumpToday: () => void;
  onCycleTheme: () => void;
  onToggleUiStyle: () => void;
  onToggleCompact: () => void;
  onUndo: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

interface PaletteEntry {
  id: string;
  section: '快捷指令' | '项目档案' | '任务与卡点';
  prefix: string;
  title: string;
  meta?: string;
  shortcut?: string;
  keywords: string;
  run: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  projects,
  viewMode,
  theme,
  uiStyle,
  compactIndex,
  schedulingMode,
  backlogTrayOpen,
  canUndo,
  onSelectProject,
  onSelectTask,
  onNewProject,
  onNewTask,
  onSwitchViewMode,
  onToggleSchedulingMode,
  onToggleBacklogTray,
  onOpenDailyReport,
  onJumpToday,
  onCycleTheme,
  onToggleUiStyle,
  onToggleCompact,
  onUndo,
  onOpenSettings,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const allEntries = useMemo<PaletteEntry[]>(() => {
    const entries: PaletteEntry[] = [];

    for (const p of projects) {
      entries.push({
        id: `proj-${p.id}`,
        section: '项目档案',
        prefix: p.code,
        title: p.name + (p.archived ? '（已归档）' : ''),
        meta: `${p.currentStage} · 节点 ${formatShortDate(p.nextMilestoneDate)}${
          p.keyBlocker ? ' · 含卡点' : ''
        }`,
        keywords: `${p.code} ${p.name} ${p.currentStage} ${p.nextMilestone} ${p.keyBlocker} ${p.owner} ${p.summary}`,
        run: () => {
          onSelectProject(p.id);
          onClose();
        },
      });
    }

    for (const p of projects) {
      for (const t of p.tasks) {
        const statusSymbol =
          t.status === 'done'
            ? '●'
            : t.status === 'blocked'
            ? '■'
            : t.status === 'in_progress'
            ? '◐'
            : '○';
        entries.push({
          id: `task-${p.id}-${t.id}`,
          section: '任务与卡点',
          prefix: `${p.code} ${statusSymbol}`,
          title: t.title,
          meta: `${p.name} · ${t.assignee} · ${formatShortDate(t.scheduledDate)}${
            t.startHour !== undefined ? ` ${formatHourSlot(t.startHour)}` : ''
          }${t.status === 'blocked' ? ' · 卡点' : ''}`,
          keywords: `${p.code} ${p.name} ${t.title} ${t.assignee} ${t.blockerNote ?? ''} ${
            t.notes ?? ''
          } ${t.status === 'blocked' ? '卡点 阻滞 blocked' : ''} ${
            t.scheduledDate === '' ? '未排期' : t.scheduledDate
          }`,
          run: () => {
            onSelectTask(p.id, t);
            onClose();
          },
        });
      }
    }

    const themeLabel = theme === 'light' ? '纸白' : theme === 'dark' ? '碳墨' : '跟随系统';
    const commands: PaletteEntry[] = [
      {
        id: 'cmd-new-task',
        section: '快捷指令',
        prefix: '+',
        title: '新增任务',
        meta: '创建并安排至当前档案或日程',
        shortcut: 'N',
        keywords: '新增 任务 create task add',
        run: () => {
          onClose();
          onNewTask();
        },
      },
      {
        id: 'cmd-new-project',
        section: '快捷指令',
        prefix: '+',
        title: '新建项目档案',
        meta: '建立新的项目卷宗',
        shortcut: '⇧N',
        keywords: '新建 项目 档案 project create',
        run: () => {
          onClose();
          onNewProject();
        },
      },
      ...(viewMode !== 'day'
        ? [
            {
              id: 'cmd-view-day',
              section: '快捷指令' as const,
              prefix: '⇄',
              title: '切换为日视图时间轴',
              meta: '右侧日程平面视图',
              shortcut: 'D',
              keywords: '日视图 日程 day schedule',
              run: () => {
                onSwitchViewMode('day');
                onClose();
              },
            },
          ]
        : []),
      ...(viewMode !== 'week'
        ? [
            {
              id: 'cmd-view-week',
              section: '快捷指令' as const,
              prefix: '⇄',
              title: '切换为周视图矩阵',
              meta: '右侧日程平面视图',
              shortcut: 'W',
              keywords: '周视图 日程 week schedule',
              run: () => {
                onSwitchViewMode('week');
                onClose();
              },
            },
          ]
        : []),
      ...(viewMode !== 'month'
        ? [
            {
              id: 'cmd-view-month',
              section: '快捷指令' as const,
              prefix: '⇄',
              title: '切换为月视图日历',
              meta: '右侧日程平面视图',
              shortcut: 'M',
              keywords: '月视图 日历 month calendar schedule',
              run: () => {
                onSwitchViewMode('month');
                onClose();
              },
            },
          ]
        : []),
      {
        id: 'cmd-scheduling-mode',
        section: '快捷指令',
        prefix: '⊞',
        title: schedulingMode ? '退出排期模式（恢复完整档案视图）' : '进入排期模式（收起基础信息并完整展示任务）',
        meta: '将已展开项目置顶并聚焦任务排期',
        shortcut: 'S',
        keywords: '排期 模式 置顶 任务 scheduling mode pin',
        run: () => {
          onToggleSchedulingMode();
          onClose();
        },
      },
      {
        id: 'cmd-backlog-tray',
        section: '快捷指令',
        prefix: '▤',
        title: backlogTrayOpen ? '收起全局待排任务池' : '展开全局待排任务池',
        meta: '跨项目集中查看未排期任务并拖拽排期',
        shortcut: 'B',
        keywords: '待排 未排期 任务池 backlog tray unscheduled',
        run: () => {
          onToggleBacklogTray();
          onClose();
        },
      },
      {
        id: 'cmd-daily-report',
        section: '快捷指令',
        prefix: '✎',
        title: '导出今日工作日报 / 周报 (Markdown)',
        meta: '一键汇总已完成、进行中、卡点与近期里程碑',
        keywords: '日报 周报 导出 汇总 markdown daily weekly report summary',
        run: () => {
          onClose();
          onOpenDailyReport();
        },
      },
      {
        id: 'cmd-today',
        section: '快捷指令',
        prefix: '◎',
        title: '跳转回今天',
        meta: '定位至当前系统日期',
        shortcut: 'T',
        keywords: '今天 今日 today',
        run: () => {
          onJumpToday();
          onClose();
        },
      },
      {
        id: 'cmd-ui-style',
        section: '快捷指令',
        prefix: '◈',
        title:
          uiStyle === 'macos'
            ? '切换为 Helix 透明仪器风格（光学玻璃 + 去框日程）'
            : uiStyle === 'instrument'
            ? '切换为 Helix 经典档案风格（纸墨灰阶 + 朱砂红）'
            : '切换为 macOS 原生石墨风格（纯白灰阶 + 轻卡片）',
        meta: `当前界面风格：${
          uiStyle === 'macos'
            ? 'macOS 原生石墨'
            : uiStyle === 'instrument'
            ? 'Helix 透明仪器'
            : 'Helix 经典档案'
        }`,
        keywords: '风格 主题 macos helix 透明仪器 仪器 玻璃 原生石墨 石墨 档案 style theme',
        run: () => {
          onToggleUiStyle();
          onClose();
        },
      },
      {
        id: 'cmd-theme',
        section: '快捷指令',
        prefix: '◐',
        title: `切换明暗模式（当前：${themeLabel}）`,
        meta: '浅色 / 深色 / 跟随系统',
        keywords: '主题 暗色 亮色 碳墨 纸白 theme dark light',
        run: () => {
          onCycleTheme();
          onClose();
        },
      },
      {
        id: 'cmd-density',
        section: '快捷指令',
        prefix: '≡',
        title: compactIndex ? '切换为宽松双行档案索引' : '切换为紧凑单行档案索引',
        meta: '调整左侧档案柜密度',
        keywords: '紧凑 宽松 密度 compact density',
        run: () => {
          onToggleCompact();
          onClose();
        },
      },
      ...(canUndo
        ? [
            {
              id: 'cmd-undo',
              section: '快捷指令' as const,
              prefix: '↶',
              title: '撤销上一步操作',
              meta: '恢复上次修改或删除',
              shortcut: '⌘Z',
              keywords: '撤销 undo',
              run: () => {
                onUndo();
                onClose();
              },
            },
          ]
        : []),
      {
        id: 'cmd-settings',
        section: '快捷指令',
        prefix: '⚙',
        title: '打开 Helix 设置与备份',
        meta: '外观、备份导入导出与快捷键说明',
        shortcut: '⌘,',
        keywords: '设置 备份 导出 导入 settings',
        run: () => {
          onClose();
          onOpenSettings();
        },
      },
    ];

    return [...commands, ...entries];
  }, [
    projects,
    viewMode,
    theme,
    uiStyle,
    compactIndex,
    schedulingMode,
    backlogTrayOpen,
    canUndo,
    onSelectProject,
    onSelectTask,
    onNewProject,
    onNewTask,
    onSwitchViewMode,
    onToggleSchedulingMode,
    onToggleBacklogTray,
    onOpenDailyReport,
    onJumpToday,
    onCycleTheme,
    onToggleUiStyle,
    onToggleCompact,
    onUndo,
    onOpenSettings,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      const cmds = allEntries.filter((e) => e.section === '快捷指令');
      const projs = allEntries.filter((e) => e.section === '项目档案');
      const tasks = allEntries.filter((e) => e.section === '任务与卡点').slice(0, 6);
      return [...cmds, ...projs, ...tasks];
    }
    const terms = q.split(/\s+/).filter(Boolean);
    const matched = allEntries.filter((entry) => {
      const hay = `${entry.title} ${entry.meta ?? ''} ${entry.keywords}`.toLowerCase();
      return terms.every((term) => hay.includes(term));
    });
    const rank = (s: PaletteEntry['section']) =>
      s === '项目档案' ? 0 : s === '任务与卡点' ? 1 : 2;
    return matched.sort((a, b) => rank(a.section) - rank(b.section)).slice(0, 24);
  }, [allEntries, query]);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-palette-idx="${activeIndex}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0)
        setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      filtered[activeIndex]?.run();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  };

  let lastSection: string | null = null;

  return (
    <div
      className="modal-backdrop fixed inset-0 z-[90] flex items-start justify-center pt-[12vh] bg-black/28 dark:bg-black/62 p-4"
      onClick={onClose}
    >
      <div
        className={`modal-card w-full max-w-xl text-neutral-900 dark:text-neutral-100 overflow-hidden flex flex-col max-h-[68vh] ${getModalSurfaceClass(
          uiStyle
        )}`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        role="dialog"
        aria-modal="true"
        aria-label="全局搜索与命令面板"
      >
        {/* Search Input Bar */}
        <div
          className={`flex items-center gap-3 px-4 py-3.5 border-b ${getModalHeaderClass(
            uiStyle
          )}`}
        >
          <Search strokeWidth={1.7} className="w-4 h-4 text-neutral-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索项目档案、任务、卡点或输入指令…"
            className="flex-1 bg-transparent text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-md cursor-pointer"
              aria-label="清空搜索"
            >
              <X strokeWidth={1.7} className="w-3.5 h-3.5" />
            </button>
          )}
          <span className="font-mono text-[10px] px-1.5 py-0.5 bg-black/[0.04] dark:bg-white/[0.07] text-neutral-400 rounded-md select-none">
            ESC
          </span>
        </div>

        {/* Results */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-2 select-none">
          {filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-neutral-400 dark:text-neutral-500">
              未找到匹配「{query}」的档案、任务或指令
            </div>
          ) : (
            filtered.map((item, idx) => {
              const showHeader = item.section !== lastSection;
              lastSection = item.section;
              const isActive = idx === activeIndex;
              return (
                <React.Fragment key={item.id}>
                  {showHeader && (
                    <div className="px-2.5 pt-2.5 pb-1 text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                      {item.section}
                    </div>
                  )}
                  <button
                    type="button"
                    data-palette-idx={idx}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={item.run}
                    className={`w-full px-2.5 py-2 text-left rounded-xl flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-black/[0.055] dark:bg-white/[0.09] text-neutral-950 dark:text-white'
                        : 'text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-mono text-[11px] w-8 shrink-0 ${
                          isActive
                            ? 'text-neutral-800 dark:text-neutral-200 font-medium'
                            : 'text-neutral-400 dark:text-neutral-500'
                        }`}
                      >
                        {item.prefix}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-medium truncate">{item.title}</div>
                        {item.meta && (
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                            {item.meta}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {item.shortcut && (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 bg-black/[0.045] dark:bg-white/[0.07] text-neutral-500 dark:text-neutral-400 rounded-md">
                          {item.shortcut}
                        </span>
                      )}
                      {isActive && (
                        <CornerDownLeft
                          strokeWidth={1.7}
                          className="w-3.5 h-3.5 text-neutral-400 dark:text-neutral-500"
                        />
                      )}
                    </div>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div
          className={`px-4 py-2.5 border-t flex items-center justify-between text-[11px] text-neutral-400 dark:text-neutral-500 select-none ${getModalFooterClass(
            uiStyle
          )}`}
        >
          <span className="font-mono">↑↓ 选择 · ↵ 执行 · ESC 关闭</span>
          <span className="font-mono">
            {projects.filter((p) => !p.archived).length} 份活跃档案
          </span>
        </div>
      </div>
    </div>
  );
};
