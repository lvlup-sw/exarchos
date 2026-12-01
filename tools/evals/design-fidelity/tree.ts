/**
 * Implementation trees of the design-fidelity benchmark.
 *
 * A tree is a complete directory under `GRADER_TREES_DIR`. This module builds one from
 * a base tree and an overlay, or from a snapshot. It also lists the paths of a tree that
 * differ from the base tree by content. No path of `TREE_IGNORES` is copied, listed or compared.
 *
 * The module reads `base/` of an item and the directory that a `TreeRef` names. It reads
 * no intent record.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { matchesAny } from './checks/glob.js';
import { BASE_DIR, CORPUS_ROOT, TREE_IGNORES } from './schema.js';
import type { ChangedPath, TreeRef } from './schema.js';

/** The name prefix of each directory that this module creates. `removeTree` deletes no other directory. */
export const TREE_DIR_PREFIX = 'design-fidelity-tree-';

/** What `materializeOverlay` needs. */
export interface OverlaySpec {
  /** The absolute path of the base tree. */
  readonly baseDir: string;
  /** The absolute path of the overlay, or null for the base tree alone. */
  readonly overlayDir: string | null;
  /** The paths to delete after the copy, relative to the tree root. */
  readonly delete?: readonly string[];
  /** The directory that receives the tree. The default is `GRADER_TREES_DIR`. */
  readonly parent?: string;
}

/** Where `materializeTree` finds the parts of a tree. */
export interface TreeRoots {
  /** The absolute path of the item directory. Its `base/` is the base tree of an overlay. */
  readonly itemDir: string;
  /** The root of a `corpus` reference. The default is `CORPUS_ROOT`. */
  readonly corpusRoot?: string;
  /** The root of a `bank` reference. A `bank` reference with no bank root is an error. */
  readonly bankRoot?: string;
  /** The directory that receives the tree. The default is `GRADER_TREES_DIR`. */
  readonly parent?: string;
}

/** Tells if a relative path is outside each tree. A directory is tested with a name below it. */
function isIgnored(relative: string, isDirectory: boolean): boolean {
  return matchesAny(isDirectory ? `${relative}/_` : relative, TREE_IGNORES);
}

/** Returns the absolute path of a relative POSIX path of a tree. It refuses a path that leaves the tree. */
function inside(root: string, relative: string): string {
  const absolute = path.resolve(root, ...relative.split('/'));
  const fromRoot = path.relative(root, absolute);
  if (fromRoot === '' || fromRoot.startsWith('..') || path.isAbsolute(fromRoot)) {
    throw new Error(`the path ${relative} is not inside the tree ${root}`);
  }
  return absolute;
}

/** Adds each file below one directory to a list, as a relative POSIX path. */
function collect(root: string, relative: string, files: string[]): void {
  const directory = relative === '' ? root : inside(root, relative);
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const child = relative === '' ? entry.name : `${relative}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!isIgnored(child, true)) collect(root, child, files);
    } else if (!isIgnored(child, false)) {
      files.push(child);
    }
  }
}

/** Returns each file of a tree as a relative POSIX path, in sorted order. A symbolic link counts as a file. */
export function listTreeFiles(root: string): string[] {
  const files: string[] = [];
  if (fs.existsSync(root)) collect(root, '', files);
  return files.sort();
}

/** Copies each file of one directory over a tree, at the same relative path. */
function copyOver(source: string, tree: string): void {
  for (const relative of listTreeFiles(source)) {
    const from = inside(source, relative);
    const to = inside(tree, relative);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.rmSync(to, { recursive: true, force: true });
    if (fs.lstatSync(from).isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(from), to);
    else fs.copyFileSync(from, to);
  }
}

/**
 * The directory that receives each tree when the caller names no parent. It is private to
 * the user, and it is no sibling of a work directory of a subject agent. A grader tree can
 * hold a hidden test file while a check runs.
 */
export const GRADER_TREES_DIR = path.join(os.tmpdir(), 'design-fidelity-graders');

/** Creates an empty tree directory below a parent directory. */
function createTreeDir(parent: string | undefined): string {
  const root = parent ?? GRADER_TREES_DIR;
  if (parent === undefined) fs.mkdirSync(root, { recursive: true, mode: 0o700 });
  return fs.mkdtempSync(path.join(root, TREE_DIR_PREFIX));
}

/**
 * Builds a tree: a copy of the base tree, then each file of the overlay over it, then the
 * deletes. Returns the absolute path of the tree. The caller removes it with `removeTree`.
 */
export function materializeOverlay(spec: OverlaySpec): string {
  if (!fs.existsSync(spec.baseDir)) throw new Error(`the base tree ${spec.baseDir} is absent`);
  if (spec.overlayDir !== null && !fs.existsSync(spec.overlayDir)) throw new Error(`the overlay ${spec.overlayDir} is absent`);
  const tree = createTreeDir(spec.parent);
  copyOver(spec.baseDir, tree);
  if (spec.overlayDir !== null) copyOver(spec.overlayDir, tree);
  for (const relative of spec.delete ?? []) fs.rmSync(inside(tree, relative), { recursive: true, force: true });
  return tree;
}

/** Builds the tree that a `TreeRef` names. An overlay goes over `base/` of the item. A snapshot is copied whole. */
export function materializeTree(ref: TreeRef, roots: TreeRoots): string {
  const root = ref.root === 'corpus' ? (roots.corpusRoot ?? CORPUS_ROOT) : roots.bankRoot;
  if (root === undefined) throw new Error(`the tree ${ref.dir} is in the bank, and no bank root is given`);
  const dir = inside(root, ref.dir);
  if (ref.kind === 'overlay') {
    return materializeOverlay({
      baseDir: path.join(roots.itemDir, BASE_DIR),
      overlayDir: dir,
      delete: ref.delete,
      ...(roots.parent === undefined ? {} : { parent: roots.parent }),
    });
  }
  if (!fs.existsSync(dir)) throw new Error(`the snapshot ${dir} is absent`);
  const tree = createTreeDir(roots.parent);
  copyOver(dir, tree);
  return tree;
}

/** Returns the content of one file of a tree. A symbolic link gives the text of its target path. */
function contentOf(root: string, relative: string): Buffer {
  const absolute = inside(root, relative);
  if (fs.lstatSync(absolute).isSymbolicLink()) return Buffer.from(`link:${fs.readlinkSync(absolute)}`);
  return fs.readFileSync(absolute);
}

/** Returns each path of a tree that differs from the base tree by content, in sorted order. */
export function changedPaths(baseDir: string, treeDir: string): ChangedPath[] {
  const before = new Set(listTreeFiles(baseDir));
  const after = new Set(listTreeFiles(treeDir));
  const changes: ChangedPath[] = [];
  for (const file of [...new Set([...before, ...after])].sort()) {
    if (!before.has(file)) changes.push({ path: file, change: 'added' });
    else if (!after.has(file)) changes.push({ path: file, change: 'deleted' });
    else if (!contentOf(baseDir, file).equals(contentOf(treeDir, file))) changes.push({ path: file, change: 'modified' });
  }
  return changes;
}

/** Deletes a tree that this module created. It refuses each other directory. */
export function removeTree(tree: string): void {
  if (!path.isAbsolute(tree) || !path.basename(tree).startsWith(TREE_DIR_PREFIX)) {
    throw new Error(`${tree} is not a tree of this module`);
  }
  fs.rmSync(tree, { recursive: true, force: true });
}
