const PROBE_SUFFIXES = [
  '',
  '.js',
  '.ts',
  '.jsx',
  '.tsx',
  '.py',
  '.h',
  '.hpp',
  '/index.js',
  '/index.ts',
  '/__init__.py',
];

const JS_EXTENSION_SWAP: Record<string, string[]> = {
  '.js': ['.ts', '.tsx', '.jsx'],
  '.jsx': ['.tsx', '.ts'],
  '.mjs': ['.mts', '.ts'],
};

/**
 * Normalizes `./` and `../` segments into a clean POSIX-style repo-relative path.
 */
export function normalizePosixSegments(baseDir: string, relativeSpec: string): string {
  const combined = baseDir ? `${baseDir}/${relativeSpec}` : relativeSpec;
  const parts = combined.split('/');
  const stack: string[] = [];

  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length > 0) stack.pop();
    } else {
      stack.push(part);
    }
  }

  return stack.join('/');
}

function getDirName(filePath: string): string {
  const idx = filePath.lastIndexOf('/');
  return idx === -1 ? '' : filePath.slice(0, idx);
}

function probeCandidate(candidate: string, pathLookup: Map<string, string>): string | null {
  for (const suffix of PROBE_SUFFIXES) {
    const full = `${candidate}${suffix}`;
    const hit = pathLookup.get(full);
    if (hit) return hit;
  }

  // Handle TypeScript ESM imports written with `.js` pointing to `.ts`/`.tsx` source files
  for (const [ext, alternatives] of Object.entries(JS_EXTENSION_SWAP)) {
    if (candidate.endsWith(ext)) {
      const stem = candidate.slice(0, -ext.length);
      for (const alt of alternatives) {
        const hit = pathLookup.get(`${stem}${alt}`);
        if (hit) return hit;
      }
    }
  }

  return null;
}

/**
 * Resolves a JS/TS/JSX/TSX specifier against the repo file lookup.
 * Bare third-party packages (e.g. `three`, `express`) return null.
 */
export function resolveJsTsImport(
  fromFilePath: string,
  specifier: string,
  pathLookup: Map<string, string>,
): string | null {
  if (!specifier.startsWith('./') && !specifier.startsWith('../') && !specifier.startsWith('/')) {
    return null;
  }

  const baseDir = specifier.startsWith('/') ? '' : getDirName(fromFilePath);
  const cleanSpec = specifier.startsWith('/') ? specifier.slice(1) : specifier;
  const normalized = normalizePosixSegments(baseDir, cleanSpec);
  return probeCandidate(normalized, pathLookup);
}

/**
 * Resolves a Python import specifier (relative dot or internal dotted module)
 * against the repo file lookup. External packages (e.g. `numpy`) return null.
 */
export function resolvePythonImport(
  fromFilePath: string,
  specifier: string,
  pathLookup: Map<string, string>,
): string | null {
  const dotMatch = /^(\.+)(.*)$/.exec(specifier);
  if (dotMatch) {
    const dotCount = dotMatch[1].length;
    const remainder = dotMatch[2].replace(/\./g, '/');
    const upLevels = '../'.repeat(Math.max(0, dotCount - 1));
    const relTarget = remainder ? `${upLevels}${remainder}` : upLevels || '.';
    const normalized = normalizePosixSegments(getDirName(fromFilePath), relTarget);
    return probeCandidate(normalized, pathLookup);
  }

  // Absolute dotted module: check repo root and importing file's directory
  const asPath = specifier.replace(/\./g, '/');
  const rootHit = probeCandidate(asPath, pathLookup);
  if (rootHit) return rootHit;

  const fromDir = getDirName(fromFilePath);
  if (fromDir) {
    return probeCandidate(normalizePosixSegments(fromDir, asPath), pathLookup);
  }

  return null;
}

/**
 * Resolves a local C/C++ `#include "..."` path relative to the importing file
 * or common repo include roots (`""`, `include/`, `src/`).
 */
export function resolveCppInclude(
  fromFilePath: string,
  specifier: string,
  pathLookup: Map<string, string>,
): string | null {
  const fromDir = getDirName(fromFilePath);
  const relativeTarget = normalizePosixSegments(fromDir, specifier);
  const directHit = probeCandidate(relativeTarget, pathLookup);
  if (directHit) return directHit;

  // Fallback to repo root or common include/src roots
  for (const prefix of ['', 'include', 'src']) {
    const candidate = normalizePosixSegments(prefix, specifier);
    const hit = probeCandidate(candidate, pathLookup);
    if (hit) return hit;
  }

  return null;
}
