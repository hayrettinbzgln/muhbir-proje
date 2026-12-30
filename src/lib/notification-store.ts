import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { mergeFresh, restoreCleared, withoutCleared, withRead, type NotificationItem } from '@/lib/notification-rules';
import { connection, supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

/**
 * Bildirim listesi ve okunmamış sayısı: Bildirimler sekmesi, alt menüdeki sayı ve telefon bildirimine dokunma aynı veriyi görür.
 * Başka kullanıcının verisi asla dönmez. İki sayı ayrı istektir: sayı, listede yüklenmemiş eski kayıtları da kapsar.
 */
type NotificationState = {
  userId: string | null;
  items: readonly NotificationItem[];
  unread: number;
  initialLoading: boolean;
  refreshing: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: boolean;
  loadMoreError: boolean;
  /** "Tümünü sil" kaydedilemedi */
  clearFailed: boolean;
};

const PAGE_SIZE = 20;
const TIMEOUT_MS = 15_000;

const EMPTY: NotificationState = {
  userId: null,
  items: [],
  unread: 0,
  initialLoading: true,
  refreshing: false,
  loadingMore: false,
  hasMore: false,
  error: false,
  loadMoreError: false,
  clearFailed: false,
};

let state = EMPTY;
// Her ilk sayfa isteği numarayı artırır: yoldaki eski yanıtlar yok sayılır
let listGeneration = 0;
let countGeneration = 0;
/** Bu oturumda okundu yapılanlar: yoldaki eski yanıt onları yeniden okunmamış göstermesin */
let readIds = new Set<string>();
/** Bu oturumda silinenler: until'e kadarki kayıtlar listeye alınmaz. pending: sunucu yanıtı bekleniyor */
let cleared: { until: string | null; pending: boolean } = { until: null, pending: false };
const listeners = new Set<() => void>();

function setState(changes: Partial<NotificationState>) {
  state = { ...state, ...changes };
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
  if (state.userId === userId) return;
  listGeneration++;
  countGeneration++;
  readIds = new Set();
  cleared = { until: null, pending: false };
  setState({ ...EMPTY, userId });
}

async function withTimeout<R>(task: (signal: AbortSignal) => PromiseLike<R>): Promise<R> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await task(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

type PageArgs = { p_limit?: number; p_before_at?: string; p_before_id?: string; p_id?: string };

async function fetchNotifications(args: PageArgs): Promise<NotificationItem[]> {
  const { data, error } = await withTimeout((signal) => supabase.rpc('get_notifications', args).abortSignal(signal));
  if (error) throw error;
  return data;
}

async function refreshUnread(userId: string): Promise<void> {
  // Silme bitmeden gelen sayı eskidir; silme bitince yeniden sorulur
  if (cleared.pending) return;
  const current = ++countGeneration;
  try {
    const { data, error } = await withTimeout((signal) =>
      supabase.rpc('get_unread_notification_count').abortSignal(signal),
    );
    if (error) throw error;
    if (current === countGeneration && state.userId === userId) setState({ unread: data });
  } catch (err) {
    // Eldeki sayı kalır; uygulama öne gelince yeniden denenir
    console.warn('Okunmamış bildirim sayısı alınamadı:', err);
  }
}

/** silent: liste görünürken arkada yenilenir; hata yalnızca elde liste yoksa gösterilir. */
export async function refreshNotifications(userId: string, mode: 'silent' | 'pull' = 'silent'): Promise<void> {
  syncUser(userId);
  const current = ++listGeneration;
  setState({
    initialLoading: state.items.length === 0 && (state.initialLoading || state.error),
    refreshing: mode === 'pull',
    loadingMore: false,
    error: false,
    clearFailed: false,
  });
  refreshUnread(userId);
  try {
    const page = await fetchNotifications({ p_limit: PAGE_SIZE });
    if (current !== listGeneration) return;
    // Silinen bir kayıt geldiyse ondan eskilerin hepsi silinmiştir: devamı yoktur
    const kept = withoutCleared(page, cleared.until);
    const more = kept.length === page.length && page.length >= PAGE_SIZE;
    const { items, keptOlder } = mergeFresh(state.items, kept);
    setState({
      items: withRead(items, readIds),
      hasMore: keptOlder ? state.hasMore : more,
      initialLoading: false,
      refreshing: false,
      loadMoreError: false,
    });
  } catch (err) {
    console.warn('Bildirimler alınamadı:', err);
    if (current !== listGeneration) return;
    setState({ initialLoading: false, refreshing: false, error: mode === 'pull' || state.items.length === 0 });
  }
}

/** Sonraki sayfa. retry: liste sonundaki "Tekrar dene" */
export async function loadMoreNotifications({ retry = false } = {}): Promise<void> {
  const last = state.items[state.items.length - 1];
  const busy = state.initialLoading || state.refreshing || state.loadingMore;
  if (!last || !state.hasMore || busy || (state.loadMoreError && !retry)) return;
  const current = listGeneration;
  setState({ loadingMore: true, loadMoreError: false });
  try {
    const page = await fetchNotifications({ p_limit: PAGE_SIZE, p_before_at: last.at, p_before_id: last.id });
    if (current !== listGeneration) return;
    const known = new Set(state.items.map(({ id }) => id));
    setState({
      items: withRead([...state.items, ...page.filter(({ id }) => !known.has(id))], readIds),
      hasMore: page.length >= PAGE_SIZE,
      loadingMore: false,
    });
  } catch (err) {
    console.warn('Bildirimlerin devamı alınamadı:', err);
    if (current === listGeneration) setState({ loadingMore: false, loadMoreError: true });
  }
}

/** Tek kayıt (telefon bildirimine dokununca). Bu kullanıcının değilse null döner; sunucu yalnızca kendi kaydını verir. */
export async function fetchNotification(id: string): Promise<NotificationItem | null> {
  return (await fetchNotifications({ p_id: id }))[0] ?? null;
}

/** id verilmezse hepsi. Ekranda hemen görünür; kaydedilemezse sunucudaki hâline döner. */
export async function markNotificationsRead(userId: string, item?: NotificationItem): Promise<void> {
  if (state.userId !== userId || item?.is_read || (item && readIds.has(item.id))) return;
  const ids = item ? [item.id] : state.items.map(({ id }) => id);
  const box = readIds;
  for (const id of ids) box.add(id);
  countGeneration++;
  setState({ items: withRead(state.items, item ? box : null), unread: item ? Math.max(0, state.unread - 1) : 0 });
  try {
    const { error } = await withTimeout((signal) =>
      supabase.rpc('mark_notifications_read', item ? { p_id: item.id } : {}).abortSignal(signal),
    );
    if (error) throw error;
    if (state.userId === userId) refreshUnread(userId);
  } catch (err) {
    console.warn('Bildirim okundu yapılamadı:', err);
    for (const id of ids) box.delete(id);
    if (state.userId === userId) refreshNotifications(userId);
  }
}

/**
 * Bütün bildirimleri listeden kaldırır. Ekran hemen boşalır; kaydedilemezse liste geri gelir.
 * Sınır listedeki en yeni kayıttır: o sırada gelen yeni bildirim silinmez.
 */
export async function clearNotifications(userId: string): Promise<void> {
  const before = state;
  const until = before.items[0]?.at;
  if (before.userId !== userId || !until || cleared.pending) return;
  const previousUntil = cleared.until;
  const current = { until, pending: true };
  cleared = current;
  listGeneration++;
  countGeneration++;
  setState({ ...EMPTY, userId, initialLoading: false });
  try {
    const { error } = await withTimeout((signal) =>
      supabase.rpc('clear_notifications', { p_until: until }).abortSignal(signal),
    );
    if (error) throw error;
    if (cleared !== current) return;
    current.pending = false;
    refreshUnread(userId);
  } catch (err) {
    console.warn('Bildirimler silinemedi:', err);
    // Bu arada çıkış yapıldı ya da başka hesaba geçildi
    if (cleared !== current) return;
    cleared = { until: previousUntil, pending: false };
    setState({
      items: withRead(restoreCleared(state.items, before.items), readIds),
      unread: before.unread,
      hasMore: before.hasMore,
      initialLoading: false,
      error: false,
    });
    refreshNotifications(userId);
    setState({ clearFailed: true });
  }
}

/** Depoyu okur (başka kullanıcının verisi asla dönmez). */
export function useNotifications(): NotificationState {
  const { session } = useAuth();
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return snapshot.userId === (session?.user.id ?? null) ? snapshot : EMPTY;
}

/** Sekmeler açılınca ve uygulama öne gelince liste ile sayı yenilenir. */
export function useLoadNotifications(): void {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (!userId) return;
    refreshNotifications(userId);
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') refreshNotifications(userId);
    });
    const stopListening = connection.onReconnect(() => refreshNotifications(userId));
    return () => {
      subscription.remove();
      stopListening();
    };
  }, [userId]);
}
