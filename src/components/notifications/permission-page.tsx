import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';

import { StepFrame } from '@/components/onboarding/step-frame';
import { ThemedText } from '@/components/themed-text';
import { Icon, type IconName } from '@/components/ui/icon';
import { Spacing } from '@/constants/theme';
import { requestPermission, usePushPermission } from '@/lib/device-store';

const POINTS: readonly { icon: IconName; text: string }[] = [
  { icon: 'square.stack', text: 'Aynı konudaki haberler tek bildirimde toplanır.' },
  { icon: 'moon', text: 'Sessiz saatlerde telefonun çalmaz; saatleri sen seçersin.' },
  { icon: 'bell', text: 'Hangi kelimeden, hangi siteden bildirim geleceğini sen seçersin.' },
];

type PermissionPageProps = {
  /** Onboarding'in son adımı; verilmezse tek başına sayfadır */
  step?: 4;
  onBack?: () => void;
  /** İzin sorusu yanıtlanınca ya da "Şimdi değil" denince */
  onDone: () => void;
  busy?: boolean;
  error?: string | null;
};

/** "Haberleri kaçırma": telefonun izin sorusu yalnızca "Bildirimleri aç" düğmesinden sonra çıkar. */
export function PermissionPage({ step, onBack, onDone, busy = false, error }: PermissionPageProps) {
  const permission = usePushPermission();
  const [asking, setAsking] = useState(false);
  // İzin daha önce yanıtlandıysa telefon yeniden sormaz; tek düğme kalır
  const answered = !asking && (permission === 'granted' || permission === 'denied');

  async function open() {
    setAsking(true);
    await requestPermission();
    setAsking(false);
    onDone();
  }

  return (
    <StepFrame
      step={step}
      title="Haberleri kaçırma"
      description="Takip ettiğin konularda yeni haber çıkınca telefonuna bildirim gönderelim."
      onBack={onBack}
      buttonTitle={answered ? (step ? 'Bitir' : 'Tamam') : 'Bildirimleri aç'}
      busy={busy || asking}
      onNext={answered ? onDone : open}
      secondary={answered ? undefined : { title: 'Şimdi değil', onPress: onDone }}
      error={error}>
      <ScrollView contentContainerStyle={styles.points}>
        {POINTS.map(({ icon, text }) => (
          <View key={text} style={styles.point}>
            <Icon name={icon} size={24} color="accent" />
            <ThemedText style={styles.text}>{text}</ThemedText>
          </View>
        ))}
        {answered ? (
          <ThemedText type="small" themeColor="textSecondary">
            {permission === 'granted'
              ? 'Telefon bildirimlerin açık.'
              : `Telefon bildirimlerin kapalı. İstediğinde ${Platform.OS === 'ios' ? 'iPhone Ayarları’ndan' : 'telefonunun ayarlarından'} açabilirsin.`}
          </ThemedText>
        ) : null}
      </ScrollView>
    </StepFrame>
  );
}

const styles = StyleSheet.create({
  points: { gap: Spacing.four, paddingVertical: Spacing.three },
  point: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  text: { flex: 1 },
});
