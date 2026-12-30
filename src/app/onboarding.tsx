import { useState } from 'react';

import { ChannelStep } from '@/components/onboarding/channel-step';
import { CityStep } from '@/components/onboarding/city-step';
import { NameStep } from '@/components/onboarding/name-step';
import { KeywordStep } from '@/components/onboarding/keyword-step';
import { PermissionStep } from '@/components/onboarding/permission-step';
import { useRowTasks } from '@/hooks/use-row-tasks';
import { useAuth } from '@/providers/auth-provider';

/**
 * İlk kurulum: (ad yoksa ad) → şehir → kanallar → kelimeler → bildirim izni. Seçimler anında kaydedilir; yarıda kapanırsa yeniden 1. adımdan
 * başlar ve eski seçimler işaretli gelir.
 */
export default function OnboardingScreen() {
  const { session, profile } = useAuth();
  const userId = session?.user.id;
  // Kullanıcı değişirse adım ve satır durumları sıfırdan başlar
  return <OnboardingFlow key={userId} askName={!profile?.display_name} />;
}

function OnboardingFlow({ askName }: { askName: boolean }) {
  const [step, setStep] = useState<0 | 1 | 2 | 3 | 4>(askName ? 0 : 1);
  // Adımlar arasında gidip gelince süren istekler ve hatalar kaybolmasın diye burada durur
  const channelTasks = useRowTasks();
  const keywordTasks = useRowTasks({ serial: true });

  if (step === 0) return <NameStep onNext={() => setStep(1)} />;
  if (step === 1) return <CityStep onNext={() => setStep(2)} />;
  if (step === 2) return <ChannelStep tasks={channelTasks} onBack={() => setStep(1)} onNext={() => setStep(3)} />;
  if (step === 3) return <KeywordStep tasks={keywordTasks} onBack={() => setStep(2)} onNext={() => setStep(4)} />;
  return <PermissionStep onBack={() => setStep(3)} />;
}
