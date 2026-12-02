// @oracle-sources: an independent dependency-position model that scans the remaining authored tasks for satisfied predecessors, literal expected orders for a wide graph, a sparse graph and a cycle
/** The stable task graph order of settlement. It keeps the authored order and puts each predecessor before its dependents. */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { taskGraphOrder } from '../../../../src/verbs/settle/dag-scheduler.js';

/** The independent model scans remaining authored tasks for satisfied predecessor predicates. */
function referenceOrder(tasks: readonly string[], edges: readonly { from: string; to: string }[]): string[] {
  const remaining = [...tasks]; const done: string[] = [];
  while (remaining.length > 0) {
    const next = remaining.findIndex(task => edges.filter(edge => edge.to === task).every(edge => done.includes(edge.from)));
    if (next < 0) throw new Error('Model cycle');
    const [task] = remaining.splice(next, 1); if (task === undefined) throw new Error('Missing model task');
    done.push(task);
  }
  return done;
}

describe('task graph order', () => {
  /** Generated orders satisfy an independent predecessor-position oracle, including a wide bounded graph. */
  it('GraphModel_StableOrderAndBoundedWork', () => {
    fc.assert(fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 40 }), bits => {
      const tasks = bits.map((_, i) => `t${i.toString().padStart(3, '0')}`);
      const edges = tasks.slice(1).flatMap((to, i) => bits[i] ? [{ from: tasks[i]!, to }] : []);
      const authored = [...tasks].reverse();
      const order = taskGraphOrder(authored, edges);
      expect(order).toEqual(referenceOrder(authored, edges));
      for (const edge of edges) expect(order.indexOf(edge.from)).toBeLessThan(order.indexOf(edge.to));
      expect(new Set(order).size).toBe(tasks.length);
    }), { seed: 9009, numRuns: 80 });
    const tasks = Array.from({ length: 1000 }, (_, i) => `n${i}`);
    expect(taskGraphOrder(tasks, [])).toEqual(tasks);
    expect(taskGraphOrder(['z', 'a', 'c'], [{ from: 'z', to: 'c' }])).toEqual(['z', 'a', 'c']);
    expect(() => taskGraphOrder(['a', 'b'], [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }])).toThrow('Cyclic');
  });
});
