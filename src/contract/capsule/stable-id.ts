import { z } from 'zod';

/** A stable identifier shared by capsule and plan schemas. */
export const SharedStableIdSchema = z
  .string()
  .min(1)
  .max(256)
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9._:-]*$/,
    'stable ids may contain only letters, digits, dot, underscore, colon, and hyphen',
  );
