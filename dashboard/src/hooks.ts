import { useCallback, useEffect, useState } from "react";

export interface Loaded<T> {
  data: T | undefined;
  error: string | undefined;
  reload: () => void;
}

export function useLoader<T>(
  load: () => Promise<T>,
  pollWhile: (data: T) => boolean = () => false,
  intervalMs = 2000,
): Loaded<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string>();

  const reload = useCallback(() => {
    load().then(
      (value) => {
        setData(value);
        setError(undefined);
      },
      (reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason));
      },
    );
  }, [load]);

  useEffect(reload, [reload]);

  const polling = data !== undefined && pollWhile(data);
  useEffect(() => {
    if (!polling) return;
    const timer = setInterval(reload, intervalMs);
    return () => {
      clearInterval(timer);
    };
  }, [polling, reload, intervalMs]);

  return { data, error, reload };
}

export function useHash(): string {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => {
      setHash(window.location.hash);
    };
    window.addEventListener("hashchange", onChange);
    return () => {
      window.removeEventListener("hashchange", onChange);
    };
  }, []);
  return hash;
}
