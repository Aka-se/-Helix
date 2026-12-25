import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Download, PlusSquare, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { UiStyle } from '../types';
import {
  getModalFooterClass,
  getModalHeaderClass,
  getModalSurfaceClass,
  getPrimaryBtnClass,
} from '../utils/themeStyles';

interface PWAInstallControlProps {
  uiStyle: UiStyle;
  variant?: 'compact' | 'settings';
  onInstalled?: () => void;
}

export const PWAInstallControl: React.FC<PWAInstallControlProps> = ({
  uiStyle,
  variant = 'compact',
  onInstalled,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  const handleInstallClick = async () => {
    const accepted = await install();
    if (accepted && onInstalled) {
      onInstalled();
    }
  };

  const guideModal =
    showGuide &&
    createPortal(
      <div
        className="modal-backdrop fixed inset-0 z-[140] flex items-center justify-center bg-black/32 dark:bg-black/66 p-3.5 sm:p-4"
        onClick={() => setShowGuide(false)}
      >
        <div
          className={`modal-card w-full max-w-sm overflow-hidden text-neutral-900 dark:text-neutral-100 select-none ${getModalSurfaceClass(
            uiStyle
          )}`}
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-label="安装 Helix 到主屏幕"
        >
          <div
            className={`flex items-center justify-between px-4 py-3.5 border-b ${getModalHeaderClass(
              uiStyle
            )}`}
          >
            <div className="flex items-center gap-2">
              <Smartphone strokeWidth={1.75} className="w-4 h-4 text-neutral-500" />
              <h3 className="text-sm font-semibold tracking-tight">
                {isIOS ? '添加到 iPhone / iPad 主屏幕' : '安装 Helix 为桌面应用'}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-lg cursor-pointer transition-colors"
              aria-label="关闭"
            >
              <X strokeWidth={1.7} className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-3 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
            <p className="text-[11.5px] text-neutral-500 dark:text-neutral-400">
              安装后可全屏独立运行（无浏览器地址栏），并自动缓存界面支持离线打开。
            </p>

            {isIOS ? (
              <ol className="space-y-2.5">
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <span className="font-mono text-[10.5px] w-5 h-5 rounded-md bg-black/[0.06] dark:bg-white/[0.09] flex items-center justify-center shrink-0 font-semibold text-neutral-800 dark:text-neutral-100">
                    1
                  </span>
                  <div className="flex-1">
                    在 <strong>Safari 浏览器</strong> 底部工具栏点击
                    <span className="inline-flex items-center gap-1 mx-1 px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.1] font-medium text-neutral-900 dark:text-white align-middle">
                      <Share strokeWidth={1.8} className="w-3 h-3" />
                      分享
                    </span>
                    图标。
                  </div>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <span className="font-mono text-[10.5px] w-5 h-5 rounded-md bg-black/[0.06] dark:bg-white/[0.09] flex items-center justify-center shrink-0 font-semibold text-neutral-800 dark:text-neutral-100">
                    2
                  </span>
                  <div className="flex-1">
                    向下滑动菜单，点击
                    <span className="inline-flex items-center gap-1 mx-1 px-1.5 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.1] font-medium text-neutral-900 dark:text-white align-middle">
                      <PlusSquare strokeWidth={1.8} className="w-3 h-3" />
                      添加到主屏幕
                    </span>
                    。
                  </div>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <span className="font-mono text-[10.5px] w-5 h-5 rounded-md bg-black/[0.06] dark:bg-white/[0.09] flex items-center justify-center shrink-0 font-semibold text-neutral-800 dark:text-neutral-100">
                    3
                  </span>
                  <div className="flex-1">
                    点击右上角 <strong>「添加」</strong>，即可在桌面像原生应用一样打开 Helix。
                  </div>
                </li>
              </ol>
            ) : (
              <div className="space-y-2.5">
                <div className="p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <div className="font-medium text-neutral-900 dark:text-neutral-100 mb-1">
                    iPhone / iPad (Safari)
                  </div>
                  <div>点击底部「分享」→「添加到主屏幕」，免 App Store 即可全屏使用。</div>
                </div>
                <div className="p-2.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]">
                  <div className="font-medium text-neutral-900 dark:text-neutral-100 mb-1">
                    macOS / Windows (Chrome · Edge · Safari)
                  </div>
                  <div>
                    点击浏览器地址栏右侧的「安装应用」图标，或在 Safari 菜单栏选择「文件 → 添加到程序坞」。
                  </div>
                </div>
              </div>
            )}
          </div>

          <div
            className={`px-4 py-3 border-t flex justify-end ${getModalFooterClass(uiStyle)}`}
          >
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className={`px-4 py-1.5 text-xs font-medium cursor-pointer transition-colors ${getPrimaryBtnClass(
                uiStyle
              )}`}
            >
              知道了
            </button>
          </div>
        </div>
      </div>,
      document.body
    );

  // Settings row mode: always shows clear status or install action
  if (variant === 'settings') {
    return (
      <>
        <div className="px-4 py-3 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-medium">安装到桌面 / 离线使用</div>
            <div className="text-[11px] text-neutral-400 dark:text-neutral-500 mt-0.5">
              {isInstalled
                ? '当前已作为独立桌面应用运行，支持断网离线访问'
                : isIOS
                ? '添加到 iPhone / iPad 主屏幕，全屏无地址栏运行'
                : '安装为本地应用，支持快速启动与离线缓存'}
            </div>
          </div>
          {isInstalled ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-lg bg-black/[0.045] dark:bg-white/[0.08] text-neutral-600 dark:text-neutral-300 whitespace-nowrap shrink-0">
              <Check strokeWidth={2} className="w-3.5 h-3.5" />
              已安装
            </span>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={handleInstallClick}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${getPrimaryBtnClass(
                uiStyle
              )}`}
            >
              <Download strokeWidth={1.75} className="w-3.5 h-3.5" />
              一键安装
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-black/[0.04] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Smartphone strokeWidth={1.7} className="w-3.5 h-3.5" />
              {isIOS ? 'iOS 安装步骤' : '安装方式'}
            </button>
          )}
        </div>
        {guideModal}
      </>
    );
  }

  // Compact ambient button in workspace dock/header: auto-hides if already standalone
  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          title="将 Helix 安装到桌面，支持独立全屏窗口与离线使用"
          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <Download strokeWidth={1.7} className="w-3.5 h-3.5" />
          <span>安装</span>
        </button>
        {guideModal}
      </>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          title="添加到 iPhone / iPad 主屏幕"
          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <Smartphone strokeWidth={1.7} className="w-3.5 h-3.5" />
          <span>主屏</span>
        </button>
        {guideModal}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC<{ uiStyle: UiStyle; compactBottomOffset?: boolean }> = ({
  uiStyle,
  compactBottomOffset = false,
}) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  const isInstrument = uiStyle === 'instrument';
  const isMac = uiStyle === 'macos';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`archival-popover fixed left-3.5 z-[125] px-3 py-1.5 flex items-center gap-2 text-[11px] font-medium select-none ${
        compactBottomOffset ? 'bottom-[calc(env(safe-area-inset-bottom,0px)+4rem)]' : 'bottom-14'
      } ${
        isInstrument
          ? 'bg-white/92 dark:bg-[#1E1E22]/92 backdrop-blur-xl text-neutral-800 dark:text-neutral-100 border border-black/[0.1] dark:border-white/[0.15] rounded-xl shadow-[0_8px_24px_-6px_rgba(0,0,0,0.16)]'
          : isMac
          ? 'bg-[#1C1C1E]/95 text-white dark:bg-[#F2F2F4]/95 dark:text-[#161617] rounded-xl shadow-lg'
          : 'bg-[#18181A]/95 text-white dark:bg-[#F4F4F5]/95 dark:text-[#111112] rounded-lg shadow-lg'
      }`}
    >
      <WifiOff strokeWidth={1.8} className="w-3.5 h-3.5 text-[#C44536] dark:text-[#DC685A]" />
      <span>离线模式 · 本地缓存可用</span>
    </div>
  );
};
