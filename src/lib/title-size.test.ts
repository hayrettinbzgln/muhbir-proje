import assert from 'node:assert/strict';
import { test } from 'node:test';

import { headlineSize, screenTitleSize, welcomeTitleSize } from './title-size.ts';

const size = (title: string, width = 318, scale = 1) => headlineSize(title, width, scale).fontSize;

test('manşet boyu harf sayısına göre', () => {
  assert.equal(size('a b '.repeat(7)), 58); // 28
  assert.equal(size('a b '.repeat(12)), 46); // 48
  assert.equal(size('a b '.repeat(13)), 36); // 52
});

test('sığmayan kelime boyu küçültür', () => {
  assert.equal(size('Balıkesir’de deprem'), 58);
  assert.equal(size('Cumhurbaşkanlığı'), 36);
  assert.ok(size('Cumhurbaşkanlığı', 318, 1.2) < 36);
});

test('sekme başlıkları 390 genişlikte aynı boyda', () => {
  const margins = 48;
  const button = 64; // Takip'te +, Bugün'de arama
  assert.equal(screenTitleSize('Bugün', 390 - margins - button).fontSize, 46);
  assert.equal(screenTitleSize('Takip', 390 - margins - button).fontSize, 46);
  for (const title of ['Bildirimler', 'Kaydedilenler', 'Profil']) {
    assert.equal(screenTitleSize(title, 390 - margins).fontSize, 46, title);
  }
});

test('sığmayan kullanıcı adı küçülür', () => {
  assert.ok(screenTitleSize('Abdurrahmangazioğulları', 342).fontSize < 46);
});

test('karşılama başlığı 40, uzun ad küçülür', () => {
  assert.equal(welcomeTitleSize('Tekrar hoş geldin, Deniz', 256).fontSize, 40);
  assert.ok(welcomeTitleSize('Aramıza hoş geldin, Abdurrahmangazioğulları', 326).fontSize < 40);
});
