/**
 * Two import censuses over the shipped source.
 *
 * - Layering: each first-party import edge resolves to a source and a target
 *   layer. A governed layer that imports a layer outside its allowance fails as
 *   `FORBIDDEN_IMPORT`. An allowance that no edge uses fails as
 *   `STALE_LAYER_ALLOWANCE`. A layer without a row is ungoverned.
 * - Declaration seam: a module that imports the declaration contract must not
 *   also import a declaration store. See {@link DECLARATION_SEAM}.
 *
 * The seam rule is a separate census, because a layer allowance is
 * unconditional and sees only first-party edges.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';

import {
  EXCLUDED_DIRS,
  isScannableFile,
  extractImportSpecifiers,
  type ModuleLexer,
} from '../../../../src/architecture/effect-ledger.js';

/** A resolved first-party cross-directory import edge. */
export interface LayerEdge {
  /** Repo-relative-to-scan-root source module, forward-slashed. */
  readonly module: string;
  /** The importing module's layer (longest declared prefix, else first path segment or `<root>`). */
  readonly sourceLayer: string;
  /** The resolved target module, forward-slashed. */
  readonly targetModule: string;
  /** The target module's layer (longest declared prefix, else first path segment or `<root>`). */
  readonly targetLayer: string;
  /** The raw import specifier that produced the edge. */
  readonly specifier: string;
}

/** A declared allowance: `layer` can import only the layers in `allow`. */
export interface LayerAllowance {
  /** The governed source id (a first-level directory, a nested prefix, or `<root>`). */
  readonly layer: string;
  /** The exact set of directories `layer` is permitted to import. */
  readonly allow: readonly string[];
  /** Why this layer's dependency surface is bounded the way it is. */
  readonly note: string;
}

export type LayerBoundaryDiagnostic =
  | {
      readonly code: 'FORBIDDEN_IMPORT';
      readonly module: string;
      readonly sourceLayer: string;
      readonly targetModule: string;
      readonly targetLayer: string;
      readonly message: string;
    }
  | {
      readonly code: 'STALE_LAYER_ALLOWANCE';
      readonly layer: string;
      readonly target: string;
      readonly message: string;
    };

export interface LayerBoundaryResult {
  readonly ok: boolean;
  readonly edgeCount: number;
  readonly diagnostics: readonly LayerBoundaryDiagnostic[];
}

/**
 * The layer of each root-level shipped file. Root files count like any other
 * layer, so the census can govern `registry.ts`. `<root>` cannot collide with a
 * directory name, because it is not a legal path segment on Windows.
 */
export const ROOT_LAYER = '<root>';

/**
 * Returns the layer of a module: the longest declared id that is a path prefix
 * of it, else the first path segment. With the longest match, a row can name a
 * nested layer such as `adapters/mcp`, so an edge between two nested siblings
 * is visible. A declared `utils` still owns all of `utils/`.
 */
export function layerOf(module: string, declaredIds: readonly string[] = []): string {
  let owner: string | undefined;
  for (const id of declaredIds) {
    if (module !== id && !module.startsWith(`${id}/`)) continue;
    if (owner === undefined || id.length > owner.length) owner = id;
  }
  if (owner !== undefined) return owner;
  const slash = module.indexOf('/');
  return slash === -1 ? ROOT_LAYER : module.slice(0, slash);
}

/** A root-level shipped file (no directory segment) — a shared-root surface. */
export function isRootFile(module: string): boolean {
  return !module.includes('/');
}

/** The declared layer ids of an allowance table, for {@link layerOf}. */
export function declaredLayerIds(
  allowances: readonly LayerAllowance[] = LAYER_ALLOWED_IMPORTS,
): readonly string[] {
  return allowances.map((a) => a.layer);
}

/**
 * Resolve a relative import specifier against the importing module to a
 * repo-relative, forward-slashed target module path. Returns `undefined` for a
 * non-first-party specifier (bare package / `node:` builtin) or one that escapes
 * the scan root. The NodeNext `.js` specifier is mapped back to its `.ts` source.
 */
