import { useSyncExternalStore } from 'react';

/**
 * "Takip sürümü" deposu: kelime/site eklenince ya da silinince sayaç artar; Takip sekmesi bunu görüp
 * listesini yeniler. Yeni takip edilen sitenin haberleri gelince ayrıca o sitenin kendi sayacı artar (açık site sayfası için).
 * Yalnızca bellekte durur. Sayaç kullanıcıya bağlıdır; kullanıcı değişince sıfırlanır.
 */

type FollowState = { userId: string | null; version: number };

// Her değişiklikte YENİ nesne üretilir; değişiklik yoksa aynı nesne kalır (useSyncExternalStore bunu ister)
let state: FollowState = { userId: null, version: 0 };

// Site kimliği → o sitenin haberleri kaç kez geldi (bu kullanıcı için)
let sourceVersions = new Map<string, number>();

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Depo değişince çağrılacak fonksiyonu kaydeder; kaydı silen fonksiyonu döndürür. */
export function subscribeFollowVersion(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): FollowState {
  return state;
}

/** Depoyu bu kullanıcıya bağlar. Farklı kullanıcıysa sayaç sıfırlanır. */
export function syncFollowStoreUser(userId: string | null): void {
  if (state.userId === userId) return;
  state = { userId, version: 0 };
  sourceVersions = new Map();
  emit();
}

/** Bu kullanıcının takip sürümü (başka kullanıcının sayacı asla dönmez). */
export function getFollowVersion(userId: string | null): number {
  return state.userId === userId ? state.version : 0;
}

/** Takip değişti (kelime/site eklendi ya da silindi): sayacı bir artırır. */
export function bumpFollowVersion(userId: string): void {
  syncFollowStoreUser(userId);
  state = { userId, version: state.version + 1 };
  emit();
}

/** Tek sitenin sürümü; yalnızca o sitenin açık sayfası yenilensin diye ayrı tutulur. */
export function getSourceVersion(userId: string | null, sourceId: string): number {
  return state.userId === userId ? (sourceVersions.get(sourceId) ?? 0) : 0;
}

/** Bu sitenin haberleri az önce geldi. */
export function bumpSourceVersion(userId: string, sourceId: string): void {
  syncFollowStoreUser(userId);
  sourceVersions.set(sourceId, getSourceVersion(userId, sourceId) + 1);
  emit();
}

/** Ekranda kullanmak için: sayaç değişince bileşen yeniden çizilir. */
export function useFollowVersion(userId: string | null): number {
  const snapshot = useSyncExternalStore(subscribeFollowVersion, getSnapshot, getSnapshot);
  return snapshot.userId === userId ? snapshot.version : 0;
}
