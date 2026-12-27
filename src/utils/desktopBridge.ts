import { ActiveReminderPopup, UiStyle } from '../types';

export interface DesktopAppInfo {
  isDesktop: boolean;
  platform: string;
  version: string;
  closeToTray: boolean;
  openAtLogin: boolean;
}

export interface DesktopReminderActionPayload {
  action: 'complete' | 'snooze' | 'locate' | 'dismiss' | 'dismissAll';
  popupId?: string;
  snoozeMode?: '10m' | '30m' | 'tomorrow';
}

interface HelixDesktopBridge {
  isDesktop: boolean;
  platform: string;
  getDesktopInfo: () => Promise<DesktopAppInfo>;
  setDesktopPrefs: (patch: {
    closeToTray?: boolean;
    openAtLogin?: boolean;
  }) => Promise<{ closeToTray: boolean; openAtLogin: boolean }>;
  syncTheme: (theme: { uiStyle: UiStyle; isDark: boolean }) => void;
  syncFloatingReminders: (popups: ActiveReminderPopup[]) => void;
  showNativeNotification: (popup: ActiveReminderPopup) => void;
  focusMainWindow: () => void;
  onReminderAction: (cb: (payload: DesktopReminderActionPayload) => void) => () => void;
  onTrayTriggerTestReminder: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    helixDesktop?: HelixDesktopBridge;
  }
}

export function getDesktopBridge(): HelixDesktopBridge | null {
  if (typeof window === 'undefined') return null;
  return window.helixDesktop?.isDesktop ? window.helixDesktop : null;
}

export function isDesktopApp(): boolean {
  return getDesktopBridge() !== null;
}
