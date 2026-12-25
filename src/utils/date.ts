import { Project } from '../types';

export function formatISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISO(): string {
  return formatISODate(new Date());
}

export function getCurrentHourFloat(): number {
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y || new Date().getFullYear(), (m || 1) - 1, d || 1);
}

export function addDays(iso: string, delta: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + delta);
  return formatISODate(d);
}

export function addMonths(iso: string, delta: number): string {
  const d = parseISODate(iso);
  const targetDay = d.getDate();
  const targetMonth = d.getMonth() + delta;
  const firstOfTarget = new Date(d.getFullYear(), targetMonth, 1);
  const daysInTargetMonth = new Date(
    firstOfTarget.getFullYear(),
    firstOfTarget.getMonth() + 1,
    0
  ).getDate();
  firstOfTarget.setDate(Math.min(targetDay, daysInTargetMonth));
  return formatISODate(firstOfTarget);
}

export function getRelativeDaysInfo(
  targetIso: string,
  todayIso: string
): { label: string; urgent: boolean; overdue: boolean } {
  if (!targetIso) return { label: '未设节点', urgent: false, overdue: false };
  const target = parseISODate(targetIso);
  const today = parseISODate(todayIso);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  if (diffDays < 0) {
    return { label: `逾期 ${Math.abs(diffDays)}天`, urgent: true, overdue: true };
  }
  if (diffDays === 0) {
    return { label: '今日到期', urgent: true, overdue: false };
  }
  if (diffDays === 1) {
    return { label: '明天', urgent: true, overdue: false };
  }
  if (diffDays <= 7) {
    return { label: `剩 ${diffDays}天`, urgent: diffDays <= 2, overdue: false };
  }
  return { label: formatShortDate(targetIso), urgent: false, overdue: false };
}

export function getNextMondayISO(fromIso: string): string {
  const d = parseISODate(fromIso);
  const day = d.getDay(); // 0 = Sun, 1 = Mon...
  const diff = day === 0 ? 1 : 8 - day;
  d.setDate(d.getDate() + diff);
  return formatISODate(d);
}

export function getWeekDays(anchorIso: string): string[] {
  const d = parseISODate(anchorIso);
  const day = d.getDay(); // 0 = Sun, 1 = Mon...
  const diffToMon = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + diffToMon);
  return Array.from({ length: 7 }, (_, i) => {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    return formatISODate(cur);
  });
}

export interface CalendarCell {
  iso: string;
  dayNum: number;
  inCurrentMonth: boolean;
}

export function getMonthCalendarGrid(year: number, monthIndex0: number): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex0, 1);
  const dayOfWeek = firstOfMonth.getDay(); // 0 Sun..6 Sat
  const offsetToMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const start = new Date(year, monthIndex0, 1 - offsetToMon);

  return Array.from({ length: 42 }, (_, i) => {
    const cur = new Date(start);
    cur.setDate(start.getDate() + i);
    return {
      iso: formatISODate(cur),
      dayNum: cur.getDate(),
      inCurrentMonth: cur.getMonth() === monthIndex0 && cur.getFullYear() === year,
    };
  });
}

export function formatYearMonthZh(year: number, monthIndex0: number): string {
  return `${year}年${String(monthIndex0 + 1).padStart(2, '0')}月`;
}

const WEEKDAY_NAMES_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function getWeekdayLabel(iso: string): string {
  return WEEKDAY_NAMES_ZH[parseISODate(iso).getDay()];
}

export function formatShortDate(iso: string): string {
  if (!iso) return '未排期';
  const parts = iso.split('-');
  if (parts.length < 3) return iso;
  return `${parts[1]}/${parts[2]}`;
}

export function formatChineseDateFull(iso: string): string {
  const d = parseISODate(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}.${m}.${day} ${WEEKDAY_NAMES_ZH[d.getDay()]}`;
}

export function formatHourSlot(hour?: number): string {
  if (hour === undefined || Number.isNaN(hour)) return '全天';
  const h = Math.floor(hour);
  const m = Math.round((hour - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getNextProjectCode(projects: Project[]): string {
  let maxNum = 0;
  for (const p of projects) {
    const parsed = parseInt(p.code, 10);
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
  }
  return String(maxNum + 1).padStart(2, '0');
}
