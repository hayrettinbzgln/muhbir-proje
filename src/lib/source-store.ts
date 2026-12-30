import { AppState } from 'react-native';

import { isNetworkError } from '@/lib/error-utils';
import type { CatalogSource } from '@/lib/catalog-rules';
import { bumpFollowVersion, bumpSourceVersion, syncFollowStoreUser } from '@/lib/follow-store';
import {
  addSourceHttpFailure,
  findAddedSource,
  firstFetchMessage,
  followSourceFailure,
  isFetchSourceResponse,
  sourceAddedMessage,
  sourceAddFailedMessage,
  sourceErrorMessage,
  validateSourceUrl,
  type AddSourceFailure,
  type FetchSourceResponse,
  type FirstFetchOutcome,
} from '@/lib/source-rules';
import { supabase } from '@/lib/supabase';

/**
 * Site deposu: kullanıcının takip ettiği siteler, ekleme/silme/bildirim işlemleri ve site kataloğu.
 * Siteler ekranı ve "Site ekle" sayfası aynı listeyi buradan görür (useSources hook'u okur).
 * keyword-store.ts ile aynı düzendedir. Farkları:
 * - Ekleme 20 saniye sürebilir ve sayfa kapansa da sürer; sonucu her zaman notice'a yazılır.
 * - Yanıt alınamazsa (ağ hatası, zaman aşımı) liste yenilenir; site eklendiyse başarı sayılır.
 * - Yeni takip edilen sitenin haberleri fetch-source ile hemen istenir (startFirstFetch); ekleme bunu beklemez.
 * - Aynı satırın bildirim istekleri sırayla gider.
 */

/** Kullanıcının takip ettiği bir site. */
export type SourceItem = {
  source_id: string;
  name: string;
  site_url: string;
  is_featured: boolean;
  notify: boolean;
  followed_at: string;
  /** "Bu siteden şu an haber alınamıyor" (Y18; sunucu hesaplar) */
  has_problem: boolean;
};

export type AddSourceResult =
  /** noticeId: aynı sonuç Siteler ekranı için depoya da yazıldı; kendisi gösteren sayfa bunu clearNotice ile kaldırır */
  | { status: 'added'; message: string; noticeId: number }
  /** Hata değil: site zaten takipte */
  | { status: 'already_following'; message: string; noticeId: number }
  | { status: 'error'; message: string; noticeId: number }
  /** İstemcide yakalandı; sunucuya gidilmedi */
  | { status: 'invalid'; message: string }
  /** Önceki ekleme sürüyor */
  | { status: 'busy' }
  /** Bu arada kullanıcı değişti; sonuç yok sayıldı */
  | { status: 'ignored' };

export type FollowCatalogResult =
  | { status: 'followed' }
  | { status: 'error'; message: string }
  | { status: 'busy' }
  | { status: 'ignored' };

export type RemoveSourceResult =
  | { status: 'removed' }
  | { status: 'error'; message: string }
  | { status: 'busy' }
  | { status: 'ignored' };

export type SetSourceNotifyResult =
  | { status: 'saved' }
  | { status: 'error'; message: string }
  /** Kullanıcı değişti ya da aynı satıra daha yeni bir dokunuş var; sonuç yok sayıldı */
  | { status: 'ignored' };

/** Ekleme sonucu bilgisi. id her seferinde yenidir. Ne kadar görüneceğine ekran karar verir. */
export type SourceNotice = {
  id: number;
  /** info: site eklendi ama şu an haber vermiyor */
  kind: 'success' | 'info' | 'error';
  message: string;
  /** Yeni eklenen siteninse kimliği */
  sourceId?: string;
  /** true: ilk tarama sürüyor, yerine sonucu gelecek; süreyle kalkmaz */
  pending?: boolean;
};

/** Yeni takip edilen sitenin ilk taraması: sürüyor (en çok 10 saniye böyle görünür) ya da siteden haber alınamadı. */
export type FirstFetchState = 'running' | 'blocked';

export type SourcesState = {
  /** Bu durumun ait olduğu kullanıcı. Oturumdaki kullanıcıdan farklıysa durum geçersiz (boş) sayılır. */
  ownerId: string | null;
  items: SourceItem[];
  initialLoading: boolean;
  refreshing: boolean;
  /** Liste alınamadı */
  loadError: boolean;
  /** Ekleme isteği (ya da belirsiz sonucun kontrolü) sürüyor */
  adding: boolean;
  /** Bu kullanıcı için liste en az bir kez başarıyla alındı */
  loaded: boolean;
  notice: SourceNotice | null;
  /** İlk taraması süren ya da haber alınamayan siteler (kaynak kimliğine göre) */
  firstFetch: Readonly<Record<string, FirstFetchState>>;
  /** Hazır siteler: büyük kanallar + listelenen katalog siteleri */
  catalog: {
    items: CatalogSource[];
    loading: boolean;
    error: boolean;
  };
};

