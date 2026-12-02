/**
 * The probe set of the replay on the bank, and the fact table of one tree.
 *
 * The probe set has three parts. Part `a` is the observer of each gold check. Part `b` reads
 * style properties on each visual surface entry of the gold record. Part `c` reads the
 * declarations of each module that a gold check names.
 *
 * Each probe is deterministic and calls no model. The replay record `reports/differential-settlement/D0-record.md` fixes this set.
 * A style probe is built with no schema parse, so it reads a property outside the checked list of the graders.
 */
import fs from 'node:fs';
import path from 'node:path';

import ts from 'typescript';

import { runChecks, type CheckContext } from '../checks.js';
import { scrubTreePath } from '../checks/child.js';
import { matchesAny } from '../checks/glob.js';
import { ARTIFACT_DIR, READABLE_STYLE_PROPERTIES, type Check, type CheckOutcome, type CorpusItem, type ElementSnapshot, type Observation, type StyleState } from '../schema.js';
import { listTreeFiles } from '../tree.js';
import { factId, type FactKey } from './diverge.js';

/** The part of the probe set that gave a fact. */
export type ProbePart = 'a' | 'b' | 'c';

/** The probe set of one item. */
export interface ProbeSet {
  /** The gold checks and the style probes, in that order. */
  readonly checks: readonly Check[];
  /** The part of each check, by check id. */
  readonly parts: ReadonlyMap<string, ProbePart>;
  /** The module globs of the declaration probe. */
  readonly modules: readonly string[];
  /** The properties that a gold check of the item reads. */
  readonly goldProperties: readonly string[];
  /** The properties of the style probes that are outside the checked list of the graders. */
  readonly uncheckedProperties: readonly string[];
}

/** The facts of one tree, with the parts of the probe set that gave each fact. */
export interface ObservedTree {
  readonly facts: Record<string, string>;
  readonly parts: Record<string, ProbePart[]>;
}

/** A visual surface entry: a render, a viewport width, a state and a selector. */
interface SurfaceEntry {
  readonly render: string;
  readonly viewportWidth: number;
  readonly state: StyleState;
  readonly select: string;
}

/** The prefix of the id of each style probe. A gold check id never starts with it. */
const STYLE_PROBE_PREFIX = 'probe-style-';

/** The suffixes of the module files that the declaration probe reads. */
const MODULE_SUFFIXES = ['.js', '.mjs', '.cjs'];

/** Returns JSON with the keys of each object in sorted order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalJson(entry === undefined ? null : entry)).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/**
 * Returns each property that a `<style>` block of a mockup declares, sorted. A custom property
 * counts. The reader takes each `name:` inside a rule body and reads no other part of the file.
 */
