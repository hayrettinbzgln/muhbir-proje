import assert from 'node:assert/strict';
import { test } from 'node:test';

import { clockSuffix, decodeRecord, encodeRecord, parseRows, restoreSession, whenTaken } from './offline-rules.ts';

const NOW = Date.parse('2026-12-29T19:15:00Z'); // İstanbul'da 22.15
const DAY = 24 * 60 * 60 * 1000;

test('kayıt yalnızca sahibine ve 7 gün boyunca açılır', () => {
  const raw = encodeRecord('a', { savedAt: NOW, data: [1] });
  assert.deepEqual(decodeRecord(raw, 'a', NOW + 7 * DAY), { savedAt: NOW, data: [1] });
  assert.equal(decodeRecord(raw, 'a', NOW + 7 * DAY + 1), null);
  assert.equal(decodeRecord(raw, 'b', NOW), null);
  // Telefonun saati geri alınmış
  assert.equal(decodeRecord(raw, 'a', NOW - 2 * DAY), null);
});

test('bozuk ya da başka sürümle yazılmış kayıt yok sayılır', () => {
  const good = JSON.parse(encodeRecord('a', { savedAt: NOW, data: [1] }));
  assert.equal(decodeRecord(JSON.stringify({ ...good, version: 99 }), 'a', NOW), null);
  assert.equal(decodeRecord(JSON.stringify({ ...good, savedAt: 'dün' }), 'a', NOW), null);
  assert.equal(decodeRecord(JSON.stringify({ ...good, data: null }), 'a', NOW), null);
  for (const raw of [null, '', '{yarım', '[]', 'null', '5']) assert.equal(decodeRecord(raw, 'a', NOW), null);
});

test('bozuk satırı olan liste hiç kullanılmaz', () => {
  type Row = { id: string; title: string };
  assert.deepEqual(parseRows<Row>([{ id: '1', title: 'x' }], ['id', 'title']), [{ id: '1', title: 'x' }]);
  assert.deepEqual(parseRows<Row>([], ['id']), []);
  assert.equal(parseRows<Row>([{ id: '1', title: 'x' }, { id: 2 }], ['id', 'title']), null);
  assert.equal(parseRows<Row>([null], ['id']), null);
  assert.equal(parseRows<Row>({ id: '1' }, ['id']), null);
});

test('telefondaki oturum silinmediyse süresi dolmuş olsa da kullanılır', () => {
  const session = { user: { id: 'a' }, refresh_token: 'r', expires_at: 1 };
  assert.deepEqual(restoreSession(JSON.stringify(session)), session);
  for (const raw of [null, '', '{', '{}', JSON.stringify({ user: { id: 'a' } }), JSON.stringify({ refresh_token: 'r' })]) {
    assert.equal(restoreSession(raw), null);
  }
});

test('saat eki okunan son sayıya uyar', () => {
  const expected = {
    '22.15': 'te', '10.10': 'da', '00.00': 'da', '09.00': 'da', '22.00': 'de', '13.00': 'te', '20.00': 'de', '10.00': 'da',
    '08.01': 'de', '08.02': 'de', '08.03': 'te', '08.04': 'te', '08.06': 'da', '08.07': 'de', '08.08': 'de', '08.09': 'da',
    '08.20': 'de', '08.30': 'da', '08.40': 'ta', '08.50': 'de', '08.59': 'da',
  };
  for (const [clock, suffix] of Object.entries(expected)) assert.equal(clockSuffix(clock), suffix, clock);
});

test('ne zaman alındığı: bugün, dün, daha eski (Türkiye saatiyle)', () => {
  assert.equal(whenTaken(NOW - 5 * 60_000, NOW), "22.10'da");
  assert.equal(whenTaken(NOW - DAY, NOW), "dün 22.15'te");
  assert.equal(whenTaken(NOW - 2 * DAY, NOW), "27 Aralık 22.15'te");
  // İstanbul'da gece yarısı geçti: UTC'de hâlâ aynı gün
  assert.equal(whenTaken(NOW, Date.parse('2026-12-29T21:30:00Z')), "dün 22.15'te");
});
