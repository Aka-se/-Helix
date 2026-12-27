import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Check, Copy, Download, History, Link2, Monitor, RotateCcw, Upload, X } from 'lucide-react';
import { AppSettings, Project, ReminderPreferences, ThemeMode, UiStyle } from '../types';
import {
  SafetySnapshot,
  getLocalStorageMetrics,
} from '../utils/cloudSync';
import {
  checkNanoFileHealth,
  copyNanoFileProtocolMarkdown,
  downloadNanoFileProtocolMarkdown,
  getNanoFileBridgeConfig,
  saveNanoFileBridgeConfig,
} from '../utils/nanoFileBridge';
import {
  getNotificationPermissionState,
  requestDesktopNotificationPermission,
} from '../utils/reminders';
import { DesktopAppInfo, getDesktopBridge } from '../utils/desktopBridge';
import {
  getModalHeaderClass,
  getModalSurfaceClass,
  getPrimaryBtnClass,
} from '../utils/themeStyles';
import { CloudAccountControl, CloudAccountProps } from './CloudAccountControl';
import { PWAInstallControl } from './PWAInstallControl';

interface SettingsModalProps {
  settings: AppSettings;
  projects: Project[];
  cloudAccount: CloudAccountProps;
  safetySnapshot: SafetySnapshot | null;
  reminderPrefs: ReminderPreferences;
  onUpdateReminderPrefs: (next: ReminderPreferences) => void;
  onTestReminderPopup: () => void;
  onUpdateSettings: (next: AppSettings) => void;
  onImportProjects: (imported: Project[], mode: 'merge' | 'replace') => void;
  onRestoreSafetySnapshot: () => void;
  onResetDemoData: () => void;
  onClose: () => void;
}

const SHORTCUTS: { keys: string; desc: string }[] = [
  { keys: '⌘K', desc: '全局搜索与命令面板' },
  { keys: '⌘Z / ⇧⌘Z', desc: '撤销 / 重做上一步' },
  { keys: 'N / ⇧N', desc: '新增任务 / 新建档案' },
  { keys: 'D / W / M', desc: '切换日 / 周 / 月视图' },
  { keys: 'S / B', desc: '排期模式 / 待排任务池' },
  { keys: 'T / [ / ]', desc: '回到今天 / 前后翻页' },
  { keys: '↑ / ↓', desc: '切换选中任务焦点' },
  { keys: 'Space / ↵', desc: '勾选完成 / 编辑选中任务' },
  { keys: '⌫', desc: '删除选中任务（可撤销）' },
  { keys: '1 – 9 / ESC', desc: '展开序号档案 / 收起关闭' },
];

const UI_STYLE_CARDS: { key: UiStyle; label: string; badge: string; desc: string }[] = [
  {
    key: 'macos',
    label: 'macOS 原生石墨',
    badge: '默认',
    desc: '纯白净面 · 中性灰卡片',
  },
  {
    key: 'instrument',
    label: 'Helix 透明仪器',
    badge: '特化',
    desc: '光学玻璃 · 去框微刻度',
  },
  {
    key: 'helix',
    label: 'Helix 经典档案',
    badge: '经典',
    desc: '纸墨灰阶 · 朱砂红边框',
  },
];

