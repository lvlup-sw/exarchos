/**
 * Runs the probes of a design spec on one tree and gives its fact table.
 *
 * Each probe reuses an observer of the check runner. The probes come from the surface of the spec
 * alone, so this file reads no gold record. Each fact keeps the surface ids of its target. The
 * matched elements of each render target are kept apart from the facts, for the scorer only.
 */
import fs from 'node:fs';
import path from 'node:path';

import { runChecks, type CheckContext } from '../checks.js';
import { scrubTreePath } from '../checks/child.js';
import { matchesAny } from '../checks/glob.js';
import { observeImportGraph } from '../checks/import-graph.js';
import type { Check, StyleState } from '../schema.js';
import { factId, type FactKey } from './diverge.js';
import { canonicalJson, declarationsOf, factsOfOutcome } from './probes.js';
import type { DesignSpec, SpecProbe } from './spec.js';

/** The facts of one tree under a spec, with the surface ids of each fact and the matched elements of each render target. */
export interface SpecObservation {
  readonly facts: Record<string, string>;
  readonly surfaces: Record<string, string[]>;
  readonly elements: Record<string, number[]>;
}

/** Returns the render target string of an element probe. */
function renderTarget(target: SpecProbe['target']): string {
  return `render ${String(target['render'])} ${String(target['viewportWidth'])} ${String(target['state'])}`;
}

/** Returns the checks of one element probe: one structure check, or one style check for each property. */
function checksOf(probe: SpecProbe): Check[] {
  const target = probe.target;
  const base = {
    obligationId: 'probe',
    render: String(target['render']),
    viewportWidth: Number(target['viewportWidth']),
    state: target['state'] as StyleState,
    select: String(target['select']),
  };
  if (probe.kind === 'dom-structure') {
    return [{ ...base, id: probe.id, kind: 'dom-structure', count: { min: 0 }, attributes: {} } as Check];
  }
  return (probe.properties ?? []).map(
    (property, index) =>
      ({ ...base, id: `${probe.id}:${index}`, kind: 'style-token', property, expect: { is: 'value', value: 'unset', tolerance: 0 }, alternatives: [] }) as Check,
  );
}

/** Adds one fact and the surface id of its probe. Two probes that give one key two values are a defect. */
function addFact(observation: SpecObservation, key: FactKey, value: string, surface: string, treeDir: string): void {
  const id = factId(key);
  const scrubbed = scrubTreePath(value, treeDir);
  const existing = observation.facts[id];
  if (existing !== undefined && existing !== scrubbed) throw new Error(`two probes gave the fact ${JSON.stringify(key)} two values`);
  observation.facts[id] = scrubbed;
  const surfaces = observation.surfaces[id] ?? [];
  if (!surfaces.includes(surface)) surfaces.push(surface);
  observation.surfaces[id] = surfaces.sort();
}

/** Returns the value of the last declaration of a custom property in a stylesheet, or null. */
export function tokenValue(css: string, name: string): string | null {
  let value: string | null = null;
  for (const match of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[A-Za-z0-9_-]+)\s*:\s*([^;}]+)/g)) {
    if (match[1] === name) value = (match[2] ?? '').trim();
  }
  return value;
}

/** Runs each probe of a spec on one tree. */
export async function observeSpec(spec: Pick<DesignSpec, 'probes'>, context: CheckContext): Promise<SpecObservation> {
  const observation: SpecObservation = { facts: {}, surfaces: {}, elements: {} };
  const elementProbes = spec.probes.filter((probe) => probe.kind === 'dom-structure' || probe.kind === 'style');
  const checks = elementProbes.flatMap((probe) => checksOf(probe).map((check) => ({ check, probe })));
  const outcomes = await runChecks(
    checks.map((entry) => entry.check),
    context,
  );
  checks.forEach(({ check, probe }, index) => {
    const outcome = outcomes[index];
    if (outcome === undefined) return;
    for (const [key, value] of factsOfOutcome(check, outcome)) addFact(observation, key, value, probe.surface, context.tree);
    if (outcome.observed?.kind === 'render') {
      for (const [selector, matches] of Object.entries(outcome.observed.selections)) {
        observation.elements[`${renderTarget(probe.target)} ${selector}`] = matches.map((match) => match.order);
      }
    }
  });
  let graph: ReturnType<typeof observeImportGraph> | null = null;
  for (const probe of spec.probes) {
    if (probe.kind === 'declarations' || probe.kind === 'import-edges') {
      const module = String(probe.target['path']);
      const file = path.join(context.tree, ...module.split('/'));
      if (!fs.existsSync(file)) continue;
      if (probe.kind === 'declarations') {
        const declared = declarationsOf(fs.readFileSync(file, 'utf8'), module);
        addFact(observation, { target: `module ${module}`, name: 'functions' }, canonicalJson(declared.functions), probe.surface, context.tree);
        addFact(observation, { target: `module ${module}`, name: 'exports' }, canonicalJson(declared.exports), probe.surface, context.tree);
      } else {
        graph ??= observeImportGraph(context.tree);
        const edges = graph.edges
          .filter((edge) => edge.from === module)
          .map((edge) => canonicalJson([edge.form, edge.specifier, edge.target, [...edge.bindings].sort(), [...edge.referenced].sort()]))
          .sort();
        addFact(observation, { target: `import-graph ${module}`, name: 'edges' }, canonicalJson(edges), probe.surface, context.tree);
      }
    } else if (probe.kind === 'behaviour') {
      const call = { module: String(probe.target['module']), export: String(probe.target['export']), args: (probe.target['args'] ?? []) as never[] };
      const check = { id: probe.id, obligationId: 'probe', kind: 'behaviour-call', call, expect: { outcome: 'returns', value: null }, timeoutMs: 10_000 } as Check;
      const [outcome] = await runChecks([check], context);
      if (outcome !== undefined) for (const [key, value] of factsOfOutcome(check, outcome)) addFact(observation, key, value, probe.surface, context.tree);
    } else if (probe.kind === 'scope') {
      const allow = (probe.target['allow'] ?? []) as string[];
      const outside = context.changedPaths.filter((entry) => !matchesAny(entry.path, allow)).map((entry) => `${entry.change} ${entry.path}`).sort();
      addFact(observation, { target: `scope ${allow.join(',')}`, name: 'outside' }, canonicalJson(outside), probe.surface, context.tree);
    } else if (probe.kind === 'token') {
      const file = path.join(context.tree, ...String(probe.target['file']).split('/'));
      const name = String(probe.target['name']);
      if (!fs.existsSync(file)) continue;
      const value = tokenValue(fs.readFileSync(file, 'utf8'), name);
      if (value !== null) addFact(observation, { target: `token ${String(probe.target['file'])} ${name}`, name: 'value' }, value, probe.surface, context.tree);
    }
  }
  return observation;
}
