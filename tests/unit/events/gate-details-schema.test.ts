import { describe, it, expect } from 'vitest';
import { GateExecutedData } from '../../../src/events/schemas.js';

const detailsSchema = GateExecutedData.shape.details;

describe('gate.executed details', () => {
  it('GateExecutedDetailsSchema_WithPromptVersion_ParsesSuccessfully', () => {
    const input = { promptVersion: '2.1.0' };
    const result = detailsSchema.parse(input);
    expect(result.promptVersion).toBe('2.1.0');
  });

  it('GateExecutedDetailsSchema_AllFieldsOptional_EmptyObjectValid', () => {
    const result = detailsSchema.parse({});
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
    const result = detailsSchema.parse(input);
    expect(result).toEqual(input);
  });
});

