import AsyncStorage from '@react-native-async-storage/async-storage';

import { createAppClient } from '@/lib/supabase-client';

// Web'de SecureStore yok; sunucuda (statik üretim sırasında) window da yok.
const isSSR = typeof window === 'undefined';

const webStorage = {
  getItem: (key: string) => (isSSR ? null : AsyncStorage.getItem(key)),
  setItem: (key: string, value: string) => (isSSR ? undefined : AsyncStorage.setItem(key, value)),
  removeItem: (key: string) => (isSSR ? undefined : AsyncStorage.removeItem(key)),
};

export const { supabase, connection, readStoredSession } = createAppClient(webStorage);
