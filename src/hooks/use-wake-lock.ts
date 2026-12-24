'use client';

import { useEffect } from 'react';

/** Keeps the screen on while mounted, where the browser allows it. */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let isOver = false;

    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      if (lock && !lock.released) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        // Unmounted, or asked twice, while the browser was deciding
        if (isOver || (lock && !lock.released)) await next.release();
        else lock = next;
      } catch {
        // Refused, or not supported: the game works without it
      }
    };

    void request();
    // The browser drops the lock whenever the page is hidden
    document.addEventListener('visibilitychange', request);
    return () => {
      isOver = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}
