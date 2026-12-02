/** A deterministic structural delta keyed by paths such as tasks.t1.status. */
export interface StateDelta {
  added: Record<string, unknown>;
  removed: Record<string, unknown>;
  changed: Record<string, { from: unknown; to: unknown }>;
}

interface DeltaEntries {
  added: Map<string, unknown>;
  removed: Map<string, unknown>;
  changed: Map<string, { from: unknown; to: unknown }>;
}

function isContainer(value: unknown): value is Record<string, unknown> | unknown[] {
  return typeof value === 'object' && value !== null;
}

/** An array is keyed only when every member has a unique, nonempty string id. */
function keyedItems(items: readonly unknown[]): Map<string, unknown> | undefined {
  const keyed = new Map<string, unknown>();
  for (const item of items) {
    if (!isContainer(item) || Array.isArray(item) || !Object.hasOwn(item, 'id')) return undefined;
    const id = item.id;
    if (typeof id !== 'string' || id === '' || keyed.has(id)) return undefined;
    keyed.set(id, item);
  }
  return keyed;
}

function childEntries(value: Record<string, unknown> | unknown[]): Map<string, unknown> {
  return new Map(Object.entries(value));
}

/** Escapes a literal dot, a backslash, and the empty key within a path segment. */
function joinPath(prefix: string, key: string): string {
  const escaped = key === '' ? '\\e' : key.replaceAll('\\', '\\\\').replaceAll('.', '\\.');
  return prefix === '' ? escaped : prefix + '.' + escaped;
}

/** Parses an escaped dot-path. An empty path names the root. */
export function parseStatePath(path: string): string[] | undefined {
  if (path === '') return [];
  const segments = path.match(/(?:\\.|[^.\\])+/gu);
  if (segments === null || segments.join('.') !== path) return undefined;

  const keys: string[] = [];
  for (const segment of segments) {
    if (segment === '\\e') {
      keys.push('');
      continue;
    }
    if (!/^(?:\\[.\\]|[^\\])+$/u.test(segment)) return undefined;
    keys.push(segment.replace(/\\([.\\])/gu, '$1'));
  }
  return keys;
}

/** Resolves own properties and follows ids in keyed arrays. Other arrays use zero-based indices. */
export function resolveStatePath(state: unknown, segments: readonly string[]): unknown {
  let value = state;
  for (const key of segments) {
    if (!isContainer(value)) return undefined;
    if (Array.isArray(value)) {
      const keyed = keyedItems(value);
      value = keyed === undefined ? indexedValue(value, key) : keyed.get(key);
    } else {
      value = Object.hasOwn(value, key) ? value[key] : undefined;
    }
  }
  return value;
}

function indexedValue(items: readonly unknown[], key: string): unknown {
  if (!/^(0|[1-9]\d*)$/u.test(key)) return undefined;
  const index = Number(key);
  return Object.hasOwn(items, index) ? items[index] : undefined;
}

/** Numeric keys sort before other keys so indexed entries retain array order. */
function byPathSegment(a: string, b: string): number {
  const aIndex = /^(0|[1-9]\d*)$/u.test(a);
  const bIndex = /^(0|[1-9]\d*)$/u.test(b);
  if (aIndex && bIndex && a.length !== b.length) return a.length - b.length;
  if (aIndex !== bIndex) return aIndex ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function walk(a: unknown, b: unknown, path: string, delta: DeltaEntries): void {
  if (Object.is(a, b)) return;
  if (!isContainer(a) || !isContainer(b) || Array.isArray(a) !== Array.isArray(b)) {
    delta.changed.set(path, { from: a, to: b });
    return;
  }

  const aKeyed = Array.isArray(a) ? keyedItems(a) : undefined;
  const bKeyed = Array.isArray(b) ? keyedItems(b) : undefined;
  if (
    Array.isArray(a) && Array.isArray(b) && a.length > 0 && b.length > 0 &&
    (aKeyed === undefined) !== (bKeyed === undefined)
  ) {
    delta.changed.set(path, { from: a, to: b });
    return;
  }
  const keyed = aKeyed !== undefined && bKeyed !== undefined;
  const aEntries = keyed ? aKeyed : childEntries(a);
  const bEntries = keyed ? bKeyed : childEntries(b);

  const keys = [...new Set([...aEntries.keys(), ...bEntries.keys()])].sort(byPathSegment);
  for (const key of keys) {
    const childPath = joinPath(path, key);
    if (!aEntries.has(key)) {
      collectLeaves(bEntries.get(key), childPath, delta.added);
    } else if (!bEntries.has(key)) {
      collectLeaves(aEntries.get(key), childPath, delta.removed);
    } else {
      walk(aEntries.get(key), bEntries.get(key), childPath, delta);
    }
  }
}

/** Writes the leaves of a one-sided subtree. Empty containers count as leaves. */
function collectLeaves(value: unknown, path: string, bucket: Map<string, unknown>): void {
  if (isContainer(value)) {
    const entries = (Array.isArray(value) ? keyedItems(value) : undefined) ?? childEntries(value);
    if (entries.size > 0) {
      for (const key of [...entries.keys()].sort(byPathSegment)) {
        collectLeaves(entries.get(key), joinPath(path, key), bucket);
      }
      return;
    }
  }
  bucket.set(path, value);
}

/** Two arrays of uniquely identified objects are compared by id, so reordering them adds no change. */
export function diffStates(a: unknown, b: unknown): StateDelta {
  const delta: DeltaEntries = { added: new Map(), removed: new Map(), changed: new Map() };
  walk(a, b, '', delta);
  return {
    added: Object.fromEntries(delta.added),
    removed: Object.fromEntries(delta.removed),
    changed: Object.fromEntries(delta.changed),
  };
}
