/**
 * The element tree of a rendered document.
 *
 * `parse5` parses the HTML as a complete document, so `html`, `head` and `body` always
 * exist. The `order` of an element is its index in a preorder walk, with `html` at 0.
 * A comment is not an element, so markup inside a comment selects nothing.
 */
import { defaultTreeAdapter as adapter, parse } from 'parse5';
import type { DefaultTreeAdapterTypes } from 'parse5';

/** One element of a document. */
export interface DomElement {
  readonly order: number;
  /** The tag name in lower case. */
  readonly tag: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly parent: DomElement | null;
  /** The element children, in document order. */
  readonly children: DomElement[];
  /** The text content with single spaces, trimmed. */
  readonly text: string;
}

/** A style source that the document itself carries. */
export type DocumentStyle = { readonly kind: 'inline'; readonly css: string } | { readonly kind: 'link'; readonly href: string };

/** A parsed document: its elements in preorder and its style sources in document order. */
export interface DomDocument {
  readonly elements: readonly DomElement[];
  readonly styles: readonly DocumentStyle[];
}

/** Returns the raw text content of a node and its descendants. */
function rawText(node: DefaultTreeAdapterTypes.Node): string {
  if (adapter.isTextNode(node)) return node.value;
  if (!('childNodes' in node)) return '';
  return node.childNodes.map(rawText).join('');
}

/** Tells if the `rel` attribute of a link names a stylesheet. */
function isStylesheetLink(attributes: Readonly<Record<string, string>>): boolean {
  return (attributes['rel'] ?? '').toLowerCase().split(/\s+/).includes('stylesheet') && (attributes['href'] ?? '') !== '';
}

/** Parses an HTML text and returns its element tree. */
export function parseDocument(html: string): DomDocument {
  const elements: DomElement[] = [];
  const styles: DocumentStyle[] = [];
  const visit = (node: DefaultTreeAdapterTypes.ParentNode, parent: DomElement | null): void => {
    for (const child of node.childNodes) {
      if (!adapter.isElementNode(child)) continue;
      const attributes: Record<string, string> = {};
      for (const attribute of child.attrs) attributes[attribute.name] = attribute.value;
      const element: DomElement = {
        order: elements.length,
        tag: child.tagName.toLowerCase(),
        attributes,
        parent,
        children: [],
        text: rawText(child).replace(/\s+/g, ' ').trim(),
      };
      elements.push(element);
      parent?.children.push(element);
      if (element.tag === 'style') styles.push({ kind: 'inline', css: rawText(child) });
      if (element.tag === 'link' && isStylesheetLink(attributes)) styles.push({ kind: 'link', href: attributes['href'] ?? '' });
      visit(child, element);
    }
  };
  visit(parse(html), null);
  return { elements, styles };
}
