/**
 * The observer of the `import-graph` check: the parsed import graph of a tree.
 *
 * The TypeScript parser reads each `.js` and `.mjs` module. No step searches text, so a
 * comment or a string gives no edge. The type checker binds each use of a name to its
 * declaration. A local name that hides an import is thus not a use of that import.
 *
 * A specifier resolves to the file that Node loads. A file below a nested `package.json`
 * belongs to that package. A file below the root manifest is a file of the tree, also when
 * its name is the name of a dependency. A member read through a namespace import adds the
 * name of that member to the bindings of the edge.
 *
 * A use is a call, an argument of a call or a read of a member. An export is no use by
 * itself: it is one when an importer of the module uses the exported name. A mention that
 * does no work is recorded apart. A load that the parser cannot follow goes to the `opaque` list.
 */
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';

import ts from 'typescript';

import type { ImportEdge, ImportTarget } from '../schema.js';
import { listTreeFiles } from '../tree.js';
import { parseJson } from './child.js';
import type { ObservationOf } from './decision.js';

/** The file extensions of a module that the observer parses. */
const MODULE_PATTERN = /\.(?:js|mjs|cjs)$/;

/** The suffixes that the observer tries on a relative specifier, in order. */
const RELATIVE_SUFFIXES: readonly string[] = ['', '.js', '.mjs', '/index.js'];

/** The condition names that the observer reads in a conditional `imports` entry, in order. */
const CONDITIONS: readonly string[] = ['import', 'node', 'default'];

/** The compiler options of the in-memory program. No library and no module resolution are needed. */
const COMPILER_OPTIONS: ts.CompilerOptions = {
  allowJs: true,
  checkJs: false,
  noLib: true,
  noResolve: true,
  noEmit: true,
  types: [],
  target: ts.ScriptTarget.Latest,
  module: ts.ModuleKind.ESNext,
};

/** One edge while the observer builds it. */
interface DraftEdge {
  readonly from: string;
  readonly specifier: string;
  readonly form: ImportEdge['form'];
  readonly bindings: string[];
  readonly referenced: string[];
  readonly mentioned: string[];
}

/** One imported name of one edge. */
interface BindingRef {
  readonly edge: DraftEdge;
  readonly name: string;
}

/** What the observer read in one module. */
interface ModuleReading {
  readonly from: string;
  readonly edges: DraftEdge[];
  /** The declaration node of each imported name. */
  readonly bindings: Map<ts.Node, BindingRef>;
  /** Each imported name that the module exports again, with the name that an importer sees. */
  readonly exported: { readonly exportedAs: string; readonly binding: BindingRef }[];
  /** Each place where the module can load code that the graph does not show. */
  readonly opaque: string[];
  /** The edge of each call that loads a module. */
  readonly loaders: Map<ts.CallExpression, DraftEdge>;
}

/** The Node builtins that can load code by a path that the parser does not see. */
const LOADER_BUILTINS: readonly string[] = ['module', 'vm', 'child_process', 'worker_threads'];

/** The manifests of one tree, by the relative path of their directory. The root directory is the empty string. */
type ManifestCache = Map<string, Record<string, unknown> | null>;

/** Tells if a relative POSIX path of the tree is a file. */
function isFile(tree: string, relative: string): boolean {
  const absolute = path.resolve(tree, ...relative.split('/'));
  return fs.existsSync(absolute) && fs.statSync(absolute).isFile();
}

/** Reads the `package.json` of one directory of the tree. A missing or broken file gives null. */
function manifestOf(tree: string, directory: string, cache: ManifestCache): Record<string, unknown> | null {
  const cached = cache.get(directory);
  if (cached !== undefined) return cached;
  const relative = directory === '' ? 'package.json' : `${directory}/package.json`;
  const parsed = isFile(tree, relative) ? parseJson(fs.readFileSync(path.resolve(tree, ...relative.split('/')), 'utf8')) : undefined;
  const manifest = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  cache.set(directory, manifest);
  return manifest;
}

/** Returns the nearest directory at or above a file that holds a `package.json`, or null when there is none. */
function packageDirOf(tree: string, file: string, cache: ManifestCache): string | null {
  const segments = file.split('/').slice(0, -1);
  for (let depth = segments.length; depth >= 0; depth -= 1) {
    const directory = segments.slice(0, depth).join('/');
    if (manifestOf(tree, directory, cache) !== null) return directory;
  }
  return null;
}

