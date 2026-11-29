import { describe, it, expect } from 'vitest';
import { GateExecutedDetailsSchema } from '../../../src/events/schemas.js';

describe('GateExecutedDetailsSchema', () => {
  it('GateExecutedDetailsSchema_WithPromptVersion_ParsesSuccessfully', () => {
    const input = { promptVersion: '2.1.0' };
    const result = GateExecutedDetailsSchema.parse(input);
    expect(result.promptVersion).toBe('2.1.0');
  });

  it('GateExecutedDetailsSchema_AllFieldsOptional_EmptyObjectValid', () => {
    const result = GateExecutedDetailsSchema.parse({});
    expect(result).toEqual({});
  });

  it('GateExecutedDetailsSchema_WithAllFields_ParsesSuccessfully', () => {
    const input = {
      skill: 'delegation',
      model: 'claude-opus-4-6',
      commit: 'abc123',
      reason: 'type error',
      category: 'typescript',
      taskId: 'task-1',
      attemptNumber: 1,
      promptVersion: '1.0.0',
    };
    const result = GateExecutedDetailsSchema.parse(input);
    expect(result).toEqual(input);
  });
});

