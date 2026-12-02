/**
 * The hash chain of the event ledger.
 * Each row hash is SHA-256 over the previous row hash and the canonical JSON of the payload record.
 * The first row of a stream chains from 32 zero bytes.
 * The store and the receipt verifier use this one function, so both compute the same bytes.
 */

import { createHash } from 'node:crypto';
import { canonicalBytes, type CanonicalJsonValue } from './canonical-json.js';

/** The previous hash of the first row of each stream. */
export const GENESIS_ROW_HASH = '0'.repeat(64);

const HEX_DIGEST = /^[0-9a-f]{64}$/;

/** True when the value is a 64-digit lowercase hexadecimal SHA-256 digest. */
export function isRowHash(value: unknown): value is string {
  return typeof value === 'string' && HEX_DIGEST.test(value);
}

/**
 * Computes the hash of one row from the previous row hash and the stored payload text.
 * The payload is parsed and serialized again as canonical JSON, so key order does not change the hash.
 * The index columns are not input, because they derive from the payload.
 */
export function computeRowHash(previousRowHash: string, payloadText: string): string {
  if (!isRowHash(previousRowHash)) throw new Error('The previous row hash is not a SHA-256 hex digest.');
  const record = JSON.parse(payloadText) as CanonicalJsonValue;
  return createHash('sha256')
    .update(Buffer.from(previousRowHash, 'hex'))
    .update(canonicalBytes(record))
    .digest('hex');
}
