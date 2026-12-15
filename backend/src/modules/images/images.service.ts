import { randomUUID } from 'node:crypto';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError, notFound } from '../../utils/app-error.js';
import {
  ALLOWED_MIME_TYPES,
  MIME_TO_EXT,
  type AllowedMimeType,
  type ConfirmUploadInput,
  type UploadUrlInput,
} from './images.schemas.js';
import * as storage from './storage.js';

function assertAllowedImage(contentType: string, fileSize: number): AllowedMimeType {
  if (!ALLOWED_MIME_TYPES.includes(contentType as AllowedMimeType)) {
    throw new AppError(
      415,
      'UNSUPPORTED_MEDIA_TYPE',
      `Unsupported image type. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}`,
    );
  }
  if (fileSize > env.MAX_IMAGE_SIZE_BYTES) {
    const maxMb = Math.round((env.MAX_IMAGE_SIZE_BYTES / (1024 * 1024)) * 10) / 10;
    throw new AppError(413, 'UPLOAD_TOO_LARGE', `Image exceeds maximum size of ${maxMb} MB`);
  }
  return contentType as AllowedMimeType;
}

function expectedKeyPrefix(userId: string, tradeId: string): string {
  return `users/${userId}/trades/${tradeId}/`;
}

export async function requestUploadUrl(userId: string, input: UploadUrlInput) {
  const mime = assertAllowedImage(input.contentType, input.fileSize);

  const trade = await prisma.trade.findFirst({
    where: { id: input.tradeId, userId },
    select: { id: true },
  });
  if (!trade) throw notFound('Trade');

  const imageId = randomUUID();
  const storageKey = `${expectedKeyPrefix(userId, trade.id)}${imageId}.${MIME_TO_EXT[mime]}`;

  const { uploadUrl, expiresIn } = await storage.createSignedUploadUrl({
    storageKey,
    contentType: mime,
    fileSize: input.fileSize,
  });

  return { uploadUrl, storageKey, expiresIn };
}

export async function confirmUpload(userId: string, input: ConfirmUploadInput) {
  const mime = assertAllowedImage(input.contentType, input.fileSize);

  const trade = await prisma.trade.findFirst({
    where: { id: input.tradeId, userId },
    select: { id: true },
  });
  if (!trade) throw notFound('Trade');

  const prefix = expectedKeyPrefix(userId, trade.id);
  if (!input.storageKey.startsWith(prefix) || input.storageKey.includes('..')) {
    throw new AppError(400, 'INVALID_STORAGE_KEY', 'Storage key does not match the authorized upload scope');
  }

  const check = await storage.verifyObjectExists(input.storageKey);
  if (!check.exists) {
    throw new AppError(400, 'OBJECT_NOT_FOUND', 'Uploaded image object was not found in storage');
  }

  const finalSize = check.size ?? input.fileSize;
  if (finalSize > env.MAX_IMAGE_SIZE_BYTES) {
    await storage.deleteObject(input.storageKey);
    throw new AppError(413, 'UPLOAD_TOO_LARGE', 'Uploaded image exceeds maximum allowed size');
  }

  const created = await prisma.tradeImage.create({
    data: {
      tradeId: trade.id,
      storageKey: input.storageKey,
      originalFilename: input.filename,
      mimeType: mime,
      fileSize: BigInt(finalSize),
    },
  });

  const url = await storage.getSignedViewUrl(created.id, created.storageKey);

  return {
    id: created.id,
    tradeId: created.tradeId,
    storageKey: created.storageKey,
    originalFilename: created.originalFilename,
    mimeType: created.mimeType,
    fileSize: Number(created.fileSize),
    createdAt: created.createdAt.toISOString(),
    url,
  };
}

export async function deleteImage(userId: string, imageId: string): Promise<void> {
  const image = await prisma.tradeImage.findFirst({
    where: { id: imageId, trade: { userId } },
    select: { id: true, storageKey: true },
  });
  if (!image) throw notFound('Image');

  await storage.deleteObject(image.storageKey);
  await prisma.tradeImage.delete({ where: { id: image.id } });
}

export async function getOwnedImageFile(userId: string, imageId: string) {
  const image = await prisma.tradeImage.findFirst({
    where: { id: imageId, trade: { userId } },
    select: { id: true, storageKey: true, mimeType: true, originalFilename: true },
  });
  if (!image) throw notFound('Image');

  return {
    filePath: storage.resolveLocalPath(image.storageKey),
    mimeType: image.mimeType,
    originalFilename: image.originalFilename,
  };
}