export function mockupProperties(html: string): string[] {
  const properties = new Set<string>();
  for (const block of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = (block[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const body of css.matchAll(/\{([^{}]*)\}/g)) {
      for (const declaration of (body[1] ?? '').split(';')) {
        const match = /^\s*(--[A-Za-z0-9_-]+|[a-z][a-z-]*)\s*:/.exec(declaration);
        if (match?.[1] !== undefined) properties.add(match[1]);
      }
    }
  }
  return [...properties].sort();
}

/**
 * Maps declared properties to the properties that the probes read. A shorthand gives each
 * property of the checked list whose name starts with its name and a dash. Each other property
 * stays as declared. `unchecked` names each property outside the checked list of the graders.
 */
export function readableProperties(declared: readonly string[]): { readable: string[]; unchecked: string[] } {
  const readable = new Set<string>();
  const unchecked = new Set<string>();
  for (const property of declared) {
    const longhands = READABLE_STYLE_PROPERTIES.filter((name) => name.startsWith(`${property}-`));
    if (property.startsWith('--') || READABLE_STYLE_PROPERTIES.includes(property)) readable.add(property);
    else if (longhands.length > 0) for (const longhand of longhands) readable.add(longhand);
    else {
      readable.add(property);
      unchecked.add(property);
    }
  }
  return { readable: [...readable].sort(), unchecked: [...unchecked].sort() };
}

/** Returns each selector that a visual check reads. */
function selectorsOf(check: Check): string[] {
  if (check.kind === 'dom-structure') return [check.select];
  if (check.kind === 'style-token') return [check.select, ...check.alternatives.map((alternative) => alternative.select)];
  if (check.kind !== 'style-relation') return [];
  const relation = check.relation;
  if (relation.type === 'order') return [...relation.selectors];
  const operands = relation.type === 'equal' ? relation.operands : [relation.numerator, relation.denominator];
  return operands.flatMap((operand) => [operand.select, ...operand.alternatives.map((alternative) => alternative.select)]);
}

/** Returns each property that a gold check reads, sorted. */
function goldPropertiesOf(checks: readonly Check[]): string[] {
  const properties = new Set<string>();
  for (const check of checks) {
    if (check.kind === 'style-token') {
      for (const candidate of [check, ...check.alternatives]) properties.add(candidate.property);
      if (check.when !== undefined) properties.add(check.when.property);
    }
    if (check.kind === 'style-relation' && check.relation.type !== 'order') {
      const operands = check.relation.type === 'equal' ? check.relation.operands : [check.relation.numerator, check.relation.denominator];
      for (const operand of operands) {
        properties.add(operand.property);
        for (const alternative of operand.alternatives) properties.add(alternative.property);
      }
    }
  }
  return [...properties].sort();
}

/** Returns the visual surface entries of the gold checks, each one time, in the order of the checks. */
function surfaceOf(checks: readonly Check[]): SurfaceEntry[] {
  const entries = new Map<string, SurfaceEntry>();
  for (const check of checks) {
    if (check.kind !== 'dom-structure' && check.kind !== 'style-token' && check.kind !== 'style-relation') continue;
    for (const select of selectorsOf(check)) {
      const entry = { render: check.render, viewportWidth: check.viewportWidth, state: check.state, select };
      entries.set(canonicalJson(entry), entry);
    }
  }
  return [...entries.values()];
}

/** Returns the module globs of the declaration probe: each `from` of an import-graph check and each module of a behaviour call. */
function moduleGlobsOf(checks: readonly Check[]): string[] {
  const globs = new Set<string>();
  for (const check of checks) {
    if (check.kind === 'import-graph') for (const glob of check.from) globs.add(glob);
    if (check.kind === 'behaviour-call') globs.add(check.call.module);
  }
  return [...globs].sort();
}

/**
 * Builds the probe set of one item from its gold checks and the text of its mockup. With
 * `narrow`, the style probes read only the properties that a gold check of the item reads.
 */
export function probeSetOf(goldChecks: readonly Check[], mockupHtml: string | null, options: { readonly narrow?: boolean } = {}): ProbeSet {
  const goldProperties = goldPropertiesOf(goldChecks);
  const declared = readableProperties(mockupHtml === null ? [] : mockupProperties(mockupHtml));
  const vocabulary = options.narrow === true ? goldProperties : [...new Set([...goldProperties, ...declared.readable])].sort();
  const parts = new Map<string, ProbePart>();
  for (const check of goldChecks) parts.set(check.id, 'a');
  const styleProbes: Check[] = [];
  for (const entry of surfaceOf(goldChecks)) {
    for (const property of vocabulary) {
      const id = `${STYLE_PROBE_PREFIX}${styleProbes.length}`;
      const probe: Check = {
        id,
        obligationId: 'probe',
        kind: 'style-token',
        render: entry.render,
        viewportWidth: entry.viewportWidth,
        state: entry.state,
        select: entry.select,
        property,
        expect: { is: 'value', value: 'unset', tolerance: 0 },
        alternatives: [],
      };
      styleProbes.push(probe);
      parts.set(id, 'b');
    }
  }
  return { checks: [...goldChecks, ...styleProbes], parts, modules: moduleGlobsOf(goldChecks), goldProperties, uncheckedProperties: declared.unchecked };
}

/** Reads the mockup of an item, or returns null when the item has none. */
export function readMockup(itemDir: string, item: CorpusItem): string | null {
  const file = item.artifact.mockup;
  if (file === undefined || file === null) return null;
  const absolute = path.join(itemDir, ARTIFACT_DIR, file);
  return fs.existsSync(absolute) ? fs.readFileSync(absolute, 'utf8') : null;
}

/** One resolved style value as a scalar: the value, its token chain and its undecided marks. */
function styleScalar(snapshot: ElementSnapshot, property: string): string {
  const style = snapshot.styles[property];
  if (style === undefined) return '⊥';
  return canonicalJson([style.value, style.tokens, style.undecided]);
}

/** Returns the facts of one render observation, by key. */
function renderFacts(observation: Extract<Observation, { kind: 'render' }>): [FactKey, string][] {
  const base = `render ${observation.render} ${observation.viewportWidth} ${observation.state}`;
  const facts: [FactKey, string][] = [[{ target: base, name: 'loaded' }, 'true']];
  for (const [selector, matches] of Object.entries(observation.selections)) {
    const target = `${base} ${selector}`;
    facts.push([{ target, name: 'count' }, String(matches.length)]);
    facts.push([{ target, name: 'text' }, canonicalJson(matches.map((match) => match.text))]);
    facts.push([{ target, name: 'attributes' }, canonicalJson(matches.map((match) => match.attributes))]);
    facts.push([{ target, name: 'hidden' }, canonicalJson(matches.map((match) => match.hidden))]);
    facts.push([{ target, name: 'reordered' }, canonicalJson(matches.map((match) => match.reordered))]);
    const properties = new Set(matches.flatMap((match) => Object.keys(match.styles)));
    for (const property of properties) facts.push([{ target, name: `style ${property}` }, canonicalJson(matches.map((match) => styleScalar(match, property)))]);
  }
  return facts;
}

/** Returns the probe target of a check, for a check whose run gave no observation. */
function targetOfCheck(check: Check): string {
  if (check.kind === 'dom-structure' || check.kind === 'style-token' || check.kind === 'style-relation') {
    return `render ${check.render} ${check.viewportWidth} ${check.state}`;
  }
  if (check.kind === 'behaviour-call') return `behaviour ${check.call.module} ${check.call.export} ${canonicalJson(check.call.args)}`;
  if (check.kind === 'node-test') return `node-test ${check.file} ${check.testNamePattern ?? ''}`;
  if (check.kind === 'kit-effect') return `kit-effect ${check.render} ${check.module} ${check.export} ${check.select}`;
  if (check.kind === 'style-literals') return `style-literals ${check.files.join(',')}`;
  if (check.kind === 'manifest') return `manifest ${check.file}`;
  if (check.kind === 'import-graph') return `import-graph ${check.from.join(',')}`;
  return 'changed-paths';
}

/** Returns the facts that one check outcome gives. */
export function factsOfOutcome(check: Check, outcome: CheckOutcome): [FactKey, string][] {
  const observed = outcome.observed;
  if (observed === null) {
    const target = targetOfCheck(check);
    return [[{ target, name: target.startsWith('render ') ? 'loaded' : 'observed' }, target.startsWith('render ') ? 'false' : 'none']];
  }
  if (observed.kind === 'render') return renderFacts(observed);
  if (observed.kind === 'behaviour') return [[{ target: targetOfCheck(check), name: 'result' }, canonicalJson(observed.result)]];
  if (observed.kind === 'node-test') {
    const target = targetOfCheck(check);
    return [
      [{ target, name: 'exit' }, String(observed.exitCode)],
      [{ target, name: 'timedOut' }, String(observed.timedOut)],
      ...observed.passed.map((name): [FactKey, string] => [{ target, name: `test ${name}` }, 'passed']),
      ...observed.failed.map((name): [FactKey, string] => [{ target, name: `test ${name}` }, 'failed']),
    ];
  }
  if (observed.kind === 'import-graph') {
    if (check.kind !== 'import-graph') return [];
    const facts: [FactKey, string][] = [];
    for (const module of observed.modules.filter((file) => matchesAny(file, check.from))) {
      const edges = observed.edges
        .filter((edge) => edge.from === module)
        .map((edge) => canonicalJson([edge.form, edge.specifier, edge.target, [...edge.bindings].sort(), [...edge.referenced].sort()]))
        .sort();
      const opaque = observed.opaque.filter((entry) => entry.from === module).map((entry) => entry.reason).sort();
      facts.push([{ target: `import-graph ${module}`, name: 'edges' }, canonicalJson(edges)]);
      facts.push([{ target: `import-graph ${module}`, name: 'opaque' }, canonicalJson(opaque)]);
    }
    return facts;
  }
  if (observed.kind === 'kit-effect') {
    const target = targetOfCheck(check);
    return [
      [{ target, name: 'calls' }, String(observed.calls)],
      [{ target, name: 'built' }, canonicalJson(observed.selected.map((entry) => entry.built))],
    ];
  }
  if (observed.kind === 'changed-paths') {
    return [[{ target: 'changed-paths', name: 'paths' }, canonicalJson(observed.paths.map((entry) => `${entry.change} ${entry.path}`).sort())]];
  }
  if (observed.kind === 'style-literals') {
    return [[{ target: targetOfCheck(check), name: 'literals' }, canonicalJson(observed.literals.map((literal) => canonicalJson(literal)).sort())]];
  }
  return [[{ target: targetOfCheck(check), name: 'content' }, canonicalJson(observed.content)]];
}

/** Tells if a node has the `export` modifier. */
function isExported(node: ts.Node): boolean {
  return ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
}

/** Tells if a node has the `default` modifier. */
function isDefault(node: ts.Node): boolean {
  return ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword);
}

