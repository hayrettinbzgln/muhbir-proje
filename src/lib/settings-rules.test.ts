// Çalıştırma: node --test src/lib/settings-rules.test.ts
// Bu dosya hiçbir yerden içe aktarılmaz; uygulama paketine girmez.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { HALF_HOURS, quietRangeText, toThemeChoice } from './settings-rules.ts';

test('yarım saatlik liste', () => {
  assert.equal(HALF_HOURS.length, 48);
  assert.equal(new Set(HALF_HOURS).size, 48);
  assert.deepEqual([HALF_HOURS[0], HALF_HOURS[1], HALF_HOURS[16], HALF_HOURS[47]], ['00:00:00', '00:30:00', '08:00:00', '23:30:00']);
});

test('sessiz saat açıklaması gece yarısını aşan aralığı söyler', () => {
  assert.equal(quietRangeText('23:00:00', '08:00:00'), '23:00 ile ertesi gün 08:00 arasında bildirim gelmez.');
  assert.equal(quietRangeText('13:00:00', '14:30:00'), '13:00 ile 14:30 arasında bildirim gelmez.');
});

test('bilinmeyen tema sistem sayılır', () => {
  assert.deepEqual(['dark', 'light', 'system', 'mor', null].map(toThemeChoice), ['dark', 'light', 'system', 'system', 'system']);
});