/** Returns the target of a file of the tree: a file of the root package, or a file of a nested package. */
function targetOfFile(tree: string, file: string, cache: ManifestCache): ImportTarget {
  const directory = packageDirOf(tree, file, cache);
  if (directory === null || directory === '') return { kind: 'file', path: file };
  const name = manifestOf(tree, directory, cache)?.['name'];
  if (typeof name !== 'string' || name === '') return { kind: 'file', path: file };
  return { kind: 'package', name, path: file };
}

/** Returns the package name of a bare specifier: two segments with a scope, one segment with none. */
function packageNameOf(specifier: string): string {
  const segments = specifier.split('/');
  return specifier.startsWith('@') ? segments.slice(0, 2).join('/') : (segments[0] ?? specifier);
}

/** Joins a directory and a relative specifier. A path that leaves the tree gives null. */
function joinInside(directory: string, specifier: string): string | null {
  const joined = path.posix.normalize(path.posix.join(directory, specifier));
  if (joined === '.' || joined === '..' || joined.startsWith('../') || joined.startsWith('/')) return null;
  return joined.replace(/\/$/, '');
}

/** Returns the string that an `imports` entry gives. A conditional entry is read through the known conditions. */
function conditionTarget(entry: unknown): string | null {
  if (typeof entry === 'string') return entry;
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return null;
  const record = entry as Record<string, unknown>;
  for (const condition of CONDITIONS) {
    const target = conditionTarget(record[condition]);
    if (target !== null) return target;
  }
  return null;
}

/** Returns the target string of a `#name` specifier in an `imports` map. A key with one `*` is a pattern. */
function importsTarget(imports: unknown, specifier: string): string | null {
  if (typeof imports !== 'object' || imports === null || Array.isArray(imports)) return null;
  const record = imports as Record<string, unknown>;
  if (Object.hasOwn(record, specifier)) return conditionTarget(record[specifier]);
  for (const key of Object.keys(record)) {
    const star = key.indexOf('*');
    if (star === -1) continue;
    const head = key.slice(0, star);
    const tail = key.slice(star + 1);
    if (specifier.length < key.length - 1 || !specifier.startsWith(head) || !specifier.endsWith(tail)) continue;
    const target = conditionTarget(record[key]);
    if (target !== null) return target.split('*').join(specifier.slice(head.length, specifier.length - tail.length));
  }
  return null;
}

