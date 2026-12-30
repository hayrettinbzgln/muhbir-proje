// Çalıştırma: node --test src/lib/password-rules.test.ts
// Bu dosya hiçbir yerden içe aktarılmaz; uygulama paketine girmez.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AuthApiError, AuthRetryableFetchError, AuthWeakPasswordError } from '@supabase/supabase-js';

import { currentPasswordError, newPasswordError } from './auth-errors.ts';
import { passwordFormProblem } from './password-rules.ts';

test('form kuralları', () => {
  assert.match(passwordFormProblem('', 'yenisifre', 'yenisifre') ?? '', /Mevcut/);
  assert.match(passwordFormProblem('eskisifre', 'kisa', 'kisa') ?? '', /en az 8/);
  assert.match(passwordFormProblem('eskisifre', 'yenisifre', 'yenisifrE') ?? '', /aynı değil/);
  assert.match(passwordFormProblem('eskisifre', 'eskisifre', 'eskisifre') ?? '', /farklı/);
  assert.equal(passwordFormProblem('eskisifre', 'yenisifre', 'yenisifre'), null);
});

test('mevcut şifre hataları ayrı metin alır', () => {
  assert.match(currentPasswordError(new AuthApiError('x', 400, 'invalid_credentials')), /Mevcut şifren yanlış/);
  assert.match(currentPasswordError(new AuthApiError('x', 429, 'over_request_rate_limit')), /Çok fazla/);
  assert.match(currentPasswordError(new AuthRetryableFetchError('x', 0)), /İnternet/);
});

test('yeni şifre hataları ayrı metin alır; yanıt gelmediyse sonuç belirsizdir', () => {
  assert.match(newPasswordError(new AuthWeakPasswordError('x', 422, ['length'])), /zayıf/);
  assert.match(newPasswordError(new AuthApiError('x', 422, 'same_password')), /farklı/);
  assert.match(newPasswordError(new AuthApiError('x', 400, 'reauthentication_needed')), /yeniden giriş/);
  assert.match(newPasswordError(new AuthApiError('x', 429, 'over_request_rate_limit')), /Çok fazla/);
  assert.match(newPasswordError(new AuthRetryableFetchError('x', 0)), /değişmiş olabilir/);
});
