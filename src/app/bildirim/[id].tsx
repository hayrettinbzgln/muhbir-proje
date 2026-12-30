// Bir bildirimin haberleri. Bildirimler sekmesinden ya da telefon bildiriminden açılır; konu adı parametreyle gelir.
import { useLocalSearchParams } from 'expo-router';

import { FeedMessage } from '@/components/feed/feed-states';
import { SingleFeedScreen } from '@/components/feed/single-feed-screen';

export default function BildirimScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  return (
    <SingleFeedScreen
      kind="notification"
      targetId={id}
      title={name ?? 'Bildirim'}
      empty={<FeedMessage text="Bu bildirimin haberleri artık görüntülenemiyor." />}
    />
  );
}
