import { ThemedText } from '@/components/themed-text';
import { InlineLink } from '@/components/ui/inline-link';
import { CREDIT_URLS } from '@/constants/app-info';
import { openUrl } from '@/lib/open-url';

/** Open-Meteo'nun istediği atıf: sitesine ve lisansına bağlantı. */
export function WeatherCredit() {
  return (
    <ThemedText type="small" themeColor="textSecondary">
      Hava verisi: <InlineLink title="Open-Meteo.com" onPress={() => openUrl(CREDIT_URLS.openMeteo)} /> (
      <InlineLink title="CC BY 4.0" onPress={() => openUrl(CREDIT_URLS.ccBy)} />)
    </ThemedText>
  );
}
