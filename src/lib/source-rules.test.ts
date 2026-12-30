// Çalıştırma: node --test src/lib/source-rules.test.ts
// Bu dosya hiçbir yerden içe aktarılmaz; uygulama paketine girmez (Y55).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isNetworkError } from './error-utils.ts';
import {
  addSourceHttpFailure,
  findAddedSource,
  followSourceFailure,
  siteHost,
  firstFetchMessage,
  isFetchSourceResponse,
  sourceAddedMessage,
  sourceAddFailedMessage,
  sourceErrorMessage,
  validateSourceUrl,
} from './source-rules.ts';

const GENEL = 'Bir sorun oldu. Biraz sonra yeniden dene.';

test('muhbir-test-isareti: kod -> metin tablosu', () => {
  const table: Record<string, string> = {
    invalid_url: 'Bu adres geçerli görünmüyor. Örneğin: ornek.com',
    blocked: 'Bu adres güvenlik nedeniyle eklenemiyor.',
    unreachable: 'Bu siteye şu an ulaşılamıyor. Adresi kontrol edip biraz sonra yeniden dene.',
    no_feed: 'Bu site eklenemiyor. Site, haberlerini okuyabileceğimiz biçimde (RSS) paylaşmıyor.',
    feed_stale: 'Bu sitede son iki haftada yeni haber yok, o yüzden eklenemiyor.',
    timeout: 'Site çok geç yanıt verdi. Biraz sonra yeniden dene.',
    limit_reached: 'En fazla 20 site takip edebilirsin. Yeni site eklemek için önce birini çıkar.',
    rate_limited: 'Kısa sürede çok fazla deneme yaptın. Biraz sonra yeniden dene.',
    source_unavailable: 'Bu site şu an eklenemiyor.',
    unauthorized: 'Oturumun sona ermiş. Yeniden giriş yap.',
    server_error: GENEL,
    network: 'İnternet bağlantını kontrol edip tekrar dene.',
    client_timeout: 'Yanıt alınamadı. Sitelerin listesine bakıp gerekirse yeniden dene.',
  };
  for (const [code, text] of Object.entries(table)) assert.equal(sourceErrorMessage(code), text, code);
  for (const code of ['invalid_request', 'yeni_kod', '', 'toString', '__proto__']) {
    assert.equal(sourceErrorMessage(code), GENEL, code);
  }
});

test('401 gövdeye değil durum koduna bakılarak tanınır', () => {
  const unauthorized = { code: 'unauthorized', uncertain: false };
  assert.deepEqual(addSourceHttpFailure(401, { code: 'UNAUTHORIZED_NO_AUTH_HEADER', message: 'x' }), unauthorized);
  assert.deepEqual(addSourceHttpFailure(401, { error: 'unauthorized' }), unauthorized);
  assert.deepEqual(addSourceHttpFailure(401, null), unauthorized);
});

test('HTTP hatası -> kod ve belirsizlik', () => {
  assert.deepEqual(addSourceHttpFailure(422, { error: 'no_feed' }), { code: 'no_feed', uncertain: false });
  assert.deepEqual(addSourceHttpFailure(504, { error: 'timeout' }), { code: 'timeout', uncertain: false });
  assert.deepEqual(addSourceHttpFailure(400, { error: 'invalid_request' }), { code: 'server_error', uncertain: false });
  // Ağ geçidinin kendi 5xx'i: fonksiyon işi bitirmiş olabilir
  assert.deepEqual(addSourceHttpFailure(504, { code: 'X', message: 'y' }), { code: 'server_error', uncertain: true });
  assert.deepEqual(addSourceHttpFailure(502, null), { code: 'server_error', uncertain: true });
  assert.deepEqual(addSourceHttpFailure(404, 'metin'), { code: 'server_error', uncertain: false });
});

