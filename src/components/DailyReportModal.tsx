import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, FileText, X } from 'lucide-react';
import { Project, UiStyle } from '../types';
import { addDays, formatChineseDateFull, formatShortDate, getWeekDays } from '../utils/date';
import { getProjectMilestones } from '../utils/milestones';
import {
  getModalFooterClass,
  getModalHeaderClass,
  getModalSurfaceClass,
  getPrimaryBtnClass,
} from '../utils/themeStyles';

interface DailyReportModalProps {
  projects: Project[];
  todayIso: string;
  selectedDate: string;
  uiStyle: UiStyle;
  onCopied?: (label: string) => void;
  onClose: () => void;
}

type ReportScope = 'daily' | 'weekly';

function buildReportMarkdown(
  projects: Project[],
  todayIso: string,
  scope: ReportScope
): string {
  const activeProjects = projects.filter((p) => !p.archived);
  const weekDays = getWeekDays(todayIso);
  const weekSet = new Set(weekDays);
  const tomorrowIso = addDays(todayIso, 1);
  const horizonEnd = addDays(todayIso, 7);

  const completed: string[] = [];
  const inProgress: string[] = [];
  const blockers: string[] = [];
  const nextUp: string[] = [];
  const milestones: string[] = [];

  for (const p of activeProjects) {
    if (p.keyBlocker.trim()) {
      blockers.push(`- **${p.code} ${p.name}**：${p.keyBlocker.trim()}`);
    }

    for (const ms of getProjectMilestones(p)) {
      if (!ms.done && ms.date && ms.date >= todayIso && ms.date <= horizonEnd) {
        milestones.push(`- \`${formatShortDate(ms.date)}\` **${p.code} ${p.name}** — ${ms.title}`);
      }
    }

    for (const t of p.tasks) {
      const prefix = `[${p.code} ${p.name}]`;
      if (t.status === 'done') {
        const matchesDone =
          scope === 'daily'
            ? t.scheduledDate === todayIso
            : Boolean(t.scheduledDate && weekSet.has(t.scheduledDate));
        if (matchesDone) {
          completed.push(`- ${prefix} ${t.title}`);
        }
      } else if (t.status === 'blocked') {
        const note = t.blockerNote?.trim() ? `（${t.blockerNote.trim()}）` : '';
        blockers.push(`- ${prefix} ${t.title}${note}`);
      } else if (t.status === 'in_progress') {
        inProgress.push(`- ${prefix} ${t.title}（${t.assignee}）`);
      }

      if (t.status !== 'done') {
        const matchesNext =
          scope === 'daily'
            ? t.scheduledDate === tomorrowIso
            : Boolean(
                t.scheduledDate &&
                  t.scheduledDate > weekDays[6] &&
                  t.scheduledDate <= addDays(weekDays[6], 7)
              );
        if (matchesNext) {
          const dateTag = scope === 'weekly' ? `\`${formatShortDate(t.scheduledDate)}\` ` : '';
          nextUp.push(`- ${dateTag}${prefix} ${t.title}`);
        }
      }
    }
  }

  const header =
    scope === 'daily'
      ? `# 工作日报 · ${formatChineseDateFull(todayIso)}`
      : `# 工作周报 · ${formatShortDate(weekDays[0])} — ${formatShortDate(weekDays[6])}`;

  const sections: string[] = [header, ''];

  sections.push(scope === 'daily' ? '## 今日已完成' : '## 本周已完成');
  sections.push(completed.length > 0 ? completed.join('\n') : '- 暂无已勾选完成项');
  sections.push('');

  sections.push('## 进行中');
  sections.push(inProgress.length > 0 ? inProgress.join('\n') : '- 暂无进行中任务');
  sections.push('');

  sections.push('## 卡点与风险');
  sections.push(blockers.length > 0 ? blockers.join('\n') : '- 当前无显性卡点，推进顺畅');
  sections.push('');

  sections.push(scope === 'daily' ? '## 明日计划' : '## 下周重点');
  sections.push(nextUp.length > 0 ? nextUp.join('\n') : '- 暂未排期，可从待排任务池补充');

  if (milestones.length > 0) {
    sections.push('');
    sections.push('## 未来 7 天里程碑');
    sections.push(milestones.sort().join('\n'));
  }

  return sections.join('\n');
}

