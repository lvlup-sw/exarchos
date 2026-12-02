/**
 * The design spec `remit-design-spec.v1` of the benchmark: sources, anchors, surface,
 * obligations, probes and clauses.
 *
 * An adapter gives the anchors of each source with no model. A model proposes the surface and
 * the obligations. `compileSpec` checks that each cited anchor resolves and that each quote is
 * verbatim. Then it derives the probes and the digests with no model.
 *
 * The spec reads the handoff documents and named files of the base tree. It reads no gold record.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import { READABLE_STYLE_PROPERTIES, StyleStateSchema } from '../schema.js';
import { canonicalJson, mockupProperties } from './probes.js';

/** The schema name of the spec document. */
export const SPEC_SCHEMA = 'remit-design-spec.v1' as const;

/** The kinds of a source. Each kind has one adapter. */
export const SourceKindSchema = z.enum(['markdown', 'html-mockup', 'css-tokens']);
export type SourceKind = z.infer<typeof SourceKindSchema>;

/** One source as the proposer names it: its kind and its path relative to the handoff root. */
export const SourceInputSchema = z.strictObject({ id: z.string().regex(/^[a-z][a-z0-9-]*$/), kind: SourceKindSchema, path: z.string().min(1) });

/** One surface entry. Each kind names one thing that the design names, and it cites anchors. */
export const SurfaceInputSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    id: z.string().min(1),
    kind: z.literal('element'),
    render: z.string().min(1),
    select: z.string().min(1),
    viewportWidth: z.number().int().positive().default(1280),
    state: StyleStateSchema.default('none'),
    anchors: z.array(z.string().min(1)).min(1),
  }),
  z.strictObject({ id: z.string().min(1), kind: z.literal('module'), path: z.string().min(1), anchors: z.array(z.string().min(1)).min(1) }),
  z.strictObject({
    id: z.string().min(1),
    kind: z.literal('call'),
    module: z.string().min(1),
    export: z.string().min(1),
    args: z.array(z.json()).default([]),
    anchors: z.array(z.string().min(1)).min(1),
  }),
  z.strictObject({ id: z.string().min(1), kind: z.literal('scope'), allow: z.array(z.string().min(1)).min(1), anchors: z.array(z.string().min(1)).min(1) }),
  z.strictObject({ id: z.string().min(1), kind: z.literal('token'), file: z.string().min(1), name: z.string().regex(/^--[A-Za-z0-9_-]+$/), anchors: z.array(z.string().min(1)).min(1) }),
]);
export type SurfaceInput = z.infer<typeof SurfaceInputSchema>;

/** One quote of an obligation: an anchor id and the words that it quotes. */
export const QuoteSchema = z.strictObject({ anchor: z.string().min(1), text: z.string().min(1) });

/** One obligation as the proposer writes it. A conflict cites two anchors or more. */
export const ObligationInputSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]*$/),
  type: z.enum(['behavioural', 'constructive', 'visual', 'scope', 'judgement']),
  statement: z.string().min(1),
  surface: z.array(z.string().min(1)).default([]),
  quotes: z.array(QuoteSchema).default([]),
  status: z.enum(['decided', 'open', 'conflict']),
});
export type ObligationInput = z.infer<typeof ObligationInputSchema>;

/** The document that the proposer writes. Remit adds the anchors, the probes and the digests. */
export const SpecInputSchema = z.strictObject({
  schema: z.literal(SPEC_SCHEMA),
  sources: z.array(SourceInputSchema).min(1),
  surface: z.array(SurfaceInputSchema),
  obligations: z.array(ObligationInputSchema),
});
export type SpecInput = z.infer<typeof SpecInputSchema>;

/** One anchor: an addressable, verbatim fragment of a source. */
export interface Anchor {
  readonly id: string;
  readonly source: string;
  readonly kind: 'line' | 'style-rule' | 'dom-node' | 'token';
  readonly text: string;
  /** The selector of a style rule, or the name of a token. */
  readonly key?: string;
  /** The declarations of a style rule, by property. */
  readonly declarations?: Readonly<Record<string, string>>;
}

