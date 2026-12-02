import { z } from 'zod';
import type { WorkflowStateSchema } from './schemas.js';

export type WorkflowState = z.infer<typeof WorkflowStateSchema>;
