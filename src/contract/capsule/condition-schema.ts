import { z } from 'zod';

/** Comparison operators in the capsule wire format. */
const IR_EDGE_COMPARE_OPS = ['lt', 'lte', 'eq', 'gte', 'gt'] as const;
type IrEdgeCompareOp = (typeof IR_EDGE_COMPARE_OPS)[number];

/** Declared fact-field scalar types (mirror of runtime `FactType`). */
const IR_FACT_TYPES = ['string', 'number', 'boolean'] as const;

/** The closed scalar leaf: a string, a number or a boolean. */
const FactScalarSchema = z.union([z.string(), z.number(), z.boolean()]);
const NonEmptyStringSchema = z.string().min(1);

/**
 * The static shape of the closed edge-condition AST. It is explicit because `z.lazy` cannot infer a
 * recursive type. It must match {@link EdgeConditionNodeSchema}.
 */
export type IrEdgeConditionNode =
  | { readonly kind: 'eventObserved'; readonly event: string }
  | { readonly kind: 'factPresent'; readonly field: string }
  | {
      readonly kind: 'factEquals';
      readonly field: string;
      readonly value: string | number | boolean;
    }
  | {
      readonly kind: 'counterCompare';
      readonly field: string;
      readonly op: IrEdgeCompareOp;
      readonly value: number;
    }
  | { readonly kind: 'all'; readonly operands: readonly IrEdgeConditionNode[] }
  | { readonly kind: 'any'; readonly operands: readonly IrEdgeConditionNode[] }
  | { readonly kind: 'not'; readonly operand: IrEdgeConditionNode };

/**
 * The closed edge-condition AST as a Zod schema. Each arm is `.strict()`, so the schema rejects an
 * unknown property such as `command`. A node with an unknown `kind` fails the union.
 */
export const EdgeConditionNodeSchema: z.ZodType<IrEdgeConditionNode> = z.lazy(() =>
  z.union([
    z.object({ kind: z.literal('eventObserved'), event: NonEmptyStringSchema }).strict(),
    z.object({ kind: z.literal('factPresent'), field: NonEmptyStringSchema }).strict(),
    z
      .object({ kind: z.literal('factEquals'), field: NonEmptyStringSchema, value: FactScalarSchema })
      .strict(),
    z
      .object({
        kind: z.literal('counterCompare'),
        field: NonEmptyStringSchema,
        op: z.enum(IR_EDGE_COMPARE_OPS),
        value: z.number(),
      })
      .strict(),
    z.object({ kind: z.literal('all'), operands: z.array(EdgeConditionNodeSchema) }).strict(),
    z.object({ kind: z.literal('any'), operands: z.array(EdgeConditionNodeSchema) }).strict(),
    z.object({ kind: z.literal('not'), operand: EdgeConditionNodeSchema }).strict(),
  ]),
);

/**
 * The declaration that goes with a condition, so the capsule can declare its fact and event references.
 * `fields` maps each fact name to its scalar type. `events` lists the observable event names.
 */
export const EdgeConditionDeclarationSchema = z
  .object({
    fields: z.record(NonEmptyStringSchema, z.enum(IR_FACT_TYPES)),
    events: z.array(NonEmptyStringSchema),
  })
  .strict();
