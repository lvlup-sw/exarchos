import { describe, it, expect } from 'vitest';
import { applyDotPath } from '../../../src/workflow/state-mutation.js';
import { ErrorCode } from '../../../src/workflow/schemas.js';

describe('ApplyDotPath_NestedPath_UpdatesCorrectField', () => {
  it('should update a nested field using dot notation', () => {
    const obj: Record<string, unknown> = {
      artifacts: { design: null, plan: null, pr: null },
    };

    applyDotPath(obj, 'artifacts.design', 'docs/design.md');

    expect((obj.artifacts as Record<string, unknown>).design).toBe('docs/design.md');
  });

  it('should create intermediate objects if they do not exist', () => {
    const obj: Record<string, unknown> = {};

    applyDotPath(obj, 'deep.nested.field', 'value');

    expect(
      ((obj.deep as Record<string, unknown>).nested as Record<string, unknown>).field
    ).toBe('value');
  });
});

describe('ApplyDotPath_ArrayAccess_UpdatesArrayElement', () => {
  it('should update an array element using bracket notation', () => {
    const obj: Record<string, unknown> = {
      tasks: [
        { id: 'task-1', status: 'pending' },
        { id: 'task-2', status: 'pending' },
      ],
    };

    applyDotPath(obj, 'tasks[1].status', 'complete');

    expect(
      ((obj.tasks as Array<Record<string, unknown>>)[1]).status
    ).toBe('complete');
  });

  it('should handle array at root level', () => {
    const obj: Record<string, unknown> = {
      items: ['a', 'b', 'c'],
    };

    applyDotPath(obj, 'items[0]', 'z');

    expect((obj.items as string[])[0]).toBe('z');
  });
});

describe('ApplyDotPath_ReservedField_ReturnsReservedFieldError', () => {
  it('should throw RESERVED_FIELD for paths starting with underscore', () => {
    const obj: Record<string, unknown> = {};

    expect(() => applyDotPath(obj, '_events', [])).toThrow(ErrorCode.RESERVED_FIELD);
  });

  it('should throw RESERVED_FIELD for nested paths with underscore segment', () => {
    const obj: Record<string, unknown> = {
      nested: {},
    };

    expect(() => applyDotPath(obj, 'nested._internal', 'value')).toThrow(
      ErrorCode.RESERVED_FIELD
    );
  });
});

describe('ApplyDotPath_ObjectUpdate_DeepMerges', () => {
  it('should deep-merge when both existing and new values are plain objects', () => {
    const obj: Record<string, unknown> = {
      artifacts: { design: null, plan: null, pr: null },
    };
    applyDotPath(obj, 'artifacts', { design: 'docs/design.md' });
    expect(obj.artifacts).toEqual({ design: 'docs/design.md', plan: null, pr: null });
  });

  it('should deep-merge nested objects preserving siblings', () => {
    const obj: Record<string, unknown> = {
      synthesis: {
        integrationBranch: null,
        mergeOrder: [],
        mergedBranches: [],
        prUrl: null,
        prFeedback: [],
      },
    };
    applyDotPath(obj, 'synthesis', { prUrl: 'https://github.com/pr/1' });
    expect((obj.synthesis as Record<string, unknown>).prUrl).toBe('https://github.com/pr/1');
    expect((obj.synthesis as Record<string, unknown>).mergeOrder).toEqual([]);
    expect((obj.synthesis as Record<string, unknown>).integrationBranch).toBeNull();
  });

  it('should replace when new value is not a plain object', () => {
    const obj: Record<string, unknown> = { name: 'old' };
    applyDotPath(obj, 'name', 'new');
    expect(obj.name).toBe('new');
  });

  it('should replace when existing value is not a plain object', () => {
    const obj: Record<string, unknown> = { count: 5 };
    applyDotPath(obj, 'count', { nested: true });
    expect(obj.count).toEqual({ nested: true });
  });

  it('should replace arrays of primitives, not merge them', () => {
    const obj: Record<string, unknown> = { tags: ['a', 'b'] };
    applyDotPath(obj, 'tags', ['c']);
    expect(obj.tags).toEqual(['c']);
  });

  it('should replace arrays of objects by id field entirely (#1003)', () => {
    const obj: Record<string, unknown> = {
      tasks: [
        { id: '1', status: 'complete', title: 'Task 1' },
        { id: '2', status: 'complete', title: 'Task 2' },
        { id: '3', status: 'in-progress', title: 'Task 3' },
      ],
    };
    applyDotPath(obj, 'tasks', [{ id: '3', status: 'complete' }]);
    const tasks = obj.tasks as Array<Record<string, unknown>>;
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toEqual({ id: '3', status: 'complete' });
  });

  it('should replace arrays when incoming has different ids (#1003)', () => {
    const obj: Record<string, unknown> = {
      tasks: [{ id: '1', status: 'complete' }],
    };
    applyDotPath(obj, 'tasks', [{ id: '2', status: 'pending' }]);
    const tasks = obj.tasks as Array<Record<string, unknown>>;
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toEqual({ id: '2', status: 'pending' });
  });

  it('should replace arrays when incoming has no id fields', () => {
    const obj: Record<string, unknown> = {
      items: [{ id: '1', name: 'A' }],
    };
    applyDotPath(obj, 'items', [{ name: 'B' }, { name: 'C' }]);
    expect(obj.items).toEqual([{ name: 'B' }, { name: 'C' }]);
  });

  it('should still work with dot-path notation for nested values', () => {
    const obj: Record<string, unknown> = {
      artifacts: { design: null, plan: null, pr: null },
    };
    applyDotPath(obj, 'artifacts.design', 'docs/design.md');
    expect(obj.artifacts).toEqual({ design: 'docs/design.md', plan: null, pr: null });
  });

  it('should handle deep-merge with nested objects recursively', () => {
    const obj: Record<string, unknown> = {
      explore: {
        startedAt: '2025-01-15T10:00:00Z',
        completedAt: null,
        scopeAssessment: { filesAffected: 5, testCoverage: 'good' },
      },
    };
    applyDotPath(obj, 'explore', { completedAt: '2025-01-15T11:00:00Z' });
    const explore = obj.explore as Record<string, unknown>;
    expect(explore.startedAt).toBe('2025-01-15T10:00:00Z');
    expect(explore.completedAt).toBe('2025-01-15T11:00:00Z');
    expect(explore.scopeAssessment).toEqual({ filesAffected: 5, testCoverage: 'good' });
  });

  it('should replace when existing value is null', () => {
    const obj: Record<string, unknown> = { integration: null };
    applyDotPath(obj, 'integration', { passed: true });
    expect(obj.integration).toEqual({ passed: true });
  });

  it('should recursively merge at multiple nesting levels', () => {
    const obj: Record<string, unknown> = {
      explore: {
        scopeAssessment: { filesAffected: 5, testCoverage: 'good' },
        startedAt: '2025-01-15T10:00:00Z',
      },
    };
    applyDotPath(obj, 'explore', {
      scopeAssessment: { testCoverage: 'excellent', riskLevel: 'low' },
    });
    const explore = obj.explore as Record<string, unknown>;
    const scope = explore.scopeAssessment as Record<string, unknown>;
    expect(scope.filesAffected).toBe(5);
    expect(scope.testCoverage).toBe('excellent');
    expect(scope.riskLevel).toBe('low');
    expect(explore.startedAt).toBe('2025-01-15T10:00:00Z');
  });
});

