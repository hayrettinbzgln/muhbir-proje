import { useCallback, useEffect, useSyncExternalStore } from 'react';

import {
  emptySavedState,
  ensureSavedLoaded,
  getSavedSnapshot,
  isSaved,
  refreshSaved,
  subscribeSaved,
  syncSavedStoreUser,
} from '@/lib/saved-store';
import { useAuth } from '@/providers/auth-provider';

export { type SavableArticle, type SavedItem } from '@/lib/saved-store';

/** Haber kartı için: bu haber kayıtlı mı? Yalnızca cevabı değişen kart yeniden çizilir. */
export function useIsSaved(url: string): boolean {
  const getSnapshot = () => isSaved(url);
  return useSyncExternalStore(subscribeSaved, getSnapshot, getSnapshot);
}

/** Kaydedilenler sekmesi için: liste ve yenileme (kayıttan çıkarma SaveButton'da). */
export function useSaved() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const stored = useSyncExternalStore(subscribeSaved, getSavedSnapshot, getSavedSnapshot);
  // Başka kullanıcının durumu gösterilmez
  const state = stored.ownerId === userId ? stored : emptySavedState(userId);

  useEffect(() => {
    syncSavedStoreUser(userId);
    ensureSavedLoaded();
  }, [userId]);

  const refresh = useCallback(() => refreshSaved(), []);
  // Bayrak açmadan arkada yeniler
  const revalidate = useCallback(() => ensureSavedLoaded(), []);

  return { ...state, refresh, revalidate };
}