export function resolveTarget(module: string, specifier: string): string | undefined {
  if (!specifier.startsWith('.')) return undefined;
  const stack = module.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (stack.length === 0) return undefined;
      stack.pop();
      continue;
    }
    stack.push(part);
  }
  if (stack.length === 0) return undefined;
  return stack.join('/').replace(/\.(js|jsx|mjs|cjs)$/, '.ts');
}

/**
 * Lists the first-party cross-layer import edges of one module. The specifiers
 * come from the lexer port through {@link extractImportSpecifiers}, so a name in
 * prose is not an edge. It skips intra-layer edges. Type-only imports and
 * `import('…')` type queries are edges, because the question is layering, not
 * runtime effect.
 */
export function detectLayerEdges(
  module: string,
  source: string,
  lex: ModuleLexer,
  declaredIds: readonly string[] = [],
): LayerEdge[] {
  const sourceLayer = layerOf(module, declaredIds);
  const edges: LayerEdge[] = [];
  const seen = new Set<string>();
  for (const specifier of extractImportSpecifiers(source, lex)) {
    const targetModule = resolveTarget(module, specifier);
    if (targetModule === undefined) continue;
    const targetLayer = layerOf(targetModule, declaredIds);
    if (targetLayer === sourceLayer) continue;
    const key = `${targetModule}\u0000${specifier}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push({ module, sourceLayer, targetModule, targetLayer, specifier });
  }
  return edges;
}

async function collectScannableFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (EXCLUDED_DIRS.has(entry.name)) continue;
        await walk(join(dir, entry.name));
      } else if (entry.isFile() && isScannableFile(entry.name)) {
        files.push(join(dir, entry.name));
      }
    }
  };
  await walk(root);
  return files.sort();
}

/** Scan the shipped source under `sourceRoot` and enumerate every layer edge. */
export async function scanLayerEdges(
  sourceRoot: string,
  lex: ModuleLexer,
  declaredIds: readonly string[] = [],
): Promise<readonly LayerEdge[]> {
  const files = await collectScannableFiles(sourceRoot);
  const perFile = await Promise.all(
    files.map(async (file) => {
      const module = relative(sourceRoot, file).replaceAll('\\', '/');
      return detectLayerEdges(module, await readFile(file, 'utf8'), lex, declaredIds);
    }),
  );
  return Object.freeze(
    perFile.flat().sort((a, b) =>
      a.module === b.module
        ? a.targetModule < b.targetModule
          ? -1
          : 1
        : a.module < b.module
          ? -1
          : 1,
    ),
  );
}

/**
 * Pure layering verdict over an edge set and an allowance set. It reports
 * `FORBIDDEN_IMPORT` for an edge from a governed layer to a layer that the row
 * does not allow. It reports `STALE_LAYER_ALLOWANCE` for an allowance that no
 * edge uses. It skips an edge from an ungoverned layer.
 */
export function runLayerBoundaryCensus(
  edges: readonly LayerEdge[],
  allowances: readonly LayerAllowance[] = LAYER_ALLOWED_IMPORTS,
): LayerBoundaryResult {
  const byLayer = new Map<string, ReadonlySet<string>>();
  for (const allowance of allowances) byLayer.set(allowance.layer, new Set(allowance.allow));

  const diagnostics: LayerBoundaryDiagnostic[] = [];

  for (const edge of edges) {
    const allow = byLayer.get(edge.sourceLayer);
    if (allow === undefined) continue;
    if (allow.has(edge.targetLayer)) continue;
    diagnostics.push({
      code: 'FORBIDDEN_IMPORT',
      module: edge.module,
      sourceLayer: edge.sourceLayer,
      targetModule: edge.targetModule,
      targetLayer: edge.targetLayer,
      message:
        `Forbidden import: "${edge.module}" (layer "${edge.sourceLayer}") imports ` +
        `"${edge.targetModule}" (layer "${edge.targetLayer}"). The "${edge.sourceLayer}" ` +
        `layer may only import [${[...allow].sort().join(', ') || '<none>'}]. ` +
        `Break the dependency or widen LAYER_ALLOWED_IMPORTS for "${edge.sourceLayer}".`,
    });
  }

  for (const allowance of allowances) {
    for (const target of allowance.allow) {
      const live = edges.some(
        (edge) => edge.sourceLayer === allowance.layer && edge.targetLayer === target,
      );
      if (!live) {
        diagnostics.push({
          code: 'STALE_LAYER_ALLOWANCE',
          layer: allowance.layer,
          target,
          message:
            `Layer allowance "${allowance.layer}" -> "${target}" is exercised by no live ` +
            `import — stale cover. Remove it from LAYER_ALLOWED_IMPORTS or restore the edge.`,
        });
      }
    }
  }

  return Object.freeze({
    ok: diagnostics.length === 0,
    edgeCount: edges.length,
    diagnostics,
  });
}

/**
 * Collects the live layer edges and returns the census verdict for the real
 * tree. The declared ids come from the table that the census judges with, so a
 * new nested row governs its layer at once.
 */
export async function auditLayerBoundaries(
  sourceRoot: string,
  lex: ModuleLexer,
  allowances: readonly LayerAllowance[] = LAYER_ALLOWED_IMPORTS,
): Promise<LayerBoundaryResult> {
  const edges = await scanLayerEdges(sourceRoot, lex, declaredLayerIds(allowances));
  return runLayerBoundaryCensus(edges, allowances);
}

/** Builds one {@link LayerAllowance}. */
const allowance = (layer: string, allow: readonly string[], note: string): LayerAllowance => ({
  layer,
  allow: Object.freeze([...allow]),
  note,
});

/**
 * The declared layering, one row for each governed layer. Each `allow` is the
 * exact measured outbound surface. Thus a new edge fails as `FORBIDDEN_IMPORT`,
 * and a removed edge fails as `STALE_LAYER_ALLOWANCE`. A wide row records how
 * coupled that layer is, and the census keeps it from growing.
 */
export const LAYER_ALLOWED_IMPORTS: readonly LayerAllowance[] = Object.freeze([
  allowance('utils', [], 'Foundation leaf — cross-OS/process/format primitives; imports no first-party directory.'),
  allowance('testgen', [], 'Standalone generation helper. Its inputs and results belong to its own contract.'),
  allowance('ndjson', [], 'Foundation leaf — NDJSON framing primitives; imports no first-party directory.'),

  /**
   * Layer L9 in `tools/audit/layer-map.json`. Cooperative agents read worktrees
   * and reconcile historical launches, so the edges to verbs, workflow and events are intended.
   */
  allowance(
    'runtime',
    ['events', 'utils', 'verbs', 'workflow', ROOT_LAYER],
    'L9 cooperative agents — reads worktrees and reconciles historical launches through the verb surface, the workflow primitives and the event store.',
  ),
  allowance(
    'runbooks',
    [],
    'The three kept runbook definitions and their types import no first-party directory. The runbook ' +
      'handler that rendered step schemas through a utility retired with the runbook action.',
  ),
  allowance(
    'projections',
    [
      'contract', 'dispatch', 'events', 'storage', 'utils', 'workflow',
      ROOT_LAYER,
    ],
    'The WIDEST allowance in this table, and deliberately so: task 012 folded ' +
      'views/, telemetry/, quality/, session/ and task-store/ into projections/, so this ' +
      'layer now carries the UNION of five directories\' import surfaces. Every edge here ' +
      'existed before the fold — `views/` has always called into the verb layer and workflow — ' +
      'but each was invisible to this census while the five had separate layer names and ' +
      'their couplings read as ordinary cross-layer traffic. Phase 1 is a pure move with ' +
      'zero semantic edits, so the surface is RECORDED here rather than narrowed. That the ' +
      'read side reaches the verb layer at all is the finding; acting on it is separate work, ' +
      'and this row is what keeps it measurable in the meantime.',
  ),
  allowance(
    'cli',
    ['events', 'ndjson'],
    'CLI surface reads event state and frames it as NDJSON for `inspect --follow`. The task-polling ' +
      'follow mode of the retired workflow views left with its `contract` and `projections` edges.',
  ),
  allowance('review', [], 'The check catalog of the critic segment imports no first-party directory. The review triage handlers that read event state retired.'),
  allowance('architecture', [], 'The effect ledger classifies effects without dependencies on other layers.'),
  allowance(
    'describe',
    [ROOT_LAYER, 'config', 'events', 'utils', 'workflow'],
    'Self-description renders the workflow + event vocabulary. Its edge to the adapters facade was ' +
      'only the schema converter, which is now a foundation leaf.',
  ),
  allowance(
    'install',
    ['runtime', 'storage', 'utils'],
    'Installer wiring; the ONLY governed layer with no root-surface edge, so a new one is a real change.',
  ),
  allowance(
    'storage',
    [ROOT_LAYER, 'events', 'projections', 'utils', 'workflow'],
    'Persistence reaches the event store and the projections it materialises.',
  ),
  allowance(
    'config',
    [ROOT_LAYER, 'utils', 'verbs', 'workflow'],
    'Config resolution reaches the verb surface — the narrowest row that is arguably inverted, and now visible. ' +
      'Data-only startup removed the view and tool registrars, so config no longer reaches the projections or ' +
      'the action-contract declaration.',
  ),
  allowance(
    'contract',
    [ROOT_LAYER, 'dispatch', 'utils', 'workflow'],
    'The contract layer reaches dispatch, shared utilities and workflow admission.',
  ),
  allowance(
    'lifecycle',
    ['config', 'runtime', 'utils'],
    'Runtime version, verification command and receipt verifier entry points. The verifier uses the canonical JSON and row hash leaves.',
  ),
  allowance(
    ROOT_LAYER,
    [
      'adapters/cli', 'contract', 'dispatch', 'events', 'lifecycle',
      'projections', 'registry', 'storage', 'utils', 'verbs', 'workflow',
    ],
    'The shared-root surface itself. It was dominated by `registry.ts`, the largest module in the ' +
      'tree, and this row is what made decomposing it a MEASURABLE change: when the declarations ' +
      'moved into `registry/`, the `config` and `runtime` edges here went stale and had to be ' +
      'dropped, because the only root file drawing them was the one that moved. What is left is ' +
      'what the remaining root files genuinely draw, plus the single edge to `registry` itself.',
  ),
  allowance(
    'registry',
    [
      'contract', 'events', 'projections', 'runtime', 'verbs', 'workflow', ROOT_LAYER,
    ],
    'The tool-declaration authority, split out of the root surface. It is WIDE and cannot honestly ' +
      'be narrow: an action declares the schema of what it accepts, so the declarations reference ' +
      'schema shapes owned by nearly every layer they describe. The edges are references to ' +
      'SCHEMAS, not calls into behavior, which is the distinction that makes this width acceptable ' +
      'where the same set would be alarming on a layer that executes. Governed rather than left ' +
      'implicit so a declaration that starts importing a handler trips the row.',
  ),
  allowance(
    'adapters',
    ['events'],
    'The IO facade remainder after the nested cli/mcp rows took their own edges. What is left ' +
      'under this id is `adapters/channel/` — the transport — which reaches the delivery algebra ' +
      'and priority table the event core owns.',
  ),
  allowance(
    'adapters/cli',
    [
      ROOT_LAYER, 'cli', 'contract', 'dispatch',
      'events', 'install', 'lifecycle', 'ndjson', 'utils',
    ],
    'The CLI presents workflow requests through the private contract client. The component commands reach the installer without opening the store.',
  ),
  allowance(
    'events',
    [
      ROOT_LAYER, 'architecture', 'contract',
      'dispatch', 'projections', 'storage', 'utils', 'verbs',
      'workflow',
    ],
    'The event store. That the WRITE side reaches the verb surface is still the finding — an event ' +
      'store is the one place a narrow surface should be achievable. The edge to the adapters ' +
      'facade is gone: the core reached into it for a delivery algebra and a priority table, both ' +
      'pure functions, which now sit under `events/channel/` where the core may own them.',
  ),
  allowance(
    'workflow',
    [
      ROOT_LAYER, 'config', 'contract',
      'events', 'projections', 'review', 'runtime', 'storage', 'utils',
    ],
    'The stage templates and workflow primitives use the contract, event store, and projections ' +
      'along with configuration, runtime inputs and the review finding type read by policy.',
  ),
  allowance(
    'dispatch',
    [
      ROOT_LAYER, 'adapters', 'adapters/cli', 'config', 'contract', 'events',
      'install', 'projections', 'registry', 'runtime', 'storage',
      'utils', 'verbs', 'workflow',
    ],
    'The dispatch core — 15 targets after the nested CLI adapter split out of the parent facade and the ' +
      'action contract took up residence under `registry/`, which dispatch reads to decide admission. ' +
      'It is the hub, so breadth is expected; the row exists so the breadth stops growing silently. ' +
      'The `utils` edge is the store-path resolver: the chokepoint refuses a mutation whose resolved ' +
      'event store diverges from the other surface\'s, and the resolution cascade it consults is a ' +
      'foundation leaf that imports no first-party directory. Every other core layer already reaches ' +
      'it; dispatch was the last one that did not, and this row records the edge rather than hiding ' +
      'it by rehoming path resolution somewhere it does not belong.',
  ),
  allowance(
    'verbs',
    [
      ROOT_LAYER, 'config', 'contract', 'describe',
      'dispatch', 'events', 'install', 'lifecycle', 'projections',
      'review', 'runbooks', 'runtime', 'storage', 'utils',
      'workflow',
    ],
    'The WIDEST row in the table at 16 targets, and the honest reading is that `verbs/` is coupled to ' +
      'nearly the whole tree. It is recorded rather than narrowed for the same reason `projections` ' +
      'is: Phase 1 moves code without changing meaning. The row buys the ratchet — target 17 has to ' +
      'be argued for — and it makes the number quotable, which is the first step to reducing it.',
  ),
]);

/**
 * A declaration store: the module that currently holds declarations of some
 * kind, plus the exported symbol that makes it one.
 */
export interface DeclarationStorageSite {
  /** Repo-relative-to-scan-root module path, forward-slashed. */
  readonly module: string;
  /** The exported binding that holds the declarations. */
  readonly symbol: string;
  /** Which declaration kinds this store holds, and why the module is storage. */
  readonly note: string;
}

/**
 * The narrow exemption: a module whose JOB is to lift registrations out of
 * storage into declarations. It is the only shape that legitimately imports
 * both sides, and naming one is a deliberate, reviewed act.
 */
export interface DeclarationSourceAdapter {
  /** Repo-relative-to-scan-root module path, forward-slashed. */
  readonly module: string;
  /** Which store it adapts and why the double import is intended. */
  readonly note: string;
}

/** The declared shape of the declaration seam. */
export interface DeclarationSeamRule {
  /** The accessor consumers read declarations through. Must exist in the tree. */
  readonly accessor: string;
  /** Importing any of these makes a module a declaration consumer. */
  readonly contractModules: readonly string[];
  /** The stores that a consumer must not import. */
  readonly storage: readonly DeclarationStorageSite[];
  /** Modules exempt from the no-storage rule, each with a rationale. */
  readonly sourceAdapters: readonly DeclarationSourceAdapter[];
}

/** One resolved import from a module into a declaration store. */
export interface DeclarationStorageImport {
  /** The resolved store module. */
  readonly storageModule: string;
  /** The raw import specifier that produced it. */
  readonly specifier: string;
}

/** A module's participation in the declaration seam, from its source alone. */
export interface DeclarationSeamUsage {
  /** Repo-relative-to-scan-root module path, forward-slashed. */
  readonly module: string;
  /** Specifiers resolving to a declaration-contract module (non-empty ⇒ consumer). */
  readonly contractImports: readonly string[];
  /** Imports reaching a declaration store. */
  readonly storageImports: readonly DeclarationStorageImport[];
}

/** Whether a declared store still resolves to a real, still-exporting module. */
export interface DeclarationStorageResolution {
  readonly module: string;
  readonly symbol: string;
  /** The module exists under the scan root AND still exports {@link symbol}. */
  readonly resolved: boolean;
}

/** Everything the declaration-seam census needs, collected from one scan. */
export interface DeclarationSeamScan {
  /** Every module touching either side of the seam. */
  readonly usages: readonly DeclarationSeamUsage[];
  /** Resolution status of every declared store. */
  readonly storage: readonly DeclarationStorageResolution[];
  /** Whether {@link DeclarationSeamRule.accessor} exists under the scan root. */
  readonly accessorPresent: boolean;
}

export type DeclarationSeamDiagnostic =
  | {
      readonly code: 'DIRECT_STORAGE_READ';
      readonly module: string;
      readonly storageModule: string;
      readonly specifier: string;
      readonly message: string;
    }
  | {
      readonly code: 'EMPTY_SEAM_DENOMINATOR';
      readonly population: 'consumers' | 'storage-sites';
      readonly message: string;
    }
  | {
      readonly code: 'UNRESOLVED_DECLARATION_STORAGE';
      readonly module: string;
      readonly symbol: string;
      readonly message: string;
    }
  | {
      readonly code: 'SEAM_ACCESSOR_MISSING';
      readonly module: string;
      readonly message: string;
    }
  | {
      readonly code: 'STALE_SOURCE_ADAPTER';
      readonly module: string;
      readonly message: string;
    };

export interface DeclarationSeamResult {
  readonly ok: boolean;
  /** Modules that resolved to declaration consumers — the denominator. */
  readonly consumerCount: number;
  /** Declared stores that still resolve — the other denominator. */
  readonly resolvedStorageCount: number;
  readonly diagnostics: readonly DeclarationSeamDiagnostic[];
}

/**
 * Classifies how one module takes part in the declaration seam. It reads the
 * imports through {@link extractImportSpecifiers}, so a store named in prose is
 * not an import. It returns `undefined` for a module that touches neither side.
 */
export function detectDeclarationSeamUsage(
  module: string,
  source: string,
  lex: ModuleLexer,
  rule: DeclarationSeamRule = DECLARATION_SEAM,
): DeclarationSeamUsage | undefined {
  const contractModules = new Set(rule.contractModules);
  const storageModules = new Set(rule.storage.map((site) => site.module));

  const contractImports: string[] = [];
  const storageImports: DeclarationStorageImport[] = [];
  const seenContract = new Set<string>();
  const seenStorage = new Set<string>();

  for (const specifier of extractImportSpecifiers(source, lex)) {
    const target = resolveTarget(module, specifier);
    if (target === undefined || target === module) continue;
    if (contractModules.has(target) && !seenContract.has(specifier)) {
      seenContract.add(specifier);
      contractImports.push(specifier);
    }
    const storageKey = `${target}\0${specifier}`;
    if (storageModules.has(target) && !seenStorage.has(storageKey)) {
      seenStorage.add(storageKey);
      storageImports.push({ storageModule: target, specifier });
    }
  }

  if (contractImports.length === 0 && storageImports.length === 0) return undefined;
  return Object.freeze({
    module,
    contractImports: Object.freeze(contractImports),
    storageImports: Object.freeze(storageImports),
  });
}

/**
 * Returns true when `source` still exports `symbol`. The match is anchored at
 * line start, so a mention in a comment cannot keep a moved store alive.
 */
export function exportsDeclarationSymbol(source: string, symbol: string): boolean {
  return new RegExp(String.raw`^export\s+(?:declare\s+)?(?:const|let|var|function|class)\s+${symbol}\b`, 'm').test(
    source,
  );
}

/**
 * Pure declaration-seam verdict over a scan. It reports:
 *
 * - `DIRECT_STORAGE_READ`: a consumer, other than a source adapter, imports a store.
 * - `EMPTY_SEAM_DENOMINATOR`: no module is a consumer, or no store is declared.
 * - `UNRESOLVED_DECLARATION_STORAGE`: a store is absent or does not export its symbol.
 * - `SEAM_ACCESSOR_MISSING`: the accessor is not in the tree.
 * - `STALE_SOURCE_ADAPTER`: a source adapter imports no store.
 */
export function runDeclarationSeamCensus(
  scan: DeclarationSeamScan,
  rule: DeclarationSeamRule = DECLARATION_SEAM,
): DeclarationSeamResult {
  const adapters = new Set(rule.sourceAdapters.map((adapter) => adapter.module));
  const diagnostics: DeclarationSeamDiagnostic[] = [];

  const consumers = scan.usages.filter((usage) => usage.contractImports.length > 0);

  for (const consumer of consumers) {
    if (adapters.has(consumer.module)) continue;
    for (const storageImport of consumer.storageImports) {
      diagnostics.push({
        code: 'DIRECT_STORAGE_READ',
        module: consumer.module,
        storageModule: storageImport.storageModule,
        specifier: storageImport.specifier,
        message:
          `Direct declaration-storage read: "${consumer.module}" consumes declarations ` +
          `(it imports ${consumer.contractImports.join(', ')}) AND imports the store ` +
          `"${storageImport.storageModule}" via "${storageImport.specifier}". DR-1 requires ` +
          `declarations to arrive through "${rule.accessor}" only — a consumer that also ` +
          `reaches into storage pins the declaration site in place and breaks the #1258 ` +
          `relocation. Read through the seam, or declare this module a source adapter in ` +
          `DECLARATION_SEAM.sourceAdapters if lifting registrations IS its job.`,
      });
    }
  }

  if (consumers.length === 0) {
    diagnostics.push({
      code: 'EMPTY_SEAM_DENOMINATOR',
      population: 'consumers',
      message:
        'Declaration-seam census resolved ZERO consumers. A check with an empty subject ' +
        'population passes for the wrong reason, so it fails instead. Either the contract ' +
        `modules [${rule.contractModules.join(', ')}] moved or were renamed, or the scan root ` +
        'is wrong — repoint DECLARATION_SEAM.contractModules.',
    });
  }

  if (rule.storage.length === 0) {
    diagnostics.push({
      code: 'EMPTY_SEAM_DENOMINATOR',
      population: 'storage-sites',
      message:
        'Declaration-seam census declares ZERO storage sites, so no import could ever be a ' +
        'direct storage read and the census is vacuous. Declare the stores DR-1 hides in ' +
        'DECLARATION_SEAM.storage.',
    });
  }

  for (const resolution of scan.storage) {
    if (resolution.resolved) continue;
    diagnostics.push({
      code: 'UNRESOLVED_DECLARATION_STORAGE',
      module: resolution.module,
      symbol: resolution.symbol,
      message:
        `Declared declaration store "${resolution.module}" does not resolve: the module is ` +
        `absent from the scanned tree or no longer exports "${resolution.symbol}". A store ` +
        'that moved must not read clean — repoint DECLARATION_SEAM.storage at where ' +
        'the declarations live now (this is the expected signal when #1258 relocates them ' +
        'into the IR).',
    });
  }

  if (!scan.accessorPresent) {
    diagnostics.push({
      code: 'SEAM_ACCESSOR_MISSING',
      module: rule.accessor,
      message:
        `The declaration seam accessor "${rule.accessor}" is absent from the scanned tree. ` +
        'With no accessor there is nothing for consumers to read through, so the census ' +
        'cannot be satisfied — restore it or repoint DECLARATION_SEAM.accessor.',
    });
  }

  for (const adapter of rule.sourceAdapters) {
    const usage = scan.usages.find((candidate) => candidate.module === adapter.module);
    if (usage !== undefined && usage.storageImports.length > 0) continue;
    diagnostics.push({
      code: 'STALE_SOURCE_ADAPTER',
      module: adapter.module,
      message:
        `Declared declaration-source adapter "${adapter.module}" imports no declaration ` +
        'store — stale cover. An exemption nothing exercises is a hole waiting for a ' +
        'violation to fall through it. Remove it from DECLARATION_SEAM.sourceAdapters or ' +
        'restore the lift.',
    });
  }

  return Object.freeze({
    ok: diagnostics.length === 0,
    consumerCount: consumers.length,
    resolvedStorageCount: scan.storage.filter((resolution) => resolution.resolved).length,
    diagnostics,
  });
}

