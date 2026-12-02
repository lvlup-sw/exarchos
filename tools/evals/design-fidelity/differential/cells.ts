/**
 * The cell layer of revision 2 of differential settlement: the condition table, the readings and the ranking.
 *
 * A model proposes a surface addendum: exports with typed parameters, named modes and element states.
 * `enumerateCells` derives one cell for each surface entry in each condition of the table, with no model.
 * Two blind readers then cite a verbatim quote for a cell, or give readings and one example.
 * `cellStatuses` decides each status, and `rankQuestions` orders the open cells in a fixed order.
 */
import fs from 'node:fs';
import path from 'node:path';

import { z } from 'zod';

import { StyleStateSchema } from '../schema.js';
import { listTreeFiles } from '../tree.js';
import { anchorsOf, digestOf, normaliseSpace, type Anchor, type DesignSpec, type SurfaceInput } from './spec.js';

/** The schema name of the surface addendum that a model proposes. */
export const ADDENDUM_SCHEMA = 'remit-design-spec.v2-surface' as const;

/** The element states of the condition table. */
export const ELEMENT_STATES = ['pointer', 'focus', 'disabled', 'loading', 'empty', 'error'] as const;

/** One named limit of a parameter, with the anchor that names it. */
const LimitSchema = z.strictObject({ value: z.number(), anchor: z.string().min(1) });

/** One parameter of an export. The type selects the rows of the condition table. */
const ParamSchema = z.strictObject({
  name: z.string().min(1),
  type: z.enum(['text', 'number', 'list', 'other']),
  limits: z.array(LimitSchema).default([]),
});

/** The surface addendum: the parts of the surface that the condition table reads and that the v1 spec does not hold. */
export const AddendumSchema = z.strictObject({
  schema: z.literal(ADDENDUM_SCHEMA),
  exports: z.array(
    z.strictObject({
      id: z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]*$/),
      module: z.string().min(1),
      export: z.string().min(1),
      params: z.array(ParamSchema).default([]),
      anchors: z.array(z.string().min(1)).min(1),
    }),
  ),
  modes: z.array(
    z.strictObject({
      id: z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]*$/),
      view: z.string().min(1),
      name: z.string().min(1),
      values: z.array(z.string().min(1)).min(2),
      anchors: z.array(z.string().min(1)).min(1),
    }),
  ),
  states: z.array(z.strictObject({ element: z.string().min(1), states: z.array(z.enum(ELEMENT_STATES)).min(1) })),
});
export type Addendum = z.infer<typeof AddendumSchema>;

/** The row of the condition table that gave a cell. */
export type CellRow = 'text' | 'number' | 'list' | 'modes' | 'element' | 'mockup-literal' | 'mockup-text' | 'scope' | 'construction' | 'reader-flag';

/** The class of a cell. The ranking reads it. */
export type CellClass = 'structure' | 'behaviour' | 'visual';

/** One cell: one surface entry in one condition. */
export interface Cell {
  readonly id: string;
  readonly row: CellRow;
  readonly class: CellClass;
  readonly surface: string;
  /** The condition in words, for a reader and an operator. */
  readonly condition: string;
  /** The anchors that name the surface entry. */
  readonly anchors: readonly string[];
}

/** The order of the rows of the condition table. It breaks a tie of the ranking. */
const ROW_ORDER: readonly CellRow[] = ['scope', 'construction', 'text', 'number', 'list', 'modes', 'element', 'mockup-text', 'mockup-literal', 'reader-flag'];

/** The rank of each class. Conflicts come before each class. */
const CLASS_ORDER: Readonly<Record<CellClass, number>> = { structure: 1, behaviour: 2, visual: 3 };

/** One problem of an addendum. An addendum with a problem is refused. */
export interface AddendumProblem {
  readonly where: string;
  readonly message: string;
}

