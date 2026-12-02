import { afterEach, describe, expect, it } from 'vitest';

import {
  extractWithFirecrawl,
  extractWithLlmScraper,
  ULTIMATE_WEB_SCRAPER_EVALUATION,
} from '../../netlify/functions-src/scraperAdapters';

describe('Server-side scraper adapters', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('reports Firecrawl as unconfigured when no API URL or key is set', async () => {
    delete process.env.FIRECRAWL_API_URL;
    delete process.env.FIRECRAWL_API_KEY;
    const res = await extractWithFirecrawl('https://example.org/course');
    expect(res.configured).toBe(false);
    expect(res.ok).toBe(false);
    expect(res.used).toBe('none');
  });

  it('extracts course outline via Firecrawl when configured', async () => {
    process.env.FIRECRAWL_API_URL = 'http://localhost:3002';
    const res = await extractWithFirecrawl('https://example.org/course', async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            markdown: '# Intro to Systems\n\n## Module 1: Basics\n- Lesson 1: Overview\n- Lesson 2: Lab\n',
            metadata: { title: 'Intro to Systems', siteName: 'Example Academy', language: 'en' },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    expect(res.configured).toBe(true);
    expect(res.ok).toBe(true);
    expect(res.used).toBe('firecrawl');
    expect(res.title).toBe('Intro to Systems');
    expect(res.modules).toContain('Module 1: Basics');
    expect(res.lessons).toContain('Lesson 1: Overview');
  });

  it('gates LLM Scraper strictly behind aiProcessingPermitted', async () => {
    process.env.LLM_SCRAPER_API_KEY = 'test-key';
    const blocked = await extractWithLlmScraper({
      url: 'https://example.org/course',
      content: 'Some content',
      aiProcessingPermitted: false,
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.used).toBe('none');

    const allowed = await extractWithLlmScraper(
      {
        url: 'https://example.org/course',
        content: 'Module 1: Basics',
        aiProcessingPermitted: true,
      },
      async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    title: 'Structured Course',
                    description: 'Course desc',
                    modules: ['Module 1: Basics'],
                    lessons: ['Lesson 1'],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    );
    expect(allowed.ok).toBe(true);
    expect(allowed.used).toBe('llm_scraper');
    expect(allowed.modules).toEqual(['Module 1: Basics']);
  });

  it('documents Ultimate Web Scraper evaluation decision as drop', () => {
    expect(ULTIMATE_WEB_SCRAPER_EVALUATION.decision).toBe('drop');
    expect(ULTIMATE_WEB_SCRAPER_EVALUATION.runtime).toBe('PHP');
  });
});
