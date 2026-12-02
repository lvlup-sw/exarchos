/**
 * The packet of a spec extractor. It is the work directory that a subject agent gets. A list of
 * anchors and the render targets of the item go beside it.
 *
 * The packet holds no gold record, no reference and no variant id. The anchor list and the render
 * list go to the extractor in its prompt, so no file of the work directory changes.
 */
import fs from 'node:fs';
import path from 'node:path';

import { materializeRun } from '../materialize.js';
import { listTreeFiles } from '../tree.js';
import { anchorsOf, type Anchor, type SourceKind } from './spec.js';

/** One source that the packet offers to the extractor. */
export interface PacketSource {
  readonly id: string;
  readonly kind: SourceKind;
  readonly path: string;
}

/** What the extractor gets besides the directory. */
export interface SpecPacket {
  readonly dir: string;
  readonly sources: readonly PacketSource[];
  readonly anchors: readonly Anchor[];
  readonly renders: Readonly<Record<string, unknown>>;
}

/** Returns the source id of a file: its base name with no extension, in lower case, with hyphens. */
function sourceId(file: string): string {
  return path.posix
    .basename(file, path.posix.extname(file))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Returns the sources of a work directory: each document of `design/` and each stylesheet of the
 * base tree that declares a custom property. Two files with one id get a number after the id.
 */
export function packetSources(dir: string): PacketSource[] {
  const sources: PacketSource[] = [];
  const used = new Map<string, number>();
  const add = (file: string, kind: SourceKind): void => {
    const base = sourceId(file) || 'source';
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    sources.push({ id: count === 1 ? base : `${base}-${count}`, kind, path: file });
  };
  for (const file of listTreeFiles(dir)) {
    if (file.startsWith('design/') && file.endsWith('.md')) add(file, 'markdown');
    else if (file.startsWith('design/') && file.endsWith('.html')) add(file, 'html-mockup');
  }
  for (const file of listTreeFiles(dir)) {
    if (!file.startsWith('design/') && file.endsWith('.css') && /--[A-Za-z0-9_-]+\s*:/.test(fs.readFileSync(path.join(dir, file), 'utf8'))) add(file, 'css-tokens');
  }
  return sources;
}

/** Builds the packet of one item and handoff in a new directory outside the repository. */
export function buildSpecPacket(itemDir: string, dir: string, variant?: string): SpecPacket {
  const run = materializeRun(itemDir, dir, { variant });
  const sources = packetSources(run.dir);
  const anchors = sources.flatMap((source) => anchorsOf(source.kind, source.id, fs.readFileSync(path.join(run.dir, source.path), 'utf8')));
  return { dir: run.dir, sources, anchors, renders: run.item.renders };
}

/** Writes the anchor list of a packet as text: one line for each anchor, its id and its text. */
export function anchorListText(packet: SpecPacket): string {
  const lines = packet.sources.map((source) => `source ${source.id} (${source.kind}): ${source.path}`);
  for (const anchor of packet.anchors) lines.push(`${anchor.id}\t${anchor.text.length > 240 ? `${anchor.text.slice(0, 240)}…` : anchor.text}`);
  return `${lines.join('\n')}\n`;
}
