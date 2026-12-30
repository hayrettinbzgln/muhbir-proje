import { createClient } from '@supabase/supabase-js';

/** Şifre doğrulama ve yenileme için ortak parçalar. Şifre ve kodlar loglanmaz, saklanmaz. */

const STEP_TIMEOUT_MS = 20_000;

/** Yanıt süresinde gelmedi: istek sunucuya ulaşmış olabilir. (Metni ağ hatası kuralına uyar, bkz. isNetworkError.) */
export class AuthTimeoutError extends Error {
  constructor() {
    super('Network request failed');
    this.name = 'AuthTimeoutError';
  }
}

/** supabase.auth istekleri iptal edilemez; yanıt bu sürede gelmezse ağ hatası sayılır. */
export function withAuthTimeout<T>(task: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new AuthTimeoutError()), STEP_TIMEOUT_MS);
    task.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

function authConfig() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('Supabase ayarları eksik.');
  return { url, key };
}

/**
 * Ayrı istemci: oturumu saklamaz, uygulamanın oturumuna dokunmaz.
 * pkce: yalnızca tarayıcıdan dönen girişte. Ana istemcide açılmaz, çünkü şifre sıfırlama isteğini de değiştirir.
 */
export function createIsolatedClient({ pkce = false }: { pkce?: boolean } = {}) {
  const { url, key } = authConfig();
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storageKey: 'muhbir-verify',
      flowType: pkce ? 'pkce' : 'implicit',
    },
  });
}

/** Sağlayıcı Supabase panelinde açık mı? Kapalıysa tarayıcı ham hata sayfası gösterirdi. */
export async function isProviderEnabled(provider: string): Promise<boolean> {
  const { url, key } = authConfig();
  const res = await withAuthTimeout(fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } }));
  if (!res.ok) throw new Error(`Giriş ayarları okunamadı: HTTP ${res.status}`);
  const settings = (await res.json()) as { external?: Record<string, unknown> };
  return settings.external?.[provider] === true;
}
