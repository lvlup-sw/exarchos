import type { WorkflowEvent } from '../../src/events/schemas.js';

const GATE_NAMES = [
  'typecheck',
  'lint',
  'test',
  'build',
  'coverage',
] as const;

const SKILLS = [
  'delegation',
  'review',
  'synthesis',
  'ideation',
  'planning',
] as const;

/**
 * Creates a `gate.executed` event for benchmarks. A sequence number that is a multiple of 7 gives a
 * failed gate.
 */
export function createGateExecutedEvent(
  sequence: number,
  streamId: string,
): WorkflowEvent {
  const gateName = GATE_NAMES[sequence % GATE_NAMES.length];
  const skill = SKILLS[sequence % SKILLS.length];
  const passed = sequence % 7 !== 0;
  const duration = 50 + (sequence % 200);

  return {
    streamId,
    sequence,
    timestamp: new Date(Date.now() - (1000 - sequence) * 1000).toISOString(),
    type: 'gate.executed',
    schemaVersion: '1.0',
    data: {
      gateName,
      layer: 'unit',
      passed,
      duration,
      details: {
        skill,
        commit: `abc${sequence.toString(16).padStart(4, '0')}`,
        reason: passed ? undefined : 'assertion failure',
      },
    },
  };
}
