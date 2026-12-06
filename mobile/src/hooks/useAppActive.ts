import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** true quand l'application est au premier plan. */
export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', state =>
      setActive(state === 'active'),
    );
    return () => sub.remove();
  }, []);
  return active;
}
