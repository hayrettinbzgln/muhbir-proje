import { bumpFollowVersion, syncFollowStoreUser } from '@/lib/follow-store';
import { keywordAddedMessage, keywordErrorMessage, validateKeyword } from '@/lib/keyword-rules';
import { supabase } from '@/lib/supabase';

/**
 * Kelime deposu: kullanıcının kelime listesi ve ekleme/silme/bildirim işlemleri.
 * Kelimeler ekranı ve "Kelime ekle" sayfası aynı listeyi buradan görür (useKeywords hook'u okur).
 * Yalnızca bellekte durur; kullanıcıya bağlıdır, kullanıcı değişince (çıkış dahil) sıfırlanır.
 * Mantık eskiden use-keywords.ts'in içindeydi; aynen buraya taşındı.
 */

/** Kullanıcının takip ettiği bir kelime. */
export type KeywordItem = {
  keyword_id: string;
  display_term: string;
  /** Normalleştirilmiş hâl (karşılaştırma için) */
  term: string;
  notify: boolean;
  created_at: string;
};

export type AddKeywordResult =
  | { status: 'added'; item: KeywordItem; matchedCount: number; message: string }
  /** Hata değil: kelime zaten listede. Liste ve takip sürümü değişmez. */
  | { status: 'already_following'; message: string }
  /** İstemcide yakalandı; sunucuya gidilmedi */
  | { status: 'invalid'; message: string }
  | { status: 'error'; message: string }
  /** Önceki ekleme sürüyor */
  | { status: 'busy' }
  /** Bu arada kullanıcı değişti; sonuç yok sayıldı */
  | { status: 'ignored' };

export type RemoveKeywordResult =
  | { status: 'removed' }
  | { status: 'error'; message: string }
  | { status: 'busy' }
  | { status: 'ignored' };

export type SetNotifyResult =
  | { status: 'saved' }
  | { status: 'error'; message: string }
  /** Kullanıcı değişti ya da aynı satıra daha yeni bir dokunuş var; sonuç yok sayıldı */
  | { status: 'ignored' };

/**
 * Başarılı eklemeden sonra Kelimeler ekranında gösterilecek bilgi. id her eklemede yenidir.
 * createdAt: eklenme anı (ms); ekran bilgiyi eklemeden itibaren 5 saniye gösterir.
 */
export type KeywordNotice = { id: number; message: string; createdAt: number };

export type KeywordsState = {
  /** Bu durumun ait olduğu kullanıcı. Oturumdaki kullanıcıdan farklıysa durum geçersiz (boş) sayılır. */
  ownerId: string | null;
  items: KeywordItem[];
  initialLoading: boolean;
  refreshing: boolean;
  /** Liste alınamadı */
  loadError: boolean;
  /** Ekleme isteği sürüyor */
  adding: boolean;
  /** Bu kullanıcı için liste en az bir kez başarıyla alındı (K12: alındıysa ekran açılınca sessiz yenilenir) */
  loaded: boolean;
  notice: KeywordNotice | null;
};

const REMOVE_ERROR = 'Kelime silinemedi. Tekrar dene.';
const NOTIFY_ERROR = 'Bildirim ayarı kaydedilemedi. Tekrar dene.';

// Boş liste her seferinde yeniden üretilmesin (gereksiz yeniden çizim olmasın)
const NO_ITEMS: KeywordItem[] = [];

export function emptyKeywordsState(ownerId: string | null): KeywordsState {
  return {
    ownerId,
    items: NO_ITEMS,
    initialLoading: !!ownerId,
    refreshing: false,
    loadError: false,
    adding: false,
    loaded: false,
    notice: null,
  };
}

// ---- Depo durumu ----
// Her değişiklikte YENİ nesne üretilir; değişiklik yoksa aynı nesne kalır (useSyncExternalStore bunu ister)
let state: KeywordsState = emptyKeywordsState(null);
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function setState(update: (s: KeywordsState) => KeywordsState) {
  const next = update(state);
  if (next === state) return;
  state = next;
  emit();
}

