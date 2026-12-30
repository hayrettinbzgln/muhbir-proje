import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';

import {
  addSource,
  clearSourceNotice,
  emptySourcesState,
  ensureCatalogLoaded,
  ensureSourcesLoaded,
  followCatalogSource,
  getSourcesSnapshot,
  refreshSources,
  removeSource,
  retrySources,
  setSourceNotify,
  subscribeSources,
} from '@/lib/source-store';
import { useAuth } from '@/providers/auth-provider';

export type { CatalogSource } from '@/lib/catalog-rules';
export type { SourceItem, SourceNotice } from '@/lib/source-store';

type Options = {
  /** false: liste daha önce alındıysa yenilenmez ("Site ekle" sayfası) */
  refreshIfLoaded?: boolean;
  /** true: hazır siteler de istenir ("Site ekle" sayfası ve onboarding'in kanallar adımı) */
  withCatalog?: boolean;
};

/**
 * Siteler ekranı ve "Site ekle" sayfası için: takip edilen siteler, ekleme, silme, bildirim ve site kataloğu.
 * Liste ve işlemler paylaşılan depoda (source-store.ts); bu hook yalnızca okur ve işlemleri o kullanıcı için çağırır.
 */
export function useSources({ refreshIfLoaded = true, withCatalog = false }: Options = {}) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  const stored = useSyncExternalStore(subscribeSources, getSourcesSnapshot, getSourcesSnapshot);
  // Başka kullanıcının durumu gösterilmez
  const state = stored.ownerId === userId ? stored : emptySourcesState(userId);

  useEffect(() => {
    ensureSourcesLoaded(userId, { refreshIfLoaded });
  }, [userId, refreshIfLoaded]);

  useEffect(() => {
    if (withCatalog) ensureCatalogLoaded(userId);
  }, [userId, withCatalog]);

  // Büyük kanallar kataloğun başındaki parçadır (onboarding yalnızca bunları gösterir)
  const catalogItems = state.catalog.items;
  const featuredItems = useMemo(() => catalogItems.filter((source) => source.is_featured), [catalogItems]);

  const refresh = useCallback(() => refreshSources(userId), [userId]);
  const retry = useCallback(() => retrySources(userId), [userId]);
  const add = useCallback((url: string, notify: boolean) => addSource(userId, url, notify), [userId]);
  const remove = useCallback((sourceId: string) => removeSource(userId, sourceId), [userId]);
  const setNotify = useCallback(
    (sourceId: string, value: boolean) => setSourceNotify(userId, sourceId, value),
    [userId],
  );
  const follow = useCallback((sourceId: string) => followCatalogSource(userId, sourceId), [userId]);
  const retryCatalog = useCallback(() => ensureCatalogLoaded(userId), [userId]);
  const clearNotice = useCallback((id: number) => clearSourceNotice(id), []);

  return { ...state, featuredItems, refresh, retry, add, remove, setNotify, follow, retryCatalog, clearNotice };
}
