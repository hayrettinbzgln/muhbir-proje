// Tek kelimenin haberleri. Takip'te "Hepsini gör" ile açılır; kelime parametreyle gelir.
import { useLocalSearchParams } from 'expo-router';

import { SingleFeedScreen } from '@/components/feed/single-feed-screen';
import { EmptyState } from '@/components/ui/empty-state';

export default function KelimeScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  return (
    <SingleFeedScreen
      kind="keyword"
      targetId={id}
      title={name ?? 'Kelime'}
      empty={
        <EmptyState
          pose="soru"
          title="Henüz haber yok"
          text="Bu kelimeyle ilgili haber gelince burada görünecek."
        />
      }
    />
  );
}
