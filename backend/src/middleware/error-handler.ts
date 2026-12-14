import type { ErrorRequestHandler, RequestHandler } from 'express';

// Error envelope follows docs/api-documentation.md section 1.
export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Resource not found', details: [] },
  });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  // Log server-side only; never return stack traces to clients.
  console.error(err);
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error', details: [] },
  });
};
