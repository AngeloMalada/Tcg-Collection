import { zValidator } from '@hono/zod-validator'
import type { ZodType } from 'zod'

/** Validates part of a request; anything invalid is answered with 400 and a readable `{ error }`. */
export const validate = <T extends ZodType, Target extends 'json' | 'query' | 'param'>(target: Target, schema: T) =>
  zValidator(target, schema, (result, c) => {
    if (!result.success) return c.json({ error: result.error.issues[0]?.message ?? 'Invalid request.' }, 400)
  })
