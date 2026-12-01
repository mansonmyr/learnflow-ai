/**
 * Course Web Reader tests — SSRF guards, extraction, status classification.
 * All retrieval is mocked; no live provider is contacted.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  isSafePublicUrl,
  looksLikeSyllabus,
  readCoursePage,
  READER_MAX_BYTES,
} from '../src/services/courseUrlReader';

const HTML_WITH_JSONLD = `<!doctype html><html lang="en"><head>
<title>Intro to Data Analysis | Example University</title>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Course","name":"Intro to Data Analysis","description":"Learn to analyse data with spreadsheets and charts.","provider":{"name":"Example University"},"inLanguage":"en"}</script>
</head><body>
<h1>Intro to Data Analysis</h1>
<h2>Module 1: Spreadsheets and data cleaning</h2>
<h2>Module 2: Charts and visualisation</h2>
<h2>Module 3: Summary statistics</h2>
</body></html>`;

const HTML_MARKETING_ONLY = `<!doctype html><html lang="en"><head>
<title>Advanced Cloud Course | Example Academy</title>
<meta property="og:description" content="Become a cloud expert with our amazing course!">
</head><body><h1>Advanced Cloud Course</h1><h2>Why choose us</h2><h2>Testimonials</h2></body></html>`;

function mockFetchOnce(status: number, body: string, contentType = 'text/html') {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    new Response(body, {
      status,
      headers: { 'content-type': contentType },
    }) as unknown as Response,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('isSafePublicUrl — SSRF guards', () => {
  it('accepts a normal https URL', () => {
    expect(isSafePublicUrl('https://example.com/course/x').safe).toBe(true);
  });

  it('rejects non-http schemes', () => {
    expect(isSafePublicUrl('file:///etc/passwd').safe).toBe(false);
    expect(isSafePublicUrl('javascript:alert(1)').safe).toBe(false);
    expect(isSafePublicUrl('ftp://example.com').safe).toBe(false);
  });

  it('rejects embedded credentials', () => {
    expect(isSafePublicUrl('https://user:pass@example.com/').safe).toBe(false);
  });

  it('rejects localhost and loopback', () => {
    expect(isSafePublicUrl('http://localhost:8080/admin').safe).toBe(false);
    expect(isSafePublicUrl('http://127.0.0.1/').safe).toBe(false);
    expect(isSafePublicUrl('http://[::1]/').safe).toBe(false);
  });

  it('rejects private IPv4 ranges', () => {
    expect(isSafePublicUrl('http://10.0.0.5/').safe).toBe(false);
    expect(isSafePublicUrl('http://192.168.1.1/').safe).toBe(false);
    expect(isSafePublicUrl('http://172.16.0.9/').safe).toBe(false);
    expect(isSafePublicUrl('http://169.254.169.254/latest/meta-data').safe).toBe(false);
    expect(isSafePublicUrl('http://0.0.0.0/').safe).toBe(false);
  });

  it('rejects private IPv6 prefixes', () => {
    expect(isSafePublicUrl('http://[fc00::1]/').safe).toBe(false);
    expect(isSafePublicUrl('http://[fe80::1]/').safe).toBe(false);
  });

  it('rejects cloud metadata endpoints by hostname', () => {
    expect(isSafePublicUrl('http://metadata.google.internal/computeMetadata').safe).toBe(false);
  });

  it('accepts public domains (not fooled by lookalikes)', () => {
    expect(isSafePublicUrl('http://10.example.com/').safe).toBe(true);
    expect(isSafePublicUrl('http://192.168.example.com/').safe).toBe(true);
  });
});

describe('readCoursePage — local policy', () => {
  it('refuses to fetch Udemy/Coursera (policy hosts) and says so truthfully', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    const udemy = await readCoursePage('https://www.udemy.com/course/data-course/');
    const coursera = await readCoursePage('https://www.coursera.org/learn/ml-intro/');
    expect(spy).not.toHaveBeenCalled();
    expect(udemy.ok).toBe(false);
    if (!udemy.ok) {
      expect(udemy.status).toBe('retrieval_prohibited');
      expect(udemy.message).toContain('prohibits automated page retrieval');
    }
    expect(coursera.ok).toBe(false);
    if (!coursera.ok) expect(coursera.status).toBe('retrieval_prohibited');
  });

  it('invalid URLs are rejected before any request', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    const result = await readCoursePage('not a url');
    expect(spy).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('valid course URL');
  });

  it('private/loopback targets are rejected before any request', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    const result = await readCoursePage('http://localhost:9999/secret');
    expect(spy).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('private');
  });
});

describe('readCoursePage — retrieval statuses (mocked responses)', () => {
  it('403 → authentication_required with truthful message', async () => {
    mockFetchOnce(403, 'Forbidden');
    const result = await readCoursePage('https://blocked.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('authentication_required');
      expect(result.httpStatus).toBe(403);
      expect(result.message).toContain('403');
    }
  });

  it('401 → authentication_required', async () => {
    mockFetchOnce(401, 'Unauthorized');
    const result = await readCoursePage('https://login.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('authentication_required');
      expect(result.message).toContain('sign-in');
    }
  });

  it('429 → temporary_failure, not a policy claim', async () => {
    mockFetchOnce(429, 'rate limited');
    const result = await readCoursePage('https://busy.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('temporary_failure');
      expect(result.message).toContain('rate-limiting');
    }
  });

  it('500 → temporary_failure', async () => {
    mockFetchOnce(500, 'oops');
    const result = await readCoursePage('https://broken.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe('temporary_failure');
  });

  it('404 → page_inaccessible with HTTP status named', async () => {
    mockFetchOnce(404, 'gone');
    const result = await readCoursePage('https://gone.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('page_inaccessible');
      expect(result.httpStatus).toBe(404);
    }
  });

  it('network failure (fetch throws) → page_inaccessible with honest CORS wording', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const result = await readCoursePage('https://cors-blocked.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('page_inaccessible');
      expect(result.message).toContain('cross-origin');
    }
  });

  it('timeout (AbortError) → temporary_failure', async () => {
    const abortError = new DOMException('The operation was aborted.', 'AbortError');
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(abortError);
    const result = await readCoursePage('https://slow.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('temporary_failure');
      expect(result.message).toContain('too long');
    }
  });

  it('non-HTML content type → unsupported_content', async () => {
    mockFetchOnce(200, '{"json":true}', 'application/json');
    const result = await readCoursePage('https://api.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('unsupported_content');
      expect(result.message).toContain('did not return a web page');
    }
  });
});

describe('readCoursePage — successful extraction (mocked HTML)', () => {
  it('extracts JSON-LD Course data → retrieved_full with syllabus detected', async () => {
    mockFetchOnce(200, HTML_WITH_JSONLD);
    const result = await readCoursePage('https://www.example-university.edu/course/data-analysis');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.status).toBe('retrieved_full');
      expect(result.metadata.title).toBe('Intro to Data Analysis');
      expect(result.metadata.description).toContain('analyse data');
      expect(result.metadata.provider).toBe('Example University');
      expect(result.metadata.language).toBe('en');
      expect(result.metadata.hasStructuredData).toBe(true);
      expect(result.syllabusFound).toBe(true);
    }
  });

  it('marketing-only page → retrieved_metadata with an honest no-syllabus note', async () => {
    mockFetchOnce(200, HTML_MARKETING_ONLY);
    const result = await readCoursePage('https://www.example-academy.edu/course/cloud');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.status).toBe('retrieved_metadata');
      expect(result.metadata.title).toBe('Advanced Cloud Course');
      expect(result.metadata.description).toContain('cloud expert');
      expect(result.syllabusFound).toBe(false);
      expect(result.note).toContain('no syllabus outline was found');
    }
  });

  it('oversized responses are truncated at the reader cap without crashing', async () => {
    const huge = '<html><head><title>Big</title></head><body>' + 'x'.repeat(READER_MAX_BYTES + 100_000);
    mockFetchOnce(200, huge);
    const result = await readCoursePage('https://big.example.edu/course/x');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.metadata.title).toBe('Big');
  });

  it('response-size limit constant is 2 MB', async () => {
    expect(READER_MAX_BYTES).toBe(2_000_000);
  });
});

describe('looksLikeSyllabus — syllabus vs marketing distinction', () => {
  it('module/lesson/week vocabulary is a syllabus', () => {
    expect(looksLikeSyllabus(['Module 1: Basics', 'Week 2: Practice'])).toBe(true);
    expect(looksLikeSyllabus(['Lesson 1: Introduction'])).toBe(false); // < 2 matches
  });

  it('marketing headings are not a syllabus', () => {
    expect(looksLikeSyllabus(['Why choose us', 'Testimonials', 'Pricing'])).toBe(false);
  });
});