/** Site eklemede uygulamanın bekleme sınırı (sunucunun bütçesi 20 sn + veritabanı). */
const ADD_TIMEOUT_MS = 30_000;
/** Liste isteğinin sınırı: belirsiz sonucun kontrolü sonsuza kadar beklemesin. */
const LIST_TIMEOUT_MS = 15_000;
/** Belirsiz ekleme bu süreden sonraki ilk başarılı listede de yoksa artık beklenmez (sunucu çoktan bitirmiştir). */
const PENDING_ADD_EXPIRES_MS = 60_000;

/** İlk taramada bekleme sınırı (sunucu siteye en çok 8 sn ayırır). */
const FIRST_FETCH_TIMEOUT_MS = 15_000;
/** Bu süreden sonra yükleme taslağı yerine boş ekran görünür; tarama arkada sürer. */
const FIRST_FETCH_VISIBLE_MS = 10_000;
/** Siteyi o an başka tur tarıyorsa bu kadar sonra bir kez daha sorulur. */
const FIRST_FETCH_RETRY_MS = 3_000;

const REMOVE_ERROR = 'Site çıkarılamadı. Tekrar dene.';
const NOTIFY_ERROR = 'Bildirim ayarı kaydedilemedi. Tekrar dene.';

// Boş değerler her seferinde yeniden üretilmesin (gereksiz yeniden çizim olmasın)
const NO_ITEMS: SourceItem[] = [];
const NO_FIRST_FETCH: SourcesState['firstFetch'] = {};
const NO_CATALOG: SourcesState['catalog'] = { items: [], loading: false, error: false };

export function emptySourcesState(ownerId: string | null): SourcesState {
  return {
    ownerId,
    items: NO_ITEMS,
    initialLoading: !!ownerId,
    refreshing: false,
    loadError: false,
    adding: false,
    loaded: false,
    notice: null,
    firstFetch: NO_FIRST_FETCH,
    catalog: NO_CATALOG,
  };
}

// ---- Depo durumu ----
// Her değişiklikte YENİ nesne üretilir; değişiklik yoksa aynı nesne kalır (useSyncExternalStore bunu ister)
let state: SourcesState = emptySourcesState(null);
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function setState(update: (s: SourcesState) => SourcesState) {
  const next = update(state);
  if (next === state) return;
  state = next;
  emit();
}

/** Durumu yalnızca hâlâ bu kullanıcınınsa değiştirir. */
function patchFor(userId: string, update: (s: SourcesState) => Partial<SourcesState>) {
  setState((s) => (s.ownerId === userId ? { ...s, ...update(s) } : s));
}

function patchCatalog(userId: string, patch: Partial<SourcesState['catalog']>) {
  patchFor(userId, (s) => ({ catalog: { ...s.catalog, ...patch } }));
}

