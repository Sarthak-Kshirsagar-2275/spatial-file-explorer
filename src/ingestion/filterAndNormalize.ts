import { NormalizedFileRecord } from '../types.ts';

export const MAX_INGESTED_FILES = 250;

export const SUPPORTED_SOURCE_EXTENSIONS = new Set([
  'js',
  'ts',
  'jsx',
  'tsx',
  'py',
  'cpp',
  'c',
  'h',
  'hpp',
  'css',
  'html',
]);

const IGNORED_DIRECTORY_NAMES = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'coverage',
]);

const IGNORED_FILE_NAMES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
]);

const IGNORED_BINARY_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'svg',
  'ico',
  'bmp',
  'tiff',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'eot',
  'pdf',
  'zip',
  'tar',
  'gz',
  'wasm',
  'exe',
  'dll',
  'so',
  'dylib',
  'mp3',
  'mp4',
  'mov',
  'avi',
  'bin',
]);

/**
 * Normalizes path separators and strips leading slashes.
 */
export function normalizeRelativePath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
}

/**
 * Extracts lowercase extension without the leading dot.
 */
export function getFileExtension(filePath: string): string {
  const name = filePath.split('/').pop() || filePath;
  const dotIdx = name.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === name.length - 1) return '';
  return name.slice(dotIdx + 1).toLowerCase();
}

/**
 * Returns true if the path belongs to an ignored directory, lockfile, or binary/asset extension.
 */
export function isIgnoredPath(rawPath: string): boolean {
  const normalized = normalizeRelativePath(rawPath);
  if (!normalized) return true;

  const segments = normalized.split('/').filter(Boolean);
  for (let i = 0; i < segments.length - 1; i++) {
    if (IGNORED_DIRECTORY_NAMES.has(segments[i])) {
      return true;
    }
  }

  const fileName = segments[segments.length - 1] || '';
  if (IGNORED_FILE_NAMES.has(fileName.toLowerCase())) {
    return true;
  }

  const ext = getFileExtension(fileName);
  if (ext && IGNORED_BINARY_EXTENSIONS.has(ext)) {
    return true;
  }

  return false;
}

/**
 * Returns true if the path is not ignored and has a supported source code extension.
 */
export function isSupportedSourceFile(rawPath: string): boolean {
  if (isIgnoredPath(rawPath)) return false;
  const ext = getFileExtension(rawPath);
  return SUPPORTED_SOURCE_EXTENSIONS.has(ext);
}

/**
 * Computes UTF-8 byte length and line count, returning a NormalizedFileRecord.
 */
export function normalizeFileRecord(
  rawPath: string,
  content: string,
  knownSizeBytes?: number,
): NormalizedFileRecord {
  const path = normalizeRelativePath(rawPath);
  const name = path.split('/').pop() || path;
  const extension = getFileExtension(name);
  const sizeBytes =
    typeof knownSizeBytes === 'number' && knownSizeBytes >= 0
      ? knownSizeBytes
      : new TextEncoder().encode(content).byteLength;
  const lineCount = content.length === 0 ? 0 : content.split(/\r\n|\r|\n/).length;

  return {
    path,
    name,
    extension,
    sizeBytes,
    lineCount,
    content,
  };
}