/** Returns a relative specifier as the path that Node loads: no query, no fragment, and each percent escape decoded. */
function loadedPath(specifier: string): string {
  const bare = specifier.replace(/[?#].*$/, '');
  try {
    return decodeURIComponent(bare);
  } catch {
    return bare;
  }
}

/** Resolves one specifier of one module, as the README of the benchmark states. */
function resolveSpecifier(tree: string, from: string, specifier: string, cache: ManifestCache): ImportTarget {
  const fromDir = from.split('/').slice(0, -1).join('/');
  if (specifier === '.' || specifier === '..' || specifier.startsWith('./') || specifier.startsWith('../')) {
    const relative = loadedPath(specifier).replace(/\/$/, '');
    for (const suffix of RELATIVE_SUFFIXES) {
      const candidate = joinInside(fromDir, `${relative}${suffix}`);
      if (candidate !== null && isFile(tree, candidate)) return targetOfFile(tree, candidate, cache);
    }
    return { kind: 'unresolved' };
  }
  if (specifier.startsWith('#')) {
    const directory = packageDirOf(tree, from, cache);
    if (directory === null) return { kind: 'unresolved' };
    const target = importsTarget(manifestOf(tree, directory, cache)?.['imports'], specifier);
    if (target === null) return { kind: 'unresolved' };
    if (!target.startsWith('./')) return { kind: 'package', name: packageNameOf(target), path: null };
    const file = joinInside(directory, target);
    return file !== null && isFile(tree, file) ? targetOfFile(tree, file, cache) : { kind: 'unresolved' };
  }
  if (specifier.startsWith('node:')) return { kind: 'builtin', name: specifier.slice('node:'.length) };
  if (builtinModules.includes(specifier)) return { kind: 'builtin', name: specifier };
  if (specifier.startsWith('/') || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(specifier)) return { kind: 'unresolved' };
  return { kind: 'package', name: packageNameOf(specifier), path: null };
}

/** Adds a name to a list one time. */
function addOnce(list: string[], name: string): void {
  if (!list.includes(name)) list.push(name);
}

/** Returns the text of a module specifier node, or null when it is not a string literal. */
function literalText(node: ts.Node | undefined): string | null {
  return node !== undefined && ts.isStringLiteralLike(node) && node.text !== '' ? node.text : null;
}

/** Makes one edge with no binding. */
function draftEdge(from: string, specifier: string, form: ImportEdge['form']): DraftEdge {
  return { from, specifier, form, bindings: [], referenced: [], mentioned: [] };
}

/** Reads one `import` declaration. It records the edge and the declaration node of each imported name. */
function readImport(node: ts.ImportDeclaration, reading: ModuleReading): void {
  const specifier = literalText(node.moduleSpecifier);
  if (specifier === null) return;
  const edge = draftEdge(reading.from, specifier, 'static');
  reading.edges.push(edge);
  const clause = node.importClause;
  if (clause === undefined) return;
  if (clause.name !== undefined) {
    addOnce(edge.bindings, 'default');
    reading.bindings.set(clause, { edge, name: 'default' });
  }
  const named = clause.namedBindings;
  if (named === undefined) return;
  if (ts.isNamespaceImport(named)) {
    addOnce(edge.bindings, '*');
    reading.bindings.set(named, { edge, name: '*' });
    return;
  }
  for (const element of named.elements) {
    const name = (element.propertyName ?? element.name).text;
    addOnce(edge.bindings, name);
    reading.bindings.set(element, { edge, name });
  }
}

/** Reads one `export ... from` declaration. Each name goes to the export table of the module, and it is no use by itself. */
function readReexport(node: ts.ExportDeclaration, reading: ModuleReading): void {
  const specifier = literalText(node.moduleSpecifier);
  if (specifier === null) return;
  const edge = draftEdge(reading.from, specifier, 'reexport');
  reading.edges.push(edge);
  const clause = node.exportClause;
  if (clause === undefined || !ts.isNamedExports(clause)) {
    addOnce(edge.bindings, '*');
    reading.exported.push({ exportedAs: clause === undefined ? '*' : clause.name.text, binding: { edge, name: '*' } });
    return;
  }
  for (const element of clause.elements) {
    const name = (element.propertyName ?? element.name).text;
    addOnce(edge.bindings, name);
    reading.exported.push({ exportedAs: element.name.text, binding: { edge, name } });
  }
}

/** Returns an expression with each round bracket and each `await` around it removed. */
function unwrapped(node: ts.Expression): ts.Expression {
  let current = node;
  while (ts.isParenthesizedExpression(current) || ts.isAwaitExpression(current)) current = current.expression;
  return current;
}

/** Tells if a call loads a module: `import()`, `require()` or a call of the result of `createRequire()`. */
function loaderForm(node: ts.CallExpression): 'dynamic' | 'require' | null {
  if (node.expression.kind === ts.SyntaxKind.ImportKeyword) return 'dynamic';
  const callee = unwrapped(node.expression);
  if (ts.isIdentifier(callee) && callee.text === 'require') return 'require';
  if (ts.isCallExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === 'createRequire') return 'require';
  return null;
}

/** Reads one call that loads a module. A call with no string literal goes to the opaque list. Returns the edge. */
function readLoader(node: ts.CallExpression, reading: ModuleReading): DraftEdge | null {
  const form = loaderForm(node);
  if (form === null) return null;
  const known = reading.loaders.get(node);
  if (known !== undefined) return known;
  const specifier = literalText(node.arguments[0]);
  if (specifier === null) {
    reading.opaque.push(`a ${form === 'dynamic' ? 'import()' : 'require()'} call with no string literal`);
    return null;
  }
  const edge = draftEdge(reading.from, specifier, form);
  reading.edges.push(edge);
  reading.loaders.set(node, edge);
  return edge;
}

/**
 * Reads one variable that takes a loaded module or a namespace import. A destructuring
 * pattern gives one named binding for each of its names. A plain name is a namespace binding.
 */
function readVariable(node: ts.VariableDeclaration, reading: ModuleReading, checker: ts.TypeChecker): void {
  if (node.initializer === undefined) return;
  const source = unwrapped(node.initializer);
  let edge: DraftEdge | null = null;
  if (ts.isCallExpression(source)) edge = readLoader(source, reading);
  else if (ts.isIdentifier(source)) {
    const binding = (checker.getSymbolAtLocation(source)?.declarations ?? []).map((declaration) => reading.bindings.get(declaration)).find((found) => found?.name === '*');
    edge = binding?.edge ?? null;
  }
  if (edge === null) return;
  if (ts.isIdentifier(node.name)) {
    if (ts.isCallExpression(source)) {
      addOnce(edge.bindings, '*');
      reading.bindings.set(node, { edge, name: '*' });
    }
    return;
  }
  if (!ts.isObjectBindingPattern(node.name)) return;
  for (const element of node.name.elements) {
    const key = element.propertyName ?? element.name;
    if (element.dotDotDotToken !== undefined || !ts.isIdentifier(key)) continue;
    addOnce(edge.bindings, key.text);
    reading.bindings.set(element, { edge, name: key.text });
  }
}

/** Returns the symbol that an identifier refers to. A shorthand property and a local export name refer to their value. */
function symbolOf(checker: ts.TypeChecker, node: ts.Identifier): ts.Symbol | undefined {
  const parent = node.parent;
  if (ts.isShorthandPropertyAssignment(parent)) return checker.getShorthandAssignmentValueSymbol(parent);
  if (ts.isExportSpecifier(parent)) return checker.getExportSpecifierLocalTargetSymbol(parent);
  return checker.getSymbolAtLocation(node);
}

/** Returns the member name that an expression reads from a namespace, or null. */
function memberRead(node: ts.Identifier): string | null {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.expression === node) return parent.name.text;
  if (ts.isElementAccessExpression(parent) && parent.expression === node) return literalText(parent.argumentExpression);
  return null;
}

/** Returns the outermost literal that holds a node as a member, or the node itself when no literal holds it. */
function outerLiteral(node: ts.Node): ts.Node {
  let current = node;
  for (;;) {
    const parent = current.parent;
    const member = ts.isShorthandPropertyAssignment(parent) || ts.isSpreadElement(parent) || ts.isSpreadAssignment(parent) || (ts.isPropertyAssignment(parent) && parent.initializer === current);
    if (member) current = parent;
    else if (ts.isObjectLiteralExpression(parent) || ts.isArrayLiteralExpression(parent)) current = parent;
    else return current;
  }
}

/**
 * Tells how one expression uses a binding. A member of a literal is read as that literal.
 * `export`: an export statement names it, or it is the value of an exported variable.
 * `mention`: it is the value of a variable, a statement by itself, or the operand of
 * `typeof` or `void`. `use`: each other place, such as a call, an argument of a call or a
 * read of a member.
 */
function useOf(node: ts.Node): 'use' | 'export' | 'mention' {
  if (ts.isShorthandPropertyAssignment(node.parent)) return useOf(outerLiteral(node.parent));
  const literal = outerLiteral(node);
  if (literal !== node) return useOf(literal);
  const parent = node.parent;
  if (ts.isExportSpecifier(parent) || ts.isExportAssignment(parent)) return 'export';
  if (ts.isParenthesizedExpression(parent) || ts.isAwaitExpression(parent) || ts.isNonNullExpression(parent)) return useOf(parent);
  if (ts.isVariableDeclaration(parent) && parent.initializer === node) {
    const statement = parent.parent.parent;
    const exported = ts.isVariableStatement(statement) && (statement.modifiers ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
    return exported ? 'export' : 'mention';
  }
  if (ts.isExpressionStatement(parent) || ts.isTypeOfExpression(parent) || ts.isVoidExpression(parent)) return 'mention';
  return 'use';
}

/** Records one use of an identifier when it refers to an imported name. */
function readUse(node: ts.Identifier, checker: ts.TypeChecker, reading: ModuleReading): void {
  for (const declaration of symbolOf(checker, node)?.declarations ?? []) {
    const binding = reading.bindings.get(declaration);
    if (binding === undefined || declaration === node.parent) continue;
    const member = binding.name === '*' ? memberRead(node) : null;
    const use = useOf(member === null ? node : node.parent);
    if (use === 'export') {
      const specifier = node.parent;
      if (ts.isExportSpecifier(specifier)) reading.exported.push({ exportedAs: specifier.name.text, binding });
      else if (ts.isExportAssignment(specifier)) reading.exported.push({ exportedAs: 'default', binding });
      continue;
    }
    const target = use === 'use' ? binding.edge.referenced : binding.edge.mentioned;
    if (member === null) {
      addOnce(target, binding.name);
      continue;
    }
    addOnce(binding.edge.bindings, member);
    addOnce(target, member);
    addOnce(binding.edge.mentioned, '*');
  }
}

/** Reads each edge of one module, in source order, with its export table and its opaque loads. */
function readModule(source: ts.SourceFile, from: string, checker: ts.TypeChecker): ModuleReading {
  const reading: ModuleReading = { from, edges: [], bindings: new Map(), exported: [], opaque: [], loaders: new Map() };
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      readImport(node, reading);
      return;
    }
    if (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined) {
      readReexport(node, reading);
      return;
    }
    if (ts.isVariableDeclaration(node)) readVariable(node, reading, checker);
    if (ts.isCallExpression(node)) readLoader(node, reading);
    ts.forEachChild(node, visit);
  };
  visit(source);
  const use = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isIdentifier(node)) readUse(node, checker, reading);
    ts.forEachChild(node, use);
  };
  use(source);
  return reading;
}

