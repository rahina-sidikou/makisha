import { useEffect, useState } from "react";

interface Loaded<T, A> {
  arg: A;
  data: T | null;
  failed: boolean;
}

/**
 * Lit des données distantes, puis les relit à la demande (`reload`).
 * `load` doit être une fonction stable, définie hors du composant.
 */
export function useRemoteData<T, A>(load: (arg: A) => Promise<T>, arg: A) {
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState<Loaded<T, A> | null>(null);

  useEffect(() => {
    let cancelled = false;

    load(arg).then(
      (data) => {
        if (!cancelled) setLoaded({ arg, data, failed: false });
      },
      () => {
        if (!cancelled) setLoaded({ arg, data: null, failed: true });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [load, arg, version]);

  // Un résultat obtenu pour un autre argument ne compte pas.
  const current = loaded && Object.is(loaded.arg, arg) ? loaded : null;

  return {
    data: current?.data ?? null,
    failed: current?.failed ?? false,
    loading: current === null,
    reload: () => setVersion((value) => value + 1),
  };
}
