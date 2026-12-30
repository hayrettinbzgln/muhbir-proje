import AsyncStorage from '@react-native-async-storage/async-storage';

import { createOfflineCache } from '@/lib/offline-cache';

/**
 * İnternet yokken gösterilen son bilgiler: profil tercihleri ve haber listelerinin ilk sayfaları (telefonda, en çok 7 gün).
 * E-posta, token, şifre ve bildirim adresi BURAYA YAZILMAZ.
 */
export const offlineCache = createOfflineCache(AsyncStorage);
