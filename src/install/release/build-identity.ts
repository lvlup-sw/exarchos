/**
 * Build-time source and contract identity of a release artifact.
 * The source identity is the exact git commit plus a digest of the source tree. The tree digest catches a tree that drifted from the commit.
 * The release builder derives the contract identity from the live verb registry.
 *
 * Both digests normalize line endings and path separators, so a Windows tree and a Linux build give the same value.
 * This module is pure. A caller collects the commit and the tree entries.
 */

import { z } from 'zod';
import { digestTree, DigestSchema, type DigestEntry } from '../install-identity.js';

/** A full 40-hex git commit SHA. The schema rejects an abbreviated SHA or an `uncommitted` marker, so provenance is exact. */
export const CommitShaSchema = z
  .string()
  .regex(/^[0-9a-f]{40}$/, 'expected a full 40-hex git commit SHA');

export const SourceIdentitySchema = z
  .object({
    /** The exact commit the artifact was built from. */
    commit: CommitShaSchema,
    /** Digest of the source tree. Entry order, line endings, and path separators do not change it. */
    treeDigest: DigestSchema,
  })
  .strict();
export type SourceIdentity = z.infer<typeof SourceIdentitySchema>;

/** Raw materials for a source identity, before digesting. */
export interface RawSourceInputs {
  /** Full 40-hex commit SHA, for example from `git rev-parse HEAD`. */
  readonly commit: string;
  /** Path/content entries for the source tree that produced the artifact. */
  readonly treeEntries: ReadonlyArray<DigestEntry>;
}

/** Build a validated {@link SourceIdentity}. Zod throws when the commit is not a full SHA. */
export function buildSourceIdentity(raw: RawSourceInputs): SourceIdentity {
  return SourceIdentitySchema.parse({
    commit: raw.commit,
    treeDigest: digestTree(raw.treeEntries),
  });
}

/** Contract identity in a signed release manifest and its embedded build banner. */
export const ContractIdentitySchema = z
  .object({
    digest: DigestSchema,
    /** Identifies the producer of the digest. Earlier releases record a lock approver. */
    approvedBy: z.string().min(1),
    /** Number of verbs included in the registry digest. */
    authorityCount: z.number().int().positive(),
  })
  .strict();
export type ContractIdentity = z.infer<typeof ContractIdentitySchema>;
