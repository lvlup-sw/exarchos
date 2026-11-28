import { describe, it, expect } from 'vitest';
import { envelopeWrap } from '../../src/envelope-wrap.js';
import type { ToolResult } from '../../src/format.js';

describe('envelopeWrap (shared composite envelope, DR-10)', () => {
  it('EnvelopeWrap_Success_UsesTheSharedEnvelope', () => {
    const result = envelopeWrap({ success: true, data: { hello: 'world' } }, Date.now());

    expect(result).toStrictEqual({
      success: true,
      data: { hello: 'world' },
      _meta: {},
      _perf: { ms: expect.any(Number), bytes: 0, tokens: 0 },
    });
  });

  /** The same object comes back, so the structured `error` payload stays available for auto-correction. */
  it('EnvelopeWrap_ErrorResult_PassesThroughUnchanged', () => {
    const errorResult: ToolResult = {
      success: false,
      error: { code: 'BOOM', message: 'nope' },
    };
    const env = envelopeWrap(errorResult, Date.now());
    expect(env).toBe(errorResult);
  });
});
