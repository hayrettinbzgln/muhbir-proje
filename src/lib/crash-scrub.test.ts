// Çalıştırma: node --test src/lib/crash-scrub.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  cleanPath,
  createCrashFilter,
  isAbortError,
  maskText,
  MAX_SAME_ERROR,
  screenPattern,
  scrubEvent,
  TEST_ERROR_NAME,
  type CrashEvent,
} from './crash-scrub.ts';

const UUID = '3f2b8c1a-1234-4abc-9def-0123456789ab';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.abc-DEF_123';

const failure = (value: string, type = 'TypeError', extra: object = {}): CrashEvent => ({
  exception: { values: [{ type, value, stacktrace: { frames: [{ function: 'f', lineno: 1 }] } }] },
  ...extra,
});

test('metinde e-posta, jwt, push adresi, uuid ve adres sorgusu maskelenir', () => {
  assert.equal(maskText('ayse.yilmaz+haber@ornek.com.tr bulunamadı'), '[e-posta] bulunamadı');
  assert.equal(maskText('çağrı@örnek.com'), '[e-posta]');
  assert.equal(maskText(`token ${JWT}!`), 'token [jwt]!');
  assert.equal(maskText('to: ExponentPushToken[abc-DEF_1]'), 'to: [push]');
  assert.equal(maskText('ExpoPushToken[xyz]'), '[push]');
  assert.equal(maskText(`"${UUID}" ve ${UUID.toUpperCase()}`), '"[uuid]" ve [uuid]');
  assert.equal(maskText('GET https://a.co/rest/v1/x?ad=ali&k=galatasaray 404'), 'GET https://a.co/rest/v1/x?[gizli] 404');
  assert.equal(maskText('muhbir://giris#access_token=abc'), 'muhbir://giris?[gizli]');
  assert.equal(maskText('https://ali:gizli@a.co/x'), 'https://a.co/x');
  assert.equal(maskText(`push ${'ab12'.repeat(16)}`), 'push [kod]');
  assert.equal(maskText("Cannot read property 'title' of undefined"), "Cannot read property 'title' of undefined");
  assert.equal(maskText('a '.repeat(2000)).length, 500);
});

test('dosya yolundan sorgu ve yerel klasör atılır', () => {
  assert.equal(cleanPath('I:\\Projeler\\Muhbir\\src\\app\\_layout.tsx'), 'src/app/_layout.tsx');
  assert.equal(cleanPath('/Users/ali/muhbir/node_modules/react/index.js'), 'node_modules/react/index.js');
  assert.equal(cleanPath('http://192.168.1.5:8081/index.bundle?platform=ios&app=x'), 'index.bundle');
  assert.equal(cleanPath('http://192.168.1.5:8081/index.bundle//&platform=ios'), 'index.bundle');
  assert.equal(cleanPath(`file:///var/Application/${UUID}/Muhbir.app/main.jsbundle`), 'main.jsbundle');
  assert.equal(cleanPath('app:///main.jsbundle'), 'app:///main.jsbundle');
  assert.equal(cleanPath('[native code]'), '[native code]');
});

