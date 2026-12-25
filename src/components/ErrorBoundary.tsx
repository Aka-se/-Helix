import React from 'react';
import { RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = '工作区遇到了意外异常，你的本地档案仍然安全保留。';
    if (error?.message?.includes('Quota exceeded')) {
      friendly = '云端数据库今日免费读写额度已达上限，将于明日自动重置，期间可继续离线使用。';
    } else if (error?.message?.includes('Missing or insufficient permissions')) {
      friendly = '云端档案权限校验未通过，请重新登录账号或刷新页面重试。';
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error) {
    console.error('Helix ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-[100dvh] w-screen flex items-center justify-center bg-[#F6F6F7] dark:bg-[#161617] text-neutral-900 dark:text-neutral-100 p-6">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#1E1E20] border border-black/[0.08] dark:border-white/[0.1] p-6 shadow-[0_18px_48px_rgba(0,0,0,0.12)] space-y-4">
            <div>
              <div className="font-mono text-[10px] tracking-[0.18em] uppercase text-neutral-400">
                HELIX · ARCHIVE
              </div>
              <h1 className="mt-1.5 text-base font-semibold tracking-tight">工作区需要重新加载</h1>
              <p className="mt-1.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                {this.state.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded-xl bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <RefreshCw strokeWidth={1.7} className="w-3.5 h-3.5" />
              重新加载工作区
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
