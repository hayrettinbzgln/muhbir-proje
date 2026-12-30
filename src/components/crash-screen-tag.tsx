import { useSegments } from 'expo-router';
import { useEffect, useState } from 'react';

import { setCrashScreen } from '@/lib/crash-reports';
import { screenPattern } from '@/lib/crash-scrub';

/**
 * Hata bildirimine açık ekranın kalıp adını yazar ("site/[id]"; adresteki değerler yazılmaz). Bir şey çizmez.
 * frozen: ilk ad kalır. Hata ekranı açılınca gezinme sıfırlanır ve ad açılış ekranına döner; hatanın çıktığı ekran o değildir.
 */
export function CrashScreenTag({ frozen = false }: { frozen?: boolean }) {
  const current = screenPattern(useSegments());
  const [first] = useState(current);
  const screen = frozen ? first : current;
  useEffect(() => setCrashScreen(screen), [screen]);
  return null;
}
