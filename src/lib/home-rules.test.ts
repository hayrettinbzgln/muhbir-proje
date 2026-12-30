import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  changeInfo,
  formatClock,
  formatDayTime,
  formatNumber,
  parseHomeHeader,
  rateSourceText,
  summaryNote,
  summaryRates,
  weatherInfo,
} from './home-rules.ts';

const NOW = Date.parse('2026-12-28T09:30:00Z');
const usd = {
  code: 'USD', name: 'Dolar', buying: 51.4565, selling: 51.5492, change_pct: 0.08, source: 'TCMB',
  source_updated_at: '2026-12-25T12:30:00+00:00', updated_at: '2026-12-28T09:27:19+00:00',
};
const gold = {
  code: 'GRAM_ALTIN', name: 'Gram altın', buying: 5994.23, selling: 6029.79, change_pct: -0.9, source: 'Gramhane',
  source_updated_at: '2026-12-28T09:26:59+00:00', updated_at: '2026-12-28T09:27:19+00:00',
};
const weather = { temperature: 6.6, weather_code: 3, is_day: true, temp_max: 7, temp_min: 5.3, updated_at: '2026-12-28T09:27:19+00:00' };

test('boş ya da bozuk yanıt ekranı bozmaz', () => {
  const empty = { city: null, weather: null, rates: [], headlines: [] };
  assert.deepEqual(parseHomeHeader(null), empty);
  assert.deepEqual(parseHomeHeader({ city: { id: 'x' }, weather: {}, rates: [{ code: 'USD' }], headlines: [{}] }), empty);
});

test('bir bölüm boşken öbürleri gelir', () => {
  const header = parseHomeHeader({ city: { id: 34, name: 'İstanbul' }, weather: null, rates: [usd, gold], headlines: null });
  assert.equal(header.city?.name, 'İstanbul');
  assert.deepEqual(summaryRates(header.rates).map((r) => r.code), ['USD', 'GRAM_ALTIN']);
});

test('manşetin kanalları: bozuk olan atlanır, hiç yoksa liste boştur', () => {
  const headline = { id: 'h', title: 'Olay', url: 'https://a.com/1', image_url: null, source_name: 'NTV', channel_count: 3 };
  const channel = { id: 'c', title: 'Başlık', url: 'https://b.com/1', source_name: 'Habertürk', sort_at: '2026-12-28T05:06:00Z' };
  const [with1, none] = parseHomeHeader({
    headlines: [{ ...headline, channels: [channel, { id: 'x' }] }, headline],
  }).headlines;
  assert.deepEqual(with1.channels.map((c) => [c.sourceName, formatClock(c.sortAt)]), [['Habertürk', '08.06']]);
  assert.deepEqual(none.channels, []);
});

test('sayılar Türkçe yazılır', () => {
  assert.equal(formatNumber(6029.79, 2), '6.029,79');
  assert.equal(formatNumber(1234567, 0), '1.234.567');
  assert.equal(formatNumber(-0.4, 0), '0');
  assert.equal(formatNumber(-3.6, 0), '-4');
});

test('değişim yönü', () => {
  assert.equal(changeInfo(null), null);
  assert.deepEqual(changeInfo(-0.9), { direction: 'down', text: '%0,90', spoken: '%0,90 azaldı' });
  assert.equal(changeInfo(0)?.direction, 'flat');
});

test('kaynak ve zaman Türkiye saatiyle', () => {
  const [u, g] = parseHomeHeader({ rates: [usd, gold] }).rates;
  assert.equal(rateSourceText(u), 'TCMB gösterge kuru, 25 Aralık');
  assert.equal(rateSourceText(g), 'Kaynak: Gramhane, 28 Aralık 12.26');
  assert.equal(formatDayTime('2026-12-28T22:05:00Z'), '29 Aralık 01.05');
});

test('taze veride yalnızca altın kaynağı, bayatta zaman da yazılır', () => {
  const fresh = parseHomeHeader({ weather, rates: [usd, gold] });
  assert.equal(summaryNote(fresh, NOW), 'Altın kaynağı: Gramhane');
  assert.equal(
    summaryNote(fresh, NOW + 4 * 3_600_000),
    'Altın kaynağı: Gramhane · Kurlar: 28 Aralık 12.26 · Hava: 28 Aralık 12.27',
  );
});

test('hava kodları', () => {
  assert.equal(weatherInfo(0, false).symbol, 'moon.stars');
  assert.equal(weatherInfo(3, true).label, 'Bulutlu');
  assert.equal(weatherInfo(81, true).label, 'Yağmurlu');
  assert.equal(weatherInfo(75, true).label, 'Karlı');
  assert.equal(weatherInfo(96, true).label, 'Gök gürültülü');
});
