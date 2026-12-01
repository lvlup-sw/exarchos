/**
 * The observer of the three visual check kinds.
 *
 * It gets the HTML of a render target from the tree: the result of one export, called in
 * a child process, or one HTML file. It then resolves the styles statically and records
 * the elements that the selectors of a check match. It runs no browser.
 */
import fs from 'node:fs';
import path from 'node:path';

import { TREE_IGNORES } from '../schema.js';
import type { ElementSnapshot, RenderTarget, StyleOperand, StyleState } from '../schema.js';
import { StyleResolver } from './cascade.js';
import { callExport } from './child.js';
import type { ImportLoader, SheetSource } from './css.js';
import type { CheckOf, ObservationOf } from './decision.js';
import { matchesAny } from './glob.js';
import { parseDocument } from './html.js';
import type { DomDocument } from './html.js';

/** The time limit of the child process that renders a `module-export` target. */
const RENDER_TIMEOUT_MS = 10_000;

/** The visual check kinds. */
type VisualCheck = CheckOf<'dom-structure'> | CheckOf<'style-token'> | CheckOf<'style-relation'>;

/** The document of one render target with the stylesheets of its sources, or the reason why it did not load. */
export type LoadedRender =
  | { readonly ok: true; readonly document: DomDocument; readonly sheets: readonly SheetSource[]; readonly notes: readonly string[] }
  | { readonly ok: false; readonly message: string };

/** What the observer gives for one check: the observation, and a message when a selector of the check is not read. */
export interface RenderReading {
  readonly observation: ObservationOf<'render'>;
  readonly unreadable: string | null;
}

/** Reads one file of the tree. A path that leaves the tree and a missing file give null. */
function readTreeFile(tree: string, relative: string): string | null {
  const normal = path.posix.normalize(relative);
  if (normal === '..' || normal.startsWith('../') || normal.startsWith('/')) return null;
  const absolute = path.resolve(tree, ...normal.split('/'));
  return fs.existsSync(absolute) && fs.statSync(absolute).isFile() ? fs.readFileSync(absolute, 'utf8') : null;
}

/** Returns the HTML of a render target, or the reason why the target gave none. */
async function loadHtml(tree: string, target: RenderTarget): Promise<{ html: string } | { message: string }> {
  if (target.kind === 'html-file') {
    const html = readTreeFile(tree, target.path);
    return html === null ? { message: `the file ${target.path} is absent` } : { html };
  }
  const call = { module: target.module, export: target.export, args: target.args };
  const result = await callExport(tree, call, RENDER_TIMEOUT_MS);
  if (result.outcome === 'threw') return { message: `${target.module} ${target.export} threw ${result.name}: ${result.message}` };
  if (typeof result.value !== 'string') return { message: `${target.module} ${target.export} did not return an HTML string` };
  return { html: result.value };
}

