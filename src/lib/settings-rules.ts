/** Profil ayarlarının seçenekleri ve kuralları. Bu dosya hiçbir şey import etmez (node ile denenebilsin diye). */

export type ThemeChoice = 'system' | 'light' | 'dark';

export const THEME_OPTIONS: readonly { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'Sistem' },
  { value: 'light', label: 'Açık' },
  { value: 'dark', label: 'Koyu' },
];

/** Bilinmeyen değer (ör. eski kayıt) sistem temasıdır. */
export function toThemeChoice(value: unknown): ThemeChoice {
  return value === 'light' || value === 'dark' ? value : 'system';
}

export const CITY_MODE_OPTIONS = [
  { value: 'digest', label: 'Günün özeti (her akşam 20:00)' },
  { value: 'instant', label: 'Anında' },
  { value: 'off', label: 'Kapalı' },
] as const;

/** Yarım saatlik seçenekler, veritabanındaki biçimle: "00:00:00" … "23:30:00" */
export const HALF_HOURS: readonly string[] = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}:00`,
);

/** "23:00:00" → "23:00" */
export function timeLabel(time: string): string {
  return time.slice(0, 5);
}

/** Aralığın açıklaması; gece yarısını aşan aralıkta bitiş ertesi gündür. */
export function quietRangeText(start: string, end: string): string {
  const nextDay = timeLabel(end) < timeLabel(start) ? 'ertesi gün ' : '';
  return `${timeLabel(start)} ile ${nextDay}${timeLabel(end)} arasında bildirim gelmez.`;
}
