/**
 * Tests of the diverge step, the probe helpers and the decision of the replay record.
 */
import { describe, expect, it } from 'vitest';

import { inView, median, siteResult, type PoolResult, type Site } from '../../../tools/evals/design-fidelity/differential/bank-replay.js';
import { decide } from '../../../tools/evals/design-fidelity/differential/cli.js';
import { disagreement, diverge, factId, factKeyOf, liveFacts, splitFacts, type PoolMember } from '../../../tools/evals/design-fidelity/differential/diverge.js';
import { canonicalJson, declarationsOf, mockupProperties, readableProperties } from '../../../tools/evals/design-fidelity/differential/probes.js';

/** Builds a fact table from target, name and value triples. */
function table(entries: readonly (readonly [string, string, string])[]): Map<string, string> {
  return new Map(entries.map(([target, name, value]) => [factId({ target, name }), value]));
}

/** Builds a view analysis with the given medians and site count for `decide`. */
function view(medianOfSonnet: number, sitesSplit: number): Parameters<typeof decide>[0] {
  return { view: 'full', pools: [], sites: [], medians: { sonnet: medianOfSonnet }, sitesSplit };
}

describe('diverge', () => {
  it('gives d of 0.44 for two classes of three and 0.67 for three classes', () => {
    expect(disagreement([2, 1])).toBeCloseTo(4 / 9, 6);
    expect(disagreement([1, 1, 1])).toBeCloseTo(2 / 3, 6);
    expect(disagreement([3])).toBe(0);
  });

  it('keeps a fact that differs from the base tree and drops a fact that each candidate keeps', () => {
    const base = table([['t', 'a', '1'], ['t', 'b', '1']]);
    const pool: PoolMember[] = [
      { id: 's1', table: table([['t', 'a', '1'], ['t', 'b', '2']]) },
      { id: 's2', table: table([['t', 'a', '1'], ['t', 'b', '2']]) },
    ];
    expect(liveFacts(base, pool).map((id) => factKeyOf(id).name)).toEqual(['b']);
    expect(splitFacts(base, pool)).toEqual([]);
  });

  it('counts an absent fact as a value for a split', () => {
    const base = new Map<string, string>();
    const pool: PoolMember[] = [
      { id: 's1', table: table([['popover', 'style z-index', '1']]) },
      { id: 's2', table: new Map() },
      { id: 's3', table: new Map() },
    ];
    const splits = splitFacts(base, pool);
    expect(splits).toHaveLength(1);
    expect(splits[0]?.classes).toEqual([
      { value: '1', members: ['s1'] },
      { value: null, members: ['s2', 's3'] },
    ]);
  });

  it('groups the split facts of one target and one partition into one question', () => {
    const base = new Map<string, string>();
    const pool: PoolMember[] = [
      { id: 's1', table: table([['avatar', 'style color', 'a'], ['avatar', 'style background-color', 'x'], ['row', 'count', '1']]) },
      { id: 's2', table: table([['avatar', 'style color', 'b'], ['avatar', 'style background-color', 'y'], ['row', 'count', '1']]) },
      { id: 's3', table: table([['avatar', 'style color', 'b'], ['avatar', 'style background-color', 'y'], ['row', 'count', '2']]) },
    ];
    const questions = diverge(base, pool);
    expect(questions).toHaveLength(2);
    const avatar = questions.find((question) => question.target === 'avatar');
    expect(avatar?.facts).toHaveLength(2);
    expect(avatar?.partition).toEqual([['s1'], ['s2', 's3']]);
  });

  it('gives two questions for one target with two partitions, the higher d first', () => {
    const base = new Map<string, string>();
    const pool: PoolMember[] = [
      { id: 's1', table: table([['t', 'a', '1'], ['t', 'b', '1']]) },
      { id: 's2', table: table([['t', 'a', '2'], ['t', 'b', '2']]) },
      { id: 's3', table: table([['t', 'a', '2'], ['t', 'b', '3']]) },
    ];
    const questions = diverge(base, pool);
    expect(questions.map((question) => question.partition.length)).toEqual([3, 2]);
  });

  it('refuses a pool with two members of one id', () => {
    const member = { id: 's1', table: new Map<string, string>() };
    expect(() => diverge(new Map(), [member, member])).toThrow(/one id/);
  });
});

