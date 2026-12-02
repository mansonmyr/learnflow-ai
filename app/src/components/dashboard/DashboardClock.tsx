/**
 * Dashboard clock — small real-time panel in 12-hour format that follows
 * the learner's configured study timezone (Settings → Scheduling & Timer
 * Preferences). The timezone selector lives in Settings, not here.
 */

import { useEffect, useMemo, useState } from 'react';

export interface ClockTime {
  time: string;
  meridiem: string;
  zone: string;
  date: string;
}

/** Format the current time (12-hour) in the given timezone. */
export function formatClock(now: Date, timezone: string): ClockTime {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const zone = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    timeZoneName: 'short',
  })
    .formatToParts(now)
    .find((p) => p.type === 'timeZoneName')?.value ?? timezone;
  const date = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(now);
  return {
    time: `${get('hour')}:${get('minute')}`,
    meridiem: get('dayPeriod').toUpperCase(),
    zone,
    date,
  };
}

export function DashboardClock({ timezone }: { timezone: string }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const clock = useMemo(() => formatClock(now, timezone), [now, timezone]);

  return (
    <div className="dashboard-clock" aria-label="Local time" role="timer">
      <span className="dashboard-clock-time">{clock.time}</span>
      <span className="dashboard-clock-meridiem">{clock.meridiem}</span>
      <span className="dashboard-clock-zone"> {clock.zone} · {clock.date}</span>
    </div>
  );
}
