/**
 * Shared IANA timezone registry (UTC/Region/Country) — single source of
 * truth used by both the Settings selector and any timezone UI.
 */

export interface TimezoneOption {
  value: string;
  label: string;
}

export interface TimezoneGroup {
  region: string;
  zones: TimezoneOption[];
}

export const TIMEZONE_GROUPS: TimezoneGroup[] = [
  {
    region: 'UTC',
    zones: [{ value: 'UTC', label: 'UTC (Coordinated Universal Time)' }],
  },
  {
    region: 'Asia',
    zones: [
      { value: 'Asia/Kuala_Lumpur', label: 'Malaysia — Kuala Lumpur' },
      { value: 'Asia/Singapore', label: 'Singapore' },
      { value: 'Asia/Jakarta', label: 'Indonesia — Jakarta' },
      { value: 'Asia/Manila', label: 'Philippines — Manila' },
      { value: 'Asia/Bangkok', label: 'Thailand — Bangkok' },
      { value: 'Asia/Hong_Kong', label: 'Hong Kong' },
      { value: 'Asia/Taipei', label: 'Taiwan — Taipei' },
      { value: 'Asia/Tokyo', label: 'Japan — Tokyo' },
      { value: 'Asia/Seoul', label: 'South Korea — Seoul' },
      { value: 'Asia/Shanghai', label: 'China — Shanghai' },
      { value: 'Asia/Kolkata', label: 'India — Kolkata' },
      { value: 'Asia/Karachi', label: 'Pakistan — Karachi' },
      { value: 'Asia/Dubai', label: 'UAE — Dubai' },
      { value: 'Asia/Riyadh', label: 'Saudi Arabia — Riyadh' },
    ],
  },
  {
    region: 'Europe',
    zones: [
      { value: 'Europe/London', label: 'United Kingdom — London' },
      { value: 'Europe/Dublin', label: 'Ireland — Dublin' },
      { value: 'Europe/Paris', label: 'France — Paris' },
      { value: 'Europe/Berlin', label: 'Germany — Berlin' },
      { value: 'Europe/Madrid', label: 'Spain — Madrid' },
      { value: 'Europe/Rome', label: 'Italy — Rome' },
      { value: 'Europe/Amsterdam', label: 'Netherlands — Amsterdam' },
      { value: 'Europe/Stockholm', label: 'Sweden — Stockholm' },
      { value: 'Europe/Warsaw', label: 'Poland — Warsaw' },
      { value: 'Europe/Istanbul', label: 'Türkiye — Istanbul' },
      { value: 'Europe/Moscow', label: 'Russia — Moscow' },
    ],
  },
  {
    region: 'Americas',
    zones: [
      { value: 'America/New_York', label: 'USA — New York' },
      { value: 'America/Chicago', label: 'USA — Chicago' },
      { value: 'America/Denver', label: 'USA — Denver' },
      { value: 'America/Los_Angeles', label: 'USA — Los Angeles' },
      { value: 'America/Anchorage', label: 'USA — Anchorage' },
      { value: 'America/Sao_Paulo', label: 'Brazil — São Paulo' },
      { value: 'America/Argentina/Buenos_Aires', label: 'Argentina — Buenos Aires' },
      { value: 'America/Mexico_City', label: 'Mexico — Mexico City' },
      { value: 'America/Toronto', label: 'Canada — Toronto' },
      { value: 'America/Vancouver', label: 'Canada — Vancouver' },
    ],
  },
  {
    region: 'Oceania',
    zones: [
      { value: 'Australia/Sydney', label: 'Australia — Sydney' },
      { value: 'Australia/Melbourne', label: 'Australia — Melbourne' },
      { value: 'Australia/Perth', label: 'Australia — Perth' },
      { value: 'Pacific/Auckland', label: 'New Zealand — Auckland' },
    ],
  },
  {
    region: 'Africa',
    zones: [
      { value: 'Africa/Cairo', label: 'Egypt — Cairo' },
      { value: 'Africa/Lagos', label: 'Nigeria — Lagos' },
      { value: 'Africa/Johannesburg', label: 'South Africa — Johannesburg' },
      { value: 'Africa/Nairobi', label: 'Kenya — Nairobi' },
    ],
  },
];

/** Flat list of every zone value (no duplicates). */
export const ALL_TIMEZONES: string[] = TIMEZONE_GROUPS.flatMap((g) =>
  g.zones.map((z) => z.value),
);

export function isValidTimezoneOption(tz: string): boolean {
  return ALL_TIMEZONES.includes(tz);
}
