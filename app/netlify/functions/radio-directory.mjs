const MIRRORS = [
  'https://all.api.radio-browser.info',
  'https://de1.api.radio-browser.info',
  'https://nl1.api.radio-browser.info',
];

const json = (statusCode, body, cache = 'no-store') => ({
  statusCode,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
  },
  body: JSON.stringify(body),
});

function routeFor(params) {
  const action = params.action;
  if (action === 'search') {
    const url = new URLSearchParams({
      hidebroken: 'true',
      is_https: 'true',
      limit: String(Math.min(100, Math.max(1, Number(params.limit) || 60))),
      offset: String(Math.max(0, Math.min(100000, Number(params.offset) || 0))),
      order: 'votes',
      reverse: 'true',
    });
    if (params.name) url.set('name', params.name.slice(0, 100));
    if (params.tag) url.set('tag', params.tag.slice(0, 80));
    if (/^[A-Z]{2}$/i.test(params.countrycode ?? '')) url.set('countrycode', params.countrycode);
    return `/json/stations/search?${url}`;
  }
  if (action === 'tags') return '/json/tags?order=stationcount&reverse=true&limit=300';
  if (action === 'countries') return '/json/countrycodes?order=name&limit=300';
  if (action === 'favorites') {
    const uuids = String(params.uuids ?? '').split(',').filter((uuid) => /^[\da-f-]{36}$/i.test(uuid)).slice(0, 100);
    if (!uuids.length) return null;
    return `/json/stations/byuuid?uuids=${encodeURIComponent(uuids.join(','))}`;
  }
  if (action === 'click' && /^[\da-f-]{36}$/i.test(params.stationuuid ?? '')) {
    return `/json/url/${params.stationuuid}`;
  }
  return undefined;
}

export const handler = async (event) => {
  if (event.httpMethod !== 'GET') return json(405, { error: 'Only GET is supported.' });
  const params = event.queryStringParameters ?? {};
  const path = routeFor(params);
  if (path === undefined) return json(400, { error: 'Unsupported station directory request.' });
  if (path === null) return json(200, []);

  for (const mirror of MIRRORS) {
    try {
      const response = await fetch(`${mirror}${path}`, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'MINUORA/1.0 (Focus Mode internet radio)',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) continue;
      const payload = await response.json();
      return json(200, payload, params.action === 'click' ? 'no-store' : 'public, max-age=120, stale-while-revalidate=300');
    } catch {
      // Try the next Radio Browser mirror.
    }
  }
  return json(503, { error: 'The station directory is temporarily unavailable. Please try again.' });
};