/** Builds a program over the modules of a tree. The host serves the texts from memory. */
function createProgram(texts: ReadonlyMap<string, string>): ts.Program {
  const sources = new Map<string, ts.SourceFile>();
  for (const [name, text] of texts) {
    sources.set(name, ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS));
  }
  const host: ts.CompilerHost = {
    fileExists: (name) => sources.has(name),
    readFile: (name) => texts.get(name),
    getSourceFile: (name) => sources.get(name),
    getDefaultLibFileName: () => 'lib.d.ts',
    writeFile: () => undefined,
    getCurrentDirectory: () => '/',
    getCanonicalFileName: (name) => name,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
  };
  return ts.createProgram({ rootNames: [...texts.keys()], options: COMPILER_OPTIONS, host });
}

/** One module with its final edges, in the order of its drafts. */
interface ResolvedModule {
  readonly reading: ModuleReading;
  readonly targets: ImportTarget[];
}

/**
 * Carries each use through the export tables. A module that exports an imported name again
 * uses it when an importer of that module uses the exported name. The loop ends when no list grows.
 */
function propagateExports(modules: ReadonlyMap<string, ResolvedModule>): void {
  let grew = true;
  const carry = (from: readonly string[], to: string[], seen: string, mapped: string): void => {
    if (from.includes(seen) && !to.includes(mapped)) {
      to.push(mapped);
      grew = true;
    }
  };
  while (grew) {
    grew = false;
    for (const importer of modules.values()) {
      for (const [index, edge] of importer.reading.edges.entries()) {
        const target = importer.targets[index];
        const exporter = target?.kind === 'file' ? modules.get(target.path) : undefined;
        if (exporter === undefined) continue;
        for (const name of edge.bindings) {
          for (const entry of exporter.reading.exported) {
            if (entry.exportedAs !== name && entry.exportedAs !== '*') continue;
            const mapped = entry.binding.name === '*' && entry.exportedAs === '*' ? name : entry.binding.name;
            if (mapped !== '*') addOnce(entry.binding.edge.bindings, mapped);
            carry(edge.referenced, entry.binding.edge.referenced, name, mapped);
            carry(edge.mentioned, entry.binding.edge.mentioned, name, mapped);
          }
        }
      }
    }
  }
}