describe('probe helpers', () => {
  it('reads each declared property of the style blocks of a mockup, custom properties included', () => {
    const html = '<style>:root { --color-accent: #2563eb; }\n.Pop { position: absolute; z-index: 1 } /* note: x */</style><p style="color: red">x</p>';
    expect(mockupProperties(html)).toEqual(['--color-accent', 'position', 'z-index']);
  });

  it('reads the top-level functions and exports of a module', () => {
    const text = [
      "import { wholeNumber } from '#input-check';",
      'function noMinusSign(rule) { return rule; }',
      'const helper = (value) => value;',
      'export const fields = [];',
      'export function render() {}',
      "export { helper as help } from './x.js';",
      'export default render;',
    ].join('\n');
    expect(declarationsOf(text)).toEqual({ functions: ['helper', 'noMinusSign', 'render'], exports: ['default', 'fields', 'help', 'render'] });
  });

  it('maps a shorthand to its checked longhands and names a property outside the checked list', () => {
    const mapped = readableProperties(['--x', 'background', 'z-index', 'not-a-property']);
    expect(mapped.readable).toContain('--x');
    expect(mapped.readable).toContain('background-color');
    expect(mapped.readable).toContain('z-index');
    expect(mapped.unchecked).toEqual(['not-a-property', 'z-index']);
  });

  it('writes canonical JSON with sorted keys', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: null }] })).toBe('{"a":[{"c":null,"d":2}],"b":1}');
  });

  it('keeps each gold fact in each view and limits the style probes in the narrowed view', () => {
    const gold = new Set(['background-color']);
    expect(inView('gold', ['a'], 'style z-index', gold)).toBe(true);
    expect(inView('gold', ['b'], 'style background-color', gold)).toBe(false);
    expect(inView('narrow', ['b'], 'style z-index', gold)).toBe(false);
    expect(inView('narrow', ['b'], 'style background-color', gold)).toBe(true);
    expect(inView('narrow', ['c'], 'functions', gold)).toBe(false);
    expect(inView('narrow', ['c'], 'exports', gold)).toBe(true);
    expect(inView('full', ['b'], 'style z-index', gold)).toBe(true);
  });

  it('gives the median of an odd and of an even list', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
});

describe('the replay record', () => {
  const site: Site = { id: 'S', itemId: 'i', subjects: ['sonnet'], deviating: ['r1'], isSiteFact: (target) => target === 'avatar' };
  const pool: PoolResult = {
    itemId: 'i',
    subject: 'sonnet',
    members: ['r1', 'r2', 'r3'],
    liveFacts: 2,
    questions: diverge(new Map(), [
      { id: 'r1', table: table([['avatar', 'style background-color', 'surface']]) },
      { id: 'r2', table: table([['avatar', 'style background-color', 'accent']]) },
      { id: 'r3', table: table([['avatar', 'style background-color', 'accent']]) },
    ]),
  };

  it('finds a site question and says that it isolates the deviating row', () => {
    const result = siteResult(site, pool);
    expect(result.split).toBe(true);
    expect(result.questions[0]?.isolates).toBe(true);
  });

  it('passes on the full view when the median is at the margin and each site splits', () => {
    expect(decide(view(8, 3), view(1, 0)).result).toBe('pass');
  });

  it('reads the narrowed view only when the full median is above the margin and at the limit or below', () => {
    expect(decide(view(12, 3), view(7, 3))).toMatchObject({ read: 'narrow', result: 'pass' });
    expect(decide(view(12, 3), view(7, 2))).toMatchObject({ read: 'narrow', result: 'fail' });
    expect(decide(view(16, 3), view(7, 3))).toMatchObject({ read: 'none', result: 'fail' });
  });

  it('fails when a site does not split, also when the load passes', () => {
    expect(decide(view(4, 2), view(1, 3))).toMatchObject({ read: 'full', result: 'fail' });
  });
});
