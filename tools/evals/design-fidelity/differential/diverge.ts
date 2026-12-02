/**
 * The diverge step of differential settlement, as pure functions.
 *
 * A fact table maps a fact to one scalar value. A fact has a probe target and a name. A fact
 * that a table does not hold has the value `⊥`, and this file writes `⊥` as `null`.
 *
 * A fact is live when one candidate differs from the base tree. A live fact is a split when
 * the pool gives two values or more. A question is the set of split facts of one probe target
 * that give one partition of the pool. This file calls no model and reads no file.
 */

/** One fact: the probe target that gave it and its name inside that target. */
export interface FactKey {
  readonly target: string;
  readonly name: string;
}

/** The facts of one tree. The key is `factId` of a `FactKey`. */
export type FactTable = ReadonlyMap<string, string>;

/** One member of a pool: an id and its fact table. */
export interface PoolMember {
  readonly id: string;
  readonly table: FactTable;
}

/** One class of a split: the value and the members that gave it. `null` is `⊥`. */
export interface ValueClass {
  readonly value: string | null;
  readonly members: readonly string[];
}

/** One split fact with its classes. */
export interface SplitFact {
  readonly key: FactKey;
  readonly base: string | null;
  readonly classes: readonly ValueClass[];
}

/** One question: the split facts of one probe target that give one partition of the pool. */
export interface Question {
  readonly target: string;
  /** The partition as lists of member ids. Each list and the list of lists are sorted. */
  readonly partition: readonly (readonly string[])[];
  readonly d: number;
  readonly facts: readonly SplitFact[];
}

/** The separator of a fact id. A probe target never holds it. */
const SEPARATOR = '\u0000';

/** Returns the id of a fact in a table. */
export function factId(key: FactKey): string {
  if (key.target.includes(SEPARATOR)) throw new Error(`a probe target holds the separator: ${JSON.stringify(key.target)}`);
  return `${key.target}${SEPARATOR}${key.name}`;
}

/** Returns the key of a fact id. */
export function factKeyOf(id: string): FactKey {
  const at = id.indexOf(SEPARATOR);
  if (at < 0) throw new Error(`the fact id ${JSON.stringify(id)} has no probe target`);
  return { target: id.slice(0, at), name: id.slice(at + 1) };
}

/** Returns the value of a fact in a table, or `null` for `⊥`. */
export function valueOf(table: FactTable, id: string): string | null {
  return table.get(id) ?? null;
}

/**
 * Returns `d = 1 - sum(s_j^2)` for the sizes of the classes of a partition. It is the chance
 * that two members, drawn with replacement, are in two classes.
 */
export function disagreement(sizes: readonly number[]): number {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (total === 0) return 0;
  return 1 - sizes.reduce((sum, size) => sum + (size / total) ** 2, 0);
}

/** Returns the classes of one fact over a pool, in the order of the first member of each class. */
export function classesOf(pool: readonly PoolMember[], id: string): ValueClass[] {
  const classes: { value: string | null; members: string[] }[] = [];
  for (const member of pool) {
    const value = valueOf(member.table, id);
    const existing = classes.find((entry) => entry.value === value);
    if (existing === undefined) classes.push({ value, members: [member.id] });
    else existing.members.push(member.id);
  }
  return classes;
}

/** Tells if a fact is live: one member or more of the pool differs from the base tree. `⊥` counts as a value. */
export function isLive(base: FactTable, pool: readonly PoolMember[], id: string): boolean {
  const baseValue = valueOf(base, id);
  return pool.some((member) => valueOf(member.table, id) !== baseValue);
}

/** Returns each fact id that the base tree or a member of the pool holds, sorted. */
export function factIdsOf(base: FactTable, pool: readonly PoolMember[]): string[] {
  const ids = new Set<string>(base.keys());
  for (const member of pool) for (const id of member.table.keys()) ids.add(id);
  return [...ids].sort();
}

/** Returns each live fact of a pool, sorted by id. */
export function liveFacts(base: FactTable, pool: readonly PoolMember[]): string[] {
  return factIdsOf(base, pool).filter((id) => isLive(base, pool, id));
}

/** Returns each split fact of a pool: a live fact with two values or more. */
export function splitFacts(base: FactTable, pool: readonly PoolMember[]): SplitFact[] {
  const splits: SplitFact[] = [];
  for (const id of liveFacts(base, pool)) {
    const classes = classesOf(pool, id);
    if (classes.length < 2) continue;
    splits.push({ key: factKeyOf(id), base: valueOf(base, id), classes });
  }
  return splits;
}

/** Returns the canonical partition of a list of classes: each member list sorted, then the lists sorted. */
export function partitionOf(classes: readonly ValueClass[]): string[][] {
  return classes
    .map((entry) => [...entry.members].sort())
    .sort((left, right) => (left.join('\n') < right.join('\n') ? -1 : left.join('\n') > right.join('\n') ? 1 : 0));
}

/**
 * Groups the split facts of a pool into questions. One probe target and one partition give
 * one question. The questions are sorted by `d`, the highest first, then by target.
 */
export function diverge(base: FactTable, pool: readonly PoolMember[]): Question[] {
  const ids = new Set(pool.map((member) => member.id));
  if (ids.size !== pool.length) throw new Error('two members of the pool have one id');
  const groups = new Map<string, { target: string; partition: string[][]; facts: SplitFact[] }>();
  for (const split of splitFacts(base, pool)) {
    const partition = partitionOf(split.classes);
    const key = JSON.stringify([split.key.target, partition]);
    const group = groups.get(key) ?? { target: split.key.target, partition, facts: [] };
    group.facts.push(split);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((group) => ({ ...group, d: disagreement(group.partition.map((members) => members.length)) }))
    .sort((left, right) => right.d - left.d || (left.target < right.target ? -1 : left.target > right.target ? 1 : 0));
}
