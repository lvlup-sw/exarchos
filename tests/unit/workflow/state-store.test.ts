import { describe, it, expect } from 'vitest';
import { applyDotPath, deepMerge, isPlainObject, resolveAlternateWritePath, StateStoreError } from '../../../src/workflow/state-mutation.js';
import { ErrorCode } from '../../../src/workflow/schemas.js';

describe('deepMerge', () => {
  it('DeepMerge_NestedObjects_MergesRecursively', () => {
    const target = { a: { b: 1, c: 2 }, d: 3 };
    const source = { a: { b: 10, e: 5 } };

    const result = deepMerge(target, source);

    expect(result).toEqual({ a: { b: 10, c: 2, e: 5 }, d: 3 });
  });

  it('DeepMerge_ArrayValues_ReplacesNotMerges', () => {
    const target = { items: [1, 2, 3] };
    const source = { items: [4, 5] };

    const result = deepMerge(target, source);

    expect(result).toEqual({ items: [4, 5] });
  });

  /** `deepMerge` replaces an array as a whole and does no upsert by `id`. */
  it('DeepMerge_ArraysOfObjectsWithId_ReplacesEntirely', () => {
    const target = {
      tasks: [
        { id: 't1', status: 'complete' },
        { id: 't2', status: 'pending' },
        { id: 't3', status: 'pending' },
      ],
    };
    const source = {
      tasks: [
        { id: 'new-1', status: 'pending' },
        { id: 'new-2', status: 'pending' },
      ],
    };

    const result = deepMerge(target, source);

    expect(result.tasks).toEqual([
      { id: 'new-1', status: 'pending' },
      { id: 'new-2', status: 'pending' },
    ]);
  });

  it('DeepMerge_FlatObjects_MergesTopLevel', () => {
    const target = { a: 1, b: 2 };
    const source = { b: 3, c: 4 };

    const result = deepMerge(target, source);

    expect(result).toEqual({ a: 1, b: 3, c: 4 });
  });

  it('DeepMerge_EmptySource_ReturnsTargetCopy', () => {
    const target = { a: 1, b: { c: 2 } };
    const source = {};

    const result = deepMerge(target, source);

    expect(result).toEqual({ a: 1, b: { c: 2 } });
    expect(result).not.toBe(target);
  });

  it('DeepMerge_DoesNotMutateOriginals', () => {
    const target = { a: { b: 1 } };
    const source = { a: { c: 2 } };

    deepMerge(target, source);

    expect(target).toEqual({ a: { b: 1 } });
    expect(source).toEqual({ a: { c: 2 } });
  });
});

describe('isPlainObject', () => {
  it('IsPlainObject_PlainObject_ReturnsTrue', () => {
    expect(isPlainObject({ a: 1 })).toBe(true);
  });

  it('IsPlainObject_EmptyObject_ReturnsTrue', () => {
    expect(isPlainObject({})).toBe(true);
  });

  it('IsPlainObject_Array_ReturnsFalse', () => {
    expect(isPlainObject([1, 2])).toBe(false);
  });

  it('IsPlainObject_Null_ReturnsFalse', () => {
    expect(isPlainObject(null)).toBe(false);
  });

  it('IsPlainObject_String_ReturnsFalse', () => {
    expect(isPlainObject('hello')).toBe(false);
  });

  it('IsPlainObject_Number_ReturnsFalse', () => {
    expect(isPlainObject(42)).toBe(false);
  });

  it('IsPlainObject_Undefined_ReturnsFalse', () => {
    expect(isPlainObject(undefined)).toBe(false);
  });
});

describe('applyDotPath array replacement (#1003)', () => {
  it('applyDotPath_tasksArrayWithNewIds_replacesEntireArray', () => {
    const obj: Record<string, unknown> = {
      tasks: [
        { id: 'task-1', title: 'Old Task 1', status: 'pending' },
        { id: 'task-2', title: 'Old Task 2', status: 'pending' },
        { id: 'task-3', title: 'Old Task 3', status: 'pending' },
      ],
    };

    applyDotPath(obj, 'tasks', [
      { id: 'taskA', title: 'New Task A', status: 'pending' },
      { id: 'taskB', title: 'New Task B', status: 'pending' },
    ]);

    const tasks = obj.tasks as Array<Record<string, unknown>>;
    expect(tasks).toHaveLength(2);
    expect(tasks.map(t => t.id)).toEqual(['taskA', 'taskB']);
  });

  /** A plan revision replaces the task set, so no old task id remains. */
  it('applyDotPath_tasksArrayReplacement_staleTasksRemoved', () => {
    const obj: Record<string, unknown> = {
      tasks: [
        { id: '001', title: 'Old 1', status: 'complete' },
        { id: '002', title: 'Old 2', status: 'complete' },
        { id: '003', title: 'Old 3', status: 'pending' },
      ],
    };

    applyDotPath(obj, 'tasks', [
      { id: 'task-1', title: 'New 1', status: 'pending' },
      { id: 'task-2', title: 'New 2', status: 'pending' },
    ]);

    const tasks = obj.tasks as Array<Record<string, unknown>>;
    expect(tasks).toHaveLength(2);
    expect(tasks.every(t => typeof t.id === 'string' && (t.id as string).startsWith('task-'))).toBe(true);
    expect(tasks.some(t => t.id === '001')).toBe(false);
  });
});

