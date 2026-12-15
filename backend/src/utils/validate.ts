import { ZodError } from 'zod';
import { AppError } from './app-error.js';

export function zodDetails(err: ZodError) {
  return err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
}

/** Parses with a zod schema; throws a 400 VALIDATION_ERROR on failure. */
export function parseOrThrow<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: ZodError } }, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) throw new AppError(400, 'VALIDATION_ERROR', 'The request contains invalid fields', zodDetails(r.error));
  return r.data;
}
