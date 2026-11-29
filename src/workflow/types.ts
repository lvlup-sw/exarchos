import { z } from 'zod';
import type {
  EventTypeSchema,
  EventSchema,
  CheckpointStateSchema,
  CheckpointMetaSchema,
  FeaturePhaseSchema,
  DebugPhaseSchema,
  RefactorPhaseSchema,
  TaskStatusSchema,
  TaskSchema,
  WorktreeStatusSchema,
  WorktreeSchema,
  MergeOrchestratorStateSchema,
  SynthesisSchema,
  ArtifactsSchema,
  FeatureIdSchema,
  WorkflowTypeSchema,
  FeatureWorkflowStateSchema,
  DebugWorkflowStateSchema,
  RefactorWorkflowStateSchema,
  WorkflowStateSchema,
  InitInputSchema,
  ListInputSchema,
  GetInputSchema,
  SetInputSchema,
  SummaryInputSchema,
  ReconcileInputSchema,
  NextActionInputSchema,
  TransitionsInputSchema,
  CancelInputSchema,
  CleanupInputSchema,
  CheckpointInputSchema,
  ErrorCode,
} from './schemas.js';

export type EventType = z.infer<typeof EventTypeSchema>;
export type Event = z.infer<typeof EventSchema>;
export type CheckpointState = z.infer<typeof CheckpointStateSchema>;
export type CheckpointMeta = z.infer<typeof CheckpointMetaSchema>;

export type WorkflowType = z.infer<typeof WorkflowTypeSchema>;

export type WorkflowState = z.infer<typeof WorkflowStateSchema>;