/** Returns each problem of an addendum against its spec and its anchors. */
export function addendumProblems(addendum: Addendum, spec: Pick<DesignSpec, 'surface'>, anchors: readonly Anchor[]): AddendumProblem[] {
  const byId = new Map(anchors.map((anchor) => [anchor.id, anchor]));
  const problems: AddendumProblem[] = [];
  const ids = new Set<string>();
  const cite = (where: string, list: readonly string[]): void => {
    for (const anchor of list) if (!byId.has(anchor)) problems.push({ where, message: `the anchor ${anchor} does not resolve` });
  };
  for (const entry of [...addendum.exports, ...addendum.modes]) {
    if (ids.has(entry.id)) problems.push({ where: entry.id, message: 'two entries have this id' });
    ids.add(entry.id);
    cite(entry.id, entry.anchors);
  }
  for (const entry of addendum.exports) {
    for (const param of entry.params) {
      for (const limit of param.limits) {
        const anchor = byId.get(limit.anchor);
        if (anchor === undefined) problems.push({ where: `${entry.id}.${param.name}`, message: `the anchor ${limit.anchor} does not resolve` });
        else if (!new RegExp(`(^|[^0-9.])${String(limit.value).replace('.', '\\.')}([^0-9]|$)`).test(anchor.text)) {
          problems.push({ where: `${entry.id}.${param.name}`, message: `the anchor ${limit.anchor} does not name the limit ${String(limit.value)}` });
        }
      }
    }
  }
  const elements = new Set(spec.surface.filter((entry) => entry.kind === 'element').map((entry) => entry.id));
  for (const entry of addendum.states) if (!elements.has(entry.element)) problems.push({ where: `states.${entry.element}`, message: 'no element of the spec has this id' });
  return problems;
}

/** The cells of the parameter rows of the table for one export. */
function parameterCells(entry: Addendum['exports'][number]): Cell[] {
  const cells: Cell[] = [];
  const add = (param: string, row: CellRow, key: string, condition: string): void => {
    cells.push({ id: `${row}:${entry.id}.${param}:${key}`, row, class: 'behaviour', surface: entry.id, condition: `${entry.export} of ${entry.module}, with the parameter ${param} ${condition}`, anchors: entry.anchors });
  };
  for (const param of entry.params) {
    const limits = [...new Set(param.limits.map((limit) => limit.value))].sort((a, b) => a - b);
    if (param.type === 'text') {
      add(param.name, 'text', 'absent', 'absent');
      add(param.name, 'text', 'blank', 'blank (only white space)');
      for (const limit of limits) {
        add(param.name, 'text', `at-${String(limit)}`, `exactly at the named limit ${String(limit)}`);
        add(param.name, 'text', `above-${String(limit)}`, `above the named limit ${String(limit)}`);
      }
    } else if (param.type === 'number') {
      add(param.name, 'number', 'zero', 'zero');
      add(param.name, 'number', 'negative', 'negative');
      for (const limit of limits) {
        add(param.name, 'number', `at-${String(limit)}`, `exactly at the named boundary ${String(limit)}`);
        add(param.name, 'number', `above-${String(limit)}`, `above the named boundary ${String(limit)}`);
      }
    } else if (param.type === 'list') {
      add(param.name, 'list', 'empty', 'empty');
      add(param.name, 'list', 'one', 'with one member');
      add(param.name, 'list', 'unknown', 'with a member that the store does not hold');
    }
  }
  return cells;
}

/** The cells of the modes row: each pair of values of two named modes of one view. */
function modeCells(modes: Addendum['modes']): Cell[] {
  const cells: Cell[] = [];
  const views = [...new Set(modes.map((mode) => mode.view))].sort();
  for (const view of views) {
    const ofView = modes.filter((mode) => mode.view === view).sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const [index, first] of ofView.entries()) {
      for (const second of ofView.slice(index + 1)) {
        for (const left of first.values) {
          for (const right of second.values) {
            cells.push({
              id: `modes:${first.id}=${left}+${second.id}=${right}`,
              row: 'modes',
              class: 'behaviour',
              surface: `${first.id}+${second.id}`,
              condition: `the view ${view} with ${first.name} ${left} and ${second.name} ${right} together`,
              anchors: [...first.anchors, ...second.anchors],
            });
          }
        }
      }
    }
  }
  return cells;
}

