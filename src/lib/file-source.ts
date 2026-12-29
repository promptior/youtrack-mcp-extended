/**
 * Reads a local file to upload. Any folder is accepted: the user decides what to
 * attach. The file type and size are what is limited.
 */
import { readFileSync, realpathSync, statSync } from 'fs';
import { basename, extname, isAbsolute } from 'path';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

// The only file types that can be uploaded by path, with the MIME type of each.
const MIME_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.json': 'application/json',
  '.yaml': 'application/yaml',
  '.yml': 'application/yaml',
  '.rs': 'text/x-rust',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
};

export function mimeTypeFor(fileName: string): string | undefined {
  return MIME_TYPES[extname(fileName).toLowerCase()];
}

function resolveOrNull(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

export function readUploadFile(filePath: string) {
  if (!isAbsolute(filePath)) throw new Error(`filePath must be an absolute path: ${filePath}`);

  const realFile = resolveOrNull(filePath);
  if (!realFile) throw new Error(`File not found: ${filePath}`);

  const stats = statSync(realFile);
  if (!stats.isFile()) throw new Error(`Not a file: ${filePath}`);

  // Checked on the resolved file, so a link cannot disguise another type.
  const mimeType = mimeTypeFor(realFile);
  if (!mimeType) {
    throw new Error(`File type not allowed: ${filePath}. Allowed: ${Object.keys(MIME_TYPES).join(', ')}`);
  }
  if (stats.size === 0) throw new Error(`File is empty: ${filePath}`);
  if (stats.size > MAX_FILE_BYTES) throw new Error('File too large: it exceeds the 10 MB limit');

  return {
    fileName: basename(filePath),
    mimeType,
    content: readFileSync(realFile).toString('base64'),
  };
}
