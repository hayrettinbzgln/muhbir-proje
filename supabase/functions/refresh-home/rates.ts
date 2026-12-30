// Kur ve altın yanıtlarını okuma ve doğrulama (saf modül: ağ ve veritabanı yok).
// Kaynaklar: TCMB gösterge kuru (döviz); Gramhane, olmazsa Trunçgil (altın). Tarihler Türkiye saatidir (UTC+3).

import { XMLParser } from 'npm:fast-xml-parser@5.11.2';

export type RateCode = 'USD' | 'EUR' | 'GBP' | 'GRAM_ALTIN' | 'CEYREK_ALTIN';
export const FOREX_CODES = ['USD', 'EUR', 'GBP'] as const;
export const GOLD_CODES = ['GRAM_ALTIN', 'CEYREK_ALTIN'] as const;

export const RATE_NAMES: Record<RateCode, string> = {
  USD: 'Dolar',
  EUR: 'Euro',
  GBP: 'Sterlin',
  GRAM_ALTIN: 'Gram altın',
  CEYREK_ALTIN: 'Çeyrek altın',
};

export interface Quote {
  buying: number;
  selling: number;
  changePct: number | null;
}

/** at: kaynağın KENDİ güncelleme zamanı (bizim okuma zamanımız değil) */
export interface Quotes {
  at: Date;
  quotes: Partial<Record<RateCode, Quote>>;
}

/** Alış-satış farkı bundan büyükse değer bozuktur */
const MAX_SPREAD = 0.25;
/** Kaynağın verdiği günlük değişim bundan büyükse yazılmaz (null) */
const MAX_CHANGE_PCT = 20;
/** Eski değerden bu orandan fazla sapan yeni değer yazılmaz... */
const MAX_JUMP = 0.2;
/** ...ama eski değer bu kadar bayatladıysa karşılaştırma anlamını yitirir */
const JUMP_CHECK_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const FUTURE_TOLERANCE_MS = 10 * 60 * 1000;

const round2 = (n: number) => Math.round(n * 100) / 100;

function toQuote(buying: unknown, selling: unknown, change: unknown): Quote | null {
  if (typeof buying !== 'number' || typeof selling !== 'number') return null;
  if (!Number.isFinite(buying) || !Number.isFinite(selling) || buying <= 0 || selling < buying) return null;
  if ((selling - buying) / buying > MAX_SPREAD) return null;
  const changePct =
    typeof change === 'number' && Number.isFinite(change) && Math.abs(change) <= MAX_CHANGE_PCT ? round2(change) : null;
  return { buying, selling, changePct };
}

/** "2026-12-28 12:15:59" (Türkiye saati) → Date */
function istanbulTime(value: unknown, now: Date): Date {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)) throw new Error('güncelleme zamanı okunamadı');
  const at = new Date(value.replace(' ', 'T') + '+03:00');
  if (Number.isNaN(at.getTime()) || at.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
    throw new Error('güncelleme zamanı geçersiz');
  }
  return at;
}

// ---------- TCMB ----------

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: (name) => name === 'Currency',
});

/** Bülten 15:30'da yayımlanır; kaynağın zamanı olarak bültenin günü + 15:30 yazılır. */
export function parseTcmb(text: string, now: Date): Quotes {
  const root = xml.parse(text)?.Tarih_Date;
  const date = /^(\d\d)\.(\d\d)\.(\d{4})$/.exec(root?.['@_Tarih'] ?? '');
  if (!date || !Array.isArray(root.Currency)) throw new Error('TCMB bülteni beklenen biçimde değil');
  const at = new Date(`${date[3]}-${date[2]}-${date[1]}T15:30:00+03:00`);
  if (Number.isNaN(at.getTime()) || at.getTime() > now.getTime() + 24 * 60 * 60 * 1000) throw new Error('TCMB bülten tarihi geçersiz');
  const quotes: Quotes['quotes'] = {};
  for (const code of FOREX_CODES) {
    const row = root.Currency.find((c: Record<string, unknown>) => c['@_Kod'] === code);
    const unit = Number(row?.Unit);
    const quote = unit > 0 ? toQuote(Number(row.ForexBuying || NaN) / unit, Number(row.ForexSelling || NaN) / unit, null) : null;
    if (quote) quotes[code] = quote;
  }
  if (Object.keys(quotes).length === 0) throw new Error('TCMB bülteninde kur yok');
  return { at, quotes };
}

