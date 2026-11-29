/**
 * Tests for the output-cap kit. `estimateOutputTokens` must equal the token formula of the
 * telemetry middleware.
 */
import { describe, it, expect } from 'vitest';
import { fc } from '@fast-check/vitest';
import { estimateOutputTokens } from '../../../../src/dispatch/core/economy.js';

/**
 * The token formula of `projections/telemetry/middleware.ts`, copied here as the oracle. It
 * serializes the payload and uses `'{}'` when `JSON.stringify` throws. Then it divides the UTF-8
 * byte count by 4 and rounds up.
 */
function telemetryMiddlewareFormula(payload: unknown): number {
  let responseText: string;
  try {
    responseText = JSON.stringify(payload);
  } catch {
    responseText = '{}';
  }
  const responseBytes = Buffer.byteLength(responseText, 'utf-8');
  return Math.ceil(responseBytes / 4);
}

describe('estimateOutputTokens (DR-1 relocation)', () => {
  it('estimateOutputTokens_AnyPayload_MatchesTelemetryMiddlewareFormula', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (payload) => {
        expect(estimateOutputTokens(payload)).toBe(telemetryMiddlewareFormula(payload));
      }),
      { numRuns: 500 },
    );
  });

  /**
   * `fc.jsonValue()` cannot make a value that `JSON.stringify` rejects. A circular object and a
   * BigInt take the `'{}'` fallback, which gives `Math.ceil(2 / 4)`, that is 1.
   */
  it('estimateOutputTokens_UnserializablePayload_FallsBackLikeMiddleware', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(estimateOutputTokens(circular)).toBe(telemetryMiddlewareFormula(circular));
    expect(estimateOutputTokens(circular)).toBe(1);
    expect(estimateOutputTokens(10n)).toBe(telemetryMiddlewareFormula(10n));
  });
});
