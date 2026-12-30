import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';

import { parseHomeHeader, type HomeHeader } from '@/lib/home-rules';
import { offlineCache } from '@/lib/offline-store';
import { connection, supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

/**
 * Ana sayfanın üst bölümü: Ana sayfa ve Piyasalar aynı veriyi görür.
 * Haber listesinden bağımsızdır: hata olursa eldeki veri kalır, hiç yoksa bölüm çizilmez. Açılışta telefondaki kopya gösterilir.
 */
type HomeState = { userId: string | null; header: HomeHeader | null; loading: boolean; error: boolean };

const TIMEOUT_MS = 15_000;
const EMPTY: HomeState = { userId: null, header: null, loading: true, error: false };

let state: HomeState = EMPTY;
// Her istek numarayı artırır: şehir ya da kullanıcı değişince yoldaki eski yanıt yok sayılır
let generation = 0;
const listeners = new Set<() => void>();

function setState(next: HomeState) {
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

export async function refreshHomeHeader(userId: string): Promise<void> {
  const current = ++generation;
  setState({ userId, header: state.userId === userId ? state.header : null, loading: true, error: false });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const { data, error } = await supabase.rpc('get_home_header').abortSignal(controller.signal);
    if (error) throw error;
    if (current !== generation) return;
    setState({ userId, header: parseHomeHeader(data), loading: false, error: false });
    offlineCache.write(userId, 'home-header', data);
  } catch (err) {
    console.warn('Ana sayfa üst bölümü alınamadı:', err);
    if (current === generation) setState({ ...state, loading: false, error: true });
  } finally {
    clearTimeout(timer);
  }
}

/** Depoyu okur (başka kullanıcının verisi asla dönmez). */
export function useHomeHeader(): Omit<HomeState, 'userId'> {
  const { session } = useAuth();
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return snapshot.userId === (session?.user.id ?? null) ? snapshot : EMPTY;
}

/** Ana sayfa: ilk yükleme; kullanıcı ya da şehir değişince yeniden alır. */
export function useLoadHomeHeader(): void {
  const { session, profile } = useAuth();
  const userId = session?.user.id ?? null;
  const cityId = profile?.city_id ?? null;
  // İlk çizimden önce: kopya varken boş bölüm bir an bile görünmesin
  useLayoutEffect(() => {
    if (!userId || state.userId === userId) return;
    const saved = offlineCache.read(userId, 'home-header');
    if (saved) setState({ userId, header: parseHomeHeader(saved.data), loading: true, error: false });
  }, [userId]);
  useEffect(() => {
    if (!userId) return;
    refreshHomeHeader(userId);
    return connection.onReconnect(() => {
      if (state.error) refreshHomeHeader(userId);
    });
  }, [userId, cityId]);
}
