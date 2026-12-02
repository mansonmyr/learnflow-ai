/**
 * Web research orchestration — stubbed-model tests. Verifies bounded tool
 * loops, citation re-anchoring, snippet→retrieved promotion, and the
 * failure paths (no tool call + invalid JSON, step exhaustion).
 */
import { describe, expect, it, vi } from 'vitest';

import { runWebResearch, MAX_TOOL_ROUNDS, type ResearchGeminiModel } from '../../src/services/webResearchOrchestrator';
import { AiError } from '../../src/services/aiErrors';

// Stub the transport: every search returns two sources; every fetch returns a page.
vi.mock('../src/services/webResearch', () => ({
  callResearchTool: vi.fn(async (tool: string, input: Record<string, unknown>) => {
    if (tool === 'web_search') {
      return {
        tool,
        ok: true,
        sources: [
          { url: 'https://a.example.org/course', title: 'Course A', description: 'desc', excerpt: null, domain: 'a.example.org' },
          { url: 'https://b.example.org/course', title: 'Course B', description: 'desc', excerpt: null, domain: 'b.example.org' },
        ],
        resultCount: 2,
      };
    }
    return {
      tool,
      ok: true,
      url: input.url as string,
      requestedUrl: input.url as string,
      title: 'Retrieved',
      httpStatus: 200,
      format: 'markdown',
      content: '## Module 1: M\n- Lesson 1: L',
      retrievedAt: '2026-12-02T00:00:00Z',
    };
  }),
}));

const FINAL_ANSWER = JSON.stringify({
  question: 'q',
  answer: 'Course A is the best fit.',
  findings: [
    { text: 'It covers regression.', sourceIndexes: [0], interpretation: false },
    { text: 'Overall a beginner course.', sourceIndexes: [0], interpretation: true },
  ],
  sources: [
    { index: 0, url: 'https://a.example.org/course', title: 'Course A', domain: 'a.example.org', publisher: null, retrievedAt: null, kind: 'search_snippet', warning: null },
    { index: 1, url: 'https://b.example.org/course', title: 'Course B', domain: 'b.example.org', publisher: null, retrievedAt: null, kind: 'search_snippet', warning: null },
  ],
});

function stubModel(script: ((round: number) => Record<string, unknown>)[]): ResearchGeminiModel {
  let round = 0;
  return {
    generateContent: vi.fn(async () => {
      const payload = script[Math.min(round, script.length - 1)](round);
      round += 1;
      return { response: { candidates: [{ content: { parts: payload.parts as never } }] } };
    }),
  };
}

describe('runWebResearch', () => {
  it('fetches a promising page and promotes its source to retrieved_page', async () => {
    const model = stubModel([
      () => ({ parts: [{ functionCall: { name: 'web_search', args: { query: 'beginner machine learning course' } } }] }),
      () => ({ parts: [{ functionCall: { name: 'fetch_webpage', args: { url: 'https://a.example.org/course' } } }] }),
      () => ({ parts: [{ text: FINAL_ANSWER }] }),
    ]);
    const result = await runWebResearch('Find a beginner machine learning course', model);
    expect(result.toolCallsMade).toBe(2);
    expect(result.answer.sources[0].kind).toBe('retrieved_page');
    expect(result.answer.sources[0].warning).toBeNull();
    expect(result.answer.sources[1].kind).toBe('search_snippet');
    expect(result.answer.sources[1].warning).toContain('not retrieved');
    // Candidates: fetched page produced outline entries
    expect(result.candidates.length).toBeGreaterThanOrEqual(1);
    expect(result.candidates[0].outline).toContain('Module 1: M');
  });

  it('throws AiError when the model never calls a tool or returns valid JSON', async () => {
    const model = stubModel([() => ({ parts: [{ text: 'I cannot help with that.' }] })]);
    await expect(runWebResearch('Find a course', model)).rejects.toBeInstanceOf(AiError);
  });

  it('exhausts the tool budget with a clear error when looping forever', async () => {
    const toolCall = { parts: [{ functionCall: { name: 'web_search', args: { query: 'x' } } }] };
    const model = stubModel(Array(MAX_TOOL_ROUNDS + 2).fill(() => toolCall));
    await expect(runWebResearch('Find a course', model)).rejects.toThrow(/out of steps/);
    expect((model.generateContent as ReturnType<typeof vi.fn>).mock.calls.length).toBeLessThanOrEqual(MAX_TOOL_ROUNDS);
  });

  it('labels interpretation findings as interpretation', async () => {
    const model = stubModel([
      () => ({ parts: [{ functionCall: { name: 'fetch_webpage', args: { url: 'https://a.example.org/course' } } }] }),
      () => ({ parts: [{ text: FINAL_ANSWER }] }),
    ]);
    const result = await runWebResearch('Compare courses', model);
    const interpretation = result.answer.findings.find((f) => f.interpretation);
    expect(interpretation?.text).toContain('beginner course');
  });

  it('rejects questions outside the 4–400 character window', async () => {
    const model = stubModel([() => ({ parts: [{ text: FINAL_ANSWER }] })]);
    await expect(runWebResearch('ab', model)).rejects.toThrow(/4 and 400/);
  });
});
