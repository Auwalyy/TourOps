import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';
import { config } from '../config';

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      // Some errors carry structured context the client acts on — the
      // subscription state behind a 402, for instance.
      ...((err as any).details ? { details: (err as any).details } : {}),
    });
    return;
  }

  // Mongoose duplicate key. Unique indexes are usually scoped per agency
  // ({ agencyId, fileNumber }), so name the field that actually clashed.
  if ((err as NodeJS.ErrnoException).name === 'MongoServerError' && (err as any).code === 11000) {
    const keys = Object.keys((err as any).keyValue || {}).filter((k) => k !== 'agencyId');
    const field = humanize(keys[0] || 'value');
    res.status(409).json({ success: false, message: `A record with this ${field} already exists` });
    return;
  }

  // Mongoose validation
  if (err.name === 'ValidationError') {
    res.status(400).json({ success: false, message: err.message });
    return;
  }

  // A malformed id in the URL or body (e.g. /customers/abc). The record can't
  // exist, so say so instead of reporting a server failure.
  if (err.name === 'CastError' || err.name === 'BSONError') {
    const path = (err as any).path;
    res
      .status(path && path !== '_id' ? 400 : 404)
      .json({ success: false, message: path && path !== '_id' ? `Invalid ${humanize(path)}` : 'Record not found' });
    return;
  }

  // Uploads: too large, too many files, unexpected field.
  if (err.name === 'MulterError') {
    const code = (err as any).code;
    const message =
      code === 'LIMIT_FILE_SIZE'
        ? 'That file is too large. Please upload a smaller file.'
        : code === 'LIMIT_FILE_COUNT' || code === 'LIMIT_UNEXPECTED_FILE'
          ? 'Too many files, or a file was sent in the wrong field.'
          : err.message;
    res.status(400).json({ success: false, message });
    return;
  }

  // A request body that isn't valid JSON.
  if ((err as any).type === 'entity.parse.failed') {
    res.status(400).json({ success: false, message: 'The request body is not valid JSON' });
    return;
  }
  if ((err as any).type === 'entity.too.large') {
    res.status(413).json({ success: false, message: 'The request is too large' });
    return;
  }

  logger.error(`Unhandled error on ${req.method} ${req.path}:`, err);

  res.status(500).json({
    success: false,
    message: config.env === 'production' ? 'Internal server error' : err.message,
  });
}

/** "travelFileId" → "travel file", "passport.number" → "passport number". */
function humanize(field: string): string {
  return field
    .replace(/Id$/, '')
    .replace(/[._]/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .trim();
}