/** Bir günün arşiv bülteni: ".../kurlar/202612/25122026.xml" */
export function tcmbArchiveUrl(day: Date): string {
  const [y, m, d] = istanbulDay(day).split('-');
  return `https://www.tcmb.gov.tr/kurlar/${y}${m}/${d}${m}${y}.xml`;
}

/** Türkiye saatine göre gün: "2026-12-25" */
export function istanbulDay(date: Date): string {
  return new Date(date.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Bültenden önceki hafta içi günler, yeniden eskiye (resmî tatiller 404 döner, sıradakine geçilir). */
export function previousWeekdays(from: Date, count: number): Date[] {
  const days: Date[] = [];
  for (let d = new Date(from); days.length < count; ) {
    d = new Date(d.getTime() - 24 * 60 * 60 * 1000);
    const weekday = new Date(d.getTime() + 3 * 60 * 60 * 1000).getUTCDay();
    if (weekday !== 0 && weekday !== 6) days.push(d);
  }
  return days;
}

export function changePct(current: number, previous: number): number {
  return round2(((current - previous) / previous) * 100);
}

// ---------- Altın ----------

function goldQuotes(at: Date, gram: Quote | null, quarter: Quote | null): Quotes {
  const quotes: Quotes['quotes'] = {};
  if (gram) quotes.GRAM_ALTIN = gram;
  // Çeyrek altın 1,75 g ve 22 ayardır (≈ 1,6 gram has). Oran bunun çok dışındaysa ürünler karışmıştır.
  if (quarter && (!gram || (quarter.selling / gram.selling > 1.3 && quarter.selling / gram.selling < 2.2))) {
    quotes.CEYREK_ALTIN = quarter;
  }
  if (Object.keys(quotes).length === 0) throw new Error('altın fiyatı beklenen biçimde değil');
  return { at, quotes };
}

/** v1 ve v2 yanıtı aynıdır. */
export function parseGramhane(text: string, now: Date): Quotes {
  const data = JSON.parse(text);
  if (data?.meta?.status !== 'success') throw new Error('Gramhane yanıtı başarısız');
  const gram = data.kurlar?.ALTIN;
  const quarter = data.ziynet_ve_diger?.['Çeyrek (Yeni)'];
  return goldQuotes(
    istanbulTime(data.meta.tarih, now),
    toQuote(gram?.alis, gram?.satis, gram?.yuzde),
    toQuote(quarter?.alis, quarter?.satis, quarter?.yuzde),
  );
}

export function parseTruncgil(text: string, now: Date): Quotes {
  const data = JSON.parse(text);
  const gram = data?.GRA;
  const quarter = data?.CEYREKALTIN;
  return goldQuotes(
    istanbulTime(data?.Update_Date, now),
    toQuote(gram?.Buying, gram?.Selling, gram?.Change),
    toQuote(quarter?.Buying, quarter?.Selling, quarter?.Change),
  );
}

// ---------- Eski değerle karşılaştırma ----------

export interface StoredRate {
  code: string;
  selling: number | null;
  change_pct: number | null;
  source_updated_at: string | null;
  updated_at: string;
}

/** Yeni değer eskisinden aşırı saptıysa true: yazılmaz, eski değer kalır. */
export function isOutlier(selling: number, old: StoredRate | undefined, now: Date): boolean {
  if (!old?.selling || now.getTime() - Date.parse(old.updated_at) > JUMP_CHECK_MAX_AGE_MS) return false;
  return Math.abs(selling - old.selling) / old.selling > MAX_JUMP;
}
