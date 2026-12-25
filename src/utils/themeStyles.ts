import { UiStyle } from '../types';

export function getModalSurfaceClass(uiStyle: UiStyle): string {
  if (uiStyle === 'instrument') {
    return 'bg-white/88 dark:bg-[#19191D]/90 backdrop-blur-2xl border border-black/[0.11] dark:border-white/[0.16] rounded-xl shadow-[0_24px_64px_-14px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.92)] dark:shadow-[0_26px_68px_-12px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.1)]';
  }
  if (uiStyle === 'helix') {
    return 'bg-[#FFFFFF] dark:bg-[#171719] border border-black/[0.14] dark:border-white/[0.14] rounded-lg shadow-[0_22px_54px_-14px_rgba(0,0,0,0.24)] dark:shadow-[0_24px_60px_-12px_rgba(0,0,0,0.78)]';
  }
  return 'bg-white dark:bg-[#1D1D1F] border border-black/[0.08] dark:border-white/[0.11] rounded-2xl shadow-[0_24px_60px_-14px_rgba(0,0,0,0.2)] dark:shadow-[0_24px_64px_-12px_rgba(0,0,0,0.75)]';
}

export function getModalHeaderClass(uiStyle: UiStyle): string {
  if (uiStyle === 'instrument') {
    return 'border-black/[0.065] dark:border-white/[0.08] bg-white/55 dark:bg-white/[0.02]';
  }
  if (uiStyle === 'helix') {
    return 'border-black/[0.08] dark:border-white/[0.08] bg-[#FAFAFB] dark:bg-[#1A1A1D]';
  }
  return 'border-black/[0.06] dark:border-white/[0.07] bg-white dark:bg-[#1F1F22]';
}

export function getModalFooterClass(uiStyle: UiStyle): string {
  if (uiStyle === 'instrument') {
    return 'border-black/[0.065] dark:border-white/[0.08] bg-black/[0.018] dark:bg-white/[0.02]';
  }
  if (uiStyle === 'helix') {
    return 'border-black/[0.08] dark:border-white/[0.08] bg-[#F5F5F7] dark:bg-[#131315]';
  }
  return 'border-black/[0.06] dark:border-white/[0.07] bg-[#FAFAFB] dark:bg-[#171719]';
}

export function getPrimaryBtnClass(uiStyle: UiStyle): string {
  if (uiStyle === 'helix') {
    return 'bg-[#18181A] text-white dark:bg-[#F4F4F5] dark:text-[#111112] hover:bg-neutral-800 dark:hover:bg-white rounded-md shadow-[0_1px_2px_rgba(0,0,0,0.12)]';
  }
  return 'bg-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:text-[#161617] hover:bg-[#2C2C2E] dark:hover:bg-white rounded-lg shadow-[0_1px_2px_rgba(0,0,0,0.12)]';
}

export function getCheckboxShapeClass(uiStyle: UiStyle): string {
  return uiStyle === 'helix' ? 'rounded-[4px]' : 'rounded-full';
}

export function getCheckboxCheckedClass(uiStyle: UiStyle): string {
  return uiStyle === 'helix'
    ? 'bg-[#18181A] border-[#18181A] text-white dark:bg-[#F4F4F5] dark:border-[#F4F4F5] dark:text-[#111112]'
    : 'bg-[#1C1C1E] border-[#1C1C1E] text-white dark:bg-[#F2F2F4] dark:border-[#F2F2F4] dark:text-[#161617]';
}

export function getAccentTextClass(uiStyle: UiStyle): string {
  return uiStyle === 'helix'
    ? 'text-[#D93829] dark:text-[#EB5446]'
    : 'text-[#C44536] dark:text-[#DC685A]';
}
