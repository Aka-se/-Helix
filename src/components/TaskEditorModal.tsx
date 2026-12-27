import React, { useEffect, useRef, useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import { Project, Subtask, Task, TaskPriority, TaskStatus, UiStyle } from '../types';
import {
  getCheckboxCheckedClass,
  getCheckboxShapeClass,
  getModalFooterClass,
  getModalHeaderClass,
  getModalSurfaceClass,
  getPrimaryBtnClass,
} from '../utils/themeStyles';
import { ArchivalDatePicker, ArchivalSelect, SelectOption } from './ArchivalControls';
import { PriorityIcon } from './PriorityIcon';

interface TaskEditorModalProps {
  task: Task | null;
  defaultDate: string;
  defaultStartHour?: number;
  todayIso: string;
  projects: Project[];
  initialProjectId: string;
  uiStyle?: UiStyle;
  onSave: (taskData: Omit<Task, 'id'>, existingId?: string, chosenProjectId?: string) => void;
  onDelete?: (taskId: string) => void;
  onClose: () => void;
}

const STATUS_OPTIONS: { value: TaskStatus; label: string; symbol: string }[] = [
  { value: 'todo', label: '待办', symbol: '○' },
  { value: 'in_progress', label: '进行中', symbol: '◐' },
  { value: 'blocked', label: '卡点', symbol: '■' },
  { value: 'done', label: '已完成', symbol: '●' },
];

const PRIORITY_OPTIONS: { value: TaskPriority; label: string }[] = [
  { value: 'high', label: '高' },
  { value: 'normal', label: '常规' },
  { value: 'low', label: '低' },
];

const HOUR_OPTIONS: SelectOption<string>[] = [
  { value: '', label: '未指定（全天）' },
  ...Array.from({ length: 36 }, (_, i) => {
    const h = 6 + i * 0.5;
    const hh = String(Math.floor(h)).padStart(2, '0');
    const mm = h % 1 === 0 ? '00' : '30';
    return { value: String(h), label: `${hh}:${mm}` };
  }),
];

const DURATION_OPTIONS: SelectOption<string>[] = [
  { value: '0.5', label: '0.5 小时' },
  { value: '1', label: '1.0 小时' },
  { value: '1.5', label: '1.5 小时' },
  { value: '2', label: '2.0 小时' },
  { value: '2.5', label: '2.5 小时' },
  { value: '3', label: '3.0 小时' },
  { value: '4', label: '4.0 小时' },
  { value: '6', label: '6.0 小时' },
];

const REMINDER_OPTIONS: SelectOption<string>[] = [
  { value: 'default', label: '跟随全局默认' },
  { value: '0', label: '准点提醒' },
  { value: '5', label: '提前 5 分钟' },
  { value: '15', label: '提前 15 分钟' },
  { value: '30', label: '提前 30 分钟' },
  { value: '60', label: '提前 1 小时' },
  { value: '-1', label: '关闭此项提醒' },
];

const INPUT_CLASS =
  'w-full px-3 py-2 text-xs bg-black/[0.035] dark:bg-white/[0.05] border border-transparent hover:bg-black/[0.05] dark:hover:bg-white/[0.07] focus:bg-white dark:focus:bg-[#202022] focus:border-black/20 dark:focus:border-white/20 rounded-lg focus:outline-none transition-all';

export const TaskEditorModal: React.FC<TaskEditorModalProps> = ({
  task,
  defaultDate,
  defaultStartHour,
  todayIso,
  projects,
  initialProjectId,
  uiStyle = 'macos',
  onSave,
  onDelete,
  onClose,
}) => {
  const [chosenProjectId, setChosenProjectId] = useState(
    initialProjectId || projects[0]?.id || ''
  );
  const [title, setTitle] = useState(task?.title ?? '');
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? 'todo');
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'normal');
  const [scheduledDate, setScheduledDate] = useState(task ? task.scheduledDate : defaultDate);
  const [startHourStr, setStartHourStr] = useState(
    task?.startHour !== undefined
      ? String(task.startHour)
      : defaultStartHour !== undefined
      ? String(defaultStartHour)
      : ''
  );
  const [durationHours, setDurationHours] = useState(String(task?.durationHours ?? 1));
  const [reminderStr, setReminderStr] = useState(
    task?.reminderMinutesBefore !== undefined ? String(task.reminderMinutesBefore) : 'default'
  );
  const [assignee, setAssignee] = useState(
    task?.assignee ?? projects.find((p) => p.id === initialProjectId)?.owner ?? '林澈'
  );
  const [blockerNote, setBlockerNote] = useState(task?.blockerNote ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [subtasks, setSubtasks] = useState<Subtask[]>(task?.subtasks ?? []);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleInputRef.current?.focus({ preventScroll: true });
  }, []);

  const projectOptions: SelectOption<string>[] = projects.map((p) => ({
    value: p.id,
    prefix: p.code,
    label: p.archived ? `${p.name}（已归档）` : p.name,
  }));

  const submitForm = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const parsedHour = scheduledDate && startHourStr !== '' ? Number(startHourStr) : undefined;
    const parsedDuration = Math.max(0.5, Number(durationHours) || 1);
    const parsedReminder =
      reminderStr === 'default' ? undefined : Number(reminderStr);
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
        subtasks: subtasks.length > 0 ? subtasks : undefined,
        reminderMinutesBefore: parsedHour !== undefined ? parsedReminder : undefined,
      },
      task?.id,
      chosenProjectId || undefined
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitForm();
  };

  const handleFormKeyDown = (e: React.KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submitForm();
    }
  };

  const handleAddSubtask = () => {
    const val = newSubtaskTitle.trim();
    if (!val) return;
    setSubtasks((prev) => [
      ...prev,
      { id: `st-${Date.now()}-${prev.length}`, title: val, done: false },
    ]);
    setNewSubtaskTitle('');
  };

  const handleToggleSubtask = (id: string) => {
    setSubtasks((prev) => prev.map((s) => (s.id === id ? { ...s, done: !s.done } : s)));
  };

  const handleRemoveSubtask = (id: string) => {
    setSubtasks((prev) => prev.filter((s) => s.id !== id));
  };

  const doneSubtasks = subtasks.filter((s) => s.done).length;

  return (
    <div
      className="modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/28 dark:bg-black/62 p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`modal-card w-full max-w-lg max-h-[90dvh] flex flex-col text-neutral-900 dark:text-neutral-100 overflow-hidden ${getModalSurfaceClass(
          uiStyle
        )}`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleFormKeyDown}
        role="dialog"
        aria-modal="true"
        aria-label={task ? '编辑任务' : '新增任务'}
      >
        <div
          className={`flex items-center justify-between px-5 py-4 border-b shrink-0 select-none ${getModalHeaderClass(
            uiStyle
          )}`}
        >
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-semibold tracking-tight">
              {task ? '编辑任务档案' : '新增任务'}
            </h3>
            <span className="font-mono text-[10px] px-1.5 py-0.5 bg-black/[0.04] dark:bg-white/[0.07] text-neutral-400 rounded-md">
              ⌘↵ 保存
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-lg transition-colors cursor-pointer"
            aria-label="关闭"
          >
            <X strokeWidth={1.7} className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {/* Project Picker */}
            {projects.length > 0 && (
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  归属项目档案
                </label>
                <ArchivalSelect
                  value={chosenProjectId}
                  options={projectOptions}
                  onChange={setChosenProjectId}
                  ariaLabel="归属项目档案"
                />
              </div>
            )}

            {/* Title */}
            <div>
              <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                任务名称
              </label>
              <input
                ref={titleInputRef}
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="输入具体的任务描述…"
                className="w-full px-3 py-2.5 text-sm font-medium bg-black/[0.035] dark:bg-white/[0.05] border border-transparent hover:bg-black/[0.05] dark:hover:bg-white/[0.07] focus:bg-white dark:focus:bg-[#202022] focus:border-black/20 dark:focus:border-white/20 rounded-xl focus:outline-none transition-all"
              />
            </div>

            {/* Status + Priority & Assignee */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  当前状态
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 bg-black/[0.04] dark:bg-white/[0.06] rounded-xl select-none">
                  {STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setStatus(opt.value)}
                      className={`px-2 py-1.5 text-xs rounded-lg transition-all whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1 ${
                        status === opt.value
                          ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                          : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                      }`}
                    >
                      <span className="font-mono text-[10px] opacity-65">{opt.symbol}</span>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  优先级与负责人
                </label>
                <div className="space-y-2">
                  <div
                    role="radiogroup"
                    aria-label="任务优先级"
                    className="grid grid-cols-3 gap-1 p-1 bg-black/[0.04] dark:bg-white/[0.06] rounded-xl select-none"
                  >
                    {PRIORITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={priority === opt.value}
                        onClick={() => setPriority(opt.value)}
                        className={`px-2 py-1 text-xs rounded-lg transition-all whitespace-nowrap cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                          priority === opt.value
                            ? 'bg-white dark:bg-[#2A2A2D] text-neutral-950 dark:text-white font-medium shadow-[0_1px_3px_rgba(0,0,0,0.08)]'
                            : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                        }`}
                      >
                        <PriorityIcon priority={opt.value} size="xs" uiStyle={uiStyle} />
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={assignee}
                    onChange={(e) => setAssignee(e.target.value)}
                    placeholder="负责人"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>

            {/* Schedule Date / Time / Duration */}
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  安排日期
                </label>
                <ArchivalDatePicker
                  value={scheduledDate}
                  todayIso={todayIso}
                  allowClear
                  placeholder="未排期"
                  onChange={(iso) => {
                    setScheduledDate(iso);
                    if (!iso) setStartHourStr('');
                  }}
                  ariaLabel="任务安排日期"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  开始时间
                </label>
                <ArchivalSelect
                  value={scheduledDate ? startHourStr : ''}
                  options={HOUR_OPTIONS}
                  disabled={!scheduledDate}
                  mono
                  onChange={setStartHourStr}
                  ariaLabel="开始时间"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                  预计时长
                </label>
                <ArchivalSelect
                  value={durationHours}
                  options={DURATION_OPTIONS}
                  disabled={!scheduledDate || startHourStr === ''}
                  mono
                  onChange={setDurationHours}
                  ariaLabel="预计时长"
                />
              </div>
            </div>

            {/* Per-Task Desktop Reminder Offset */}
            {scheduledDate && startHourStr !== '' && (
              <div className="flex items-center justify-between gap-3 pt-0.5">
                <label className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 select-none whitespace-nowrap">
                  桌面弹窗提醒
                </label>
                <div className="w-44">
                  <ArchivalSelect
                    value={reminderStr}
                    options={REMINDER_OPTIONS}
                    onChange={setReminderStr}
                    ariaLabel="任务桌面提醒时机"
                  />
                </div>
              </div>
            )}

            {/* Blocker Note */}
            {status === 'blocked' && (
              <div>
                <label className="block text-[11px] font-medium text-neutral-700 dark:text-neutral-300 mb-1.5 select-none">
                  卡点说明
                </label>
                <input
                  type="text"
                  value={blockerNote}
                  onChange={(e) => setBlockerNote(e.target.value)}
                  placeholder="记录阻滞原因、依赖方或解决条件…"
                  className="w-full px-3 py-2 text-xs bg-white dark:bg-[#202022] border border-dashed border-neutral-400 dark:border-neutral-500 rounded-lg focus:outline-none focus:border-neutral-900 dark:focus:border-neutral-200"
                />
              </div>
            )}

            {/* Subtasks Checklist */}
            <div>
              <div className="flex items-center justify-between mb-1.5 select-none">
                <label className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                  执行清单
                </label>
                {subtasks.length > 0 && (
                  <span className="font-mono text-[11px] text-neutral-400 dark:text-neutral-500">
                    {doneSubtasks}/{subtasks.length}
                  </span>
                )}
              </div>

              {subtasks.length > 0 && (
                <div className="mb-2 rounded-xl bg-black/[0.025] dark:bg-white/[0.04] border border-black/[0.05] dark:border-white/[0.06] divide-y divide-black/[0.04] dark:divide-white/[0.05]">
                  {subtasks.map((st) => (
                    <div
                      key={st.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 group/st"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleSubtask(st.id)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span
                          className={`w-3.5 h-3.5 shrink-0 border flex items-center justify-center transition-colors ${getCheckboxShapeClass(
                            uiStyle
                          )} ${
                            st.done
                              ? getCheckboxCheckedClass(uiStyle)
                              : 'border-neutral-300 dark:border-neutral-600'
                          }`}
                        >
                          {st.done && <Check strokeWidth={2.2} className="w-2.5 h-2.5" />}
                        </span>
                        <span
                          className={`text-xs truncate ${
                            st.done
                              ? 'line-through text-neutral-400 dark:text-neutral-500'
                              : 'text-neutral-800 dark:text-neutral-200'
                          }`}
                        >
                          {st.title}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveSubtask(st.id)}
                        className="p-0.5 text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 opacity-0 group-hover/st:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                        aria-label="删除子步骤"
                      >
                        <X strokeWidth={1.7} className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
                      e.preventDefault();
                      handleAddSubtask();
                    }
                  }}
                  placeholder="添加子步骤，按回车追加…"
                  className={INPUT_CLASS}
                />
                <button
                  type="button"
                  onClick={handleAddSubtask}
                  disabled={!newSubtaskTitle.trim()}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs bg-black/[0.045] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] disabled:opacity-35 rounded-lg transition-colors cursor-pointer select-none whitespace-nowrap"
                >
                  <Plus strokeWidth={1.7} className="w-3.5 h-3.5" />
                  添加
                </button>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="block text-[11px] font-medium text-neutral-400 dark:text-neutral-500 mb-1.5 select-none">
                补充备注
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="可选：细节记录、验收标准…"
                className={`${INPUT_CLASS} resize-none`}
              />
            </div>
          </div>

          {/* Sticky Footer */}
          <div
            className={`flex items-center justify-between px-5 py-3.5 border-t shrink-0 select-none ${getModalFooterClass(
              uiStyle
            )}`}
          >
            <div>
              {task && onDelete && (
                !confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 strokeWidth={1.7} className="w-3.5 h-3.5" />
                    删除任务
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onDelete(task.id)}
                      className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${getPrimaryBtnClass(
                        uiStyle
                      )}`}
                    >
                      确认删除
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2 py-1.5 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 cursor-pointer"
                    >
                      保留
                    </button>
                  </div>
                )
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] rounded-lg transition-colors cursor-pointer"
              >
                取消
              </button>
              <button
                type="submit"
                className={`px-4 py-1.5 text-xs font-medium transition-colors cursor-pointer ${getPrimaryBtnClass(
                  uiStyle
                )}`}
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
