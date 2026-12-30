import { AppState } from 'react-native';

import { isNetworkError } from '@/lib/error-utils';
import { parseRows } from '@/lib/offline-rules';
import { offlineCache } from '@/lib/offline-store';
import { connection, supabase } from '@/lib/supabase';

/**
 * Kayıt deposu: kullanıcının kaydettiği haberler. Haber kartları ve Kaydedilenler sekmesi aynı listeyi buradan görür.
 * Kayıtlar url ile eşleşir: haber 14 gün sonra silinince article_id boşalır, kayıt kalır.
 * Kullanıcıya bağlıdır, kullanıcı değişince (çıkış dahil) sıfırlanır. Açılışta telefondaki kopya gösterilir.
 */

/** Listede tutulan en fazla kayıt (tek istekte). */
const SAVED_FETCH_LIMIT = 1000;

export type SavedItem = {
  article_id: string | null;
  url: string;
  title: string;
  source_name: string | null;
  image_url: string | null;
  saved_at: string;
};

/** Kaydedilecek haber (kartta gösterilen alanlar). */
export type SavableArticle = {
  /** Kayıtlılar listesinde haber sunucudan silinmiş olabilir */
  id: string | null;
  url: string;
  title: string;
  source_name: string | null;
  image_url: string | null;
};

export type SaveResult =
  | { status: 'saved' }
  /** Ekran eski hâline döndü; mesaj gösterilir */
  | { status: 'error'; message: string }
  /** Aynı haberin isteği sürüyor; son seçim ondan sonra gönderilir */
  | { status: 'queued' }
  /** Bu arada kullanıcı değişti; sonuç yok sayıldı */
  | { status: 'ignored' };

export type SavedState = {
  /** Bu durumun ait olduğu kullanıcı. Oturumdaki kullanıcıdan farklıysa durum geçersiz (boş) sayılır. */
  ownerId: string | null;
  /** En yeni kayıt üstte */
  items: SavedItem[];
  urls: ReadonlySet<string>;
  initialLoading: boolean;
  refreshing: boolean;
  loadError: boolean;
  /** Son istek internet olmadığı için başarısız */
  offline: boolean;
  loaded: boolean;
  /** Listenin sunucudan alındığı zaman (ms) */
  loadedAt: number | null;
};

const SAVE_ERROR = 'Haber kaydedilemedi. Tekrar dene.';
const REMOVE_ERROR = 'Kayıt silinemedi. Tekrar dene.';
const COLUMNS = 'article_id, url, title, source_name, image_url, saved_at';

const NO_ITEMS: SavedItem[] = [];
const NO_URLS: ReadonlySet<string> = new Set();

export function emptySavedState(ownerId: string | null): SavedState {
  return {
    ownerId,
    items: NO_ITEMS,
    urls: NO_URLS,
    initialLoading: !!ownerId,
    refreshing: false,
    loadError: false,
    offline: false,
    loaded: false,
    loadedAt: null,
  };
}

// Her değişiklikte YENİ nesne üretilir; değişiklik yoksa aynı nesne kalır (useSyncExternalStore bunu ister)
let state: SavedState = emptySavedState(null);
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function setState(update: (s: SavedState) => SavedState) {
  const next = update(state);
  if (next === state) return;
  state = next;
  emit();
}

