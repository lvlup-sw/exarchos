/** Installation paths, command alias support, and detection hints for each harness. */
import { z } from 'zod';

export const RuntimeMapSchema = z.strictObject({
  name: z.string(),
  capabilities: z.strictObject({
    canonicalCommandAliases: z.boolean().optional(),
  }),
  skillsInstallPath: z.string(),
  commandsInstallPath: z.string().optional(),
  detection: z.strictObject({
    binaries: z.array(z.string()),
    envVars: z.array(z.string()),
  }),
});

export type RuntimeMap = z.infer<typeof RuntimeMapSchema>;
