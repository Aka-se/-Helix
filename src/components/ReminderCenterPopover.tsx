import React, { useEffect, useRef, useState } from 'react';
import { Bell, BellOff, BellRing, Clock, Settings, Volume2, VolumeX } from 'lucide-react';
import { ReminderPreferences, UiStyle, UpcomingReminderItem } from '../types';
import {
  getNotificationPermissionState,
  isInQuietHours,
  requestDesktopNotificationPermission,
} from '../utils/reminders';
import { getAccentTextClass, getModalSurfaceClass } from '../utils/themeStyles';

interface ReminderCenterPopoverProps {
  prefs: ReminderPreferences;
  upcoming: UpcomingReminderItem[];
  activePopupCount: number;
  uiStyle: UiStyle;
  placement?: 'up' | 'down';
  compactButton?: boolean;
  onUpdatePrefs: (next: ReminderPreferences) => void;
  onTriggerTestPopup: () => void;
  onLocateUpcoming: (item: UpcomingReminderItem) => void;
  onOpenSettings: () => void;
  onNotify: (msg: string) => void;
}

export const ReminderCenterPopover: React.FC<ReminderCenterPopoverProps> = ({
  prefs,
  upcoming,
  activePopupCount,
  uiStyle,
  placement = 'up',
  compactButton = false,
  onUpdatePrefs,
  onTriggerTestPopup,
  onLocateUpcoming,
  onOpenSettings,
  onNotify,
}) => {
  const [open, setOpen] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const containerRef = useRef<HTMLDivElement>(null);

  const quietNow = isInQuietHours(prefs);

  useEffect(() => {
    if (!open) return;
    setPermission(getNotificationPermissionState());
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const handleRequestPermission = async () => {
    const result = await requestDesktopNotificationPermission();
    setPermission(result);
    if (result === 'granted') {
      onUpdatePrefs({ ...prefs, enabled: true, desktopNotifications: true });
      onNotify('已开启系统级桌面通知弹窗');
    } else if (result === 'denied') {
      onNotify('浏览器已拦截系统通知，请在浏览器地址栏权限中允许通知（页内待办弹窗仍正常生效）');
    } else {
      onNotify('当前环境不支持系统通知，将自动使用页内待办浮卡提醒');
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title={
          quietNow
            ? '桌面提醒（勿扰中）'
            : prefs.enabled
            ? `桌面提醒（近期 ${upcoming.length} 项）`
            : '桌面提醒（已关闭）'
        }
        aria-label="桌面提醒中心"
        aria-expanded={open}
        className={`relative inline-flex items-center justify-center gap-1 rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
          compactButton ? 'p-1.5' : 'px-2 py-1 text-xs'
        } ${
          open
            ? 'bg-black/[0.08] dark:bg-white/[0.13] text-neutral-950 dark:text-white'
            : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07]'
        }`}
      >
        {quietNow || !prefs.enabled ? (
          <BellOff strokeWidth={1.7} className="w-3.5 h-3.5 opacity-75" />
        ) : activePopupCount > 0 ? (
          <BellRing
            strokeWidth={1.8}
            className={`w-3.5 h-3.5 ${getAccentTextClass(uiStyle)}`}
          />
        ) : (
          <Bell strokeWidth={1.7} className="w-3.5 h-3.5" />
        )}
        {!compactButton && <span>提醒</span>}
        {activePopupCount > 0 && (
          <span className="font-mono text-[10px] tabular-nums text-[#C44536] dark:text-[#DC685A] font-semibold">
            {activePopupCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className={`archival-popover absolute right-0 z-[120] w-[320px] max-w-[calc(100vw-24px)] overflow-hidden text-neutral-900 dark:text-neutral-100 select-none ${
            placement === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'
          } ${getModalSurfaceClass(uiStyle)}`}
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-semibold tracking-tight">桌面提醒</span>
              <span className="text-[11px] text-neutral-400 dark:text-neutral-500">
                {!prefs.enabled ? '已暂停' : quietNow ? '勿扰时段' : `提前 ${prefs.defaultLeadMinutes} 分`}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onUpdatePrefs({ ...prefs, soundEnabled: !prefs.soundEnabled })}
                title={prefs.soundEnabled ? '关闭提示音' : '开启轻柔提示音'}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-md transition-colors cursor-pointer"
              >
                {prefs.soundEnabled ? (
                  <Volume2 strokeWidth={1.7} className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX strokeWidth={1.7} className="w-3.5 h-3.5 opacity-60" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onUpdatePrefs({ ...prefs, dndEnabled: !prefs.dndEnabled })}
                title={prefs.dndEnabled ? '退出勿扰模式' : '开启临时勿扰（汇报/专注不弹窗）'}
                className={`px-2 py-1 text-[11px] rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  prefs.dndEnabled
                    ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-medium'
                    : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                }`}
              >
                {prefs.dndEnabled ? '勿扰中' : '勿扰'}
              </button>
            </div>
          </div>

          {/* Desktop Notification Permission & Test Bar */}
          <div className="px-4 py-2.5 border-b border-black/[0.06] dark:border-white/[0.07] bg-black/[0.018] dark:bg-white/[0.02] flex items-center justify-between gap-2">
            <div className="text-[11px] text-neutral-500 dark:text-neutral-400 min-w-0 truncate">
              {permission === 'granted'
                ? '系统桌面弹窗已授权'
                : permission === 'denied'
                ? '系统通知被拦截 · 使用页内弹窗'
                : permission === 'unsupported'
                ? '仅支持页内浮卡提醒'
                : '尚未开启系统桌面弹窗'}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {permission === 'default' && (
                <button
                  type="button"
                  onClick={() => void handleRequestPermission()}
                  className="px-2 py-1 text-[11px] font-medium bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] rounded-md cursor-pointer whitespace-nowrap"
                >
                  开启桌面通知
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onTriggerTestPopup();
                  setOpen(false);
                }}
                className="px-2 py-1 text-[11px] bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.09] dark:hover:bg-white/[0.14] text-neutral-700 dark:text-neutral-200 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                测试弹窗
              </button>
            </div>
          </div>

          {/* Upcoming Queue */}
          <div className="max-h-60 overflow-y-auto divide-y divide-black/[0.045] dark:divide-white/[0.055]">
            {upcoming.length === 0 ? (
              <div className="px-4 py-6 text-center text-[11.5px] text-neutral-400 dark:text-neutral-500">
                今明两天暂无带时刻的待办或临近节点
              </div>
            ) : (
              upcoming.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onLocateUpcoming(item);
                    setOpen(false);
                  }}
                  className="w-full px-4 py-2.5 text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.045] transition-colors flex items-start justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                      {item.kind === 'milestone' && (
                        <span className={`mr-1 ${getAccentTextClass(uiStyle)}`}>◇</span>
                      )}
                      {item.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-neutral-400 dark:text-neutral-500 truncate">
                      <span className="font-mono tabular-nums mr-1">{item.projectCode}</span>
                      {item.projectName}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`font-mono tabular-nums text-[11px] font-medium ${
                        item.urgent
                          ? getAccentTextClass(uiStyle)
                          : 'text-neutral-700 dark:text-neutral-300'
                      }`}
                    >
                      {item.triggerTimeLabel}
                    </div>
                    <div className="font-mono tabular-nums text-[10px] text-neutral-400 dark:text-neutral-500 inline-flex items-center gap-0.5">
                      <Clock strokeWidth={1.6} className="w-2.5 h-2.5" />
                      {item.eventTimeLabel}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          {/* Footer */}
          <div className="px-4 py-2 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between text-[11px]">
            <span className="text-neutral-400 dark:text-neutral-500 font-mono tabular-nums">
              勿扰时段 {String(prefs.dndStartHour).padStart(2, '0')}:00–
              {String(prefs.dndEndHour).padStart(2, '0')}:00
            </span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
              className="inline-flex items-center gap-1 text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white cursor-pointer whitespace-nowrap"
            >
              <Settings strokeWidth={1.7} className="w-3 h-3" />
              提醒设置
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