/** Collect every declaration-seam usage and store resolution under `sourceRoot`. */
export async function scanDeclarationSeam(
  sourceRoot: string,
  lex: ModuleLexer,
  rule: DeclarationSeamRule = DECLARATION_SEAM,
): Promise<DeclarationSeamScan> {
  const files = await collectScannableFiles(sourceRoot);
  const modules = new Map<string, string>();
  for (const file of files) {
    modules.set(relative(sourceRoot, file).replaceAll('\\', '/'), file);
  }

  const usages: DeclarationSeamUsage[] = [];
  for (const module of [...modules.keys()].sort()) {
    const file = modules.get(module);
    if (file === undefined) continue;
    const usage = detectDeclarationSeamUsage(module, await readFile(file, 'utf8'), lex, rule);
    if (usage !== undefined) usages.push(usage);
  }

  const storage: DeclarationStorageResolution[] = [];
  for (const site of rule.storage) {
    const file = modules.get(site.module);
    const source = file === undefined ? undefined : await readFile(file, 'utf8');
    storage.push({
      module: site.module,
      symbol: site.symbol,
      resolved: source !== undefined && exportsDeclarationSymbol(source, site.symbol),
    });
  }

  return Object.freeze({
    usages: Object.freeze(usages),
    storage: Object.freeze(storage),
    accessorPresent: modules.has(rule.accessor),
  });
}

