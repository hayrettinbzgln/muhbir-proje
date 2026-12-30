import { Image, type ImageStyle } from 'expo-image';
import { useState } from 'react';
import type { StyleProp } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

type ArticleImageProps = {
  url: string | null;
  style?: StyleProp<ImageStyle>;
  /** Görsel açılmadı */
  onMissing?: (url: string) => void;
};

/** Haberin görseli. Adres yoksa ya da açılmazsa hiç yer kaplamaz. */
export function ArticleImage({ url, style, onMissing }: ArticleImageProps) {
  const theme = useTheme();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!url || url === failedUrl) return null;
  return (
    <Image
      source={url}
      contentFit="cover"
      accessible={false}
      onError={() => {
        setFailedUrl(url);
        onMissing?.(url);
      }}
      style={[{ backgroundColor: theme.surface }, style]}
    />
  );
}
