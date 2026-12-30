import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createConnection } from './connection.ts';

const REFRESH = 'https://x.test/auth/v1/token?grant_type=refresh_token';
const REST = 'https://x.test/rest/v1/rpc/get_home_feed';
const json = (status = 200) => new Response('{}', { status, headers: { 'content-type': 'application/json' } });

function setup(retryMs = 60_000) {
  const net = { up: false, calls: 0, reply: json };
  const connection = createConnection({
    url: 'https://x.test',
    apiKey: 'key',
    retryMs,
    fetch: async () => {
      net.calls += 1;
      if (!net.up) throw new TypeError('Network request failed');
      return net.reply();
    },
  });
  return { net, connection };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

test('oturum yenileme internet yokken hata vermez, bağlantı gelince biter', async () => {
  const { net, connection } = setup();
  let done = false;
  const refresh = connection.fetch(REFRESH).then((r) => {
    done = true;
    return r;
  });
  await tick();
  assert.equal(done, false);
  net.up = true;
  await connection.poke();
  assert.equal((await refresh).status, 200);
});

test('bekleyen yenileme arada kendiliğinden denenir', async () => {
  const { net, connection } = setup(5);
  const refresh = connection.fetch(REFRESH);
  await tick();
  net.up = true;
  assert.equal((await refresh).status, 200);
});

test('ağ giriş sayfası oturumu düşürmez, sunucunun reddi iletilir', async () => {
  const { net, connection } = setup(5);
  net.up = true;
  net.reply = () => new Response('<html>', { status: 400, headers: { 'content-type': 'text/html' } });
  const refresh = connection.fetch(REFRESH);
  await tick();
  net.reply = () => json(400);
  assert.equal((await refresh).status, 400);
});

test('oturum isteyen iş yenileme beklerken hemen sonuçlanır', async () => {
  const { net, connection } = setup();
  const refresh = connection.fetch(REFRESH);
  assert.equal(await connection.untilRefreshFails(refresh.then(() => 'geldi'), 'yok'), 'yok');
  // Yenileme zaten bekliyorken gelen iş onu yeniden denetir
  net.up = true;
  assert.equal(await connection.untilRefreshFails(refresh.then(() => 'geldi'), 'yok'), 'geldi');
});

test('oturumu açık kullanıcının isteği kimliksiz gitmez', async () => {
  const { net, connection } = setup();
  net.up = true;
  await connection.fetch(REST);
  connection.setSignedIn(true);
  const before = net.calls;
  await assert.rejects(connection.fetch(REST), /Oturum yenilenemedi/);
  await assert.rejects(connection.fetch(REST, { headers: { Authorization: 'Bearer key' } }), /Oturum yenilenemedi/);
  assert.equal(net.calls, before);
  await connection.fetch(REST, { headers: { Authorization: 'Bearer kullanici' } });
  assert.equal(net.calls, before + 1);
});

test('bağlantı haberi yalnızca internet yokken gelir', async () => {
  const { net, connection } = setup();
  let count = 0;
  connection.onReconnect(() => (count += 1));
  net.up = true;
  await connection.fetch(REST);
  await connection.poke();
  assert.equal(count, 0);
  net.up = false;
  await assert.rejects(connection.fetch(REST));
  net.up = true;
  await connection.poke();
  await connection.fetch(REST);
  assert.equal(count, 1);
});

test('çıkış internet yokken de bekleyen yenilemeyi bitirir', async () => {
  const { connection } = setup();
  const refresh = connection.fetch(REFRESH);
  await tick();
  const response = await connection.abandonRefreshDuring(() => refresh);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error_code, 'session_not_found');
});
