import { describe, expect, it } from 'vitest';

describe('netlify function — live permitted-site retrieval (controlled smoke)', () => {
  it('retrieves a public Microsoft Learn page and extracts metadata', { timeout: 40_000 }, async () => {
    // Direct invocation of the function's fetch+extract internals via the
    // shared module against a genuinely public, CORS-irrelevant server fetch.
    const { extractPageContent, looksLikeSyllabus } = await import('../src/domain/coursePageExtraction');
    const response = await fetch('https://learn.microsoft.com/en-us/training/paths/get-started-with-artificial-intelligence-on-azure/', {
      headers: { 'User-Agent': 'LearnFlowAI/1.0 (course page reader)' },
    });
    console.log('MS Learn HTTP status:', response.status);
    expect(response.status).toBe(200);
    const html = await response.text();
    const extracted = extractPageContent(html);
    console.log('MS Learn title:', extracted.title);
    console.log('MS Learn description:', (extracted.description ?? '').slice(0, 100));
    console.log('MS Learn headings found:', extracted.headings.length);
    expect(extracted.title).toBeTruthy();
    expect(extracted.description).toBeTruthy();
  });

  it('reports transient upstream 503s honestly (observed on Gutenberg)', { timeout: 40_000 }, async () => {
    const response = await fetch('https://www.gutenberg.org/files/2701/2701-0.txt', {
      headers: { 'User-Agent': 'LearnFlowAI/1.0 (course page reader)' },
    });
    console.log('Gutenberg HTTP status:', response.status);
    // Gutenberg intermittently returns 503 to datacenter traffic. We record
    // the observed status rather than asserting a specific one.
    expect([200, 403, 429, 503]).toContain(response.status);
  });

  it('records Coursera server-side behaviour (policy still refuses retrieval)', { timeout: 40_000 }, async () => {
    // Observation only: the page may fetch fine server-side, but LearnFlow's
    // policy registry refuses Coursera retrieval regardless (documented ToS).
    const response = await fetch('https://www.coursera.org/learn/machine-learning', {
      headers: { 'User-Agent': 'LearnFlowAI/1.0 (course page reader)' },
    });
    console.log('Coursera HTTP status:', response.status);
    expect(response.status).toBeGreaterThan(0);
  });
});
