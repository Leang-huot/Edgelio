import { z } from 'zod';

export const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

export const MIME_TO_EXT: Record<AllowedMimeType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};

export const uploadUrlSchema = z
  .object({
    tradeId: z.string().uuid('tradeId must be a valid UUID'),
    filename: z.string().trim().min(1, 'filename is required').max(255),
    contentType: z.string().trim().min(1, 'contentType is required').max(100),
    fileSize: z.number().int().positive('fileSize must be a positive integer'),
  })
  .strict();

export const confirmUploadSchema = z
  .object({
    tradeId: z.string().uuid('tradeId must be a valid UUID'),
    storageKey: z.string().trim().min(1).max(512),
    filename: z.string().trim().min(1).max(255),
    contentType: z.string().trim().min(1).max(100),
    fileSize: z.number().int().positive(),
  })
  .strict();

export const imageIdParamSchema = z.object({
  imageId: z.string().uuid('imageId must be a valid UUID'),
});

export type UploadUrlInput = z.infer<typeof uploadUrlSchema>;
export type ConfirmUploadInput = z.infer<typeof confirmUploadSchema>;