/** The cells of the element row: each named viewport of an element with each of its states. */
function elementCells(surface: readonly SurfaceInput[], states: Addendum['states']): Cell[] {
  const cells: Cell[] = [];
  const elements = surface.flatMap((entry) => (entry.kind === 'element' ? [entry] : []));
  for (const entry of states) {
    const element = elements.find((candidate) => candidate.id === entry.element);
    if (element === undefined) continue;
    const widths = [...new Set(elements.filter((candidate) => candidate.render === element.render && candidate.select === element.select).map((candidate) => candidate.viewportWidth))].sort((a, b) => a - b);
    for (const width of widths) {
      for (const state of [...new Set(entry.states)].sort((a, b) => ELEMENT_STATES.indexOf(a) - ELEMENT_STATES.indexOf(b))) {
        cells.push({
          id: `element:${element.id}@${String(width)}:${state}`,
          row: 'element',
          class: state === 'pointer' || state === 'focus' || state === 'disabled' ? 'visual' : 'structure',
          surface: element.id,
          condition: `the element ${element.select} of the render ${element.render} at ${String(width)}px, in the state ${state}`,
          anchors: element.anchors,
        });
      }
    }
  }
  return cells;
}

/** The literal parts of a style value: each colour and each length other than 0 and 1px. */
export function literalParts(value: string): string[] {
  if (/var\(/.test(value)) return [];
  const parts = [...value.matchAll(/#[0-9a-fA-F]{3,8}\b|(?<![\w.-])\d*\.?\d+(?:px|rem|em)\b/g)].map((match) => match[0].toLowerCase());
  return parts.filter((part) => part !== '1px' && !/^0*\.?0+(px|rem|em)$/.test(part));
}

/** Returns the literal parts that the custom properties of a list of stylesheets hold. */
export function tokenLiterals(stylesheets: readonly string[]): Set<string> {
  const held = new Set<string>();
  for (const css of stylesheets) {
    for (const match of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/--[A-Za-z0-9_-]+\s*:\s*([^;}]+)/g)) {
      for (const part of [...(match[1] ?? '').matchAll(/#[0-9a-fA-F]{3,8}\b|\d*\.?\d+(?:px|rem|em)\b/g)]) held.add(part[0].toLowerCase());
    }
  }
  return held;
}

/** The cells of mockup literals: a declaration of a mockup rule with a literal that no token holds. */
function mockupLiteralCells(anchors: readonly Anchor[], held: ReadonlySet<string>): Cell[] {
  const cells: Cell[] = [];
  for (const anchor of anchors) {
    if (anchor.kind !== 'style-rule' || anchor.declarations === undefined) continue;
    for (const [property, value] of Object.entries(anchor.declarations).sort()) {
      if (property.startsWith('--')) continue;
      const missing = literalParts(value).filter((part) => !held.has(part));
      if (missing.length === 0) continue;
      cells.push({
        id: `mockup-literal:${anchor.id}:${property}`,
        row: 'mockup-literal',
        class: 'visual',
        surface: anchor.key ?? anchor.id,
        condition: `the mockup rule ${anchor.key ?? ''} gives ${property}: ${value}, and no token of the repository holds ${missing.join(', ')}`,
        anchors: [anchor.id],
      });
    }
  }
  return cells;
}

/** Returns the hooks of an attribute list: each class name, each id and each value of a data attribute. */
function hooksOf(attributes: string): string[] {
  const hooks: string[] = [];
  for (const match of attributes.matchAll(/\b(class|id|data-[a-z0-9-]+)\s*=\s*"([^"]*)"/g)) {
    const value = match[2] ?? '';
    if (match[1] === 'class') hooks.push(...value.split(/\s+/).filter((name) => name !== ''));
    else if (value !== '') hooks.push(value);
  }
  return hooks;
}

/**
 * The cells of mockup texts. A leaf element of the mockup gives one when the base tree names one
 * of its hooks and does not hold its text. That is a label that differs from the label of the base tree.
 */
function mockupTextCells(source: string, html: string, baseText: string): Cell[] {
  const cells: Cell[] = [];
  const body = html.replace(/<style\b[\s\S]*?<\/style>/gi, (match) => ' '.repeat(match.length)).replace(/<script\b[\s\S]*?<\/script>/gi, (match) => ' '.repeat(match.length));
  const seen = new Set<string>();
  for (const match of body.matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>([^<]{1,80})<\/\1>/g)) {
    const text = normaliseSpace(match[3] ?? '');
    if (text === '' || /^[\d\s.,:/+-]*$/.test(text)) continue;
    const hooks = hooksOf(match[2] ?? '').filter((hook) => hook.length > 2 && baseText.includes(hook));
    if (hooks.length === 0 || baseText.includes(text)) continue;
    const line = html.slice(0, match.index).split('\n').length;
    const id = `mockup-text:${source}#L${String(line)}:${text.slice(0, 40)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    cells.push({
      id,
      row: 'mockup-text',
      class: 'structure',
      surface: hooks.join(' '),
      condition: `the mockup gives the text "${text}" to an element that the base tree names (${hooks.join(', ')}), and the base tree does not hold that text`,
      anchors: [`${source}#L${String(line)}`],
    });
  }
  return cells;
}