/** One probe that the spec derives. `surface` is the id of its surface entry. */
export interface SpecProbe {
  readonly id: string;
  readonly surface: string;
  readonly kind: 'dom-structure' | 'style' | 'declarations' | 'import-edges' | 'behaviour' | 'scope' | 'token';
  readonly target: Readonly<Record<string, unknown>>;
  readonly properties?: readonly string[];
}

/** One clause: the accepted and rejected values of one fact, with exemplars. */
export interface Clause {
  readonly fact: string;
  readonly accept: readonly string[];
  readonly reject: readonly string[];
  readonly exemplars: Readonly<Record<string, string>>;
}

/** The compiled spec: each layer, with a digest of each node and of the whole document. */
export interface DesignSpec {
  readonly schema: typeof SPEC_SCHEMA;
  readonly sources: readonly (z.infer<typeof SourceInputSchema> & { readonly digest: string })[];
  readonly anchors: readonly Anchor[];
  readonly surface: readonly SurfaceInput[];
  readonly obligations: readonly ObligationInput[];
  readonly probes: readonly SpecProbe[];
  readonly clauses: readonly Clause[];
  readonly digests: Readonly<Record<string, string>>;
  readonly digest: string;
}

/** Returns the SHA-256 digest of the canonical JSON of a value. */
export function digestOf(value: unknown): string {
  return `sha256:${crypto.createHash('sha256').update(canonicalJson(value)).digest('hex')}`;
}

/** Collapses each run of white space to one space and trims the ends. */
export function normaliseSpace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Returns a line anchor for each line of a text that holds a character other than white space. */
function lineAnchors(source: string, text: string): Anchor[] {
  return text
    .split('\n')
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => line.trim() !== '')
    .map(({ line, index }) => ({ id: `${source}#L${index + 1}`, source, kind: 'line' as const, text: line }));
}

/** Returns the declarations of a rule body, by property. A later declaration of one property wins. */
function declarationsOf(body: string): Record<string, string> {
  const declarations: Record<string, string> = {};
  for (const part of body.split(';')) {
    const match = /^\s*(--[A-Za-z0-9_-]+|[a-z][a-z-]*)\s*:\s*([\s\S]*?)\s*$/.exec(part);
    if (match?.[1] !== undefined && match[2] !== undefined && match[2] !== '') declarations[match[1]] = match[2];
  }
  return declarations;
}

/** The anchors of a Markdown source: one for each line. */
export function markdownAnchors(source: string, text: string): Anchor[] {
  return lineAnchors(source, text);
}

/**
 * The anchors of an HTML mockup. It gives one for each line and one for each rule of a `<style>` block.
 * It gives one for each element with an `id`, a `class` or a `data-` attribute. It reads no script.
 */
export function mockupAnchors(source: string, html: string): Anchor[] {
  const anchors: Anchor[] = lineAnchors(source, html);
  let rule = 0;
  for (const block of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    const css = (block[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = normaliseSpace(match[1] ?? '');
      if (selector === '' || selector.startsWith('@')) continue;
      rule += 1;
      anchors.push({ id: `${source}#rule${rule}`, source, kind: 'style-rule', text: normaliseSpace(match[0]), key: selector, declarations: declarationsOf(match[2] ?? '') });
    }
  }
  let node = 0;
  const body = html.replace(/<style\b[\s\S]*?<\/style>/gi, '').replace(/<script\b[\s\S]*?<\/script>/gi, '');
  for (const match of body.matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g)) {
    const attributes = match[2] ?? '';
    if (!/\b(?:id|class|data-[a-z0-9-]+)\s*=/.test(attributes)) continue;
    node += 1;
    anchors.push({ id: `${source}#node${node}`, source, kind: 'dom-node', text: normaliseSpace(match[0]), key: (match[1] ?? '').toLowerCase() });
  }
  return anchors;
}

