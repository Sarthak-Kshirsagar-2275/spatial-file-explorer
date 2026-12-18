/**
 * Linear, line-oriented import extractors for Python and C/C++ source files.
 */

const PY_IMPORT_RE = /^\s*import\s+(.+)$/;
const PY_FROM_RE = /^\s*from\s+(\.+[A-Za-z0-9_.]*|[A-Za-z0-9_.]+)\s+import\s+(.+)$/;
const CPP_LOCAL_INCLUDE_RE = /^\s*#\s*include\s*"([^"\r\n]+)"/;

/**
 * Extracts Python module specifiers from `import ...` and `from ... import ...` statements,
 * preserving leading relative dots (e.g. `.utils`, `..core`).
 */
export function extractPythonImports(content: string): string[] {
  const specifiers = new Set<string>();
  const lines = content.split(/\r\n|\r|\n/);

  for (const rawLine of lines) {
    const line = rawLine.split('#')[0];
    if (!line.trim()) continue;

    const fromMatch = PY_FROM_RE.exec(line);
    if (fromMatch) {
      const modulePart = fromMatch[1].trim();
      const importedPart = fromMatch[2].trim();

      if (modulePart) {
        specifiers.add(modulePart);
      }

      // Handle `from . import utils, config` -> also emit `.utils`, `.config`
      if (/^\.+$/.test(modulePart) && importedPart && !importedPart.startsWith('*')) {
        const names = importedPart
          .replace(/[()]/g, '')
          .split(',')
          .map((item) => item.trim().split(/\s+as\s+/)[0]?.trim())
          .filter((name) => Boolean(name) && /^[A-Za-z0-9_]+$/.test(name));

        for (const name of names) {
          specifiers.add(`${modulePart}${name}`);
        }
      }
      continue;
    }

    const importMatch = PY_IMPORT_RE.exec(line);
    if (importMatch) {
      const modules = importMatch[1].split(',');
      for (const mod of modules) {
        const cleanMod = mod.trim().split(/\s+as\s+/)[0]?.trim();
        if (cleanMod && /^[A-Za-z0-9_.]+$/.test(cleanMod)) {
          specifiers.add(cleanMod);
        }
      }
    }
  }

  return Array.from(specifiers);
}

/**
 * Extracts local `#include "..."` header paths from C/C++ files.
 * System headers (`#include <...>`) are intentionally ignored.
 */
export function extractCppIncludes(content: string): string[] {
  const specifiers = new Set<string>();
  const lines = content.split(/\r\n|\r|\n/);

  for (const line of lines) {
    const match = CPP_LOCAL_INCLUDE_RE.exec(line);
    if (match) {
      const headerPath = match[1].trim();
      if (headerPath) {
        specifiers.add(headerPath);
      }
    }
  }

  return Array.from(specifiers);
}
