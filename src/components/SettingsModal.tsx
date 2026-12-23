import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { AppSettings } from '../types';

interface SettingsModalProps {
  settings: AppSettings;
  onUpdateSettings: (next: AppSettings) => void;
  onResetDemoData: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdateSettings,
  onResetDemoData,
  onClose,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#FAFAF9] dark:bg-[#161615] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-[2px]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Helix 工作台设置"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800">
          <h3 className="text-sm font-semibold tracking-tight">Helix 设置</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Theme */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium">单色纸墨主题</div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                切换白纸索引或深碳墨面
              </div>
            </div>
            <div className="inline-flex p-0.5 bg-neutral-200/80 dark:bg-neutral-800 rounded-[2px]">
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, theme: 'light' })}
                className={`px-3 py-1 text-xs rounded-[2px] cursor-pointer ${
                  settings.theme === 'light'
                    ? 'bg-neutral-900 text-white font-medium'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                纸白
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, theme: 'dark' })}
                className={`px-3 py-1 text-xs rounded-[2px] cursor-pointer ${
                  settings.theme === 'dark'
                    ? 'bg-neutral-100 text-neutral-950 font-medium'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                碳墨
              </button>
            </div>
          </div>

          {/* Index Density */}
          <div className="flex items-center justify-between gap-4 pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <div>
              <div className="text-xs font-medium">档案索引密度</div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                统一切换宽松双行档案与紧凑小标题列表
              </div>
            </div>
            <div className="inline-flex p-0.5 bg-neutral-200/80 dark:bg-neutral-800 rounded-[2px]">
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, compactIndex: false })}
                className={`px-3 py-1 text-xs rounded-[2px] cursor-pointer ${
                  !settings.compactIndex
                    ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-medium'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                宽松
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, compactIndex: true })}
                className={`px-3 py-1 text-xs rounded-[2px] cursor-pointer ${
                  settings.compactIndex
                    ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-medium'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                紧凑
              </button>
            </div>
          </div>

          {/* Default Schedule View */}
          <div className="flex items-center justify-between gap-4 pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <div>
              <div className="text-xs font-medium">默认日程平面视图</div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                启动工作区时右侧的默认排列粒度
              </div>
            </div>
            <div className="inline-flex p-0.5 bg-neutral-200/80 dark:bg-neutral-800 rounded-[2px]">
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, defaultScheduleView: 'day' })}
                className={`px-3 py-1 text-xs rounded-[2px] cursor-pointer ${
                  settings.defaultScheduleView === 'day'
                    ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-medium'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                日视图
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, defaultScheduleView: 'week' })}
                className={`px-3 py-1 text-xs rounded-[2px] cursor-pointer ${
                  settings.defaultScheduleView === 'week'
                    ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 font-medium'
                    : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                周视图
              </button>
            </div>
          </div>

          {/* Reset Demo Data */}
          <div className="flex items-center justify-between gap-4 pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <div>
              <div className="text-xs font-medium">恢复初始示例档案</div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                清除本地更改，恢复 5 份示例项目
              </div>
            </div>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-neutral-300 dark:border-neutral-700 hover:border-neutral-900 dark:hover:border-neutral-200 rounded-[2px] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                重置数据
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onResetDemoData();
                  setConfirmReset(false);
                  onClose();
                }}
                className="px-3 py-1.5 text-xs font-medium bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 rounded-[2px] cursor-pointer"
              >
                确认恢复
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
