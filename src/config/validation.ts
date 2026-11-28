// RESERVED(issue: #2220, owner: exarchos, expires: 2027-02-28) — data-only startup removed the last production importer, the executable configuration loader. The deletion inventory lists this schema for removal.
import { z } from 'zod';
import { BUILT_IN_WORKFLOW_TYPES } from '../workflow/admission/built-in-workflow-ir.js';

const BUILT_IN_WORKFLOW_NAMES: ReadonlySet<string> = new Set(BUILT_IN_WORKFLOW_TYPES);

export const guardDefinitionSchema = z.object({
  command: z.string().min(1, 'Guard command must not be empty'),
  timeout: z.number().int().positive().optional(),
  description: z.string().optional(),
}).strict();

export const transitionDefinitionSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  event: z.string().min(1),
  guard: z.string().optional(),
}).strict();

/**
 * Schema for a custom workflow. `initialPhase` and each transition `from` must
 * be a declared phase. A transition `to` can also be `cancelled` or `completed`.
 * Each transition `guard` must name an entry in `guards`.
 */
export const workflowDefinitionSchema = z.object({
  extends: z.string().optional(),
  phases: z.array(z.string().min(1)).min(1, 'Workflow must have at least one phase'),
  initialPhase: z.string().min(1),
  transitions: z.array(transitionDefinitionSchema),
  guards: z.record(z.string(), guardDefinitionSchema).optional(),
}).strict().superRefine((workflow, ctx) => {
  const declaredPhases = new Set(workflow.phases);
  const reachablePhases = new Set([...workflow.phases, 'cancelled', 'completed']);

  if (!declaredPhases.has(workflow.initialPhase)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `initialPhase "${workflow.initialPhase}" is not in phases: [${workflow.phases.join(', ')}]`,
      path: ['initialPhase'],
    });
  }

  for (let i = 0; i < workflow.transitions.length; i++) {
    const t = workflow.transitions[i];
    if (t === undefined) continue;
    if (!declaredPhases.has(t.from)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Transition from "${t.from}" references unknown phase. Valid phases: [${workflow.phases.join(', ')}]`,
        path: ['transitions', i, 'from'],
      });
    }
    if (!reachablePhases.has(t.to)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Transition to "${t.to}" references unknown phase. Valid phases: [${workflow.phases.join(', ')}]`,
        path: ['transitions', i, 'to'],
      });
    }

    if (t.guard) {
      const guardExists = workflow.guards?.[t.guard];
      if (!guardExists) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Transition guard "${t.guard}" is not defined in guards`,
          path: ['transitions', i, 'guard'],
        });
      }
    }
  }
});

export const eventDefinitionSchema = z.object({
  source: z.enum(['auto', 'model', 'hook']),
  schema: z.unknown().optional(),
}).strict();

export const viewDefinitionSchema = z.object({
  events: z.array(z.string().min(1)).min(1, 'View must subscribe to at least one event type'),
  handler: z.string().min(1, 'View handler path must not be empty'),
}).strict();

/** Stable machine-readable code for the retired `tools:` key of `exarchos.config.ts`. */
export const TOOLS_KEY_RETIRED_CODE = 'RETIRED_TOOLS_KEY';

/**
 * A migration finding for the `tools:` key of `exarchos.config.ts`. The registry is a closed command set, so no custom tool registers.
 * The schema accepts the key with any value, and no code reads it.
 */
export interface ToolsKeyDeprecation {
  readonly code: typeof TOOLS_KEY_RETIRED_CODE;
  readonly key: 'tools';
  readonly replacement: null;
  readonly message: string;
}

/**
 * Schema for `exarchos.config.ts`. A custom workflow cannot use a built-in
 * name, and its `extends` chain must name known workflows without a cycle.
 */
export const exarchosConfigSchema = z.object({
  views: z.record(z.string(), viewDefinitionSchema).optional(),
  tools: z.unknown().optional(),
  workflows: z.record(z.string(), workflowDefinitionSchema)
    .optional()
    .superRefine((workflows, ctx) => {
      if (!workflows) return;

      const knownWorkflowNames = new Set<string>([
        ...BUILT_IN_WORKFLOW_NAMES,
        ...Object.keys(workflows),
      ]);

      for (const [name, workflow] of Object.entries(workflows)) {
        if (BUILT_IN_WORKFLOW_NAMES.has(name)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Workflow name "${name}" conflicts with built-in type. Built-in types: [${BUILT_IN_WORKFLOW_TYPES.join(', ')}]`,
            path: [name],
          });
        }

        if (workflow.extends && !knownWorkflowNames.has(workflow.extends)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Workflow "${name}" extends unknown workflow "${workflow.extends}"`,
            path: [name, 'extends'],
          });
        }

        if (workflow.extends === name) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Workflow "${name}" cannot extend itself`,
            path: [name, 'extends'],
          });
        }
      }

      for (const name of Object.keys(workflows)) {
        const visited = new Set<string>();
        let current: string | undefined = name;
        while (current && workflows[current]?.extends) {
          if (visited.has(current)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Circular extends chain detected: ${[...visited, current].join(' → ')}`,
              path: [name, 'extends'],
            });
            break;
          }
          visited.add(current);
          current = workflows[current]?.extends;
        }
      }
    }),
  events: z.record(z.string(), eventDefinitionSchema).optional(),
}).strict();

export interface ValidationResult {
  success: boolean;
  data?: z.infer<typeof exarchosConfigSchema>;
  errors?: string[];
  /** The migration findings of retired keys. Empty for a config with no retired key. */
  findings?: ToolsKeyDeprecation[];
}

/** The finding for the retired `tools:` key, if the config holds it. */
function collectToolsKeyFindings(config: unknown): ToolsKeyDeprecation[] {
  if (typeof config !== 'object' || config === null || !('tools' in config)) return [];
  return [
    {
      code: TOOLS_KEY_RETIRED_CODE,
      key: 'tools',
      replacement: null,
      message:
        '`tools` is retired. The registry is a closed command set, so no custom tool registers and the loader ignores the key. ' +
        'Delete the key from exarchos.config.ts.',
    },
  ];
}

/**
 * Validates an ExarchosConfig object against the schema.
 * Returns a result with either validated data or error messages, and the findings of retired keys.
 * The validated data holds no retired key.
 */
export function validateConfig(config: unknown): ValidationResult {
  const result = exarchosConfigSchema.safeParse(config);

  if (result.success) {
    const { tools, ...data } = result.data;
    return { success: true, data, findings: collectToolsKeyFindings(config) };
  }

  const errors = result.error.issues.map((issue) => {
    const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
    return `${path}${issue.message}`;
  });

  return { success: false, errors };
}
