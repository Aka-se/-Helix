import React from 'react';
import { User } from 'firebase/auth';
import { Cloud, CloudUpload, GitMerge, LogIn, LogOut, ShieldCheck } from 'lucide-react';
import { CloudMigrationPrompt, CloudSyncState } from '../hooks/useCloudSync';
import { UiStyle } from '../types';
import { getPrimaryBtnClass } from '../utils/themeStyles';

export interface CloudAccountProps {
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  syncState: CloudSyncState;
  syncError: string | null;
  lastSyncedAt: Date | null;
  migrationPrompt: CloudMigrationPrompt | null;
  uiStyle: UiStyle;
  onSignIn: () => void;
  onSignOut: () => void;
  onUploadLocalToCloud: () => void;
  onMergeLocalWithCloud: () => void;
  onUseCloudArchiveOnly: () => void;
}

interface CloudAccountControlProps extends CloudAccountProps {
  variant: 'compact' | 'settings';
  onOpenSettings?: () => void;
}

export const CloudAccountControl: React.FC<CloudAccountControlProps> = ({
  user,
  authReady,
  authBusy,
  syncState,
  syncError,
  lastSyncedAt,
  migrationPrompt,
  uiStyle,
  variant,
  onSignIn,
  onSignOut,
  onUploadLocalToCloud,
  onMergeLocalWithCloud,
  onUseCloudArchiveOnly,
  onOpenSettings,
}) => {
  const needsAction = migrationPrompt !== null;

  if (variant === 'compact') {
    if (!authReady) return null;

    if (!user) {
      return (
        <button
          type="button"
          onClick={onOpenSettings ?? onSignIn}
          disabled={authBusy}
          title="登录 Google 账号开启跨设备云端同步"
          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
        >
          <Cloud strokeWidth={1.7} className="w-3.5 h-3.5" />
          <span>云同步</span>
        </button>
      );
    }

    const initial = (user.displayName || user.email || 'H').slice(0, 1).toUpperCase();

    return (
      <button
        type="button"
        onClick={onOpenSettings}
        title={
          needsAction
            ? '云端档案待确认同步'
            : `已登录 ${user.email ?? user.displayName ?? ''} · 点击管理云同步`
        }
        className="relative inline-flex items-center gap-1.5 px-1.5 py-1 text-xs text-neutral-700 dark:text-neutral-200 hover:bg-black/[0.045] dark:hover:bg-white/[0.07] rounded-lg transition-colors cursor-pointer shrink-0"
      >
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt=""
            referrerPolicy="no-referrer"
            className="w-4 h-4 rounded-full object-cover grayscale border border-black/[0.12] dark:border-white/[0.15]"
          />
        ) : (
          <span className="w-4 h-4 rounded-full bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 text-[10px] font-mono font-semibold flex items-center justify-center">
            {initial}
          </span>
        )}
        {needsAction && (
          <span
            className="w-1.5 h-1.5 rounded-full bg-[#C44536] dark:bg-[#DC685A]"
            aria-hidden="true"
          />
        )}
      </button>
    );
  }

  // Settings Modal Card
  const syncLabel = !user
    ? '仅保存在当前浏览器本地'
    : syncState === 'needs_action'
    ? '等待确认本机与云端档案处理方式'
    : syncState === 'syncing' || syncState === 'connecting'
    ? '正在与云端同步档案…'
    : syncState === 'error'
    ? syncError || '云端同步出现异常'
    : lastSyncedAt
    ? `已实时同步 · ${lastSyncedAt.toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
      })}`
    : '已开启跨设备与离线自动同步';

  return (
    <div className="px-4 py-3.5 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {user?.photoURL ? (
            <img
              src={user.photoURL}
              alt=""
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover grayscale border border-black/[0.1] dark:border-white/[0.14] shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-black/[0.05] dark:bg-white/[0.08] flex items-center justify-center shrink-0 text-neutral-600 dark:text-neutral-300">
              {user ? (
                <ShieldCheck strokeWidth={1.7} className="w-4 h-4" />
              ) : (
                <Cloud strokeWidth={1.7} className="w-4 h-4" />
              )}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
              {user ? user.displayName || user.email || '已登录账号' : '账号云端同步'}
            </div>
            <div
              className={`text-[11px] mt-0.5 truncate ${
                syncState === 'error'
                  ? 'text-[#C44536] dark:text-[#DC685A]'
                  : 'text-neutral-400 dark:text-neutral-500'
              }`}
            >
              {user && user.displayName && user.email ? `${user.email} · ${syncLabel}` : syncLabel}
            </div>
          </div>
        </div>

        {!user ? (
          <button
            type="button"
            onClick={onSignIn}
            disabled={authBusy || !authReady}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${getPrimaryBtnClass(
              uiStyle
            )}`}
          >
            <LogIn strokeWidth={1.7} className="w-3.5 h-3.5" />
            {authBusy ? '登录中…' : 'Google 登录'}
          </button>
        ) : (
          <button
            type="button"
            onClick={onSignOut}
            disabled={authBusy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs bg-black/[0.04] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] rounded-lg cursor-pointer transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <LogOut strokeWidth={1.7} className="w-3.5 h-3.5" />
            退出
          </button>
        )}
      </div>

      {!user && (
        <p className="text-[11px] leading-relaxed text-neutral-400 dark:text-neutral-500">
          登录后按单个项目增量同步，彻底避免换网址、清缓存或跨设备导致记录丢失；数据仅本人账号可访问。
        </p>
      )}

      {/* First-time cloud empty: explicit 1-click upload */}
      {user && migrationPrompt?.mode === 'upload_local' && (
        <div className="p-3 rounded-lg bg-black/[0.03] dark:bg-white/[0.045] border border-black/[0.07] dark:border-white/[0.08] space-y-2.5">
          <div className="text-[11.5px] leading-relaxed text-neutral-700 dark:text-neutral-300">
            云端档案库目前为空。点击下方按钮将本机现有的{' '}
            <span className="font-mono font-semibold">{migrationPrompt.localCount}</span>{' '}
            份项目档案同步至云端，之后所有修改都会实时自动保存。
          </div>
          <button
            type="button"
            onClick={onUploadLocalToCloud}
            disabled={syncState === 'syncing'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50 ${getPrimaryBtnClass(
              uiStyle
            )}`}
          >
            <CloudUpload strokeWidth={1.7} className="w-3.5 h-3.5" />
            {syncState === 'syncing' ? '正在上传…' : '同步本机档案至云端'}
          </button>
        </div>
      )}

      {/* Both local custom edits and cloud archive exist */}
      {user && migrationPrompt?.mode === 'merge_or_cloud' && (
        <div className="p-3 rounded-lg bg-black/[0.03] dark:bg-white/[0.045] border border-black/[0.07] dark:border-white/[0.08] space-y-2.5">
          <div className="text-[11.5px] leading-relaxed text-neutral-700 dark:text-neutral-300">
            检测到本机有{' '}
            <span className="font-mono font-semibold">{migrationPrompt.localCount}</span>{' '}
            份修改记录，云端已有{' '}
            <span className="font-mono font-semibold">{migrationPrompt.cloudCount}</span>{' '}
            份档案。请选择保留方式（不会误删历史任务）：
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onMergeLocalWithCloud}
              disabled={syncState === 'syncing'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50 ${getPrimaryBtnClass(
                uiStyle
              )}`}
            >
              <GitMerge strokeWidth={1.7} className="w-3.5 h-3.5" />
              智能合并至云端（推荐）
            </button>
            <button
              type="button"
              onClick={onUseCloudArchiveOnly}
              disabled={syncState === 'syncing'}
              className="px-3 py-1.5 text-xs text-neutral-600 dark:text-neutral-300 bg-black/[0.045] dark:bg-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.13] rounded-lg transition-colors cursor-pointer"
            >
              仅使用云端档案
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
