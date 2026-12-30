import { useState } from 'react';

import { StepFrame } from '@/components/onboarding/step-frame';
import { CityList } from '@/components/profile/city-list';
import { useAuth } from '@/providers/auth-provider';

/** 1. adım: şehir. Seçim "Devam"da kaydedilir. */
export function CityStep({ onNext }: { onNext: () => void }) {
  const { profile, updateProfile, signOut } = useAuth();
  const savedId = profile?.city_id ?? null;
  const [selectedId, setSelectedId] = useState(savedId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function next() {
    if (selectedId === null || busy) return;
    setError(null);
    if (selectedId !== savedId) {
      setBusy(true);
      const result = await updateProfile({ city_id: selectedId });
      setBusy(false);
      if (result.error) {
        setError('Şehrin kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene.');
        return;
      }
    }
    onNext();
  }

  return (
    <StepFrame
      step={1}
      title="Hangi şehirde yaşıyorsun?"
      description="Şehrinle ilgili haberleri ve günün özetini hazırlamak için kullanılır."
      onSignOut={signOut}
      buttonTitle="Devam"
      buttonDisabled={selectedId === null}
      busy={busy}
      onNext={next}
      error={error}>
      <CityList selectedId={selectedId} onSelect={(city) => setSelectedId(city.id)} disabled={busy} />
    </StepFrame>
  );
}
