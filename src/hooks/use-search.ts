import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { applyReadIds, lastCursor, mergeById, PAGE_SIZE, type Cursor, type FeedItem } from '@/hooks/use-feed';
import { markArticleRead, syncReadStoreUser, useReadIds } from '@/lib/read-store';
import { cleanSearchQuery, isSearchable } from '@/lib/search-rules';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

/** Yazmayı bırakınca bu kadar beklenip aranır (A17). */
const SEARCH_DELAY_MS = 400;

/**
 * idle = kutu boş; too_short = aranabilir kelime yok (A10);
 * pending = metin aranabilir ama arama henüz başlamadı (bekleme süresi); önceki sonuçlar varsa durur (A24);
 * loading = yeni arama, tam ekran gösterge; ready = sonuç geldi (boş olabilir); error = ilk sayfa alınamadı, liste boş.
 */
export type SearchStatus = 'idle' | 'too_short' | 'pending' | 'loading' | 'ready' | 'error';

type SearchState = {
  /** Bu durumun ait olduğu kullanıcı. Oturumdaki kullanıcıdan farklıysa durum boş sayılır. */
  ownerId: string | null;
  /** Sonuçların ait olduğu (en son başlatılan) sorgu. null = arama yok. */
  query: string | null;
  /** Yalnızca query doluyken anlamlı */
  phase: 'loading' | 'ready' | 'error';
  items: FeedItem[];
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreError: boolean;
  refreshing: boolean;
  refreshError: boolean;
};

const NO_ITEMS: FeedItem[] = [];

function emptyState(ownerId: string | null): SearchState {
  return {
    ownerId,
    query: null,
    phase: 'loading',
    items: NO_ITEMS,
    hasMore: false,
    loadingMore: false,
    loadMoreError: false,
    refreshing: false,
    refreshError: false,
  };
}

async function fetchPage(query: string, cursor: Cursor | null): Promise<FeedItem[]> {
  const { data, error } = await supabase.rpc('search_articles', {
    p_query: query,
    p_limit: PAGE_SIZE,
    // İki imleç parametresi her zaman birlikte gönderilir
    ...(cursor ? { p_before_sort_at: cursor.sort_at, p_before_id: cursor.id } : {}),
  });
  if (error) throw error;
  // Üretilen tip görsel ve özeti boş olamaz sanıyor; FeedItem bunları null kabul ediyor
  return data ?? [];
}

/**
 * Arama ekranının verisi. Ekran kutudaki metni verir; temizleme, bekleme süresi,
 * istek ve sayfalama burada. Ekran metinleri burada değil.
 */