/** The anchors of a stylesheet of tokens: one for each line and one for each custom property declaration. */
export function tokenAnchors(source: string, css: string): Anchor[] {
  const anchors: Anchor[] = lineAnchors(source, css);
  for (const match of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[A-Za-z0-9_-]+)\s*:\s*([^;}]+)/g)) {
    const name = match[1] ?? '';
    anchors.push({ id: `${source}#${name}`, source, kind: 'token', text: normaliseSpace(match[0]), key: name });
  }
  return anchors;
}

/** Returns the anchors of one source by its kind. */
export function anchorsOf(kind: SourceKind, source: string, text: string): Anchor[] {
  if (kind === 'markdown') return markdownAnchors(source, text);
  if (kind === 'html-mockup') return mockupAnchors(source, text);
  return tokenAnchors(source, text);
}

/** The shorthands whose checked longhands do not start with the shorthand name. */
const SHORTHAND_LONGHANDS: Readonly<Record<string, readonly string[]>> = {
  'border-radius': ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'],
  'border-color': ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'],
  'border-width': ['border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'],
  'border-style': ['border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style'],
  gap: ['row-gap', 'column-gap'],
  background: ['background-color'],
  'list-style': ['list-style-type'],
  inset: ['top', 'right', 'bottom', 'left'],
};

/**
 * Maps declared properties to the properties that a style probe reads. A shorthand gives its
 * longhands. Each other property stays as declared, also one outside the checked list of the graders.
 */
export function probeProperties(declared: readonly string[]): string[] {
  const properties = new Set<string>();
  for (const property of declared) {
    const table = SHORTHAND_LONGHANDS[property];
    const prefixed = READABLE_STYLE_PROPERTIES.filter((name) => name.startsWith(`${property}-`));
    if (table !== undefined) for (const longhand of table) properties.add(longhand);
    else if (property.startsWith('--') || READABLE_STYLE_PROPERTIES.includes(property) || prefixed.length === 0) properties.add(property);
    else for (const longhand of prefixed) properties.add(longhand);
  }
  return [...properties].sort();
}

/** Derives the probes of a surface. `styleProperties` is the property list of each element probe. */
export function deriveProbes(surface: readonly SurfaceInput[], styleProperties: readonly string[]): SpecProbe[] {
  const probes: SpecProbe[] = [];
  for (const entry of surface) {
    if (entry.kind === 'element') {
      const target = { render: entry.render, select: entry.select, viewportWidth: entry.viewportWidth, state: entry.state };
      probes.push({ id: `${entry.id}:dom`, surface: entry.id, kind: 'dom-structure', target });
      probes.push({ id: `${entry.id}:style`, surface: entry.id, kind: 'style', target, properties: styleProperties });
    } else if (entry.kind === 'module') {
      probes.push({ id: `${entry.id}:declarations`, surface: entry.id, kind: 'declarations', target: { path: entry.path } });
      probes.push({ id: `${entry.id}:imports`, surface: entry.id, kind: 'import-edges', target: { path: entry.path } });
    } else if (entry.kind === 'call') {
      probes.push({ id: `${entry.id}:call`, surface: entry.id, kind: 'behaviour', target: { module: entry.module, export: entry.export, args: entry.args } });
    } else if (entry.kind === 'scope') {
      probes.push({ id: `${entry.id}:scope`, surface: entry.id, kind: 'scope', target: { allow: entry.allow } });
    } else {
      probes.push({ id: `${entry.id}:token`, surface: entry.id, kind: 'token', target: { file: entry.file, name: entry.name } });
    }
  }
  return probes;
}

/** One problem that `compileSpec` found. A spec with a problem is refused. */
export interface SpecProblem {
  readonly where: string;
  readonly message: string;
}

