import { useCallback, useEffect, useMemo, useRef } from 'react';

export type DebouncedCallback<TArgs extends unknown[]> = ((...args: TArgs) => void) & {
  cancel: () => void;
};

export function useDebouncedCallback<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void | Promise<void>,
  delay = 250
): DebouncedCallback<TArgs> {
  const fnRef = useRef(fn);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    fnRef.current = fn;
  });

  const cancel = useCallback(() => {
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  useEffect(() => () => {
    cancel();
  }, [cancel]);

  return useMemo(() => {
    const debounced = (...args: TArgs) => {
      cancel();
      timeoutRef.current = setTimeout(() => {
        timeoutRef.current = null;
        void fnRef.current(...args);
      }, delay);
    };
    debounced.cancel = cancel;
    return debounced as DebouncedCallback<TArgs>;
  }, [cancel, delay]);
}
