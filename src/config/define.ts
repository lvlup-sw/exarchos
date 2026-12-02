import type { z } from 'zod';

export interface EventDefinition {
  readonly source: 'auto' | 'model' | 'hook';
  readonly schema?: z.ZodSchema;
}

export interface ViewDefinition {
  /** The event types that this view subscribes to. */
  readonly events: string[];
  /** The path to the handler module, relative to the project root. */
  readonly handler: string;
}

export interface RemitConfig {
  readonly events?: Record<string, EventDefinition>;
  readonly views?: Record<string, ViewDefinition>;
}

/**
 * Identity function providing type-safety for Remit configuration files.
 * Use in `remit.config.ts`:
 *
 * ```ts
 * export default defineConfig({ events: { ... } });
 * ```
 */
export function defineConfig(config: RemitConfig): RemitConfig {
  return config;
}
