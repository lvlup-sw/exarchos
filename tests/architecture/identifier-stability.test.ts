/**
 * Persisted identifiers and registered action names stay stable when a module
 * is split.
 *
 * A dropped tool action still passes the type check, the lint, and each test
 * that does not use that action. A changed hash input makes each stored event
 * row stop matching the ids that the new code computes. The compiler sees
 * neither, so `tools/audit/registered-actions-snapshot.json` records them.
 * A store of an earlier build holds the settlement shapes. The snapshot also
 * holds a digest of each shape and the version decision that admits it.
 *
 * The snapshot is a record and not a rule. A change to the snapshot must be in
 * the same commit as the change that it records.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { z } from 'zod';
import { EnvelopeSchema } from '../../src/contract/schemas/envelope.js';

import { TOOL_REGISTRY } from '../../src/registry.js';
import { EVENT_ANNOTATIONS } from '../../src/events/event-annotations.js';
import { allocatePhaseAttemptId } from '../../src/workflow/phase-attempt-id.js';
import { zodToJsonSchema } from '../../src/utils/json-schema.js';
import { requestDigest } from '../../src/contract/request-context.js';
import { SCHEMA_VERSION } from '../../src/storage/sqlite/schema.js';
import { WorkflowStartedData, WorkflowStartedV11Data, WorkflowPreparedData, ExecutionSettledData } from '../../src/events/schemas.js';
import { SettlementBundleV1Schema } from '../../src/verbs/settle/settlement-bundle.js';
import { ClaimTraceSchema } from '../../src/verbs/settle/claim-codec.js';
import { PreparedBundleV1Schema } from '../../src/verbs/prepare/prepared-record.js';

import { WorkflowStateSchema, CustomWorkflowStateSchema, DurableWorkflowTypeSchema } from '../../src/workflow/schemas.js';
import { CapsuleSettlementContractSchema, RemitCapsuleV1Schema } from '../../src/contract/capsule/remit-capsule.js';
import { ExecuteIntentRunBundleV1Schema, ExecuteIntentInputSchema, SegmentInputBindingV1Schema } from '../../src/verbs/execute/run-bundle.js';
import { TaskVerificationCoordinateSchema, CapsuleTaskContextSchema, CapsuleKnowledgeSliceSchema } from '../../src/contract/capsule/remit-capsule.js';
import { DesignTaskSchema } from '../../src/workflow/design-record/schema.js';
import { SettlementReceiptData } from '../../src/verbs/settle/schemas.js';
import { IntegrationAttemptBindingV1Schema } from '../../src/verbs/settle/integration-attempts.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');

interface SnapshotTool {
  readonly name: string;
  readonly hidden: boolean;
  readonly actions: readonly string[];
}
interface SnapshotEvent {
  readonly type: string;
  readonly lifecycle: string;
  readonly tier: string;
}
/** One version decision for the stored settlement shapes, with the digest of each shape that it admits. */
interface StoredShapeDecision {
  readonly date: string;
  readonly source: string;
  readonly decision: string;
  readonly schemaVersion: number;
  readonly shapes: Readonly<Record<string, string>>;
}
interface Snapshot {
  readonly counts: Record<string, number>;
  readonly tools: readonly SnapshotTool[];
  readonly eventTypes: readonly SnapshotEvent[];
  readonly storedShapes: { readonly decisions: readonly StoredShapeDecision[] };
}

const snapshot = JSON.parse(
  readFileSync(path.join(REPO_ROOT, 'tools/audit/registered-actions-snapshot.json'), 'utf8'),
) as Snapshot;

/** The settlement shapes that a store holds, by the name that the snapshot records. */
const STORED_SHAPES: Readonly<Record<string, z.ZodType>> = {
  ClaimTraceSchema,
  ExecutionSettledData,
  PreparedBundleV1Schema,
  SettlementBundleV1Schema,
  WorkflowStartedData, WorkflowStartedV11Data, WorkflowPreparedData, WorkflowStateSchema,
  CustomWorkflowStateSchema, DurableWorkflowTypeSchema, CapsuleSettlementContractSchema,
  RemitCapsuleV1Schema, SettlementReceiptData,
  ExecuteIntentRunBundleV1Schema, ExecuteIntentInputSchema, SegmentInputBindingV1Schema,
  TaskVerificationCoordinateSchema, CapsuleTaskContextSchema, CapsuleKnowledgeSliceSchema, DesignTaskSchema,
  IntegrationAttemptBindingV1Schema,
  LiveToolEnvelope: EnvelopeSchema(z.unknown()),
};

/**
 * Each version decision of the stored shapes, in the order of the log, with the store version and the digests that it admits.
 * The snapshot holds the text of each decision. This list holds the digests, so an edit of a recorded decision fails.
 * A new decision appends one entry here and one entry in the snapshot. Do not edit a recorded entry.
 */
