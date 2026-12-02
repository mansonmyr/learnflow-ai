/**
 * OfflineIndicator — visible online/offline state (Phase 5D D1).
 * Shows a non-blocking banner when the browser goes offline; hides on
 * reconnect. Pure display: it never claims data is synced.
 */
import { useEffect, useState } from 'react';

export function OfflineIndicator() {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  if (online) return null;
  return (
    <div className="offline-banner" role="status" aria-live="polite">
      You're offline — LearnFlow keeps your current screen, and pending
      changes stay on this device until the connection returns.
    </div>
  );
}
