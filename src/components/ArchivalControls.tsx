import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  addDays,
  formatChineseDateFull,
  formatYearMonthZh,
  getMonthCalendarGrid,
  getTodayISO,
  parseISODate,
} from '../utils/date';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  prefix?: string;
  hint?: string;
}

interface ArchivalSelectProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
  compact?: boolean;
  mono?: boolean;
  inverted?: boolean;
  ariaLabel?: string;
  className?: string;
  menuMinWidth?: number;
}

export function ArchivalSelect<T extends string>({
  value,
  options,
  onChange,
  disabled = false,
  compact = false,
  mono = false,
  inverted = false,
  ariaLabel,
  className = '',
  menuMinWidth,
}: ArchivalSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState<number>(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value)
    )
  );
  const [menuPos, setMenuPos] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) ?? options[0];

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const width = Math.max(rect.width, menuMinWidth ?? 0);
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const estHeight = Math.min(264, options.length * 32 + 12);
    const openUp = spaceBelow < estHeight && spaceAbove > spaceBelow;
    const maxHeight = Math.max(120, Math.min(264, openUp ? spaceAbove : spaceBelow));
    const top = openUp
      ? Math.max(8, rect.top - Math.min(estHeight, maxHeight) - 6)
      : rect.bottom + 6;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    setMenuPos({ top, left, width, maxHeight });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const idx = options.findIndex((o) => o.value === value);
    setHighlightIdx(idx >= 0 ? idx : 0);
  }, [open, value, options.length]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        triggerRef.current?.contains(e.target as Node) ||
        menuRef.current?.contains(e.target as Node)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleScrollOrResize = () => updatePosition();
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIdx((prev) => (prev + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIdx((prev) => (prev - 1 + options.length) % options.length);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const picked = options[highlightIdx];
      if (picked) onChange(picked.value);
      setOpen(false);
      triggerRef.current?.focus();
    }
  };

  const triggerStyles = compact
    ? inverted
      ? 'px-2 py-0.5 text-[11px] rounded-md border-black/[0.12] dark:border-white/[0.16] bg-white/80 dark:bg-white/[0.08] text-neutral-900 dark:text-neutral-100'
      : 'px-2 py-0.5 text-[11px] rounded-md border-transparent bg-black/[0.04] dark:bg-white/[0.06] text-neutral-700 dark:text-neutral-300 hover:bg-black/[0.07] dark:hover:bg-white/[0.1]'
    : 'w-full px-3 py-2 text-xs rounded-lg bg-black/[0.035] dark:bg-white/[0.05] border-transparent hover:bg-black/[0.055] dark:hover:bg-white/[0.08] text-neutral-900 dark:text-neutral-100';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation();
          if (!disabled) setOpen((prev) => !prev);
        }}
        onKeyDown={handleKeyDown}
        className={`inline-flex items-center justify-between gap-1.5 border transition-all select-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
          mono ? 'font-mono' : ''
        } ${triggerStyles} ${
          open && !compact
            ? '!bg-white dark:!bg-[#202022] !border-black/20 dark:!border-white/20 shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
            : ''
        } ${className}`}
      >
        <span className="truncate flex items-center gap-1.5 min-w-0">
          {selected?.prefix && (
            <span className="font-mono text-[10px] opacity-65 shrink-0">{selected.prefix}</span>
          )}
          <span className="truncate">{selected?.label ?? ''}</span>
        </span>
        <ChevronDown
          strokeWidth={1.7}
          className={`w-3 h-3 shrink-0 opacity-50 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open &&
        menuPos &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: `${menuPos.top}px`,
              left: `${menuPos.left}px`,
              width: `${menuPos.width}px`,
              maxHeight: `${menuPos.maxHeight}px`,
            }}
            className="archival-popover z-[100] overflow-y-auto p-1 bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-md border border-black/[0.08] dark:border-white/[0.1] rounded-xl shadow-[0_12px_32px_-8px_rgba(0,0,0,0.14)] dark:shadow-[0_16px_36px_-8px_rgba(0,0,0,0.55)] select-none"
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightIdx;
              return (
                <button
                  key={opt.value || '__empty__'}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange(opt.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`w-full px-2.5 py-1.5 text-left text-xs rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    mono ? 'font-mono' : ''
                  } ${
                    isHighlighted
                      ? 'bg-black/[0.06] dark:bg-white/[0.1] text-neutral-950 dark:text-white'
                      : 'text-neutral-700 dark:text-neutral-300'
                  } ${isSelected ? 'font-medium text-neutral-950 dark:text-white' : ''}`}
                >
                  <span className="flex items-center gap-1.5 truncate min-w-0">
                    {opt.prefix && (
                      <span className="font-mono text-[10px] opacity-60 shrink-0">
                        {opt.prefix}
                      </span>
                    )}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {opt.hint && <span className="font-mono text-[10px] opacity-55">{opt.hint}</span>}
                    {isSelected && <Check strokeWidth={2} className="w-3.5 h-3.5 shrink-0" />}
                  </span>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}

interface ArchivalDatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (iso: string) => void;
  todayIso?: string;
  allowClear?: boolean;
  placeholder?: string;
  triggerLabel?: string;
  variant?: 'input' | 'header';
  ariaLabel?: string;
  className?: string;
}

const WEEK_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];

export const ArchivalDatePicker: React.FC<ArchivalDatePickerProps> = ({
  value,
  onChange,
  todayIso = getTodayISO(),
  allowClear = false,
  placeholder = '未排期',
  triggerLabel,
  variant = 'input',
  ariaLabel = '选择日期',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const initialDate = parseISODate(value || todayIso);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const updatePos = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popWidth = 264;
    const popHeight = 306;
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const openUp = spaceBelow < popHeight && rect.top > popHeight;
    const top = openUp ? Math.max(8, rect.top - popHeight - 6) : rect.bottom + 6;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - popWidth - 8));
    setPos({ top, left });
  };

  useLayoutEffect(() => {
    if (!open) return;
    const base = parseISODate(value || todayIso);
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth());
    updatePos();
  }, [open, value, todayIso]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        triggerRef.current?.contains(e.target as Node) ||
        popRef.current?.contains(e.target as Node)
      ) {
        return;
      }
      setOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey, true);
    window.addEventListener('resize', updatePos);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey, true);
      window.removeEventListener('resize', updatePos);
    };
  }, [open]);

  const stepMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const cells = getMonthCalendarGrid(viewYear, viewMonth);

  return (
    <>
      {variant === 'header' ? (
        <button
          ref={triggerRef}
          type="button"
          aria-label={ariaLabel}
          onClick={() => setOpen((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 -mx-1 font-mono text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:bg-black/[0.045] dark:hover:bg-white/[0.06] rounded-lg transition-colors select-none cursor-pointer truncate ${className}`}
        >
          <span className="truncate">
            {triggerLabel ?? (value ? formatChineseDateFull(value) : placeholder)}
          </span>
          <ChevronDown
            strokeWidth={1.7}
            className={`w-3.5 h-3.5 shrink-0 text-neutral-400 transition-transform duration-150 ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          aria-label={ariaLabel}
          onClick={() => setOpen((prev) => !prev)}
          className={`w-full inline-flex items-center justify-between gap-2 px-3 py-2 text-xs font-mono border rounded-lg transition-all select-none cursor-pointer ${
            open
              ? 'bg-white dark:bg-[#202022] border-black/20 dark:border-white/20 shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
              : 'bg-black/[0.035] dark:bg-white/[0.05] border-transparent hover:bg-black/[0.055] dark:hover:bg-white/[0.08]'
          } ${
            value ? 'text-neutral-900 dark:text-neutral-100' : 'text-neutral-400 dark:text-neutral-500'
          } ${className}`}
        >
          <span className="truncate">{value || placeholder}</span>
          <Calendar strokeWidth={1.65} className="w-3.5 h-3.5 shrink-0 opacity-55" />
        </button>
      )}

      {open &&
        pos &&
        createPortal(
          <div
            ref={popRef}
            onClick={(e) => e.stopPropagation()}
            style={{ position: 'fixed', top: `${pos.top}px`, left: `${pos.left}px`, width: '264px' }}
            className="archival-popover z-[110] p-3.5 bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-md border border-black/[0.08] dark:border-white/[0.1] rounded-2xl shadow-[0_16px_40px_-10px_rgba(0,0,0,0.14)] dark:shadow-[0_20px_44px_-10px_rgba(0,0,0,0.6)] text-neutral-900 dark:text-neutral-100 select-none"
          >
            {/* Month Header */}
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={() => stepMonth(-1)}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-lg cursor-pointer transition-colors"
                aria-label="上个月"
              >
                <ChevronLeft strokeWidth={1.7} className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-xs font-semibold tracking-tight">
                {formatYearMonthZh(viewYear, viewMonth)}
              </span>
              <button
                type="button"
                onClick={() => stepMonth(1)}
                className="p-1.5 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-lg cursor-pointer transition-colors"
                aria-label="下个月"
              >
                <ChevronRight strokeWidth={1.7} className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Weekday Row */}
            <div className="grid grid-cols-7 mb-1.5">
              {WEEK_HEADERS.map((w) => (
                <div
                  key={w}
                  className="text-center text-[10px] text-neutral-400 dark:text-neutral-500 py-0.5"
                >
                  {w}
                </div>
              ))}
            </div>

            {/* 42 Day Grid */}
            <div className="grid grid-cols-7 gap-0.5">
              {cells.map((cell) => {
                const isSelected = cell.iso === value;
                const isToday = cell.iso === todayIso;
                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => {
                      onChange(cell.iso);
                      setOpen(false);
                    }}
                    className={`h-7 text-[11px] font-mono rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] font-semibold'
                        : isToday
                        ? 'ring-1 ring-inset ring-neutral-900/35 dark:ring-neutral-100/40 text-neutral-950 dark:text-white font-semibold hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                        : cell.inCurrentMonth
                        ? 'text-neutral-800 dark:text-neutral-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                        : 'text-neutral-400/55 dark:text-neutral-600 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    {cell.dayNum}
                  </button>
                );
              })}
            </div>

            {/* Quick Footer */}
            <div className="mt-3 pt-2.5 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-1 text-[11px]">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onChange(todayIso);
                    setOpen(false);
                  }}
                  className="px-2.5 py-1 bg-black/[0.04] dark:bg-white/[0.07] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] rounded-md font-medium cursor-pointer transition-colors"
                >
                  今天
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChange(addDays(todayIso, 1));
                    setOpen(false);
                  }}
                  className="px-2.5 py-1 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] rounded-md cursor-pointer transition-colors"
                >
                  明天
                </button>
              </div>
              {allowClear && value && (
                <button
                  type="button"
                  onClick={() => {
                    onChange('');
                    setOpen(false);
                  }}
                  className="inline-flex items-center gap-0.5 px-2 py-1 text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] rounded-md cursor-pointer transition-colors"
                >
                  <X strokeWidth={1.7} className="w-3 h-3" />
                  清除
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export interface ContextMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  checked?: boolean;
  danger?: boolean;
  dividerBefore?: boolean;
  onSelect: () => void;
}

interface ContextMenuProps {
  x: number;
  y: number;
  title?: string;
  items: ContextMenuItem[];
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, title, items, onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const clampedLeft = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
    const clampedTop = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
    setCoords({ left: clampedLeft, top: clampedTop });
  }, [x, y, items.length]);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const handleContextOutside = (e: MouseEvent) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('contextmenu', handleContextOutside, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('contextmenu', handleContextOutside, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{ position: 'fixed', left: `${coords.left}px`, top: `${coords.top}px` }}
      className="archival-popover z-[120] min-w-[204px] p-1 bg-white/95 dark:bg-[#1C1C1E]/95 backdrop-blur-md border border-black/[0.08] dark:border-white/[0.1] rounded-xl shadow-[0_14px_36px_-8px_rgba(0,0,0,0.16)] dark:shadow-[0_18px_42px_-8px_rgba(0,0,0,0.65)] text-neutral-900 dark:text-neutral-100 select-none"
    >
      {title && (
        <div className="px-2.5 py-1.5 mb-0.5 border-b border-black/[0.06] dark:border-white/[0.07] text-[11px] font-mono text-neutral-400 dark:text-neutral-500 truncate max-w-[240px]">
          {title}
        </div>
      )}
      {items.map((item) => (
        <React.Fragment key={item.id}>
          {item.dividerBefore && (
            <div className="my-1 mx-1.5 border-t border-black/[0.06] dark:border-white/[0.07]" />
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              item.onSelect();
              onClose();
            }}
            className={`w-full px-2.5 py-1.5 text-left text-xs rounded-lg flex items-center justify-between gap-4 transition-colors cursor-pointer ${
              item.danger
                ? 'text-neutral-600 dark:text-neutral-300 hover:bg-[#18181A] hover:text-white dark:hover:bg-[#F4F4F5] dark:hover:text-[#111112] font-medium'
                : 'text-neutral-700 dark:text-neutral-200 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] hover:text-neutral-950 dark:hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <span className="w-3 inline-flex items-center justify-center shrink-0">
                {item.checked && <Check strokeWidth={2} className="w-3 h-3" />}
              </span>
              <span className="truncate">{item.label}</span>
            </span>
            {item.shortcut && (
              <span className="font-mono text-[10px] opacity-55 shrink-0">{item.shortcut}</span>
            )}
          </button>
        </React.Fragment>
      ))}
    </div>,
    document.body
  );
};
