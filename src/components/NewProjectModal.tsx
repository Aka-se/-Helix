import React, { useState } from 'react';
import { X } from 'lucide-react';
import { Project } from '../types';
import { TODAY_ISO, addDays } from '../utils/date';

interface NewProjectModalProps {
  nextCode: string;
  nextShade: Project['swatchShade'];
  onCreate: (project: Project) => void;
  onClose: () => void;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  nextCode,
  nextShade,
  onCreate,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [currentStage, setCurrentStage] = useState('方案立项');
  const [nextMilestone, setNextMilestone] = useState('首版评审');
  const [nextMilestoneDate, setNextMilestoneDate] = useState(addDays(TODAY_ISO, 5));
  const [keyBlocker, setKeyBlocker] = useState('');
  const [owner, setOwner] = useState('林澈');
  const [summary, setSummary] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onCreate({
      id: `proj-${Date.now()}`,
      code: nextCode,
      name: name.trim(),
      currentStage: currentStage.trim() || '立项',
      nextMilestone: nextMilestone.trim() || '待定节点',
      nextMilestoneDate,
      keyBlocker: keyBlocker.trim(),
      owner: owner.trim() || '未指定',
      summary: summary.trim() || '新建项目档案',
      swatchShade: nextShade,
      tasks: [],
    });
  };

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
        aria-label="新建项目档案"
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs px-1.5 py-0.5 bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 rounded-[2px]">
              {nextCode}
            </span>
            <h3 className="text-sm font-semibold tracking-tight">新建项目档案</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div>
            <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
              项目名称
            </label>
            <input
              type="text"
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：声学桌面控制器 V2"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
                当前阶段
              </label>
              <input
                type="text"
                value={currentStage}
                onChange={(e) => setCurrentStage(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
                负责人
              </label>
              <input
                type="text"
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
                下一节点
              </label>
              <input
                type="text"
                value={nextMilestone}
                onChange={(e) => setNextMilestone(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
              />
            </div>
            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
                节点日期
              </label>
              <input
                type="date"
                value={nextMilestoneDate}
                onChange={(e) => setNextMilestoneDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
              重要卡点（可选）
            </label>
            <input
              type="text"
              value={keyBlocker}
              onChange={(e) => setKeyBlocker(e.target.value)}
              placeholder="如无明显卡点可留空"
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-[2px] focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
            />
          </div>

          <div>
            <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1">
              档案摘要
            </label>
            <textarea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="一句话说明项目目标与交付范围..."
              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-[2px] resize-none focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-medium bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 rounded-[2px] cursor-pointer"
            >
              入档并展开
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