/** Tells if an expression is a function, also inside parentheses. */
function isFunctionValue(node: ts.Expression | undefined): boolean {
  if (node === undefined) return false;
  if (ts.isParenthesizedExpression(node)) return isFunctionValue(node.expression);
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

/**
 * Returns the declaration structure of one module: the sorted names of its top-level functions
 * and the sorted names of its exports. A top-level variable whose value is a function counts as a function.
 */
export function declarationsOf(text: string, fileName = 'module.js'): { functions: string[]; exports: string[] } {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const functions = new Set<string>();
  const exports = new Set<string>();
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement)) {
      const name = statement.name?.text ?? 'default';
      functions.add(name);
      if (isExported(statement)) exports.add(isDefault(statement) ? 'default' : name);
    } else if (ts.isClassDeclaration(statement)) {
      if (isExported(statement)) exports.add(isDefault(statement) ? 'default' : (statement.name?.text ?? 'default'));
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue;
        if (isFunctionValue(declaration.initializer)) functions.add(declaration.name.text);
        if (isExported(statement)) exports.add(declaration.name.text);
      }
    } else if (ts.isExportDeclaration(statement)) {
      const specifier = statement.moduleSpecifier !== undefined && ts.isStringLiteral(statement.moduleSpecifier) ? statement.moduleSpecifier.text : null;
      if (statement.exportClause === undefined) exports.add(`* from ${specifier ?? ''}`);
      else if (ts.isNamedExports(statement.exportClause)) for (const element of statement.exportClause.elements) exports.add(element.name.text);
      else exports.add(`* as ${statement.exportClause.name.text}`);
    } else if (ts.isExportAssignment(statement)) {
      exports.add('default');
    }
  }
  return { functions: [...functions].sort(), exports: [...exports].sort() };
}