/**
 * The cells of the scope row: each top-level entry of `src/` of the base tree, the test directory and the
 * manifest. A cell asks if the change can create, edit or delete a file there. The test directory also gives
 * a cell for the place of new tests.
 */
export function scopeCells(root: string): Cell[] {
  const cells: Cell[] = [];
  const add = (target: string, condition: string): void => {
    cells.push({ id: `scope:${target}`, row: 'scope', class: 'structure', surface: target, condition, anchors: [] });
  };
  const src = path.join(root, 'src');
  if (fs.existsSync(src)) for (const entry of fs.readdirSync(src).sort()) add(`src/${entry}`, `the change creates, edits or deletes a file under src/${entry} of the base tree`);
  for (const entry of ['test', 'vendor', 'package.json']) if (fs.existsSync(path.join(root, entry))) add(entry, `the change creates, edits or deletes ${entry} of the base tree, or a file under it`);
  if (fs.existsSync(path.join(root, 'test'))) add('test:new-tests', 'the change puts its new tests in a new test file or in a test file that exists');
  return cells;
}

/**
 * The cells of the construction row. An export of a module under `src/` of the base tree gives one when
 * the handoff holds its name as a whole word. A cell asks if the change uses that export or builds the same thing by hand.
 */
export function constructionCells(root: string, handoffText: string): Cell[] {
  const cells: Cell[] = [];
  const src = path.join(root, 'src');
  if (!fs.existsSync(src)) return cells;
  for (const file of listTreeFiles(src).filter((name) => /\.(js|mjs|ts)$/.test(name))) {
    const module = `src/${file}`;
    const text = fs.readFileSync(path.join(src, file), 'utf8');
    const names = [...new Set([...text.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)].map((match) => match[1] ?? ''))].filter((name) => name.length > 2).sort();
    for (const name of names) {
      if (!new RegExp(`(^|[^\\w$])${name.replace(/\$/g, '\\$')}([^\\w$]|$)`).test(handoffText)) continue;
      cells.push({ id: `construction:${module}#${name}`, row: 'construction', class: 'structure', surface: module, condition: `the change uses ${name} of ${module}, or builds the same thing by hand`, anchors: [] });
    }
  }
  return cells;
}

