import { Tabs } from 'expo-router/js-tabs';
import { useEffect } from 'react';

import { FloatingTabBar } from '@/components/ui/floating-tab-bar';
import { useLoadNotifications } from '@/lib/notification-store';
import { startSavedStore } from '@/lib/saved-store';
import { useLoadSiteDirectory } from '@/lib/site-directory';
import { useAuth } from '@/providers/auth-provider';

export default function TabsLayout() {
  // Haber kartlarındaki site simgeleri
  useLoadSiteDirectory();
  // Alt menüdeki okunmamış sayısı ve Bildirimler listesi
  useLoadNotifications();
  // Haber kartlarındaki kaydet işaretleri ve Kayıtlı sekmesi
  const userId = useAuth().session?.user.id;
  useEffect(() => {
    if (userId) startSavedStore(userId);
  }, [userId]);

  return (
    <Tabs tabBar={(props) => <FloatingTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: 'Bugün' }} />
      <Tabs.Screen name="takip" options={{ title: 'Takip' }} />
      <Tabs.Screen name="bildirimler" options={{ title: 'Bildirim' }} />
      <Tabs.Screen name="kaydedilenler" options={{ title: 'Kayıtlı' }} />
      <Tabs.Screen name="profil" options={{ title: 'Profil' }} />
    </Tabs>
  );
}
