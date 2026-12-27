import React, { useState } from 'react';
import { ArrowUpRight, Check, Clock, X } from 'lucide-react';
import { ActiveReminderPopup, UiStyle } from '../types';
import {
  getAccentTextClass,
  getCheckboxCheckedClass,
  getCheckboxShapeClass,
} from '../utils/themeStyles';

interface ReminderPopupStackProps {
  popups: ActiveReminderPopup[];
  uiStyle: UiStyle;
  isCompactLayout?: boolean;
  onCompleteTask: (popup: ActiveReminderPopup) => void;
  onSnooze: (popup: ActiveReminderPopup, mode: '10m' | '30m' | 'tomorrow') => void;
  onLocate: (popup: ActiveReminderPopup) => void;
  onDismiss: (popupId: string) => void;
  onDismissAll: () => void;
}

export const ReminderPopupStack: React.FC<ReminderPopupStackProps> = ({
  popups,
  uiStyle,
  isCompactLayout = false,
  onCompleteTask,
  onSnooze,
  onLocate,
  onDismiss,
  onDismissAll,
}) => {
  const [completingIds, setCompletingIds] = useState<Record<string, boolean>>({});

  if (popups.length === 0) return null;

  const isInstrument = uiStyle === 'instrument';
  const isHelix = uiStyle === 'helix';

  const cardSurfaceClass = isInstrument
    ? 'bg-white/92 dark:bg-[#19191D]/92 backdrop-blur-2xl border border-black/[0.11] dark:border-white/[0.16] rounded-xl shadow-[0_20px_52px_-14px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.92)] dark:shadow-[0_22px_58px_-12px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.1)]'
    : isHelix
    ? 'bg-[#FFFFFF] dark:bg-[#171719] border border-black/[0.16] dark:border-white/[0.16] rounded-lg shadow-[0_20px_48px_-14px_rgba(0,0,0,0.26)] dark:shadow-[0_22px_54px_-12px_rgba(0,0,0,0.78)]'
    : 'bg-white/96 dark:bg-[#1E1E21]/96 backdrop-blur-2xl border border-black/[0.08] dark:border-white/[0.12] rounded-2xl shadow-[0_20px_54px_-14px_rgba(0,0,0,0.22)] dark:shadow-[0_22px_58px_-12px_rgba(0,0,0,0.76)]';

  const visiblePopups = popups.slice(0, 3);
  const overflowCount = popups.length - visiblePopups.length;

  const handleCheckClick = (popup: ActiveReminderPopup) => {
    if (completingIds[popup.id]) return;
    setCompletingIds((prev) => ({ ...prev, [popup.id]: true }));
    window.setTimeout(() => {
      onCompleteTask(popup);
      setCompletingIds((prev) => {
        const next = { ...prev };
        delete next[popup.id];
        return next;
      });
    }, 240);
  };

  return (
    <div
      role="region"
      aria-label="桌面待办提醒弹窗"
      className={`fixed z-[125] flex flex-col gap-2.5 pointer-events-none select-none ${
        isCompactLayout
          ? 'left-3 right-3 sm:left-auto sm:right-4 sm:w-[356px] bottom-[calc(env(safe-area-inset-bottom,0px)+4.75rem)]'
          : 'right-5 bottom-5 w-[364px] max-w-[calc(100vw-32px)]'
      }`}
    >
      {visiblePopups.map((popup) => {
        const isCompleting = Boolean(completingIds[popup.id]);
        const canCheckOff = Boolean(popup.projectId && popup.taskId);
        const kindLabel =
          popup.kind === 'milestone'
            ? '◇ 节点'
            : popup.kind === 'digest'
            ? '今日摘要'
            : popup.kind === 'test'
            ? '弹窗预览'
            : popup.urgent
            ? '■ 重点待办'
            : '待办提醒';

        return (
          <article
            key={popup.id}
            className={`archival-popover pointer-events-auto overflow-hidden transition-all duration-200 ${cardSurfaceClass} ${
              isCompleting ? 'opacity-45 scale-[0.985]' : 'opacity-100 scale-100'
            }`}
          >
            {/* Top Quiet Metadata Strip (Zero-pill archival typography) */}
            <div className="px-4 pt-3 pb-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0 text-[11px] text-neutral-500 dark:text-neutral-400">
                <span
                  className={`font-medium shrink-0 ${
                    popup.urgent || popup.kind === 'milestone'
                      ? getAccentTextClass(uiStyle)
                      : 'text-neutral-600 dark:text-neutral-300'
                  }`}
                >
                  {kindLabel}
                </span>
                {popup.projectName && (
                  <>
                    <span aria-hidden="true" className="opacity-45">
                      ·
                    </span>
                    <span className="truncate">
                      {popup.projectCode ? (
                        <span className="font-mono tabular-nums mr-1 text-neutral-400 dark:text-neutral-500">
                          {popup.projectCode}
                        </span>
                      ) : null}
                      {popup.projectName}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => onDismiss(popup.id)}
                title="关闭此提醒"
                aria-label="关闭提醒"
                className="p-1 -mr-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-md transition-colors cursor-pointer shrink-0"
              >
                <X strokeWidth={1.75} className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Todo Interactive Content Row */}
            <div className="px-4 pb-3 flex items-start gap-3">
              {canCheckOff ? (
                <button
                  type="button"
                  onClick={() => handleCheckClick(popup)}
                  title="勾选完成此任务"
                  aria-label={`标记「${popup.title}」为已完成`}
                  className={`mt-0.5 w-[18px] h-[18px] shrink-0 border flex items-center justify-center transition-all cursor-pointer ${getCheckboxShapeClass(
                    uiStyle
                  )} ${
                    isCompleting
                      ? getCheckboxCheckedClass(uiStyle)
                      : popup.urgent
                      ? 'border-[#C44536] dark:border-[#DC685A] hover:bg-[#C44536]/10'
                      : 'border-neutral-400/90 dark:border-neutral-500 hover:border-neutral-900 dark:hover:border-neutral-200'
                  }`}
                >
                  {isCompleting && <Check strokeWidth={2.4} className="w-3 h-3" />}
                </button>
              ) : (
                <span
                  aria-hidden="true"
                  className={`mt-1 w-4 h-4 shrink-0 flex items-center justify-center font-mono text-xs ${
                    popup.urgent || popup.kind === 'milestone'
                      ? getAccentTextClass(uiStyle)
                      : 'text-neutral-400 dark:text-neutral-500'
                  }`}
                >
                  {popup.kind === 'milestone' ? '◇' : '○'}
                </span>
              )}

              <div className="min-w-0 flex-1">
                <div
                  className={`text-[13.5px] font-semibold tracking-tight leading-snug break-words ${
                    isCompleting
                      ? 'line-through text-neutral-400 dark:text-neutral-500'
                      : 'text-neutral-950 dark:text-neutral-50'
                  }`}
                >
                  {popup.title}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-neutral-500 dark:text-neutral-400">
                  <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] text-neutral-600 dark:text-neutral-300">
                    <Clock strokeWidth={1.65} className="w-3 h-3 opacity-70" />
                    {popup.timeLabel}
                  </span>
                  {popup.subtaskProgress && (
                    <>
                      <span aria-hidden="true" className="opacity-40">
                        ·
                      </span>
                      <span className="font-mono tabular-nums text-[11px]">
                        清单 {popup.subtaskProgress}
                      </span>
                    </>
                  )}
                </div>

                {popup.subtitle && (
                  <p className="mt-1 text-[11.5px] text-neutral-500 dark:text-neutral-400 line-clamp-2 leading-relaxed">
                    {popup.subtitle}
                  </p>
                )}
              </div>
            </div>

            {/* Bottom Hairline Action Strip */}
            <div className="px-3.5 py-2 border-t border-black/[0.06] dark:border-white/[0.07] bg-black/[0.018] dark:bg-white/[0.02] flex items-center justify-between gap-2">
              <div className="flex items-center gap-0.5 text-[11px]">
                <span className="text-neutral-400 dark:text-neutral-500 mr-1 whitespace-nowrap">
                  稍后:
                </span>
                <button
                  type="button"
                  onClick={() => onSnooze(popup, '10m')}
                  className="px-1.5 py-1 rounded-md text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
                >
                  10分钟
                </button>
                <button
                  type="button"
                  onClick={() => onSnooze(popup, '30m')}
                  className="px-1.5 py-1 rounded-md text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
                >
                  30分钟
                </button>
                <button
                  type="button"
                  onClick={() => onSnooze(popup, 'tomorrow')}
                  className="px-1.5 py-1 rounded-md text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  明天
                </button>
              </div>

              <button
                type="button"
                onClick={() => onLocate(popup)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-neutral-900 dark:text-neutral-100 bg-black/[0.055] dark:bg-white/[0.1] hover:bg-black/[0.1] dark:hover:bg-white/[0.16] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>定位</span>
                <ArrowUpRight strokeWidth={1.8} className="w-3 h-3" />
              </button>
            </div>
          </article>
        );
      })}

      {overflowCount > 0 && (
        <div
          className={`pointer-events-auto px-3.5 py-2 flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 ${cardSurfaceClass}`}
        >
          <span className="font-mono tabular-nums">另有 {overflowCount} 条待处理提醒</span>
          <button
            type="button"
            onClick={onDismissAll}
            className="text-neutral-700 dark:text-neutral-200 hover:underline cursor-pointer whitespace-nowrap"
          >
            全部收起
          </button>
        </div>
      )}
    </div>
  );
};
