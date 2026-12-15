import express, { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../../config/env.js';
import { AppError, unauthorized } from '../../utils/app-error.js';
import { parseOrThrow } from '../../utils/validate.js';
import { currentUserId, requireAuth } from '../auth/auth.middleware.js';
import { confirmUploadSchema, imageIdParamSchema, uploadUrlSchema } from './images.schemas.js';
import * as images from './images.service.js';
import * as storage from './storage.js';

const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export function createImagesRouter(opts: { rateLimitMax?: number } = {}) {
  const router = Router();

  const uploadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: opts.rateLimitMax ?? 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many upload requests, try again later', details: [] },
      });
    },
  });

  // Local dev/test signed upload endpoint (used only when Supabase is not configured).
  router.put(
    '/local-upload/:token',
    express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: env.MAX_IMAGE_SIZE_BYTES + 1024 }),
    wrap(async (req, res) => {
      const payload = storage.verifyLocalUploadToken(String(req.params.token ?? ''));
      if (!payload) throw unauthorized('Invalid or expired upload token');
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        throw new AppError(400, 'EMPTY_UPLOAD', 'Image body is empty');
      }
      if (req.body.length > env.MAX_IMAGE_SIZE_BYTES) {
        throw new AppError(413, 'UPLOAD_TOO_LARGE', 'Image exceeds maximum allowed size');
      }
      await storage.writeLocalObject(payload.storageKey, req.body);
      res.status(200).json({ data: { uploaded: true } });
    }),
  );

  // Authenticated endpoints
  router.post('/upload-url', requireAuth, uploadLimiter, wrap(async (req, res) => {
    const input = parseOrThrow(uploadUrlSchema, req.body);
    const data = await images.requestUploadUrl(currentUserId(req), input);
    res.status(200).json({ data });
  }));

  router.post('/confirm', requireAuth, wrap(async (req, res) => {
    const input = parseOrThrow(confirmUploadSchema, req.body);
    const data = await images.confirmUpload(currentUserId(req), input);
    res.status(201).json({ data, message: 'Image attached' });
  }));

  router.get('/:imageId/file', requireAuth, wrap(async (req, res) => {
    const { imageId } = parseOrThrow(imageIdParamSchema, req.params);
    const file = await images.getOwnedImageFile(currentUserId(req), imageId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.sendFile(file.filePath);
  }));

  router.delete('/:imageId', requireAuth, wrap(async (req, res) => {
    const { imageId } = parseOrThrow(imageIdParamSchema, req.params);
    await images.deleteImage(currentUserId(req), imageId);
    res.status(204).end();
  }));

  return router;
}