export function subscribeSaved(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSavedSnapshot(): SavedState {
  return state;
}

/** Bu haber kayıtlı mı? (boolean döner: yalnızca durumu değişen kart yeniden çizilir) */
export function isSaved(url: string): boolean {
  return state.urls.has(url);
}

let currentUserId: string | null | undefined;
// Her liste isteği ve kullanıcı değişimi artırır; eski liste yanıtı yok sayılır
let generation = 0;
// Yalnızca kullanıcı değişince artar (yenileme kaydet/çıkar isteklerini iptal etmez)
let userGeneration = 0;
// Başarılı her kayıt/silmede artar. Liste isteği sürerken artarsa gelen liste eski olabilir; yeniden istenir.
let mutationSeq = 0;
let loadingGeneration: number | null = null;
// Sunucuya henüz yazılmamış son seçim (null = kayıttan çıkar). İsteği süren her url burada durur.
let desired = new Map<string, SavedItem | null>();

/** Depoyu bu kullanıcıya bağlar. Farklı kullanıcıysa her şey sıfırlanır. */
export function syncSavedStoreUser(userId: string | null): void {
  if (currentUserId === userId) return;
  currentUserId = userId;
  generation += 1;
  userGeneration += 1;
  loadingGeneration = null;
  desired = new Map();
  state = emptySavedState(userId);
  emit();
}

const SAVED_KEYS = ['url', 'title', 'saved_at'] as const;

/** Oturumu açık kullanıcı belli olunca (sekmeler kurulurken): önce telefondaki kopya, arkada yenisi. */
export function startSavedStore(userId: string): void {
  syncSavedStoreUser(userId);
  const saved = offlineCache.read(userId, 'saved');
  const rows = parseRows<SavedItem>(saved?.data, SAVED_KEYS);
  if (saved && rows && !state.loaded && state.items.length === 0) {
    setState((s) => ({ ...withItems(s, rows), initialLoading: false, loadedAt: saved.savedAt }));
  }
  ensureSavedLoaded({ refreshIfLoaded: false });
}

function store() {
  if (state.ownerId && state.loaded) offlineCache.write(state.ownerId, 'saved', state.items);
}

// Oturum değişince depo yeni kullanıcıya bağlanır. Liste, kartlar doğru işareti göstersin diye hemen istenir;
// istek geri çağrının DIŞINA bırakılır (içinden Supabase'e istek atmak kilitlenmeye yol açabilir).
supabase.auth.onAuthStateChange((event, session) => {
  // Açılıştaki "oturum yok" internetsizken de gelir; kullanıcıyı sekmeler bildirir (startSavedStore)
  if (event === 'INITIAL_SESSION' && !session) return;
  syncSavedStoreUser(session?.user.id ?? null);
  setTimeout(() => ensureSavedLoaded({ refreshIfLoaded: false }), 0);
});

// Liste alınamadıysa (ör. internet yoktu) uygulama öne gelince yeniden denenir
AppState.addEventListener('change', (next) => {
  if (next === 'active') ensureSavedLoaded({ refreshIfLoaded: false });
});

connection.onReconnect(() => {
  if (state.offline) ensureSavedLoaded();
});

/** Yeni kayıt en üstte: saved_at'e göre azalan sırayla yerine koyar; item null ise url çıkarılır. */
function withItem(items: SavedItem[], url: string, item: SavedItem | null): SavedItem[] {
  const rest = items.filter((i) => i.url !== url);
  if (!item) return rest.length === items.length ? items : rest;
  const index = rest.findIndex((i) => Date.parse(i.saved_at) <= Date.parse(item.saved_at));
  rest.splice(index === -1 ? rest.length : index, 0, item);
  return rest;
}

function withItems(s: SavedState, items: SavedItem[]): SavedState {
  if (items === s.items) return s;
  return { ...s, items, urls: new Set(items.map((i) => i.url)) };
}

async function runLoad(userId: string, gen: number): Promise<void> {
  loadingGeneration = gen;
  let mutationAtStart: number;
  let rows: SavedItem[] | null;
  let offline = false;
  do {
    mutationAtStart = mutationSeq;
    try {
      const { data, error } = await supabase
        .from('saved_articles')
        .select(COLUMNS)
        .eq('user_id', userId)
        .order('saved_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(SAVED_FETCH_LIMIT)
        // Bağlantı gelince zaten yeniden istenir; kullanıcı 7 saniye beklemesin
        .retry(false);
      if (error) throw error;
      rows = data ?? [];
    } catch (err) {
      console.warn('Kaydedilenler alınamadı:', err);
      rows = null;
      offline = isNetworkError(err);
    }
    if (gen !== generation) return;
  } while (mutationSeq !== mutationAtStart);
  loadingGeneration = null;

  if (!rows) {
    // Yenileme başarısızsa eldeki liste korunur
    setState((s) => ({ ...s, initialLoading: false, refreshing: false, loadError: true, offline }));
    return;
  }

  // Yazılmayı bekleyen seçimler ekranda kalır
  let items = rows;
  for (const [url, item] of desired) items = withItem(items, url, item);
  setState((s) => ({
    ...withItems(s, items.length === 0 ? NO_ITEMS : items),
    initialLoading: false,
    refreshing: false,
    loadError: false,
    offline: false,
    loaded: true,
    loadedAt: Date.now(),
  }));
  store();
}

function beginLoad(userId: string, mode: 'initial' | 'refresh' | 'silent'): void {
  const gen = ++generation;
  if (mode !== 'silent') {
    setState((s) => ({ ...s, initialLoading: mode === 'initial', refreshing: mode === 'refresh', loadError: false }));
  }
  runLoad(userId, gen);
}

/** Liste henüz alınmadıysa alır; alındıysa ve refreshIfLoaded ise arkada sessizce yeniler. */
export function ensureSavedLoaded({ refreshIfLoaded = true }: { refreshIfLoaded?: boolean } = {}): void {
  if (!currentUserId || loadingGeneration !== null) return;
  if (state.loaded && !refreshIfLoaded) return;
  beginLoad(currentUserId, state.loaded || state.items.length > 0 ? 'silent' : 'initial');
}

/** Aşağı çekip yenileme ve "Tekrar dene". */
export function refreshSaved(): void {
  if (!currentUserId) return;
  beginLoad(currentUserId, state.items.length === 0 ? 'initial' : 'refresh');
}

async function write(userId: string, url: string, item: SavedItem | null): Promise<void> {
  if (!item) {
    const { error } = await supabase.from('saved_articles').delete().eq('user_id', userId).eq('url', url);
    if (error) throw error;
    return;
  }
  // Zaten kayıtlıysa hata vermez (user_id + url tekil)
  const upsert = (articleId: string | null) =>
    supabase.from('saved_articles').upsert(
      {
        user_id: userId,
        article_id: articleId,
        url: item.url,
        title: item.title,
        source_name: item.source_name,
        image_url: item.image_url,
      },
      { onConflict: 'user_id,url', ignoreDuplicates: true },
    );
  let { error } = await upsert(item.article_id);
  // Haber bu arada sunucudan silinmiş (23503): kayıt habere bağlanmadan yapılır
  if (error?.code === '23503') ({ error } = await upsert(null));
  if (error) throw error;
}

/**
 * Seçimi ekranda hemen uygular, sonra sunucuya yazar. Aynı haberin istekleri sırayla gider; arada yapılan
 * dokunuşlardan yalnızca sonuncusu gönderilir. Hatada sunucudaki son hâle dönülür.
 */
async function choose(url: string, item: SavedItem | null): Promise<SaveResult> {
  const userId = currentUserId;
  if (!userId) return { status: 'ignored' };
  const running = desired.has(url);
  const previous = state.items.find((i) => i.url === url) ?? null;
  desired.set(url, item);
  setState((s) => withItems(s, withItem(s.items, url, item)));
  if (running) return { status: 'queued' };

  const myUserGeneration = userGeneration;
  // Sunucuda olduğu bilinen hâl
  let confirmed = previous;
  for (;;) {
    const next = desired.get(url) ?? null;
    let failed = false;
    try {
      await write(userId, url, next);
    } catch (err) {
      console.warn('Kayıt işlemi başarısız:', err);
      failed = true;
    }
    if (myUserGeneration !== userGeneration) return { status: 'ignored' };
    if (!failed) {
      confirmed = next;
      mutationSeq += 1;
    }
    const latest = desired.get(url) ?? null;
    // Son seçim sunucudaki hâlle aynıysa iş bitti
    if (!!latest === !!confirmed) break;
    // Gönderilen seçim hâlâ son seçimse ve yazılamadıysa: eski hâle dön
    if (failed && !!latest === !!next) {
      desired.delete(url);
      setState((s) => withItems(s, withItem(s.items, url, confirmed)));
      return { status: 'error', message: next ? SAVE_ERROR : REMOVE_ERROR };
    }
  }
  desired.delete(url);
  store();
  return { status: 'saved' };
}

/** Kayıtlıysa kayıttan çıkarır, değilse kaydeder. */
export function toggleSaved(article: SavableArticle): Promise<SaveResult> {
  if (isSaved(article.url)) return choose(article.url, null);
  return choose(article.url, {
    article_id: article.id,
    url: article.url,
    title: article.title,
    source_name: article.source_name,
    image_url: article.image_url,
    // Sunucudaki zaman yenilemede gelir
    saved_at: new Date().toISOString(),
  });
}