test('ağ hatası', () => {
  assert.ok(isNetworkError(new Error('fetch failed: The Internet connection appears to be offline.')));
  assert.ok(isNetworkError(new TypeError('Network request failed')));
  assert.ok(isNetworkError({ message: 'TypeError: Failed to fetch' }));
  assert.ok(isNetworkError({ name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' }));
  assert.ok(!isNetworkError(new Error('source_unavailable')));
  assert.ok(!isNetworkError(null));
});

test('follow_source hataları', () => {
  assert.equal(followSourceFailure({ message: 'follow_limit_reached' }, 400), 'limit_reached');
  assert.equal(followSourceFailure({ message: 'source_unavailable' }, 400), 'source_unavailable');
  assert.equal(followSourceFailure({ message: 'source_not_found' }, 400), 'source_unavailable');
  assert.equal(followSourceFailure({ message: 'not_authenticated' }, 400), 'unauthorized');
  assert.equal(followSourceFailure({ message: 'JWT expired' }, 401), 'unauthorized');
  assert.equal(followSourceFailure({ message: 'Error: fetch failed: x' }, 0), 'network');
  assert.equal(followSourceFailure(new Error('başka')), 'server_error');
});

test('başarı ve hata bilgisi', () => {
  assert.equal(
    sourceAddedMessage('NTV Haber', { alreadyFollowing: true, created: false }),
    '“NTV Haber” sitesini zaten takip ediyorsun.',
  );
  assert.equal(
    sourceAddedMessage('NTV Haber', { alreadyFollowing: false, created: false }),
    '“NTV Haber” eklendi. Haberleri Takip sekmesinde.',
  );
  assert.equal(
    sourceAddedMessage('Örnek Haber', { alreadyFollowing: false, created: true }),
    '“Örnek Haber” eklendi. İlk haberleri birkaç dakika içinde gelir; görmek için siteye dokun.',
  );
  assert.equal(sourceAddFailedMessage(' https://www.ornek.com/a ', 'X.'), '“ornek.com” eklenemedi. X.');
});

test('ilk taramanın bilgisi', () => {
  assert.equal(firstFetchMessage('NTV', { state: 'running' }), '“NTV” eklendi. Haberleri getiriliyor.');
  assert.equal(firstFetchMessage('NTV', { state: 'done', count: 12 }), '“NTV” eklendi, 12 haber geldi.');
  assert.equal(
    firstFetchMessage('NTV', { state: 'done', count: 0 }),
    '“NTV” eklendi. Şu an yeni haberi yok, yayımlayınca burada görünecek.',
  );
  assert.equal(
    firstFetchMessage('NTV', { state: 'blocked' }),
    '“NTV” eklendi ama şu an haber vermiyor. Arada yeniden deneyeceğiz.',
  );
  assert.equal(
    firstFetchMessage('NTV', { state: 'failed' }),
    '“NTV” eklendi. İlk haberleri birkaç dakika içinde gelir; görmek için siteye dokun.',
  );
});

test('fetch-source yanıtı tanınır', () => {
  assert.equal(isFetchSourceResponse({ result: 'ok', count: 3 }), true);
  assert.equal(isFetchSourceResponse({ result: 'recent', count: 0 }), true);
  for (const bad of [null, 'x', {}, { result: 'ok' }, { result: 'yeni', count: 1 }, { error: 'server_error' }]) {
    assert.equal(isFetchSourceResponse(bad), false);
  }
});

test('girdi kontrolü', () => {
  assert.equal(validateSourceUrl('   '), 'empty');
  assert.equal(validateSourceUrl('a'.repeat(2049)), 'invalid_url');
  assert.equal(validateSourceUrl('a'.repeat(2048)), null);
  assert.equal(validateSourceUrl(' ntv.com.tr '), null);
});

test('alan adı', () => {
  assert.equal(siteHost('HTTP://WWW.NTV.COM.TR/'), 'ntv.com.tr');
  assert.equal(siteHost('ntv.com.tr/a?b=c#d'), 'ntv.com.tr');
  assert.equal(siteHost('https://ornek.com:443/x'), 'ornek.com');
  assert.equal(siteHost(''), '');
});

test('belirsiz sonuçta eklenen siteyi bulma', () => {
  const ntv = { source_id: '1', site_url: 'https://www.ntv.com.tr' };
  const ornek = { source_id: '2', site_url: 'https://ornek.com' };
  const baska = { source_id: '3', site_url: 'https://baska.com' };
  assert.equal(findAddedSource([ntv], new Set(['1']), 'ntv.com.tr'), null);
  assert.equal(findAddedSource([baska, ornek, ntv], new Set(['1']), 'www.ornek.com'), ornek);
  // Yazılan adres başka alan adına yönlenmiş: tek yeni site kabul edilir, birden çoksa edilmez
  assert.equal(findAddedSource([ornek, ntv], new Set(['1']), 'eski-ornek.com'), ornek);
  assert.equal(findAddedSource([baska, ornek, ntv], new Set(['1']), 'eski-ornek.com'), null);
});