/** Scan the shipped source and return the declaration-seam verdict over the real tree. */
export async function auditDeclarationSeam(
  sourceRoot: string,
  lex: ModuleLexer,
  rule: DeclarationSeamRule = DECLARATION_SEAM,
): Promise<DeclarationSeamResult> {
  return runDeclarationSeamCensus(await scanDeclarationSeam(sourceRoot, lex, rule), rule);
}

/** Builds one {@link DeclarationStorageSite}. */
const storageSite = (module: string, symbol: string, note: string): DeclarationStorageSite => ({
  module,
  symbol,
  note,
});

/**
 * The declaration seam. A module that imports a contract module is a consumer,
 * and a consumer must not import a store. A module that reads a store without
 * the contract is not a violation. A source adapter lifts a store into
 * declarations, so it can import both sides.
 */
export const DECLARATION_SEAM: DeclarationSeamRule = Object.freeze({
  accessor: 'registry.ts',
  contractModules: Object.freeze(['registry.ts', 'registry/index.ts']),
  storage: Object.freeze([
    storageSite(
      'registry/tools.ts',
      'TOOL_REGISTRY',
      'Assembles the registry that the public verb facade reads.',
    ),
  ]),
  sourceAdapters: Object.freeze([
    { module: 'registry/index.ts', note: 'Publishes actions through the registry facade.' },
    { module: 'registry/internal-steps.ts', note: 'Resolves internal steps beside the public action registry.' },
  ]),
});