/** Depo değişince çağrılacak fonksiyonu kaydeder; kaydı silen fonksiyonu döndürür. */
export function subscribeKeywords(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getKeywordsSnapshot(): KeywordsState {
  return state;
}

// ---- Eskiden hook'taki ref'ler; artık modül düzeyinde ----
/** Deponun bağlı olduğu kullanıcı (henüz bağlanmadıysa undefined). */
let currentUserId: string | null | undefined;
// Her liste isteği (ilk yükleme/yenileme) ve kullanıcı değişimi bu numarayı artırır.
// Bir liste isteği döndüğünde numara değişmişse sonucu yok sayılır.
let generation = 0;
// Yalnızca kullanıcı değişince artar. Ekleme/silme/bildirim istekleri buna bakar
// (yenileme bu istekleri iptal etmez; kullanıcı değişimi eder).
let userGeneration = 0;
// Başarılı her ekleme/silmede artar. Liste isteği sürerken artarsa gelen liste eski olabilir; yeniden istenir.
let mutationSeq = 0;
let addingFlag = false;
let removingIds = new Set<string>();
// Bildirim ayarı: her dokunuşa numara verilir; yalnızca satırın en son dokunuşunun sonucu işlenir
let notifySeq = 0;
let pendingNotify = new Map<string, { seq: number; value: boolean }>();
// Sunucuda olduğu bilinen son bildirim değeri (hata olursa buna dönülür)
let confirmedNotify = new Map<string, boolean>();
// Yolda olan liste isteğinin numarası (yoksa null)
let loadingGeneration: number | null = null;
let noticeSeq = 0;

/** Görünen liste: yalnızca bu kullanıcının ise. */
function itemsFor(userId: string): KeywordItem[] {
  return state.ownerId === userId ? state.items : NO_ITEMS;
}

/**
 * Depoyu bu kullanıcıya bağlar. Farklı kullanıcıysa (giriş/çıkış/başka hesap) her şey sıfırlanır,
 * numaralar artar (eski kullanıcının yoldaki istekleri yok sayılır). Liste burada istenmez (ensureKeywordsLoaded).
 */
export function syncKeywordStoreUser(userId: string | null): void {
  syncFollowStoreUser(userId);
  if (currentUserId === userId) return;
  currentUserId = userId;
  generation += 1;
  userGeneration += 1;
  addingFlag = false;
  removingIds = new Set();
  pendingNotify = new Map();
  confirmedNotify = new Map();
  loadingGeneration = null;
  state = emptyKeywordsState(userId);
  emit();
}

// Oturum değişince (ekran açık olmasa da) depo yeni kullanıcıya bağlanır; çıkışta eski liste bellekten silinir.
// Uygulama boyunca bir kez abone olunur. Bu fonksiyonun içinde Supabase'e istek atılmaz.
supabase.auth.onAuthStateChange((event, session) => {
  // Açılıştaki "oturum yok" internetsizken de gelir; kullanıcıyı ekran bildirir
  if (event === 'INITIAL_SESSION' && !session) return;
  syncKeywordStoreUser(session?.user.id ?? null);
});

type LoadOutcome = { ok: true; items: KeywordItem[] } | { ok: false };

/** Kullanıcının kelimeleri, en yeni üstte. */
async function fetchKeywords(userId: string): Promise<LoadOutcome> {
  try {
    const { data, error } = await supabase
      .from('user_keywords')
      .select('keyword_id, notify, created_at, keywords(display_term, term)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .order('keyword_id', { ascending: false });
    if (error) throw error;
    return {
      ok: true,
      items: (data ?? []).map((row) => ({
        keyword_id: row.keyword_id,
        display_term: row.keywords.display_term,
        term: row.keywords.term,
        notify: row.notify,
        created_at: row.created_at,
      })),
    };
  } catch (err) {
    console.warn('Kelimeler alınamadı:', err);
    return { ok: false };
  }
}

function replaceNotify(items: KeywordItem[], keywordId: string, notify: boolean): KeywordItem[] {
  return items.map((item) => (item.keyword_id === keywordId && item.notify !== notify ? { ...item, notify } : item));
}

/** Listeyi alır; durumu yalnızca istek döndükten sonra yazar. */
async function runLoad(userId: string, gen: number): Promise<void> {
  loadingGeneration = gen;
  let mutationAtStart: number;
  let outcome: LoadOutcome;
  do {
    mutationAtStart = mutationSeq;
    outcome = await fetchKeywords(userId);
    if (gen !== generation) return;
  } while (mutationSeq !== mutationAtStart);
  loadingGeneration = null;

  if (!outcome.ok) {
    // Yenileme başarısızsa eldeki liste korunur
    setState((s) => ({
      ...(s.ownerId === userId ? s : emptyKeywordsState(userId)),
      initialLoading: false,
      refreshing: false,
      loadError: true,
    }));
    return;
  }

  // Kaydı süren bildirim dokunuşları ekranda kalır (sunucudan gelen eski değer üstüne yazmaz)
  const items = outcome.items.map((item) => {
    confirmedNotify.set(item.keyword_id, item.notify);
    const pending = pendingNotify.get(item.keyword_id);
    return pending && pending.value !== item.notify ? { ...item, notify: pending.value } : item;
  });
  setState((s) => ({
    ...(s.ownerId === userId ? s : emptyKeywordsState(userId)),
    items: items.length === 0 ? NO_ITEMS : items,
    initialLoading: false,
    refreshing: false,
    loadError: false,
    loaded: true,
  }));
}

/**
 * Listeyi yeniden ister. 'initial' / 'refresh' yükleniyor bayraklarını hemen açar (kullanıcı eylemi);
 * 'silent' hiçbir bayrak açmaz (ekran açılınca arkada yenileme). Hata olursa üçünde de loadError açılır.
 */
function beginLoad(userId: string, mode: 'initial' | 'refresh' | 'silent'): void {
  if (userId !== currentUserId) return;
  const gen = ++generation;
  if (mode !== 'silent') {
    setState((s) => ({
      ...(s.ownerId === userId ? s : emptyKeywordsState(userId)),
      initialLoading: mode === 'initial',
      refreshing: mode === 'refresh',
      loadError: false,
    }));
  }
  runLoad(userId, gen);
}

/**
 * Ekran açılınca çağrılır (K12 a): bu kullanıcının listesi daha önce alındıysa arkada sessizce yenilenir,
 * alınmadıysa ilk yükleme yapılır. Zaten bir liste isteği yoldaysa yenisi atılmaz.
 * refreshIfLoaded = false: liste daha önce alındıysa hiçbir istek atılmaz ("Kelime ekle" sayfası için).
 */
export function ensureKeywordsLoaded(userId: string | null, options: { refreshIfLoaded?: boolean } = {}): void {
  const { refreshIfLoaded = true } = options;
  syncKeywordStoreUser(userId);
  if (!userId) return;
  if (loadingGeneration !== null) return;
  const loaded = state.ownerId === userId && state.loaded;
  if (loaded && !refreshIfLoaded) return;
  beginLoad(userId, loaded ? 'silent' : 'initial');
}

/** Aşağı çekip yenileme. */
export function refreshKeywords(userId: string | null): void {
  if (!userId) return;
  beginLoad(userId, 'refresh');
}

/** "Tekrar dene": liste boşsa ilk yükleme, doluysa yenileme. */
export function retryKeywords(userId: string | null): void {
  if (!userId) return;
  beginLoad(userId, itemsFor(userId).length === 0 ? 'initial' : 'refresh');
}

/** Başarı bilgisini kaldırır (yalnızca aynı bilgi hâlâ duruyorsa; daha yenisi silinmez). */
export function clearKeywordNotice(id: number): void {
  setState((s) => (s.notice?.id === id ? { ...s, notice: null } : s));
}

/** Kelime ekler: önce istemcide doğrular, sonra follow_keyword'ü çağırır. Aynı anda tek ekleme. */
export async function addKeyword(userId: string | null, text: string, notify: boolean): Promise<AddKeywordResult> {
  if (!userId || userId !== currentUserId) return { status: 'ignored' };
  if (addingFlag) return { status: 'busy' };

  const items = itemsFor(userId);
  const check = validateKeyword(
    text,
    items.map((i) => i.term),
    items.length,
  );
  const { clean } = check;
  if (!check.ok) {
    if (check.code === 'already_following') {
      const existing = items.find((i) => i.term === check.term);
      return {
        status: 'already_following',
        message: keywordErrorMessage(check.code, { clean, displayTerm: existing?.display_term }),
      };
    }
    return { status: 'invalid', message: keywordErrorMessage(check.code, { clean }) };
  }

  const myUserGeneration = userGeneration;
  addingFlag = true;
  setState((s) => (s.ownerId === userId ? { ...s, adding: true } : s));
  try {
    const { data, error } = await supabase.rpc('follow_keyword', { p_term: clean, p_notify: notify });
    if (myUserGeneration !== userGeneration) return { status: 'ignored' };
    if (error) return { status: 'error', message: keywordErrorMessage(error, { clean }) };
    const row = data?.[0];
    if (!row) return { status: 'error', message: keywordErrorMessage(null, { clean }) };
    if (row.already_following) {
      return {
        status: 'already_following',
        message: keywordErrorMessage('already_following', { clean, displayTerm: row.display_term }),
      };
    }

    const item: KeywordItem = {
      keyword_id: row.keyword_id,
      display_term: row.display_term,
      term: check.term,
      notify: row.notify,
      // Sunucu eklenme zamanını döndürmüyor; yaklaşık değer (sonraki yenilemede gerçeği gelir)
      created_at: new Date().toISOString(),
    };
    const message = keywordAddedMessage(row.display_term, row.matched_count);
    mutationSeq += 1;
    confirmedNotify.set(item.keyword_id, item.notify);
    const notice: KeywordNotice = { id: ++noticeSeq, message, createdAt: Date.now() };
    setState((s) =>
      s.ownerId === userId
        ? { ...s, items: [item, ...s.items.filter((i) => i.keyword_id !== item.keyword_id)], notice }
        : s,
    );
    bumpFollowVersion(userId);
    return { status: 'added', item, matchedCount: row.matched_count, message };
  } catch (err) {
    if (myUserGeneration !== userGeneration) return { status: 'ignored' };
    return { status: 'error', message: keywordErrorMessage(err, { clean }) };
  } finally {
    // Kullanıcı değiştiyse bayrak zaten sıfırlandı; yeni kullanıcının durumuna dokunulmaz
    if (myUserGeneration === userGeneration) {
      addingFlag = false;
      setState((s) => (s.ownerId === userId ? { ...s, adding: false } : s));
    }
  }
}

/** Kelime takibini bırakır. Başarıda satır listeden çıkar; hatada yerinde kalır. */
export async function removeKeyword(userId: string | null, keywordId: string): Promise<RemoveKeywordResult> {
  if (!userId || userId !== currentUserId) return { status: 'ignored' };
  if (removingIds.has(keywordId)) return { status: 'busy' };

  const myUserGeneration = userGeneration;
  const removing = removingIds;
  removing.add(keywordId);
  try {
    const { error } = await supabase.from('user_keywords').delete().eq('user_id', userId).eq('keyword_id', keywordId);
    if (myUserGeneration !== userGeneration) return { status: 'ignored' };
    if (error) throw error;
    mutationSeq += 1;
    pendingNotify.delete(keywordId);
    confirmedNotify.delete(keywordId);
    setState((s) =>
      s.ownerId === userId ? { ...s, items: s.items.filter((i) => i.keyword_id !== keywordId) } : s,
    );
    bumpFollowVersion(userId);
    return { status: 'removed' };
  } catch (err) {
    if (myUserGeneration !== userGeneration) return { status: 'ignored' };
    console.warn('Kelime silinemedi:', err);
    return { status: 'error', message: REMOVE_ERROR };
  } finally {
    // Kullanıcı değiştiyse "removing" eski kümedir; yeni kullanıcınınkine dokunulmaz
    removing.delete(keywordId);
  }
}

/**
 * Bildirim aç/kapa: ekranda hemen değişir, sonra kaydedilir. Hatada sunucudaki son bilinen değere döner.
 * Aynı satıra art arda dokunulursa yalnızca son dokunuşun sonucu işlenir. Takip sürümü artmaz.
 */
export async function setKeywordNotify(
  userId: string | null,
  keywordId: string,
  value: boolean,
): Promise<SetNotifyResult> {
  if (!userId || userId !== currentUserId) return { status: 'ignored' };
  const current = itemsFor(userId).find((i) => i.keyword_id === keywordId);
  if (!current) return { status: 'ignored' };

  const myUserGeneration = userGeneration;
  const seq = ++notifySeq;
  if (!confirmedNotify.has(keywordId)) confirmedNotify.set(keywordId, current.notify);
  pendingNotify.set(keywordId, { seq, value });
  setState((s) => (s.ownerId === userId ? { ...s, items: replaceNotify(s.items, keywordId, value) } : s));

  let failed = false;
  try {
    const { error } = await supabase
      .from('user_keywords')
      .update({ notify: value })
      .eq('user_id', userId)
      .eq('keyword_id', keywordId);
    if (error) throw error;
  } catch (err) {
    console.warn('Bildirim ayarı kaydedilemedi:', err);
    failed = true;
  }

  if (myUserGeneration !== userGeneration) return { status: 'ignored' };
  // Bu arada aynı satıra yeniden dokunulduysa (ya da satır silindiyse) bu sonuç eski: yok sayılır
  if (pendingNotify.get(keywordId)?.seq !== seq) return { status: 'ignored' };
  pendingNotify.delete(keywordId);

  if (failed) {
    const previous = confirmedNotify.get(keywordId) ?? !value;
    setState((s) => (s.ownerId === userId ? { ...s, items: replaceNotify(s.items, keywordId, previous) } : s));
    return { status: 'error', message: NOTIFY_ERROR };
  }
  confirmedNotify.set(keywordId, value);
  return { status: 'saved' };
}
