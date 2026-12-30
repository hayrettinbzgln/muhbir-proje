// Open-Meteo isteği ve yanıtı (saf modül). Bütün iller tek istekle gelir; ücretsiz sınırda her il ayrı çağrı sayılır:
// saatte bir 81 il = günde 1.944 (sınır 10.000).

export interface City {
  id: number;
  latitude: number;
  longitude: number;
}

export interface CityWeather {
  city_id: number;
  temperature: number;
  weather_code: number;
  is_day: boolean;
  temp_max: number;
  temp_min: number;
  observed_at: string;
}

export function weatherUrl(cities: readonly City[]): string {
  const params = new URLSearchParams({
    latitude: cities.map((c) => c.latitude.toFixed(4)).join(','),
    longitude: cities.map((c) => c.longitude.toFixed(4)).join(','),
    current: 'temperature_2m,weather_code,is_day',
    daily: 'temperature_2m_max,temperature_2m_min',
    timezone: 'Europe/Istanbul',
    forecast_days: '1',
    timeformat: 'unixtime',
  });
  return `https://api.open-meteo.com/v1/forecast?${params}`;
}

const isTemperature = (v: unknown): v is number => typeof v === 'number' && v > -60 && v < 60;

/** Yanıt istekteki sırayla gelir. Bozuk il atlanır (eski değeri kalır); sayı tutmuyorsa hiçbiri yazılmaz. */
export function parseWeather(text: string, cities: readonly City[], now: Date): CityWeather[] {
  const parsed = JSON.parse(text);
  const list = Array.isArray(parsed) ? parsed : [parsed];
  if (list.length !== cities.length) throw new Error(`hava yanıtı ${cities.length} yerine ${list.length} il içeriyor`);
  const rows: CityWeather[] = [];
  list.forEach((entry, i) => {
    const temperature = entry?.current?.temperature_2m;
    const code = entry?.current?.weather_code;
    const day = entry?.current?.is_day;
    const max = entry?.daily?.temperature_2m_max?.[0];
    const min = entry?.daily?.temperature_2m_min?.[0];
    const time = entry?.current?.time;
    if (!isTemperature(temperature) || !isTemperature(max) || !isTemperature(min) || min > max) return;
    if (!Number.isInteger(code) || code < 0 || code > 99 || (day !== 0 && day !== 1)) return;
    if (typeof time !== 'number' || Math.abs(now.getTime() - time * 1000) > 3 * 60 * 60 * 1000) return;
    rows.push({
      city_id: cities[i].id,
      temperature,
      weather_code: code,
      is_day: day === 1,
      temp_max: max,
      temp_min: min,
      observed_at: new Date(time * 1000).toISOString(),
    });
  });
  if (rows.length === 0) throw new Error('hava yanıtı beklenen biçimde değil');
  return rows;
}
