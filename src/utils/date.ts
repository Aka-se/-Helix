export const TODAY_ISO = '2026-12-17';

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(iso: string, delta: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + delta);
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

const WEEKDAY_NAMES_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function getWeekdayLabel(iso: string): string {
  return WEEKDAY_NAMES_ZH[parseISODate(iso).getDay()];
}

export function formatShortDate(iso: string): string {
  if (!iso) return '未排期';
  const [, m, d] = iso.split('-');
  return `${m}/${d}`;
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
