/**
 * Reads a local file to upload, restricted to the folders the user allowed.
 *
 * The restriction matters because the path comes from the model: without it,
 * instructions hidden in a ticket could make it upload any file on the machine.
 */
import { readFileSync, realpathSync, statSync } from 'fs';
import { basename, extname, isAbsolute, relative, sep } from 'path';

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

function isInside(dir: string, file: string): boolean {
  const rel = relative(dir, file);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

function resolveOrNull(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

/**
 * Splits the configured folders into the ones that can be used and the reasons
 * the rest cannot. Relative entries are refused: they would resolve against
 * whatever folder the MCP client started the server in.
 */
export function checkUploadDirs(dirs: string[]) {
  const usable: string[] = [];
  const problems: string[] = [];
  for (const dir of dirs) {
    const realDir = isAbsolute(dir) ? resolveOrNull(dir) : null;
    if (realDir) usable.push(realDir);
    else problems.push(`${JSON.stringify(dir)} ${isAbsolute(dir) ? 'does not exist' : 'is not an absolute path'}`);
  }
  return { usable, problems };
}

export function readUploadFile(filePath: string, allowedDirs: string[] | undefined) {
  if (!allowedDirs || allowedDirs.length === 0) {
    throw new Error(
      'filePath is disabled. Set the YOUTRACK_UPLOAD_DIRS environment variable to the folder(s) files may be uploaded from.'
    );
  }
  if (!isAbsolute(filePath)) throw new Error(`filePath must be an absolute path: ${filePath}`);

  // Resolve symlinks and ".." before comparing, so neither can escape the allowed folders.
  const realFile = resolveOrNull(filePath);
  if (!realFile) throw new Error(`File not found: ${filePath}`);

  const { usable, problems } = checkUploadDirs(allowedDirs);
  if (!usable.some(dir => isInside(dir, realFile))) {
    const ignored = problems.length ? `. Ignored entries: ${problems.join(', ')}` : '';
    throw new Error(`File is outside the allowed folders (YOUTRACK_UPLOAD_DIRS): ${filePath}${ignored}`);
  }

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
