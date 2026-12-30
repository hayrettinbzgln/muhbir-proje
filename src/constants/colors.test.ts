import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { Colors, WelcomeColors } from './colors.ts';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

for (const [name, c] of Object.entries(Colors)) {
  test(`${name}: yazı renkleri zeminde ve gömük yüzeyde okunur (en az 4,5)`, () => {
    for (const key of ['text', 'textSecondary', 'accent', 'danger', 'positive'] as const) {
      assert.ok(contrast(c[key], c.background) >= 4.5, `${key} / background`);
      assert.ok(contrast(c[key], c.surface) >= 4.5, `${key} / surface`);
    }
  });
  test(`${name}: başarı ve artış vurgu yeşiliyle aynıdır`, () => {
    assert.equal(c.positive, c.accent);
  });
  test(`${name}: dolu düğmelerin yazısı okunur`, () => {
    assert.ok(contrast(c.onAccent, c.accentFill) >= 4.5);
    // Düğme ve kutu zeminden ayrılır
    assert.ok(contrast(c.accentFill, c.background) >= 3);
    // Tehlikeli düğme: zemin rengi yazı olarak kullanılır
    assert.ok(contrast(c.background, c.danger) >= 4.5);
  });
}

test('karşılama yazısı zeminde okunur', () => {
  for (const { background, text } of Object.values(WelcomeColors)) assert.ok(contrast(text, background) >= 4.5);
});

test('muhabir çizimlerinin renkleri paletle aynı', () => {
  for (const [scheme, suffix] of [['light', 'acik'], ['dark', 'koyu']] as const) {
    const { background, text, accentFill } = Colors[scheme];
    const welcome = WelcomeColors[scheme];
    const colorsOf = (name: string) => {
      const svg = readFileSync(new URL(`../../assets/images/muhabir/${name}-${suffix}.svg`, import.meta.url), 'utf8');
      return [...new Set(svg.match(/#[0-9a-f]{3,8}\b/gi)?.map((c) => c.toUpperCase()))].sort();
    };
    assert.deepEqual(colorsOf('bas'), [background, text, accentFill].sort());
    assert.deepEqual(colorsOf('eller'), [background, text].sort());
    // Boş ekran pozları
    for (const pose of ['ag', 'kayit', 'mercek', 'soru', 'uyku']) {
      assert.deepEqual(colorsOf(`${pose}-muhabir`), [background, text, accentFill].sort());
    }
    for (const pose of ['ag', 'kayit']) assert.deepEqual(colorsOf(`${pose}-parca`), [background, accentFill].sort());
    assert.deepEqual(colorsOf('mercek-parca'), [background, text, accentFill].sort());
    for (const pose of ['soru', 'uyku']) assert.deepEqual(colorsOf(`${pose}-parca`), [accentFill]);
    assert.deepEqual(colorsOf('yuz'), [welcome.text]);
    assert.deepEqual(colorsOf('sapka'), [welcome.background, welcome.text].sort());
    assert.deepEqual(colorsOf('gazete'), [welcome.background, welcome.text].sort());
  }
});
