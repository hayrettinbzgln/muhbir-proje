/**
 * Sunucuya giden isteklerin geçtiği yer: internet var mı buradan anlaşılır. Ağ dinleyicisi yoktur, son isteğin sonucuna bakılır.
 * Bu dosya hiçbir şey import etmez; testi connection.test.ts.
 *
 * Oturum yenileme isteği özel tutulur: internet yokken hata vermez, bekler ve arada yeniden dener. Böylece oturum internet
 * gelince kendiliğinden yenilenir. (auth-js hatayı görseydi 25 saniye dener, sonra 60 saniye boyunca hiç denemezdi.)
 */

type Fetch = typeof fetch;

/** isNetworkError'ın tanıdığı metin (error-utils.ts) */
const networkError = () => new TypeError('Network request failed');

const isRefresh = (url: string) => url.includes('/auth/v1/token') && url.includes('grant_type=refresh_token');
const needsUser = (url: string) => url.includes('/rest/v1/') || url.includes('/functions/v1/');

type Options = {
  fetch: Fetch;
  url: string;
  apiKey: string;
  /** Bekleyen oturum yenilemesi bu aralıkla yeniden denenir */
  retryMs?: number;
};

export function createConnection({ fetch: send, url: serverUrl, apiKey, retryMs = 15_000 }: Options) {
  let offline = false;
  let signedIn = false;
  let abandoned = false;
  /** Bekleyen oturum yenilemesini hemen yeniden denetir */
  let wake: (() => void) | null = null;
  const reconnected = new Set<() => void>();
  const refreshFailed = new Set<() => void>();

  function setOnline() {
    if (!offline) return;
    offline = false;
    wake?.();
    for (const listener of [...reconnected]) listener();
  }

  async function sendRefresh(url: string, init: Parameters<Fetch>[1]): Promise<Response> {
    for (;;) {
      if (abandoned) {
        // Sunucunun "böyle bir oturum yok" yanıtı: auth-js oturumu telefondan siler
        return new Response(JSON.stringify({ error_code: 'session_not_found', msg: 'Çıkış yapıldı' }), { status: 400 });
      }
      try {
        const response = await send(url, init);
        // Otel gibi ağların giriş sayfası yanıtı oturumu düşürmesin: sunucu yalnızca JSON döner
        if (response.headers.get('content-type')?.includes('json')) {
          setOnline();
          return response;
        }
      } catch {
        // Aşağıda beklenir
      }
      offline = true;
      const waiting = new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, retryMs);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      for (const listener of [...refreshFailed]) listener();
      await waiting;
      wake = null;
    }
  }

  const connectionFetch: Fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (isRefresh(url)) return sendRefresh(url, init);
    if (signedIn && needsUser(url)) {
      // Oturum şu an yenilenemiyor. İstek kimliksiz gitseydi sunucu "hiç kayıt yok" derdi ve ekrandaki liste boşalırdı.
      const authorization = new Headers(init?.headers).get('authorization');
      if (!authorization || authorization === `Bearer ${apiKey}`) {
        throw offline ? networkError() : new Error('Oturum yenilenemedi');
      }
    }
    try {
      const response = await send(input, init);
      setOnline();
      return response;
    } catch (err) {
      // Süre dolduğu ya da ekran kapandığı için bizim iptal ettiğimiz istek internet hakkında bilgi vermez
      if (!init?.signal?.aborted) offline = true;
      throw err;
    }
  };

  return {
    fetch: connectionFetch,

    /** Uygulama kullanıcıyı oturumu açık sayıyor mu */
    setSignedIn(value: boolean) {
      signedIn = value;
    },

    /** İnternet yokken çalışan bir istek başarılı olunca çağrılır. Kaydı silen fonksiyonu döndürür. */
    onReconnect(listener: () => void): () => void {
      reconnected.add(listener);
      return () => {
        reconnected.delete(listener);
      };
    },

    /** İnternet yoksa küçük bir istekle yeniden bakar (uygulama öne gelince, habere dokununca). */
    async poke(): Promise<void> {
      if (!offline) return;
      wake?.();
      try {
        await connectionFetch(`${serverUrl}/auth/v1/health`, { headers: { apikey: apiKey } });
      } catch {
        // Hâlâ internet yok
      }
    },

    /** Oturum isteyen iş, oturum yenilemesi ağ yüzünden beklemeye girerse `fallback` ile biter. */
    untilRefreshFails<T>(task: Promise<T>, fallback: T): Promise<T> {
      wake?.();
      return new Promise((resolve, reject) => {
        const giveUp = () => {
          refreshFailed.delete(giveUp);
          resolve(fallback);
        };
        refreshFailed.add(giveUp);
        task.then(resolve, reject).finally(() => refreshFailed.delete(giveUp));
      });
    },

    /** Kullanıcı çıkış yapıyor: internet yokken de bekleyen yenileme bırakılır, oturum telefondan silinir. */
    async abandonRefreshDuring<T>(task: () => Promise<T>): Promise<T> {
      abandoned = true;
      wake?.();
      try {
        return await task();
      } finally {
        abandoned = false;
      }
    },
  };
}
