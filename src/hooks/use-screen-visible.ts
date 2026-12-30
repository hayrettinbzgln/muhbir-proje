import { useIsFocused } from 'expo-router/react-navigation';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Ekran önde ve uygulama açık mı */
export function useScreenVisible(): boolean {
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => listener.remove();
  }, []);
  return focused && active;
}
