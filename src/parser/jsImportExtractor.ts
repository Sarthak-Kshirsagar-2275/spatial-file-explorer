/**
 * Extracts static and dynamic module specifiers from JS, TS, JSX, and TSX source code.
 * Uses linear, ReDoS-safe regular expressions on untrusted input.
 */

const STATIC_FROM_RE = /\b(?:import|export)\s+[^'"\r\n;]+\bfrom\s*(['"])([^'"\r\n]+)\1/g;
const SIDE_EFFECT_IMPORT_RE = /(?:^|[;\r\n])\s*import\s+(['"])([^'"\r\n]+)\1/g;
const REQUIRE_CALL_RE = /\brequire\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g;
const DYNAMIC_IMPORT_RE = /\bimport\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g;

function collectMatches(re: RegExp, source: string, out: Set<string>): void {
  re.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    const specifier = match[2]?.trim();
    if (specifier) {
      out.add(specifier);
    }
  }
}

export function extractJsTsImports(content: string): string[] {
  const specifiers = new Set<string>();

  collectMatches(STATIC_FROM_RE, content, specifiers);
  collectMatches(SIDE_EFFECT_IMPORT_RE, content, specifiers);
  collectMatches(REQUIRE_CALL_RE, content, specifiers);
  collectMatches(DYNAMIC_IMPORT_RE, content, specifiers);

  return Array.from(specifiers);
}
