import { z } from 'zod';

// Email is normalized (trimmed, lowercased) here; the database also enforces lowercase.
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .email('Must be a valid email address');

export const registerSchema = z
  .object({
    email,
    // Length over composition rules (NIST 800-63B). Upper bound limits hashing cost abuse.
    password: z.string().min(10, 'Must be at least 10 characters').max(128, 'Must be at most 128 characters'),
    displayName: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export const loginSchema = z
  .object({
    email,
    password: z.string().min(1).max(128),
  })
  .strict();