/** Parses each module of a tree and returns its import graph. The modules and the edges are in a stable order. */
export function observeImportGraph(tree: string): ObservationOf<'import-graph'> {
  const modules = listTreeFiles(tree).filter((file) => MODULE_PATTERN.test(file) && isFile(tree, file));
  const texts = new Map<string, string>();
  for (const file of modules) texts.set(`/${file}`, fs.readFileSync(path.resolve(tree, ...file.split('/')), 'utf8'));
  const program = createProgram(texts);
  const checker = program.getTypeChecker();
  const cache: ManifestCache = new Map();
  const resolved = new Map<string, ResolvedModule>();
  for (const file of modules) {
    const source = program.getSourceFile(`/${file}`);
    if (source === undefined) continue;
    const reading = readModule(source, file, checker);
    resolved.set(file, { reading, targets: reading.edges.map((draft) => resolveSpecifier(tree, file, draft.specifier, cache)) });
  }
  propagateExports(resolved);
  const edges: ImportEdge[] = [];
  const opaque: { from: string; reason: string }[] = [];
  for (const [file, { reading, targets }] of resolved) {
    for (const reason of reading.opaque) opaque.push({ from: file, reason });
    for (const [index, draft] of reading.edges.entries()) {
      const target = targets[index] ?? { kind: 'unresolved' };
      if (target.kind === 'builtin' && LOADER_BUILTINS.includes(target.name)) opaque.push({ from: file, reason: `an import of node:${target.name}, which can load code` });
      edges.push({
        from: draft.from,
        specifier: draft.specifier,
        form: draft.form,
        target,
        bindings: draft.bindings,
        referenced: draft.bindings.filter((name) => draft.referenced.includes(name)),
        mentioned: draft.bindings.filter((name) => draft.mentioned.includes(name) && !draft.referenced.includes(name)),
      });
    }
  }
  return { kind: 'import-graph', modules, edges, opaque };
}
