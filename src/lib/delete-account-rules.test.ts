// Çalıştırma: node --test src/lib/delete-account-rules.test.ts
// Bu dosya hiçbir yerden içe aktarılmaz; uygulama paketine girmez.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { deleteFailure } from './delete-account-rules.ts';

test('kesin hatalar', () => {
  assert.deepEqual(deleteFailure(403, { error: 'invalid_password' }), { message: 'Şifren yanlış.', uncertain: false });
  assert.match(deleteFailure(403, { error: 'user_mismatch' }).message, /^Farklı bir hesap/);
  assert.match(deleteFailure(403, { error: 'reauth_failed' }).message, /silinmedi/);
  assert.match(deleteFailure(429, { error: 'rate_limited' }).message, /Çok fazla/);
  for (const [status, body] of [[500, { error: 'server_error' }], [400, { error: 'invalid_request' }], [404, null]] as const) {
    const failure = deleteFailure(status, body);
    assert.equal(failure.uncertain, false);
    assert.match(failure.message, /silinemedi/);
  }
});

test('belirsiz yanıtta "silindi" ya da "silinemedi" denmez', () => {
  for (const [status, body] of [[401, null], [504, null], [546, 'metin']] as const) {
    const failure = deleteFailure(status, body);
    assert.equal(failure.uncertain, true);
    assert.match(failure.message, /^Sonuç alınamadı/);
  }
});
