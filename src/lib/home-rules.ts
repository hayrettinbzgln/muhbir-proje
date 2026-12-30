// Ana sayfanın üst bölümü (şehir, hava, kurlar, manşet): yanıtı okuma ve metne çevirme kuralları.
// Saf modül: testi home-rules.test.ts. Kur saatleri telefonun değil Türkiye'nin saatiyle yazılır (UTC+3).

export type RateCode = 'USD' | 'EUR' | 'GBP' | 'GRAM_ALTIN' | 'CEYREK_ALTIN';

export type Rate = {
  code: string;
  name: string;
  buying: number | null;
  selling: number;
  changePct: number | null;
  /** Fiyatın gerçekten geldiği kaynak: TCMB, Gramhane, Trunçgil */
  source: string;
  /** Kaynağın kendi güncelleme zamanı */
  sourceUpdatedAt: string | null;
  /** Sunucumuzun son başarılı okuması */
  updatedAt: string;
};

export type Weather = {
  temperature: number;
  code: number;
  isDay: boolean;
  max: number;
  min: number;
  updatedAt: string;
};

/** Olayı yazan kanalın en erken haberi */
export type ChannelArticle = { id: string; title: string; url: string; sourceName: string; sortAt: string };

export type Headline = {
  id: string;
  title: string;
  url: string;
  imageUrl: string | null;
  sourceName: string;
  channelCount: number;
  isRead: boolean;
  /** Kim ne zaman yazdı, ilk yazan başta. Boş olabilir (o zaman yalnızca kanal sayısı gösterilir). */
  channels: ChannelArticle[];
};

export type HomeHeader = {
  city: { id: number; name: string } | null;
  weather: Weather | null;
  rates: Rate[];
  headlines: Headline[];
};

/** Bundan eski değer gösterilir ama yanına zamanı yazılır */
const STALE_AFTER_MS = 3 * 60 * 60 * 1000;

type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRow) : []);

function toChannels(v: unknown): ChannelArticle[] {
  return rows(v).flatMap((c) => {
    const id = text(c.id);
    const title = text(c.title);
    const url = text(c.url);
    const sourceName = text(c.source_name);
    const sortAt = text(c.sort_at);
    return id && title && url && sourceName && sortAt ? [{ id, title, url, sourceName, sortAt }] : [];
  });
}

function toWeather(v: unknown): Weather | null {
  if (!isRow(v)) return null;
  const temperature = num(v.temperature);
  const code = num(v.weather_code);
  const max = num(v.temp_max);
  const min = num(v.temp_min);
  const updatedAt = text(v.updated_at);
  if (temperature === null || code === null || max === null || min === null || updatedAt === null) return null;
  return { temperature, code, isDay: v.is_day !== false, max, min, updatedAt };
}

/** get_home_header yanıtını okur. Eksik ya da bozuk parça atlanır, öbür bölümler yine gösterilir. */
export function parseHomeHeader(value: unknown): HomeHeader {
  const root = isRow(value) ? value : {};
  const cityId = isRow(root.city) ? num(root.city.id) : null;
  const cityName = isRow(root.city) ? text(root.city.name) : null;
  return {
    city: cityId !== null && cityName !== null ? { id: cityId, name: cityName } : null,
    weather: toWeather(root.weather),
    rates: rows(root.rates).flatMap((r) => {
      const code = text(r.code);
      const name = text(r.name);
      const selling = num(r.selling);
      const source = text(r.source);
      const updatedAt = text(r.updated_at);
      if (!code || !name || selling === null || !source || !updatedAt) return [];
      return [
        {
          code,
          name,
          buying: num(r.buying),
          selling,
          changePct: num(r.change_pct),
          source,
          sourceUpdatedAt: text(r.source_updated_at),
          updatedAt,
        },
      ];
    }),
    headlines: rows(root.headlines).flatMap((h) => {
      const id = text(h.id);
      const title = text(h.title);
      const url = text(h.url);
      const sourceName = text(h.source_name);
      const channelCount = num(h.channel_count);
      if (!id || !title || !url || !sourceName || channelCount === null) return [];
      return [
        {
          id,
          title,
          url,
          imageUrl: text(h.image_url),
          sourceName,
          channelCount,
          isRead: h.is_read === true,
          channels: toChannels(h.channels),
        },
      ];
    }),
  };
}

// ---------- Sayılar ----------

/** 6029.79 → "6.029,79" */
export function formatNumber(value: number, digits: number): string {
  const [whole, fraction] = Math.abs(value).toFixed(digits).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, '.');
  const sign = value < 0 && /[1-9]/.test(whole + (fraction ?? '')) ? '-' : '';
  return sign + grouped + (fraction ? `,${fraction}` : '');
}

