import { z } from 'zod';

const currencyCode = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .refine((v) => /^[A-Z]{3}$/.test(v), {
    message: 'currency must be a 3-letter ISO code (e.g. USD)',
  });

const optionalBroker = z
  .string()
  .trim()
  .max(100, 'broker must be at most 100 characters')
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional();

export const accountIdParamSchema = z.object({
  accountId: z.string().uuid('accountId must be a valid UUID'),
});

export const createAccountSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Account nickname is required')
      .max(100, 'Account nickname must be at most 100 characters'),
    broker: optionalBroker,
    currency: currencyCode.default('USD'),
  })
  .strict();

export const updateAccountSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Account nickname cannot be empty')
      .max(100, 'Account nickname must be at most 100 characters')
      .optional(),
    broker: optionalBroker,
    currency: currencyCode.optional(),
  })
  .strict();

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