describe('applyDotPath array append syntax (T-17)', () => {
  it('workflowSetParser_ArrayInsertionSyntax_AppendsNewEntry', () => {
    const obj: Record<string, unknown> = {
      tasks: [
        { id: 'T-001', title: 'Existing 1', status: 'complete' },
        { id: 'T-002', title: 'Existing 2', status: 'in_progress' },
      ],
    };

    applyDotPath(obj, 'tasks[2]', {
      id: 'T-003',
      title: 'New follow-up',
      status: 'pending',
    });

    const tasks = obj.tasks as Array<Record<string, unknown>>;
    expect(tasks).toHaveLength(3);
    expect(tasks[0]).toEqual({ id: 'T-001', title: 'Existing 1', status: 'complete' });
    expect(tasks[1]).toEqual({ id: 'T-002', title: 'Existing 2', status: 'in_progress' });
    expect(tasks[2]).toEqual({ id: 'T-003', title: 'New follow-up', status: 'pending' });
  });

  /** A keyed form such as `tasks[id=abc]` must throw a clear error and change nothing. The by-index form still works. */
  it('workflowSetParser_ArrayInsertionSyntax_KeyedAccessFormThrowsClearError', () => {
    const obj: Record<string, unknown> = {
      tasks: [{ id: 'T-001', status: 'pending' }],
    };

    expect(() => applyDotPath(obj, 'tasks[id=T-001].status', 'complete')).toThrow(
      /keyed array access.*not supported/i,
    );

    const tasks = obj.tasks as Array<Record<string, unknown>>;
    expect(tasks[0].status).toBe('pending');
    expect(obj['tasks[id=T-001]']).toBeUndefined();

    applyDotPath(obj, 'tasks[0].status', 'complete');
    expect(tasks[0].status).toBe('complete');
  });

  /** The parser does not accept the compound form `tasks[0][1]`, so it must throw and not write a literal property name. */
  it('parsePath_CompoundBrackets_TasksZeroOne_ThrowsMalformedError', () => {
    const obj: Record<string, unknown> = { tasks: [['a', 'b']] };

    expect(() => applyDotPath(obj, 'tasks[0][1]', 'updated')).toThrow(
      /malformed array access/i,
    );
  });

  /** A keyed segment with no closing bracket does not match the keyed-access check. The malformed-access check must reject it. */
  it('parsePath_UnterminatedBracket_TasksKeyedNoClose_ThrowsMalformedError', () => {
    const obj: Record<string, unknown> = { tasks: [{ id: 'T-001' }] };

    expect(() =>
      applyDotPath(obj, 'tasks[id=T-001.status', 'complete'),
    ).toThrow(/malformed array access/i);
  });

  /** A bare `]` matches no bracket pattern and must fail as malformed access. */
  it('parsePath_MismatchedCloseBracket_TasksClose_ThrowsMalformedError', () => {
    const obj: Record<string, unknown> = { tasks: [] };

    expect(() => applyDotPath(obj, 'tasks].status', 'complete')).toThrow(
      /malformed array access/i,
    );
  });
});

describe('StateStoreError reserved-field data (#1360)', () => {
  it('StateStoreError_ReservedField_CarriesStructuredData', () => {
    const obj: Record<string, unknown> = { phase: 'plan' };

    try {
      applyDotPath(obj, 'phase', 'delegate');
      throw new Error('expected RESERVED_FIELD throw');
    } catch (err) {
      expect(err).toBeInstanceOf(StateStoreError);
      const sse = err as StateStoreError;
      expect(sse.code).toBe('RESERVED_FIELD');
      expect(sse.data).toBeDefined();
      expect(sse.data?.rejectedPath).toBe('phase');
      expect(sse.data?.rule).toMatch(/immutable/i);
      expect(sse.data?.alternateWritePath).toMatch(/exarchos settle/);
    }
  });

  /** A path that starts with `_` gets guidance that points at the event store. */
  it('StateStoreError_ReservedField_UnderscorePath_PopulatesGenericGuidance', () => {
    const obj: Record<string, unknown> = {};

    try {
      applyDotPath(obj, '_version', 99);
      throw new Error('expected RESERVED_FIELD throw');
    } catch (err) {
      expect(err).toBeInstanceOf(StateStoreError);
      const sse = err as StateStoreError;
      expect(sse.code).toBe('RESERVED_FIELD');
      expect(sse.data?.rejectedPath).toBe('_version');
      expect(sse.data?.alternateWritePath).toMatch(/event/i);
    }
  });

  /**
   * `isReservedField` rejects a path with any segment that starts with `_`.
   * The alternate write path must match that inner segment too, not only the whole path.
   */
  it('ResolveAlternateWritePath_NestedUnderscoreSegment_ReturnsUnderscoreGuidance', () => {
    const obj: Record<string, unknown> = { foo: {} };

    try {
      applyDotPath(obj, 'foo._bar', 'x');
      throw new Error('expected RESERVED_FIELD throw');
    } catch (err) {
      expect(err).toBeInstanceOf(StateStoreError);
      const sse = err as StateStoreError;
      expect(sse.code).toBe('RESERVED_FIELD');
      expect(sse.data?.rejectedPath).toBe('foo._bar');
      expect(sse.data?.alternateWritePath).toBeTruthy();
      expect(sse.data?.alternateWritePath).toMatch(/event/i);
    }
  });
});