describe('applyDotPath_ArrayErrorPaths', () => {
  it('should throw INVALID_INPUT when intermediate path expects array but finds object', () => {
    const obj: Record<string, unknown> = {
      data: { notArray: true },
    };

    expect(() => applyDotPath(obj, 'data[0].value', 'test')).toThrow(
      ErrorCode.INVALID_INPUT,
    );
  });

  it('should throw INVALID_INPUT when final path expects array but finds object', () => {
    const obj: Record<string, unknown> = {
      data: { notArray: true },
    };

    expect(() => applyDotPath(obj, 'data[0]', 'test')).toThrow(
      ErrorCode.INVALID_INPUT,
    );
  });

  /** A missing segment becomes an array when the next segment is numeric, and an object when the next segment is a name. */
  it('should create intermediate array when navigating numeric segments', () => {
    const obj: Record<string, unknown> = {};

    applyDotPath(obj, 'tasks[0].name', 'task-1');

    expect(Array.isArray(obj.tasks)).toBe(true);
    expect((obj.tasks as Array<Record<string, unknown>>)[0].name).toBe('task-1');
  });

  /** `parsePath` needs a dot between two brackets, so the path is `matrix[2].[0]`. */
  it('should create intermediate array for undefined array segment via dot notation', () => {
    const obj: Record<string, unknown> = {
      matrix: [[1, 2], [3, 4]],
    };

    applyDotPath(obj, 'matrix[2].[0]', 99);

    expect((obj.matrix as number[][])[2][0]).toBe(99);
  });
});

describe('applyDotPath_SparseArrayBounds', () => {
  it('ApplyDotPath_SparseArrayIndex_ThrowsInvalidInput', () => {
    const obj: Record<string, unknown> = { tasks: [] };
    expect(() => applyDotPath(obj, 'tasks[50].name', 'x')).toThrow(ErrorCode.INVALID_INPUT);
  });

  it('ApplyDotPath_AppendIndex_Succeeds', () => {
    const obj: Record<string, unknown> = { tasks: ['a', 'b'] };
    applyDotPath(obj, 'tasks[2]', 'c');
    expect((obj.tasks as string[])[2]).toBe('c');
  });

  /** Index 2 on an array of length 1 is a gap of one, which `MAX_ARRAY_GAP` allows. */
  it('ApplyDotPath_NextGapIndex_Succeeds', () => {
    const obj: Record<string, unknown> = { tasks: ['a'] };
    applyDotPath(obj, 'tasks[2]', 'c');
    expect((obj.tasks as unknown[])[2]).toBe('c');
  });

  /** The missing `items` becomes an empty array, and index 100 is far past its length. */
  it('ApplyDotPath_IntermediateSparseArray_ThrowsInvalidInput', () => {
    const obj: Record<string, unknown> = {};
    expect(() => applyDotPath(obj, 'items[100].name', 'x')).toThrow(ErrorCode.INVALID_INPUT);
  });

  it('ApplyDotPath_FinalSparseIndex_ThrowsInvalidInput', () => {
    const obj: Record<string, unknown> = { items: [1, 2] };
    expect(() => applyDotPath(obj, 'items[50]', 99)).toThrow(ErrorCode.INVALID_INPUT);
  });
});
