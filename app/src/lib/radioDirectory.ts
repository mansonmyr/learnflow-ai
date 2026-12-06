export interface RadioStation {
  stationuuid: string;
  name: string;
  url: string;
  url_resolved: string;
  homepage: string;
  favicon: string;
  tags: string;
  country: string;
  countrycode: string;
  language: string;
  codec: string;
  bitrate: number;
  lastcheckok: boolean | number;
  geo_lat: number | null;
  geo_long: number | null;
}

export interface RadioTag {
  name: string;
  stationcount: number;
}

export interface RadioCountry {
  name: string;
  stationcount: number;
}

function upstreamPath(query: URLSearchParams): string {
  const action = query.get('action');
  if (action === 'search') {
    const params = new URLSearchParams({ hidebroken: 'true', is_https: 'true', limit: query.get('limit') ?? '60', offset: query.get('offset') ?? '0', order: 'votes', reverse: 'true' });
    for (const key of ['name', 'tag', 'countrycode']) {
      const value = query.get(key);
      if (value) params.set(key, value);
    }
    return `/json/stations/search?${params}`;
  }
  if (action === 'tags') return '/json/tags?order=stationcount&reverse=true&limit=300';
  if (action === 'countries') return '/json/countrycodes?order=name&limit=300';
  if (action === 'favorites') return `/json/stations/byuuid?uuids=${encodeURIComponent(query.get('uuids') ?? '')}`;
  if (action === 'click') return `/json/url/${encodeURIComponent(query.get('stationuuid') ?? '')}`;
  return '';
}

async function directoryRequest<T>(query: URLSearchParams): Promise<T> {
  try {
    const response = await fetch(`/.netlify/functions/radio-directory?${query.toString()}`);
    if (response.ok) {
      const body = await response.json() as { error?: string };
      if (!body || typeof body !== 'object' || !('error' in body)) return body as T;
    }
  } catch {
    // Vite-only local development has no Netlify Functions host; use the public directory directly.
  }

  const path = upstreamPath(query);
  if (!path) throw new Error('Unsupported station directory request.');
  for (const host of ['https://all.api.radio-browser.info', 'https://de1.api.radio-browser.info', 'https://nl1.api.radio-browser.info']) {
    try {
      const response = await fetch(`${host}${path}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(9000) });
      if (response.ok) return await response.json() as T;
    } catch {
      // Try another public mirror.
    }
  }
  throw new Error('The station directory is temporarily unavailable. Please try again.');
}

export function searchRadioStations(filters: {
  name?: string;
  tag?: string;
  countrycode?: string;
  limit?: number;
  offset?: number;
}): Promise<RadioStation[]> {
  const query = new URLSearchParams({ action: 'search' });
  if (filters.name) query.set('name', filters.name);
  if (filters.tag) query.set('tag', filters.tag);
  if (filters.countrycode) query.set('countrycode', filters.countrycode);
  if (filters.limit) query.set('limit', String(filters.limit));
  if (filters.offset) query.set('offset', String(filters.offset));
  return directoryRequest<RadioStation[]>(query);
}

export function loadRadioTags(): Promise<RadioTag[]> {
  return directoryRequest<RadioTag[]>(new URLSearchParams({ action: 'tags' }));
}

export function loadRadioCountries(): Promise<RadioCountry[]> {
  return directoryRequest<RadioCountry[]>(new URLSearchParams({ action: 'countries' }));
}

export function loadFavoriteStations(uuids: string[]): Promise<RadioStation[]> {
  if (uuids.length === 0) return Promise.resolve([]);
  const query = new URLSearchParams({ action: 'favorites', uuids: uuids.slice(0, 100).join(',') });
  return directoryRequest<RadioStation[]>(query);
}

export async function countRadioPlay(stationuuid: string): Promise<void> {
  const query = new URLSearchParams({ action: 'click', stationuuid });
  await directoryRequest<{ ok: boolean }>(query);
}