/** The base text that the mockup text row reads: each file of the base tree outside design documents. */
export function baseTextOf(root: string): string {
  return listTreeFiles(root)
    .filter((file) => !file.startsWith('design/') && file !== 'BRIEF.md' && /\.(js|mjs|ts|html|css|json)$/.test(file))
    .map((file) => fs.readFileSync(path.join(root, file), 'utf8'))
    .join('\n');
}

/** The input of `enumerateCells`. */
export interface EnumerateInput {
  readonly spec: Pick<DesignSpec, 'surface' | 'sources'>;
  readonly addendum: Addendum;
  /** The root of the handoff: the work directory with `design/` and the base tree. */
  readonly root: string;
  /** The revision of the condition table. Revision 2 adds the scope and the construction rows. */
  readonly revision?: 1 | 2;
}

/** The cells of one handoff and the anchors that they cite. */
export interface CellList {
  readonly specDigest: string;
  readonly addendumDigest: string;
  readonly anchors: readonly Anchor[];
  readonly cells: readonly Cell[];
  readonly digest: string;
}

/** Derives the cells of a handoff from its spec, its addendum and its files, with no model. A refused addendum throws. */
export function enumerateCells(input: EnumerateInput & { readonly specDigest: string }): CellList {
  const anchors: Anchor[] = [];
  const stylesheets: string[] = [];
  const mockups: { source: string; html: string }[] = [];
  for (const source of input.spec.sources) {
    const text = fs.readFileSync(path.join(input.root, source.path), 'utf8');
    anchors.push(...anchorsOf(source.kind, source.id, text));
    if (source.kind === 'css-tokens') stylesheets.push(text);
    if (source.kind === 'html-mockup') mockups.push({ source: source.id, html: text });
  }
  for (const file of listTreeFiles(input.root)) if (!file.startsWith('design/') && file.endsWith('.css')) stylesheets.push(fs.readFileSync(path.join(input.root, file), 'utf8'));
  const problems = addendumProblems(input.addendum, input.spec, anchors);
  if (problems.length > 0) throw new Error(`the addendum is refused: ${JSON.stringify(problems)}`);
  const baseText = baseTextOf(input.root);
  const held = tokenLiterals(stylesheets);
  const handoffText = input.spec.sources
    .filter((source) => source.kind !== 'css-tokens')
    .map((source) => fs.readFileSync(path.join(input.root, source.path), 'utf8'))
    .join('\n');
  const cells = [
    ...(input.revision === 2 ? [...scopeCells(input.root), ...constructionCells(input.root, handoffText)] : []),
    ...input.addendum.exports.flatMap(parameterCells),
    ...modeCells(input.addendum.modes),
    ...elementCells(input.spec.surface, input.addendum.states),
    ...mockups.flatMap((mockup) => mockupTextCells(mockup.source, mockup.html, baseText)),
    ...mockupLiteralCells(anchors, held),
  ];
  const ids = new Set<string>();
  for (const cell of cells) {
    if (ids.has(cell.id)) throw new Error(`two cells have the id ${cell.id}`);
    ids.add(cell.id);
  }
  const body = { specDigest: input.specDigest, addendumDigest: digestOf(input.addendum), cells };
  return { ...body, anchors, digest: digestOf(body) };
}

/** One quote: an anchor id and the words that it quotes. */
export const CellQuoteSchema = z.strictObject({ anchor: z.string().min(1), text: z.string().min(1) });
export type CellQuote = z.infer<typeof CellQuoteSchema>;

/** The example of a reading: one call of a pinned probe kind. */
export const ExampleSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('call'), module: z.string().min(1), export: z.string().min(1), args: z.array(z.json()).default([]) }),
  z.strictObject({
    kind: z.literal('style'),
    render: z.string().min(1),
    select: z.string().min(1),
    viewportWidth: z.number().int().positive(),
    state: StyleStateSchema,
    property: z.string().min(1),
  }),
  z.strictObject({ kind: z.enum(['text', 'count']), render: z.string().min(1), select: z.string().min(1), viewportWidth: z.number().int().positive(), state: StyleStateSchema }),
]);
export type Example = z.infer<typeof ExampleSchema>;

