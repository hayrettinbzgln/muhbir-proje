import { createClient, type Session, type SupportedStorage } from '@supabase/supabase-js';

import { createConnection } from '@/lib/connection';
import { restoreSession } from '@/lib/offline-rules';
import type { Database } from '@/types/database.types';

/** Telefon ve web istemcisinin ortak kurulumu; ikisi yalnızca oturumu sakladıkları yerde ayrılır. */
export function createAppClient(storage: SupportedStorage) {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error('Supabase ayarları eksik. .env dosyasını .env.example\'a bakarak doldur.');
  }

  const connection = createConnection({ fetch: (...args) => fetch(...args), url, apiKey: key });
  // supabase-js'in varsayılan adı; oturumu aşağıda biz de okuduğumuz için açıkça verilir
  const storageKey = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
  const supabase = createClient<Database>(url, key, {
    auth: { storage, storageKey, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
    global: { fetch: connection.fetch },
  });

  // Her istek önce oturumu sorar. İnternet yokken süresi dolmuş oturum yenilenene kadar beklenmez, istek hemen ağ hatası verir.
  const getSession = supabase.auth.getSession.bind(supabase.auth);
  type SessionResult = Awaited<ReturnType<typeof getSession>>;
  supabase.auth.getSession = () =>
    connection.untilRefreshFails<SessionResult>(getSession(), { data: { session: null }, error: null });

  /** Telefondaki oturum, süresi dolmuş olsa da. Sunucu oturumu reddettiyse auth-js onu silmiştir: null. */
  async function readStoredSession(): Promise<Session | null> {
    try {
      return restoreSession<Session>(await storage.getItem(storageKey));
    } catch (err) {
      console.warn('Saklanan oturum okunamadı:', err instanceof Error ? err.name : 'bilinmeyen hata');
      return null;
    }
  }

  return { supabase, connection, readStoredSession };
}
