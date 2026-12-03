/**
 * Writes tools/audit/layer-map.json from the directories under src/ and the table below.
 * With --check, it writes nothing and exits 1 when the file on disk differs from the output.
 */
import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SRC = path.join(ROOT, 'src');
const MAP_FILE = path.join(ROOT, 'tools/audit/layer-map.json');

/** The layer and display name of each target directory. */
const TARGETS = {
  storage:     { layer: 'L1', name: 'Storage' },
  events:      { layer: 'L2', name: 'Event store' },
  projections: { layer: 'L3', name: 'Projections' },
  workflow:    { layer: 'L4', name: 'Workflow primitives' },
  contract:    { layer: 'L5', name: 'Dispatch core' },
  dispatch:    { layer: 'L5', name: 'Dispatch core' },
  verbs:       { layer: 'L6', name: 'Composite tools' },
  lifecycle:   { layer: 'L7', name: 'Lifecycle verbs' },
  adapters:    { layer: 'L8', name: 'Adapters' },
  runtime:     { layer: 'L9', name: 'Cooperative agents' },
  install:     { layer: null, name: 'Install (non-layer peer)' },
  testgen:     { layer: null, name: 'Testgen (non-layer peer)' },
};

const M = (target, why) => ({ target, why });
const X = (destination, why) => ({ exception: true, destination, why });

const MAP = {
  adapters:      M("adapters", "The CLI and the channel transport over one dispatch core — L8 itself."),
  architecture:  M("events", "The effect ledger stays in the product. Event registrations and provider validation share its effect vocabulary. Standalone censuses live in tools/conformance/."),
  cli:           M("adapters", "Follow-loop and formatter are CLI adapter surface."),
  config:        M("workflow", "Cross-cutting by nature, but its output is the resolved config the dispatch context and workflow guards read. Placed at its consumer, not split."),
  contract:      M("contract", "Authority collection, digests, IR and admission — the contract half of the L5 split. Task 014 folded schemas/, sdk/ and shared/ in: all three are contract surface."),
  describe:      M("lifecycle", "L7 names describe explicitly among its generic windows over the log."),
  dispatch:      M("dispatch", "Caller identity, dispatch context, elicitation dispatch — the dispatch half of the L5 split. Task 014 folded core/ in: context.ts and dispatch.ts ARE the single dispatch function L5 describes."),
  events:        M("events", "Append, expected-sequence, idempotency, the composite reader — L2 itself. Task 012 renamed event-store/ to match its target."),
  install:       M("install", "Atomic promotion and freshness checks. Declared NON-layer peer: it installs the engine rather than sitting in its call graph."),
  lifecycle:     M("lifecycle", "Command bodies invoked by the CLI adapter; the logic is verb-shaped, the surface is not. Task 017 moved it from `cli-commands/` to its L7 target."),
  ndjson:        M("adapters", "Frame encoding and heartbeat are transport framing beneath the adapters."),
  projections:   M("projections", "Read models fold stored rows and maintain their cursors and snapshots."),
  registry:      M("contract", "The tool-declaration authority, decomposed out of one 4,587-line module. Classified with the contract half of L5 because the contract compiler derives its meta-model from these declarations. It keeps its own directory at the root of src/ rather than nesting under contract/: every layer's schemas feed INTO the declarations, so nesting would point the contract layer's import surface at the whole tree."),
  review:        M("verbs", "The check catalog of the critic segment is part of a composite-tool action."),
  runbooks:      M("lifecycle", "Runbooks give operators a view over the log, like describe and export."),
  runtime:       M("runtime", "Environment detection and command shims — L9 itself."),
  storage:       M("storage", "The SQLite backend, its lifecycle and the sidecar merger — L1 itself. Task 012 folded artifacts/ in: the content-addressed store is persistence, and its path-containment guards travel with it."),
  testgen:       M("testgen", "Standalone test generation with an independent dispatch path and no workflow or store imports."),
  utils:         X("(unresolved — task 020)", "atomic-write, paths, process, task-id: genuinely cross-cutting with consumers in five layers. Splitting it is a task 020 decision, not a naming one; recorded unresolved rather than forced."),
  verbs:         M("verbs", "The action bodies behind the composite tools belong to L6."),
  workflow:      M("workflow", "Authored workflow definitions, admission conditions, and phase effects for the ledger."),
};

const dirs = readdirSync(SRC).filter((d) => statSync(path.join(SRC, d)).isDirectory()).sort();
const missing = dirs.filter((d) => !(d in MAP));
const extra = Object.keys(MAP).filter((d) => !dirs.includes(d));
if (missing.length || extra.length) {
  console.error('MISSING:', missing, '\nEXTRA:', extra);
  process.exit(1);
}

const directories = {};
for (const d of dirs) {
  const e = MAP[d];
  directories[d] = e.exception
    ? { disposition: 'exception', destination: e.destination, reason: e.why }
    : { disposition: 'mapped', target: e.target, layer: TARGETS[e.target].layer, reason: e.why };
}

const publishedLayers = {};
for (const [target, meta] of Object.entries(TARGETS)) {
  if (meta.layer === null) continue;
  (publishedLayers[meta.layer] ??= { name: meta.name, targets: [] }).targets.push(target);
}

const doc = {
  source: 'src',
  authority: "This file maps first-level src/ directories onto the published L1-L9 targets. Nested layer ids (adapters/cli) are named by LAYER_ALLOWED_IMPORTS and resolved by longest declared prefix; they are not first-level map keys. docs/system-design.html is orientation prose, not the nameability of those nested ids.",
  counts: {
    directories: dirs.length,
    mapped: Object.values(directories).filter((v) => v.disposition === 'mapped').length,
    exceptions: Object.values(directories).filter((v) => v.disposition === 'exception').length,
    targets: Object.keys(TARGETS).length,
    publishedLayers: Object.keys(publishedLayers).length,
  },
  publishedLayers,
  nonLayerPeers: {
    install: 'Declared non-layer peer. It installs and packages the engine rather than sitting in its call graph, so it is a sibling of L1-L9, not a tenth layer.',
    testgen: 'Independent generation product with a bounded SDK seam and its own entry points.',
  },
  splitNote:
    'L5 (Dispatch core) is the one layer served by two target directories: `contract` (what may be ' +
    'called, and its authority) and `dispatch` (the single function that calls it). They are split ' +
    'because the contract is asserted independently of the dispatcher that honours it.',
  directories,
};

const text = `${JSON.stringify(doc, null, 2)}\n`;
if (process.argv.includes('--check')) {
  if (!existsSync(MAP_FILE) || readFileSync(MAP_FILE, 'utf8') !== text) {
    console.error('tools/audit/layer-map.json differs from the measured tree. Run: node tools/audit/measure-layer-map.mjs');
    process.exit(1);
  }
  console.log(`layer-map.json matches the measured tree: ${dirs.length} directories`);
} else {
  writeFileSync(MAP_FILE, text);
  console.log(`wrote ${dirs.length} directories: ${doc.counts.mapped} mapped, ${doc.counts.exceptions} exceptions, ${doc.counts.publishedLayers} published layers`);
}
