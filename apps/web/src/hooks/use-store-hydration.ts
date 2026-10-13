"use client";

import { useEffect, useState } from "react";

export interface PersistStoreTarget {
  persist: {
    hasHydrated: () => boolean;
    onHydrate: (fn: () => void) => () => void;
    onFinishHydration: (fn: () => void) => () => void;
  };
}

/**
 * Standardised hook to track Zustand hydration state across SSR / CSR boundaries.
 * Prevents hydration mismatch bugs without duplicating boilerplate per tool page.
 */
export function useStoreHydration(storeWithPersist: PersistStoreTarget): boolean {
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(storeWithPersist.persist.hasHydrated());

    const unsubStart = storeWithPersist.persist.onHydrate(() => {
      setHydrated(false);
    });
    const unsubFinish = storeWithPersist.persist.onFinishHydration(() => {
      setHydrated(true);
    });

    return () => {
      unsubStart();
      unsubFinish();
    };
  }, [storeWithPersist]);

  return hydrated;
}