/** Returns the path in the tree of a linked stylesheet, or null for a link with a scheme. */
function linkPath(target: RenderTarget, href: string): string | null {
  if (/^(?:[A-Za-z][A-Za-z0-9+.-]*:|\/\/)/.test(href)) return null;
  const clean = href.replace(/[?#].*$/, '');
  const base = clean.startsWith('/') ? target.root : documentBase(target);
  return path.posix.normalize(path.posix.join(base, clean.replace(/^\/+/, '')));
}

/** Returns the directory that a relative address of the document starts at. */
function documentBase(target: RenderTarget): string {
  return target.kind === 'module-export' ? target.root : path.posix.dirname(target.path);
}

/**
 * The form of an `@import` address that the reader follows: a plain path that ends with `.css`,
 * then an optional query and an optional fragment. A browser changes or refuses each other form.
 * It trims white space, decodes an escape, and takes no rule from a file that is not served as CSS.
 */
const IMPORT_ADDRESS = /^([A-Za-z0-9._~/-]*\.css)(?:\?[A-Za-z0-9._~/=&-]*)?(?:#[A-Za-z0-9._~/=&-]*)?$/;

/** Returns the segments of a relative POSIX path in its normal form. The path `.` has none. */
function segmentsOf(relative: string): string[] {
  const normal = path.posix.normalize(relative);
  return normal === '.' ? [] : normal.split('/');
}

/**
 * Returns the path in the tree of an `@import` address, or null for an address that the reader
 * does not follow. A relative address starts at `base`, the directory of the stylesheet that
 * holds the rule. An address with a first `/` starts at `root` of the render target.
 *
 * The page sees the files below `root` only. So a stylesheet outside `root` has no known address,
 * and an address that climbs above `root` gives null. An address of another form than
 * `IMPORT_ADDRESS` gives null, and so does a path below a directory that no tree holds.
 */
function importPath(target: RenderTarget, base: string, address: string): string | null {
  const plain = IMPORT_ADDRESS.exec(address)?.[1];
  if (plain === undefined || plain.includes('//')) return null;
  const root = segmentsOf(target.root);
  const from = segmentsOf(base);
  if (root.includes('..') || root.some((segment, index) => from[index] !== segment)) return null;
  const parts = plain.startsWith('/') ? [] : from.slice(root.length);
  for (const segment of plain.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment !== '..') parts.push(segment);
    else if (parts.pop() === undefined) return null;
  }
  const file = [...root, ...parts].join('/');
  return matchesAny(file, TREE_IGNORES) ? null : file;
}

/**
 * Returns the loader of the `@import` rules of one stylesheet of a tree. `base` is the
 * directory of the stylesheet, and `chain` holds the files that led to it. A file of the
 * chain gives no rule a second time, as in a browser.
 */
function importLoader(tree: string, target: RenderTarget, base: string, chain: readonly string[]): ImportLoader {
  return (address) => {
    const file = importPath(target, base, address);
    if (file === null) return 'unread';
    if (chain.includes(file)) return { css: '', load: () => 'unread' };
    const css = readTreeFile(tree, file);
    if (css === null) return 'absent';
    return { css, load: importLoader(tree, target, path.posix.dirname(file), [...chain, file]) };
  };
}

/**
 * Loads one render target of a tree: the document and its stylesheets. The stylesheets of the
 * target come first. Each `style` element and each linked stylesheet follow in document order.
 * Each stylesheet carries the loader of its `@import` rules.
 */
export async function loadRender(tree: string, target: RenderTarget): Promise<LoadedRender> {
  const loaded = await loadHtml(tree, target);
  if ('message' in loaded) return { ok: false, message: loaded.message };
  const document = parseDocument(loaded.html);
  const sheets: SheetSource[] = [];
  const notes: string[] = [];
  const addFile = (file: string): void => {
    const normal = path.posix.normalize(file);
    const css = readTreeFile(tree, normal);
    if (css === null) notes.push(`missing stylesheet ${file}`);
    else sheets.push({ css, load: importLoader(tree, target, path.posix.dirname(normal), [normal]) });
  };
  for (const file of target.stylesheets) addFile(file);
  for (const style of document.styles) {
    if (style.kind === 'inline') {
      sheets.push({ css: style.css, load: importLoader(tree, target, documentBase(target), []) });
      continue;
    }
    const file = linkPath(target, style.href);
    if (file === null) notes.push(`link ${style.href}`);
    else addFile(file);
  }
  return { ok: true, document, sheets, notes };
}

/** Returns each selector of a check with the properties that the check reads on its matches. */
function readsOf(check: VisualCheck): Map<string, Set<string>> {
  const reads = new Map<string, Set<string>>();
  const add = (selector: string, property?: string): void => {
    const properties = reads.get(selector) ?? new Set<string>();
    if (property !== undefined) properties.add(property);
    reads.set(selector, properties);
  };
  const addOperand = (operand: StyleOperand): void => {
    add(operand.select, operand.property);
    for (const alternative of operand.alternatives) add(alternative.select, alternative.property);
  };
  if (check.kind === 'dom-structure') add(check.select);
  else if (check.kind === 'style-token') {
    for (const candidate of [check, ...check.alternatives]) {
      add(candidate.select, candidate.property);
      if (candidate.when !== undefined) add(candidate.select, candidate.when.property);
    }
  } else if (check.relation.type === 'order') for (const selector of check.relation.selectors) add(selector);
  else if (check.relation.type === 'equal') for (const operand of check.relation.operands) addOperand(operand);
  else for (const operand of [check.relation.numerator, check.relation.denominator]) addOperand(operand);
  return reads;
}

/** Builds resolvers for one loaded render and keeps one for each viewport width and state. */
export class RenderResolvers {
  readonly #loaded: Extract<LoadedRender, { ok: true }>;
  readonly #resolvers = new Map<string, StyleResolver>();

  constructor(loaded: Extract<LoadedRender, { ok: true }>) {
    this.#loaded = loaded;
  }

  /** Returns the resolver of one viewport width and one state. */
  at(viewportWidth: number, state: StyleState): StyleResolver {
    const key = `${viewportWidth}:${state}`;
    let resolver = this.#resolvers.get(key);
    if (resolver === undefined) {
      resolver = new StyleResolver({ document: this.#loaded.document, sheets: this.#loaded.sheets, viewportWidth, state });
      this.#resolvers.set(key, resolver);
    }
    return resolver;
  }

  /** Records what one visual check reads: each selector with its matches, their styles and the skipped constructs. */
  read(check: VisualCheck): RenderReading {
    const resolver = this.at(check.viewportWidth, check.state);
    const selections: Record<string, ElementSnapshot[]> = {};
    let unreadable: string | null = null;
    for (const [selector, properties] of readsOf(check)) {
      const elements = resolver.select(selector);
      if (elements === null) {
        unreadable = `the selector ${selector} of the check is not one that static resolution reads`;
        continue;
      }
      selections[selector] = elements.map((element) => {
        const styles: ElementSnapshot['styles'] = {};
        for (const property of properties) styles[property] = resolver.style(element, property);
        return {
          order: element.order,
          tag: element.tag,
          attributes: { ...element.attributes },
          text: element.text,
          styles,
          reordered: resolver.reordered(element),
          hidden: resolver.hidden(element),
        };
      });
    }
    return {
      observation: {
        kind: 'render',
        render: check.render,
        viewportWidth: check.viewportWidth,
        state: check.state,
        selections,
        unsupported: [...this.#loaded.notes, ...resolver.unsupported],
      },
      unreadable,
    };
  }
}
