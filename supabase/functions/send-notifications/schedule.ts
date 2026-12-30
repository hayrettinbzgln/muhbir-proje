// Gönderim zamanı: sessiz saatler ve akşam özetinin en erken saati. Türkiye bütün yıl UTC+3.

import { DIGEST_HOUR } from './config.ts';

export interface QuietHours {
  quiet: boolean;
  /** "23:00:00" biçiminde Türkiye saati */
  start: string;
  end: string;
}

const MINUTE = 60_000;
const DAY = 1_440 * MINUTE;
const TURKEY_OFFSET = 180 * MINUTE;

function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** Zaman sessiz saatteyse bitiş anı, değilse dakika başına yuvarlanmış hâli. Bitiş dakikası artık sessiz değildir. */
export function afterQuiet(at: number, hours: QuietHours): number {
  const floored = Math.floor(at / MINUTE) * MINUTE;
  if (!hours.quiet) return floored;
  const start = minutesOf(hours.start);
  const end = minutesOf(hours.end);
  const midnight = Math.floor((floored + TURKEY_OFFSET) / DAY) * DAY - TURKEY_OFFSET;
  const minute = (floored - midnight) / MINUTE;
  if (start < end) return minute >= start && minute < end ? midnight + end * MINUTE : floored;
  if (start > end) {
    if (minute >= start) return midnight + DAY + end * MINUTE;
    if (minute < end) return midnight + end * MINUTE;
  }
  return floored; // başlangıç = bitiş: sessiz süre yok
}

export function scheduleFor(now: number, hours: QuietHours): { at: string; digest_at: string } {
  const midnight = Math.floor((now + TURKEY_OFFSET) / DAY) * DAY - TURKEY_OFFSET;
  const digest = Math.max(now, midnight + DIGEST_HOUR * 60 * MINUTE);
  return {
    at: new Date(afterQuiet(now, hours)).toISOString(),
    digest_at: new Date(afterQuiet(digest, hours)).toISOString(),
  };
}
