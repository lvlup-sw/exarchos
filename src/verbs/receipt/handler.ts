/**
 * `remit receipt` writes the signed receipt of the latest settlement of one workflow.
 * It reads the hash chain of the stream, binds the settlement to its prepared capsule and design, and signs the body.
 * The signing key is an Ed25519 key in the state directory. The first receipt creates it.
 * The verb appends no event, so the receipt head is the stream head at the time of the read.
 */

import { createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { z } from 'zod';
import type { DispatchContext } from '../../dispatch/core/dispatch.js';
import type { ToolResult } from '../../format.js';
import { EnvelopeSchema } from '../../contract/schemas/envelope.js';
import { decodeSettlementBundle } from '../settle/settlement-bundle.js';
import { atomicReplace } from '../../utils/atomic-write.js';
import { signDetached } from '../../runtime/extensions/trust-root.js';
import { BOUND_KNOWLEDGE_NOTICE } from '../../utils/bound-knowledge-notice.js';
import {
  RECEIPT_VERSION,
  firstChainBreak,
  isReceiptDigest,
  payloadRecordOf,
  receiptKeyId,
  receiptSigningBytes,
  ReceiptBodySchema,
  type ReceiptBody,
  type ReceiptFile,
} from '../../lifecycle/receipt.js';

/** The private key file of the receipt signer, relative to the state directory. */
export const RECEIPT_KEY_PATH = path.join('keys', 'receipt-ed25519.pem');

/** Returns a typed refusal. */
function refusal(code: string, message: string): ToolResult {
  return { success: false, error: { code, message } };
}

/** Reads the signing key pair, or creates it with owner-only permissions on the first call. */
function signingKey(stateDir: string): { privateKeyPem: string; publicKeyPem: string } {
  const keyPath = path.join(stateDir, RECEIPT_KEY_PATH);
  if (!fs.existsSync(keyPath)) {
    const pair = generateKeyPairSync('ed25519');
    fs.mkdirSync(path.dirname(keyPath), { recursive: true, mode: 0o700 });
    const pem = pair.privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    try {
      fs.writeFileSync(keyPath, pem, { mode: 0o600, flag: 'wx' });
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) throw error;
    }
  }
  const privateKeyPem = fs.readFileSync(keyPath, 'utf8');
  const publicKeyPem = createPublicKey(createPrivateKey(privateKeyPem)).export({ format: 'pem', type: 'spki' }).toString();
  return { privateKeyPem, publicKeyPem };
}

/** The bare hex value of the first bundle reference of a payload. */
function bundleDigestOf(data: Record<string, unknown> | undefined): string | undefined {
  const refs = data?.bundleRefs;
  const first: unknown = Array.isArray(refs) ? refs[0] : undefined;
  const digest: unknown = typeof first === 'object' && first !== null ? Reflect.get(first, 'digest') : undefined;
  const value: unknown = typeof digest === 'object' && digest !== null ? Reflect.get(digest, 'value') : undefined;
  return isReceiptDigest(value) ? value : undefined;
}

/** The claimed executor of a settled row as plain JSON, or null when the batch claimed none. */
function claimedExecutorOf(value: unknown): ReceiptBody['claimedExecutor'] {
  const parsed = ReceiptBodySchema.shape.claimedExecutor.safeParse(value ?? null);
  return parsed.success ? parsed.data : null;
}

const ReceiptArguments = z.object({
  featureId: z.string().min(1),
  file: z.string().min(1).optional(),
}).strict();

/**
 * Writes `<featureId>-receipt.json` or the named file.
 * A stream with no settlement refuses with `NOT_SETTLED`. Missing or corrupt custody refuses with `CUSTODY_CORRUPT`.
 */
