'use client';

import * as React from 'react';

export function useVisiblePolling(callback: () => void, intervalMs: number) {
  const callbackRef = React.useRef(callback);
  React.useEffect(() => { callbackRef.current = callback; }, [callback]);

  React.useEffect(() => {
    let timer: number | undefined;
    const syncTimer = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
      if (document.visibilityState === 'visible') {
        timer = window.setInterval(() => callbackRef.current(), intervalMs);
      }
    };
    document.addEventListener('visibilitychange', syncTimer);
    syncTimer();
    return () => {
      document.removeEventListener('visibilitychange', syncTimer);
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [intervalMs]);
}
