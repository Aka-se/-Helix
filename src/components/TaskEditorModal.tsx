import React, { useState } from 'react';
import { X, Trash2 } from 'lucide-react';
import { Project, Task, TaskPriority, TaskStatus } from '../types';

interface TaskEditorModalProps {
  task: Task | null; // null = creating new task
  defaultDate: string;
  projects?: Project[];
  initialProjectId?: string;
  onSave: (taskData: Omit<Task, 'id'>, existingId?: string, chosenProjectId?: string) => void;
  onDelete?: (taskId: string) => void;
  onClose: () => void;
}

const STATUS_OPTIONS: { value: TaskStatus; label: string }[] = [
  { value: 'todo', label: '待办' },
  { value: 'in_progress', label: '进行中' },
  { value: 'blocked', label: '卡点' },
  { value: 'done', label: '已完成' },
];

const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: 'high', label: '高优先级' },
  { value: 'normal', label: '常规' },
  { value: 'low', label: '低优先级' },
];

const HOUR_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: '未指定时间（全天）' },
  ...Array.from({ length: 23 }, (_, i) => {
    const h = 8 + i * 0.5;
    const hh = String(Math.floor(h)).padStart(2, '0');
    const mm = h % 1 === 0 ? '00' : '30';
    return { value: String(h), label: `${hh}:${mm}` };
  }),
];

export const TaskEditorModal: React.FC<TaskEditorModalProps> = ({
  task,
  defaultDate,
  projects,
  initialProjectId,
  onSave,
  onDelete,
  onClose,
}) => {
  const [chosenProjectId, setChosenProjectId] = useState(
    initialProjectId ?? projects?.[0]?.id ?? ''
  );
  const [title, setTitle] = useState(task?.title ?? '');
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'normal');
  const [scheduledDate, setScheduledDate] = useState(task?.scheduledDate ?? defaultDate);
  const [startHourStr, setStartHourStr] = useState(
    task?.startHour !== undefined ? String(task.startHour) : ''
  );
  const [durationHours, setDurationHours] = useState(String(task?.durationHours ?? 1));
  const [assignee, setAssignee] = useState(task?.assignee ?? '林澈');
  const [blockerNote, setBlockerNote] = useState(task?.blockerNote ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const parsedHour = startHourStr !== '' ? Number(startHourStr) : undefined;
    const parsedDuration = Math.max(0.5, Number(durationHours) || 1);
    onSave(
      {
        title: trimmed,
        status,
        priority,
        scheduledDate,
        startHour: parsedHour,
        durationHours: parsedHour !== undefined ? parsedDuration : undefined,
        assignee: assignee.trim() || '未指派',
        blockerNote: status === 'blocked' ? blockerNote.trim() : blockerNote.trim() || undefined,
        notes: notes.trim() || undefined,
      },
      task?.id,
      chosenProjectId || undefined
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 dark:bg-black/65 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#FAFAF9] dark:bg-[#161615] border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 rounded-sm"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={task ? '编辑任务' : '新增任务'}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800">
          <h3 className="text-sm font-semibold tracking-tight">
            {task ? '编辑任务档案' : '新增任务'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors cursor-pointer"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {projects && projects.length > 0 && !task && (
            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1.5">
                归属项目档案
              </label>
              <select
                value={chosenProjectId}
                onChange={(e) => setChosenProjectId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-sm focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1.5">
              任务名称
            </label>
            <input
              type="text"
              autoFocus
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="输入具体的任务描述..."
              className="w-full px-3 py-2 text-sm bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-sm focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1.5">
                当前状态
              </label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-neutral-200/70 dark:bg-neutral-800/80 rounded-sm">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStatus(opt.value)}
                    className={`px-2 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                      status === opt.value
                        ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1.5">
                优先级与负责人
              </label>
              <div className="space-y-2">
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TaskPriority)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-sm focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
                >
                  {PRIORITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={assignee}
                  onChange={(e) => setAssignee(e.target.value)}
                  placeholder="负责人"
                  className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-sm focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1.5">
                安排日期
              </label>
              <input
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-sm focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
              />
            </div>

            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1.5">
                开始时间
              </label>
              <select
                value={startHourStr}
                onChange={(e) => setStartHourStr(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-sm focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
              >
                {HOUR_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1.5">
                时长（小时）
              </label>
              <select
                value={durationHours}
                disabled={startHourStr === ''}
                onChange={(e) => setDurationHours(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-sm disabled:opacity-40 focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
              >
                <option value="0.5">0.5h</option>
                <option value="1">1.0h</option>
                <option value="1.5">1.5h</option>
                <option value="2">2.0h</option>
                <option value="3">3.0h</option>
                <option value="4">4.0h</option>
              </select>
            </div>
          </div>

          {status === 'blocked' && (
            <div>
              <label className="block text-xs text-neutral-700 dark:text-neutral-300 font-medium mb-1.5">
                卡点说明
              </label>
              <input
                type="text"
                value={blockerNote}
                onChange={(e) => setBlockerNote(e.target.value)}
                placeholder="记录阻滞原因、依赖方或解决条件..."
                className="w-full px-3 py-2 text-xs bg-white dark:bg-[#1D1D1C] border border-neutral-900 dark:border-neutral-300 rounded-sm focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-xs text-neutral-500 dark:text-neutral-400 mb-1.5">
              补充备注
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="可选：细节记录、验收标准..."
              className="w-full px-3 py-2 text-xs bg-white dark:bg-[#1D1D1C] border border-neutral-300 dark:border-neutral-700 rounded-sm resize-none focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <div>
              {task && onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(task.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 border border-transparent hover:border-neutral-300 dark:hover:border-neutral-700 rounded-sm transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  删除任务
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 transition-colors cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950 hover:bg-neutral-800 dark:hover:bg-neutral-200 rounded-sm transition-colors cursor-pointer"
              >
                {task ? '保存修改' : '添加至档案'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
