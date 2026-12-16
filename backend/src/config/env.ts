import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z
    .string()
    .url()
    .transform((s) => s.replace(/\/+$/, ''))
    .default('http://localhost:5173'),
  COOKIE_SAME_SITE: z.enum(['lax', 'none']).default('lax'),
  // Required once the database layer is used; optional so the health check runs without a DB.
  DATABASE_URL: z.string().optional(),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(14),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default('trade-images'),
  MAX_IMAGE_SIZE_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
