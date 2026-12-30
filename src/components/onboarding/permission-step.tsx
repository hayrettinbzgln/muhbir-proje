import { useState } from 'react';

import { PermissionPage } from '@/components/notifications/permission-page';
import { markPromptShown } from '@/lib/device-store';
import { useAuth } from '@/providers/auth-provider';

/** 4. ve son adım: bildirim izni. Yanıt ne olursa olsun kurulum biter. */
export function PermissionStep({ onBack }: { onBack: () => void }) {
  const { session, completeOnboarding } = useAuth();
  const userId = session?.user.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finish() {
    if (busy || !userId) return;
    setError(null);
    setBusy(true);
    // Aynı içerik sekmelerde bir daha sayfa olarak açılmasın
    await markPromptShown(userId);
    const result = await completeOnboarding();
    // Başarılıysa kök düzen kendiliğinden sekmelere geçirir
    if (result.error) setError('Kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene.');
    setBusy(false);
  }

  return <PermissionPage step={4} onBack={onBack} onDone={finish} busy={busy} error={error} />;
}
