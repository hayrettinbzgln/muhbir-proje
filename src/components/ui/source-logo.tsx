import { Image } from 'expo-image';
import { useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { font } from '@/constants/fonts';
import { LogoColors } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { initials, logoUrls, type LogoSite } from '@/lib/logo-rules';
import { useArticleSite } from '@/lib/site-directory';

// Açılmayan simge adresleri: oturum boyunca yeniden denenmez
let failedUrls: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getFailedUrls = () => failedUrls;

function markFailed(url: string) {
  if (failedUrls.has(url)) return;
  failedUrls = new Set(failedUrls).add(url);
  for (const listener of listeners) listener();
}

type SourceLogoProps = { name: string; site: Pick<LogoSite, 'site_url' | 'icon_url'> | null; size: number };

/** Sitenin simgesi: köşeli beyaz kutu. Sıra: kayıtlı simge → sitenin kendi dosyası → baş harfler. */
export function SourceLogo({ name, site, size }: SourceLogoProps) {
  const theme = useTheme();
  const failed = useSyncExternalStore(subscribe, getFailedUrls, getFailedUrls);
  const url = logoUrls(site).find((candidate) => !failed.has(candidate));

  return (
    // Yanında hep sitenin adı yazar; ekran okuyucu ikinci kez okumasın
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.box, { width: size, height: size, borderColor: theme.line }]}>
      {url ? (
        <Image
          key={url}
          source={url}
          contentFit="contain"
          cachePolicy="memory-disk"
          accessible={false}
          onError={() => markFailed(url)}
          style={styles.image}
        />
      ) : (
        <Text allowFontScaling={false} style={[styles.initials, font('bold'), { fontSize: Math.round(size * 0.4) }]}>
          {initials(name)}
        </Text>
      )}
    </View>
  );
}

/** Haber kartındaki simge: site, kaynak adından ya da haberin adresinden bulunur. */
export function ArticleLogo({ name, url, size }: { name: string; url: string; size: number }) {
  return <SourceLogo name={name || url.replace(/^https?:\/\/(www\.)?/i, '')} site={useArticleSite(name, url)} size={size} />;
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: LogoColors.background,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  initials: { color: LogoColors.text },
});
