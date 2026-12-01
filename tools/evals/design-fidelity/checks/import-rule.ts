/**
 * The predicate of the `import-graph` check.
 *
 * It reads a recorded import graph. An edge matches a package target by the name of the
 * package that the specifier resolves to, never by the text of the specifier. A local
 * module with the name of a dependency is a file edge, so it does not match the package.
 */
import type { ImportEdge } from '../schema.js';
import { fail, pass, undecided } from './decision.js';
import type { CheckOf, Decision, ObservationOf } from './decision.js';
import { matchesAny } from './glob.js';

/** Tells if an edge reaches the target of the check. */
function matchesTarget(check: CheckOf<'import-graph'>, edge: ImportEdge): boolean {
  if (check.target.kind === 'package') return edge.target.kind === 'package' && edge.target.name === check.target.name;
  return edge.target.kind === 'file' && matchesAny(edge.target.path, check.target.paths);
}

/** Returns each module that an importer reaches through file edges. The importer itself is the first one. */
function reachable(importer: string, edgesOf: ReadonlyMap<string, readonly ImportEdge[]>): string[] {
  const seen = new Set<string>([importer]);
  const queue = [importer];
  for (let index = 0; index < queue.length; index += 1) {
    for (const edge of edgesOf.get(queue[index] ?? '') ?? []) {
      if (edge.target.kind !== 'file' || seen.has(edge.target.path)) continue;
      seen.add(edge.target.path);
      queue.push(edge.target.path);
    }
  }
  return queue;
}

/** How one module meets a `present` check: with a use, with a mention only, or not. */
type Hit = 'used' | 'mentioned' | 'none';

/**
 * Tells how the matching edges of one module meet the check. Each name of `bindings` must
 * be imported. With `referenced`, each name needs a use, and a check with no name needs one
 * used binding. A binding that the module only mentions gives `mentioned`.
 */
function hitOf(check: CheckOf<'import-graph'>, matching: readonly ImportEdge[]): Hit {
  if (matching.length === 0) return 'none';
  const bindings = new Set(matching.flatMap((edge) => edge.bindings));
  const referenced = new Set(matching.flatMap((edge) => edge.referenced));
  const mentioned = new Set(matching.flatMap((edge) => [...edge.referenced, ...edge.mentioned]));
  if (!check.bindings.every((name) => bindings.has(name))) return 'none';
  if (!check.referenced) return 'used';
  const needs = (uses: ReadonlySet<string>): boolean => (check.bindings.length === 0 ? [...uses].some((name) => name !== '*') : check.bindings.every((name) => uses.has(name)));
  if (needs(referenced)) return 'used';
  return needs(mentioned) ? 'mentioned' : 'none';
}

/** Returns the best hit of a list: a use before a mention, a mention before none. */
function bestHit(hits: readonly Hit[]): Hit {
  if (hits.includes('used')) return 'used';
  return hits.includes('mentioned') ? 'mentioned' : 'none';
}

/**
 * Decides an `import-graph` check on one recorded graph. An `absent` check gives `error`
 * when no edge matches and an importer can load code that the graph does not show. A
 * `present` check gives `error` when a binding has a mention and no use.
 */
export function decideImportGraph(check: CheckOf<'import-graph'>, observed: ObservationOf<'import-graph'>): Decision {
  const edgesOf = new Map<string, ImportEdge[]>();
  for (const edge of observed.edges) edgesOf.set(edge.from, [...(edgesOf.get(edge.from) ?? []), edge]);
  const named = (edge: ImportEdge): boolean => check.specifiers.length === 0 || check.specifiers.includes(edge.specifier);
  const matchingOf = (module: string): ImportEdge[] => (edgesOf.get(module) ?? []).filter((edge) => matchesTarget(check, edge));
  const scope = (importer: string): string[] => (check.reach === 'transitive' ? reachable(importer, edgesOf) : [importer]);
  const importers = observed.modules.filter((module) => matchesAny(module, check.from));
  const target = check.target.kind === 'package' ? `the package ${check.target.name}` : `the files ${check.target.paths.join(', ')}`;

  if (check.expect === 'absent') {
    const offenders = importers.filter((importer) => scope(importer).some((module) => matchingOf(module).length > 0));
    if (offenders.length > 0) return fail(`${offenders.join(', ')} imports ${target}`);
    const hidden: string[] = [];
    for (const module of new Set(importers.flatMap(scope))) {
      for (const entry of observed.opaque) if (entry.from === module) hidden.push(`${module}: ${entry.reason}`);
      for (const edge of edgesOf.get(module) ?? []) {
        if (edge.target.kind === 'unresolved' && edge.specifier.startsWith('.')) hidden.push(`${module}: the specifier ${edge.specifier} does not resolve`);
      }
    }
    return hidden.length === 0 ? pass() : undecided(`the graph does not show each load: ${hidden.join('; ')}`);
  }
  const hits = new Map(importers.map((importer): [string, Hit] => [importer, bestHit(scope(importer).map((module) => hitOf(check, matchingOf(module).filter(named))))]));
  const wanted = check.bindings.length === 0 ? '' : ` with ${check.referenced ? 'a use of ' : ''}${check.bindings.join(', ')}`;
  const through = check.specifiers.length === 0 ? '' : ` through ${check.specifiers.join(' or ')}`;
  const weak = importers.filter((importer) => hits.get(importer) === 'mentioned');
  const unsure = undecided(`${weak.join(', ')} names ${check.bindings.join(', ') || 'a binding'} of ${target} and does not call it`);
  if (importers.length === 0) return fail(`no module matches ${check.from.join(', ')}`);
  if (check.quantifier === 'every') {
    const misses = importers.filter((importer) => hits.get(importer) === 'none');
    if (misses.length > 0) return fail(`${misses.join(', ')} has no import of ${target}${through}${wanted}`);
    return weak.length === 0 ? pass() : unsure;
  }
  if ([...hits.values()].includes('used')) return pass();
  return weak.length > 0 ? unsure : fail(`no module of ${check.from.join(', ')} has an import of ${target}${through}${wanted}`);
}
