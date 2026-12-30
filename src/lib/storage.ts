import { useEffect, useState } from 'react';

const PREFIX = 'kalba.';

/** Like useState, but the value survives page reloads via localStorage. */
export function usePersistentState<T>(key: string, initial: T, valid: (stored: unknown) => boolean) {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null');
      return valid(stored) ? (stored as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // Storage may be unavailable or full; the page still works.
    }
  }, [key, value]);
  return [value, setValue] as const;
}
