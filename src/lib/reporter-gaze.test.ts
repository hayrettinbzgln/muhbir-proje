import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cursorAfterEdit, eyeOffsetX, gazeRatio, headAngle, textBeforeCursor } from './reporter-gaze.ts';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

test('boş yazıda en sola bakar', () => {
  assert.equal(gazeRatio(0, 342), 0);
  near(headAngle(0), -5);
  near(eyeOffsetX(0), -10.5);
});

test('alanın %35’inde ortaya bakar', () => {
  near(gazeRatio(342 * 0.35, 342), 0.5);
  near(headAngle(0.5), -0.5);
  near(eyeOffsetX(0.5), -0.7);
});

test('sınırı aşan yazıda en sağda kalır', () => {
  assert.equal(gazeRatio(342 * 0.7, 342), 1);
  assert.equal(gazeRatio(2000, 342), 1);
  near(headAngle(1), 4);
  near(eyeOffsetX(1), 9.1);
});

test('alan henüz ölçülmediyse en solda kalır', () => {
  assert.equal(gazeRatio(100, 0), 0);
  assert.equal(gazeRatio(0, 0), 0);
  assert.equal(gazeRatio(NaN, 342), 0);
});

test('imlece kadar olan yazı', () => {
  assert.equal(textBeforeCursor('ornek@eposta.com', 5), 'ornek');
  assert.equal(textBeforeCursor('abc', 99), 'abc');
  assert.equal(textBeforeCursor('abc', -1), '');
  assert.equal(textBeforeCursor('Ayşe ', 5), 'Ayşe\u00a0');
  assert.equal(textBeforeCursor('a'.repeat(500), 500).length, 120);
});

test('değişiklikten sonra imlecin yeri', () => {
  assert.equal(cursorAfterEdit('', 'a'), 1);
  assert.equal(cursorAfterEdit('al', 'all'), 3);
  assert.equal(cursorAfterEdit('all', 'al'), 2);
  assert.equal(cursorAfterEdit('ornek@eposta.com', 'ornek@'), 6);
  assert.equal(cursorAfterEdit('ornek@eposta.com', 'ornekX@eposta.com'), 6);
  assert.equal(cursorAfterEdit('ornek@eposta.com', '@eposta.com'), 0);
  assert.equal(cursorAfterEdit('abc', ''), 0);
});
