import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { LinkRow, OptionRow, settingsRow, SettingsSection } from '@/components/profile/settings-rows';
import { ThemedText } from '@/components/themed-text';
import { TextButton } from '@/components/ui/text-button';
import { Toggle } from '@/components/ui/toggle';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { turnOnNotifications, usePushPermission } from '@/lib/device-store';
import { CITY_MODE_OPTIONS, HALF_HOURS, quietRangeText, timeLabel } from '@/lib/settings-rules';
import { useAuth } from '@/providers/auth-provider';

const SAVE_ERROR = 'Seçimin kaydedilemedi. İnternet bağlantını kontrol edip tekrar dene.';

type Section = 'city' | 'quiet';
type QuietEdge = 'quiet_start' | 'quiet_end';

/** Profil'den açılan bildirim ayarları. Seçimler hemen görünür; kaydedilemezse sunucudaki değere döner. */
export default function BildirimAyarlariScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { profile, updateProfile } = useAuth();
  const permission = usePushPermission();
  const [errorIn, setErrorIn] = useState<Section | null>(null);
  // Saat listesi açık olan satır
  const [editing, setEditing] = useState<QuietEdge | null>(null);

  // Bu ekran yalnızca profil yüklüyken açılır (kök düzen); çıkış anında boş kalabilir
  if (!profile) return null;
  const { quiet_hours_enabled: quietEnabled, quiet_start: quietStart, quiet_end: quietEnd } = profile;

  async function save(section: Section, changes: Parameters<typeof updateProfile>[0]) {
    setErrorIn(null);
    const result = await updateProfile(changes, { optimistic: true });
    if (result.error) setErrorIn(section);
  }

  function selectTime(edge: QuietEdge, time: string) {
    setEditing(null);
    // İkisi birlikte yazılır: biri kaydedilemezse başlangıç ile bitiş aynı kalamaz
    save('quiet', { quiet_start: quietStart, quiet_end: quietEnd, [edge]: time });
  }

  function timeRow(edge: QuietEdge, title: string, value: string, other: string) {
    const open = editing === edge;
    return (
      <View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}, ${timeLabel(value)}`}
          accessibilityState={{ expanded: open }}
          onPress={() => setEditing(open ? null : edge)}
          style={({ pressed }) => [settingsRow, { borderBottomColor: theme.line }, pressed && styles.pressed]}>
          <ThemedText style={styles.rowTitle}>{title}</ThemedText>
          <ThemedText type="link">{timeLabel(value)}</ThemedText>
        </Pressable>
        {open ? (
          <View style={styles.times}>
            {HALF_HOURS.map((time) => {
              const selected = time === value;
              // Başlangıç ile bitiş aynı olamaz
              const disabled = time === other;
              return (
                <Pressable
                  key={time}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, disabled }}
                  disabled={disabled}
                  onPress={() => selectTime(edge, time)}
                  style={({ pressed }) => [
                    styles.time,
                    { borderColor: selected ? theme.accentFill : theme.line },
                    selected && { backgroundColor: theme.accentFill },
                    pressed && styles.pressed,
                    disabled && styles.disabled,
                  ]}>
                  <ThemedText type="small" themeColor={selected ? 'onAccent' : 'text'}>
                    {timeLabel(time)}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  }

  const errorText = (
    <ThemedText type="small" themeColor="danger" style={styles.note}>
      {SAVE_ERROR}
    </ThemedText>
  );

  return (
    <ScrollView
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic">
      {permission === 'granted' ? (
        <ThemedText themeColor="textSecondary">Telefon bildirimleri açık</ThemedText>
      ) : permission ? (
        <View>
          <View style={[settingsRow, { borderBottomColor: theme.line }]}>
            <ThemedText style={styles.rowTitle}>Telefon bildirimleri kapalı</ThemedText>
            <TextButton title="Aç" onPress={turnOnNotifications} style={styles.turnOn} />
          </View>
          <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
            Bildirimlerin yine de uygulamadaki Bildirim sekmesinde toplanır.
          </ThemedText>
        </View>
      ) : null}

      <SettingsSection title="Şehir haberleri">
        {profile.city_id === null ? (
          <LinkRow title="Önce şehrini seç" onPress={() => router.navigate('/sehir-sec')} />
        ) : (
          CITY_MODE_OPTIONS.map((option) => (
            <OptionRow
              key={option.value}
              title={option.label}
              selected={option.value === profile.city_mode}
              onPress={() => {
                if (option.value !== profile.city_mode) save('city', { city_mode: option.value });
              }}
            />
          ))
        )}
        {errorIn === 'city' ? errorText : null}
      </SettingsSection>

      <SettingsSection title="Sessiz saatler">
        <View style={[settingsRow, { borderBottomColor: theme.line }]}>
          <ThemedText style={styles.rowTitle}>Sessiz saatleri kullan</ThemedText>
          <Toggle
            accessibilityLabel="Sessiz saatleri kullan"
            value={quietEnabled}
            onValueChange={(value) => {
              setEditing(null);
              save('quiet', { quiet_hours_enabled: value });
            }}
          />
        </View>
        {quietEnabled ? (
          <>
            {timeRow('quiet_start', 'Başlangıç', quietStart, quietEnd)}
            {timeRow('quiet_end', 'Bitiş', quietEnd, quietStart)}
            <ThemedText type="small" themeColor="textSecondary" style={styles.note}>
              {quietRangeText(quietStart, quietEnd)}
            </ThemedText>
          </>
        ) : null}
        {errorIn === 'quiet' ? errorText : null}
      </SettingsSection>

      <SettingsSection title="Kelime ve site bildirimleri">
        <LinkRow title="Kelimeler" onPress={() => router.navigate('/kelimeler')} />
        <LinkRow title="Siteler" onPress={() => router.navigate('/siteler')} />
      </SettingsSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.four },
  rowTitle: { flex: 1, fontSize: 17, lineHeight: 23 },
  turnOn: { alignItems: 'flex-end' },
  note: { paddingTop: Spacing.two },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingVertical: Spacing.three },
  time: { minWidth: 56, minHeight: 44, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.4 },
});
