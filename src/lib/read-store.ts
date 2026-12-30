import { useSyncExternalStore } from 'react';

import { supabase } from '@/lib/supabase';

/**
 * "Bu oturumda okundu" deposu: iki sekme (Ana sayfa, Takip) aynı haberin okundu bilgisini
 * yenileme beklemeden aynı anda görsün diye. Yalnızca bellekte durur; uygulama kapanınca boşalır
 * (sunucu zaten doğru bilgiyi verir). Okundu işaretleme yalnızca burada yapılır (markArticleRead).
 */

type ReadState = { userId: string | null; ids: ReadonlySet<string> };

const NO_IDS: ReadonlySet<string> = new Set();

// Her değişiklikte YENİ nesne üretilir; değişiklik yoksa aynı nesne kalır (useSyncExternalStore bunu ister)
let state: ReadState = { userId: null, ids: NO_IDS };

// Yolda olan okundu istekleri. Kullanıcı değişince yeni kutu açılır; eski isteklerin sonucu eski kutuya yazılır.
let pending: { userId: string | null; ids: Set<string> } = { userId: null, ids: new Set() };

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Depo değişince çağrılacak fonksiyonu kaydeder; kaydı silen fonksiyonu döndürür. */
export function subscribeReadIds(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ReadState {
  return state;
}

/** Depoyu bu kullanıcıya bağlar. Farklı kullanıcıysa küme ve yoldaki istekler sıfırlanır. */
export function syncReadStoreUser(userId: string | null): void {
  if (state.userId === userId) return;
  state = { userId, ids: NO_IDS };
  pending = { userId, ids: new Set() };
  emit();
}

/** Bu kullanıcının bu oturumda okuduğu haberler (başka kullanıcının kümesi asla dönmez). */
export function getReadIds(userId: string | null): ReadonlySet<string> {
  return state.userId === userId ? state.ids : NO_IDS;
}

/** Ekranda kullanmak için: depo değişince bileşen yeniden çizilir. */
export function useReadIds(userId: string | null): ReadonlySet<string> {
  const snapshot = useSyncExternalStore(subscribeReadIds, getSnapshot, getSnapshot);
  return snapshot.userId === userId ? snapshot.ids : NO_IDS;
}

/**
 * Haberi okundu işaretler: önce kümeye eklenir (iki sekme hemen güncellenir), sonra kayıt arkada yazılır.
 * Sunucu zaten okundu dediyse, kümede varsa ya da aynı haber için istek yoldaysa hiçbir şey yapılmaz.
 */
export function markArticleRead(userId: string, articleId: string, readOnServer: boolean): void {
  syncReadStoreUser(userId);
  if (readOnServer || state.ids.has(articleId) || pending.ids.has(articleId)) return;

  const box = pending;
  box.ids.add(articleId);
  const ids = new Set(state.ids);
  ids.add(articleId);
  state = { userId, ids };
  emit();

  // Aynı haber ikinci kez gelirse veritabanı sessizce atlar (on conflict do nothing).
  // Hata olursa kümeden çıkarılmaz; yalnızca konsola yazılır.
  supabase
    .from('read_articles')
    .upsert({ user_id: userId, article_id: articleId }, { onConflict: 'user_id,article_id', ignoreDuplicates: true })
    .then(
      ({ error }) => {
        if (error) console.warn('Okundu kaydı yazılamadı:', error.message);
      },
      (err: unknown) => console.warn('Okundu kaydı yazılamadı:', err),
    )
    .then(() => {
      // Kullanıcı bu arada değiştiyse "box" eski kutudur; yeni kullanıcının durumuna dokunulmaz
      box.ids.delete(articleId);
    });
}
