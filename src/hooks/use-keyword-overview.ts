import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { fetchFollowCounts, SILENT_REFRESH_AFTER_MS, type FollowCounts } from '@/hooks/use-feed';
import { isNetworkError } from '@/lib/error-utils';
import { getFollowVersion, useFollowVersion } from '@/lib/follow-store';
import { parseOverview, type OverviewItem } from '@/lib/keyword-overview-rules';
import { parseRows } from '@/lib/offline-rules';
import { offlineCache } from '@/lib/offline-store';
import { connection, supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';
import type { Database } from '@/types/database.types';

type State = {
  ownerId: string | null;
  items: OverviewItem[] | null;
  /** Takip sayıları; null = bilinmiyor */
  counts: FollowCounts | null;
  refreshing: boolean;
  error: boolean;
  /** Son istek internet olmadığı için başarısız */
  offline: boolean;
  /** Listenin sunucudan alındığı zaman (ms) */
  loadedAt: number | null;
};

type Row = Database['public']['Functions']['get_keyword_overview']['Returns'][number];

const emptyState = (ownerId: string | null): State => ({
  ownerId,
  items: null,
  counts: null,
  refreshing: false,
  error: false,
  offline: false,
  loadedAt: null,
});

const CACHE_NAME = 'keyword-overview';

/** Başlangıç: varsa telefondaki kopya */
function startState(userId: string | null): State {
  const empty = emptyState(userId);
  const saved = userId ? offlineCache.read(userId, CACHE_NAME) : null;
  const data = (saved?.data ?? {}) as { rows?: unknown; counts?: FollowCounts | null };
  const rows = parseRows<Row>(data.rows, ['keyword_id', 'term']);
  if (!saved || !rows) return empty;
  return { ...empty, items: parseOverview(rows), counts: data.counts ?? null, loadedAt: saved.savedAt };
}

/**
 * Takip'in "Kelimeler" sekmesi: kelimeler, son 24 saatin haber sayıları ve en yeni haberler.
 * Kelime ya da site değişince ve uygulama 5 dakikadan sonra öne gelince sessizce yenilenir; hatada eldeki liste kalır.
 */
export function useKeywordOverview() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const isFocused = useIsFocused();
  const version = useFollowVersion(userId);
  const [stored, setState] = useState<State>(() => startState(userId));
  const state = useMemo(() => (stored.ownerId === userId ? stored : startState(userId)), [stored, userId]);

  // Her istek numarayı artırır; eski isteğin sonucu yok sayılır
  const generationRef = useRef(0);
  const offlineRef = useRef(false);
  // Son başarılı yükleme: hangi kullanıcı, hangi takip sürümü, ne zaman
  const loadedRef = useRef<{ userId: string; version: number; at: number } | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const generation = ++generationRef.current;
    const requestedVersion = getFollowVersion(userId);
    const counts = fetchFollowCounts().catch(() => null);
    const [overview] = await Promise.allSettled([supabase.rpc('get_keyword_overview')]);
    const failure = overview.status === 'rejected' ? overview.reason : overview.value.error;
    const offline = isNetworkError(failure);
    // İnternet yoksa sayılar beklenmez: supabase-js onları birkaç saniye yeniden dener
    const followCounts = offline ? null : await counts;
    if (generation !== generationRef.current) return;
    offlineRef.current = offline;
    if (failure || overview.status === 'rejected' || !overview.value.data) {
      console.warn('Kelime özeti alınamadı:', failure);
      setState((s) => {
        const own = s.ownerId === userId ? s : startState(userId);
        return { ...own, counts: followCounts ?? own.counts, refreshing: false, error: true, offline };
      });
      return;
    }
    const rows = overview.value.data;
    const items = parseOverview(rows);
    offlineCache.write(userId, CACHE_NAME, { rows, counts: followCounts });
    loadedRef.current = { userId, version: requestedVersion, at: Date.now() };
    setState((s) => ({
      ownerId: userId,
      items,
      counts: followCounts ?? (s.ownerId === userId ? s.counts : null),
      refreshing: false,
      error: false,
      offline: false,
      loadedAt: Date.now(),
    }));
  }, [userId]);

  useEffect(
    () =>
      connection.onReconnect(() => {
        if (offlineRef.current) load();
      }),
    [load],
  );

  // Ekran odaktayken: ilk yükleme, takip değişikliği ya da bayatlamış liste
  useEffect(() => {
    if (!isFocused || !userId) return;
    const loadIfNeeded = () => {
      const loaded = loadedRef.current;
      const fresh =
        loaded !== null &&
        loaded.userId === userId &&
        loaded.version === version &&
        Date.now() - loaded.at < SILENT_REFRESH_AFTER_MS;
      if (!fresh) load();
    };
    loadIfNeeded();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') loadIfNeeded();
    });
    return () => subscription.remove();
  }, [isFocused, userId, version, load]);

  const refresh = useCallback(() => {
    setState((s) => ({ ...(s.ownerId === userId ? s : startState(userId)), refreshing: true, error: false }));
    load();
  }, [userId, load]);

  return { ...state, userId, loading: state.items === null && !state.error, refresh };
}