/** One reading of a cell: its text and the fact value that the example gives for it. */
export const ReadingSchema = z.strictObject({ text: z.string().min(1), value: z.string() });
export type Reading = z.infer<typeof ReadingSchema>;

/** The answer of the first reader for one cell. */
export const FirstReadingSchema = z.strictObject({
  cell: z.string().min(1),
  quote: CellQuoteSchema.optional(),
  conflict: z.array(CellQuoteSchema).optional(),
  readings: z.array(ReadingSchema).optional(),
  example: ExampleSchema.optional(),
});

/** One open point that the first reader names and that no cell covers. */
export const ReaderFlagSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/),
  condition: z.string().min(1),
  class: z.enum(['structure', 'behaviour', 'visual']),
  quotes: z.array(CellQuoteSchema).default([]),
  readings: z.array(ReadingSchema).default([]),
  example: ExampleSchema.optional(),
});
export type ReaderFlag = z.infer<typeof ReaderFlagSchema>;

/** The output of the first reader. Revision 2 of the table adds the flags. */
export const FirstReaderSchema = z.strictObject({ cells: z.array(FirstReadingSchema), flags: z.array(ReaderFlagSchema).optional() });
export type FirstReader = z.infer<typeof FirstReaderSchema>;

/** The output of the second reader: quotes only. */
export const SecondReaderSchema = z.strictObject({ cells: z.array(z.strictObject({ cell: z.string().min(1), quote: CellQuoteSchema.optional() })) });
export type SecondReader = z.infer<typeof SecondReaderSchema>;

/** Tells if a quote is verbatim at its anchor. */
export function quoteVerified(quote: CellQuote | undefined, anchors: ReadonlyMap<string, Anchor>): boolean {
  if (quote === undefined) return false;
  const anchor = anchors.get(quote.anchor);
  const text = normaliseSpace(quote.text);
  return anchor !== undefined && text !== '' && normaliseSpace(anchor.text).includes(text);
}

/** The status of one cell, with the readings and the example of the first reader. */
export interface CellStatus {
  readonly cell: string;
  readonly status: 'decided' | 'open' | 'conflict';
  readonly readings: readonly Reading[];
  readonly example: Example | null;
  /** Why a part of the readers' answer was not used. */
  readonly notes: readonly string[];
}

/** The renders and exports that an example can name. */
export interface ExampleScope {
  readonly renders: ReadonlySet<string>;
  readonly exports: ReadonlySet<string>;
}

/** Returns why an example is not a call of a pinned probe kind on this handoff, or null. */
export function exampleProblem(example: Example, scope: ExampleScope): string | null {
  if (example.kind === 'call') return scope.exports.has(`${example.module} ${example.export}`) ? null : `the call ${example.module} ${example.export} names no export of the surface`;
  return scope.renders.has(example.render) ? null : `the render ${example.render} is not a render of the item`;
}

/**
 * Decides the status of each cell. A cell is decided only when the two readers each give a verbatim
 * quote. It is a conflict when the first reader gives two verbatim quotes at two anchors. Each other
 * cell is open. A cell that a reader does not name is open.
 */