export function useSearch(text: string) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  const clean = cleanSearchQuery(text);
  const searchable = clean !== '' && isSearchable(clean);

  const [stored, setState] = useState<SearchState>(() => emptyState(userId));

  // Metin aranamaz hâle geldiyse (boş ya da çok kısa) eski sonuçlar hemen temizlenir.
  // Efekt içinde setState yasak (lint); bu, React'in "önceki değere göre durumu düzelt" desenidir.
  // Koşul düzeltmeden sonra yanlış olur, yani bir kez çalışır.
  if (!searchable && stored.query !== null) {
    setState(emptyState(userId));
  }

  // Kullanıcı değiştiyse eski kullanıcının sonuçları gösterilmez
  const state = stored.ownerId === userId ? stored : emptyState(userId);

  const readIds = useReadIds(userId);
  const items = useMemo(() => applyReadIds(state.items, readIds), [state.items, readIds]);

  // Her yeni ilk sayfa araması, yenileme, aranamaz metne geçiş, kullanıcı değişimi ve ekrandan çıkış
  // bu numarayı artırır. Dönen istek, başladığı numara güncel değilse yok sayılır.
  const generationRef = useRef(0);
  // En son başlatılan aramanın sorgusu (aynı sorguda yeni istek atmamak için). null = yok.
  const activeQueryRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cursorRef = useRef<Cursor | null>(null);
  const hasMoreRef = useRef(false);
  // İlk sayfa (yeni arama ya da yenileme) isteği yolda
  const firstPageBusyRef = useRef(false);
  const loadingMoreRef = useRef(false);
  // İlk sayfası hata veren sorgu (retry için). null = hata yok.
  const failedQueryRef = useRef<string | null>(null);
  const refreshErrorRef = useRef(false);
  const loadMoreErrorRef = useRef(false);
  const itemsRef = useRef<FeedItem[]>([]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  /** Yoldaki istekleri geçersiz kılar, imleci ve bayrakları sıfırlar. */
  const resetRequests = useCallback(() => {
    generationRef.current++;
    activeQueryRef.current = null;
    cursorRef.current = null;
    hasMoreRef.current = false;
    firstPageBusyRef.current = false;
    loadingMoreRef.current = false;
    failedQueryRef.current = null;
    refreshErrorRef.current = false;
    loadMoreErrorRef.current = false;
  }, []);

  /** İlk sayfayı ister. Durumu yalnızca istek döndükten sonra ve numara güncelse yazar. */
  const runFirstPage = useCallback(
    async (generation: number, query: string, isRefresh: boolean) => {
      let page: FeedItem[];
      try {
        page = await fetchPage(query, null);
      } catch {
        if (generation !== generationRef.current) return;
        firstPageBusyRef.current = false;
        if (isRefresh) {
          // Yenileme hatasında liste kalır
          refreshErrorRef.current = true;
          setState((s) => ({ ...s, refreshing: false, refreshError: true }));
        } else {
          // "Son başlatılan sorgu" kaydı silinir: aynı sorgu yeniden yazılınca ya da "Ara"ya basılınca tekrar aranır
          activeQueryRef.current = null;
          failedQueryRef.current = query;
          setState((s) => ({ ...s, phase: 'error' }));
        }
        return;
      }
      if (generation !== generationRef.current) return;
      firstPageBusyRef.current = false;
      cursorRef.current = lastCursor(page);
      hasMoreRef.current = page.length >= PAGE_SIZE;
      failedQueryRef.current = null;
      refreshErrorRef.current = false;
      loadMoreErrorRef.current = false;
      setState({
        ownerId: userId,
        query,
        phase: 'ready',
        items: mergeById([], page),
        hasMore: hasMoreRef.current,
        loadingMore: false,
        loadMoreError: false,
        refreshing: false,
        refreshError: false,
      });
    },
    [userId],
  );

  /** Yeni arama: önceki sonuçlar temizlenir, tam ekran gösterge açılır. Aynı sorgu kontrolünü çağıran yapar. */
  const beginSearch = useCallback(
    (query: string) => {
      if (!userId) return;
      clearTimer();
      resetRequests();
      const generation = generationRef.current;
      activeQueryRef.current = query;
      firstPageBusyRef.current = true;
      setState({ ...emptyState(userId), query, phase: 'loading' });
      runFirstPage(generation, query, false);
    },
    [userId, clearTimer, resetRequests, runFirstPage],
  );

  // Kullanıcı değişince (giriş/çıkış/başka hesap): yoldaki istekler geçersiz, okundu deposu bu kullanıcıya bağlanır.
  // Aşağıdaki efekt de aynı turda çalışır ve kutudaki metin aranabilirse yeni kullanıcı için baştan arar.
  useEffect(() => {
    clearTimer();
    resetRequests();
    syncReadStoreUser(userId);
  }, [userId, clearTimer, resetRequests]);

  // Metin değişince: aranamazsa her şey durur; aynı sorguysa bir şey yapılmaz; değilse süre baştan başlar.
  useEffect(() => {
    clearTimer();
    if (!searchable) {
      resetRequests();
      return;
    }
    if (clean === activeQueryRef.current) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      beginSearch(clean);
    }, SEARCH_DELAY_MS);
  }, [clean, searchable, clearTimer, resetRequests, beginSearch]);

  // Ekrandan çıkış: bekleme süresi temizlenir, yoldaki isteklerin sonucu yok sayılır
  useEffect(
    () => () => {
      clearTimer();
      resetRequests();
    },
    [clearTimer, resetRequests],
  );

  /** "Ara" tuşu: beklemeden arar. Aynı sorgu zaten aranmışsa yeni istek yok. */
  const submit = useCallback(() => {
    clearTimer();
    if (!searchable || clean === activeQueryRef.current) return;
    beginSearch(clean);
  }, [clean, searchable, clearTimer, beginSearch]);

  /** Çekip yenileme: yalnızca kutudaki sorgu en son aranan sorguysa ve sonuç gelmişse. Liste yerinde kalır. */
  const refresh = useCallback(() => {
    const query = activeQueryRef.current;
    // İlk sayfa hatasında kayıt zaten null olduğu için yenileme çalışmaz (o durumda retry kullanılır)
    if (!userId || query === null || clean !== query) return;
    if (firstPageBusyRef.current) return;
    const generation = ++generationRef.current;
    firstPageBusyRef.current = true;
    refreshErrorRef.current = false;
    // Süren "sonraki sayfa" isteği artık sayılmaz; yenileme kazanır
    loadingMoreRef.current = false;
    setState((s) => ({ ...s, refreshing: true, refreshError: false, loadingMore: false }));
    runFirstPage(generation, query, true);
  }, [userId, clean, runFirstPage]);

  const loadMore = useCallback(async () => {
    const query = activeQueryRef.current;
    if (
      !userId ||
      query === null ||
      loadingMoreRef.current || // aynı anda ikinci "sonraki sayfa" isteği yok
      firstPageBusyRef.current || // ilk sayfa/yenileme sürerken eski imleçle istek atılmaz
      !hasMoreRef.current ||
      loadMoreErrorRef.current || // hata varken otomatik tekrar yok; retry() ile denenir
      !cursorRef.current
    ) {
      return;
    }
    const generation = generationRef.current;
    loadingMoreRef.current = true;
    setState((s) => ({ ...s, loadingMore: true }));

    try {
      const page = await fetchPage(query, cursorRef.current);
      if (generation !== generationRef.current) return;
      cursorRef.current = lastCursor(page) ?? cursorRef.current;
      hasMoreRef.current = page.length >= PAGE_SIZE;
      setState((s) => ({
        ...s,
        items: mergeById(s.items, page),
        loadingMore: false,
        hasMore: hasMoreRef.current,
      }));
    } catch {
      if (generation !== generationRef.current) return;
      loadMoreErrorRef.current = true;
      setState((s) => ({ ...s, loadingMore: false, loadMoreError: true }));
    } finally {
      // Araya yeni arama/yenileme girdiyse bayrağa dokunulmaz (o zaten sıfırladı)
      if (generation === generationRef.current) loadingMoreRef.current = false;
    }
  }, [userId]);

  /** Hangi istek hata verdiyse onu yeniden dener (aynı sorgu kuralı burada uygulanmaz). */
  const retry = useCallback(() => {
    if (failedQueryRef.current !== null) {
      beginSearch(failedQueryRef.current);
      return;
    }
    if (activeQueryRef.current === null) return;
    if (refreshErrorRef.current) {
      refresh();
      return;
    }
    if (loadMoreErrorRef.current) {
      loadMoreErrorRef.current = false;
      setState((s) => ({ ...s, loadMoreError: false }));
      loadMore();
    }
  }, [beginSearch, refresh, loadMore]);

  /** Haberi okundu işaretler (Ana sayfa ve Takip de görür). Tarayıcıyı ekran açar. */
  const markAsRead = useCallback(
    (articleId: string) => {
      if (!userId) return;
      const item = itemsRef.current.find((i) => i.id === articleId);
      if (!item) return;
      markArticleRead(userId, articleId, item.is_read);
    },
    [userId],
  );

  // Ekrana verilen durum. state.query = en son başlatılan arama (beginSearch yazar).
  // Kutudaki sorgu ondan farklıysa ya da hiç arama yoksa: pending (bekleme süresi; istek henüz başlamadı).
  const status: SearchStatus =
    clean === ''
      ? 'idle'
      : !searchable
        ? 'too_short'
        : state.query === null || state.query !== clean
          ? 'pending'
          : state.phase;
  // Sonuçlar yalnızca metin aranabilirken verilir. pending'de önceki aramanın sonuçları (ve activeQuery'si) kalır;
  // yeni arama başlayınca (loading) beginSearch temizler.
  const hasQuery = searchable && state.query !== null;

  return {
    status,
    items: hasQuery ? items : NO_ITEMS,
    /** Sonuçların ait olduğu sorgu ("sonuç yok" metni için) */
    activeQuery: hasQuery ? state.query : null,
    hasMore: hasQuery && state.hasMore,
    loadingMore: hasQuery && state.loadingMore,
    loadMoreError: hasQuery && state.loadMoreError,
    refreshing: hasQuery && state.refreshing,
    refreshError: hasQuery && state.refreshError,
    submit,
    loadMore,
    retry,
    refresh,
    markAsRead,
  };
}
