import { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { clearSourceNotice, getSourcesSnapshot, subscribeSources } from '@/lib/source-store';
import { useAuth } from '@/providers/auth-provider';

// Bilgi ekranda bu süre görünür; "Haberleri getiriliyor" sonucu gelene kadar kalır
const VISIBLE_MS = 5000;

const COLORS = { success: 'positive', info: 'textSecondary', error: 'danger' } as const;

type SourceNoticeTextProps = {
  style?: StyleProp<TextStyle>;
  /** true: ilk bilgiden sonra yeri (iki satır) boş kalır; peş peşe eklerken liste zıplamaz */
  keepSpace?: boolean;
};

/** Site eklemenin bilgisi: getiriliyor, kaç haber geldi, eklenemedi. Siteler, Takip ve Site ekle'de aynı yazı görünür. */
export function SourceNoticeText({ style, keepSpace = false }: SourceNoticeTextProps) {
  const { session } = useAuth();
  const state = useSyncExternalStore(subscribeSources, getSourcesSnapshot, getSourcesSnapshot);
  const notice = state.ownerId === (session?.user.id ?? null) ? state.notice : null;

  useEffect(() => {
    if (!notice || notice.pending) return;
    const timer = setTimeout(() => clearSourceNotice(notice.id), VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const [spaceKept, setSpaceKept] = useState(false);
  if (keepSpace && notice && !spaceKept) setSpaceKept(true);

  const text = notice ? (
    <ThemedText type="small" themeColor={COLORS[notice.kind]} accessibilityLiveRegion="polite" style={style}>
      {notice.message}
    </ThemedText>
  ) : null;
  return spaceKept ? <View style={styles.space}>{text}</View> : text;
}

const styles = StyleSheet.create({
  space: { minHeight: 40 },
});
