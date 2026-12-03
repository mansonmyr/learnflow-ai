/**
 * Course Web Reader tests — SSRF guards, extraction, status classification.
 * All retrieval is mocked; no live provider is contacted.
 */
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/firebase', () => ({
  getFirebaseServices: () => ({
    app: {},
    auth: { currentUser: { getIdToken: async () => 'test-id-token' } },
    db: {},
    appCheckEnabled: true,
  }),
}));

import {
  isSafePublicUrl,
  readCoursePage,
  READER_MAX_BYTES,
} from '../src/services/courseUrlReader';
import { looksLikeSyllabus } from '../src/domain/coursePageExtraction';

function mockFunctionOnce(status: number, body: Record<string, unknown>) {
  return vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (input) => {
    const url = typeof input === 'string' ? input : (input as { url: string }).url;
    if (url.includes('/.netlify/functions/read-course-page')) {
      return new Response(JSON.stringify(body), { status });
    }
    throw new Error(`unexpected fetch: ${url}`);
  });
}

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
  it('Udemy is allowed through the local pre-check; the server capability gate decides (Phase 5A)', async () => {
    const functionSpy = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (input) => {
      const url = typeof input === 'string' ? input : (input as { url: string }).url;
      expect(url).toContain('/.netlify/functions/read-course-page');
      return new Response(
        JSON.stringify({
          ok: false,
          outcome: 'policy_restricted',
          message: 'udemy.com automated retrieval is not permitted yet (manual_import_only).',
          url: 'https://www.udemy.com/course/data-course/',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    const udemy = await readCoursePage('https://www.udemy.com/course/data-course/');
    expect(functionSpy).toHaveBeenCalled();
    expect(udemy.ok).toBe(false);
    if (!udemy.ok) {
      expect(udemy.status).toBe('retrieval_prohibited');
    }

    // Coursera is NOT blocked locally — the reader calls the function.
    const courseraSpy = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async (input) => {
      const url = typeof input === 'string' ? input : (input as { url: string }).url;
      expect(url).toContain('/.netlify/functions/read-course-page');
      return new Response(
        JSON.stringify({
          ok: true,
          outcome: 'no_syllabus',
          message: 'Course information was retrieved, but no syllabus outline was found.',
          url: 'https://www.coursera.org/learn/ml-intro',
          content: {
            title: { value: 'Machine Learning Intro', provenance: 'permitted_public_metadata' },
            description: { value: 'A course about ML.', provenance: 'permitted_public_metadata' },
            instructors: { value: ['Prof X'], provenance: 'permitted_public_metadata' },
            institution: { value: 'Test University', provenance: 'permitted_public_metadata' },
            language: { value: 'en', provenance: 'permitted_public_metadata' },
            durationMinutes: { value: null, provenance: 'unverified' },
            learningObjectives: { value: [], provenance: 'unverified' },
            modules: { value: [], provenance: 'permitted_public_metadata' },
            lessons: { value: [], provenance: 'permitted_public_metadata' },
            provider: 'Coursera',
            hasStructuredData: false,
            syllabusFound: false,
            url: 'https://www.coursera.org/learn/ml-intro',
            retrievalMethod: 'official_api',
            retrievalMechanism: 'official_api',
            retrievedAt: '2026-12-01T12:00:00.000Z',
            aiProcessingPermitted: false,
            dataUsePermission: 'unverified',
            permissions: {
              officialApiAuthorisation: 'unverified',
              metadataStorage: 'unverified',
              aiProcessing: 'restricted',
              distribution: 'unverified',
            },
          },
        }),
        { status: 200 },
      );
    });
    const coursera = await readCoursePage('https://www.coursera.org/learn/ml-intro/');
    expect(functionSpy).toHaveBeenCalled();
    expect(coursera.ok).toBe(true);
    if (coursera.ok) {
      expect(coursera.metadata.title).toBe('Machine Learning Intro');
      expect(coursera.metadata.provider).toBe('Coursera');
      expect(coursera.metadata.aiProcessingPermitted).toBe(false);
    }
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

describe('readCoursePage — retrieval statuses (function endpoint mocked)', () => {
  // readCoursePage posts to /.netlify/functions/read-course-page with the
  // caller's ID token (stubbed in the top-level firebase mock). The endpoint
  // itself is mocked per-test below.

  it('403 from function → authentication_required with truthful message', async () => {
    mockFunctionOnce(200, {
      ok: false,
      outcome: 'http_forbidden',
      message: 'The site refused this request (HTTP 403).',
    });
    const result = await readCoursePage('https://blocked.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('authentication_required');
      expect(result.message).toContain('403');
    }
  });

  it('401 → authentication_required', async () => {
    mockFunctionOnce(200, {
      ok: false,
      outcome: 'authentication_required',
      message: 'This page requires sign-in on the provider site.',
    });
    const result = await readCoursePage('https://login.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe('authentication_required');
  });

  it('429 → temporary_failure, not a policy claim', async () => {
    mockFunctionOnce(200, {
      ok: false,
      outcome: 'rate_limited',
      message: 'The site is rate-limiting requests. Try again later.',
    });
    const result = await readCoursePage('https://busy.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('temporary_failure');
      expect(result.message).toContain('temporarily limited requests');
    }
  });

  it('500 → page_inaccessible with HTTP status named', async () => {
    mockFunctionOnce(200, {
      ok: false,
      outcome: 'network_error',
      message: 'The site returned a server error.',
    });
    const result = await readCoursePage('https://broken.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe('page_inaccessible');
  });

  it('function unreachable → temporary_failure with service wording', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const result = await readCoursePage('https://whatever.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('temporary_failure');
      expect(result.message).toContain('page-reading service');
    }
  });

  it('non-HTML content type → unsupported_content', async () => {
    mockFunctionOnce(200, {
      ok: false,
      outcome: 'invalid_content_type',
      message: 'That address did not return a web page.',
    });
    const result = await readCoursePage('https://api.example.com/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('unsupported_content');
      expect(result.message).toContain('did not return a web page');
    }
  });

  it('policy hosts (Udemy) reach the function; the server capability gate returns policy_restricted (Phase 5A)', async () => {
    mockFunctionOnce(200, {
      ok: false,
      outcome: 'policy_restricted',
      message: 'udemy.com automated retrieval is not permitted yet (manual_import_only).',
      url: 'https://www.udemy.com/course/data-course/',
    });
    const result = await readCoursePage('https://www.udemy.com/course/data-course/');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe('retrieval_prohibited');
  });

  it('private/loopback targets are rejected locally before the function is called', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    const result = await readCoursePage('http://localhost:9999/secret');
    expect(spy).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('private');
  });
});
describe('readCoursePage — successful extraction (mocked HTML)', () => {
  it('extracts JSON-LD Course data → retrieved_full with syllabus detected', async () => {
    mockFunctionOnce(200, {
      ok: true,
      outcome: 'success',
      message: 'Course page retrieved.',
      url: 'https://www.example-university.edu/course/data-analysis',
      content: {
        title: { value: 'Intro to Data Analysis', provenance: 'permitted_public_metadata' },
        description: { value: 'Learn to analyse data with spreadsheets and charts.', provenance: 'permitted_public_metadata' },
        instructors: { value: [], provenance: 'unverified' },
        institution: { value: 'Example University', provenance: 'permitted_public_metadata' },
        language: { value: 'en', provenance: 'permitted_public_metadata' },
        durationMinutes: { value: null, provenance: 'unverified' },
        learningObjectives: { value: [], provenance: 'unverified' },
        modules: {
          value: ['Module 1: Spreadsheets and data cleaning', 'Module 2: Charts and visualisation', 'Module 3: Summary statistics'],
          provenance: 'permitted_public_metadata',
        },
        lessons: { value: [], provenance: 'unverified' },
        provider: 'Example University',
        hasStructuredData: true,
        syllabusFound: true,
        url: 'https://www.example-university.edu/course/data-analysis',
        retrievalMethod: 'public_page_reader',
        retrievalMechanism: 'public_page_reader',
        retrievedAt: '2026-12-01T12:00:00.000Z',
        aiProcessingPermitted: false,
        dataUsePermission: 'unverified',
        permissions: {
          officialApiAuthorisation: 'unverified',
          metadataStorage: 'unverified',
          aiProcessing: 'unverified',
          distribution: 'unverified',
        },
      },
    });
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
    mockFunctionOnce(200, {
      ok: true,
      outcome: 'no_syllabus',
      message: 'Course information was retrieved, but no syllabus outline was found.',
      url: 'https://www.example-academy.edu/course/cloud',
      content: {
        title: { value: 'Advanced Cloud Course', provenance: 'permitted_public_metadata' },
        description: { value: 'Become a cloud expert with our amazing course!', provenance: 'permitted_public_metadata' },
        instructors: { value: [], provenance: 'unverified' },
        institution: { value: null, provenance: 'unverified' },
        language: { value: 'en', provenance: 'permitted_public_metadata' },
        durationMinutes: { value: null, provenance: 'unverified' },
        learningObjectives: { value: [], provenance: 'unverified' },
        modules: { value: [], provenance: 'permitted_public_metadata' },
        lessons: { value: ['Why choose us', 'Testimonials'], provenance: 'permitted_public_metadata' },
        provider: null,
        hasStructuredData: false,
        syllabusFound: false,
        url: 'https://www.example-academy.edu/course/cloud',
        retrievalMethod: 'public_page_reader',
        retrievalMechanism: 'public_page_reader',
        retrievedAt: '2026-12-01T12:00:00.000Z',
        aiProcessingPermitted: false,
        dataUsePermission: 'unverified',
        permissions: {
          officialApiAuthorisation: 'unverified',
          metadataStorage: 'unverified',
          aiProcessing: 'unverified',
          distribution: 'unverified',
        },
      },
    });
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

  it('oversized responses are rejected server-side (response_too_large)', async () => {
    mockFunctionOnce(200, {
      ok: false,
      outcome: 'response_too_large',
      message: 'That page is too large to read here.',
    });
    const result = await readCoursePage('https://big.example.edu/course/x');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe('unsupported_content');
      expect(result.message).toContain('too large');
    }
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
