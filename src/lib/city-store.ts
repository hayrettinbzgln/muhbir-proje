import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';

import { BLOCK_ITEMS, parseCityNews, withRead, type CityNews } from '@/lib/city-rules';
import { offlineCache } from '@/lib/offline-store';
import { connection, supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

/**
 * Kullanıcının şehrinin özeti: Bugün'deki blok ve /sehir aynı veriyi görür. Haber listesinden bağımsızdır:
 * hata olursa eldeki veri kalır, hiç yoksa blok çizilmez. Açılışta telefondaki kopya gösterilir. Kullanıcı ya da şehir değişince eski veri gösterilmez.
 */
type CityState = {
  /** Verinin sahibi: kullanıcı ve şehir */
  owner: string | null;
  news: CityNews | null;
  /** Özet yokken gösterilen en yeni haber başlıkları */
  latestTitles: readonly string[];
  /** Telefondaki kopya: yenisi henüz alınamadı */
  fromPhone: boolean;
  loading: boolean;
  error: boolean;
};

const TIMEOUT_MS = 15_000;
const EMPTY: CityState = { owner: null, news: null, latestTitles: [], fromPhone: false, loading: false, error: false };

let state = EMPTY;
// Her istek numarayı artırır: şehir ya da kullanıcı değişince yoldaki eski yanıt yok sayılır
let generation = 0;
const listeners = new Set<() => void>();

function setState(next: CityState) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => state;

const ownerUser = (owner: string) => owner.slice(0, owner.lastIndexOf(':'));

function showSaved(owner: string): void {
  const saved = offlineCache.read(ownerUser(owner), 'city')?.data as
    | { owner?: unknown; digest?: unknown; latestTitles?: unknown }
    | undefined;
  const news = saved?.owner === owner ? parseCityNews(saved.digest) : null;
  if (!news) return;
  const titles = Array.isArray(saved?.latestTitles) ? saved.latestTitles.filter((title) => typeof title === 'string') : [];
  setState({ owner, news, latestTitles: titles, fromPhone: true, loading: true, error: false });
}

/** Sahibi null ise (oturum ya da şehir yok) istek atılmaz. */
export async function refreshCityNews(owner: string | null): Promise<void> {
  if (!owner) return;
  const current = ++generation;
  const previous = state.owner === owner ? state : EMPTY;
  setState({ ...previous, owner, loading: true, error: false });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const digest = await supabase.rpc('get_city_digest').abortSignal(controller.signal);
    if (digest.error) throw digest.error;
    let news = parseCityNews(digest.data);
    let latestTitles: string[] = [];
    if (news && !news.digest) {
      const latest = await supabase.rpc('get_city_feed', { p_limit: BLOCK_ITEMS }).abortSignal(controller.signal);
      if (latest.error) throw latest.error;
      latestTitles = latest.data.map((article) => article.title);
    }
    const alsoIds = news?.digest?.items.flatMap((item) => (item.also ? [item.also.articleId] : [])) ?? [];
    if (news && alsoIds.length > 0) {
      const read = await supabase.from('read_articles').select('article_id').in('article_id', alsoIds).abortSignal(controller.signal);
      // Yalnızca silikleştirme bilgisi: alınamazsa özet yine gösterilir
      if (read.error) console.warn('Okundu bilgisi alınamadı:', read.error.message);
      else news = withRead(news, read.data.map((row) => row.article_id));
    }
    if (current !== generation) return;
    setState({ owner, news, latestTitles, fromPhone: false, loading: false, error: false });
    offlineCache.write(ownerUser(owner), 'city', { owner, digest: digest.data, latestTitles });
  } catch (err) {
    console.warn('Şehir özeti alınamadı:', err);
    if (current === generation) setState({ ...state, loading: false, error: true });
  } finally {
    clearTimeout(timer);
  }
}

/** Şehir haberlerinin sahibi: kullanıcı + şehir. Şehir seçilmemişse null. */
export function useCityOwner(): string | null {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  const cityId = profile?.city_id;
  return userId && cityId != null ? `${userId}:${cityId}` : null;
}

/** Depoyu okur (başka kullanıcının ya da eski şehrin verisi asla dönmez). */
export function useCityNews(): Omit<CityState, 'owner'> {
  const owner = useCityOwner();
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return owner !== null && snapshot.owner === owner ? snapshot : EMPTY;
}

/** İlk yükleme; kullanıcı ya da şehir değişince yeniden alır. Veri zaten varsa (Bugün yüklediyse) istek atılmaz. */
export function useLoadCityNews(enabled = true): void {
  const owner = useCityOwner();
  // İlk çizimden önce: kopya varken boş bölüm bir an bile görünmesin
  useLayoutEffect(() => {
    if (enabled && owner && state.owner !== owner) showSaved(owner);
  }, [enabled, owner]);
  useEffect(() => {
    if (!enabled || !owner) return;
    if (state.owner !== owner || state.fromPhone) refreshCityNews(owner);
    return connection.onReconnect(() => {
      if (state.owner === owner && state.error) refreshCityNews(owner);
    });
  }, [enabled, owner]);
}
