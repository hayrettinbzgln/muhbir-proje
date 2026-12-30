import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { isNetworkError } from '@/lib/error-utils';
import { getFollowVersion, getSourceVersion, subscribeFollowVersion } from '@/lib/follow-store';
import { parseRows } from '@/lib/offline-rules';
import { offlineCache } from '@/lib/offline-store';
import { getReadIds, markArticleRead, subscribeReadIds, syncReadStoreUser, useReadIds } from '@/lib/read-store';
import { connection, supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';
import type { Database } from '@/types/database.types';

/**
 * 'following' = Takip sekmesi, 'source' / 'keyword' = tek sitenin / kelimenin
 * haberleri, 'city' = kullanıcının şehrinin haberleri, 'notification' = bir bildirimin haberleri
 */
export type FeedKind = 'following' | 'source' | 'keyword' | 'city' | 'notification';

/** Takip sekmesindeki süzme: hepsi, yalnızca takip edilen siteler ya da yalnızca kelime eşleşmeleri */
export type FeedFilter = 'all' | 'sources' | 'keywords';

/** Kullanıcının takip sayıları */
export type FollowCounts = { sources: number; keywords: number };

// Akış fonksiyonlarının dönüşü aynı; tip get_following_feed'den alınır
type FeedRow = Database['public']['Functions']['get_following_feed']['Returns'][number];

/** Listedeki bir haber. Üretilen tip görsel ve özeti boş olamaz sanıyor; gerçekte boş olabilirler. */
export type FeedItem = Omit<FeedRow, 'image_url' | 'summary'> & {
  image_url: string | null;
  summary: string | null;
};

type FeedOptions = {
  /** Sessiz yenileme başarılı olunca çağrılır (ekran listeyi başa almak için kullanır). */
  onSilentRefresh?: () => void;
  /** Yalnızca Takip: süzme (varsayılan 'all'). Değişince liste baştan yüklenir. */
  filter?: FeedFilter;
  /** Yalnızca 'source', 'keyword', 'city' ve 'notification': hangisi. Değişince liste baştan yüklenir. */
  targetId?: string;
};

export const PAGE_SIZE = 20;

/** Telefonda saklanan haberde bulunması gereken alanlar */
export const FEED_KEYS = ['id', 'title', 'url', 'sort_at'] as const;

/** Kullanıcı bundan aşağı kaydırdıysa telefondaki kopyanın yerine yenisi konmaz (okuduğu yer bozulmasın) */
const NEAR_TOP = 200;

/** Uygulama öne geldiğinde, son başarılı yenilemeden bu kadar süre geçtiyse liste sessizce yenilenir. */
export const SILENT_REFRESH_AFTER_MS = 5 * 60 * 1000;

export type Cursor = { sort_at: string; id: string };

type FeedState = {
  /** Bu durumun ait olduğu kullanıcı. Oturumdaki kullanıcıdan farklıysa durum geçersiz (boş) sayılır. */
  ownerId: string | null;
  /** Bu listenin neye göre alındığı (Takip'te süzme, tek site/kelimede kimliği). Farklıysa liste geçersiz sayılır. */
  scope: string;
  items: FeedItem[];
  initialLoading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  /** İlk sayfa (ilk yükleme ya da yenileme) alınamadı */
  firstPageError: boolean;
  /** Son istek internet olmadığı için başarısız */
  offline: boolean;
  /** İlk sayfanın sunucudan alındığı zaman (ms) */
  loadedAt: number | null;
  /** Sonraki sayfa alınamadı */
  loadMoreError: boolean;
  /** Yalnızca Takip: takip sayıları. null = bilinmiyor (ya da başka liste) */
  followCounts: FollowCounts | null;
};

// Boş liste her seferinde yeniden üretilmesin (gereksiz yeniden çizim olmasın)
const NO_ITEMS: FeedItem[] = [];

function emptyState(ownerId: string | null, scope: string, followCounts: FollowCounts | null = null): FeedState {
  return {
    ownerId,
    scope,
    items: NO_ITEMS,
    initialLoading: !!ownerId,
    refreshing: false,
    loadingMore: false,
    hasMore: false,
    firstPageError: false,
    offline: false,
    loadedAt: null,
    loadMoreError: false,
    followCounts,
  };
}

/** Listenin yenilenmesini gerektiren sürüm: Takip'te takip sürümü, site sayfasında o sitenin sürümü; öbürlerinde yok. */
function feedVersion(kind: FeedKind, userId: string | null, scope: string): number | null {
  if (kind === 'following') return getFollowVersion(userId);
  return kind === 'source' ? getSourceVersion(userId, scope) : null;
}

const cacheName = (scope: string) => `following:${scope}`;

/** Yeni açılan listenin başlangıcı: Takip'te varsa telefondaki kopya, yoksa boş. */
function startState(kind: FeedKind, userId: string | null, scope: string, counts: FollowCounts | null = null): FeedState {
  const empty = emptyState(userId, scope, counts);
  const saved = kind === 'following' && userId ? offlineCache.read(userId, cacheName(scope)) : null;
  const data = (saved?.data ?? {}) as { items?: unknown; counts?: FollowCounts | null };
  const items = parseRows<FeedItem>(data.items, FEED_KEYS);
  if (!saved || !items || items.length === 0) return empty;
  return {
    ...empty,
    items,
    initialLoading: false,
    hasMore: items.length >= PAGE_SIZE,
    loadedAt: saved.savedAt,
    followCounts: counts ?? data.counts ?? null,
  };
}

/**
 * Durum bu kullanıcı ve kapsama (süzme/site) aitse aynısı, değilse baştan başlayan durum. Yalnızca kapsam değiştiyse takip sayıları korunur
 * (süzmeye bağlı değiller; çipler liste yüklenirken kaybolmasın).
 */
function stateFor(kind: FeedKind, s: FeedState, userId: string | null, scope: string): FeedState {
  if (s.ownerId !== userId) return startState(kind, userId, scope);
  return s.scope === scope ? s : startState(kind, userId, scope, s.followCounts);
}

/** Sayılar alınamadıysa takibi olduğu bilinen kullanıcının son sayıları korunur (çipler geçici hatada kaybolmasın). */
function keepCounts(next: FollowCounts | null, previous: FollowCounts | null): FollowCounts | null {
  if (next) return next;
  return previous && previous.sources + previous.keywords > 0 ? previous : null;
}

async function fetchPage(kind: FeedKind, scope: string, cursor: Cursor | null): Promise<FeedItem[]> {
  const args = {
    p_limit: PAGE_SIZE,
    // İki imleç parametresi her zaman birlikte gönderilir
    ...(cursor ? { p_before_sort_at: cursor.sort_at, p_before_id: cursor.id } : {}),
  };
  const { data, error } =
    kind === 'source'
        ? await supabase.rpc('get_source_feed', { ...args, p_source_id: scope })
        : kind === 'keyword'
          ? await supabase.rpc('get_keyword_feed', { ...args, p_keyword_id: scope })
          : kind === 'notification'
            ? await supabase.rpc('get_notification_feed', { ...args, p_notification_id: scope })
            : kind === 'city'
              ? // Şehri sunucu profilden bilir; scope yalnızca şehir değişince listeyi yeniletir
                await supabase.rpc('get_city_feed', args)
              : // Süzme sunucuda yapılır (sayfa hep dolu gelsin); 'all' iken p_filter hiç gönderilmez
                await supabase.rpc('get_following_feed', scope === 'all' ? args : { ...args, p_filter: scope });
  if (error) throw error;
  return data ?? [];
}

/** Takip sayıları: yalnızca sayı istenir, satır gelmez. Hata olursa null (bilinmiyor). */
export async function fetchFollowCounts(): Promise<FollowCounts | null> {
  const [sources, keywords] = await Promise.all([
    supabase.from('user_sources').select('*', { count: 'exact', head: true }),
    supabase.from('user_keywords').select('*', { count: 'exact', head: true }),
  ]);
  if (sources.error || keywords.error || sources.count == null || keywords.count == null) return null;
  return { sources: sources.count, keywords: keywords.count };
}

export function lastCursor(page: FeedItem[]): Cursor | null {
  const last = page[page.length - 1];
  return last ? { sort_at: last.sort_at, id: last.id } : null;
}

/** Yeni öğeleri sona ekler; listede zaten olan id'ler atlanır. */
export function mergeById<T extends FeedItem>(current: T[], incoming: T[]): T[] {
  const seen = new Set(current.map((i) => i.id));
  const merged = [...current];
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    merged.push(item);
  }
  return merged;
}