/**
 * Compiles a proposed spec against the files of a handoff root. It refuses a missing source and an
 * anchor that does not resolve. It refuses a quote that is not verbatim and a surface id that two
 * entries share. It refuses a conflict with fewer than two anchors.
 */
export function compileSpec(input: unknown, root: string): { spec: DesignSpec | null; problems: SpecProblem[] } {
  const parsed = SpecInputSchema.safeParse(input);
  if (!parsed.success) return { spec: null, problems: parsed.error.issues.map((issue) => ({ where: issue.path.join('.'), message: issue.message })) };
  const document = parsed.data;
  const problems: SpecProblem[] = [];
  const sources: DesignSpec['sources'][number][] = [];
  const anchors: Anchor[] = [];
  let mockupDeclared: string[] = [];
  for (const source of document.sources) {
    const absolute = path.resolve(root, source.path);
    if (path.relative(root, absolute).startsWith('..') || !fs.existsSync(absolute)) {
      problems.push({ where: `sources.${source.id}`, message: `the source ${source.path} is not a file of the handoff` });
      continue;
    }
    const text = fs.readFileSync(absolute, 'utf8');
    sources.push({ ...source, digest: `sha256:${crypto.createHash('sha256').update(text).digest('hex')}` });
    anchors.push(...anchorsOf(source.kind, source.id, text));
    if (source.kind === 'html-mockup') mockupDeclared = [...mockupDeclared, ...mockupProperties(text)];
  }
  const byId = new Map(anchors.map((anchor) => [anchor.id, anchor]));
  const surfaceIds = new Set<string>();
  for (const entry of document.surface) {
    if (surfaceIds.has(entry.id)) problems.push({ where: `surface.${entry.id}`, message: 'two surface entries have this id' });
    surfaceIds.add(entry.id);
    for (const anchor of entry.anchors) if (!byId.has(anchor)) problems.push({ where: `surface.${entry.id}`, message: `the anchor ${anchor} does not resolve` });
  }
  const obligationIds = new Set<string>();
  for (const obligation of document.obligations) {
    const where = `obligations.${obligation.id}`;
    if (obligationIds.has(obligation.id)) problems.push({ where, message: 'two obligations have this id' });
    obligationIds.add(obligation.id);
    for (const id of obligation.surface) if (!surfaceIds.has(id)) problems.push({ where, message: `the surface entry ${id} does not exist` });
    for (const quote of obligation.quotes) {
      const anchor = byId.get(quote.anchor);
      if (anchor === undefined) problems.push({ where, message: `the anchor ${quote.anchor} does not resolve` });
      else if (!normaliseSpace(anchor.text).includes(normaliseSpace(quote.text))) problems.push({ where, message: `the quote is not verbatim in ${quote.anchor}` });
    }
    if (obligation.status !== 'open' && obligation.quotes.length === 0) problems.push({ where, message: 'a decided or conflict obligation quotes an anchor' });
    if (obligation.status === 'conflict' && new Set(obligation.quotes.map((quote) => quote.anchor)).size < 2) {
      problems.push({ where, message: 'a conflict cites two anchors or more' });
    }
  }
  if (problems.length > 0) return { spec: null, problems };
  const probes = deriveProbes(document.surface, probeProperties([...new Set(mockupDeclared)].sort()));
  const digests: Record<string, string> = {};
  for (const node of [...sources, ...anchors, ...document.surface, ...document.obligations, ...probes]) digests[node.id] = digestOf(node);
  const body = { schema: SPEC_SCHEMA, sources, anchors, surface: document.surface, obligations: document.obligations, probes, clauses: [] as Clause[] };
  return { spec: { ...body, digests, digest: digestOf(body) }, problems: [] };
}

/** Returns the obligations that cite each surface entry, by surface id. */
export function obligationsBySurface(spec: Pick<DesignSpec, 'obligations'>): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const obligation of spec.obligations) {
    for (const id of obligation.surface) map.set(id, [...(map.get(id) ?? []), obligation.id]);
  }
  return map;
}
