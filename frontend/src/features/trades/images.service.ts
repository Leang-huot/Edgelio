import { ApiError, apiRequest } from '@/lib/api-client';
import type { TradeImage } from './trades.types';

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_BYTES = 5 * 1024 * 1024;

interface UploadUrlResponse {
  uploadUrl: string;
  storageKey: string;
  expiresIn: number;
}

export async function uploadTradeImage(tradeId: string, file: File): Promise<TradeImage> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Only PNG, JPEG, and WebP images are allowed.');
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    throw new ApiError(413, 'UPLOAD_TOO_LARGE', 'Image must be between 1 byte and 5 MB.');
  }

  // 1. Request short-lived signed upload URL
  const { data: auth } = await apiRequest<UploadUrlResponse>('/images/upload-url', {
    method: 'POST',
    body: JSON.stringify({
      tradeId,
      filename: file.name,
      contentType: file.type,
      fileSize: file.size,
    }),
  });

  // 2. Upload file bytes directly to the signed URL (local dev endpoint or Supabase Storage)
  const isSameOrigin = auth.uploadUrl.startsWith('/');
  const putRes = await fetch(auth.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type },
    ...(isSameOrigin ? { credentials: 'include' as const } : {}),
    body: file,
  });

  if (!putRes.ok) {
    throw new ApiError(putRes.status, 'UPLOAD_FAILED', 'Failed to upload image bytes to storage.');
  }

  // 3. Confirm uploaded object and save metadata
  const { data: image } = await apiRequest<TradeImage>('/images/confirm', {
    method: 'POST',
    body: JSON.stringify({
      tradeId,
      storageKey: auth.storageKey,
      filename: file.name,
      contentType: file.type,
      fileSize: file.size,
    }),
  });

  return image;
}

export async function deleteTradeImage(imageId: string): Promise<void> {
  await apiRequest<void>(`/images/${imageId}`, { method: 'DELETE' });
}
