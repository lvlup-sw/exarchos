import { describe, it, expect } from 'vitest';
import { driveSaga, type SagaCall, type SagaToolClient } from './saga-driver.js';

describe('driveSaga', () => {
  /** An empty script records no step and does not call the client. */
  it('driveSaga_emptyCallList_returnsEmptyTranscript', async () => {
    let calls = 0;
    const stub: SagaToolClient = {
      client: {
        async callTool() {
          calls += 1;
          return {};
        },
      },
    };

    const transcript = await driveSaga(stub, []);

    expect(transcript.steps).toEqual([]);
    expect(calls).toBe(0);
  });

  /**
   * The first call succeeds, the second throws, and the third does not run.
   * The stub counts its calls, and a third call throws.
   */
  it('driveSaga_callThrows_haltsAndIncludesErrorInTranscript', async () => {
    let callIndex = 0;
    const stubClient: SagaToolClient = {
      client: {
        async callTool() {
          callIndex += 1;
          if (callIndex === 1) return { ok: true };
          if (callIndex === 2) {
            const err = new Error('synthetic transport failure');
            err.name = 'SyntheticTransportError';
            throw err;
          }
          throw new Error('driveSaga should have halted before call 3');
        },
      },
    };

    const calls: SagaCall[] = [
      { tool: 'echo', arguments: { message: 'before' } },
      { tool: 'echo', arguments: { message: 'will-throw' } },
      { tool: 'echo', arguments: { message: 'never executed' } },
    ];
    const transcript = await driveSaga(stubClient, calls);

    expect(transcript.steps).toHaveLength(2);
    expect(transcript.steps[0]?.kind).toBe('success');
    expect(transcript.steps[1]?.kind).toBe('error');

    const errorStep = transcript.steps[1];
    if (!errorStep) throw new Error('the saga recorded no second step');
    if (errorStep.kind !== 'error') throw new Error('unreachable');
    expect(errorStep.error.message).toBe('synthetic transport failure');
    expect(errorStep.error.name).toBe('SyntheticTransportError');
    expect(callIndex).toBe(2);
  });
});
