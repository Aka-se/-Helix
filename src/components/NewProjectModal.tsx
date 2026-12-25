import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Project, UiStyle } from '../types';
import { addDays } from '../utils/date';
import {
  getModalFooterClass,
  getModalHeaderClass,
  getModalSurfaceClass,
  getPrimaryBtnClass,
} from '../utils/themeStyles';
import { ArchivalDatePicker } from './ArchivalControls';

interface NewProjectModalProps {
  nextCode: string;
  nextShade: Project['swatchShade'];
  todayIso: string;
  uiStyle?: UiStyle;
  onCreate: (project: Project) => void;
  onClose: () => void;
}

const SHADE_SWATCHES: { shade: Project['swatchShade']; label: string; preview: string }[] = [
  { shade: 0, label: '宣白', preview: 'bg-[#FFFFFF] dark:bg-[#232326]' },
  { shade: 1, label: '素纸', preview: 'bg-[#FAF9F7] dark:bg-[#1E1E21]' },
  { shade: 2, label: '浅灰', preview: 'bg-[#F4F4F5] dark:bg-[#1A1A1C]' },
  { shade: 3, label: '铅灰', preview: 'bg-[#EEEEF0] dark:bg-[#161618]' },
  { shade: 4, label: '石纸', preview: 'bg-[#E7E7EA] dark:bg-[#131315]' },
];

const INPUT_CLASS =
  'w-full px-3 py-2 text-xs bg-black/[0.035] dark:bg-white/[0.05] border border-transparent hover:bg-black/[0.05] dark:hover:bg-white/[0.07] focus:bg-white dark:focus:bg-[#202022] focus:border-black/20 dark:focus:border-white/20 rounded-lg focus:outline-none transition-all';

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  nextCode,
  nextShade,
  todayIso,
  uiStyle = 'macos',
  onCreate,
  onClose,
}) => {
  const [code, setCode] = useState(nextCode);
  const [name, setName] = useState('');
  const [currentStage, setCurrentStage] = useState('方案立项');
  const [nextMilestone, setNextMilestone] = useState('首版评审');
  const [nextMilestoneDate, setNextMilestoneDate] = useState(addDays(todayIso, 5));
  const [keyBlocker, setKeyBlocker] = useState('');
  const [owner, setOwner] = useState('林澈');
  const [summary, setSummary] = useState('');
  const [swatchShade, setSwatchShade] = useState<Project['swatchShade']>(nextShade);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    nameInputRef.current?.focus({ preventScroll: true });
  }, []);

  const submitCreate = () => {
    if (!name.trim()) return;
    const msTitle = nextMilestone.trim() || '待定节点';
    onCreate({
      id: `proj-${Date.now()}`,
      code: code.trim() || nextCode,
      name: name.trim(),
      currentStage: currentStage.trim() || '立项',
      nextMilestone: msTitle,
      nextMilestoneDate,
      milestones: [
        {
          id: `ms-${Date.now()}`,
          title: msTitle,
          date: nextMilestoneDate,
          done: false,
        },
      ],
      keyBlocker: keyBlocker.trim(),
      owner: owner.trim() || '未指定',
      summary: summary.trim() || '新建项目档案',
      swatchShade,
      tasks: [],
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitCreate();
  };

  return (
    <div
      className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/28 dark:bg-black/62 p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`modal-card w-full max-w-md max-h-[90dvh] flex flex-col text-neutral-900 dark:text-neutral-100 overflow-hidden ${getModalSurfaceClass(
          uiStyle
        )}`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            submitCreate();
          }
        }}
        role="dialog"
        aria-modal="true"
        aria-label="新建项目档案"
      >
        <div
          className={`flex items-center justify-between px-5 py-4 border-b select-none ${getModalHeaderClass(
            uiStyle
          )}`}
        >
          <div className="flex items-center gap-2.5">
            <span
              className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                uiStyle === 'helix'
                  ? 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112]'
                  : 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617]'
              }`}
            >
              {code.trim() || nextCode}
            </span>
            <h3 className="text-sm font-semibold tracking-tight">新建项目档案</h3>
            <span className="font-mono text-[10px] px-1.5 py-0.5 bg-black/[0.04] dark:bg-white/[0.07] text-neutral-400 rounded-md">
              ⌘↵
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

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
            <div className="grid grid-cols-[76px_1fr] gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  档案编号
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono text-center bg-black/[0.035] dark:bg-white/[0.05] border border-transparent focus:bg-white dark:focus:bg-[#202022] focus:border-black/20 dark:focus:border-white/20 rounded-lg focus:outline-none transition-all"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  项目名称
                </label>
                <input
                  ref={nameInputRef}
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：声学桌面控制器 V2"
                  className="w-full px-3 py-2 text-sm font-medium bg-black/[0.035] dark:bg-white/[0.05] border border-transparent hover:bg-black/[0.05] dark:hover:bg-white/[0.07] focus:bg-white dark:focus:bg-[#202022] focus:border-black/20 dark:focus:border-white/20 rounded-lg focus:outline-none transition-all"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  当前阶段
                </label>
                <input
                  type="text"
                  value={currentStage}
                  onChange={(e) => setCurrentStage(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  负责人
                </label>
                <input
                  type="text"
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  下一节点
                </label>
                <input
                  type="text"
                  value={nextMilestone}
                  onChange={(e) => setNextMilestone(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  节点日期
                </label>
                <ArchivalDatePicker
                  value={nextMilestoneDate}
                  todayIso={todayIso}
                  onChange={setNextMilestoneDate}
                  ariaLabel="项目节点日期"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                纸张灰阶层次
              </label>
              <div className="grid grid-cols-5 gap-1.5 select-none">
                {SHADE_SWATCHES.map((s) => (
                  <button
                    key={s.shade}
                    type="button"
                    onClick={() => setSwatchShade(s.shade)}
                    className={`flex items-center justify-center py-1.5 text-[11px] border rounded-lg transition-all cursor-pointer ${
                      s.preview
                    } ${
                      swatchShade === s.shade
                        ? 'border-neutral-900 dark:border-neutral-100 font-semibold text-neutral-950 dark:text-white shadow-[0_1px_4px_rgba(0,0,0,0.08)]'
                        : 'border-black/[0.07] dark:border-white/[0.08] text-neutral-500 dark:text-neutral-400 hover:border-black/20 dark:hover:border-white/20'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                重要卡点（可选）
              </label>
              <input
                type="text"
                value={keyBlocker}
                onChange={(e) => setKeyBlocker(e.target.value)}
                placeholder="如无明显卡点可留空"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                档案摘要
              </label>
              <textarea
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="一句话说明项目目标与交付范围…"
                className={`${INPUT_CLASS} resize-none`}
              />
            </div>
          </div>

          <div
            className={`flex items-center justify-end gap-2 px-5 py-3.5 border-t select-none ${getModalFooterClass(
              uiStyle
            )}`}
          >
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] rounded-lg cursor-pointer transition-colors"
            >
              取消
            </button>
            <button
              type="submit"
              className={`px-4 py-1.5 text-xs font-medium cursor-pointer transition-colors ${getPrimaryBtnClass(
                uiStyle
              )}`}
            >
              入档并展开
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