/**
 * Okundu kümesini listeye işler: sunucu okundu dediyse ya da kümede varsa is_read = true.
 * Değişmeyen haberler aynı nesne kalır; hiçbir şey değişmediyse aynı dizi döner.
 */
export function applyReadIds<T extends FeedItem>(items: T[], readIds: ReadonlySet<string>): T[] {
  if (readIds.size === 0) return items;
  let changed = false;
  const next = items.map((item) => {
    if (item.is_read || !readIds.has(item.id)) return item;
    changed = true;
    return { ...item, is_read: true };
  });
  return changed ? next : items;
}

/**
 * Haber akışı (Takip, tek site, kelime, şehir, bildirim; Bugün'ünki use-home-feed.ts): ilgili RPC'yi imleçle sayfa sayfa çeker.
 * Ekran metinleri burada değil.
 */
export function useFeed(kind: FeedKind, options?: FeedOptions) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const isFocused = useIsFocused();
  const filter: FeedFilter = kind === 'following' ? (options?.filter ?? 'all') : 'all';
  const scope = kind === 'following' ? filter : (options?.targetId ?? '');

  const [stored, setState] = useState<FeedState>(() => startState(kind, userId, scope));
  // Kullanıcı, süzme ya da site değiştiyse eski liste, imleç ve hatalar gösterilmez
  const state = stateFor(kind, stored, userId, scope);
  // Süzme/site değişince saklı liste hemen bırakılır: eskisine geri dönülürse imleci sıfırlanmış liste görünmesin
  if (stored.scope !== scope) setState(state);

  // Okundu kümesi iki sekmede ortak. Liste zaten sayfa gelirken ve küme değişince işleniyor;
  // buradaki hesap güvenlik ağı ve çoğu zaman aynı diziyi döndürür.
  const readIds = useReadIds(userId);
  const items = useMemo(() => applyReadIds(state.items, readIds), [state.items, readIds]);

  // Her ilk sayfa isteği (ilk yükleme/yenileme/sessiz yenileme), kullanıcı ve süzme değişimi bu numarayı artırır.
  // Bir istek döndüğünde numara değişmişse sonucu yok sayılır (eski kullanıcı, süzme, yenileme veya sayfa).
  const generationRef = useRef(0);
  const cursorRef = useRef<Cursor | null>(null);
  const hasMoreRef = useRef(false);
  const firstPageBusyRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const firstPageErrorRef = useRef(false);
  const loadMoreErrorRef = useRef(false);
  const itemsRef = useRef<FeedItem[]>([]);
  // Son başarılı ilk sayfa yüklemesinin zamanı (ms). null = hiç başarılı yükleme olmadı.
  const lastSuccessAtRef = useRef<number | null>(null);
  // Ekrandaki liste telefondan geldi (ya da yenisi geldiğinde kullanıcı aşağıdaydı): yenilenmesi gerekiyor
  const outdatedRef = useRef(false);
  const offlineRef = useRef(false);
  const scrollYRef = useRef(0);
  // Uygulama öne geldiğinde ekran odakta değildiyse, odağa gelince 5 dakika kuralı kontrol edilir
  const pendingForegroundCheckRef = useRef(false);
  const isFocusedRef = useRef(isFocused);
  const onSilentRefreshRef = useRef(options?.onSilentRefresh);
  // Takip ve tek site: listenin sürümü (feedVersion). Takip'te kelime/site eklenince/silinince, sitede haberleri gelince artar.
  // requested = en son başlayan ilk sayfa isteğinin sürümü; seen = en son başarıyla gelen listenin sürümü.
  // null = henüz yok. Odakta sürüm "seen"den farklıysa liste yenilenir.
  const requestedVersionRef = useRef<number | null>(null);
  const seenVersionRef = useRef<number | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    isFocusedRef.current = isFocused;
  }, [isFocused]);

  // En güncel geri çağrı tutulur (ekran her çizimde yeni fonksiyon verebilir)
  useEffect(() => {
    onSilentRefreshRef.current = options?.onSilentRefresh;
  });

  /**
   * İlk sayfayı (Takip'te takip sayısıyla birlikte) alır. Durumu yalnızca istekler döndükten sonra yazar.
   * Sessiz modda sunucu hatası gösterilmez, liste korunur; başarıda onSilentRefresh çağrılır.
   * replace: ekranda telefondaki kopya var; hata gösterilir, yenisi kullanıcı listenin başındaysa konur.
   */
  const runFirstPage = useCallback(
    async (generation: number, mode: 'load' | 'silent' | 'replace') => {
      if (!userId) return;
      // Bu isteğin hangi sürümle başladığı (başarıda "görülen sürüm" bu olur)
      const followVersion = feedVersion(kind, userId, scope);
      requestedVersionRef.current = followVersion;
      const counts = kind === 'following' ? fetchFollowCounts().catch(() => null) : null;
      const [pageResult] = await Promise.allSettled([fetchPage(kind, scope, null)]);
      const offline = pageResult.status === 'rejected' && isNetworkError(pageResult.reason);
      // İnternet yoksa sayılar beklenmez: supabase-js onları birkaç saniye yeniden dener
      const followCounts = offline ? null : await counts;
      if (generation !== generationRef.current) return;
      firstPageBusyRef.current = false;
      offlineRef.current = offline;

      if (pageResult.status === 'rejected') {
        if (mode === 'silent') {
          // Liste ve imleç olduğu gibi kalır; yalnızca internetin olmadığı söylenir
          console.warn('Sessiz yenileme başarısız:', pageResult.reason);
          setState((s) => ({ ...stateFor(kind, s, userId, scope), loadingMore: false, offline }));
          return;
        }
        // Yenileme başarısızsa eldeki liste korunur
        firstPageErrorRef.current = true;
        setState((s) => ({
          ...stateFor(kind, s, userId, scope),
          initialLoading: false,
          refreshing: false,
          firstPageError: true,
          offline,
          followCounts: keepCounts(followCounts, stateFor(kind, s, userId, scope).followCounts),
        }));
        return;
      }

      const page = pageResult.value;
      if (kind === 'following') offlineCache.write(userId, cacheName(scope), { items: page, counts: followCounts });
      firstPageErrorRef.current = false;
      if (mode === 'replace' && scrollYRef.current > NEAR_TOP) {
        // Kullanıcı kopyayı okuyor: başa dönünce yeniden istenir (reportScroll)
        outdatedRef.current = true;
        setState((s) => ({ ...stateFor(kind, s, userId, scope), offline: false, firstPageError: false }));
        return;
      }
      outdatedRef.current = false;
      cursorRef.current = lastCursor(page);
      hasMoreRef.current = page.length >= PAGE_SIZE;
      loadMoreErrorRef.current = false;
      lastSuccessAtRef.current = Date.now();
      seenVersionRef.current = followVersion;
      setState((s) => ({
        ownerId: userId,
        scope,
        items: applyReadIds(mergeById([], page), getReadIds(userId)),
        initialLoading: false,
        refreshing: false,
        loadingMore: false,
        hasMore: hasMoreRef.current,
        firstPageError: false,
        offline: false,
        loadedAt: lastSuccessAtRef.current,
        loadMoreError: false,
        followCounts: keepCounts(followCounts, stateFor(kind, s, userId, scope).followCounts),
      }));
      if (mode === 'silent') onSilentRefreshRef.current?.();
    },
    [userId, kind, scope],
  );

  /** Kullanıcı eylemiyle (yenile / tekrar dene) ilk sayfayı yeniden ister; yükleniyor bayraklarını hemen açar. */
  const beginFirstPage = useCallback(
    (mode: 'initial' | 'refresh') => {
      if (!userId) return;
      const generation = ++generationRef.current;
      firstPageBusyRef.current = true;
      // Süren "sonraki sayfa" isteği artık sayılmaz; yenileme kazanır
      loadingMoreRef.current = false;
      firstPageErrorRef.current = false;
      setState((s) => ({
        ...stateFor(kind, s, userId, scope),
        initialLoading: mode === 'initial',
        refreshing: mode === 'refresh',
        loadingMore: false,
        firstPageError: false,
      }));
      runFirstPage(generation, 'load');
    },
    [userId, kind, scope, runFirstPage],
  );

  /**
   * 5 dakika kuralı: hiç başarılı yükleme yoksa, ilk sayfa isteği sürüyorsa ya da süre dolmadıysa bir şey yapmaz.
   * Süre dolduysa sessizce yeniler: bayrak açılmaz, durum yalnızca istek döndükten sonra yazılır.
   */
  const refreshIfStale = useCallback(() => {
    if (!userId) return;
    const lastSuccessAt = lastSuccessAtRef.current;
    if (lastSuccessAt == null) return;
    if (firstPageBusyRef.current) return;
    if (Date.now() - lastSuccessAt < SILENT_REFRESH_AFTER_MS) return;
    const generation = ++generationRef.current;
    firstPageBusyRef.current = true;
    // Süren "sonraki sayfa" isteği artık sayılmaz; sessiz yenileme kazanır
    loadingMoreRef.current = false;
    runFirstPage(generation, 'silent');
  }, [userId, runFirstPage]);

  // Kullanıcı (giriş/çıkış/başka hesap), süzme ya da site değişince (runFirstPage de değişir) imleç, bayraklar ve
  // 5 dakika bilgisi sıfırlanır (okundu deposu yalnızca kullanıcı değiştiyse),
  // numara artar (yoldaki eski istekler yok sayılır) ve baştan yüklenir. Oturum yoksa istek atılmaz.
  // Görünen durum yukarıda stateFor ile zaten boşa döner (initialLoading = true).
  useEffect(() => {
    const generation = ++generationRef.current;
    cursorRef.current = null;
    hasMoreRef.current = false;
    firstPageBusyRef.current = !!userId;
    loadingMoreRef.current = false;
    firstPageErrorRef.current = false;
    loadMoreErrorRef.current = false;
    lastSuccessAtRef.current = null;
    pendingForegroundCheckRef.current = false;
    requestedVersionRef.current = null;
    seenVersionRef.current = null;
    syncReadStoreUser(userId);
    outdatedRef.current = false;
    offlineRef.current = false;
    if (!userId) return;
    // Ekranda telefondaki kopya varsa sonraki sayfası da istenebilsin
    const saved = startState(kind, userId, scope);
    const hasSaved = saved.items.length > 0;
    cursorRef.current = lastCursor(saved.items);
    hasMoreRef.current = saved.hasMore;
    runFirstPage(generation, hasSaved ? 'replace' : 'load');
  }, [userId, kind, scope, runFirstPage]);

  /** Ekrandaki kopyanın yenisini ister; yolda ilk sayfa isteği varsa bir şey yapmaz. */
  const replaceOutdated = useCallback(() => {
    if (!userId || firstPageBusyRef.current) return;
    const generation = ++generationRef.current;
    firstPageBusyRef.current = true;
    loadingMoreRef.current = false;
    outdatedRef.current = false;
    runFirstPage(generation, 'replace');
  }, [userId, runFirstPage]);

  // Bağlantı geri gelince internet yokken alınamayan liste yeniden istenir
  useEffect(
    () =>
      connection.onReconnect(() => {
        if (!offlineRef.current || firstPageBusyRef.current) return;
        if (itemsRef.current.length > 0) replaceOutdated();
        else beginFirstPage('initial');
      }),
    [beginFirstPage, replaceOutdated],
  );

  /** Liste kaydırıldıkça çağrılır: başa dönülünce bekleyen yenileme yapılır. */
  const reportScroll = useCallback(
    (y: number) => {
      scrollYRef.current = y;
      if (y <= NEAR_TOP && outdatedRef.current) replaceOutdated();
    },
    [replaceOutdated],
  );

  // Okundu kümesi değişince (bu ya da diğer sekmede dokunulunca) liste güncellenir.
  // Değişmeyen haberler aynı nesne kalır; hiçbir şey değişmediyse durum hiç değişmez.
  useEffect(
    () =>
      subscribeReadIds(() => {
        setState((s) => {
          if (s.ownerId !== userId) return s;
          const next = applyReadIds(s.items, getReadIds(userId));
          return next === s.items ? s : { ...s, items: next };
        });
      }),
    [userId],
  );

  // Uygulama öne gelince: ekran odaktaysa 5 dakika kuralına bakılır, değilse yalnızca işaret konur
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      if (isFocusedRef.current) refreshIfStale();
      else pendingForegroundCheckRef.current = true;
    });
    return () => subscription.remove();
  }, [refreshIfStale]);

  // Ekran odağa gelince: yalnızca bekleyen işaret varsa kontrol edilir (sıradan sekme geçişi yenilemez)
  useEffect(() => {
    if (!isFocused || !pendingForegroundCheckRef.current) return;
    pendingForegroundCheckRef.current = false;
    refreshIfStale();
  }, [isFocused, refreshIfStale]);

  /**
   * Takip ve tek site: sürüm son başarılı listedekinden farklıysa (kelime/site eklendi/silindi, sitenin haberleri geldi) ilk sayfayı yeniden ister.
   * 5 dakika kuralına bakmaz. Hiç başarılı yükleme yoksa ya da aynı sürümle istek zaten yoldaysa bir şey yapmaz
   * (site sayfasında ilk istek eski sürümle yoldaysa yeniden istenir: yanıtı haberlerden önceki boş liste olabilir).
   * Liste boşsa yükleniyor göstergesiyle (hata normal gösterilir); doluysa sessizce (hata gösterilmez, liste kalır,
   * başarıda liste başa alınır). Numara artar: yoldaki eski istek ve "sonraki sayfa" geçersiz olur.
   * Hata olursa "görülen sürüm" değişmez; bir sonraki odakta tekrar denenir.
   */
  const refreshIfFollowChanged = useCallback(() => {
    const version = userId ? feedVersion(kind, userId, scope) : null;
    if (version === null) return;
    if (seenVersionRef.current === null && !(kind === 'source' && firstPageBusyRef.current)) return;
    if (seenVersionRef.current === version) return;
    if (firstPageBusyRef.current && requestedVersionRef.current === version) return;
    if (itemsRef.current.length === 0) {
      beginFirstPage('initial');
      return;
    }
    const generation = ++generationRef.current;
    firstPageBusyRef.current = true;
    // Süren "sonraki sayfa" isteği artık sayılmaz; yenileme kazanır
    loadingMoreRef.current = false;
    runFirstPage(generation, 'silent');
  }, [kind, userId, scope, beginFirstPage, runFirstPage]);

  // Takip ve tek site: ekran odağa gelince sürüm kontrol edilir
  useEffect(() => {
    if (isFocused) refreshIfFollowChanged();
  }, [isFocused, refreshIfFollowChanged]);

  // Ekran odaktayken sürüm değişirse (yeni eklenen sitenin haberleri geldi) aynı kontrol
  useEffect(() => {
    if (kind !== 'following' && kind !== 'source') return;
    return subscribeFollowVersion(() => {
      if (isFocusedRef.current) refreshIfFollowChanged();
    });
  }, [kind, refreshIfFollowChanged]);

  const refresh = useCallback(() => {
    beginFirstPage('refresh');
  }, [beginFirstPage]);

  const loadMore = useCallback(async () => {
    if (
      !userId ||
      loadingMoreRef.current || // aynı anda ikinci "sonraki sayfa" isteği yok
      firstPageBusyRef.current || // ilk yükleme/yenileme sürerken eski imleçle istek atılmaz
      !hasMoreRef.current ||
      loadMoreErrorRef.current || // hata varken liste sonuna her gelişte tekrar denenmez; retry() ile denenir
      !cursorRef.current
    ) {
      return;
    }
    const generation = generationRef.current;
    loadingMoreRef.current = true;
    setState((s) => ({ ...s, loadingMore: true }));

    try {
      const page = await fetchPage(kind, scope, cursorRef.current);
      if (generation !== generationRef.current) return;
      cursorRef.current = lastCursor(page) ?? cursorRef.current;
      hasMoreRef.current = page.length >= PAGE_SIZE;
      setState((s) => ({
        ...s,
        items: applyReadIds(mergeById(s.items, page), getReadIds(userId)),
        loadingMore: false,
        hasMore: hasMoreRef.current,
      }));
    } catch {
      if (generation !== generationRef.current) return;
      loadMoreErrorRef.current = true;
      setState((s) => ({ ...s, loadingMore: false, loadMoreError: true }));
    } finally {
      // Yenileme araya girdiyse bayrağa dokunulmaz (yenileme zaten sıfırladı)
      if (generation === generationRef.current) loadingMoreRef.current = false;
    }
  }, [userId, kind, scope]);

  /** Hangi istek hata verdiyse onu yeniden dener. */
  const retry = useCallback(() => {
    if (firstPageErrorRef.current) {
      beginFirstPage(itemsRef.current.length === 0 ? 'initial' : 'refresh');
      return;
    }
    if (loadMoreErrorRef.current) {
      loadMoreErrorRef.current = false;
      setState((s) => (s.ownerId === userId ? { ...s, loadMoreError: false } : s));
      loadMore();
    }
  }, [userId, beginFirstPage, loadMore]);

  /** Haberi okundu işaretler (iki sekmede birden). İşin kendisi okundu deposunda; tarayıcıyı ekran açar. */
  const markAsRead = useCallback(
    (articleId: string) => {
      if (!userId) return;
      const item = itemsRef.current.find((i) => i.id === articleId);
      if (!item) return;
      markArticleRead(userId, articleId, item.is_read);
    },
    [userId],
  );

  const { followCounts } = state;
  /** Yalnızca Takip: en az bir site veya kelime takibi var mı? null = bilinmiyor (ya da başka liste) */
  const hasFollows = followCounts ? followCounts.sources + followCounts.keywords > 0 : null;

  return { ...state, hasFollows, items, reportScroll, refresh, loadMore, retry, markAsRead };
}
