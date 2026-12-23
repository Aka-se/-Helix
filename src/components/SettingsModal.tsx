import React, { useRef, useState } from 'react';
import { Download, RotateCcw, Upload, X } from 'lucide-react';
import { AppSettings, Project, ThemeMode } from '../types';

interface SettingsModalProps {
  settings: AppSettings;
  projects: Project[];
  onUpdateSettings: (next: AppSettings) => void;
  onImportProjects: (imported: Project[]) => void;
  onResetDemoData: () => void;
  onClose: () => void;
}

const SHORTCUTS: { keys: string; desc: string }[] = [
  { keys: '⌘K', desc: '全局搜索与命令面板' },
  { keys: '⌘Z / ⇧⌘Z', desc: '撤销 / 重做上一步' },
  { keys: 'N / ⇧N', desc: '新增任务 / 新建档案' },
  { keys: 'D / W', desc: '切换日视图 / 周视图' },
  { keys: 'T', desc: '日程平面回到今天' },
  { keys: '[ / ]', desc: '切换前一天或上一周' },
  { keys: '1 – 9', desc: '展开对应序号档案' },
  { keys: 'ESC', desc: '关闭弹窗或收起档案' },
];

const THEME_CARDS: { key: ThemeMode; label: string; desc: string }[] = [
  { key: 'light', label: '纸白', desc: '明亮素纸' },
  { key: 'dark', label: '碳墨', desc: '深炭专注' },
  { key: 'system', label: '跟随系统', desc: '自动切换' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  projects,
  onUpdateSettings,
  onImportProjects,
  onResetDemoData,
  onClose,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExportJson = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      projects,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `helix-archive-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const list = Array.isArray(parsed) ? parsed : parsed?.projects;
        if (!Array.isArray(list) || list.length === 0 || !list[0]?.id || !list[0]?.name) {
          setImportFeedback('文件格式不匹配 Helix 档案备份');
          return;
        }
        onImportProjects(list);
        setImportFeedback(`已导入 ${list.length} 份项目档案`);
      } catch {
        setImportFeedback('无法解析 JSON 备份文件');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/28 dark:bg-black/62 p-4"
      onClick={onClose}
    >
      <div
        className="modal-card w-full max-w-lg max-h-[88vh] flex flex-col bg-[#FAFAFB] dark:bg-[#161618] border border-black/[0.08] dark:border-white/[0.1] text-neutral-900 dark:text-neutral-100 rounded-2xl shadow-[0_24px_60px_-14px_rgba(0,0,0,0.2)] dark:shadow-[0_24px_64px_-12px_rgba(0,0,0,0.75)] overflow-hidden select-none"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Helix 工作台设置"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.07] bg-white dark:bg-[#19191B] shrink-0">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-semibold tracking-tight">偏好设置</h3>
            <span className="font-mono text-[10px] px-1.5 py-0.5 bg-black/[0.04] dark:bg-white/[0.07] text-neutral-400 rounded-md">
              ⌘,
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-lg cursor-pointer transition-colors"
            aria-label="关闭"
          >
            <X strokeWidth={1.7} className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Tactile Visual Theme Preview Selector */}
          <div>
            <div className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-2.5 px-0.5">
              单色纸墨外观
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {THEME_CARDS.map((card) => {
                const isSelected = settings.theme === card.key;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, theme: card.key })}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-[#202023] border-neutral-900 dark:border-neutral-200 shadow-[0_2px_10px_rgba(0,0,0,0.06)]'
                        : 'bg-black/[0.025] dark:bg-white/[0.035] border-transparent hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {/* Miniature archival sheet preview */}
                    <div className="h-11 rounded-lg overflow-hidden border border-black/[0.08] dark:border-white/[0.08] mb-2 flex">
                      {card.key === 'light' && (
                        <div className="flex-1 bg-[#FFFFFF] p-2 flex flex-col justify-between">
                          <div className="flex items-center gap-1">
                            <span className="w-3 h-1.5 rounded-[2px] bg-neutral-900" />
                            <span className="w-8 h-1 rounded-full bg-neutral-300" />
                          </div>
                          <div className="space-y-1">
                            <div className="w-full h-1 rounded-full bg-neutral-200" />
                            <div className="w-2/3 h-1 rounded-full bg-neutral-100" />
                          </div>
                        </div>
                      )}
                      {card.key === 'dark' && (
                        <div className="flex-1 bg-[#161618] p-2 flex flex-col justify-between">
                          <div className="flex items-center gap-1">
                            <span className="w-3 h-1.5 rounded-[2px] bg-neutral-100" />
                            <span className="w-8 h-1 rounded-full bg-neutral-600" />
                          </div>
                          <div className="space-y-1">
                            <div className="w-full h-1 rounded-full bg-neutral-700" />
                            <div className="w-2/3 h-1 rounded-full bg-neutral-800" />
                          </div>
                        </div>
                      )}
                      {card.key === 'system' && (
                        <>
                          <div className="flex-1 bg-[#FFFFFF] p-1.5 flex flex-col justify-between">
                            <span className="w-3 h-1.5 rounded-[2px] bg-neutral-900" />
                            <div className="w-full h-1 rounded-full bg-neutral-200" />
                          </div>
                          <div className="flex-1 bg-[#161618] p-1.5 flex flex-col justify-between">
                            <span className="w-3 h-1.5 rounded-[2px] bg-neutral-100" />
                            <div className="w-full h-1 rounded-full bg-neutral-700" />
                          </div>
                        </>
                      )}
                    </div>
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                      {card.label}
                    </div>
                    <div className="text-[11px] text-neutral-400 dark:text-neutral-500">
                      {card.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Grouped Workspace Controls */}
          <div>
            <div className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-2 px-0.5">
              工作区布局
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.07] divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {/* Index Density */}
              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium">档案索引密度</div>
                  <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                    切换宽松双行档案与紧凑单行索引
                  </div>
                </div>
                <div className="inline-flex p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, compactIndex: false })}
                    className={`px-3 py-1 text-xs rounded-md transition-all cursor-pointer whitespace-nowrap ${
                      !settings.compactIndex
                        ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    宽松
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, compactIndex: true })}
                    className={`px-3 py-1 text-xs rounded-md transition-all cursor-pointer whitespace-nowrap ${
                      settings.compactIndex
                        ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    紧凑
                  </button>
                </div>
              </div>

              {/* Default Schedule View */}
              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium">默认日程视图</div>
                  <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                    启动工作区时右侧的默认时间粒度
                  </div>
                </div>
                <div className="inline-flex p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-lg shrink-0">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, defaultScheduleView: 'day' })}
                    className={`px-3 py-1 text-xs rounded-md transition-all cursor-pointer whitespace-nowrap ${
                      settings.defaultScheduleView === 'day'
                        ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    日视图
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, defaultScheduleView: 'week' })}
                    className={`px-3 py-1 text-xs rounded-md transition-all cursor-pointer whitespace-nowrap ${
                      settings.defaultScheduleView === 'week'
                        ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    周视图
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Data & Backup Group */}
          <div>
            <div className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-2 px-0.5">
              本地档案数据
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.07] divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              <div className="px-4 py-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium">档案备份与恢复</div>
                    <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                      导出或导入完整 JSON 档案卷宗
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleExportJson}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-black/[0.04] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <Download strokeWidth={1.7} className="w-3.5 h-3.5" />
                      导出
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-black/[0.04] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <Upload strokeWidth={1.7} className="w-3.5 h-3.5" />
                      导入
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json,.json"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </div>
                </div>
                {importFeedback && (
                  <div className="mt-2 font-mono text-[11px] text-neutral-600 dark:text-neutral-300">
                    {importFeedback}
                  </div>
                )}
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium">恢复初始示例档案</div>
                  <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                    按当前日期重新生成 5 份示例项目
                  </div>
                </div>
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-black/[0.04] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    <RotateCcw strokeWidth={1.7} className="w-3.5 h-3.5" />
                    重置数据
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onResetDemoData();
                        setConfirmReset(false);
                        onClose();
                      }}
                      className="px-3 py-1.5 text-xs font-medium bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      确认恢复
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-2 py-1.5 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Desktop Shortcuts */}
          <div>
            <div className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-2 px-0.5">
              桌面快捷键
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.07] p-3.5 grid grid-cols-2 gap-x-5 gap-y-2">
              {SHORTCUTS.map((s) => (
                <div key={s.keys} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-neutral-600 dark:text-neutral-400 truncate">{s.desc}</span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 bg-black/[0.045] dark:bg-white/[0.08] text-neutral-700 dark:text-neutral-300 rounded-md shrink-0">
                    {s.keys}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
