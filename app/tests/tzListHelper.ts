import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Parse COMMON_TIMEZONES from the SettingsPage source — single source of truth.
const src = readFileSync(join(__dirname, '..', 'src', 'pages', 'SettingsPage.tsx'), 'utf8');
const match = src.match(/const COMMON_TIMEZONES = \[([\s\S]*?)\];/);
export const COMMON_TIMEZONES_SOURCE: string[] = match
  ? match[1].split("'").filter((x) => /[A-Za-z]/.test(x))
  : [];
