/** İnternetsiz kullanımın saf kuralları: saklanan kayıt, oturum ve şerit metni. Testi offline-rules.test.ts. */
import { formatClock, formatDay } from './home-rules.ts';

/** Saklanan verinin biçimi değişince artırılır; eski kayıtlar yok sayılır ve silinir */
const VERSION = 1;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_AGE_MS = 7 * DAY_MS;

export type OfflineRecord = { savedAt: number; data: unknown };

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);

export function encodeRecord(userId: string, record: OfflineRecord): string {
  return JSON.stringify({ version: VERSION, userId, ...record });
}

/** Bozuk, eski, başka sürümle yazılmış ya da başka kullanıcının kaydı için null */
export function decodeRecord(raw: string | null, userId: string, now: number): OfflineRecord | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRow(value) || value.version !== VERSION || value.userId !== userId) return null;
  const { savedAt, data } = value;
  if (typeof savedAt !== 'number' || data === undefined || data === null) return null;
  // Gelecekten kayıt: telefonun saati değişmiş
  if (now - savedAt > MAX_AGE_MS || savedAt - now > DAY_MS) return null;
  return { savedAt, data };
}

/** Saklanan satırlar. Birinde bile `keys` alanlarından biri yazı değilse liste bozuk sayılır (null). */
export function parseRows<T>(value: unknown, keys: readonly (keyof T & string)[]): T[] | null {
  if (!Array.isArray(value)) return null;
  return value.every((row) => isRow(row) && keys.every((key) => typeof row[key] === 'string')) ? (value as T[]) : null;
}

/** Telefondaki oturum metni. Kullanıcısı ya da yenileme anahtarı yoksa oturum sayılmaz. */
export function restoreSession<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRow(value) || !isRow(value.user)) return null;
    return typeof value.user.id === 'string' && typeof value.refresh_token === 'string' ? (value as T) : null;
  } catch {
    return null;
  }
}

// ---------- "22.15'te" ----------

const ONES = ['da', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'];
/** 10, 20, 30, 40, 50 */
const TENS = ['', 'da', 'de', 'da', 'ta', 'de'];

const numberSuffix = (n: number) => (n % 10 === 0 && n > 0 ? TENS[n / 10] : ONES[n % 10]);

/** Saatin sonuna gelen ek, okunan son sayıya uyar: 22.15'te (on beş), 09.00'da (dokuz), 00.00'da (sıfır) */
export function clockSuffix(clock: string): string {
  const [hour, minute] = clock.split('.').map(Number);
  return numberSuffix(minute === 0 ? hour : minute);
}

/** "22.15'te", "dün 22.15'te", "27 Aralık 22.15'te" (Türkiye saatiyle) */
export function whenTaken(at: number, now: number): string {
  const iso = new Date(at).toISOString();
  const clock = formatClock(iso);
  const time = `${clock}'${clockSuffix(clock)}`;
  const day = formatDay(iso);
  if (day === formatDay(new Date(now).toISOString())) return time;
  return `${day === formatDay(new Date(now - DAY_MS).toISOString()) ? 'dün' : day} ${time}`;
}
