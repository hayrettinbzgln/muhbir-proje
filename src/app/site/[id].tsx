// Tek sitenin haberleri. Siteler ekranında site adına dokununca açılır; ad parametreyle gelir.
import { useLocalSearchParams } from 'expo-router';

import { SingleFeedScreen } from '@/components/feed/single-feed-screen';
import { EmptyState } from '@/components/ui/empty-state';
import { useSources } from '@/hooks/use-sources';

export default function SiteScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const { items, firstFetch, loaded, loadError } = useSources();
  const blocked = firstFetch[id] === 'blocked' || items.some((item) => item.source_id === id && item.has_problem);

  return (
    <SingleFeedScreen
      kind="source"
      targetId={id}
      title={name ?? 'Site'}
      // İlk tarama sürüyor ya da sitenin durumu henüz bilinmiyor
      waiting={firstFetch[id] === 'running' || (!loaded && !loadError)}
      empty={
        blocked ? (
          <EmptyState
            pose="soru"
            title="Haber alınamıyor"
            text="Bu site şu an haber vermiyor. Arada yeniden deneyeceğiz."
          />
        ) : (
          <EmptyState pose="soru" title="Henüz haber yok" text="Bu siteden haber gelince burada görünecek." />
        )
      }
    />
  );
}
