import { useLayoutEffect } from 'react';

import { toThemeChoice } from '@/lib/settings-rules';
import { applyTheme, clearCachedTheme, readCachedTheme, useAppliedThemeUser, writeCachedTheme } from '@/lib/theme-store';
import { useAuth } from '@/providers/auth-provider';

/**
 * Temayı oturuma ve profile bağlar. Profil gelene kadar telefonda saklanan tema, gelince sunucudaki uygulanır;
 * oturum kapanınca sistem temasına dönülür ve saklanan silinir.
 * @returns ekran çizilebilir mi (bu kullanıcının teması uygulandı mı)
 */
export function useThemeSync(): boolean {
  const { session, profile, loading } = useAuth();
  const userId = session?.user.id ?? null;
  const theme = profile ? toThemeChoice(profile.theme) : null;
  // Oturum henüz telefondan okunmadı: çıkış yapılmış sanılmasın
  const sessionUnknown = loading && userId === null;
  const appliedUserId = useAppliedThemeUser();

  // Layout effect: ekran yanlış temayla bir an bile görünmesin
  useLayoutEffect(() => {
    if (sessionUnknown) return;
    if (userId === null) {
      applyTheme(null, 'system');
      clearCachedTheme();
      return;
    }
    if (theme !== null) {
      applyTheme(userId, theme);
      writeCachedTheme(userId, theme);
      return;
    }
    let cancelled = false;
    readCachedTheme(userId).then((cached) => {
      if (!cancelled) applyTheme(userId, cached);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionUnknown, userId, theme]);

  return userId === null || appliedUserId === userId;
}