/** Depo değişince çağrılacak fonksiyonu kaydeder; kaydı silen fonksiyonu döndürür. */
export function subscribeSources(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSourcesSnapshot(): SourcesState {
  return state;
}

// ---- Modül düzeyindeki numaralar ve bayraklar ----
/** Deponun bağlı olduğu kullanıcı (henüz bağlanmadıysa undefined). */
let currentUserId: string | null | undefined;
// Her liste isteği ve kullanıcı değişimi bu numarayı artırır; dönen isteğin numarası eskiyse sonucu yok sayılır.
let generation = 0;
// Yalnızca kullanıcı değişince artar. Ekleme/silme/bildirim istekleri buna bakar.
let userGeneration = 0;
// Listeyi değiştiren her başarılı işlemde artar. Liste isteği sürerken artarsa gelen liste eski olabilir; yeniden istenir.
let mutationSeq = 0;
let addingFlag = false;
let removingIds = new Set<string>();
// Katalogdan takip isteği süren siteler
let followingIds = new Set<string>();
// Bildirim ayarı: her dokunuşa numara verilir; yalnızca satırın en son dokunuşunun sonucu ekrana işlenir
let notifySeq = 0;
let pendingNotify = new Map<string, { seq: number; value: boolean }>();
// Aynı satırın kayıt istekleri sırayla gider: iki istek sunucuya ters sırada varıp eski seçimi bırakmasın
let notifyQueue = new Map<string, Promise<void>>();
// Sunucuda olduğu bilinen son bildirim değeri (hata olursa buna dönülür)
let confirmedNotify = new Map<string, boolean>();
/** Yolda olan liste isteği (yoksa null). */
let currentLoad: Promise<void> | null = null;
let noticeSeq = 0;
// Süren ilk taramalar: kaynak → numarası. Site bırakılınca silinir; numarası tutmayan sonuç yok sayılır
let firstFetchSeq = 0;
let firstFetches = new Map<string, number>();
/**
 * Süren ya da sonucu belirsiz kalan ekleme. knownIds: ekleme başlarken listede olan (ve bu arada
 * katalogdan eklenen) siteler; belirsiz sonuçta bunların dışında bir site çıkarsa eklenen odur.
 */
let pendingAdd: { url: string; knownIds: Set<string>; startedAt: number } | null = null;

/** Görünen liste: yalnızca bu kullanıcının ise. */
function itemsFor(userId: string): SourceItem[] {
  return state.ownerId === userId ? state.items : NO_ITEMS;
}

/**
 * Depoyu bu kullanıcıya bağlar. Farklı kullanıcıysa (giriş/çıkış/başka hesap) her şey sıfırlanır,
 * numaralar artar (eski kullanıcının yoldaki istekleri yok sayılır). Liste burada istenmez (ensureSourcesLoaded).
 */
export function syncSourceStoreUser(userId: string | null): void {
  syncFollowStoreUser(userId);
  if (currentUserId === userId) return;
  currentUserId = userId;
  generation += 1;
  userGeneration += 1;
  addingFlag = false;
  removingIds = new Set();
  followingIds = new Set();
  firstFetches = new Map();
  pendingNotify = new Map();
  notifyQueue = new Map();
  confirmedNotify = new Map();
  currentLoad = null;
  pendingAdd = null;
  state = emptySourcesState(userId);
  emit();
}

// Oturum değişince (ekran açık olmasa da) depo yeni kullanıcıya bağlanır; çıkışta eski liste bellekten silinir.
// Uygulama boyunca bir kez abone olunur. Bu fonksiyonun içinde Supabase'e istek atılmaz.
supabase.auth.onAuthStateChange((event, session) => {
  // Açılıştaki "oturum yok" internetsizken de gelir; kullanıcıyı ekran bildirir
  if (event === 'INITIAL_SESSION' && !session) return;
  syncSourceStoreUser(session?.user.id ?? null);
});

// Uygulama öne gelince sonucu belirsiz kalmış bir ekleme varsa liste sessizce yenilenir (settlePendingAdd bakar).
// Ekleme hâlâ sürüyorsa gerek yok: kendi akışı kontrol eder.
AppState.addEventListener('change', (next) => {
  if (next === 'active' && currentUserId && pendingAdd && !addingFlag) beginLoad(currentUserId, 'silent');
});

function setNotice(
  userId: string,
  kind: SourceNotice['kind'],
  message: string,
  extra: Pick<SourceNotice, 'sourceId' | 'pending'> = {},
): number {
  const id = ++noticeSeq;
  patchFor(userId, () => ({ notice: { id, kind, message, ...extra } }));
  return id;
}

/** Süre dolunca isteği iptal eder. Döndürülen clear, istek bitince mutlaka çağrılır. */
function startTimeout(ms: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

// ---- Liste ----

type LoadOutcome = { ok: true; items: SourceItem[] } | { ok: false };

/** Kullanıcının siteleri, en yeni takip üstte (sıra sunucudan gelir). */
async function fetchSources(): Promise<LoadOutcome> {
  const timeout = startTimeout(LIST_TIMEOUT_MS);
  try {
    const { data, error } = await supabase.rpc('get_my_sources').abortSignal(timeout.signal);
    if (error) throw error;
    return { ok: true, items: data ?? [] };
  } catch (err) {
    console.warn('Siteler alınamadı:', err);
    return { ok: false };
  } finally {
    timeout.clear();
  }
}

function replaceNotify(items: SourceItem[], sourceId: string, notify: boolean): SourceItem[] {
  return items.map((item) => (item.source_id === sourceId && item.notify !== notify ? { ...item, notify } : item));
}

/** Listeyi alır; durumu yalnızca istek döndükten sonra yazar. */
async function runLoad(userId: string, gen: number): Promise<void> {
  let mutationAtStart: number;
  let outcome: LoadOutcome;
  do {
    mutationAtStart = mutationSeq;
    outcome = await fetchSources();
    if (gen !== generation) return;
  } while (mutationSeq !== mutationAtStart);
  currentLoad = null;

  if (!outcome.ok) {
    // Yenileme başarısızsa eldeki liste korunur
    patchFor(userId, () => ({ initialLoading: false, refreshing: false, loadError: true }));
    return;
  }

  // Kaydı süren bildirim dokunuşları ekranda kalır (sunucudan gelen eski değer üstüne yazmaz)
  const items = outcome.items.map((item) => {
    confirmedNotify.set(item.source_id, item.notify);
    const pending = pendingNotify.get(item.source_id);
    return pending && pending.value !== item.notify ? { ...item, notify: pending.value } : item;
  });
  patchFor(userId, () => ({
    items: items.length === 0 ? NO_ITEMS : items,
    initialLoading: false,
    refreshing: false,
    loadError: false,
    loaded: true,
  }));
  settlePendingAdd(userId);
}

/**
 * Listeyi yeniden ister. 'initial' / 'refresh' yükleniyor bayraklarını hemen açar (kullanıcı eylemi);
 * 'silent' hiçbir bayrak açmaz. Hata olursa üçünde de loadError açılır.
 */
function beginLoad(userId: string, mode: 'initial' | 'refresh' | 'silent'): void {
  if (userId !== currentUserId) return;
  const gen = ++generation;
  if (mode !== 'silent') {
    patchFor(userId, () => ({
      initialLoading: mode === 'initial',
      refreshing: mode === 'refresh',
      loadError: false,
    }));
  }
  currentLoad = runLoad(userId, gen);
}

/** Yoldaki liste isteği bitene kadar bekler; araya yenisi girerse onu da bekler. */
async function waitForLoad(): Promise<void> {
  while (currentLoad) await currentLoad;
}

/**
 * Ekran açılınca çağrılır: liste daha önce alındıysa arkada sessizce yenilenir, alınmadıysa ilk yükleme yapılır.
 * Zaten bir liste isteği yoldaysa yenisi atılmaz.
 * refreshIfLoaded = false: liste daha önce alındıysa hiçbir istek atılmaz ("Site ekle" sayfası için).
 */
export function ensureSourcesLoaded(userId: string | null, options: { refreshIfLoaded?: boolean } = {}): void {
  const { refreshIfLoaded = true } = options;
  syncSourceStoreUser(userId);
  if (!userId || currentLoad) return;
  if (state.loaded && !refreshIfLoaded) return;
  beginLoad(userId, state.loaded ? 'silent' : 'initial');
}

/** Aşağı çekip yenileme. */
export function refreshSources(userId: string | null): void {
  if (userId) beginLoad(userId, 'refresh');
}

/** "Tekrar dene": liste boşsa ilk yükleme, doluysa yenileme. */
export function retrySources(userId: string | null): void {
  if (userId) beginLoad(userId, itemsFor(userId).length === 0 ? 'initial' : 'refresh');
}

/** Bilgiyi kaldırır (yalnızca aynı bilgi hâlâ duruyorsa; daha yenisi silinmez). */
export function clearSourceNotice(id: number): void {
  setState((s) => (s.notice?.id === id ? { ...s, notice: null } : s));
}

// ---- Yeni sitenin ilk taraması ----

function setFirstFetch(userId: string, sourceId: string, value: FirstFetchState | null): void {
  patchFor(userId, (s) => {
    const next = { ...s.firstFetch };
    if (value) next[sourceId] = value;
    else delete next[sourceId];
    return { firstFetch: next };
  });
}

/** fetch-source'u çağırır. Yanıt gelmezse, hata dönerse ya da yanıt tanınmazsa null. */
async function callFetchSource(sourceId: string): Promise<FetchSourceResponse | null> {
  const timeout = startTimeout(FIRST_FETCH_TIMEOUT_MS);
  try {
    const { data, error } = await supabase.functions.invoke<unknown>('fetch-source', {
      body: { source_id: sourceId },
      signal: timeout.signal,
    });
    if (error) throw error;
    return isFetchSourceResponse(data) ? data : null;
  } catch (err) {
    console.warn('Yeni sitenin haberleri istenemedi:', err);
    return null;
  } finally {
    timeout.clear();
  }
}

/**
 * Yeni takip edilen siteyi arkada taratır ve bilgisini yazar; çağıran beklemez. Bitince Takip, açık site sayfası ve
 * site listesi yenilenir. Bilgi yalnızca bu sitenin "getiriliyor" yazısı hâlâ duruyorsa değişir: arada başka site
 * eklendiyse onunki kalır. Öne çıkan kanallar için çağrılmaz (zaten sürekli taranır).
 */
function startFirstFetch(userId: string, sourceId: string, name: string): { message: string; noticeId: number } {
  const seq = ++firstFetchSeq;
  firstFetches.set(sourceId, seq);
  setFirstFetch(userId, sourceId, 'running');
  const message = firstFetchMessage(name, { state: 'running' });
  const noticeId = setNotice(userId, 'success', message, { sourceId, pending: true });
  void runFirstFetch(userId, sourceId, name, seq, noticeId);
  return { message, noticeId };
}

async function runFirstFetch(userId: string, sourceId: string, name: string, seq: number, noticeId: number) {
  // Kullanıcı değişince ve site bırakılınca kayıt silinir
  const isCurrent = () => currentUserId === userId && firstFetches.get(sourceId) === seq;
  const visibleTimer = setTimeout(() => {
    if (isCurrent()) setFirstFetch(userId, sourceId, null);
  }, FIRST_FETCH_VISIBLE_MS);
  // Uyarı işareti (has_problem) sunucudan gelir
  const reload = async () => {
    beginLoad(userId, 'silent');
    await waitForLoad();
    return itemsFor(userId).find((i) => i.source_id === sourceId)?.has_problem === true;
  };

  let response = await callFetchSource(sourceId);
  let hasProblem = false;
  let retried = false;
  if (isCurrent() && response) {
    hasProblem = await reload();
    if (isCurrent() && response.result === 'recent' && response.count === 0 && !hasProblem) {
      // Siteyi tam şu an başka tur tarıyor olabilir: birazdan bir kez daha sorulur
      await new Promise((resolve) => setTimeout(resolve, FIRST_FETCH_RETRY_MS));
      if (isCurrent()) {
        retried = true;
        response = await callFetchSource(sourceId);
        if (isCurrent() && response) hasProblem = await reload();
      }
    }
  }
  clearTimeout(visibleTimer);
  if (!isCurrent()) return;
  firstFetches.delete(sourceId);

  const outcome: FirstFetchOutcome = !response
    ? { state: 'failed' }
    : response.result === 'blocked' || (response.count === 0 && hasProblem)
      ? { state: 'blocked' }
      : { state: 'done', count: response.count };
  if (response && response.count > 0) {
    bumpSourceVersion(userId, sourceId);
    // Daha önce taranmış sitenin haberleri Takip'e eklenirken zaten geldi
    if (response.result === 'ok' || retried) bumpFollowVersion(userId);
  }
  setFirstFetch(userId, sourceId, outcome.state === 'blocked' ? 'blocked' : null);
  if (state.ownerId === userId && state.notice?.id === noticeId) {
    setNotice(userId, outcome.state === 'blocked' ? 'info' : 'success', firstFetchMessage(name, outcome), { sourceId });
  }
}

// ---- Ekleme ----

/** Yeni takip edilen siteyi listenin başına koyar (varsa yerine geçer). Yoldaki liste isteği yeniden istenir. */
function insertItem(userId: string, item: SourceItem): void {
  mutationSeq += 1;
  confirmedNotify.set(item.source_id, item.notify);
  patchFor(userId, (s) => ({ items: [item, ...s.items.filter((i) => i.source_id !== item.source_id)] }));
}

/** Takip başladı: öne çıkan kanalın haberleri hazırdır, öbürlerinin ilk taraması başlatılır. Ekranda gösterilecek bilgiyi döner. */
function announceAdded(
  userId: string,
  source: Pick<SourceItem, 'source_id' | 'name' | 'is_featured'>,
): { message: string; noticeId: number } {
  if (!source.is_featured) return startFirstFetch(userId, source.source_id, source.name);
  const message = sourceAddedMessage(source.name, { alreadyFollowing: false, created: false });
  return { message, noticeId: setNotice(userId, 'success', message) };
}

/** Sonucu belirsiz kalan ekleme listede çıktıysa: başarı bilgisi yazılır, Takip sekmesi yenilenir. */
function finishUncertainAdd(userId: string, item: SourceItem): { message: string; noticeId: number } {
  pendingAdd = null;
  bumpFollowVersion(userId);
  return announceAdded(userId, item);
}

/** Her başarılı listeden sonra: hata gösterilmiş ama sunucuda tamamlanmış bir ekleme var mı? */
function settlePendingAdd(userId: string): void {
  // Ekleme sürüyorsa kendi akışı bakar (aynı ekleme iki kez bildirilmesin)
  if (!pendingAdd || addingFlag) return;
  const item = findAddedSource(itemsFor(userId), pendingAdd.knownIds, pendingAdd.url);
  if (item) finishUncertainAdd(userId, item);
  else if (Date.now() - pendingAdd.startedAt > PENDING_ADD_EXPIRES_MS) pendingAdd = null;
}

type AddResponse = {
  source: { id: string; name: string; site_url: string; is_featured: boolean };
  already_following: boolean;
  created: boolean;
};

function isAddResponse(data: unknown): data is AddResponse {
  if (typeof data !== 'object' || data === null) return false;
  const { source, already_following } = data as Partial<AddResponse>;
  return typeof source?.id === 'string' && typeof source.name === 'string' && typeof already_following === 'boolean';
}

type AddCallOutcome = { ok: true; data: AddResponse } | ({ ok: false } & AddSourceFailure);

/** add-source Edge Function'ını çağırır; hatayı koda çevirir. Hata fırlatmaz. */
async function callAddSource(url: string, notify: boolean): Promise<AddCallOutcome> {
  const timeout = startTimeout(ADD_TIMEOUT_MS);
  try {
    const { data, error, response } = await supabase.functions.invoke<unknown>('add-source', {
      body: { url, notify },
      signal: timeout.signal,
    });
    if (!error) {
      // 200 geldi ama gövde beklenen biçimde değil: site eklenmiş olabilir, listeye bakılır
      return isAddResponse(data) ? { ok: true, data } : { ok: false, code: 'server_error', uncertain: true };
    }
    // Yanıt varsa (HTTP hatası) durum kodu ve gövdedeki kod; 401 yalnızca durum koduyla tanınır
    if (response) {
      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        // Gövde JSON değil: kod yalnızca durum kodundan çıkarılır
      }
      return { ok: false, ...addSourceHttpFailure(response.status, body) };
    }
    if (timeout.signal.aborted) return { ok: false, code: 'client_timeout', uncertain: true };
    if (!isNetworkError(error)) console.warn('Site eklenemedi:', error);
    return { ok: false, code: isNetworkError(error) ? 'network' : 'server_error', uncertain: true };
  } catch (err) {
    console.warn('Site eklenemedi:', err);
    return { ok: false, code: 'server_error', uncertain: true };
  } finally {
    timeout.clear();
  }
}

/**
 * Yazılan siteyi ekler (sunucu doğrular, beslemesini bulur, takip ettirir). Aynı anda tek ekleme.
 * İstek bu depoda sürer: sayfa kapansa da sonuç notice olarak kalır.
 */
export async function addSource(userId: string | null, text: string, notify: boolean): Promise<AddSourceResult> {
  if (!userId || userId !== currentUserId) return { status: 'ignored' };
  if (addingFlag) return { status: 'busy' };
  const invalid = validateSourceUrl(text);
  if (invalid) return { status: 'invalid', message: sourceErrorMessage(invalid) };

  const url = text.trim();
  const myUserGeneration = userGeneration;
  const pending = { url, knownIds: new Set(itemsFor(userId).map((i) => i.source_id)), startedAt: Date.now() };
  addingFlag = true;
  pendingAdd = pending;
  patchFor(userId, () => ({ adding: true, notice: null }));

  try {
    const outcome = await callAddSource(url, notify);
    if (myUserGeneration !== userGeneration) return { status: 'ignored' };

    if (outcome.ok) {
      pendingAdd = null;
      const { source, already_following: alreadyFollowing, created } = outcome.data;
      if (alreadyFollowing) {
        const message = sourceAddedMessage(source.name, { alreadyFollowing, created });
        // Başka cihazdan eklenmiş olabilir: listede yoksa liste yenilenir
        if (!itemsFor(userId).some((i) => i.source_id === source.id)) beginLoad(userId, 'silent');
        return { status: 'already_following', message, noticeId: setNotice(userId, 'success', message) };
      }
      const item: SourceItem = {
        source_id: source.id,
        name: source.name,
        site_url: source.site_url,
        is_featured: source.is_featured,
        notify,
        // Sunucu takip zamanını döndürmüyor; yaklaşık değer (sonraki yenilemede gerçeği gelir)
        followed_at: new Date().toISOString(),
        has_problem: false,
      };
      insertItem(userId, item);
      bumpFollowVersion(userId);
      return { status: 'added', ...announceAdded(userId, item) };
    }

    if (outcome.uncertain) {
      // Yanıt gelmedi ama sunucu siteyi eklemiş olabilir: listeye bakılır
      beginLoad(userId, 'silent');
      await waitForLoad();
      if (myUserGeneration !== userGeneration) return { status: 'ignored' };
      const item = findAddedSource(itemsFor(userId), pending.knownIds, url);
      if (item) return { status: 'added', ...finishUncertainAdd(userId, item) };
      // Bulunamadı: pendingAdd kalır; sonraki başarılı listede ya da uygulama öne gelince yeniden bakılır
    } else {
      pendingAdd = null;
    }

    const message = sourceErrorMessage(outcome.code);
    return { status: 'error', message, noticeId: setNotice(userId, 'error', sourceAddFailedMessage(url, message)) };
  } finally {
    // Kullanıcı değiştiyse bayrak zaten sıfırlandı; yeni kullanıcının durumuna dokunulmaz
    if (myUserGeneration === userGeneration) {
      addingFlag = false;
      patchFor(userId, () => ({ adding: false }));
    }
  }
}

// ---- Katalog ----

/**
 * Hazır siteler: önce büyük kanallar (kendi sırasıyla), sonra katalog (ada göre).
 * Yalnızca uygulamaya açık sütunlar istenir (Y23). Alındıysa yeniden istenmez.
 */
export async function ensureCatalogLoaded(userId: string | null): Promise<void> {
  syncSourceStoreUser(userId);
  if (!userId || state.catalog.loading || state.catalog.items.length > 0) return;
  const myUserGeneration = userGeneration;
  patchCatalog(userId, { loading: true, error: false });
  let items: CatalogSource[] | null = null;
  try {
    // Süzgeç şart: politika, kullanıcının takip ettiği ama katalogda olmayan siteleri de gösterir
    const { data, error } = await supabase
      .from('sources')
      .select('id, name, site_url, is_featured, category, icon_url')
      .or('is_featured.eq.true,is_listed.eq.true')
      .order('display_order', { nullsFirst: false })
      .order('name');
    if (error) throw error;
    items = data;
  } catch (err) {
    console.warn('Site listesi alınamadı:', err);
  }
  if (myUserGeneration !== userGeneration) return;
  patchCatalog(userId, items ? { items, loading: false } : { loading: false, error: true });
}

/** Hazır siteyi doğrudan takip eder: keşif yok, bildirim kapalı (Y53). Site eklemeyle aynı anda çalışabilir. */
export async function followCatalogSource(userId: string | null, sourceId: string): Promise<FollowCatalogResult> {
  if (!userId || userId !== currentUserId) return { status: 'ignored' };
  const source = state.catalog.items.find((c) => c.id === sourceId);
  if (!source) return { status: 'ignored' };
  if (followingIds.has(sourceId)) return { status: 'busy' };

  const myUserGeneration = userGeneration;
  const following = followingIds;
  following.add(sourceId);
  // Süren site eklemesinin belirsiz sonucu bu siteyle karıştırılmasın
  pendingAdd?.knownIds.add(sourceId);
  try {
    const { data, error, status } = await supabase.rpc('follow_source', { p_source_id: sourceId, p_notify: false });
    if (myUserGeneration !== userGeneration) return { status: 'ignored' };
    if (error) return { status: 'error', message: sourceErrorMessage(followSourceFailure(error, status)) };
    const row = data[0];
    if (!row) return { status: 'error', message: sourceErrorMessage('server_error') };
    if (!itemsFor(userId).some((i) => i.source_id === sourceId)) {
      insertItem(userId, {
        source_id: source.id,
        name: source.name,
        site_url: source.site_url,
        is_featured: source.is_featured,
        notify: row.notify,
        followed_at: new Date().toISOString(),
        has_problem: false,
      });
    }
    if (!row.already_following) {
      bumpFollowVersion(userId);
      if (!source.is_featured) startFirstFetch(userId, source.id, source.name);
    }
    return { status: 'followed' };
  } catch (err) {
    if (myUserGeneration !== userGeneration) return { status: 'ignored' };
    return { status: 'error', message: sourceErrorMessage(followSourceFailure(err)) };
  } finally {
    // Kullanıcı değiştiyse "following" eski kümedir; yeni kullanıcınınkine dokunulmaz
    following.delete(sourceId);
  }
}

// ---- Silme ve bildirim ----

/** Site takibini bırakır. Başarıda satır listeden çıkar; hatada yerinde kalır. */
export async function removeSource(userId: string | null, sourceId: string): Promise<RemoveSourceResult> {
  if (!userId || userId !== currentUserId) return { status: 'ignored' };
  if (removingIds.has(sourceId)) return { status: 'busy' };

  const myUserGeneration = userGeneration;
  const removing = removingIds;
  removing.add(sourceId);
  try {
    const { error } = await supabase.from('user_sources').delete().eq('user_id', userId).eq('source_id', sourceId);
    if (myUserGeneration !== userGeneration) return { status: 'ignored' };
    if (error) throw error;
    mutationSeq += 1;
    pendingNotify.delete(sourceId);
    confirmedNotify.delete(sourceId);
    firstFetches.delete(sourceId);
    setFirstFetch(userId, sourceId, null);
    patchFor(userId, (s) => ({
      items: s.items.filter((i) => i.source_id !== sourceId),
      // Bırakılan site için "eklendi" yazısı kalmasın
      notice: s.notice?.sourceId === sourceId ? null : s.notice,
    }));
    bumpFollowVersion(userId);
    return { status: 'removed' };
  } catch (err) {
    if (myUserGeneration !== userGeneration) return { status: 'ignored' };
    console.warn('Site çıkarılamadı:', err);
    return { status: 'error', message: REMOVE_ERROR };
  } finally {
    // Kullanıcı değiştiyse "removing" eski kümedir; yeni kullanıcınınkine dokunulmaz
    removing.delete(sourceId);
  }
}

/** Bildirim değerini sunucuya yazar (yalnızca notify sütunu, Y9). Hata fırlatmaz. */
async function saveNotify(userId: string, sourceId: string, value: boolean): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('user_sources')
      .update({ notify: value })
      .eq('user_id', userId)
      .eq('source_id', sourceId);
    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('Bildirim ayarı kaydedilemedi:', err);
    return false;
  }
}