export function cellStatuses(list: Pick<CellList, 'cells' | 'anchors'>, first: FirstReader, second: SecondReader, scope: ExampleScope): CellStatus[] {
  const anchors = new Map(list.anchors.map((anchor) => [anchor.id, anchor]));
  const firstOf = new Map(first.cells.map((entry) => [entry.cell, entry]));
  const secondOf = new Map(second.cells.map((entry) => [entry.cell, entry]));
  return list.cells.map((cell) => {
    const one = firstOf.get(cell.id);
    const two = secondOf.get(cell.id);
    const notes: string[] = [];
    const conflictQuotes = (one?.conflict ?? []).filter((quote) => quoteVerified(quote, anchors));
    const conflict = new Set(conflictQuotes.map((quote) => quote.anchor)).size >= 2;
    const decided = !conflict && quoteVerified(one?.quote, anchors) && quoteVerified(two?.quote, anchors);
    if (one?.quote !== undefined && !quoteVerified(one.quote, anchors)) notes.push('the quote of the first reader is not verbatim');
    if (two?.quote !== undefined && !quoteVerified(two.quote, anchors)) notes.push('the quote of the second reader is not verbatim');
    if (!decided && quoteVerified(one?.quote, anchors) !== quoteVerified(two?.quote, anchors)) notes.push('one reader decides the cell and the other does not');
    let example: Example | null = one?.example ?? null;
    if (example !== null) {
      const problem = exampleProblem(example, scope);
      if (problem !== null) {
        notes.push(problem);
        example = null;
      }
    }
    return { cell: cell.id, status: decided ? 'decided' : conflict ? 'conflict' : 'open', readings: decided ? [] : (one?.readings ?? []), example: decided ? null : example, notes };
  });
}

/** Returns the cells of the reader flags. A flag is an open point that the reader names, so it has no quote that decides it. */
export function flagCells(first: FirstReader): Cell[] {
  return (first.flags ?? []).map((flag) => ({ id: `reader-flag:${flag.id}`, row: 'reader-flag' as const, class: flag.class, surface: flag.id, condition: flag.condition, anchors: flag.quotes.map((quote) => quote.anchor) }));
}

/** Returns the status of each reader flag: a conflict with two verbatim quotes at two anchors, and open in each other case. */
export function flagStatuses(first: FirstReader, anchors: readonly Anchor[], scope: ExampleScope): CellStatus[] {
  const byId = new Map(anchors.map((anchor) => [anchor.id, anchor]));
  return (first.flags ?? []).map((flag) => {
    const verified = flag.quotes.filter((quote) => quoteVerified(quote, byId));
    const problem = flag.example === undefined ? null : exampleProblem(flag.example, scope);
    return {
      cell: `reader-flag:${flag.id}`,
      status: new Set(verified.map((quote) => quote.anchor)).size >= 2 ? 'conflict' : 'open',
      readings: flag.readings,
      example: flag.example === undefined || problem !== null ? null : flag.example,
      notes: problem === null ? [] : [problem],
    };
  });
}

/** One ranked question: an open or conflict cell with its readings and its example. */
export interface RankedQuestion {
  readonly rank: number;
  readonly cell: Cell;
  readonly status: 'open' | 'conflict';
  readonly readings: readonly Reading[];
  readonly example: Example | null;
}

/** Ranks the open and conflict cells with `minReadings` readings or more: conflicts, then structure and scope, then behaviour, then visual detail. Ties follow the table, then the cell id. */
export function rankQuestions(cells: readonly Cell[], statuses: readonly CellStatus[], minReadings = 0): RankedQuestion[] {
  const byId = new Map(cells.map((cell) => [cell.id, cell]));
  const open = statuses.flatMap((status) => {
    const cell = byId.get(status.cell);
    return cell === undefined || status.status === 'decided' || status.readings.length < minReadings ? [] : [{ cell, status: status.status, readings: status.readings, example: status.example }];
  });
  const key = (entry: (typeof open)[number]): [number, number, number, string] => [entry.status === 'conflict' ? 0 : 1, CLASS_ORDER[entry.cell.class], ROW_ORDER.indexOf(entry.cell.row), entry.cell.id];
  open.sort((left, right) => {
    const a = key(left);
    const b = key(right);
    for (let index = 0; index < 3; index += 1) if (a[index] !== b[index]) return (a[index] as number) - (b[index] as number);
    return a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0;
  });
  return open.map((entry, index) => ({ rank: index + 1, ...entry }));
}

/** Writes the cell list as text for a reader: one line for each cell, its id, a tab and its condition. */
export function cellListText(list: Pick<CellList, 'cells'>): string {
  return `${list.cells.map((cell) => `${cell.id}\t${cell.condition}`).join('\n')}\n`;
}
