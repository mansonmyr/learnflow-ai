/**
 * Provider recognition tests — pure local parsing, zero network activity.
 */
import { describe, expect, it, vi } from 'vitest';

import { recogniseCourseUrl } from '../src/domain/providerRecognition';

describe('recogniseCourseUrl — Udemy', () => {
  it('recognises a standard course URL and extracts the slug id', () => {
    const result = recogniseCourseUrl(
      'https://www.udemy.com/course/ultimate-data-analyst-bootcamp/?utm_source=x',
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.provider).toBe('udemy');
      expect(result.providerLabel).toBe('Udemy');
      expect(result.courseId).toBe('ultimate-data-analyst-bootcamp');
      expect(result.suggestedTitle).toBe('Ultimate Data Analyst Bootcamp');
      expect(result.url).toBe('https://www.udemy.com/course/ultimate-data-analyst-bootcamp/');
    }
  });

  it('recognises udemy.com without www', () => {
    const result = recogniseCourseUrl('https://udemy.com/course/java-basics/');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.courseId).toBe('java-basics');
  });

  it('treats non-course Udemy paths as recognised but without an id', () => {
    const result = recogniseCourseUrl('https://www.udemy.com/user/somebody/');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.provider).toBe('udemy');
      expect(result.courseId).toBeNull();
      expect(result.suggestedTitle).toBeNull();
    }
  });
});

describe('recogniseCourseUrl — Coursera', () => {
  it('recognises a /learn/ course URL', () => {
    const result = recogniseCourseUrl(
      'https://www.coursera.org/learn/machine-learning?utm_campaign=y',
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.provider).toBe('coursera');
      expect(result.courseId).toBe('machine-learning');
      expect(result.suggestedTitle).toBe('Machine Learning');
    }
  });

  it('recognises coursera.org without www', () => {
    const result = recogniseCourseUrl('https://coursera.org/learn/python-data/');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.courseId).toBe('python-data');
  });
});

describe('recogniseCourseUrl — edX', () => {
  it('recognises a /course/ URL', () => {
    const result = recogniseCourseUrl('https://www.edx.org/course/introduction-to-computer-science/');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.provider).toBe('edx');
      expect(result.courseId).toBe('introduction-to-computer-science');
    }
  });
});

describe('recogniseCourseUrl — rejections', () => {
  it('invalid URL → invalid_url', () => {
    const result = recogniseCourseUrl('not a url');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.outcome).toBe('invalid_url');
      expect(result.message).toBe('Please enter a valid course URL.');
    }
  });

  it('non-http scheme → unsafe_url', () => {
    const result = recogniseCourseUrl('javascript:alert(1)');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.outcome).toBe('unsafe_url');
    const ftp = recogniseCourseUrl('ftp://udemy.com/course/x');
    expect(ftp.ok).toBe(false);
    if (!ftp.ok) expect(ftp.outcome).toBe('unsafe_url');
  });

  it('embedded credentials → unsafe_url', () => {
    const result = recogniseCourseUrl('https://user:pass@www.udemy.com/course/x/');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.outcome).toBe('unsafe_url');
  });

  it('unsupported provider → unsupported_provider with a non-dead-end message', () => {
    const result = recogniseCourseUrl('https://example.com/course/whatever/');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.outcome).toBe('unsupported_provider');
      expect(result.message).toContain('not currently supported');
      expect(result.message).toContain('save the link');
    }
  });

  it('lookalike domains are not recognised as the provider', () => {
    const result = recogniseCourseUrl('https://notudemy.com/course/x/');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.outcome).toBe('unsupported_provider');
    // Subdomain of another host containing the string is also unsupported
    const result2 = recogniseCourseUrl('https://udemy.com.example.net/course/x/');
    expect(result2.ok).toBe(false);
    if (!result2.ok) expect(result2.outcome).toBe('unsupported_provider');
  });
});

describe('recogniseCourseUrl — zero network activity', () => {
  it('never performs a fetch or XHR for recognised or rejected URLs', () => {
    const fetchSpy = vi.fn();
    const xhrSpy = vi.fn();
    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    const OrigXHR = globalThis.XMLHttpRequest;
    class XHRStub {
      open = xhrSpy;
      send = vi.fn();
    }
    globalThis.XMLHttpRequest = XHRStub as unknown as typeof XMLHttpRequest;
    try {
      for (const url of [
        'https://www.udemy.com/course/x/',
        'https://www.coursera.org/learn/y/',
        'https://www.edx.org/course/z/',
        'https://unknown.example.org/course/',
        'https://www.udemy.com/robots.txt',
      ]) {
        recogniseCourseUrl(url);
      }
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(xhrSpy).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = origFetch;
      globalThis.XMLHttpRequest = OrigXHR;
    }
  });
});