/** Returns the facts of the declaration probe on one tree. */
function declarationFacts(treeDir: string, globs: readonly string[]): [FactKey, string][] {
  const facts: [FactKey, string][] = [];
  const modules = listTreeFiles(treeDir).filter((file) => MODULE_SUFFIXES.some((suffix) => file.endsWith(suffix)) && matchesAny(file, globs));
  for (const module of modules) {
    const declared = declarationsOf(fs.readFileSync(path.join(treeDir, ...module.split('/')), 'utf8'), module);
    facts.push([{ target: `module ${module}`, name: 'functions' }, canonicalJson(declared.functions)]);
    facts.push([{ target: `module ${module}`, name: 'exports' }, canonicalJson(declared.exports)]);
  }
  return facts;
}

/** Adds one fact to an observed tree. Two probes that give one key with two values are a defect. */
function addFact(observed: ObservedTree, key: FactKey, value: string, part: ProbePart, treeDir: string): void {
  const id = factId(key);
  const scrubbed = scrubTreePath(value, treeDir);
  const existing = observed.facts[id];
  if (existing !== undefined && existing !== scrubbed) throw new Error(`two probes gave the fact ${JSON.stringify(key)} two values`);
  observed.facts[id] = scrubbed;
  const parts = observed.parts[id] ?? [];
  if (!parts.includes(part)) parts.push(part);
  observed.parts[id] = parts.sort();
}

/** Runs the probe set on one tree and returns its facts. */
export async function observeTree(probeSet: ProbeSet, context: CheckContext): Promise<ObservedTree> {
  const observed: ObservedTree = { facts: {}, parts: {} };
  const outcomes = await runChecks(probeSet.checks, context);
  probeSet.checks.forEach((check, index) => {
    const outcome = outcomes[index];
    if (outcome === undefined) throw new Error(`the check ${check.id} gave no outcome`);
    for (const [key, value] of factsOfOutcome(check, outcome)) addFact(observed, key, value, probeSet.parts.get(check.id) ?? 'a', context.tree);
  });
  for (const [key, value] of declarationFacts(context.tree, probeSet.modules)) addFact(observed, key, value, 'c', context.tree);
  return observed;
}
