import { useCallback, useEffect, useSyncExternalStore } from 'react';

import {
  addKeyword,
  clearKeywordNotice,
  emptyKeywordsState,
  ensureKeywordsLoaded,
  getKeywordsSnapshot,
  refreshKeywords,
  removeKeyword,
  retryKeywords,
  setKeywordNotify,
  subscribeKeywords,
  syncKeywordStoreUser,
} from '@/lib/keyword-store';
import { useAuth } from '@/providers/auth-provider';

export type {
  AddKeywordResult,
  KeywordItem,
  KeywordNotice,
  RemoveKeywordResult,
  SetNotifyResult,
} from '@/lib/keyword-store';

/**
 * Kelimeler ekranı ve "Kelime ekle" sayfası için: kullanıcının kelime listesi, ekleme, silme ve bildirim aç/kapa.
 * Liste ve işlemler paylaşılan depoda (keyword-store.ts); bu hook yalnızca okur ve işlemleri o kullanıcı için çağırır.
 * Ekran açılınca liste daha önce alındıysa arkada sessizce yenilenir, alınmadıysa ilk yükleme yapılır.
 * refreshIfLoaded: false verilirse liste daha önce alındıysa yenileme atılmaz ("Kelime ekle" sayfası).
 */
export function useKeywords(options: { refreshIfLoaded?: boolean } = {}) {
  const { refreshIfLoaded = true } = options;
  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  const stored = useSyncExternalStore(subscribeKeywords, getKeywordsSnapshot, getKeywordsSnapshot);
  // Başka kullanıcının durumu gösterilmez
  const state = stored.ownerId === userId ? stored : emptyKeywordsState(userId);

  useEffect(() => {
    syncKeywordStoreUser(userId);
    ensureKeywordsLoaded(userId, { refreshIfLoaded });
  }, [userId, refreshIfLoaded]);

  const refresh = useCallback(() => refreshKeywords(userId), [userId]);
  const retry = useCallback(() => retryKeywords(userId), [userId]);
  const add = useCallback((text: string, notify: boolean) => addKeyword(userId, text, notify), [userId]);
  const remove = useCallback((keywordId: string) => removeKeyword(userId, keywordId), [userId]);
  const setNotify = useCallback(
    (keywordId: string, value: boolean) => setKeywordNotify(userId, keywordId, value),
    [userId],
  );
  const clearNotice = useCallback((id: number) => clearKeywordNotice(id), []);

  return { ...state, refresh, retry, add, remove, setNotify, clearNotice };
}
