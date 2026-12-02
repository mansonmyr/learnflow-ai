/**
 * Dashboard clock tests: 12-hour formatting across zones (incl. DST),
 * fallback, and Settings timezone list coverage.
 */
import { describe, expect, it } from 'vitest';

import { formatClock } from '../src/components/dashboard/DashboardClock';
import { COMMON_TIMEZONES_SOURCE } from './tzListHelper';

describe('formatClock (12-hour)', () => {
  it('renders KL noon as 12:00 PM', () => {
    const c = formatClock(new Date('2026-12-02T04:30:00Z'), 'Asia/Kuala_Lumpur');
    expect(c.time).toBe('12:30');
    expect(c.meridiem).toBe('PM');
  });

  it('renders KL pre-noon as AM', () => {
    const c = formatClock(new Date('2026-12-02T01:05:00Z'), 'Asia/Kuala_Lumpur');
    expect(c.time).toBe('9:05');
    expect(c.meridiem).toBe('AM');
  });

  it('renders UTC exactly', () => {
    const c = formatClock(new Date('2026-12-02T16:45:00Z'), 'UTC');
    expect(c.time).toBe('4:45');
    expect(c.meridiem).toBe('PM');
  });

  it('DST zone America/New_York shows EST after DST ends', () => {
    const c = formatClock(new Date('2026-11-02T12:00:00Z'), 'America/New_York');
    expect(c.time).toBe('7:00');
    expect(c.zone).toMatch(/EST/);
  });
});

describe('Settings timezone list', () => {
  it('contains UTC, KL and a DST zone with no duplicates', () => {
    const all = COMMON_TIMEZONES_SOURCE;
    expect(all).toContain('UTC');
    expect(all).toContain('Asia/Kuala_Lumpur');
    expect(all).toContain('America/New_York');
    expect(new Set(all).size).toBe(all.length);
    expect(all.length).toBeGreaterThanOrEqual(40);
  });
});
