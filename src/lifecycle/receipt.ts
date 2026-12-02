/**
 * The signed settlement receipt file and its verifier.
 * The file holds the receipt body, every event row of the stream with its row hash, and an Ed25519 signature over the canonical body.
 * `remit verify-receipt <file>` checks the chain, the body and the signature with no store access.
 * The signature proves only that the holder of the signing key wrote the body.
 * A local actor with that key can write a new history and sign it again.
 */

import { createHash, createPublicKey, verify as cryptoVerify } from 'node:crypto';
import * as fs from 'node:fs';
import { z } from 'zod';
import { canonicalBytes, type CanonicalJsonValue } from '../utils/canonical-json.js';
import { computeRowHash, GENESIS_ROW_HASH, isRowHash } from '../utils/row-hash.js';

/** The only receipt file version that this binary writes and reads. */
export const RECEIPT_VERSION = 1 as const;

/** The notice that every receipt and export carries about the authored text that a capsule binds. */
export const BOUND_KNOWLEDGE_NOTICE =
  'This file holds the bound knowledge and the design-record text as authored. ' +
  'A public destination publishes that text. Remit does not redact it. Keep the file private unless you reviewed it.';

const HexDigest = z.string().regex(/^[0-9a-f]{64}$/);

/** Any JSON value. A claimed executor is stored as plain JSON and compared by canonical bytes. */
const JsonValueSchema: z.ZodType<CanonicalJsonValue> = z.lazy(() => z.union([
  z.string(), z.number(), z.boolean(), z.null(), z.array(JsonValueSchema), z.record(z.string(), JsonValueSchema),
]));

/** One stored row of the stream: its sequence, the stored payload text and its row hash. */
export const ReceiptChainRowSchema = z.object({
  sequence: z.number().int().positive(),
  payload: z.string().min(2),
  rowHash: HexDigest,
}).strict();
export type ReceiptChainRow = z.infer<typeof ReceiptChainRowSchema>;

/** The position of one row in the chain. */
const ChainPointSchema = z.object({ sequence: z.number().int().positive(), rowHash: HexDigest }).strict();

/** The signed body. Each digest is bare SHA-256 hex. */
export const ReceiptBodySchema = z.object({
  receiptVersion: z.literal(RECEIPT_VERSION),
  streamId: z.string().min(1),
  capsuleVersion: z.number().int().positive(),
  batchId: z.string().min(1),
  outcome: z.string().min(1),
  designDigest: HexDigest,
  capsuleDigest: HexDigest,
  settlementBundleDigest: HexDigest,
  gitRevision: z.string().regex(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/).nullable(),
  /** The executor that the settled batch claims. Remit does not verify it. */
  claimedExecutor: z.record(z.string(), JsonValueSchema).nullable(),
  /** The harness that prepare detected for the capsule. */
  detectedHarness: z.string().min(1).nullable(),
  settled: ChainPointSchema,
  head: ChainPointSchema,
  notice: z.literal(BOUND_KNOWLEDGE_NOTICE),
}).strict();
export type ReceiptBody = z.infer<typeof ReceiptBodySchema>;

/** The detached signature. `keyId` is the SHA-256 of the DER public key. */
export const ReceiptSignatureSchema = z.object({
  algorithm: z.literal('ed25519'),
  keyId: HexDigest,
  publicKeyPem: z.string().min(1),
  value: z.string().min(1),
}).strict();

export const ReceiptFileSchema = z.object({
  body: ReceiptBodySchema,
  chain: z.array(ReceiptChainRowSchema).min(1),
  signature: ReceiptSignatureSchema,
}).strict();
export type ReceiptFile = z.infer<typeof ReceiptFileSchema>;

/** The bytes that the signature covers. */
export function receiptSigningBytes(body: ReceiptBody): Buffer {
  return canonicalBytes(body);
}

/** The key id of a PEM public key: SHA-256 of its DER SubjectPublicKeyInfo bytes. */
export function receiptKeyId(publicKeyPem: string): string {
  const der = createPublicKey(publicKeyPem).export({ format: 'der', type: 'spki' });
  return createHash('sha256').update(der).digest('hex');
}

/** One named check of the verifier. */
export interface ReceiptCheck {
  readonly name: string;
  readonly passed: boolean;
  readonly detail: string;
}

/** The verdict of the verifier. `trust` names the root that the signature chains to. */
export interface ReceiptVerification {
  readonly valid: boolean;
  readonly trust: 'pinned-key' | 'embedded-key-only' | 'none';
  readonly keyId?: string;
  readonly laterRows: number;
  readonly laterSettlements: number;
  readonly checks: readonly ReceiptCheck[];
}