export async function handleReceipt(raw: Record<string, unknown>, ctx: DispatchContext): Promise<ToolResult> {
  const parsed = ReceiptArguments.safeParse(raw);
  if (!parsed.success) return refusal('INVALID_INPUT', parsed.error.message);
  const { featureId } = parsed.data;
  const backend = ctx.eventStore.getReadBackend();
  if (backend.readEventChain === undefined) return refusal('RECEIPT_UNSUPPORTED', 'This store keeps no hash chain.');
  const chain = backend.readEventChain(featureId);
  if (chain.length === 0) {
    return { success: true, data: { featureId, workflowExists: false, written: false }, _meta: { workflowExists: false } };
  }
  const brokenAt = firstChainBreak(chain);
  if (brokenAt !== undefined) return refusal('CHAIN_BROKEN', `The stored hash chain of '${featureId}' breaks at sequence ${brokenAt}.`);

  const records = chain.map((row) => ({ row, record: payloadRecordOf(row.payload) }));
  const settled = records.filter(({ record }) => record.type === 'execution.settled').at(-1);
  if (settled === undefined) return refusal('NOT_SETTLED', `The workflow '${featureId}' has no settlement to sign.`);
  const settledData = settled.record.data ?? {};
  const capsuleVersion = settledData.capsuleVersion;
  const prepared = records.filter(({ record }) => record.type === 'workflow.prepared' && record.data?.capsuleVersion === capsuleVersion);
  const preparedData = prepared[0]?.record.data;
  const settlementBundleDigest = bundleDigestOf(settledData);
  if (prepared.length !== 1 || preparedData === undefined || typeof capsuleVersion !== 'number'
    || !isReceiptDigest(preparedData.capsuleDigest) || !isReceiptDigest(preparedData.planRecordDigest)
    || settlementBundleDigest === undefined || typeof settledData.batchId !== 'string' || typeof settledData.outcome !== 'string') {
    return refusal('PREPARED_DETAIL_UNAVAILABLE', 'The settlement does not name one prepared capsule with its design digest.');
  }

  let gitRevision: string | null;
  try {
    const bundle = decodeSettlementBundle(await ctx.eventStore.bundleStore.resolve({ algorithm: 'sha256', value: settlementBundleDigest }));
    gitRevision = bundle.integration?.tip ?? null;
  } catch (error) {
    return refusal('CUSTODY_CORRUPT', `The settlement bundle is missing or does not match its digest: ${error instanceof Error ? error.message : String(error)}`);
  }

  const head = chain[chain.length - 1];
  if (head === undefined) return refusal('CHAIN_BROKEN', 'The stored chain has no head.');
  const body: ReceiptBody = {
    receiptVersion: RECEIPT_VERSION,
    streamId: featureId,
    capsuleVersion,
    batchId: settledData.batchId,
    outcome: settledData.outcome,
    designDigest: preparedData.planRecordDigest,
    capsuleDigest: preparedData.capsuleDigest,
    settlementBundleDigest,
    gitRevision,
    claimedExecutor: claimedExecutorOf(settledData.executor),
    detectedHarness: typeof preparedData.detectedHarness === 'string' ? preparedData.detectedHarness : null,
    settled: { sequence: settled.row.sequence, rowHash: settled.row.rowHash },
    head: { sequence: head.sequence, rowHash: head.rowHash },
    notice: BOUND_KNOWLEDGE_NOTICE,
  };
  const key = signingKey(ctx.eventStore.dir);
  const receipt: ReceiptFile = {
    body,
    chain: chain.map((row) => ({ sequence: row.sequence, payload: row.payload, rowHash: row.rowHash })),
    signature: {
      algorithm: 'ed25519',
      keyId: receiptKeyId(key.publicKeyPem),
      publicKeyPem: key.publicKeyPem,
      value: signDetached(key.privateKeyPem, receiptSigningBytes(body)),
    },
  };
  const baseDir = ctx.cwd ?? process.cwd();
  const requested = parsed.data.file ?? `${featureId}-receipt.json`;
  const outputPath = path.isAbsolute(requested) ? requested : path.resolve(baseDir, requested);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  await atomicReplace(outputPath, Buffer.from(`${JSON.stringify(receipt, null, 2)}\n`, 'utf8'));
  return {
    success: true,
    data: {
      featureId,
      workflowExists: true,
      written: true,
      outputPath,
      keyId: receipt.signature.keyId,
      head: body.head,
      settled: body.settled,
      notice: BOUND_KNOWLEDGE_NOTICE,
    },
    _meta: { workflowExists: true },
  };
}

const ReceiptData = z.object({
  featureId: z.string(),
  workflowExists: z.boolean(),
  written: z.boolean(),
  outputPath: z.string().optional(),
  keyId: z.string().optional(),
  head: z.object({ sequence: z.number(), rowHash: z.string() }).optional(),
  settled: z.object({ sequence: z.number(), rowHash: z.string() }).optional(),
  notice: z.string().optional(),
}).strict();

/** `receipt` success: the written file, or the shape of an unknown workflow. */
export const ReceiptOutputSchema = EnvelopeSchema(ReceiptData);
