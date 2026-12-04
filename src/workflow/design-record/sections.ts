/**
 * The headed sections of the prose of a design record, for the design unit store.
 * A section is a top-level heading and the text up to the next heading.
 * A requirement heading is not a section, and a heading inside the body of a requirement is not a section.
 * The text of a section leaves out the typed plan block, because the plan units hold that content.
 */
import { fromMarkdown } from 'mdast-util-from-markdown';

/** One headed section: a stable id, the heading text and the trimmed body. */
export interface DesignSection {
  readonly id: string;
  readonly title: string;
  readonly text: string;
}

/** The start of each section id. */
const SECTION_ID_PREFIX = 'sec-';

/** The text of a heading without its markers, as the record reader reads it. */
function headingTitle(raw: string): string {
  return raw.replace(/^#{1,6}[ \t]+/, '').replace(/(?:\r\n|\r|\n)[ \t]*[=-]+[ \t]*$/, '')
    .replace(/[ \t]+#+[ \t]*$/, '').trim();
}

/** The lowercase slug of a title: runs of other characters become one hyphen. */
function slugOf(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug.length === 0 ? 'section' : slug.slice(0, 200);
}

/**
 * The sections of a design record, in source order.
 * An id is the prefix and the slug of the title. A repeated id, or an id in `taken`, gets the next free number.
 */
export function designSectionsOf(text: string, taken: ReadonlySet<string> = new Set(), planFence = 'remit-plan'): DesignSection[] {
  const bom = text.startsWith('﻿') ? 1 : 0;
  const tree = fromMarkdown(text.slice(bom));
  const headings: { start: number; end: number; title: string; skip: boolean }[] = [];
  let plan: { start: number; end: number } | undefined;
  let regionLevel: number | undefined;
  let requirementDepth: number | undefined;
  for (const node of tree.children) {
    const from = node.position?.start.offset;
    const to = node.position?.end.offset;
    if (from === undefined || to === undefined) throw new Error('Markdown node has no source span');
    const start = from + bom;
    const end = to + bom;
    if (node.type === 'code' && (node.lang?.startsWith(planFence) ?? false)) plan ??= { start, end };
    if (node.type !== 'heading') continue;
    const title = headingTitle(text.slice(start, end));
    if (requirementDepth !== undefined && node.depth <= requirementDepth) requirementDepth = undefined;
    if (regionLevel !== undefined && node.depth <= regionLevel) regionLevel = undefined;
    let skip = requirementDepth !== undefined;
    if (title === 'Design & Rationale') regionLevel = node.depth;
    else if (regionLevel !== undefined && !skip && /^DR-[1-9][0-9]*(?=[: \t]|$)/.test(title)) {
      requirementDepth = node.depth;
      skip = true;
    }
    headings.push({ start, end, title, skip });
  }
  const used = new Set(taken);
  const sections: DesignSection[] = [];
  headings.forEach((heading, index) => {
    if (heading.skip) return;
    const bodyEnd = headings[index + 1]?.start ?? text.length;
    let body = text.slice(heading.end, bodyEnd);
    if (plan !== undefined && plan.start >= heading.end && plan.end <= bodyEnd) {
      body = text.slice(heading.end, plan.start) + text.slice(plan.end, bodyEnd);
    }
    const base = `${SECTION_ID_PREFIX}${slugOf(heading.title)}`;
    let id = base;
    for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
    used.add(id);
    sections.push({ id, title: heading.title.length === 0 ? id : heading.title, text: body.trim() });
  });
  return sections;
}