test('yalnızca izin verilen alanlar gider', () => {
  const dirty = {
    event_id: UUID.replaceAll('-', ''),
    timestamp: 1,
    platform: 'javascript',
    level: 'error',
    release: 'muhbir@1.0.0',
    environment: 'production',
    message: 'GIZLI',
    server_name: 'GIZLI',
    transaction: 'GIZLI',
    user: { id: 'GIZLI', email: 'GIZLI', ip_address: '{{auto}}' },
    request: { url: 'GIZLI', headers: { a: 'GIZLI' } },
    extra: { __serialized__: { city: 'GIZLI' } },
    breadcrumbs: [{ message: 'GIZLI' }],
    modules: { GIZLI: '1' },
    fingerprint: ['GIZLI'],
    tags: { ekran: 'site/[id]', kelime: 'GIZLI' },
    contexts: {
      device: { model: 'iPhone14,5', family: 'iOS', name: 'GIZLI', id: 'GIZLI', locale: 'GIZLI' },
      os: { name: 'iOS', version: '26.1', kernel_version: 'GIZLI' },
      app: { device_app_hash: 'GIZLI' },
      expo_constants: { session_id: 'GIZLI' },
    },
    debug_meta: { images: [{ type: 'sourcemap', debug_id: UUID, code_file: 'app:///main.jsbundle', x: 'GIZLI' }] },
    exception: {
      values: [
        {
          type: 'TypeError',
          value: 'x',
          module: 'GIZLI',
          mechanism: { type: 'onerror', handled: false, data: { a: 'GIZLI' } },
          stacktrace: {
            frames: [
              {
                filename: 'app:///main.jsbundle',
                function: 'render',
                lineno: 1,
                colno: 9,
                in_app: true,
                vars: { sifre: 'GIZLI' },
                context_line: 'GIZLI',
                pre_context: ['GIZLI'],
                post_context: ['GIZLI'],
              },
            ],
          },
        },
      ],
    },
  };
  const before = JSON.stringify(dirty);
  const clean = scrubEvent(dirty as CrashEvent);
  assert.ok(clean);
  assert.equal(JSON.stringify(dirty), before);
  assert.doesNotMatch(JSON.stringify(clean), /GIZLI/);
  assert.deepEqual(clean.tags, { ekran: 'site/[id]' });
  assert.deepEqual(clean.contexts, {
    device: { model: 'iPhone14,5', family: 'iOS' },
    os: { name: 'iOS', version: '26.1' },
  });
  assert.equal((clean.debug_meta?.images?.[0] as { debug_id: string }).debug_id, UUID);
  assert.deepEqual(clean.exception?.values?.[0].stacktrace?.frames?.[0], {
    filename: 'app:///main.jsbundle',
    function: 'render',
    lineno: 1,
    colno: 9,
    in_app: true,
  });
});

test('ekran etiketi kalıp adıdır; adres ya da sorgu etiket olmaz', () => {
  assert.equal(screenPattern(['site', '[id]']), 'site/[id]');
  assert.equal(screenPattern(['(tabs)', 'takip']), '(tabs)/takip');
  assert.equal(screenPattern([]), 'index');
  assert.equal(screenPattern(['kelime?ad=ali']), 'bilinmiyor');
  assert.equal(screenPattern(['ali@ornek.com']), 'bilinmiyor');
});

test('ağ hatası, iptal edilen istek ve hatasız kayıt gitmez', () => {
  const filter = createCrashFilter({ development: false });
  assert.equal(filter(failure('fetch failed: The network connection was lost.')), null);
  assert.equal(filter(failure('x'), new TypeError('Network request failed')), null);
  assert.equal(filter(failure('x', 'FunctionsFetchError')), null);
  assert.equal(filter(failure('The operation was aborted.')), null);
  assert.equal(filter(failure('Aborted', 'AbortError')), null);
  assert.equal(filter({ message: 'düz mesaj' } as CrashEvent), null);
  assert.ok(filter(failure('x is not a function'), new TypeError('x is not a function')));
  assert.ok(isAbortError({ message: 'AbortError: signal is aborted without reason' }));
  assert.ok(!isAbortError(new Error('Abonelik yok')));
});

test('aynı hata en çok beş kez gider, başka hata etkilenmez', () => {
  const filter = createCrashFilter({ development: false });
  // Yalnızca kimliği değişen hata da aynı hatadır
  const results = Array.from({ length: 8 }, (_, i) => filter(failure(`yok: ${UUID.slice(0, -1)}${i}`)));
  assert.equal(results.filter(Boolean).length, MAX_SAME_ERROR);
  assert.ok(filter(failure('başka')));
});

test('geliştirmede yalnızca deneme hatası gider', () => {
  const filter = createCrashFilter({ development: true });
  assert.equal(filter(failure('gerçek hata')), null);
  assert.ok(filter(failure('deneme', TEST_ERROR_NAME)));
});
