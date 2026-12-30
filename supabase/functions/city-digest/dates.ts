// Eski günün haberi mi? (saf modül; testi tests/city_digest_test.ts)
//
// Bazı siteler aylar önceki olayı yeni haber gibi yayımlıyor. Metinde açık tarih varsa ve en yenisi günler öncesindeyse haber özete girmez.
// Eski bir tarihe yalnızca gönderme yapan yeni haber (yıl dönümü, dava, "4 ay sonra", kayıp araması) elenmez.

import { trFold } from './places.ts';

/** En yeni tarihi bundan eski olan haber elenir (gün) */
export const MAX_DATE_AGE_DAYS = 3;
const DAY_MS = 86_400_000;

const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
// "26 Ekim", "26 Ekim 2026", "26.10.2026"
const WRITTEN = new RegExp(`(?<![\\d.,])(\\d{1,2})\\s+(${MONTHS.join('|')})(?!\\p{L})(?:\\s+(\\d{4})(?!\\d))?`, 'gu');
const NUMERIC = /(?<![\d.,/])(\d{1,2})[./](\d{1,2})[./](\d{4})(?!\d)/g;

/** Gün adı değil, özel ad: "6 Şubat depremleri", "5 Ocak Stadyumu" */
const NAMED_DAYS = new Set(['6 şubat', '18 mart', '23 nisan', '1 mayıs', '19 mayıs', '15 temmuz', '30 ağustos', '29 ekim', '10 kasım']);
const PLACE_AFTER = /^['’]?\p{L}*\s+(?:mahalle|cadde|bulvar|sokak|sokağ|meydan|park|köprü|stad|okul|ilkokul|ortaokul|lise|üniversite|hastane|kapalı)/u;

/** Eski tarih haberin günü değil, geçmişe göndermedir */
const LOOKS_BACK = new RegExp(
  [
    'yıl ?dönüm', '\\d+[’\']?\\S* yılı', '(?<!\\p{L})an(?:ma|ıl)(?:dı|ıyor|acak|ma|mak|a|sı)', 'bu yana', '(?<!\\p{L})beri(?!\\p{L})',
    '(?:gün|hafta|ay|yıl) sonra', 'mahkeme', 'duruşma', '(?<!\\p{L})dava', 'iddianame', '(?<!\\p{L})ceza(?!evi)', 'tazminat', 'tutuklan', 'firari',
    'kayıp', 'haber alınama', '\\p{L}m[ıiuü]şt[ıiuü]',
  ].join('|'),
  'u',
);

const turkeyDay = (ms: number) => Math.floor((ms + 3 * 3_600_000) / DAY_MS);

/** Takvim günü (1970'ten beri gün sayısı); 31 Şubat gibi olmayan günde null */
function dayNumber(year: number, month: number, day: number): number | null {
  const ms = Date.UTC(year, month - 1, day);
  const d = new Date(ms);
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? ms / DAY_MS : null;
}

/** Metindeki açık tarihler. Yıl yazmıyorsa bugüne en yakın yıl alınır: aralıkta "18 Ocak" gelecek aydır. */
export function datesIn(text: string, now: number): number[] {
  const today = turkeyDay(now);
  const thisYear = new Date(today * DAY_MS).getUTCFullYear();
  const folded = trFold(text);
  const days: number[] = [];
  for (const m of folded.matchAll(WRITTEN)) {
    const month = MONTHS.indexOf(m[2]) + 1;
    if (PLACE_AFTER.test(folded.slice(m.index + m[0].length))) continue;
    if (m[3]) {
      const day = dayNumber(Number(m[3]), month, Number(m[1]));
      if (day !== null) days.push(day);
      continue;
    }
    if (NAMED_DAYS.has(`${Number(m[1])} ${m[2]}`)) continue;
    const near = [thisYear - 1, thisYear, thisYear + 1]
      .map((year) => dayNumber(year, month, Number(m[1])))
      .filter((day) => day !== null)
      .sort((a, b) => Math.abs(a - today) - Math.abs(b - today))[0];
    if (near !== undefined) days.push(near);
  }
  for (const m of folded.matchAll(NUMERIC)) {
    const day = dayNumber(Number(m[3]), Number(m[2]), Number(m[1]));
    if (day !== null) days.push(day);
  }
  return days;
}

export function isStaleNews(text: string, now: number): boolean {
  const days = datesIn(text, now);
  if (days.length === 0 || Math.max(...days) >= turkeyDay(now) - MAX_DATE_AGE_DAYS) return false;
  return !LOOKS_BACK.test(trFold(text));
}
