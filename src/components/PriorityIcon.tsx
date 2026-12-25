import React from 'react';
import { TaskPriority, UiStyle } from '../types';

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: '高优先级',
  normal: '常规优先级',
  low: '低优先级',
};

export const NEXT_PRIORITY: Record<TaskPriority, TaskPriority> = {
  normal: 'high',
  high: 'low',
  low: 'normal',
};

interface PriorityIconProps {
  priority: TaskPriority;
  size?: 'xs' | 'sm';
  uiStyle?: UiStyle;
  interactive?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  className?: string;
}

/**
 * Precision priority glyphs:
 * - helix high: Solid vermilion stamp with crisp exclamation mark
 * - macos high: Soft translucent coral circle with crisp exclamation mark (low eye strain)
 * - normal: 2 of 3 stepped signal bars
 * - low: 1 of 3 muted stepped signal bar
 */
export const PriorityIcon: React.FC<PriorityIconProps> = ({
  priority,
  size = 'sm',
  uiStyle = 'helix',
  interactive = false,
  onClick,
  className = '',
}) => {
  const dim = size === 'xs' ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const label = PRIORITY_LABELS[priority];
  const title = interactive ? `${label}（点击切换）` : label;

  const glyph =
    priority === 'high' ? (
      uiStyle === 'macos' || uiStyle === 'instrument' ? (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className={`${dim} shrink-0`}
        >
          <circle
            cx="8"
            cy="8"
            r="6.5"
            className="fill-[#C44536]/[0.12] dark:fill-[#DC685A]/[0.2]"
          />
          <rect
            x="7.2"
            y="4.1"
            width="1.6"
            height="4.9"
            rx="0.8"
            className="fill-[#C44536] dark:fill-[#DC685A]"
          />
          <circle
            cx="8"
            cy="11.2"
            r="0.9"
            className="fill-[#C44536] dark:fill-[#DC685A]"
          />
        </svg>
      ) : (
        <svg
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
          className={`${dim} shrink-0`}
        >
          <rect
            x="1.5"
            y="1.5"
            width="13"
            height="13"
            rx="3.5"
            className="fill-[#D93829] dark:fill-[#EB5446]"
          />
          <rect
            x="7.15"
            y="4.2"
            width="1.7"
            height="5.1"
            rx="0.85"
            className="fill-white"
          />
          <circle
            cx="8"
            cy="11.35"
            r="0.95"
            className="fill-white"
          />
        </svg>
      )
    ) : priority === 'normal' ? (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className={`${dim} shrink-0`}
      >
        <rect
          x="2.25"
          y="9.5"
          width="2.6"
          height="4.25"
          rx="0.9"
          className="fill-neutral-500 dark:fill-neutral-400"
        />
        <rect
          x="6.7"
          y="6.25"
          width="2.6"
          height="7.5"
          rx="0.9"
          className="fill-neutral-500 dark:fill-neutral-400"
        />
        <rect
          x="11.15"
          y="2.75"
          width="2.6"
          height="11"
          rx="0.9"
          className="fill-neutral-300/75 dark:fill-neutral-700"
        />
      </svg>
    ) : (
      <svg
        viewBox="0 0 16 16"
        fill="none"
        aria-hidden="true"
        className={`${dim} shrink-0`}
      >
        <rect
          x="2.25"
          y="9.5"
          width="2.6"
          height="4.25"
          rx="0.9"
          className="fill-neutral-400 dark:fill-neutral-500"
        />
        <rect
          x="6.7"
          y="6.25"
          width="2.6"
          height="7.5"
          rx="0.9"
          className="fill-neutral-200 dark:fill-neutral-800"
        />
        <rect
          x="11.15"
          y="2.75"
          width="2.6"
          height="11"
          rx="0.9"
          className="fill-neutral-200 dark:fill-neutral-800"
        />
      </svg>
    );

  if (interactive && onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        aria-label={title}
        className={`inline-flex items-center justify-center rounded-[4px] p-0.5 -m-0.5 hover:bg-black/[0.06] dark:hover:bg-white/[0.1] transition-colors cursor-pointer shrink-0 ${className}`}
      >
        {glyph}
      </button>
    );
  }

  return (
    <span
      title={title}
      aria-label={label}
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
    >
      {glyph}
    </span>
  );
};