export type Direction = 'up' | 'down' | 'flat';

/** Değişimin yönü ve metni: "%0,91". Bilinmiyorsa null. */
export function changeInfo(changePct: number | null): { direction: Direction; text: string; spoken: string } | null {
  if (changePct === null) return null;
  const percent = `%${formatNumber(Math.abs(changePct), 2)}`;
  if (Math.abs(changePct) < 0.005) return { direction: 'flat', text: percent, spoken: 'değişmedi' };
  return changePct > 0
    ? { direction: 'up', text: percent, spoken: `${percent} arttı` }
    : { direction: 'down', text: percent, spoken: `${percent} azaldı` };
}

export const formatTemperature = (value: number) => `${formatNumber(value, 0)}°`;

// ---------- Zaman ----------

const MONTHS = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
];

/** Türkiye saatiyle parçalar (yaz saati yok, hep UTC+3) */
function istanbul(iso: string): Date | null {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : new Date(time + 3 * 60 * 60 * 1000);
}

/** "25 Aralık" */
export function formatDay(iso: string): string {
  const d = istanbul(iso);
  return d ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}` : '';
}

/** "08.06" */
export function formatClock(iso: string): string {
  const d = istanbul(iso);
  if (!d) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCHours())}.${pad(d.getUTCMinutes())}`;
}

/** "28 Aralık 12.27" */
export function formatDayTime(iso: string): string {
  return `${formatDay(iso)} ${formatClock(iso)}`.trim();
}

/** "TCMB gösterge kuru, 25 Aralık" / "Kaynak: Gramhane, 28 Aralık 12.27" */
export function rateSourceText(rate: Rate): string {
  if (rate.source === 'TCMB') return `TCMB gösterge kuru, ${formatDay(rate.sourceUpdatedAt ?? rate.updatedAt)}`;
  return `Kaynak: ${rate.source}, ${formatDayTime(rate.sourceUpdatedAt ?? rate.updatedAt)}`;
}

export function isStale(iso: string, now: number): boolean {
  return now - Date.parse(iso) > STALE_AFTER_MS;
}

/** Değerin tazeliği: TCMB kuru gün içinde sabittir, bizim okumamıza bakılır; altında kaynağın kendi zamanına. */
export function rateFreshness(rate: Rate): string {
  return rate.source === 'TCMB' ? rate.updatedAt : (rate.sourceUpdatedAt ?? rate.updatedAt);
}

// ---------- Hava ----------

/** WMO hava kodu → simge (SF Symbols) ve Türkçe ad */
export function weatherInfo(code: number, isDay: boolean) {
  if (code === 0) return { symbol: isDay ? 'sun.max' : 'moon.stars', label: 'Açık' } as const;
  if (code <= 2) return { symbol: isDay ? 'cloud.sun' : 'cloud.moon', label: 'Parçalı bulutlu' } as const;
  if (code === 45 || code === 48) return { symbol: 'cloud.fog', label: 'Sisli' } as const;
  if (code >= 51 && code <= 57) return { symbol: 'cloud.drizzle', label: 'Çiseleme' } as const;
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { symbol: 'cloud.rain', label: 'Yağmurlu' } as const;
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { symbol: 'cloud.snow', label: 'Karlı' } as const;
  if (code >= 95) return { symbol: 'cloud.bolt.rain', label: 'Gök gürültülü' } as const;
  return { symbol: 'cloud', label: 'Bulutlu' } as const;
}

// ---------- Özet satırı ----------

const SUMMARY_CODES: readonly string[] = ['USD', 'EUR', 'GRAM_ALTIN'] satisfies RateCode[];

/** Ana sayfadaki kısa satırda gösterilen kurlar */
export function summaryRates(rates: readonly Rate[]): Rate[] {
  return rates.filter((r) => SUMMARY_CODES.includes(r.code));
}

/** Özet satırının altındaki küçük yazı: altının kaynağı (zorunlu) ve bayat değerlerin zamanı */
export function summaryNote(header: HomeHeader, now: number): string {
  const parts: string[] = [];
  const rates = summaryRates(header.rates);
  const gold = rates.find((r) => r.code === 'GRAM_ALTIN');
  if (gold) parts.push(`Altın kaynağı: ${gold.source}`);
  const times = rates.map(rateFreshness).filter((t) => isStale(t, now));
  if (times.length > 0) parts.push(`Kurlar: ${formatDayTime(times.sort((a, b) => Date.parse(a) - Date.parse(b))[0])}`);
  if (header.weather && isStale(header.weather.updatedAt, now)) parts.push(`Hava: ${formatDayTime(header.weather.updatedAt)}`);
  return parts.join(' · ');
}
