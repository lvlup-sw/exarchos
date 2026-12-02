/**
 * Canonical content digests for registry and release identity.
 *
 * The hash runs on text with normalized line endings. Thus a CRLF checkout and an LF checkout
 * give the same digest. This module is pure. A caller supplies the bytes.
 */

import { createHash } from 'node:crypto';

/** The single digest algorithm. Digests are emitted as `sha256:<64 hex>`. */
export const DIGEST_ALGORITHM = 'sha256' as const;

/** Matches a well-formed digest string: `sha256:` + 64 lowercase hex chars. */
export const DIGEST_RE = /^sha256:[0-9a-f]{64}$/;

/**
 * Changes `\r\n` and `\r` to `\n` and removes the trailing newlines. Other content stays the
 * same. The transform is idempotent.
 */
export function canonicalizeText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n+$/, '');
}

/** Returns the `sha256:<hex>` digest of the canonicalized text. */
export function digestText(text: string): string {
  const canonical = canonicalizeText(text);
  const hex = createHash(DIGEST_ALGORITHM).update(canonical, 'utf8').digest('hex');
  return `${DIGEST_ALGORITHM}:${hex}`;
}

/**
 * Digests the canonicalized parts joined with `\n`. The order is significant. For a digest
 * that ignores order, use {@link digestIdentifierSet}.
 */
export function digestParts(parts: readonly string[]): string {
  return digestText(parts.map(canonicalizeText).join('\n'));
}

/**
 * Digests a set of identifiers. It removes duplicates and sorts the identifiers first, so the
 * source order has no effect on the digest.
 */
export function digestIdentifierSet(identifiers: readonly string[]): string {
  const canonical = [...new Set(identifiers)].sort();
  return digestParts(canonical);
}

/** True when `digest` is a well-formed `sha256:<64 hex>` string. */
export function isWellFormedDigest(digest: string): boolean {
  return DIGEST_RE.test(digest);
}
