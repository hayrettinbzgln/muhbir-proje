import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatLongRelativeTime, formatRelativeTime, formatShortRelativeTime } from './relative-time.ts';

const now = new Date(2026, 11, 28, 15, 0);
const before = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

test('kısa, uzun ve dar yer yazılışı', () => {
  assert.equal(formatRelativeTime(before(12), now), '12 dk önce');
  assert.equal(formatLongRelativeTime(before(12), now), '12 dakika önce');
  assert.equal(formatLongRelativeTime(before(185), now), '3 saat önce');
  assert.equal(formatShortRelativeTime(before(12), now), '12 dk');
  assert.equal(formatShortRelativeTime(before(185), now), '3 sa');
  assert.equal(formatShortRelativeTime(before(60 * 24 * 3), now), '3 gün');
  assert.equal(formatShortRelativeTime(before(0), now), 'az önce');
  assert.equal(formatShortRelativeTime(before(60 * 24), now), 'dün');
});
