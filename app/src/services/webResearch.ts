/**
 * Web Research client — calls the server-side `web-research` Netlify
 * function (Firecrawl Search / Scrape / Crawl) with the caller's Firebase
 * ID token + App Check token, mirroring courseUrlReader's transport.
 *
 * The browser never talks to Firecrawl directly: the API key stays
 * server-side, and every URL passes the function's SSRF + provider-policy
 * gates before any request is made.
 */

export type ResearchTool = 'web_search' | 'fetch_webpage' | 'crawl_website';

export interface ResearchSource {
  url: string;
  title: string | null;
  description: string | null;
  excerpt: string | null;
  domain: string;
}

export interface SearchResult {
  ok: true;
  sources: ResearchSource[];
  resultCount: number;
}

export interface FetchedPage {
  ok: true;
  url: string;
  requestedUrl: string;
  title: string | null;
  httpStatus: number;
  format: 'markdown' | 'html';
  content: string;
  retrievedAt: string;
}

export interface CrawlResult {
  ok: true;
  startUrl: string;
  pageLimit: number;
  depthLimit: number;
  pagesRetrieved: number;
  pages: { url: string; title: string | null; httpStatus: number | null; contentPreview: string | null }[];
  retrievedAt: string;
}

export type ToolResult =
  | ({ tool: ResearchTool } & (SearchResult | FetchedPage | CrawlResult))
  | {
      tool: ResearchTool;
      ok: false;
      reason:
        | 'not_configured'
        | 'invalid_request'
        | 'policy_restricted'
        | 'rate_limited'
        | 'auth_failed'
        | 'api_error'
        | 'timeout'
        | 'network_error'
        | 'authentication_required'
        | 'http_error'
        | 'empty_content'
        | 'response_too_large'
        | 'unauthorized'
        | 'appcheck_failed'
        | 'server_misconfigured';
      message: string;
    };

export const RESEARCH_TIMEOUT_MS = 90_000;

/** Call one research tool on the server. */
export async function callResearchTool(
  tool: ResearchTool,
  input: Record<string, unknown>,
  onStage?: (stage: string) => void,
): Promise<ToolResult> {
  onStage?.('Preparing research request…');

  const { getFirebaseServices } = await import('../lib/firebase');
  const { auth, appCheck, appCheckEnabled } = getFirebaseServices();
  if (!auth.currentUser) {
    return { tool, ok: false, reason: 'unauthorized', message: 'Sign in to use web research.' };
  }
  const idToken = await auth.currentUser.getIdToken();

  let appCheckToken = '';
  if (appCheckEnabled && appCheck) {
    try {
      const { getToken } = await import('firebase/app-check');
      const { token } = await getToken(appCheck);
      appCheckToken = token;
    } catch {
      return {
        tool,
        ok: false,
        reason: 'appcheck_failed',
        message: 'App Check attestation could not be completed. Reload the page and try again.',
      };
    }
    if (!appCheckToken) {
      return { tool, ok: false, reason: 'appcheck_failed', message: 'App Check was not ready. Try again shortly.' };
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
  if (appCheckToken) headers['X-Firebase-AppCheck'] = appCheckToken;

  onStage?.(
    tool === 'web_search'
      ? 'Searching permitted public sources…'
      : tool === 'fetch_webpage'
        ? 'Retrieving the page…'
        : 'Crawling within the approved limits…',
  );

  let response: Response;
  try {
    response = await fetch('/.netlify/functions/web-research', {
      method: 'POST',
      headers,
      body: JSON.stringify({ tool, input }),
      signal: AbortSignal.timeout(RESEARCH_TIMEOUT_MS),
    });
  } catch {
    return { tool, ok: false, reason: 'network_error', message: 'Could not reach the research service. Check your connection.' };
  }

  let payload: { ok?: boolean; reason?: string; message?: string } & Record<string, unknown>;
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { tool, ok: false, reason: 'api_error', message: `The research service returned an unreadable response (HTTP ${response.status}).` };
  }

  if (!payload.ok) {
    return {
      tool,
      ok: false,
      reason: (payload.reason as ToolResult extends { ok: false; reason: infer R } ? R : never) ?? 'api_error',
      message: payload.message ?? 'The research request failed.',
    };
  }
  return { tool, ...(payload as unknown as object) } as ToolResult;
}
