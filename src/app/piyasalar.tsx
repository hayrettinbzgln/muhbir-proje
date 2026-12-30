import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { FeedError } from '@/components/feed/feed-states';
import { ChangeText } from '@/components/home/change-text';
import { WeatherCredit } from '@/components/profile/weather-credit';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDayTime, formatNumber, formatTemperature, rateSourceText, weatherInfo, type Rate } from '@/lib/home-rules';
import { refreshHomeHeader, useHomeHeader } from '@/lib/home-store';
import { useAuth } from '@/providers/auth-provider';

function RateRow({ rate }: { rate: Rate }) {
  const theme = useTheme();
  const digits = rate.selling >= 1000 ? 2 : 4;
  return (
    <View style={[styles.item, { borderBottomColor: theme.line }]}>
      <View style={styles.row}>
        <ThemedText type="name" style={styles.name}>{rate.name}</ThemedText>
        <ChangeText value={rate.changePct} showPercent />
      </View>
      <View style={styles.row}>
        <ThemedText themeColor="textSecondary">Alış {rate.buying === null ? '–' : formatNumber(rate.buying, digits)}</ThemedText>
        <ThemedText type="bold">Satış {formatNumber(rate.selling, digits)}</ThemedText>
      </View>
      <ThemedText type="meta" themeColor="textSecondary">
        {rateSourceText(rate)}
      </ThemedText>
    </View>
  );
}

/** Ana sayfadaki özetten açılır: bütün kurlar, hava ve kaynakları. */
export default function PiyasalarScreen() {
  const theme = useTheme();
  const { session } = useAuth();
  const { header, loading } = useHomeHeader();
  const userId = session?.user.id;
  const refresh = () => {
    if (userId) refreshHomeHeader(userId);
  };
  const weather = header?.weather ?? null;
  const empty = !header || (header.rates.length === 0 && !weather);

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic">
      {empty ? loading ? <ActivityIndicator color={theme.textSecondary} style={styles.loading} /> : <FeedError onRetry={refresh} /> : null}
      {header?.rates.map((rate) => <RateRow key={rate.code} rate={rate} />)}

      {weather && header?.city ? (
        <View style={[styles.item, { borderBottomColor: theme.line }]}>
          <View style={styles.row}>
            <ThemedText type="name" style={styles.name}>
              {header.city.name}
            </ThemedText>
            <ThemedText type="number">{formatTemperature(weather.temperature)}</ThemedText>
          </View>
          <ThemedText>
            {weatherInfo(weather.code, weather.isDay).label} · en yüksek {formatTemperature(weather.max)}, en düşük{' '}
            {formatTemperature(weather.min)}
          </ThemedText>
          <ThemedText type="meta" themeColor="textSecondary">
            {formatDayTime(weather.updatedAt)}
          </ThemedText>
        </View>
      ) : null}

      {empty ? null : (
        <View style={styles.notes}>
          <ThemedText type="small" themeColor="textSecondary">
            Fiyatlar Türk lirasıdır ve bilgi amaçlıdır. Yatırım tavsiyesi değildir.
          </ThemedText>
          <WeatherCredit />
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: Spacing.five },
  content: { flexGrow: 1, paddingHorizontal: Spacing.four, paddingBottom: Spacing.five },
  item: { gap: Spacing.one, paddingVertical: Spacing.three, borderBottomWidth: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.three },
  name: { flexShrink: 1 },
  notes: { gap: Spacing.two, paddingTop: Spacing.four },
});