/**
 * Bildirim aç/kapa: ekranda hemen değişir, sonra kaydedilir. Hatada sunucudaki son bilinen değere döner.
 * Aynı satıra art arda dokunulursa istekler sırayla gider ve aradaki dokunuşlar hiç gönderilmez;
 * böylece hem ekranda hem sunucuda son seçim kalır. Takip sürümü artmaz.
 */
export async function setSourceNotify(
  userId: string | null,
  sourceId: string,
  value: boolean,
): Promise<SetSourceNotifyResult> {
  if (!userId || userId !== currentUserId) return { status: 'ignored' };
  const current = itemsFor(userId).find((i) => i.source_id === sourceId);
  if (!current) return { status: 'ignored' };

  const myUserGeneration = userGeneration;
  const seq = ++notifySeq;
  if (!confirmedNotify.has(sourceId)) confirmedNotify.set(sourceId, current.notify);
  pendingNotify.set(sourceId, { seq, value });
  patchFor(userId, (s) => ({ items: replaceNotify(s.items, sourceId, value) }));

  // Kullanıcı değişmediyse ve satırın son dokunuşu hâlâ buysa
  const isLatest = () => myUserGeneration === userGeneration && pendingNotify.get(sourceId)?.seq === seq;

  let saved = false;
  const queue = notifyQueue;
  const previous = queue.get(sourceId) ?? Promise.resolve();
  const run = previous.then(async () => {
    if (!isLatest()) return; // sırada beklerken yeni dokunuş geldi
    saved = await saveNotify(userId, sourceId, value);
    if (!saved || myUserGeneration !== userGeneration) return;
    confirmedNotify.set(sourceId, value);
    mutationSeq += 1; // yoldaki liste eski değeri getirmiş olabilir
  });
  queue.set(sourceId, run);
  await run;
  if (queue.get(sourceId) === run) queue.delete(sourceId);

  if (!isLatest()) return { status: 'ignored' };
  pendingNotify.delete(sourceId);
  if (saved) return { status: 'saved' };
  const confirmed = confirmedNotify.get(sourceId) ?? !value;
  patchFor(userId, (s) => ({ items: replaceNotify(s.items, sourceId, confirmed) }));
  return { status: 'error', message: NOTIFY_ERROR };
}
