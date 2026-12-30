// Kurulumu önceden bitirenlere bir kez açılan izin sayfası (NotificationGate açar).
import { useRouter } from 'expo-router';

import { PermissionPage } from '@/components/notifications/permission-page';

export default function BildirimIzniScreen() {
  const router = useRouter();
  return <PermissionPage onDone={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
}
