import { useCallback, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';

import { applyReadIds, FEED_KEYS, lastCursor, mergeById, PAGE_SIZE, SILENT_REFRESH_AFTER_MS, type Cursor, type FeedItem } from '@/hooks/use-feed';
import { isNetworkError } from '@/lib/error-utils';
import { needsFallback, withoutHeadlines, type HomeTab } from '@/lib/home-feed-rules';
import { parseRows } from '@/lib/offline-rules';
import { offlineCache } from '@/lib/offline-store';
import { markArticleRead, syncReadStoreUser, useReadIds } from '@/lib/read-store';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

/** Bugün listesindeki haber. Yedek listeden (12 kanalın en yenileri) geldiyse kategorisi bilinmez. */
export type HomeItem = FeedItem & { category: string | null; in_headlines: boolean };

/** Akışta sıra numarası, yedek listede zaman + kimlik */
type HomeCursor = { position: number } | Cursor;

type HomeList = {
  items: HomeItem[];
  cursor: HomeCursor | null;
  hasMore: boolean;
  initialLoading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  /** İlk sayfa (ilk yükleme ya da yenileme) alınamadı */
  firstPageError: boolean;
  /** Son istek internet olmadığı için başarısız */
  offline: boolean;
  /** Sonraki sayfa alınamadı */
  loadMoreError: boolean;
  /** İlk sayfanın sunucudan alındığı zaman (ms) */
  loadedAt: number | null;
  /** Yenilenmesi gerekiyor: telefondaki kopya, ya da yenisi geldiğinde kullanıcı listenin içindeydi */
  outdated: boolean;
};

const EMPTY: HomeList = {
  items: [],
  cursor: null,
  hasMore: false,
  initialLoading: true,
  refreshing: false,
  loadingMore: false,
  firstPageError: false,
  offline: false,
  loadMoreError: false,
  loadedAt: null,
  outdated: false,
};

/**
 * Sekmelerin listeleri uygulama açık kaldıkça bellekte durur: sekmeye dönünce yeniden beklenmez.
 * Başka kullanıcının listesi asla dönmez.
 */
let state: { userId: string | null; lists: Partial<Record<HomeTab, HomeList>> } = { userId: null, lists: {} };
/** Her ilk sayfa isteği o sekmenin numarasını artırır: yoldaki eski yanıtlar yok sayılır */
const generations = new Map<HomeTab, number>();
/** İlk sayfası yolda olan sekmeler (sessiz yenileme dahil) */
const busy = new Set<HomeTab>();
const listeners = new Set<() => void>();

const listOf = (tab: HomeTab) => state.lists[tab] ?? EMPTY;

function setList(tab: HomeTab, changes: Partial<HomeList>) {
  state = { ...state, lists: { ...state.lists, [tab]: { ...listOf(tab), ...changes } } };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getSnapshot = () => state;

function syncUser(userId: string | null) {
  syncReadStoreUser(userId);
  if (state.userId === userId) return;
  for (const [tab, generation] of generations) generations.set(tab, generation + 1);
  busy.clear();
  state = { userId, lists: {} };
  for (const listener of listeners) listener();
}

const cacheName = (tab: HomeTab) => `home:${tab}`;

/** Sekme ilk kez açılıyorsa telefondaki kopyayı gösterir. */
function showSaved(userId: string, tab: HomeTab) {
  if (state.lists[tab]) return;
  const saved = offlineCache.read(userId, cacheName(tab));
  const { items: rows, cursor } = (saved?.data ?? {}) as { items?: unknown; cursor?: HomeCursor | null };
  const items = parseRows<HomeItem>(rows, FEED_KEYS);
  if (!saved || !items || items.length === 0) return;
  setList(tab, {
    items: mergeById([], items),
    cursor: cursor ?? null,
    hasMore: !!cursor && items.length >= PAGE_SIZE,
    initialLoading: false,
    loadedAt: saved.savedAt,
    outdated: true,
  });
}

async function fetchFallback(cursor: Cursor | null) {
  const { data, error } = await supabase.rpc('get_featured_feed', {
    p_limit: PAGE_SIZE,
    ...(cursor ? { p_before_sort_at: cursor.sort_at, p_before_id: cursor.id } : {}),
  });
  if (error) throw error;
  const items: HomeItem[] = (data ?? []).map((row) => ({ ...row, category: null, in_headlines: false }));
  return { items, cursor: lastCursor(items) };
}

async function fetchPage(tab: HomeTab, cursor: HomeCursor | null): Promise<{ items: HomeItem[]; cursor: HomeCursor | null }> {
  if (cursor && !('position' in cursor)) return fetchFallback(cursor);
  const { data, error } = await supabase.rpc('get_home_feed', {
    p_limit: PAGE_SIZE,
    ...(tab === 'karisik' ? {} : { p_category: tab }),
    ...(cursor ? { p_before: cursor.position } : {}),
  });
  if (error) throw error;
  const rows = data ?? [];
  if (!cursor && needsFallback(tab, rows[0]?.added_at ?? null, Date.now())) return fetchFallback(null);
  const last = rows[rows.length - 1];
  return { items: rows, cursor: last ? { position: last.position } : null };
}

/**
 * İlk sayfayı alır. Sessiz modda yeni liste yalnızca `canApply` izin verirse yazılır (kullanıcı bu arada aşağı kaydırdıysa
 * okuduğu yer değişmez, başa dönünce yeniden istenir) ve sunucu hatası yalnızca ekrandaki liste telefondan geldiyse gösterilir.
 */
async function loadFirstPage(tab: HomeTab, mode: 'initial' | 'refresh' | 'silent', canApply: () => boolean = () => true) {
  const generation = (generations.get(tab) ?? 0) + 1;
  generations.set(tab, generation);
  busy.add(tab);
  if (mode !== 'silent') {
    setList(tab, { initialLoading: mode === 'initial', refreshing: mode === 'refresh', loadingMore: false, firstPageError: false });
  } else if (listOf(tab).loadingMore) {
    setList(tab, { loadingMore: false });
  }
  try {
    const page = await fetchPage(tab, null);
    if (generations.get(tab) !== generation) return;
    const { userId } = state;
    if (userId) offlineCache.write(userId, cacheName(tab), page);
    if (mode === 'silent' && !canApply()) {
      setList(tab, { offline: false, firstPageError: false, outdated: true });
      return;
    }
    setList(tab, {
      ...EMPTY,
      items: mergeById([], page.items),
      cursor: page.cursor,
      hasMore: page.items.length >= PAGE_SIZE,
      initialLoading: false,
      loadedAt: Date.now(),
    });
  } catch (err) {
    if (generations.get(tab) !== generation) return;
    const offline = isNetworkError(err);
    if (mode === 'silent') {
      console.warn('Sessiz yenileme başarısız:', err);
      if (offline || listOf(tab).outdated) setList(tab, { offline, firstPageError: !offline });
      return;
    }
    // Yenileme başarısızsa eldeki liste korunur
    setList(tab, { initialLoading: false, refreshing: false, firstPageError: true, offline });
  } finally {
    if (generations.get(tab) === generation) busy.delete(tab);
  }
}

async function loadNextPage(tab: HomeTab) {
  const list = listOf(tab);
  // Hata varken liste sonuna her gelişte yeniden denenmez; retry() ile denenir
  if (busy.has(tab) || list.loadingMore || !list.hasMore || list.loadMoreError || !list.cursor) return;
  const generation = generations.get(tab);
  setList(tab, { loadingMore: true });
  try {
    const page = await fetchPage(tab, list.cursor);
    if (generations.get(tab) !== generation) return;
    setList(tab, {
      items: mergeById(listOf(tab).items, page.items),
      cursor: page.cursor ?? list.cursor,
      hasMore: page.items.length >= PAGE_SIZE,
      loadingMore: false,
    });
  } catch {
    if (generations.get(tab) === generation) setList(tab, { loadingMore: false, loadMoreError: true });
  }
}

/** Bugün'ün alt listesi: seçili sekmenin haberleri. */
export function useHomeFeed(tab: HomeTab) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const list = snapshot.userId === userId ? (snapshot.lists[tab] ?? EMPTY) : EMPTY;

  const readIds = useReadIds(userId);
  const items = useMemo(() => {
    const read = applyReadIds(list.items, readIds);
    return tab === 'karisik' ? withoutHeadlines(read) : read;
  }, [list.items, readIds, tab]);

  // İlk çizimden önce: kopya varken boş liste bir an bile görünmesin
  useLayoutEffect(() => {
    syncUser(userId);
    if (userId) showSaved(userId, tab);
  }, [userId, tab]);

  // Sekme ilk kez açılınca (ya da kullanıcı değişince) yüklenir; yüklenmiş liste yeniden istenmez
  useEffect(() => {
    syncUser(userId);
    if (userId && !state.lists[tab]) loadFirstPage(tab, 'initial');
  }, [userId, tab]);

  const refresh = useCallback(() => {
    if (userId) loadFirstPage(tab, 'refresh');
  }, [userId, tab]);

  /** Liste telefondan geldiyse ya da son yükleme 5 dakikadan eskiyse sessizce yeniler. Yenileme başladıysa true. */
  const refreshIfStale = useCallback(
    (canApply: () => boolean) => {
      const { loadedAt, outdated } = listOf(tab);
      if (!userId || loadedAt === null || busy.has(tab)) return false;
      if (!outdated && Date.now() - loadedAt < SILENT_REFRESH_AFTER_MS) return false;
      loadFirstPage(tab, 'silent', canApply);
      return true;
    },
    [userId, tab],
  );

  /** Bağlantı geri geldi: internet yokken alınamayan liste yeniden istenir. */
  const reconnect = useCallback(
    (canApply: () => boolean) => {
      const { offline, items: shown } = listOf(tab);
      if (userId && offline && !busy.has(tab)) loadFirstPage(tab, shown.length > 0 ? 'silent' : 'initial', canApply);
    },
    [userId, tab],
  );

  const loadMore = useCallback(() => {
    if (userId) loadNextPage(tab);
  }, [userId, tab]);

  /** Hangi istek hata verdiyse onu yeniden dener. */
  const retry = useCallback(() => {
    if (!userId) return;
    const current = listOf(tab);
    if (current.firstPageError) {
      loadFirstPage(tab, current.items.length === 0 ? 'initial' : 'refresh');
    } else if (current.loadMoreError) {
      setList(tab, { loadMoreError: false });
      loadNextPage(tab);
    }
  }, [userId, tab]);

  const markAsRead = useCallback(
    (articleId: string) => {
      const item = items.find((i) => i.id === articleId);
      if (userId && item) markArticleRead(userId, articleId, item.is_read);
    },
    [userId, items],
  );

  return { ...list, items, refresh, refreshIfStale, reconnect, loadMore, retry, markAsRead };
}
