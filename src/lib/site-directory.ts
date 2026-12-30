import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { useFollowVersion } from '@/lib/follow-store';
import { findSite, type LogoSite } from '@/lib/logo-rules';
import { siteHost } from '@/lib/source-rules';
import { connection, supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

/**
 * Haber kartlarındaki site simgeleri için site listesi (ad, adres, simge). Oturumda bir kez yüklenir; site
 * eklenince/çıkarılınca tazelenir. Yüklenemezse simge yerine baş harf görünür, haberler engellenmez.
 */
type Directory = { ownerId: string | null; sites: readonly LogoSite[]; found: Map<string, LogoSite | null> };

const EMPTY: Directory = { ownerId: null, sites: [], found: new Map() };

let directory = EMPTY;
let requested: string | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => directory;

async function loadSiteDirectory(userId: string, version: number): Promise<void> {
  const request = `${userId}:${version}`;
  if (requested === request) return;
  requested = request;
  try {
    const { data, error } = await supabase.from('sources').select('name, site_url, icon_url');
    if (error) throw error;
    // Bu arada kullanıcı değiştiyse ya da daha yeni istek başladıysa sonuç yok sayılır
    if (requested !== request) return;
    directory = { ownerId: userId, sites: data, found: new Map() };
    for (const listener of listeners) listener();
  } catch (err) {
    console.warn('Site simgeleri alınamadı:', err);
    // Uygulama yeniden öne gelince bir daha denenebilsin
    if (requested === request) requested = null;
  }
}

/** Sekmeler açılınca (ve takip edilen siteler değişince) listeyi yükler. */
export function useLoadSiteDirectory(): void {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const version = useFollowVersion(userId);
  useEffect(() => {
    if (!userId) return;
    loadSiteDirectory(userId, version);
    // Yüklendiyse istek atılmaz; yalnızca başarısız yükleme yeniden denenir
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') loadSiteDirectory(userId, version);
    });
    const stopListening = connection.onReconnect(() => loadSiteDirectory(userId, version));
    return () => {
      subscription.remove();
      stopListening();
    };
  }, [userId, version]);
}

/** Aynı kaynak listede çok kez geçer: sonuç listeyle birlikte saklanır. */
function lookUp({ sites, found }: Directory, name: string, url: string): LogoSite | null {
  const key = `${name}\n${siteHost(url)}`;
  const known = found.get(key);
  if (known !== undefined) return known;
  const site = findSite(sites, name, url);
  found.set(key, site);
  return site;
}

/** Haberin sitesi (bulunamazsa ya da liste yoksa null). */
export function useArticleSite(name: string, url: string): LogoSite | null {
  const { session } = useAuth();
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  if (current.ownerId === null || current.ownerId !== session?.user.id) return null;
  return lookUp(current, name, url);
}
