import { useState } from 'react';

import { LinkRow, SettingsSection } from '@/components/profile/settings-rows';
import { ThemedText } from '@/components/themed-text';
import { crashReportsEnabled } from '@/lib/crash-reports';
import { TEST_ERROR_NAME } from '@/lib/crash-scrub';

function testError(message: string): Error {
  const error = new Error(message);
  error.name = TEST_ERROR_NAME;
  return error;
}

/** Yalnızca geliştirmede: çökme takibini denemek için iki hata. Hakkında ekranı `__DEV__` iken yükler, yayın paketine girmez. */
export function TestErrorRows() {
  const [broken, setBroken] = useState(false);
  if (broken) throw testError('Deneme: ekran hatası');

  return (
    <SettingsSection title="Deneme hatası gönder">
      <LinkRow
        title="Arkada hata"
        onPress={() => {
          setTimeout(() => {
            throw testError('Deneme: arkada hata');
          });
        }}
      />
      <LinkRow title="Ekran hatası" onPress={() => setBroken(true)} />
      {crashReportsEnabled ? null : (
        <ThemedText type="small" themeColor="textSecondary">
          Sentry adresi okunamadı: hatalar gönderilmiyor.
        </ThemedText>
      )}
    </SettingsSection>
  );
}