export const DailyReportModal: React.FC<DailyReportModalProps> = ({
  projects,
  todayIso,
  selectedDate,
  uiStyle,
  onCopied,
  onClose,
}) => {
  const [scope, setScope] = useState<ReportScope>('daily');
  const [copied, setCopied] = useState(false);

  const generatedText = useMemo(
    () => buildReportMarkdown(projects, selectedDate || todayIso, scope),
    [projects, selectedDate, todayIso, scope]
  );

  const [draftText, setDraftText] = useState(generatedText);

  useEffect(() => {
    setDraftText(generatedText);
    setCopied(false);
  }, [generatedText]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draftText);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = draftText;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopied(true);
    onCopied?.(scope === 'daily' ? '已复制今日工作日报 (Markdown)' : '已复制本周工作周报 (Markdown)');
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/28 dark:bg-black/62 p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`modal-card w-full max-w-xl max-h-[88dvh] flex flex-col text-neutral-900 dark:text-neutral-100 overflow-hidden ${getModalSurfaceClass(
          uiStyle
        )}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="导出工作日报与周报"
      >
        <div
          className={`flex items-center justify-between px-4 sm:px-5 py-3.5 border-b shrink-0 select-none ${getModalHeaderClass(
            uiStyle
          )}`}
        >
          <div className="flex items-center gap-2.5">
            <FileText strokeWidth={1.7} className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
            <h3 className="text-sm font-semibold tracking-tight">工作简报导出</h3>
            <div className="inline-flex items-center p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-lg ml-1">
              <button
                type="button"
                onClick={() => setScope('daily')}
                className={`px-2.5 py-0.5 text-[11px] rounded-md transition-all cursor-pointer ${
                  scope === 'daily'
                    ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                今日日报
              </button>
              <button
                type="button"
                onClick={() => setScope('weekly')}
                className={`px-2.5 py-0.5 text-[11px] rounded-md transition-all cursor-pointer ${
                  scope === 'weekly'
                    ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                    : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                }`}
              >
                本周周报
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-lg transition-colors cursor-pointer"
            aria-label="关闭"
          >
            <X strokeWidth={1.7} className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 p-4 flex flex-col">
          <div className="mb-2 flex items-center justify-between text-[11px] text-neutral-400 dark:text-neutral-500 select-none">
            <span>自动汇总已完成、进行中、卡点与里程碑，可直接微调后复制</span>
            <span className="font-mono">Markdown</span>
          </div>
          <textarea
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            rows={14}
            className="flex-1 min-h-[260px] w-full p-3.5 font-mono text-xs leading-relaxed bg-black/[0.025] dark:bg-white/[0.04] border border-black/[0.06] dark:border-white/[0.08] focus:border-black/25 dark:focus:border-white/25 rounded-xl focus:outline-none resize-none text-neutral-800 dark:text-neutral-200"
          />
        </div>

        <div
          className={`flex items-center justify-between px-5 py-3 border-t shrink-0 select-none ${getModalFooterClass(
            uiStyle
          )}`}
        >
          <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
            基准日期：{selectedDate || todayIso}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
            >
              关闭
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer ${getPrimaryBtnClass(
                uiStyle
              )}`}
            >
              {copied ? (
                <>
                  <Check strokeWidth={2} className="w-3.5 h-3.5" />
                  已复制
                </>
              ) : (
                <>
                  <Copy strokeWidth={1.7} className="w-3.5 h-3.5" />
                  复制 Markdown
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