const THEME_CARDS: { key: ThemeMode; label: string; desc: string }[] = [
  { key: 'light', label: '浅色', desc: '明亮素纸' },
  { key: 'dark', label: '深色', desc: '深炭专注' },
  { key: 'system', label: '跟随系统', desc: '自动切换' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  projects,
  cloudAccount,
  safetySnapshot,
  reminderPrefs,
  onUpdateReminderPrefs,
  onTestReminderPopup,
  onUpdateSettings,
  onImportProjects,
  onRestoreSafetySnapshot,
  onResetDemoData,
  onClose,
}) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermissionState()
  );
  const [bridgeUrl, setBridgeUrl] = useState(() => getNanoFileBridgeConfig().baseUrl);
  const [bridgeFeedback, setBridgeFeedback] = useState<string | null>(null);
  const [bridgeTesting, setBridgeTesting] = useState(false);
  const [protocolCopied, setProtocolCopied] = useState(false);
  const [desktopInfo, setDesktopInfo] = useState<DesktopAppInfo | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeUiStyle: UiStyle = settings.uiStyle ?? 'macos';
  const storageMetrics = useMemo(() => getLocalStorageMetrics(), [projects]);

  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) return;
    let active = true;
    void bridge
      .getDesktopInfo()
      .then((info) => {
        if (active) setDesktopInfo(info);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleTestNanoFileBridge = async () => {
    const saved = saveNanoFileBridgeConfig({ baseUrl: bridgeUrl });
    setBridgeUrl(saved.baseUrl);
    setBridgeTesting(true);
    setBridgeFeedback(null);
    try {
      const health = await checkNanoFileHealth(saved.baseUrl);
      if (health.ok) {
        setBridgeFeedback(
          `已连接 ${health.app || '清匣'}${health.appVersion ? ` v${health.appVersion}` : ''}${
            health.deviceName ? ` · ${health.deviceName}` : ''
          }${health.lanTransferUrl ? ` · 局域网快传 ${health.lanTransferUrl}` : ''}`
        );
      } else {
        setBridgeFeedback('未检测到本地清匣服务（可先复制下方协议交给清匣实现）');
      }
    } finally {
      setBridgeTesting(false);
    }
  };

  const handleCopyProtocol = async () => {
    const ok = await copyNanoFileProtocolMarkdown();
    if (ok) {
      setProtocolCopied(true);
      setBridgeFeedback('已复制完整《Helix ↔ 清匣对接协议》，可直接粘贴发给清匣');
      window.setTimeout(() => setProtocolCopied(false), 2200);
    } else {
      downloadNanoFileProtocolMarkdown();
      setBridgeFeedback('已自动下载 NANOFILE_BRIDGE_PROTOCOL.md');
    }
  };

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
        onImportProjects(list, importMode);
        setImportFeedback(
          importMode === 'merge'
            ? `已按智能合并导入 ${list.length} 份档案（原记录已留存快照）`
            : `已完整覆盖导入 ${list.length} 份档案（原记录已留存快照）`
        );
      } catch {
        setImportFeedback('无法解析 JSON 备份文件');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/28 dark:bg-black/62 p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`modal-card w-full max-w-lg max-h-[90dvh] flex flex-col text-neutral-900 dark:text-neutral-100 overflow-hidden select-none ${getModalSurfaceClass(
          activeUiStyle
        )}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Helix 工作台设置"
      >
        <div
          className={`flex items-center justify-between px-5 py-4 border-b shrink-0 ${getModalHeaderClass(
            activeUiStyle
          )}`}
        >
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

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* UI Style Theme Switcher: macOS 轻盈 vs Helix 档案 */}
          <div>
            <div className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-2.5 px-0.5">
              界面风格主题
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {UI_STYLE_CARDS.map((styleCard) => {
                const isSelected = activeUiStyle === styleCard.key;
                return (
                  <button
                    key={styleCard.key}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, uiStyle: styleCard.key })}
                    className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-[#242426] border-neutral-900 dark:border-neutral-200 shadow-[0_2px_10px_rgba(0,0,0,0.08)]'
                        : 'bg-black/[0.025] dark:bg-white/[0.035] border-transparent hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {/* Miniature dual-pane preview */}
                    <div className="h-12 rounded-lg overflow-hidden border border-black/[0.07] dark:border-white/[0.08] mb-2 flex">
                      {styleCard.key === 'macos' ? (
                        <>
                          <div className="w-[38%] bg-[#F6F6F7] dark:bg-[#1C1C1E] border-r border-neutral-200/80 dark:border-white/[0.07] p-1 flex flex-col gap-1">
                            <div className="h-2.5 rounded bg-white dark:bg-[#262629] border border-neutral-200/80 dark:border-white/[0.08] flex items-center gap-0.5 px-1">
                              <span className="w-1 h-1 rounded-full bg-[#C44536] dark:bg-[#DC685A]" />
                              <span className="w-4 h-1 rounded-full bg-neutral-400/70 dark:bg-neutral-500" />
                            </div>
                            <div className="h-2 rounded bg-white dark:bg-[#232325]" />
                            <div className="h-2 rounded bg-white/80 dark:bg-[#202022]" />
                          </div>
                          <div className="flex-1 bg-[#FFFFFF] dark:bg-[#161617] p-1 grid grid-cols-2 gap-1">
                            <div className="rounded bg-white dark:bg-[#29292C] border border-neutral-300/90 dark:border-white/[0.14] p-1 flex flex-col justify-between">
                              <span className="w-4 h-1 rounded-full bg-neutral-800/75 dark:bg-neutral-200/75" />
                              <span className="w-full h-1 rounded-full bg-neutral-300 dark:bg-neutral-600" />
                            </div>
                            <div className="rounded bg-[#F4F4F5] dark:bg-[#212123] p-1 flex flex-col justify-between">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#C44536] dark:bg-[#DC685A]" />
                              <span className="w-3/4 h-1 rounded-full bg-neutral-300 dark:bg-neutral-600" />
                            </div>
                          </div>
                        </>
                      ) : styleCard.key === 'instrument' ? (
                        <>
                          <div className="w-[38%] bg-[#F4F4F6] dark:bg-[#18181A] instrument-dot-grid border-r border-neutral-200/80 dark:border-white/[0.07] p-1 flex flex-col gap-1">
                            <div className="h-2.5 rounded bg-white/95 dark:bg-white/[0.08] border border-black/[0.08] dark:border-white/[0.1] flex items-center gap-0.5 px-1">
                              <span className="w-1 h-1 rounded-full bg-[#C44536] dark:bg-[#DC685A]" />
                              <span className="w-4 h-1 rounded-full bg-neutral-500/70 dark:bg-neutral-400" />
                            </div>
                            <div className="h-2 rounded bg-white/75 dark:bg-white/[0.05] border border-black/[0.05]" />
                            <div className="h-2 rounded bg-white/50 dark:bg-white/[0.03] border border-black/[0.04]" />
                          </div>
                          <div className="flex-1 bg-[#FFFFFF] dark:bg-[#151516] instrument-dot-grid p-1 grid grid-cols-2 gap-1">
                            <div className="rounded bg-white/95 dark:bg-[#27272B] border border-neutral-300/90 dark:border-white/[0.16] p-1 flex flex-col justify-between shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                              <span className="w-4 h-1 rounded-full bg-neutral-800/80 dark:bg-neutral-200/80" />
                              <span className="w-full h-1 rounded-full bg-neutral-300 dark:bg-neutral-600" />
                            </div>
                            <div className="border-y border-neutral-200/90 dark:border-white/[0.1] instrument-milestone-hatch p-1 flex flex-col justify-between">
                              <span className="w-1.5 h-1.5 rotate-45 bg-[#C44536] dark:bg-[#DC685A]" />
                              <span className="w-3/4 h-1 rounded-full bg-neutral-300 dark:bg-neutral-600" />
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="w-[38%] bg-[#F4F4F6] dark:bg-[#111113] border-r border-black/[0.08] dark:border-white/[0.08] p-1.5 flex flex-col gap-1">
                            <div className="h-3 rounded bg-white dark:bg-[#1E1E22] border border-black/[0.12] dark:border-white/[0.12] flex items-center gap-1 px-1">
                              <span className="w-2.5 h-1.5 rounded-[2px] bg-[#18181A] dark:bg-neutral-200" />
                              <span className="w-5 h-1 rounded-full bg-neutral-400" />
                            </div>
                            <div className="h-2.5 rounded bg-[#EFEFF1] dark:bg-[#19191C] border border-black/[0.06]" />
                            <div className="h-2.5 rounded bg-[#E7E7EA] dark:bg-[#151518] border border-black/[0.06]" />
                          </div>
                          <div className="flex-1 bg-[#F5F5F7] dark:bg-[#151518] p-1.5 grid grid-cols-3 gap-1">
                            <div className="rounded bg-white dark:bg-[#1E1E22] border border-black/[0.12] border-t-2 border-t-[#D93829] p-1 flex flex-col justify-between">
                              <span className="w-3 h-1 rounded-full bg-[#D93829]" />
                              <span className="w-full h-1 rounded-full bg-neutral-400" />
                            </div>
                            <div className="rounded bg-[#FDF7F6] dark:bg-[#24191A] border border-[#D93829]/30 border-l-2 border-l-[#D93829] p-1 flex flex-col justify-between">
                              <span className="w-3 h-1 rounded-full bg-[#D93829]/70" />
                              <span className="w-4/5 h-1 rounded-full bg-neutral-400" />
                            </div>
                            <div className="rounded bg-[#EAEAEF] dark:bg-[#222227] border border-black/[0.1] p-1 flex flex-col justify-between">
                              <span className="w-1.5 h-1.5 rotate-45 bg-[#D93829]" />
                              <span className="w-3/4 h-1 rounded-full bg-neutral-500" />
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11.5px] font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                        {styleCard.label}
                      </span>
                      <span
                        className={`text-[9.5px] px-1 py-0.5 rounded font-medium shrink-0 ${
                          isSelected
                            ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617]'
                            : 'bg-black/[0.045] dark:bg-white/[0.07] text-neutral-400 dark:text-neutral-500'
                        }`}
                      >
                        {isSelected ? '当前' : styleCard.badge}
                      </span>
                    </div>
                    <div className="text-[10.5px] text-neutral-400 dark:text-neutral-500 mt-0.5 truncate">
                      {styleCard.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tactile Light/Dark Mode Selector */}
          <div>
            <div className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-2.5 px-0.5">
              明暗模式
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
                        ? 'bg-white dark:bg-[#242426] border-neutral-900 dark:border-neutral-200 shadow-[0_2px_10px_rgba(0,0,0,0.07)]'
                        : 'bg-black/[0.025] dark:bg-white/[0.035] border-transparent hover:bg-black/[0.045] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {/* Miniature archival sheet preview */}
                    <div className="h-10 rounded-lg overflow-hidden border border-black/[0.08] dark:border-white/[0.08] mb-2 flex">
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
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, defaultScheduleView: 'month' })}
                    className={`px-3 py-1 text-xs rounded-md transition-all cursor-pointer whitespace-nowrap ${
                      settings.defaultScheduleView === 'month'
                        ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                        : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                    }`}
                  >
                    月视图
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Desktop Reminder Preferences */}
          <div>
            <div className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-2 px-0.5">
              桌面待办弹窗提醒
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.07] divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {/* Master Toggle + OS Notification Permission + Preview */}
              <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <div className="text-xs font-medium inline-flex items-center gap-1.5">
                    <Bell strokeWidth={1.7} className="w-3.5 h-3.5 text-neutral-500" />
                    系统桌面弹窗与页内待办浮卡
                  </div>
                  <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                    {notifPerm === 'granted'
                      ? '已获浏览器系统通知授权 · 全屏画图时也可弹出'
                      : notifPerm === 'denied'
                      ? '系统通知被浏览器拦截（页内浮卡仍照常弹出）'
                      : '授权后可在系统右上角/右下角直接弹出桌面提醒'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {notifPerm === 'default' && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await requestDesktopNotificationPermission();
                        setNotifPerm(res);
                        if (res === 'granted') {
                          onUpdateReminderPrefs({
                            ...reminderPrefs,
                            enabled: true,
                            desktopNotifications: true,
                          });
                        }
                      }}
                      className={`px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${getPrimaryBtnClass(
                        activeUiStyle
                      )}`}
                    >
                      授权桌面通知
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onTestReminderPopup}
                    className="px-2.5 py-1 text-[11px] bg-black/[0.045] dark:bg-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.13] rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                  >
                    预览弹窗
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateReminderPrefs({
                        ...reminderPrefs,
                        enabled: !reminderPrefs.enabled,
                      })
                    }
                    className={`px-2.5 py-1 text-[11px] rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      reminderPrefs.enabled
                        ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-medium'
                        : 'bg-black/[0.045] dark:bg-white/[0.08] text-neutral-500'
                    }`}
                  >
                    {reminderPrefs.enabled ? '已开启' : '已关闭'}
                  </button>
                </div>
              </div>

              {/* Default Lead Time */}
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium">日程默认提前提醒</div>
                  <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                    带时刻的任务将在开始前弹出待办浮卡（单条任务可单独覆盖）
                  </div>
                </div>
                <div className="inline-flex p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-lg shrink-0">
                  {[
                    { val: 0, label: '准点' },
                    { val: 5, label: '5分' },
                    { val: 15, label: '15分' },
                    { val: 30, label: '30分' },
                    { val: 60, label: '1时' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() =>
                        onUpdateReminderPrefs({ ...reminderPrefs, defaultLeadMinutes: opt.val })
                      }
                      className={`px-2 py-1 text-[11px] rounded-md transition-all cursor-pointer whitespace-nowrap tabular-nums ${
                        reminderPrefs.defaultLeadMinutes === opt.val
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Toggles: Milestone, Morning Digest, Sound, DND */}
              <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: 'milestoneAlert', label: '节点倒计时' },
                      { key: 'morningDigest', label: '晨间简报' },
                      { key: 'soundEnabled', label: '轻柔提示音' },
                      { key: 'dndEnabled', label: '临时勿扰' },
                    ] as const
                  ).map((item) => {
                    const active = reminderPrefs[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          onUpdateReminderPrefs({
                            ...reminderPrefs,
                            [item.key]: !active,
                          })
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#1C1C1E] border-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:border-[#F2F2F4] dark:text-[#161617] font-medium'
                            : 'bg-transparent border-black/[0.09] dark:border-white/[0.11] text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
                <span className="font-mono tabular-nums text-[10.5px] text-neutral-400 dark:text-neutral-500">
                  夜间静默 {String(reminderPrefs.dndStartHour).padStart(2, '0')}:00–
                  {String(reminderPrefs.dndEndHour).padStart(2, '0')}:00
                </span>
              </div>
            </div>
          </div>

          {/* Native Desktop App Controls (only visible inside installed Electron desktop app) */}
          {desktopInfo && (
            <div>
              <div className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-2 px-0.5 flex items-center justify-between">
                <span>桌面客户端运行</span>
                <span className="font-mono text-[10px]">
                  v{desktopInfo.version} · {desktopInfo.platform === 'darwin' ? 'macOS' : 'Windows'}
                </span>
              </div>
              <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.07] divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium inline-flex items-center gap-1.5">
                      <Monitor strokeWidth={1.7} className="w-3.5 h-3.5 text-neutral-500" />
                      关闭主窗口时最小化到托盘
                    </div>
                    <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                      保持后台静默运行，关掉主界面也能准点弹出系统级待办浮卡
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const bridge = getDesktopBridge();
                      if (!bridge) return;
                      const updated = await bridge.setDesktopPrefs({
                        closeToTray: !desktopInfo.closeToTray,
                      });
                      setDesktopInfo((prev) => (prev ? { ...prev, ...updated } : prev));
                    }}
                    className={`px-2.5 py-1 text-[11px] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      desktopInfo.closeToTray
                        ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-medium'
                        : 'bg-black/[0.045] dark:bg-white/[0.08] text-neutral-500'
                    }`}
                  >
                    {desktopInfo.closeToTray ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium">开机自动启动</div>
                    <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                      登录系统后自动在托盘待命，自动播报晨间简报与临近节点
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const bridge = getDesktopBridge();
                      if (!bridge) return;
                      const updated = await bridge.setDesktopPrefs({
                        openAtLogin: !desktopInfo.openAtLogin,
                      });
                      setDesktopInfo((prev) => (prev ? { ...prev, ...updated } : prev));
                    }}
                    className={`px-2.5 py-1 text-[11px] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      desktopInfo.openAtLogin
                        ? 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] font-medium'
                        : 'bg-black/[0.045] dark:bg-white/[0.08] text-neutral-500'
                    }`}
                  >
                    {desktopInfo.openAtLogin ? '已开启' : '已关闭'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Cloud Sync, Install & Backup Group */}
          <div>
            <div className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-2 px-0.5">
              云端同步与数据安全
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.07] divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              <CloudAccountControl {...cloudAccount} uiStyle={activeUiStyle} variant="settings" />
              {!desktopInfo && <PWAInstallControl uiStyle={activeUiStyle} variant="settings" />}
              <div className="px-4 py-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium">档案备份与智能合并</div>
                    <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                      本机缓存已用{' '}
                      <span className="font-mono">{storageMetrics.usedKB} KB</span>
                      {storageMetrics.isNearLimit && (
                        <span className="ml-1.5 text-[#C44536] dark:text-[#DC685A]">
                          （接近上限，建议开启云同步或归档清理）
                        </span>
                      )}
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

                {/* Import Mode Selector */}
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-neutral-400 dark:text-neutral-500">导入策略</span>
                  <div className="inline-flex p-0.5 bg-black/[0.045] dark:bg-white/[0.07] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setImportMode('merge')}
                      className={`px-2.5 py-0.5 text-[11px] rounded-md transition-all cursor-pointer whitespace-nowrap ${
                        importMode === 'merge'
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      智能合并
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportMode('replace')}
                      className={`px-2.5 py-0.5 text-[11px] rounded-md transition-all cursor-pointer whitespace-nowrap ${
                        importMode === 'replace'
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      完整覆盖
                    </button>
                  </div>
                </div>

                {safetySnapshot && (
                  <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-3">
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                      安全快照：{safetySnapshot.reason}（{safetySnapshot.projects.length} 份）
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreSafetySnapshot();
                        setImportFeedback('已回滚至上次保护快照');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-neutral-700 dark:text-neutral-200 bg-black/[0.045] dark:bg-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.13] rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <History strokeWidth={1.7} className="w-3 h-3" />
                      回滚快照
                    </button>
                  </div>
                )}

                {importFeedback && (
                  <div className="font-mono text-[11px] text-neutral-600 dark:text-neutral-300">
                    {importFeedback}
                  </div>
                )}
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-medium">恢复初始示例档案</div>
                  <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                    按当前日期重新生成 20 份示例项目（自动留存当前快照）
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
                      className={`px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${getPrimaryBtnClass(
                        activeUiStyle
                      )}`}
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

          {/* NanoFile (清匣) Companion Bridge */}
          <div>
            <div className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-2 px-0.5">
              清匣（NanoFile）文件与局域网协同
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.07] px-4 py-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-medium inline-flex items-center gap-1.5">
                    <Link2 strokeWidth={1.7} className="w-3.5 h-3.5 text-neutral-500" />
                    本地桥接地址
                  </div>
                  <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
                    仅连接本机清匣服务，用于总图文件雷达定位与新版底图拉取
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyProtocol()}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-black/[0.045] dark:bg-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.13] rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                  >
                    {protocolCopied ? (
                      <Check strokeWidth={1.8} className="w-3 h-3" />
                    ) : (
                      <Copy strokeWidth={1.7} className="w-3 h-3" />
                    )}
                    {protocolCopied ? '已复制协议' : '复制协议'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      downloadNanoFileProtocolMarkdown();
                      setBridgeFeedback('已下载 NANOFILE_BRIDGE_PROTOCOL.md');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-black/[0.045] dark:bg-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.13] rounded-lg cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <Download strokeWidth={1.7} className="w-3 h-3" />
                    下载 .md
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={bridgeUrl}
                  onChange={(e) => setBridgeUrl(e.target.value)}
                  onBlur={() => {
                    const saved = saveNanoFileBridgeConfig({ baseUrl: bridgeUrl });
                    setBridgeUrl(saved.baseUrl);
                  }}
                  placeholder="http://127.0.0.1:47821"
                  className="flex-1 min-w-0 px-2.5 py-1.5 font-mono text-[11.5px] bg-black/[0.03] dark:bg-white/[0.05] border border-black/[0.08] dark:border-white/[0.1] rounded-lg focus:outline-none focus:border-neutral-500"
                />
                <button
                  type="button"
                  disabled={bridgeTesting}
                  onClick={() => void handleTestNanoFileBridge()}
                  className="px-2.5 py-1.5 text-xs bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.09] dark:hover:bg-white/[0.14] rounded-lg cursor-pointer transition-colors whitespace-nowrap disabled:opacity-50"
                >
                  {bridgeTesting ? '探测中…' : '测试连接'}
                </button>
              </div>

              {bridgeFeedback && (
                <div className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                  {bridgeFeedback}
                </div>
              )}
            </div>
          </div>

          {/* Desktop Shortcuts */}
          <div>
            <div className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-2 px-0.5">
              桌面快捷键
            </div>
            <div className="rounded-xl bg-white dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.07] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2">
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