const RECORDED_SHAPE_DECISIONS: readonly Pick<StoredShapeDecision, 'date' | 'schemaVersion' | 'shapes'>[] = [
  {
    date: '2026-10-15',
    schemaVersion: 6,
    shapes: {
      ClaimTraceSchema: 'sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1',
      ExecutionSettledData: 'sha256:0d27cbe85f1071d6e8f00a7e9ad1953de6310f82f1e94f47a8f3dedfea9fccd8',
      SettlementBundleV1Schema: 'sha256:19c123cee6a6488f1d27c5ba32789a3666964f441b3533b97b445215ee7c5758',
    },
  },
  {
    date: '2026-10-25',
    schemaVersion: 6,
    shapes: {
      ClaimTraceSchema: 'sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1',
      ExecutionSettledData: 'sha256:0d27cbe85f1071d6e8f00a7e9ad1953de6310f82f1e94f47a8f3dedfea9fccd8',
      PreparedBundleV1Schema: 'sha256:155038175270357356c2d9600060692427167502d60ee66886f3eba80823f494',
      SettlementBundleV1Schema: 'sha256:9c0905e482fc576e15cc79210a2bc1b788b3750817ed17cd97ab8ccab3ec1ac7',
    },
  },
  {
    date: '2026-10-29',
    schemaVersion: 6,
    shapes: {
      ClaimTraceSchema: 'sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1',
      ExecutionSettledData: 'sha256:0d27cbe85f1071d6e8f00a7e9ad1953de6310f82f1e94f47a8f3dedfea9fccd8',
      PreparedBundleV1Schema: 'sha256:dadcc0ec285892340b8c27470379d548f54c7728fd98f015d978b4a3607f4823',
      SettlementBundleV1Schema: 'sha256:9c0905e482fc576e15cc79210a2bc1b788b3750817ed17cd97ab8ccab3ec1ac7',
    },
  },
  {
  "date": "2026-11-13",
  "schemaVersion": 6,
  "shapes": {
    "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
    "ExecutionSettledData": "sha256:0d27cbe85f1071d6e8f00a7e9ad1953de6310f82f1e94f47a8f3dedfea9fccd8",
    "PreparedBundleV1Schema": "sha256:a9449d8eaacb8bbe862150ab91c9ab2a20433a85bc71e12a0c550d85424b4610",
    "SettlementBundleV1Schema": "sha256:9c0905e482fc576e15cc79210a2bc1b788b3750817ed17cd97ab8ccab3ec1ac7",
    "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
    "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
    "WorkflowPreparedData": "sha256:62ff8cc651d0e796ad3e0667402a9d368221311437b9ddc5de3d2c99015f5e64",
    "WorkflowStateSchema": "sha256:f6b3edd9f7cf8281bdbcf41ce310530781f896d9aab0b9744b5b65cdd4da9299",
    "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
    "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
    "CapsuleSettlementContractSchema": "sha256:c3d5fb1c362316060e8f17c8c28c77fedfc5a81b2ebb56177949e14c20f67de5",
    "RemitCapsuleV1Schema": "sha256:72381c09521c02845b431f14a62d3540f632bee7f7bd9329d64dbf8b8a1ce044",
    "SettlementReceiptData": "sha256:f554a6008101142bfe696d980fe7a9b6b5742b049060a70aaedd5d15272d9456"
  }
},
{
  "date": "2026-11-14",
  "schemaVersion": 6,
  "shapes": {
    "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
    "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
    "WorkflowPreparedData": "sha256:62ff8cc651d0e796ad3e0667402a9d368221311437b9ddc5de3d2c99015f5e64",
    "ExecutionSettledData": "sha256:0d27cbe85f1071d6e8f00a7e9ad1953de6310f82f1e94f47a8f3dedfea9fccd8",
    "SettlementBundleV1Schema": "sha256:fc55a153696cbe54fb25cfa6d70dda3f34ec76d6b76a703bc1ba144f6428e128",
    "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
    "PreparedBundleV1Schema": "sha256:955da5704aeb5e4c302d34d5d62887b4d123fc1bd3669dace8460abee8cdd1d7",
    "WorkflowStateSchema": "sha256:f6b3edd9f7cf8281bdbcf41ce310530781f896d9aab0b9744b5b65cdd4da9299",
    "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
    "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
    "CapsuleSettlementContractSchema": "sha256:735ff503dd7fd79698815a01ad1e788b79898c310fce0d4db52eeef72ebbece1",
    "RemitCapsuleV1Schema": "sha256:9f04504fd2c976a45c08c07093f00178a045926d71654a990e9fc5959baba08c",
    "TaskVerificationCoordinateSchema": "sha256:85679d7cf481553d05816f6177c9715ecbf033d2a47bb62df163ab87ca416a21",
    "CapsuleTaskContextSchema": "sha256:a8d95bb4eda13b08d430540f8757ddf5df30179b62e4033c519700f30c434fe2",
    "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
    "SettlementReceiptData": "sha256:f554a6008101142bfe696d980fe7a9b6b5742b049060a70aaedd5d15272d9456",
    "ExecuteIntentRunBundleV1Schema": "sha256:039c6678476aebf157e41f3fb09eb7dd831c49b990b193954710f5cb8f3b94fa",
    "ExecuteIntentInputSchema": "sha256:9fd302b6602bdf4915b9c46aa34bec9aaa2a7d779cd985a07d0ffbf282c30b2d",
    "SegmentInputBindingV1Schema": "sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe",
    "DesignTaskSchema": "sha256:2e96faec8fb9c904c7d6c46a3b8e666132e107375da8e724132199c34b7f02e5"
  }
},
{
  "date": "2026-11-14",
  "schemaVersion": 6,
  "shapes": {
    "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
    "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
    "WorkflowPreparedData": "sha256:62ff8cc651d0e796ad3e0667402a9d368221311437b9ddc5de3d2c99015f5e64",
    "ExecutionSettledData": "sha256:0d27cbe85f1071d6e8f00a7e9ad1953de6310f82f1e94f47a8f3dedfea9fccd8",
    "SettlementBundleV1Schema": "sha256:4db4b3a3300587e9d47064402bc5d33ead6b991be26386c17f80a7074764664a",
    "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
    "PreparedBundleV1Schema": "sha256:955da5704aeb5e4c302d34d5d62887b4d123fc1bd3669dace8460abee8cdd1d7",
    "WorkflowStateSchema": "sha256:f6b3edd9f7cf8281bdbcf41ce310530781f896d9aab0b9744b5b65cdd4da9299",
    "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
    "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
    "CapsuleSettlementContractSchema": "sha256:735ff503dd7fd79698815a01ad1e788b79898c310fce0d4db52eeef72ebbece1",
    "RemitCapsuleV1Schema": "sha256:9f04504fd2c976a45c08c07093f00178a045926d71654a990e9fc5959baba08c",
    "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
    "CapsuleTaskContextSchema": "sha256:a8d95bb4eda13b08d430540f8757ddf5df30179b62e4033c519700f30c434fe2",
    "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
    "SettlementReceiptData": "sha256:f554a6008101142bfe696d980fe7a9b6b5742b049060a70aaedd5d15272d9456",
    "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
    "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
    "SegmentInputBindingV1Schema": "sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe",
    "DesignTaskSchema": "sha256:2e96faec8fb9c904c7d6c46a3b8e666132e107375da8e724132199c34b7f02e5"
  }
},
{
  "date": "2026-11-20",
  "schemaVersion": 6,
  "shapes": {
    "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
    "ExecutionSettledData": "sha256:0d27cbe85f1071d6e8f00a7e9ad1953de6310f82f1e94f47a8f3dedfea9fccd8",
    "PreparedBundleV1Schema": "sha256:aacdfcb72d54c000ddeb24bddc462cf9c760c0dde4965f6c008d34db806b92ce",
    "SettlementBundleV1Schema": "sha256:c303ca9638f1e5c4683737580f5ed832f2ba313459d2de6f766ed83e13a4db8d",
    "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
    "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
    "WorkflowPreparedData": "sha256:62ff8cc651d0e796ad3e0667402a9d368221311437b9ddc5de3d2c99015f5e64",
    "WorkflowStateSchema": "sha256:f6b3edd9f7cf8281bdbcf41ce310530781f896d9aab0b9744b5b65cdd4da9299",
    "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
    "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
    "CapsuleSettlementContractSchema": "sha256:5518238e019f40f48655fa71b6ef18751df6b00101e9ebffbb365a8f72525ba8",
    "RemitCapsuleV1Schema": "sha256:b944f76efaa8515b67d0652847ad8048c13853fa4bc169c284ea51cd7d80ba89",
    "SettlementReceiptData": "sha256:f554a6008101142bfe696d980fe7a9b6b5742b049060a70aaedd5d15272d9456",
    "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
    "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
    "SegmentInputBindingV1Schema": "sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe",
    "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
    "CapsuleTaskContextSchema": "sha256:a8d95bb4eda13b08d430540f8757ddf5df30179b62e4033c519700f30c434fe2",
    "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
    "DesignTaskSchema": "sha256:2e96faec8fb9c904c7d6c46a3b8e666132e107375da8e724132199c34b7f02e5",
    "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf"
  }
},
{
  "date": "2026-11-25",
  "schemaVersion": 6,
  "shapes": {
    "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
    "ExecutionSettledData": "sha256:0d27cbe85f1071d6e8f00a7e9ad1953de6310f82f1e94f47a8f3dedfea9fccd8",
    "PreparedBundleV1Schema": "sha256:aacdfcb72d54c000ddeb24bddc462cf9c760c0dde4965f6c008d34db806b92ce",
    "SettlementBundleV1Schema": "sha256:c303ca9638f1e5c4683737580f5ed832f2ba313459d2de6f766ed83e13a4db8d",
    "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
    "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
    "WorkflowPreparedData": "sha256:62ff8cc651d0e796ad3e0667402a9d368221311437b9ddc5de3d2c99015f5e64",
    "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
    "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
    "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
    "CapsuleSettlementContractSchema": "sha256:5518238e019f40f48655fa71b6ef18751df6b00101e9ebffbb365a8f72525ba8",
    "RemitCapsuleV1Schema": "sha256:b944f76efaa8515b67d0652847ad8048c13853fa4bc169c284ea51cd7d80ba89",
    "SettlementReceiptData": "sha256:f554a6008101142bfe696d980fe7a9b6b5742b049060a70aaedd5d15272d9456",
    "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
    "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
    "SegmentInputBindingV1Schema": "sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe",
    "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
    "CapsuleTaskContextSchema": "sha256:a8d95bb4eda13b08d430540f8757ddf5df30179b62e4033c519700f30c434fe2",
    "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
    "DesignTaskSchema": "sha256:2e96faec8fb9c904c7d6c46a3b8e666132e107375da8e724132199c34b7f02e5",
    "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf"
  }
},
  {
    date: '2026-11-27',
    schemaVersion: 6,
    shapes: {
      ClaimTraceSchema: 'sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1',
      ExecutionSettledData: 'sha256:03a868a692680e8087531a1b6dacb5ad678ac5feb739f6d2408cbe9c4ba83b4c',
      PreparedBundleV1Schema: 'sha256:4357175bb5de2659523c1c74397c99186b842caad310d3598693571adacb0c26',
      SettlementBundleV1Schema: 'sha256:71597ed17a5a8e78f13d5bbf331f635a0922be573236f55002f18f0c077e50b8',
      WorkflowStartedData: 'sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c',
      WorkflowStartedV11Data: 'sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278',
      WorkflowPreparedData: 'sha256:62ff8cc651d0e796ad3e0667402a9d368221311437b9ddc5de3d2c99015f5e64',
      WorkflowStateSchema: 'sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7',
      CustomWorkflowStateSchema: 'sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d',
      DurableWorkflowTypeSchema: 'sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a',
      CapsuleSettlementContractSchema: 'sha256:5518238e019f40f48655fa71b6ef18751df6b00101e9ebffbb365a8f72525ba8',
      RemitCapsuleV1Schema: 'sha256:82f039326c9ae24529ce5f20b6ebf34bed7b1f2041447545ed32f84acb1bd230',
      SettlementReceiptData: 'sha256:2093902a64ae07b68816a37276fdf89ce1ea89ea8d97257fba62191ef18df5af',
      ExecuteIntentRunBundleV1Schema: 'sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e',
      ExecuteIntentInputSchema: 'sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be',
      SegmentInputBindingV1Schema: 'sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe',
      TaskVerificationCoordinateSchema: 'sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4',
      CapsuleTaskContextSchema: 'sha256:a8d95bb4eda13b08d430540f8757ddf5df30179b62e4033c519700f30c434fe2',
      CapsuleKnowledgeSliceSchema: 'sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741',
      DesignTaskSchema: 'sha256:2e96faec8fb9c904c7d6c46a3b8e666132e107375da8e724132199c34b7f02e5',
      IntegrationAttemptBindingV1Schema: 'sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf',
    },
  },
  {
    date: '2026-11-27',
    schemaVersion: 6,
    shapes: {
      ClaimTraceSchema: 'sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1',
      ExecutionSettledData: 'sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2',
      PreparedBundleV1Schema: 'sha256:ba28d096cfe651ec61128971c6513c2aa427bc60ca76f95665dc8fd2ec6b3cfb',
      SettlementBundleV1Schema: 'sha256:92b6d04f0ac6c6e2a75b121d79cc419873278a34d745c0cef06d3533734acb6f',
      WorkflowStartedData: 'sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c',
      WorkflowStartedV11Data: 'sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278',
      WorkflowPreparedData: 'sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604',
      WorkflowStateSchema: 'sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7',
      CustomWorkflowStateSchema: 'sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d',
      DurableWorkflowTypeSchema: 'sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a',
      CapsuleSettlementContractSchema: 'sha256:f718c582f6c655c2e01f7d0834a48f9f8cdab8910a147225a0378e0db530f8b2',
      RemitCapsuleV1Schema: 'sha256:774d169e92e44c139f974647ea0d74840294d2e9f4fbfdf50c596c611ba51b04',
      SettlementReceiptData: 'sha256:3968ebff25643c8bde2f5fc83f641fdbe5d83c1f3f1bedec84f16a63c4d9405a',
      ExecuteIntentRunBundleV1Schema: 'sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e',
      ExecuteIntentInputSchema: 'sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be',
      SegmentInputBindingV1Schema: 'sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe',
      TaskVerificationCoordinateSchema: 'sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4',
      CapsuleTaskContextSchema: 'sha256:a8d95bb4eda13b08d430540f8757ddf5df30179b62e4033c519700f30c434fe2',
      CapsuleKnowledgeSliceSchema: 'sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741',
      DesignTaskSchema: 'sha256:2e96faec8fb9c904c7d6c46a3b8e666132e107375da8e724132199c34b7f02e5',
      IntegrationAttemptBindingV1Schema: 'sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf',
    },
  },
  {
    date: '2026-11-28',
    schemaVersion: 6,
    shapes: {
      ClaimTraceSchema: 'sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1',
      ExecutionSettledData: 'sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2',
      PreparedBundleV1Schema: 'sha256:ba28d096cfe651ec61128971c6513c2aa427bc60ca76f95665dc8fd2ec6b3cfb',
      SettlementBundleV1Schema: 'sha256:92b6d04f0ac6c6e2a75b121d79cc419873278a34d745c0cef06d3533734acb6f',
      WorkflowStartedData: 'sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c',
      WorkflowStartedV11Data: 'sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278',
      WorkflowPreparedData: 'sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604',
      WorkflowStateSchema: 'sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7',
      CustomWorkflowStateSchema: 'sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d',
      DurableWorkflowTypeSchema: 'sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a',
      CapsuleSettlementContractSchema: 'sha256:f718c582f6c655c2e01f7d0834a48f9f8cdab8910a147225a0378e0db530f8b2',
      RemitCapsuleV1Schema: 'sha256:774d169e92e44c139f974647ea0d74840294d2e9f4fbfdf50c596c611ba51b04',
      SettlementReceiptData: 'sha256:3968ebff25643c8bde2f5fc83f641fdbe5d83c1f3f1bedec84f16a63c4d9405a',
      ExecuteIntentRunBundleV1Schema: 'sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e',
      ExecuteIntentInputSchema: 'sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be',
      SegmentInputBindingV1Schema: 'sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe',
      TaskVerificationCoordinateSchema: 'sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4',
      CapsuleTaskContextSchema: 'sha256:a8d95bb4eda13b08d430540f8757ddf5df30179b62e4033c519700f30c434fe2',
      CapsuleKnowledgeSliceSchema: 'sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741',
      DesignTaskSchema: 'sha256:2e96faec8fb9c904c7d6c46a3b8e666132e107375da8e724132199c34b7f02e5',
      IntegrationAttemptBindingV1Schema: 'sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf',
      LiveToolEnvelope: 'sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed',
    },
  },
  {
    "date": "2026-11-29",
    "schemaVersion": 6,
    "shapes": {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2",
      "PreparedBundleV1Schema": "sha256:271f670a39619c568387764570cf5e2e91063387eb10aec4719565cde206eab6",
      "SettlementBundleV1Schema": "sha256:92b6d04f0ac6c6e2a75b121d79cc419873278a34d745c0cef06d3533734acb6f",
      "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
      "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
      "WorkflowPreparedData": "sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:f718c582f6c655c2e01f7d0834a48f9f8cdab8910a147225a0378e0db530f8b2",
      "RemitCapsuleV1Schema": "sha256:352d374fee71070e1ad33fa25815104a8eacf022bfb0e2aab87cb1b7313f7c20",
      "SettlementReceiptData": "sha256:3968ebff25643c8bde2f5fc83f641fdbe5d83c1f3f1bedec84f16a63c4d9405a",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:a8d95bb4eda13b08d430540f8757ddf5df30179b62e4033c519700f30c434fe2",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:2e96faec8fb9c904c7d6c46a3b8e666132e107375da8e724132199c34b7f02e5",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
  {
    "date": "2026-11-29",
    "schemaVersion": 6,
    "shapes": {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2",
      "PreparedBundleV1Schema": "sha256:6b05ba5b54bba0a6846348fcdb90e553790c1370716d7a880e2dbfe314b09e97",
      "SettlementBundleV1Schema": "sha256:92b6d04f0ac6c6e2a75b121d79cc419873278a34d745c0cef06d3533734acb6f",
      "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
      "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
      "WorkflowPreparedData": "sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7a1b584a4d2d20a0212d7c5542a2bcde90b0272c6235fbb6c9d7bffd53c35ba8",
      "RemitCapsuleV1Schema": "sha256:7421a66e489618fccab75947b43778b2ce60245c699dcdc59ddee45117e97973",
      "SettlementReceiptData": "sha256:3968ebff25643c8bde2f5fc83f641fdbe5d83c1f3f1bedec84f16a63c4d9405a",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:2cf07c08657817f2ca6aed804a6d799cca1672709603ea30c8d19ed17d223d75",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:2e96faec8fb9c904c7d6c46a3b8e666132e107375da8e724132199c34b7f02e5",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
  {
    "date": "2026-11-29",
    "schemaVersion": 7,
    "shapes": {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2",
      "PreparedBundleV1Schema": "sha256:6b05ba5b54bba0a6846348fcdb90e553790c1370716d7a880e2dbfe314b09e97",
      "SettlementBundleV1Schema": "sha256:92b6d04f0ac6c6e2a75b121d79cc419873278a34d745c0cef06d3533734acb6f",
      "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
      "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
      "WorkflowPreparedData": "sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7a1b584a4d2d20a0212d7c5542a2bcde90b0272c6235fbb6c9d7bffd53c35ba8",
      "RemitCapsuleV1Schema": "sha256:7421a66e489618fccab75947b43778b2ce60245c699dcdc59ddee45117e97973",
      "SettlementReceiptData": "sha256:3968ebff25643c8bde2f5fc83f641fdbe5d83c1f3f1bedec84f16a63c4d9405a",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:2cf07c08657817f2ca6aed804a6d799cca1672709603ea30c8d19ed17d223d75",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:2e96faec8fb9c904c7d6c46a3b8e666132e107375da8e724132199c34b7f02e5",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
  {
    date: '2026-11-30',
    schemaVersion: 7,
    shapes: {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2",
      "PreparedBundleV1Schema": "sha256:d85489d8d389a3b92702a30ba13b8b1e2dab88034539e7ca49bea68b17a32038",
      "SettlementBundleV1Schema": "sha256:2532b6ef1b68b4a92d3cfe44337b832b093d209d88a67db355ee7a3b4f7faa40",
      "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
      "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
      "WorkflowPreparedData": "sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7502fa77c96cb0e1229f79d0579fb980a2b05b249298cc84aaefd48d8fdc70b9",
      "RemitCapsuleV1Schema": "sha256:6ed06a5217f6a81c0a4db36cd9e49da35bac95532b49f8feb16691f30cc8dfae",
      "SettlementReceiptData": "sha256:3968ebff25643c8bde2f5fc83f641fdbe5d83c1f3f1bedec84f16a63c4d9405a",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:2cf07c08657817f2ca6aed804a6d799cca1672709603ea30c8d19ed17d223d75",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:c3d300661a3829c4e1f359c621c81e38bcdceccbbd946650cc1fcb48d9f2e293",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
  {
    date: '2026-11-30',
    schemaVersion: 7,
    shapes: {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2",
      "PreparedBundleV1Schema": "sha256:b30c83e73b8889f8d5e852b0f36f8d3697c1673ebbb52fb9568313859acd57b8",
      "SettlementBundleV1Schema": "sha256:2532b6ef1b68b4a92d3cfe44337b832b093d209d88a67db355ee7a3b4f7faa40",
      "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
      "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
      "WorkflowPreparedData": "sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7502fa77c96cb0e1229f79d0579fb980a2b05b249298cc84aaefd48d8fdc70b9",
      "RemitCapsuleV1Schema": "sha256:50641757492dec1dbc09d1311ecb1e13c1c6ef34c1382382ef5282838d4f547a",
      "SettlementReceiptData": "sha256:3968ebff25643c8bde2f5fc83f641fdbe5d83c1f3f1bedec84f16a63c4d9405a",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:9715620d94db0405f042db23d0967f91c10d424c8854bc3bd0b5da9ecd4f69fe",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:ce765f283e0cc27c5beebf0b927d05d1d4035e787e6ad7b968e2df39fbc9ca50",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:c3d300661a3829c4e1f359c621c81e38bcdceccbbd946650cc1fcb48d9f2e293",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
  {
    "date": "2026-11-30",
    "schemaVersion": 7,
    "shapes": {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2",
      "PreparedBundleV1Schema": "sha256:b30c83e73b8889f8d5e852b0f36f8d3697c1673ebbb52fb9568313859acd57b8",
      "SettlementBundleV1Schema": "sha256:2532b6ef1b68b4a92d3cfe44337b832b093d209d88a67db355ee7a3b4f7faa40",
      "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
      "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
      "WorkflowPreparedData": "sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7502fa77c96cb0e1229f79d0579fb980a2b05b249298cc84aaefd48d8fdc70b9",
      "RemitCapsuleV1Schema": "sha256:50641757492dec1dbc09d1311ecb1e13c1c6ef34c1382382ef5282838d4f547a",
      "SettlementReceiptData": "sha256:3968ebff25643c8bde2f5fc83f641fdbe5d83c1f3f1bedec84f16a63c4d9405a",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:c6548f7acc5619f3d761ca50ad4bcd53fd28d4dfb30b65e9f04d89b8cd785f96",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:ce765f283e0cc27c5beebf0b927d05d1d4035e787e6ad7b968e2df39fbc9ca50",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:c3d300661a3829c4e1f359c621c81e38bcdceccbbd946650cc1fcb48d9f2e293",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
  {
    date: '2026-12-01',
    schemaVersion: 8,
    shapes: {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2",
      "PreparedBundleV1Schema": "sha256:b30c83e73b8889f8d5e852b0f36f8d3697c1673ebbb52fb9568313859acd57b8",
      "SettlementBundleV1Schema": "sha256:2532b6ef1b68b4a92d3cfe44337b832b093d209d88a67db355ee7a3b4f7faa40",
      "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
      "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
      "WorkflowPreparedData": "sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7502fa77c96cb0e1229f79d0579fb980a2b05b249298cc84aaefd48d8fdc70b9",
      "RemitCapsuleV1Schema": "sha256:50641757492dec1dbc09d1311ecb1e13c1c6ef34c1382382ef5282838d4f547a",
      "SettlementReceiptData": "sha256:3968ebff25643c8bde2f5fc83f641fdbe5d83c1f3f1bedec84f16a63c4d9405a",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:c6548f7acc5619f3d761ca50ad4bcd53fd28d4dfb30b65e9f04d89b8cd785f96",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:ce765f283e0cc27c5beebf0b927d05d1d4035e787e6ad7b968e2df39fbc9ca50",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:c3d300661a3829c4e1f359c621c81e38bcdceccbbd946650cc1fcb48d9f2e293",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
  {
    "date": "2026-12-01",
    "schemaVersion": 8,
    "shapes": {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2",
      "PreparedBundleV1Schema": "sha256:b30c83e73b8889f8d5e852b0f36f8d3697c1673ebbb52fb9568313859acd57b8",
      "SettlementBundleV1Schema": "sha256:2532b6ef1b68b4a92d3cfe44337b832b093d209d88a67db355ee7a3b4f7faa40",
      "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
      "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
      "WorkflowPreparedData": "sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7502fa77c96cb0e1229f79d0579fb980a2b05b249298cc84aaefd48d8fdc70b9",
      "RemitCapsuleV1Schema": "sha256:50641757492dec1dbc09d1311ecb1e13c1c6ef34c1382382ef5282838d4f547a",
      "SettlementReceiptData": "sha256:365a9328d20b563ee5fc2a1ec121bc01875dfdc4176a06a404547efb5ea3e18b",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:c6548f7acc5619f3d761ca50ad4bcd53fd28d4dfb30b65e9f04d89b8cd785f96",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:ce765f283e0cc27c5beebf0b927d05d1d4035e787e6ad7b968e2df39fbc9ca50",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:c3d300661a3829c4e1f359c621c81e38bcdceccbbd946650cc1fcb48d9f2e293",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
  {
    "date": "2026-12-01",
    "schemaVersion": 8,
    "shapes": {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2",
      "PreparedBundleV1Schema": "sha256:b30c83e73b8889f8d5e852b0f36f8d3697c1673ebbb52fb9568313859acd57b8",
      "SettlementBundleV1Schema": "sha256:b19df4b899b01c36c25fa682d0af1a3837f65a8f2cbee4a5053dbb84e16904f3",
      "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
      "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
      "WorkflowPreparedData": "sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7502fa77c96cb0e1229f79d0579fb980a2b05b249298cc84aaefd48d8fdc70b9",
      "RemitCapsuleV1Schema": "sha256:50641757492dec1dbc09d1311ecb1e13c1c6ef34c1382382ef5282838d4f547a",
      "SettlementReceiptData": "sha256:8d2427d60aa7839f07c98058d5b3212a1b3b83209b2647f51346c094968fb459",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:c6548f7acc5619f3d761ca50ad4bcd53fd28d4dfb30b65e9f04d89b8cd785f96",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:ce765f283e0cc27c5beebf0b927d05d1d4035e787e6ad7b968e2df39fbc9ca50",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:c3d300661a3829c4e1f359c621c81e38bcdceccbbd946650cc1fcb48d9f2e293",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
  {
    "date": "2026-12-02",
    "schemaVersion": 9,
    "shapes": {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:a2da94c18682b751aa2f626d361925dc62272f4e7f0eb49823c41ad833c297f2",
      "PreparedBundleV1Schema": "sha256:b30c83e73b8889f8d5e852b0f36f8d3697c1673ebbb52fb9568313859acd57b8",
      "SettlementBundleV1Schema": "sha256:b19df4b899b01c36c25fa682d0af1a3837f65a8f2cbee4a5053dbb84e16904f3",
      "WorkflowStartedData": "sha256:fd2a08020c3475cefa6fd924d05684e70ace3c480af0a8f205967cd68372b41c",
      "WorkflowStartedV11Data": "sha256:ef52bb4bbd2b169ab574426f472357826a69627881c538fbc1f6e0c0a3493278",
      "WorkflowPreparedData": "sha256:96445f37b21a59b9b2a3b2d7b5286510dbf343f8e95006eb0d395163d0ef1604",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7502fa77c96cb0e1229f79d0579fb980a2b05b249298cc84aaefd48d8fdc70b9",
      "RemitCapsuleV1Schema": "sha256:50641757492dec1dbc09d1311ecb1e13c1c6ef34c1382382ef5282838d4f547a",
      "SettlementReceiptData": "sha256:8d2427d60aa7839f07c98058d5b3212a1b3b83209b2647f51346c094968fb459",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:c6548f7acc5619f3d761ca50ad4bcd53fd28d4dfb30b65e9f04d89b8cd785f96",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:ce765f283e0cc27c5beebf0b927d05d1d4035e787e6ad7b968e2df39fbc9ca50",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:c3d300661a3829c4e1f359c621c81e38bcdceccbbd946650cc1fcb48d9f2e293",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },

  {
    "date": "2026-12-02",
    "schemaVersion": 9,
    "shapes": {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:f7b6464879818f2edc2f53df39da1f8d8780193dfc4ab4fff4cb31208fdab893",
      "PreparedBundleV1Schema": "sha256:b30c83e73b8889f8d5e852b0f36f8d3697c1673ebbb52fb9568313859acd57b8",
      "SettlementBundleV1Schema": "sha256:37a73507a533fcd1474c9f7eb98ba3c88eccff0eadefb8e6811cc9f573472c0b",
      "WorkflowStartedData": "sha256:d7a1381cce077f634e859976320f4e42213ebe9d179fd345b34486bb4cb8f520",
      "WorkflowStartedV11Data": "sha256:a3c18090179cd8d7c5d192414dd3c6fb52c727f356c615bf7d108357f578285f",
      "WorkflowPreparedData": "sha256:72b4700a83e5fb24ba9f325a05ea1e97adacb8941d76f3193f2b318bb8f7ed63",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7502fa77c96cb0e1229f79d0579fb980a2b05b249298cc84aaefd48d8fdc70b9",
      "RemitCapsuleV1Schema": "sha256:50641757492dec1dbc09d1311ecb1e13c1c6ef34c1382382ef5282838d4f547a",
      "SettlementReceiptData": "sha256:9783b33ca4509ade6e58bcf0fe356f31846e7d8cd40aa5e319122936b9cc3abd",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:c6548f7acc5619f3d761ca50ad4bcd53fd28d4dfb30b65e9f04d89b8cd785f96",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:ce765f283e0cc27c5beebf0b927d05d1d4035e787e6ad7b968e2df39fbc9ca50",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:c3d300661a3829c4e1f359c621c81e38bcdceccbbd946650cc1fcb48d9f2e293",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },

  {
    "date": "2026-12-03",
    "schemaVersion": 9,
    "shapes": {
      "ClaimTraceSchema": "sha256:581254550be83ddc6b066a5879225821589320e29505e0ab9c87779acc7f8ea1",
      "ExecutionSettledData": "sha256:f7b6464879818f2edc2f53df39da1f8d8780193dfc4ab4fff4cb31208fdab893",
      "PreparedBundleV1Schema": "sha256:b30c83e73b8889f8d5e852b0f36f8d3697c1673ebbb52fb9568313859acd57b8",
      "SettlementBundleV1Schema": "sha256:37a73507a533fcd1474c9f7eb98ba3c88eccff0eadefb8e6811cc9f573472c0b",
      "WorkflowStartedData": "sha256:d7a1381cce077f634e859976320f4e42213ebe9d179fd345b34486bb4cb8f520",
      "WorkflowStartedV11Data": "sha256:a3c18090179cd8d7c5d192414dd3c6fb52c727f356c615bf7d108357f578285f",
      "WorkflowPreparedData": "sha256:72b4700a83e5fb24ba9f325a05ea1e97adacb8941d76f3193f2b318bb8f7ed63",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7502fa77c96cb0e1229f79d0579fb980a2b05b249298cc84aaefd48d8fdc70b9",
      "RemitCapsuleV1Schema": "sha256:50641757492dec1dbc09d1311ecb1e13c1c6ef34c1382382ef5282838d4f547a",
      "SettlementReceiptData": "sha256:9783b33ca4509ade6e58bcf0fe356f31846e7d8cd40aa5e319122936b9cc3abd",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:c6548f7acc5619f3d761ca50ad4bcd53fd28d4dfb30b65e9f04d89b8cd785f96",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:ce765f283e0cc27c5beebf0b927d05d1d4035e787e6ad7b968e2df39fbc9ca50",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:97030bc2637d0135a8d1f31aa172605641c276eaddd0e595eb43dc334317af09",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
  {
    "date": "2026-12-04",
    "schemaVersion": 9,
    "shapes": {
      "ClaimTraceSchema": "sha256:dec58b70c66342f6b2a2fe03e376ea96f0e02460098cabac71ca6c9b8d5ce3da",
      "ExecutionSettledData": "sha256:f7b6464879818f2edc2f53df39da1f8d8780193dfc4ab4fff4cb31208fdab893",
      "PreparedBundleV1Schema": "sha256:b30c83e73b8889f8d5e852b0f36f8d3697c1673ebbb52fb9568313859acd57b8",
      "SettlementBundleV1Schema": "sha256:969dd76c95c289ea91ee6db41dd9baf9f8adb6766cb21c0ece7f10f260387a6a",
      "WorkflowStartedData": "sha256:d7a1381cce077f634e859976320f4e42213ebe9d179fd345b34486bb4cb8f520",
      "WorkflowStartedV11Data": "sha256:a3c18090179cd8d7c5d192414dd3c6fb52c727f356c615bf7d108357f578285f",
      "WorkflowPreparedData": "sha256:72b4700a83e5fb24ba9f325a05ea1e97adacb8941d76f3193f2b318bb8f7ed63",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7502fa77c96cb0e1229f79d0579fb980a2b05b249298cc84aaefd48d8fdc70b9",
      "RemitCapsuleV1Schema": "sha256:50641757492dec1dbc09d1311ecb1e13c1c6ef34c1382382ef5282838d4f547a",
      "SettlementReceiptData": "sha256:9783b33ca4509ade6e58bcf0fe356f31846e7d8cd40aa5e319122936b9cc3abd",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:c6548f7acc5619f3d761ca50ad4bcd53fd28d4dfb30b65e9f04d89b8cd785f96",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:ce765f283e0cc27c5beebf0b927d05d1d4035e787e6ad7b968e2df39fbc9ca50",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:97030bc2637d0135a8d1f31aa172605641c276eaddd0e595eb43dc334317af09",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
  {
    "date": "2026-12-04",
    "schemaVersion": 9,
    "shapes": {
      "ClaimTraceSchema": "sha256:dec58b70c66342f6b2a2fe03e376ea96f0e02460098cabac71ca6c9b8d5ce3da",
      "ExecutionSettledData": "sha256:f7b6464879818f2edc2f53df39da1f8d8780193dfc4ab4fff4cb31208fdab893",
      "PreparedBundleV1Schema": "sha256:ea0ea160e811d5f2e2066cd3c4ba1e1c4ff7921db1e426cd5774d52a33755ebe",
      "SettlementBundleV1Schema": "sha256:a3db195931fcc39669da01e8493fd205d25d0de8a389ef4c701a4198dd5d527d",
      "WorkflowStartedData": "sha256:d7a1381cce077f634e859976320f4e42213ebe9d179fd345b34486bb4cb8f520",
      "WorkflowStartedV11Data": "sha256:a3c18090179cd8d7c5d192414dd3c6fb52c727f356c615bf7d108357f578285f",
      "WorkflowPreparedData": "sha256:72b4700a83e5fb24ba9f325a05ea1e97adacb8941d76f3193f2b318bb8f7ed63",
      "WorkflowStateSchema": "sha256:648101496b6af667406904a226e7643b956001c1bbf91d4f35dc2803efc9d7c7",
      "CustomWorkflowStateSchema": "sha256:9beae5747f617543876721509e5cebbf1aca0dd21b5e2ca2953525634ae7ff2d",
      "DurableWorkflowTypeSchema": "sha256:8a5c8b3a04cb3ffd7ae3a08086dec6e5a4a9ed6cb0545baa0c343ee7508e328a",
      "CapsuleSettlementContractSchema": "sha256:7502fa77c96cb0e1229f79d0579fb980a2b05b249298cc84aaefd48d8fdc70b9",
      "RemitCapsuleV1Schema": "sha256:abc8c99c4f4d48b9d54959d3811230a204ae04f13d65bb9c62b34f16f6107ed9",
      "SettlementReceiptData": "sha256:9783b33ca4509ade6e58bcf0fe356f31846e7d8cd40aa5e319122936b9cc3abd",
      "ExecuteIntentRunBundleV1Schema": "sha256:8acec00b234cf0aa0b496b1ecb188bd8c7343ad894edec04386ac3a452891e4e",
      "ExecuteIntentInputSchema": "sha256:aa1d22d90266d49a6d4070a9d32a72fb2e1f67281479b97e8e4cdf3d7c0435be",
      "SegmentInputBindingV1Schema": "sha256:c6548f7acc5619f3d761ca50ad4bcd53fd28d4dfb30b65e9f04d89b8cd785f96",
      "TaskVerificationCoordinateSchema": "sha256:78b8638faa070a827ae879eca7f7091497e6b2f910eae596fb699176169f0de4",
      "CapsuleTaskContextSchema": "sha256:78df19bbb547b7bf6549e0cf998d9933e27b2d9d1fac514ae1b5999b1898c65e",
      "CapsuleKnowledgeSliceSchema": "sha256:7ea09d280cf1197b403f895da6a1ba23bb8856c4dbccd43c7755d2e2398d3741",
      "DesignTaskSchema": "sha256:97030bc2637d0135a8d1f31aa172605641c276eaddd0e595eb43dc334317af09",
      "IntegrationAttemptBindingV1Schema": "sha256:99cd0ebd1448888093ba17662237c3a832a980417d473c003330b3813538fbaf",
      "LiveToolEnvelope": "sha256:3b1505ed17c172ef903ffe9a59f421347d4d800f2e5c51329e7569139571e0ed"
    }
  },
];

/** A copy of a JSON Schema with each description removed. A description is text for a reader and not part of the stored shape. */
function withoutDescriptions(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(withoutDescriptions);
  if (node === null || typeof node !== 'object') return node;
  const entries: [string, unknown][] = Object.entries(node);
  return Object.fromEntries(
    entries
      .filter(([key, value]) => !(key === 'description' && typeof value === 'string'))
      .map(([key, value]) => [key, withoutDescriptions(value)]),
  );
}

/** The digest of one stored shape: the sha256 of the canonical JSON of its JSON Schema, with each description removed. */
function shapeDigest(schema: z.ZodType): string {
  return requestDigest(withoutDescriptions(zodToJsonSchema(schema)));
}

function liveShapeDigests(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(STORED_SHAPES).map(([name, schema]) => [name, shapeDigest(schema)]),
  );
}

/** The live registry in the shape that the snapshot records. */
function liveTools(): SnapshotTool[] {
  return TOOL_REGISTRY.map((tool) => ({
    name: tool.name,
    hidden: tool.hidden === true,
    actions: tool.actions.map((a) => a.name).sort(),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

function liveEvents(): SnapshotEvent[] {
  return Object.entries(EVENT_ANNOTATIONS)
    .map(([type, reg]) => ({ type, lifecycle: reg.lifecycle, tier: reg.tier }))
    .sort((a, b) => a.type.localeCompare(b.type));
}

describe('identifier stability across decomposition', () => {
  /**
   * Rows in the event store hold these type strings, so a rename is a migration.
   * The comparison uses the full record, so it also detects a change of
   * lifecycle or tier.
   */
  it('PersistedIdentifiers_AcrossDecomposition_AreStable', () => {
    const live = liveEvents();
    const recorded = snapshot.eventTypes.map((e) => ({
      type: e.type,
      lifecycle: e.lifecycle,
      tier: e.tier,
    }));

    expect(live).toEqual(recorded);
    expect(live).toHaveLength(32);
  });

  it('RegisteredActions_AcrossDecomposition_AreStable', () => {
    expect(liveTools()).toEqual(
      snapshot.tools.map((t) => ({ name: t.name, hidden: t.hidden, actions: [...t.actions] })),
    );
  });

  /**
   * The snapshot comparison sorts names, so it does not see a change of order.
   * `describe` and the CLI help follow the declaration array. Thus this test
   * pins the published sequence for each tool.
   */
  it('RegisteredActions_DeclarationOrder_IsThePublishedSequence', () => {
    const order = Object.fromEntries(
      TOOL_REGISTRY.map((tool) => [tool.name, tool.actions.map((a) => a.name)]),
    );
    expect(order).toEqual({
      remit: [
        'doctor',
        'onboard',
        'prepare',
        'read_prepared_capsule',
        'settle',
        'feedback',
        'inspect',
        'export',
        'receipt',
        'find',
        'design',
        'describe',
      ],
    });
  });

  /**
   * The kill probe for the snapshot comparison. A comparison that passes for
   * each input also satisfies the tests above. Thus this test drops one action,
   * and then one tool, from the live shape and requires a mismatch.
   */
  it('RegisteredActions_DroppedRegistration_FailsTheSnapshot', () => {
    const live = liveTools();
    const [first] = live;
    expect(first, 'the registry is empty — nothing to drop').toBeDefined();
    expect(first!.actions.length, 'the first tool declares no actions').toBeGreaterThan(0);

    const mutilated = live.map((t, i) => (i === 0 ? { ...t, actions: t.actions.slice(1) } : t));
    expect(mutilated).not.toEqual(
      snapshot.tools.map((t) => ({ name: t.name, hidden: t.hidden, actions: [...t.actions] })),
    );

    expect(live.slice(1)).not.toEqual(
      snapshot.tools.map((t) => ({ name: t.name, hidden: t.hidden, actions: [...t.actions] })),
    );
  });

  /**
   * One visible group holds every public verb.
   * The expected name is a literal, so a snapshot that drifts with a wrong tree does not make this test pass.
   */
  it('CompositeToolSurface_MatchesINV5d', () => {
    const live = liveTools();
    const visible = live.filter((t) => !t.hidden);

    expect(visible.map((t) => t.name).sort()).toEqual(['remit']);
    for (const tool of live) {
      expect(tool.actions.length, `${tool.name} declares no action discriminator`).toBeGreaterThan(0);
    }
  });

  /**
   * The hash input of a persisted phase-attempt id joins its fields with a NUL
   * separator. Without the separator, `from='ab', to='c'` and `from='a', to='bc'`
   * give one id. The test calls the production constructor, because a local
   * copy of the concatenation cannot detect that loss.
   */
  it('DeterministicHashInputs_ForIdenticalInput_ProduceIdenticalOutput', () => {
    const first = allocatePhaseAttemptId('feature', 'ideate', 'plan', 'pred-1', 7);
    const again = allocatePhaseAttemptId('feature', 'ideate', 'plan', 'pred-1', 7);
    expect(first).toBe(again);
    expect(first.startsWith('phase-attempt:')).toBe(true);

    expect(allocatePhaseAttemptId('feature', 'ab', 'c', 'pred', 0)).not.toBe(
      allocatePhaseAttemptId('feature', 'a', 'bc', 'pred', 0),
    );

    const predecessor = 'attempt:pred-1';
    const expected = `phase-attempt:${createHash('sha256')
      .update(`feature\0${predecessor}\0ideate\0plan`)
      .digest('hex')}`;
    expect(first).toBe(expected);
  });

  /**
   * The snapshot pins type, lifecycle and tier, and not emit sites.
   * The registry and emitter-closure checks cover live emission.
   */
  it('EventAnnotationSnapshot_IsBoundToTheEmissionOracle', () => {
    const registryTest = readFileSync(path.join(REPO_ROOT, 'tests/unit/registry.test.ts'), 'utf8');
    expect(registryTest).toContain('RegistryDrift_AutoEmitsMatchEventEmissionRegistry');
    expect(registryTest).toContain('EVENT_EMISSION_REGISTRY');
    expect(registryTest).toContain('autoEmits');

    const emitterClosure = readFileSync(path.join(REPO_ROOT, 'tests/unit/events/emitter-closure.test.ts'), 'utf8');
    expect(emitterClosure).toContain('EmitterClosure_LiveTree_HasNoUndeclaredAppends');
    expect(emitterClosure).toContain('EmitterClosure_EveryModuleEmission_IsLiveInTheTree');

    for (const ev of snapshot.eventTypes) {
      expect(ev.type.length, 'snapshot event is missing type').toBeGreaterThan(0);
      expect(ev.lifecycle.length, `${ev.type} is missing lifecycle`).toBeGreaterThan(0);
      expect(ev.tier.length, `${ev.type} is missing tier`).toBeGreaterThan(0);
      expect(
        'emitSites' in ev,
        `${ev.type} records emit sites — that is a different oracle`,
      ).toBe(false);
    }
  });

  /** Counts that disagree with the contents show that a person edited the snapshot by hand. */
  it('Snapshot_CountsAgreeWithItsOwnContents', () => {
    expect(snapshot.counts.tools).toBe(snapshot.tools.length);
    expect(snapshot.counts.visibleTools).toBe(snapshot.tools.filter((t) => !t.hidden).length);
    expect(snapshot.counts.actions).toBe(
      snapshot.tools.reduce((n, t) => n + t.actions.length, 0),
    );
    expect(snapshot.counts.eventTypes).toBe(snapshot.eventTypes.length);
  });
});

describe('stored settlement shapes carry a version decision', () => {
  const decisions = snapshot.storedShapes.decisions;

  /**
   * A store of an earlier build holds these shapes, and the type check does not compare them with that build.
   * A shape that changes with no new decision ships a store that the earlier build misreads.
   * The latest decision also names the store version that this build stamps.
   */
  it('StoredShapes_OfThisBuild_MatchTheLatestVersionDecision', () => {
    const latest = decisions.at(-1);
    expect(latest, 'storedShapes records no version decision').toBeDefined();
    const live = liveShapeDigests();
    const changed = Object.keys(live).filter((name) => latest?.shapes[name] !== live[name]);

    expect(
      changed,
      `A stored shape changed with no version decision: ${changed.join(', ')}. ` +
        'Append a decision to storedShapes.decisions in tools/audit/registered-actions-snapshot.json ' +
        'and to RECORDED_SHAPE_DECISIONS in tests/architecture/identifier-stability.test.ts: ' +
        `a SCHEMA_VERSION step, or a recorded one-way upgrade. The digests of this build are ${JSON.stringify(live)}.`,
    ).toEqual([]);
    expect(Object.keys(latest?.shapes ?? {}).sort()).toEqual(Object.keys(live).sort());
    expect(latest?.schemaVersion, 'the latest version decision names another store version').toBe(
      SCHEMA_VERSION,
    );
  });

  /**
   * The log starts at the decision that admitted the settlement vocabulary as a one-way upgrade.
   * Each later entry is dated in order and records a change of a shape or of the store version.
   * Each entry names at least one shape. Only the latest entry must name each shape of this build.
   * Thus an earlier entry keeps the shapes that it recorded when a new shape is stored.
   */
  it('StoredShapes_DecisionLog_StartsAtTheOneWayUpgradeAndEachEntryRecordsAChange', () => {
    const [first] = decisions;
    expect(first?.date).toBe('2026-10-15');
    expect(first?.schemaVersion).toBe(6);
    expect(first?.decision).toContain('One-way upgrade from 2.12 to 3');

    for (const entry of decisions) {
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.source.length, `${entry.date} names no source`).toBeGreaterThan(0);
      expect(entry.decision.length, `${entry.date} records no decision`).toBeGreaterThan(0);
      expect(Object.keys(entry.shapes).length, `${entry.date} names no shape`).toBeGreaterThan(0);
    }
    expect(Object.keys(decisions.at(-1)?.shapes ?? {}).sort()).toEqual(Object.keys(STORED_SHAPES).sort());
    decisions.slice(1).forEach((entry, i) => {
      const previous = decisions[i]!;
      expect(entry.date >= previous.date, `${entry.date} is earlier than ${previous.date}`).toBe(true);
      expect(
        JSON.stringify(entry.shapes) !== JSON.stringify(previous.shapes) ||
          entry.schemaVersion !== previous.schemaVersion,
        `the decision of ${entry.date} records no change`,
      ).toBe(true);
    });
  });

  /**
   * A decision is a record, so the log only grows. The digests of each recorded decision are held in this test.
   * A shape change that rewrites the digests of a recorded decision fails here, and only an appended decision admits the change.
   */
  it('StoredShapes_DecisionLog_HoldsEachRecordedDecisionUnchanged', () => {
    expect(
      decisions.map(({ date, schemaVersion, shapes }) => ({ date, schemaVersion, shapes })),
      'The storedShapes decisions differ from RECORDED_SHAPE_DECISIONS. ' +
        'Do not edit a recorded decision. Append a new decision to the snapshot and to RECORDED_SHAPE_DECISIONS.',
    ).toEqual(RECORDED_SHAPE_DECISIONS);
  });

  /**
   * The kill probe for the digest. An optional field is the usual additive change, and it changes the digest.
   * A description is text for a reader, and it leaves the digest alone.
   */
  it('StoredShapes_AnAddedOptionalField_ChangesTheDigestAndADescriptionDoesNot', () => {
    const recorded = decisions.at(-1)?.shapes.ExecutionSettledData;
    expect(shapeDigest(ExecutionSettledData)).toBe(recorded);
    expect(shapeDigest(ExecutionSettledData.extend({ probe: z.string().optional() }))).not.toBe(recorded);
    expect(shapeDigest(ExecutionSettledData.describe('Another text for a reader'))).toBe(recorded);
  });
});