/** Recomputes every row hash. It returns the first sequence that does not match, or undefined. */
export function firstChainBreak(chain: readonly ReceiptChainRow[]): number | undefined {
  let previous = GENESIS_ROW_HASH;
  let expected = 1;
  for (const row of chain) {
    if (row.sequence !== expected) return row.sequence;
    let actual: string;
    try {
      actual = computeRowHash(previous, row.payload);
    } catch {
      return row.sequence;
    }
    if (actual !== row.rowHash) return row.sequence;
    previous = row.rowHash;
    expected += 1;
  }
  return undefined;
}

/** The type and data of a stored payload record. Other fields pass through. */
const PayloadRecordSchema = z.object({
  type: z.unknown().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
}).passthrough();

/** The type and data of one stored payload record. */
export type PayloadRecord = z.infer<typeof PayloadRecordSchema>;

/** The type and data of one payload text. A malformed payload gives an empty record. */
export function payloadRecordOf(payload: string): PayloadRecord {
  try {
    const parsed = PayloadRecordSchema.safeParse(JSON.parse(payload));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/** Parses the payload record of one row. A missing row gives an empty record. */
function recordOf(row: ReceiptChainRow | undefined): PayloadRecord {
  return row === undefined ? {} : payloadRecordOf(row.payload);
}

/** The bare hex value of the first bundle reference of a payload. */
function firstBundleDigest(data: Record<string, unknown> | undefined): unknown {
  const refs = data?.bundleRefs;
  if (!Array.isArray(refs)) return undefined;
  const first: unknown = refs[0];
  if (typeof first !== 'object' || first === null) return undefined;
  const digest: unknown = Reflect.get(first, 'digest');
  return typeof digest === 'object' && digest !== null ? Reflect.get(digest, 'value') : undefined;
}

/** True when two JSON values have the same canonical bytes. */
function sameJson(a: unknown, b: unknown): boolean {
  const left = JsonValueSchema.safeParse(a);
  const right = JsonValueSchema.safeParse(b);
  if (!left.success || !right.success) return false;
  try {
    return canonicalBytes(left.data).equals(canonicalBytes(right.data));
  } catch {
    return false;
  }
}

/** Checks that the signature verifies under the embedded key, and under the pinned key when one is given. */
function signatureChecks(receipt: ReceiptFile, pinnedKeyPem: string | undefined): { checks: ReceiptCheck[]; trust: ReceiptVerification['trust'] } {
  const { signature } = receipt;
  const checks: ReceiptCheck[] = [];
  let keyId: string | undefined;
  try {
    keyId = receiptKeyId(signature.publicKeyPem);
  } catch {
    keyId = undefined;
  }
  checks.push({ name: 'key-id', passed: keyId === signature.keyId, detail: keyId === signature.keyId ? 'The key id is the digest of the embedded key.' : 'The key id does not match the embedded key.' });
  let verified = false;
  try {
    verified = cryptoVerify(null, receiptSigningBytes(receipt.body), createPublicKey(signature.publicKeyPem), Buffer.from(signature.value, 'base64'));
  } catch {
    verified = false;
  }
  checks.push({ name: 'signature', passed: verified, detail: verified ? 'The Ed25519 signature verifies over the canonical body.' : 'The signature does not verify over the canonical body.' });
  if (pinnedKeyPem === undefined) return { checks, trust: verified && keyId === signature.keyId ? 'embedded-key-only' : 'none' };
  let pinnedId: string | undefined;
  try {
    pinnedId = receiptKeyId(pinnedKeyPem);
  } catch {
    pinnedId = undefined;
  }
  const pinned = pinnedId !== undefined && pinnedId === signature.keyId;
  checks.push({ name: 'trusted-key', passed: pinned, detail: pinned ? 'The receipt key is the trusted key.' : 'The receipt key is not the trusted key.' });
  return { checks, trust: verified && pinned ? 'pinned-key' : 'none' };
}

/**
 * Verifies a parsed receipt file. It recomputes the chain, binds the body to the settled and prepared rows, and checks the signature.
 * It also counts the rows after the settlement, so a reader sees a later settlement of the same workflow.
 */
export function verifyReceipt(receipt: ReceiptFile, pinnedKeyPem?: string): ReceiptVerification {
  const { body, chain } = receipt;
  const checks: ReceiptCheck[] = [];
  const brokenAt = firstChainBreak(chain);
  checks.push({ name: 'chain', passed: brokenAt === undefined, detail: brokenAt === undefined ? `All ${chain.length} row hashes recompute from the genesis hash.` : `The chain breaks at sequence ${brokenAt}.` });

  const last = chain.at(-1);
  const headMatches = last !== undefined && last.sequence === body.head.sequence && last.rowHash === body.head.rowHash;
  checks.push({ name: 'head', passed: headMatches, detail: headMatches ? `The body names the last row, sequence ${body.head.sequence}.` : 'The body head is not the last row of the chain.' });

  const settledRow = chain.find((row) => row.sequence === body.settled.sequence);
  const settled = recordOf(settledRow);
  const settledMatches = settledRow?.rowHash === body.settled.rowHash && settled.type === 'execution.settled'
    && settled.data?.workflowId === body.streamId && settled.data.capsuleVersion === body.capsuleVersion
    && settled.data.batchId === body.batchId && settled.data.outcome === body.outcome
    && firstBundleDigest(settled.data) === body.settlementBundleDigest
    && sameJson(settled.data.executor ?? null, body.claimedExecutor);
  checks.push({ name: 'settled-row', passed: settledMatches, detail: settledMatches ? `Sequence ${body.settled.sequence} is the named execution.settled row.` : 'The body does not match its execution.settled row.' });

  const prepared = chain.map(recordOf).filter((record) => record.type === 'workflow.prepared' && record.data?.capsuleVersion === body.capsuleVersion);
  const preparedMatches = prepared.length === 1 && prepared[0]?.data?.capsuleDigest === body.capsuleDigest
    && prepared[0].data.planRecordDigest === body.designDigest && prepared[0].data.workflowId === body.streamId
    && (prepared[0].data.detectedHarness ?? null) === body.detectedHarness;
  checks.push({ name: 'prepared-row', passed: preparedMatches, detail: preparedMatches ? `The capsule and design digests match the workflow.prepared row of capsule ${body.capsuleVersion}.` : 'The body does not match one workflow.prepared row.' });

  const signed = signatureChecks(receipt, pinnedKeyPem);
  checks.push(...signed.checks);

  const later = chain.filter((row) => row.sequence > body.settled.sequence);
  const laterSettlements = later.filter((row) => recordOf(row).type === 'execution.settled').length;
  const valid = checks.every((check) => check.passed);
  return {
    valid,
    trust: valid ? signed.trust : 'none',
    keyId: receipt.signature.keyId,
    laterRows: later.length,
    laterSettlements,
    checks,
  };
}

/** Exit code of a receipt that fails a check or cannot be read. */
export const RECEIPT_INVALID_EXIT_CODE = 1;

/** Exit code of a call with an unknown or missing argument. */
export const RECEIPT_USAGE_EXIT_CODE = 2;

const USAGE = 'Usage: remit verify-receipt <file> [--trusted-key <public-key.pem>] [--json]\n';

/**
 * Runs `remit verify-receipt`. It reads the receipt file and an optional trusted public key, and opens no store.
 * It exits 0 when every check passes and 1 otherwise.
 */
export function runVerifyReceipt(args: readonly string[], out: (text: string) => void = (text) => process.stdout.write(text), err: (text: string) => void = (text) => process.stderr.write(text)): number {
  let file: string | undefined;
  let trustedKeyPath: string | undefined;
  let json = false;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === '--json') json = true;
    else if (arg === '--trusted-key') trustedKeyPath = args[++index];
    else if (arg !== undefined && !arg.startsWith('-') && file === undefined) file = arg;
    else {
      err(USAGE);
      return RECEIPT_USAGE_EXIT_CODE;
    }
  }
  if (file === undefined || (args.includes('--trusted-key') && trustedKeyPath === undefined)) {
    err(USAGE);
    return RECEIPT_USAGE_EXIT_CODE;
  }
  let receipt: ReceiptFile;
  let pinned: string | undefined;
  try {
    const parsed = ReceiptFileSchema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')));
    if (!parsed.success) throw new Error(`The file is not a version ${RECEIPT_VERSION} Remit receipt: ${parsed.error.issues[0]?.message ?? 'invalid shape'}`);
    receipt = parsed.data;
    pinned = trustedKeyPath === undefined ? undefined : fs.readFileSync(trustedKeyPath, 'utf8');
  } catch (error) {
    err(`verify-receipt: ${error instanceof Error ? error.message : String(error)}\n`);
    return RECEIPT_INVALID_EXIT_CODE;
  }
  const verdict = verifyReceipt(receipt, pinned);
  if (json) {
    out(`${JSON.stringify({ file, ...verdict }, null, 2)}\n`);
  } else {
    for (const check of verdict.checks) out(`${check.passed ? 'pass' : 'FAIL'}  ${check.name}: ${check.detail}\n`);
    out(`trust: ${verdict.trust}; rows after the settlement: ${verdict.laterRows}; later settlements: ${verdict.laterSettlements}\n`);
    out(`${verdict.valid ? 'Receipt verified.' : 'Receipt NOT verified.'}\n`);
  }
  return verdict.valid ? 0 : RECEIPT_INVALID_EXIT_CODE;
}

/** True when the value is a SHA-256 hex digest. The receipt writer uses it to refuse a malformed stored digest. */
export function isReceiptDigest(value: unknown): value is string {
  return isRowHash(value);
}
